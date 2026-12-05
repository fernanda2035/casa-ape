import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { matchCategory } from './category-suggestion';

export const suggestCategory = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ description: z.string().trim().min(2).max(200) }))
  .handler(async ({ context, data }) => {
    const { data: rows, error } = await context.supabase.from('categories').select('name').eq('kind', 'expense');
    if (error || !rows?.length) return { category: null };
    const names = rows.map((row) => row.name);
    const { streamResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
    try {
      const stream = await streamResponse({
        model: 'openai/gpt-6-astra',
        instructions: 'Você classifica despesas domésticas de um casal brasileiro. Responda apenas com o nome exato de UMA categoria da lista, sem mais nada. Se nenhuma servir, responda "nenhuma".',
        input: `Categorias: ${names.join(' | ')}\nDespesa: ${data.description}`,
      });
      let text = '';
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') text += event.delta;
      }
      return { category: matchCategory(text, names) };
    } catch (cause) {
      if (cause instanceof GatewayError) { console.error('suggestCategory', cause.code, cause.ids); return { category: null }; }
      throw cause;
    }
  });

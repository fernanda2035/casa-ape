import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { dbError } from '@/lib/db-errors';
import { workspaceSchema, investmentProjectSchema, investmentEntrySchema } from '@/lib/workspace';

export const createWorkspace = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(workspaceSchema).handler(async ({ context, data }) => {
  const { data: id, error } = await context.supabase.rpc('create_personal_workspace', { space_name: data.name, with_house: data.house, with_apartment: data.apartment, investment_kind: data.investment_kind, ...(data.investment_name ? { investment_name: data.investment_name } : {}) });
  if (error) throw dbError(error, 'Não foi possível criar seu espaço. Tente novamente.', { '23505': 'Esta conta já faz parte de uma casa.' });
  return id;
});
export const enableWorkspaceArea = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid(), area: z.enum(['house', 'apartment']), name: z.string().trim().min(1).max(100) })).handler(async ({ context, data }) => {
  const { data: owner, error: ownerError } = await context.supabase.rpc('is_owner', { h: data.household_id });
  if (ownerError || !owner) throw new Error('Só a pessoa responsável pela casa pode criar a casa ou ativar o apê.');
  const changes = data.area === 'house' ? { house_enabled: true, name: data.name } : { apartment_enabled: true };
  const { data: row, error } = await context.supabase.from('households').update(changes).eq('id', data.household_id).select('id').single();
  if (error || !row) throw new Error('Não foi possível criar o projeto.');
  return row.id;
});
export const createInvestmentProject = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(investmentProjectSchema).handler(async ({ context, data }) => {
  const { data: row, error } = await context.supabase.from('investment_projects').insert({ ...data, created_by: context.userId }).select('id').single();
  if (error || !row) throw new Error('Não foi possível criar o investimento.');
  return row.id;
});
export const addInvestmentEntry = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(investmentEntrySchema).handler(async ({ context, data }) => {
  const { data: row, error } = await context.supabase.from('investment_entries').insert({ ...data, created_by: context.userId }).select('id').single();
  if (error || !row) throw new Error('Não foi possível registrar o movimento.');
  return row.id;
});
export const editInvestmentProject = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(investmentProjectSchema.extend({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { data: row, error } = await context.supabase.from('investment_projects').update({ name: data.name, kind: data.kind, target_cents: data.target_cents, target_date: data.target_date }).eq('id', data.id).eq('household_id', data.household_id).eq('created_by', context.userId).select('id').single();
  if (error || !row) throw new Error('Não foi possível salvar o investimento.');
  return row.id;
});
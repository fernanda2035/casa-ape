import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Json } from '@/integrations/supabase/types';
import { exportProjectedBackup } from './backup';
import { backupSchema, parseBackup, otherResponsibleCount, MAX_BACKUP_BYTES } from './backup-schema';

export const getHouseBackup = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ household_id: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    const db = context.supabase;
    const { data: membership, error } = await db.from('household_members').select('role').eq('household_id', data.household_id).eq('user_id', context.userId).maybeSingle();
    if (error || !membership) throw new Error('Você precisa fazer parte desta casa para exportar.');
    const owner = membership.role === 'owner';
    // Stable RPC reads one database snapshot. For owners, revisions on both sides prove
    // that the safety file describes the exact destination state checked by the importer.
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = owner ? await db.rpc('household_backup_revision', { h: data.household_id }) : null;
      if (before?.error) throw new Error('Não foi possível conferir a casa. Verifique o autenticador, se habilitado.');
      const snapshot = await db.rpc('read_household_backup', { h: data.household_id });
      if (snapshot.error || !snapshot.data) throw new Error('Não foi possível exportar os dados desta casa.');
      const members = await db.from('household_members').select('user_id', { count: 'exact', head: true }).eq('household_id', data.household_id);
      const after = owner ? await db.rpc('household_backup_revision', { h: data.household_id }) : null;
      if (after?.error || members.error || members.count === null) throw new Error('Não foi possível conferir os membros da casa.');
      if (owner && before?.data !== after?.data) continue;
      const backup = exportProjectedBackup(snapshot.data, data.household_id, context.userId);
      return { backup, revision: after?.data ?? '', memberCount: members.count };
    }
    throw new Error('A casa mudou durante a leitura. Tente preparar o backup novamente.');
  });

export const importHouseBackup = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ household_id: z.string().uuid(), backup: backupSchema, revision: z.string().regex(/^[a-f0-9]{32}$/), confirmation: z.union([z.literal(''), z.literal('SUBSTITUIR')]) }))
  .handler(async ({ context, data }) => {
    const backup = parseBackup(data.backup);
    if (new TextEncoder().encode(JSON.stringify(backup, null, 2)).byteLength > MAX_BACKUP_BYTES) throw new Error('O arquivo ultrapassa 5 MB.');
    if (otherResponsibleCount(backup) > 0) throw new Error('Este backup tem registros de outro responsável. A importação está bloqueada na versão 1.');
    const { data: result, error } = await context.supabase.rpc('import_household_backup', {
      h: data.household_id, payload: JSON.parse(JSON.stringify(backup)) as Json,
      expected_revision: data.revision, confirmation: data.confirmation,
    });
    if (error) {
      if (error.code === '40001') throw new Error('A casa mudou desde a prévia. Selecione o arquivo novamente para atualizar o backup de segurança.');
      if (error.code === '42501') throw new Error('Só a pessoa responsável por uma casa com um único membro pode importar. Confira também o autenticador, se estiver ativado.');
      if (error.code === '55P03' || error.code === '57014') throw new Error('A casa está ocupada ou a operação demorou demais. Nada foi alterado; tente novamente.');
      throw new Error('A importação não foi concluída. Nenhum dado foi alterado; confira os registros e pagamentos do arquivo.');
    }
    // Backups carry no link between lançamentos and recurring incomes: rebuild it so forecasts do not count a month twice.
    const { error: linkError } = await context.supabase.rpc('link_recurring_income_entries', { h: data.household_id });
    if (linkError) throw new Error('Os dados foram importados, mas não deu para ligar as receitas recorrentes aos lançamentos. Abra a previsão e confira as receitas.');
    return result;
  });
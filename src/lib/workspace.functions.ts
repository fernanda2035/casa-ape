import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { dbError } from '@/lib/db-errors';
import { workspaceSchema, investmentProjectSchema, investmentEntrySchema, reserveSchema, marketRatesSchema } from '@/lib/workspace';

const oneReserve = { '23505': 'Você já tem uma reserva de emergência. Desmarque a outra antes.' };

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
  if (error || !row) throw dbError(error, 'Não foi possível criar o investimento.', oneReserve);
  return row.id;
});
/** Aporte, resgate ou rendimento; com also_personal, o aporte vira despesa pessoal e o resgate, receita (RPC transacional e idempotente pelo id). */
export const addInvestmentEntry = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(investmentEntrySchema).handler(async ({ context, data }) => {
  const { data: id, error } = await context.supabase.rpc('record_investment_entry', { entry_id: data.id, project: data.project_id, entry_kind: data.kind, amount: data.amount_cents, entry_date: data.entry_date, entry_description: data.description, also_personal: data.also_personal && data.kind !== 'yield' });
  if (error || !id) throw dbError(error, 'Não foi possível registrar o movimento.');
  return id;
});
/** Apagar o movimento apaga também o lançamento ligado a ele no Pessoal (gatilho no banco). */
export const deleteInvestmentEntry = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('investment_entries').delete().eq('id', data.id).eq('created_by', context.userId).select('id');
  if (error || !rows?.length) throw dbError(error, 'Não foi possível apagar o movimento.');
  return data.id;
});
export const saveReserve = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(reserveSchema).handler(async ({ context, data }) => {
  const { data: row, error } = await context.supabase.from('investment_projects').update({ reserve_months: data.reserve_months, reserve_expense_cents: data.reserve_expense_cents, target_cents: data.target_cents }).eq('id', data.id).eq('household_id', data.household_id).eq('created_by', context.userId).eq('is_emergency_reserve', true).select('id').single();
  if (error || !row) throw dbError(error, 'Não foi possível salvar a reserva.');
  return row.id;
});
export const saveMarketRates = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(marketRatesSchema).handler(async ({ context, data }) => {
  const { data: stamp, error } = await context.supabase.rpc('set_market_rates', { ...(data.cdi_annual === null ? {} : { cdi: data.cdi_annual }), ...(data.ipca_annual === null ? {} : { ipca: data.ipca_annual }) });
  if (error || !stamp) throw dbError(error, 'Não foi possível salvar as taxas.');
  return stamp;
});
export const editInvestmentProject = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(investmentProjectSchema.extend({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { id, household_id, ...changes } = data;
  const { data: row, error } = await context.supabase.from('investment_projects').update(changes).eq('id', id).eq('household_id', household_id).eq('created_by', context.userId).select('id').single();
  if (error || !row) throw dbError(error, 'Não foi possível salvar o investimento.', oneReserve);
  return row.id;
});
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { editPlanSchema, editTransactionSchema, paymentSchema } from './payment-inputs';
import { dbError } from './db-errors';

export const editTransaction = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(editTransactionSchema).handler(async ({ context, data }) => {
  const { data: old, error: readError } = await context.supabase.from('transactions').select('household_id,category_id').eq('id', data.id).single();
  if (readError || !old) throw new Error('Lançamento não encontrado.');
  const { data: categories, error: categoryError } = await context.supabase.from('categories').select('id,kind').eq('household_id', old.household_id).in('id', [old.category_id, data.category_id]);
  if (categoryError || !categories?.some((item) => item.id === data.category_id && item.kind === categories.find((category) => category.id === old.category_id)?.kind)) throw new Error('Escolha uma categoria válida do mesmo tipo.');
  const { data: updated, error } = await context.supabase.from('transactions').update(data).eq('id', data.id).select('id').single();
  if (error || !updated) throw dbError(error, 'Não foi possível editar este lançamento.', { PGRST116: 'Você não pode editar este lançamento.' });
  return true;
});
export const editFinancialPlan = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(editPlanSchema).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc('edit_financial_plan', { plan_id_input: data.id, plan_name: data.name, plan_amount: data.amount_cents, plan_category: data.category_id, ...(data.qty === null ? {} : { plan_qty: data.qty }), plan_start: data.start_month });
  if (error) throw dbError(error, 'Não foi possível editar o plano. Se houver parcelas pagas depois da nova quantidade, use uma quantidade maior.', { P0002: 'Plano não encontrado.' });
  return true;
});
/** Ends a plan: deletes future unpaid installments and sets end_month; a plan that has not started is deleted. */
export const deleteFinancialPlan = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc('delete_financial_plan', { plan_id_input: data.id });
  if (error) throw dbError(error, 'Não foi possível encerrar o plano.', { P0002: 'Plano não encontrado.' });
  return result;
});
export const recordPayment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(paymentSchema).handler(async ({ context, data }) => {
  const table = data.target === 'transaction' ? 'transactions' : data.target === 'commitment' ? 'property_commitments' : 'property_series';
  const { data: target, error: targetError } = await context.supabase.from(table).select('household_id').eq('id', data.target_id).single();
  if (targetError || !target) throw new Error('Pagamento não encontrado.');
  const { data: existing } = await context.supabase.from('financial_payments').select('id').eq('id', data.id).maybeSingle();
  if (existing) return true;
  const { error } = await context.supabase.from('financial_payments').insert({ id: data.id, household_id: target.household_id, amount_cents: data.amount_cents, payment_date: data.payment_date, created_by: context.userId, installment_no: data.installment_no, ...(data.target === 'transaction' ? { transaction_id: data.target_id } : data.target === 'commitment' ? { commitment_id: data.target_id } : { series_id: data.target_id }) });
  if (error) throw dbError(error, 'Não foi possível registrar o pagamento.');
  return true;
});
export const undoPayment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { data: deleted, error } = await context.supabase.from('financial_payments').delete().eq('id', data.id).select('id').single();
  if (error || !deleted) throw new Error('Não foi possível desfazer o pagamento.');
  return true;
});
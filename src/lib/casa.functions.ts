import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Json } from '@/integrations/supabase/types';
import { dataTables, type Snapshot } from './casa-types';
import { z } from 'zod';
import { apartmentNameSchema, commitmentSchema, incomeSchema, inviteTokenSchema, seriesSchema } from './finance-inputs';
import { readAllRows, type Reader } from './snapshot-reader';
import { dbError } from './db-errors';
import { contractItemId } from './apartment-contract';

export const getSnapshot = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
 const result: Record<string,unknown[]> = {};
 const reader = context.supabase as unknown as Reader;
 await Promise.all(dataTables.map(async (table) => { result[table] = await readAllRows(reader, table); }));
 return result as Snapshot;
});
/** Joins a household with the short code (ABCDE-23456, with or without the hyphen) or an older uuid link. */
export const acceptInvite = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({token:inviteTokenSchema})).handler(async({context,data})=>{
 const {data:id,error}=await context.supabase.rpc('accept_invite',{token:data.token});
 if(error) throw dbError(error,'Não foi possível entrar na casa. Tente novamente.',{P0002:'Convite inválido ou expirado. Peça um código novo.','23505':'Esta conta já faz parte de uma casa.'});
 return id;
});
const entrySchema = z.object({
 id:z.string().uuid(), description:z.string().trim().min(1).max(200), category:z.string().trim().min(1).max(80),
 amount_cents:z.number().int().positive().max(1_000_000_000_000), date:z.string().date(),
 scope:z.enum(['house','personal']), nature:z.enum(['fixed','installment','variable']), paid_by_user_id:z.string().uuid(),
 account_id:z.string().uuid().nullable(), card_id:z.string().uuid().nullable(), installments:z.number().int().min(1).max(48),
}).refine((entry)=>entry.installments===1?entry.nature!=='installment':entry.nature==='installment',{message:'Use a natureza parcelada quando houver mais de uma parcela.'});
export const createEntry = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(entrySchema).handler(async({context,data})=>{

 const {data:id,error}=await context.supabase.rpc('create_entry',{entry_id:data.id,entry_description:data.description,entry_category:data.category,entry_amount_cents:data.amount_cents,entry_date:data.date,entry_scope:data.scope,entry_nature:data.nature,entry_paid_by:data.paid_by_user_id,...(data.account_id ? {entry_account:data.account_id} : {}),...(data.card_id ? {entry_card:data.card_id} : {}),entry_installments:data.installments});
 if(error) throw dbError(error,'Não foi possível salvar o lançamento. Confira a categoria, a conta ou o cartão.'); return id;
});
export const deleteEntry = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({context,data})=>{

 const {data:deleted,error}=await context.supabase.from('transactions').delete().eq('id',data.id).select('id');
 if(error||!deleted.length) throw new Error('Não foi possível excluir. O lançamento não existe ou você não tem permissão.'); return true;
});

export const saveCommitment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(commitmentSchema).handler(async ({ context, data }) => {
  const { data: existing, error: readError } = await context.supabase.from('property_commitments').select('id').eq('id', data.id).eq('household_id', data.household_id).eq('apartment_id', data.apartment_id).maybeSingle();
  if (readError) throw new Error('Não foi possível carregar o pagamento.');
  const result = existing
    ? await context.supabase.from('property_commitments').update(data).eq('id', data.id).eq('household_id', data.household_id).eq('apartment_id', data.apartment_id).select('id').single()
    : await context.supabase.from('property_commitments').insert({ ...data, created_by: context.userId }).select('id').single();
  if (result.error) throw new Error('Não foi possível salvar o pagamento. Confira sua permissão.');
  return true;
});

export const saveSeries = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(seriesSchema).handler(async ({ context, data }) => {
  const { data: existing, error: readError } = await context.supabase.from('property_series').select('id').eq('id', data.id).eq('household_id', data.household_id).eq('apartment_id', data.apartment_id).maybeSingle();
  if (readError) throw new Error('Não foi possível carregar as parcelas.');
  const result = existing
    ? await context.supabase.from('property_series').update(data).eq('id', data.id).eq('household_id', data.household_id).eq('apartment_id', data.apartment_id).select('id').single()
    : await context.supabase.from('property_series').insert({ ...data, created_by: context.userId }).select('id').single();
  if (result.error) throw new Error('Não foi possível salvar as parcelas. Confira sua permissão.');
  return true;
});

export const removeApartmentItem = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), table: z.enum(['property_commitments', 'property_series']) })).handler(async ({ context, data }) => {
  const { data: removed, error } = await context.supabase.from(data.table).delete().eq('id', data.id).select('id');
  if (error || !removed?.length) throw new Error('Não foi possível excluir este pagamento.');
  return true;
});

const apartmentOwnerOnly = 'Só a pessoa responsável pela casa pode criar, renomear, arquivar ou excluir planejamentos do apê.';
/** New apartment plan; its contract starts empty. RLS lets only the household owner insert. */
export const createApartment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid(), name: apartmentNameSchema })).handler(async ({ context, data }) => {
  const { data: row, error } = await context.supabase.from('apartments').insert({ household_id: data.household_id, name: data.name, created_by: context.userId }).select('id').single();
  if (error || !row) throw new Error(apartmentOwnerOnly);
  return row.id;
});
export const renameApartment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), name: apartmentNameSchema })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('apartments').update({ name: data.name }).eq('id', data.id).select('id');
  if (error || !rows?.length) throw new Error(apartmentOwnerOnly);
  return true;
});
/**
 * Deletes a plan without payments through delete_apartment; the database cascades its contract, schedule and works.
 * With payments or fund entries the database refuses (P0001) and the screen offers to archive.
 */
export const deleteApartment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc('delete_apartment', { apartment_id_input: data.id });
  if (error) throw dbError(error, 'Não foi possível excluir o planejamento.', { '42501': apartmentOwnerOnly });
  return true;
});
/** Archives (hides from the selector, payments keep counting) or restores a plan. RLS lets only the owner update. */
export const archiveApartment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), archived: z.boolean() })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('apartments').update({ archived_at: data.archived ? new Date().toISOString() : null }).eq('id', data.id).select('id');
  if (error || !rows?.length) throw new Error(apartmentOwnerOnly);
  return true;
});

const memberInput = z.object({ household_id: z.string().uuid(), user_id: z.string().uuid() });
/** The person responsible removes a member: the history stays and the person becomes an ex-member. */
export const removeMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(memberInput).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc('remove_member', { h: data.household_id, member: data.user_id });
  if (error) throw dbError(error, 'Não foi possível remover da casa. Tente novamente.', { P0002: 'Essa pessoa não faz parte da casa.' });
  return true;
});
/** A member leaves the house; the person responsible first passes the role on (or is alone). */
export const leaveHousehold = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc('leave_household', { h: data.household_id });
  if (error) throw dbError(error, 'Não foi possível sair da casa. Tente novamente.', { P0002: 'Você não faz parte desta casa.' });
  return true;
});
/** The person responsible passes the role to another active member and becomes a member. */
export const transferOwnership = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(memberInput).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc('transfer_ownership', { h: data.household_id, member: data.user_id });
  if (error) throw dbError(error, 'Não foi possível passar a responsabilidade. Tente novamente.');
  return true;
});

/** Income and, when asked, its monthly repetition: one database transaction, safe to retry with the same id. */
export const createIncome = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(incomeSchema).handler(async ({ context, data }) => {
  const { data: id, error } = await context.supabase.rpc('create_income', {
    entry_id: data.id, h: data.household_id, category_name: data.category, amount: data.amount_cents, entry_date: data.date,
    entry_description: data.description, entry_scope: data.scope, make_recurring: Boolean(data.repeat),
    ...(data.repeat && data.end_month ? { recurring_end: data.end_month } : {}),
  });
  if (error) throw dbError(error, 'Não foi possível salvar a receita. Nada foi gravado; tente novamente.', { CA001: 'Já existe uma categoria de despesa com esse nome.' });
  return id;
});
export const createInviteCode = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({household_id:z.string().uuid()})).handler(async({context,data})=>{
 const {data:code,error}=await context.supabase.rpc('create_invite_code',{h:data.household_id}); if(error) throw new Error('Não foi possível gerar o código.'); return `${code.slice(0,5)}-${code.slice(5)}`;
});

const contractCents = z.number().int().min(0).max(1_000_000_000_000);
const contractDate = z.string().date();
const itemId = z.string().regex(contractItemId);
const contractSchema = z.object({
  household_id: z.string().uuid(), apartment_id: z.string().uuid(), saved_today_cents: contractCents, discount_cents: contractCents,
  contract: z.object({
    price: contractCents, down_total: contractCents, down_now: contractCents, down_now_date: contractDate, down_rest_qty: z.number().int().min(0).max(120), down_rest_start: contractDate,
    m1_value: contractCents, m1_qty: z.number().int().min(0).max(240), m1_start: contractDate, m2_value: contractCents, m2_qty: z.number().int().min(0).max(240), m2_start: contractDate,
    intermediates: z.array(z.object({ id: itemId, value: contractCents, date: contractDate })).max(12),
    subsidy: contractCents, fgts_balance: contractCents, use_fgts: z.boolean(),
    financed: contractCents, annual_rate: z.number().min(0).max(1), term_months: z.number().int().min(0).max(480), caixa_first: contractCents, caixa_signing: contractDate,
    works_start: contractDate, works_end: contractDate, keys: contractDate, admin_fee: contractCents, insurance: contractCents, correction_rate: z.number().min(0).max(1),
    fees_total: contractCents, fees_installment: contractCents, fees_qty: z.number().int().min(0).max(240), fees_start: contractDate,
    extras: z.array(z.object({ id: itemId, name: z.string().trim().min(1).max(160), amount: contractCents, date: contractDate })).max(20),
    proposal_income: contractCents, monthly_income: contractCents, condo: contractCents, iptu: contractCents,
  }).refine((c) => c.down_now <= c.down_total, { message: 'A parte paga de uma vez não pode passar da entrada total.' })
    .refine((c) => new Set([...c.intermediates, ...c.extras].map((item) => item.id)).size === c.intermediates.length + c.extras.length, { message: 'Itens do contrato repetidos. Recarregue a página.' }),
});

/** Saves the contract terms and rebuilds the apartment schedule in one database transaction (save_contract), keeping every item that already has a payment. */
export const saveContract = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(contractSchema).handler(async ({ context, data }) => {
  const { contractSchedule } = await import('./apartment-contract');
  const { error } = await context.supabase.rpc('save_contract', {
    h: data.household_id, apt: data.apartment_id, saved_today: data.saved_today_cents, discount: data.discount_cents,
    contract: data.contract as unknown as Json, items: contractSchedule(data.contract) as unknown as Json,
  });
  if (error) throw dbError(error, 'Não foi possível salvar o contrato. Nada foi alterado; tente novamente.', {
    '42501': 'Só a pessoa responsável pela casa pode alterar o apê.',
    P0002: 'Este planejamento do apê não existe mais. Atualize a página.',
  });
  return true;
});

const homeItemSchema = z.object({
  id: z.string().uuid(), household_id: z.string().uuid(), name: z.string().trim().min(1).max(160), category: z.string().trim().min(1).max(60),
  priority: z.number().int().min(1).max(3), estimated_cents: z.number().int().min(0).max(1_000_000_000), have: z.boolean(), bought: z.boolean(),
  paid_cents: z.number().int().min(0).max(1_000_000_000).nullable(), notes: z.string().trim().max(300).nullable(),
  link: z.string().trim().max(500).regex(/^https?:\/\//i, 'O link precisa começar com http:// ou https://').nullable(), store: z.string().trim().max(120).nullable(), quantity: z.number().int().min(1).max(99),
});
export const saveHomeItem = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(homeItemSchema).handler(async ({ context, data }) => {
  const { error } = await context.supabase.from('home_items').upsert({ ...data, created_by: context.userId });
  if (error) throw new Error('Não foi possível salvar o item.');
  return true;
});
export const deleteHomeItem = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.from('home_items').delete().eq('id', data.id);
  if (error) throw new Error('Não foi possível remover o item.');
  return true;
});

export const createCard = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid(), name: z.string().trim().min(1).max(80), due_day: z.number().int().min(1).max(31) })).handler(async ({ context, data }) => {
  const { data: row, error } = await context.supabase.from('cards').insert({ household_id: data.household_id, name: data.name, due_day: data.due_day, total_debt_cents: 0, scope: 'personal', created_by: context.userId }).select('id').single();
  if (error) throw new Error('Não foi possível criar o cartão.');
  return row.id;
});
export const setEntryCard = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), card_id: z.string().uuid().nullable() })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('transactions').update({ card_id: data.card_id, ...(data.card_id ? { account_id: null } : {}) }).eq('id', data.id).select('id');
  if (error || !rows.length) throw new Error('Não foi possível trocar o cartão deste gasto.');
  return true;
});

export const setCardPayment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid(), card_id: z.string().uuid(), month: z.string().regex(/^\d{4}-\d{2}-01$/), amount_cents: z.number().int().min(0).max(1_000_000_000).nullable() })).handler(async ({ context, data }) => {
  const db = context.supabase;
  if (data.amount_cents === null) {
    const { error } = await db.from('card_monthly_payments').delete().eq('card_id', data.card_id).eq('month', data.month);
    if (error) throw new Error('Não foi possível desfazer o pagamento.');
    return true;
  }
  const { error } = await db.from('card_monthly_payments').upsert({ household_id: data.household_id, card_id: data.card_id, month: data.month, amount_cents: data.amount_cents, scope: 'personal', created_by: context.userId }, { onConflict: 'card_id,month' });
  if (error) throw new Error('Não foi possível salvar o pagamento da fatura.');
  return true;
});

export const deleteRecurringIncome = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.from('recurring_incomes').delete().eq('id', data.id);
  if (error) throw new Error('Não foi possível parar a repetição.');
  return true;
});
export const setOpeningBalance = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid(), cents: z.number().int().min(-100_000_000_000).max(100_000_000_000) })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('households').update({ opening_balance_cents: data.cents }).eq('id', data.household_id).select('id');
  if (error || !rows?.length) throw new Error('Só a pessoa responsável pela casa pode alterar o saldo inicial.');
  return true;
});

export const saveFundEntry = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({
  household_id: z.string().uuid(), apartment_id: z.string().uuid(), entry_date: z.string().date(), kind: z.enum(['deposit', 'expense']),
  purpose: z.enum(['pagamento', 'moveis', 'eletro', 'conserto', 'outro']), description: z.string().trim().min(1).max(200),
  amount_cents: z.number().int().min(1).max(100_000_000_000), owner_user_id: z.string().uuid(),
})).handler(async ({ context, data }) => {
  const { error } = await context.supabase.from('apartment_fund_entries').insert({ ...data, purpose: data.kind === 'deposit' ? 'outro' : data.purpose, created_by: context.userId });
  if (error) throw new Error('Não foi possível salvar na caixinha.');
  return true;
});
export const deleteFundEntry = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.from('apartment_fund_entries').delete().eq('id', data.id);
  if (error) throw new Error('Não foi possível apagar.');
  return true;
});

export const setHomeListSaved = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ household_id: z.string().uuid(), cents: z.number().int().min(0).max(100_000_000_000) })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('households').update({ home_list_saved_cents: data.cents }).eq('id', data.household_id).select('id');
  if (error || !rows?.length) throw new Error('Só a pessoa responsável pela casa pode alterar quanto já foi juntado.');
  return true;
});

export const setCardDueDay = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), due_day: z.number().int().min(1).max(31) })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('cards').update({ due_day: data.due_day }).eq('id', data.id).select('id');
  if (error || !rows.length) throw new Error('Não foi possível mudar o vencimento do cartão.');
  return true;
});

/** Moves an expense to a new due day; with `series`, also the later entries of the same plan (plan_id). One database transaction. */
export const setEntryDueDay = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), due_day: z.number().int().min(1).max(31), series: z.boolean() })).handler(async ({ context, data }) => {
  const { data: changed, error } = await context.supabase.rpc('set_entry_due_day', { entry_id: data.id, due_day: data.due_day, whole_series: data.series });
  if (error) throw dbError(error, 'Não foi possível mudar o vencimento.', { P0002: 'Gasto não encontrado.', '42501': 'Você não pode mudar o vencimento de todas essas parcelas.' });
  return changed;
});

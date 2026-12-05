import { withDueDay } from './casa-types';
import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { dataTables, type Snapshot } from './casa-types';
import { z } from 'zod';
import { apartmentNameSchema, apartmentSchema, commitmentSchema, incomeSchema, seriesSchema } from './finance-inputs';

export const getSnapshot = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {

 const result: Record<string,unknown[]> = {};
 await Promise.all(dataTables.map(async table=>{
  const all:unknown[]=[]; let start=0;
  for(;;){ const {data,error}=await context.supabase.from(table).select('*').range(start,start+499); if(error) throw new Error('Não foi possível carregar os dados.'); all.push(...data); if(data.length<500) break; start+=500; }
  result[table]=all;
 }));
 return result as Snapshot;
});
export const createHouse = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({name:z.string().trim().min(1).max(100)})).handler(async({context,data})=>{
 const {data:id,error}=await context.supabase.rpc('create_household',{house_name:data.name}); if(error) throw new Error(error.message); return id;
});
export const invitePartner = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({household_id:z.string().uuid(),email:z.string().trim().email().max(254)})).handler(async({context,data})=>{
 const {data:token,error}=await context.supabase.rpc('create_invite',{h:data.household_id,recipient:data.email}); if(error) throw new Error(error.message); return token;
});
export const acceptInvite = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({token:z.string().uuid()})).handler(async({context,data})=>{
 const {data:id,error}=await context.supabase.rpc('accept_invite',{token:data.token}); if(error) throw new Error(error.message); return id;
});
const entrySchema = z.object({
 id:z.string().uuid(), description:z.string().trim().min(1).max(200), category:z.string().trim().min(1).max(80),
 amount_cents:z.number().int().positive().max(1_000_000_000_000), date:z.string().date(),
 scope:z.enum(['house','personal']), nature:z.enum(['fixed','installment','variable']), paid_by_user_id:z.string().uuid(),
 account_id:z.string().uuid().nullable(), card_id:z.string().uuid().nullable(), installments:z.number().int().min(1).max(48),
}).refine((entry)=>entry.installments===1?entry.nature!=='installment':entry.nature==='installment',{message:'Use a natureza parcelada quando houver mais de uma parcela.'});
export const createEntry = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(entrySchema).handler(async({context,data})=>{

 const {data:id,error}=await context.supabase.rpc('create_entry',{entry_id:data.id,entry_description:data.description,entry_category:data.category,entry_amount_cents:data.amount_cents,entry_date:data.date,entry_scope:data.scope,entry_nature:data.nature,entry_paid_by:data.paid_by_user_id,...(data.account_id ? {entry_account:data.account_id} : {}),...(data.card_id ? {entry_card:data.card_id} : {}),entry_installments:data.installments});
 if(error) throw new Error(error.message); return id;
});
export const updateEntry = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({
 id:z.string().uuid(),description:z.string().trim().min(1).max(200),amount_cents:z.number().int().positive().max(1_000_000_000_000),date:z.string().date(),scope:z.enum(['house','personal']),
})).handler(async({context,data})=>{

 const {data:updated,error}=await context.supabase.from('transactions').update({description:data.description,amount_cents:data.amount_cents,date:data.date,scope:data.scope}).eq('id',data.id).select('id');
 const row = updated?.[0];
  if(error || !row) throw new Error('Não foi possível editar. O lançamento não existe ou você não tem permissão.'); return row.id;
});
export const deleteEntry = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({context,data})=>{

 const {data:deleted,error}=await context.supabase.from('transactions').delete().eq('id',data.id).select('id');
 if(error||!deleted.length) throw new Error('Não foi possível excluir. O lançamento não existe ou você não tem permissão.'); return true;
});

export const saveApartment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(apartmentSchema).handler(async ({ context, data }) => {
  const { data: existing, error: readError } = await context.supabase.from('property_plan').select('*').eq('household_id', data.household_id).eq('apartment_id', data.apartment_id).maybeSingle();
  if (readError) throw new Error('Não foi possível carregar o plano do apê.');
  const old = existing?.assumptions;
  const assumptions = { ...(old && typeof old === 'object' && !Array.isArray(old) ? old : {}), total_price_cents: data.total_price_cents, discount_cents: data.discount_cents, keys_date: data.keys_date };
  const payload = { saved_today_cents: data.saved_today_cents, assumptions };
  const result = existing
    ? await context.supabase.from('property_plan').update(payload).eq('household_id', data.household_id).eq('apartment_id', data.apartment_id).select('apartment_id').single()
    : await context.supabase.from('property_plan').insert({ ...payload, household_id: data.household_id, apartment_id: data.apartment_id, created_by: context.userId }).select('apartment_id').single();
  if (result.error) throw new Error('Não foi possível salvar. Só a pessoa responsável pela casa pode alterar o apê.');
  return true;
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

const apartmentOwnerOnly = 'Só a pessoa responsável pela casa pode criar, renomear ou excluir planejamentos do apê.';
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
/** Deletes the plan; the database cascades its contract, schedule, payments, works and fund. */
export const deleteApartment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.from('apartments').delete().eq('id', data.id).select('id');
  if (error || !rows?.length) throw new Error(apartmentOwnerOnly);
  return true;
});

export const createIncome = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(incomeSchema).handler(async ({ context, data }) => {
  const { data: existingEntry, error: lookupError } = await context.supabase.from('transactions').select('id').eq('id', data.id).maybeSingle();
  if (lookupError) throw new Error('Não foi possível verificar a entrada.');
  if (existingEntry) return existingEntry.id;
  const { data: existing, error: categoryError } = await context.supabase.from('categories').select('id,kind').eq('household_id', data.household_id).ilike('name', data.category).maybeSingle();
  if (categoryError) throw new Error('Não foi possível consultar a categoria.');
  if (existing && existing.kind !== 'income') throw new Error('Já existe uma categoria de despesa com esse nome.');
  let categoryId = existing?.id;
  if (!categoryId) {
    const { data: created, error } = await context.supabase.from('categories').insert({ household_id: data.household_id, name: data.category, kind: 'income', created_by: context.userId }).select('id').single();
    if (error) {
      const { data: concurrent } = await context.supabase.from('categories').select('id').eq('household_id', data.household_id).eq('kind', 'income').ilike('name', data.category).maybeSingle();
      categoryId = concurrent?.id;
    } else categoryId = created.id;
  }
  if (!categoryId) throw new Error('Não foi possível salvar a categoria.');
  const { error } = await context.supabase.from('transactions').insert({ id: data.id, household_id: data.household_id, description: data.description, amount_cents: data.amount_cents, date: data.date, scope: data.scope, nature: 'variable', category_id: categoryId, paid_by_user_id: context.userId, created_by: context.userId });
  if (error) throw new Error('Não foi possível salvar a receita. Tente novamente.');
  if (data.repeat) {
    const { error: repeatError } = await context.supabase.from('recurring_incomes').insert({ household_id: data.household_id, description: data.description, category_id: categoryId, amount_cents: data.amount_cents, scope: data.scope, paid_by_user_id: context.userId, start_month: `${data.date.slice(0, 7)}-01`, end_month: data.end_month ? `${data.end_month.slice(0, 7)}-01` : null, created_by: context.userId });
    if (repeatError) throw new Error('A receita foi salva, mas não deu para deixar ela recorrente.');
  }
  return data.id;
});
export const createInviteCode = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({household_id:z.string().uuid()})).handler(async({context,data})=>{
 const {data:code,error}=await context.supabase.rpc('create_invite_code',{h:data.household_id}); if(error) throw new Error('Não foi possível gerar o código.'); return `${code.slice(0,5)}-${code.slice(5)}`;
});

const contractCents = z.number().int().min(0).max(1_000_000_000_000);
const contractDate = z.string().date();
const contractSchema = z.object({
  household_id: z.string().uuid(), apartment_id: z.string().uuid(), saved_today_cents: contractCents, discount_cents: contractCents,
  contract: z.object({
    price: contractCents, down_total: contractCents, down_now: contractCents, down_now_date: contractDate, down_rest_qty: z.number().int().min(0).max(120), down_rest_start: contractDate,
    m1_value: contractCents, m1_qty: z.number().int().min(0).max(240), m1_start: contractDate, m2_value: contractCents, m2_qty: z.number().int().min(0).max(240), m2_start: contractDate,
    intermediates: z.array(z.object({ value: contractCents, date: contractDate })).max(12),
    subsidy: contractCents, fgts_balance: contractCents, use_fgts: z.boolean(),
    financed: contractCents, annual_rate: z.number().min(0).max(1), term_months: z.number().int().min(0).max(480), caixa_first: contractCents, caixa_signing: contractDate,
    works_start: contractDate, works_end: contractDate, keys: contractDate, admin_fee: contractCents, insurance: contractCents, correction_rate: z.number().min(0).max(1),
    fees_total: contractCents, fees_installment: contractCents, fees_qty: z.number().int().min(0).max(240), fees_start: contractDate,
    extras: z.array(z.object({ name: z.string().trim().min(1).max(160), amount: contractCents, date: contractDate })).max(20),
    proposal_income: contractCents, monthly_income: contractCents, condo: contractCents, iptu: contractCents,
  }).refine((c) => c.down_now <= c.down_total, { message: 'A parte paga de uma vez não pode passar da entrada total.' }),
});

/** Saves the contract terms and rebuilds the apartment schedule, keeping every item that already has a payment. */
export const saveContract = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(contractSchema).handler(async ({ context, data }) => {
  const { contractSchedule } = await import('./apartment-contract');
  const db = context.supabase;
  const h = data.household_id;
  const apt = data.apartment_id;
  const { data: existing, error: readError } = await db.from('property_plan').select('*').eq('household_id', h).eq('apartment_id', apt).maybeSingle();
  if (readError) throw new Error('Não foi possível carregar o plano do apê.');
  const old = existing?.assumptions && typeof existing.assumptions === 'object' && !Array.isArray(existing.assumptions) ? existing.assumptions as Record<string, unknown> : {};
  const oldIds = (old['contract_ids'] && typeof old['contract_ids'] === 'object' ? old['contract_ids'] : {}) as Record<string, string>;
  const ids: Record<string, string> = {};
  const fail = () => { throw new Error('Não foi possível salvar. Só a pessoa responsável pela casa pode alterar o apê.'); };
  for (const item of contractSchedule(data.contract)) {
    const id = oldIds[item.key] ?? crypto.randomUUID();
    ids[item.key] = id;
    const { error } = item.table === 'commitment'
      ? await db.from('property_commitments').upsert({ id, household_id: h, apartment_id: apt, name: item.name, kind: item.kind, amount_cents: item.amount_cents, original_date: item.date, counts_in_goal: item.counts_in_goal, created_by: context.userId })
      : await db.from('property_series').upsert({ id, household_id: h, apartment_id: apt, name: item.name, kind: item.kind, monthly_cents: item.monthly_cents, qty: item.qty, start_original: item.start, corrected: item.corrected, counts_in_goal: item.counts_in_goal, created_by: context.userId });
    if (error) fail();
  }
  for (const [key, id] of Object.entries(oldIds)) {
    if (ids[key]) continue;
    const { data: payments } = await db.from('financial_payments').select('id').or(`commitment_id.eq.${id},series_id.eq.${id}`).limit(1);
    const { data: monthsPaid } = await db.from('property_series_payments').select('series_id').eq('series_id', id).eq('paid', true).limit(1);
    if (payments?.length || monthsPaid?.length) { ids[key] = id; continue; }
    await db.from('property_commitments').delete().eq('id', id).eq('apartment_id', apt).eq('paid', false);
    await db.from('property_series').delete().eq('id', id).eq('apartment_id', apt).eq('paid', false);
  }
  const assumptions = { ...old, contract: data.contract, contract_ids: ids, total_price_cents: data.contract.price, discount_cents: data.discount_cents, keys_date: data.contract.keys, annual_correction_rate: data.contract.correction_rate, correction_base_month: `${data.contract.down_now_date.slice(0, 7)}-01` };
  const payload = { saved_today_cents: data.saved_today_cents, assumptions };
  const result = existing
    ? await db.from('property_plan').update(payload).eq('household_id', h).eq('apartment_id', apt).select('apartment_id').single()
    : await db.from('property_plan').insert({ ...payload, household_id: h, apartment_id: apt, created_by: context.userId }).select('apartment_id').single();
  if (result.error) fail();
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

/** Moves an expense to a new due day; for installments or monthly repeats, also moves the later ones of the same series. */
export const setEntryDueDay = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), due_day: z.number().int().min(1).max(31), series: z.boolean() })).handler(async ({ context, data }) => {
  const db = context.supabase;
  const { data: base, error } = await db.from('transactions').select('id, household_id, description, category_id, created_by, installment_total, date').eq('id', data.id).single();
  if (error || !base) throw new Error('Gasto não encontrado.');
  let targets = [{ id: base.id, date: base.date }];
  if (data.series) {
    const { data: rows } = await db.from('transactions').select('id, date').eq('household_id', base.household_id).eq('description', base.description).eq('category_id', base.category_id).eq('created_by', base.created_by).eq('installment_total', base.installment_total).gte('date', `${base.date.slice(0, 7)}-01`);
    targets = rows ?? targets;
  }
  for (const t of targets) {
    const date = withDueDay(t.date, data.due_day);
    const { error: upErr } = await db.from('transactions').update({ date }).eq('id', t.id);
    if (upErr) throw new Error('Não foi possível mudar o vencimento.');
  }
  return targets.length;
});

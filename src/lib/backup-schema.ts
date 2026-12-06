import { z } from 'zod';
import type { Json } from '@/integrations/supabase/types';

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
export const backupTables = ['households', 'categories', 'accounts', 'cards', 'plans', 'transactions', 'recurring_incomes', 'card_purchases', 'card_payment_plan', 'card_monthly_payments', 'apartments', 'property_plan', 'property_commitments', 'property_series', 'property_series_payments', 'financial_payments', 'works_progress', 'apartment_fund_entries', 'home_items'] as const;
export type BackupTable = typeof backupTables[number];
/** Tables that belong to one apartment plan; each row carries apartment_id since version 2. */
export const apartmentScopedTables = ['property_plan', 'property_commitments', 'property_series', 'property_series_payments', 'works_progress', 'apartment_fund_entries'] as const;
/** Version 1 had no apartments table and no apartment_id: one plan per household. */
export const backupTablesV1 = backupTables.filter((t): t is Exclude<BackupTable, 'apartments'> => t !== 'apartments');

// One specification feeds both Zod and the database validator. No arbitrary JSON fields.
export type FieldSpec = { type: 'string' | 'number' | 'boolean' | 'object' | 'array'; nullable?: boolean; optional?: boolean; min?: number; max?: number; pattern?: string; format?: 'date' | 'datetime' | 'month' | 'url'; enum?: (string | number)[]; integer?: boolean; fields?: Record<string, FieldSpec>; items?: FieldSpec; values?: FieldSpec };
const text = (max: number, min = 1): FieldSpec => ({ type: 'string', min, max });
const integer = (min: number, max = 1_000_000_000_000): FieldSpec => ({ type: 'number', integer: true, min, max });
const money = integer(0);
const positive = integer(1);
const bool: FieldSpec = { type: 'boolean' };
const date: FieldSpec = { type: 'string', format: 'date' };
const month: FieldSpec = { type: 'string', format: 'month' };
const localId: FieldSpec = { type: 'string', pattern: '^[a-z_]+-[1-9][0-9]*$', max: 80 };
/** Who a row belongs to: "eu" is whoever exported; other people are numbered. Version 1 files said parceiro:N. */
const person: FieldSpec = { type: 'string', pattern: '^(eu|parceiro:[1-9][0-9]*)$' };
const personV2: FieldSpec = { type: 'string', pattern: '^(eu|pessoa:[1-9][0-9]*)$' };
/** The same specification with version 2 person labels (pessoa:N). */
const withPersonV2 = (s: FieldSpec): FieldSpec => s === person ? personV2 : s.fields ? { ...s, fields: Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, withPersonV2(v)])) } : s;
const scope: FieldSpec = { type: 'string', enum: ['house', 'personal'] };
const choice = (...values: string[]): FieldSpec => ({ type: 'string', enum: values });
const nullable = (s: FieldSpec): FieldSpec => ({ ...s, nullable: true });
const optional = (s: FieldSpec): FieldSpec => ({ ...s, optional: true });
const rate: FieldSpec = { type: 'number', min: 0, max: 1 };
const object = (fields: Record<string, FieldSpec>): FieldSpec => ({ type: 'object', fields });
const list = (items: FieldSpec, max = 10000): FieldSpec => ({ type: 'array', items, max });
const identity = { id: localId, created_by: person };
const contract = object({
  price: money, down_total: money, down_now: money, down_now_date: date, down_rest_qty: integer(0, 120), down_rest_start: date,
  m1_value: money, m1_qty: integer(0, 240), m1_start: date, m2_value: money, m2_qty: integer(0, 240), m2_start: date,
  intermediates: list(object({ value: money, date }), 12), subsidy: money, fgts_balance: money, use_fgts: bool,
  financed: money, annual_rate: rate, term_months: integer(0, 480), caixa_first: money, caixa_signing: date,
  works_start: date, works_end: date, keys: date, admin_fee: money, insurance: money, correction_rate: rate,
  fees_total: money, fees_installment: money, fees_qty: integer(0, 240), fees_start: date,
  extras: list(object({ name: text(160), amount: money, date }), 20), proposal_income: money, monthly_income: money, condo: money, iptu: money,
});
const assumptionFields = (c: FieldSpec) => object({
  contract: optional(c), contract_ids: optional({ type: 'object', values: localId }),
  total_price_cents: optional(money), discount_cents: optional(money), keys_date: optional(date),
  annual_correction_rate: optional(rate), correction_base_month: optional(month),
});
/** Version 1 contracts: intermediates and extras without ids. */
const assumptionSpecV1 = assumptionFields(contract);
/** Version 2: intermediates and extras may carry their stable id (a random uuid, or int1/extra1 from older saves). */
const contractItemId: FieldSpec = { type: 'string', pattern: '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|int[1-9][0-9]*|extra[1-9][0-9]*)$', max: 40, optional: true };
const contractV2 = object({
  ...contract.fields,
  intermediates: list(object({ id: contractItemId, value: money, date }), 12),
  extras: list(object({ id: contractItemId, name: text(160), amount: money, date }), 20),
});
export const assumptionSpec = assumptionFields(contractV2);
const rowSpecsV1: Record<Exclude<BackupTable, 'apartments'>, FieldSpec> = {
  households: object({ name: text(100), opening_balance_cents: integer(-1_000_000_000_000), home_list_saved_cents: money }),
  categories: object({ ...identity, name: text(80), kind: choice('income', 'expense'), monthly_cap_cents: nullable(money) }),
  accounts: object({ ...identity, name: text(80), kind: choice('bank', 'card'), due_day: nullable(integer(1, 31)) }),
  cards: object({ ...identity, name: text(80), due_day: integer(1, 31), closing_day: nullable(integer(1, 31)), total_debt_cents: money, scope }),
  plans: object({ ...identity, name: text(160), amount_cents: positive, qty: nullable(integer(1, 600)), category_id: localId, owner_user_id: person, start_month: month, end_month: nullable(month), cut_candidate: bool, cut_type: nullable(text(80, 0)), cut_decision: bool, payment_method: choice('pix_debit', 'loan', 'card_in_bill', 'tbd'), scope }),
  transactions: object({ ...identity, date, description: text(200), amount_cents: positive, category_id: localId, paid_by_user_id: person, account_id: nullable(localId), card_id: nullable(localId), scope, nature: choice('fixed', 'installment', 'variable'), installment_no: integer(1, 600), installment_total: integer(1, 600), plan_id: nullable(localId) }),
  recurring_incomes: object({ ...identity, description: text(200), category_id: localId, amount_cents: positive, scope, paid_by_user_id: person, start_month: date, end_month: nullable(date) }),
  card_purchases: object({ ...identity, description: text(200), card_id: nullable(localId), category_id: localId, total_cents: positive, installments: integer(1, 600), first_month: month, scope }),
  card_payment_plan: object({ ...identity, month, amount_cents: money, scope }),
  card_monthly_payments: object({ ...identity, card_id: localId, month, amount_cents: money, scope }),
  property_plan: object({ created_by: person, manual_variable_cents: money, saved_today_cents: money, count_other_cards: bool, count_card_payments: bool, scenario: choice('original', 'adiado'), plan_start_month: nullable(month), assumptions: assumptionSpecV1 }),
  property_commitments: object({ ...identity, name: text(160), amount_cents: money, original_date: date, scenario_date: nullable(date), paid: bool, kind: choice('sinal', 'entrada', 'avaliacao', 'custas', 'mensal', 'intermediaria', 'assinatura_caixa', 'chaves'), counts_in_goal: bool }),
  property_series: object({ ...identity, name: text(160), monthly_cents: money, qty: integer(1, 600), start_original: month, start_scenario: nullable(month), corrected: bool, kind: text(80), counts_in_goal: bool, paid: bool }),
  property_series_payments: object({ created_by: person, series_id: localId, month, paid: bool }),
  financial_payments: object({ ...identity, transaction_id: nullable(localId), commitment_id: nullable(localId), series_id: nullable(localId), installment_no: integer(1, 600), amount_cents: positive, payment_date: date }),
  works_progress: object({ created_by: person, month, estimated_pct: { type: 'number', min: 0, max: 100 }, measured_pct: nullable({ type: 'number', min: 0, max: 100 }) }),
  apartment_fund_entries: object({ ...identity, entry_date: date, kind: choice('deposit', 'expense'), purpose: choice('pagamento', 'moveis', 'eletro', 'conserto', 'outro'), description: text(200), amount_cents: positive, owner_user_id: person }),
  home_items: object({ ...identity, name: text(160), category: text(60), priority: integer(1, 3), estimated_cents: money, have: bool, bought: bool, paid_cents: nullable(money), notes: nullable(text(300, 0)), link: nullable({ type: 'string', format: 'url', max: 500 }), store: nullable(text(120, 0)), quantity: integer(1, 99) }),
};
const scoped = (t: string) => (apartmentScopedTables as readonly string[]).includes(t);
export const rowSpecs: Record<BackupTable, FieldSpec> = Object.fromEntries(Object.entries({
  ...Object.fromEntries(backupTablesV1.map(t => [t, scoped(t) ? object({ ...rowSpecsV1[t].fields, apartment_id: localId }) : rowSpecsV1[t]])) as Record<Exclude<BackupTable, 'apartments'>, FieldSpec>,
  property_plan: object({ ...rowSpecsV1.property_plan.fields, assumptions: assumptionSpec, apartment_id: localId }),
  apartments: object({ ...identity, name: text(80) }),
}).map(([t, spec]) => [t, withPersonV2(spec)])) as Record<BackupTable, FieldSpec>;
const header = (version: number) => ({ app: { type: 'string', enum: ['casa-ape'] } as FieldSpec, schema_version: { type: 'number', enum: [version] } as FieldSpec, exported_at: { type: 'string', format: 'datetime' } as FieldSpec });
/** Version 1, still accepted on import: exactly the original specification (backup_spec_v1 in SQL). */
export const backupSpecV1 = object({ ...header(1), data: object(Object.fromEntries(backupTablesV1.map(t => [t, list(rowSpecsV1[t], t === 'households' || t === 'property_plan' ? 1 : 10000)]))) });
/** Version 2: apartments plus apartment_id on each apartment table (backup_spec_v2 in SQL). */
export const backupSpec = object({ ...header(2), data: object(Object.fromEntries(backupTables.map(t => [t, list(rowSpecs[t], t === 'households' ? 1 : t === 'apartments' ? 100 : 10000)]))) });

function schemaFromSpec(s: FieldSpec): z.ZodTypeAny {
  let schema: z.ZodTypeAny;
  switch (s.type) {
    case 'boolean': schema = z.boolean(); break;
    case 'number': {
      let n = z.number().finite();
      if (s.integer) n = n.int();
      if (s.min !== undefined) n = n.min(s.min);
      if (s.max !== undefined) n = n.max(s.max);
      schema = n; break;
    }
    case 'string': {
      let str = z.string();
      if (s.min !== undefined) str = str.min(s.min);
      if (s.max !== undefined) str = str.max(s.max);
      if (s.pattern) str = str.regex(new RegExp(s.pattern));
      if (s.format === 'date' || s.format === 'month') str = str.date();
      if (s.format === 'datetime') str = str.datetime({ offset: true });
      if (s.format === 'url') str = str.url();
      schema = s.format === 'month' ? str.refine(v => v.endsWith('-01'), 'O mês deve começar no dia 01.') : s.format === 'url' ? str.refine(v => /^https?:\/\/[^\s<>"']+$/i.test(v), 'Use um link http ou https.') : str;
      break;
    }
    case 'array': schema = z.array(s.items ? schemaFromSpec(s.items) : z.never()).max(s.max ?? 10000); break;
    case 'object': schema = s.values ? z.record(z.string().regex(/^[a-z][a-z0-9_]{0,79}$/), schemaFromSpec(s.values)).refine(v => Object.keys(v).length <= 200) : z.object(Object.fromEntries(Object.entries(s.fields ?? {}).map(([k, v]) => [k, schemaFromSpec(v)]))).strict(); break;
  }
  if (s.enum) schema = schema.refine(v => s.enum?.includes(v as string | number) ?? false, 'Valor não permitido.');
  if (s.nullable) schema = schema.nullable();
  if (s.optional) schema = schema.optional();
  return schema;
}

export type PortableRow = Record<string, Json | undefined>;
export type Backup = { app: 'casa-ape'; schema_version: 2; exported_at: string; data: Record<BackupTable, PortableRow[]> };
type BackupV1 = { app: 'casa-ape'; schema_version: 1; exported_at: string; data: Record<Exclude<BackupTable, 'apartments'>, PortableRow[]> };
export const V1_APARTMENT_ID = 'apartments-1';
/** A version 1 file becomes version 2 with one apartment, "Meu apê", holding every apartment row. Same rule as the SQL importer. */
export function upgradeBackupV1(backup: BackupV1): Backup {
  // parceiro:N (version 1) is read as pessoa:N (version 2).
  const relabel = (row: PortableRow): PortableRow => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, (personFields as readonly string[]).includes(k) && typeof v === 'string' ? v.replace(/^parceiro:/, 'pessoa:') : v]));
  const data = Object.fromEntries(Object.entries(backup.data).map(([t, list]) => [t, list.map(relabel)])) as Record<BackupTable, PortableRow[]>;
  data.apartments = [{ id: V1_APARTMENT_ID, created_by: 'eu', name: 'Meu apê' }];
  for (const t of apartmentScopedTables) data[t] = data[t].map(row => ({ ...row, apartment_id: V1_APARTMENT_ID }));
  return { app: 'casa-ape', schema_version: 2, exported_at: backup.exported_at, data };
}
const backupV1Schema = schemaFromSpec(backupSpecV1);
export const references: Record<string, BackupTable> = { apartment_id: 'apartments', category_id: 'categories', account_id: 'accounts', card_id: 'cards', plan_id: 'plans', transaction_id: 'transactions', commitment_id: 'property_commitments', series_id: 'property_series' };
export const personFields = ['created_by', 'paid_by_user_id', 'owner_user_id'] as const;
const backupV2Schema = schemaFromSpec(backupSpec).superRefine((input, ctx) => {
  const value = input as Backup;
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (value.data.households.length !== 1) issue('O backup precisa conter uma casa.');
  const ids = new Map<BackupTable, Set<string>>();
  for (const table of backupTables) {
    const seen = new Set<string>();
    for (const row of value.data[table]) {
      const id = row['id'];
      if (typeof id === 'string') {
        if (!id.startsWith(`${table}-`) || seen.has(id)) issue('Identificador local duplicado ou inválido.');
        seen.add(id);
      }
    }
    ids.set(table, seen);
  }
  for (const table of backupTables) for (const row of value.data[table]) {
    for (const [field, target] of Object.entries(references)) {
      const id = row[field];
      if (typeof id === 'string' && !ids.get(target)?.has(id)) issue(`Ligação ausente: ${field}.`);
    }
    if (table === 'transactions' && Number(row['installment_no']) > Number(row['installment_total'])) issue('Número de parcela inválido.');
    if (table === 'financial_payments' && ['transaction_id', 'commitment_id', 'series_id'].filter(f => row[f] !== null).length !== 1) issue('O pagamento precisa ter um único destino.');
    if ((table === 'plans' || table === 'recurring_incomes') && typeof row['end_month'] === 'string' && typeof row['start_month'] === 'string' && row['end_month'] < row['start_month']) issue('Fim anterior ao início.');
    if (table === 'property_plan') {
      const a = row['assumptions'] as Record<string, unknown>;
      const c = a['contract'] as Record<string, unknown> | undefined;
      if (c && Number(c['down_now']) > Number(c['down_total'])) issue('Entrada à vista maior que a entrada total.');
      for (const id of Object.values((a['contract_ids'] ?? {}) as Record<string, string>)) if (!ids.get('property_commitments')?.has(id) && !ids.get('property_series')?.has(id)) issue('Ligação do contrato ausente.');
    }
    // The database has natural unique keys too; reject duplicates in the preview.
  }
  const seriesApartment = new Map(value.data.property_series.map(row => [row['id'], row['apartment_id']]));
  if (value.data.property_series_payments.some(row => seriesApartment.get(row['series_id']) !== row['apartment_id'])) issue('Parcela paga ligada a outro planejamento.');
  for (const [table, fields] of [['property_plan', ['apartment_id']], ['works_progress', ['apartment_id', 'month']], ['property_series_payments', ['series_id', 'month']], ['card_monthly_payments', ['card_id', 'month', 'scope']], ['card_payment_plan', ['month', 'scope']]] as [BackupTable, string[]][]) {
    const seen = new Set<string>();
    for (const row of value.data[table]) { const key = JSON.stringify(fields.map(f => row[f])); if (seen.has(key)) issue('Registro mensal duplicado.'); seen.add(key); }
  }
});

/** Accepts version 2, or version 1 upgraded to version 2 before the same checks. */
export const backupSchema = z.preprocess((input) => {
  if (!input || typeof input !== 'object' || (input as { schema_version?: unknown }).schema_version !== 1) return input;
  const v1 = backupV1Schema.safeParse(input);
  return v1.success ? upgradeBackupV1(v1.data as BackupV1) : input;
}, backupV2Schema);
export function parseBackup(input: unknown): Backup { return backupSchema.parse(input) as Backup; }
export function parseBackupText(text: string): Backup {
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) throw new Error('O arquivo ultrapassa 5 MB.');
  try { return parseBackup(JSON.parse(text)); }
  catch { throw new Error('Backup inválido: confira o formato Casa & Apê, a versão (1 ou 2) e as ligações entre registros.'); }
}
export function otherResponsibleCount(backup: Backup) {
  return backupTables.reduce((sum, table) => sum + backup.data[table].filter(row => personFields.some(f => typeof row[f] === 'string' && row[f] !== 'eu')).length, 0);
}
export function backupCounts(backup: Backup) { return Object.fromEntries(backupTables.map(t => [t, backup.data[t].length])) as Record<BackupTable, number>; }
export function hasFinancialData(backup: Backup) {
  const house = backup.data.households[0];
  return backupTables.some(t => t !== 'households' && t !== 'apartments' && backup.data[t].length > 0) || Number(house?.['opening_balance_cents']) !== 0 || Number(house?.['home_list_saved_cents']) !== 0;
}
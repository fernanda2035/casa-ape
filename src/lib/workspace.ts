import { z } from 'zod';
import type { Row } from '@/lib/casa-types';
import { liquidities, rateTypes } from '@/lib/investment-projection';

export const projectKinds = ['goal', 'investment', 'both'] as const;
export const projectKindLabels = { goal: 'Meta de dinheiro guardado', investment: 'Aplicações e rendimentos', both: 'Meta + aplicações' } as const;
export const workspaceSchema = z.object({ name: z.string().trim().min(1).max(100), house: z.boolean(), apartment: z.boolean(), investment_name: z.string().trim().min(1).max(100).optional(), investment_kind: z.enum(projectKinds).default('both') });
const cents = z.number().int().min(0).max(1_000_000_000_000);
/** Where the money is and how it earns: rate_value is a fraction (0.12 = 12% a.a.; 1.10 = 110% do CDI; 0.06 = IPCA + 6%). */
export const investmentDetailsSchema = z.object({
  institution: z.string().trim().max(80).nullable().default(null), product: z.string().trim().max(80).nullable().default(null),
  rate_type: z.enum(rateTypes).default('none'), rate_value: z.number().min(0).max(10).nullable().default(null),
  liquidity: z.enum(liquidities).default('daily'), liquidity_days: z.number().int().min(1).max(3650).nullable().default(null),
  maturity_date: z.string().date().nullable().default(null), tax_exempt: z.boolean().default(false),
  monthly_contribution_cents: cents.default(0), is_emergency_reserve: z.boolean().default(false),
});
export const investmentProjectSchema = z.object({ household_id: z.string().uuid(), name: z.string().trim().min(1).max(100), kind: z.enum(projectKinds), target_cents: cents, target_date: z.string().date().nullable() })
  .extend(investmentDetailsSchema.shape)
  .refine(v => v.rate_type !== 'none' || v.rate_value === null, { message: 'Sem tipo de taxa, deixe a taxa em branco.' })
  .refine(v => (v.liquidity === 'days') === (v.liquidity_days !== null), { message: 'Informe em quantos dias o dinheiro fica disponível.' });
export const reserveSchema = z.object({ household_id: z.string().uuid(), id: z.string().uuid(), reserve_months: z.number().int().min(1).max(60), reserve_expense_cents: cents.nullable(), target_cents: cents });
export const marketRatesSchema = z.object({ cdi_annual: z.number().min(-1).max(10).nullable(), ipca_annual: z.number().min(-1).max(10).nullable() });
export const investmentEntrySchema = z.object({ id: z.string().uuid(), also_personal: z.boolean().default(true), household_id: z.string().uuid(), project_id: z.string().uuid(), kind: z.enum(['deposit', 'withdrawal', 'yield']), amount_cents: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).refine(v => v !== 0), entry_date: z.string().date(), description: z.string().trim().max(200) }).refine(v => v.kind === 'yield' || v.amount_cents > 0, { message: 'Aportes e resgates precisam de valor positivo.' });
export function workspaceAreas(household: Pick<Row<'households'>, 'house_enabled' | 'apartment_enabled'>) {
  return { house: household.house_enabled !== false, apartment: household.apartment_enabled !== false };
}
export function investmentSummary(entries: Pick<Row<'investment_entries'>, 'kind' | 'amount_cents'>[]) {
  const deposits = entries.filter(e => e.kind === 'deposit').reduce((s, e) => s + e.amount_cents, 0);
  const withdrawals = entries.filter(e => e.kind === 'withdrawal').reduce((s, e) => s + e.amount_cents, 0);
  const yields = entries.filter(e => e.kind === 'yield').reduce((s, e) => s + e.amount_cents, 0);
  return { deposits, withdrawals, yields, balance: deposits - withdrawals + yields };
}
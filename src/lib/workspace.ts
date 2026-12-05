import { z } from 'zod';
import type { Row } from '@/lib/casa-types';

export const projectKinds = ['goal', 'investment', 'both'] as const;
export const projectKindLabels = { goal: 'Meta de dinheiro guardado', investment: 'Aplicações e rendimentos', both: 'Meta + aplicações' } as const;
export const workspaceSchema = z.object({ name: z.string().trim().min(1).max(100), house: z.boolean(), apartment: z.boolean(), investment_name: z.string().trim().min(1).max(100).optional(), investment_kind: z.enum(projectKinds).default('both') });
export const investmentProjectSchema = z.object({ household_id: z.string().uuid(), name: z.string().trim().min(1).max(100), kind: z.enum(projectKinds), target_cents: z.number().int().min(0).max(1_000_000_000_000), target_date: z.string().date().nullable() });
export const investmentEntrySchema = z.object({ household_id: z.string().uuid(), project_id: z.string().uuid(), kind: z.enum(['deposit', 'withdrawal', 'yield']), amount_cents: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).refine(v => v !== 0), entry_date: z.string().date(), description: z.string().trim().max(200) }).refine(v => v.kind === 'yield' || v.amount_cents > 0, { message: 'Aportes e resgates precisam de valor positivo.' });
export function workspaceAreas(household: Pick<Row<'households'>, 'house_enabled' | 'apartment_enabled'>) {
  return { house: household.house_enabled !== false, apartment: household.apartment_enabled !== false };
}
export function investmentSummary(entries: Pick<Row<'investment_entries'>, 'kind' | 'amount_cents'>[]) {
  const deposits = entries.filter(e => e.kind === 'deposit').reduce((s, e) => s + e.amount_cents, 0);
  const withdrawals = entries.filter(e => e.kind === 'withdrawal').reduce((s, e) => s + e.amount_cents, 0);
  const yields = entries.filter(e => e.kind === 'yield').reduce((s, e) => s + e.amount_cents, 0);
  return { deposits, withdrawals, yields, balance: deposits - withdrawals + yields };
}
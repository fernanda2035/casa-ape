import { z } from 'zod';

export const incomeCategories = ['Salário', 'Freela', '13º', 'Férias', 'Presente'] as const;
export function parseMoney(value: string) {
  const normalized = value.trim().includes(',') ? value.trim().replace(/\./g, '').replace(',', '.') : value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) throw new Error('Informe um valor válido, com até duas casas decimais.');
  return Math.round(Number(normalized) * 100);
}
const cents = z.number().int().min(0).max(1_000_000_000_000);
/** Name of one apartment plan (same limit as the database). */
export const apartmentNameSchema = z.string().trim().min(1, 'Dê um nome ao planejamento.').max(80, 'Use até 80 caracteres.');
export const apartmentSchema = z.object({
  household_id: z.string().uuid(), apartment_id: z.string().uuid(), total_price_cents: cents, discount_cents: cents,
  saved_today_cents: cents, keys_date: z.string().date().nullable(),
}).refine((data) => data.discount_cents <= data.total_price_cents, { message: 'O desconto não pode superar o valor do apartamento.' });
export const commitmentSchema = z.object({
  id: z.string().uuid(), household_id: z.string().uuid(), apartment_id: z.string().uuid(), name: z.string().trim().min(1).max(160),
  amount_cents: cents, original_date: z.string().date(),
  kind: z.enum(['sinal', 'entrada', 'avaliacao', 'custas', 'intermediaria', 'chaves']),
  paid: z.boolean(), counts_in_goal: z.boolean(),
});
export const seriesSchema = z.object({
  id: z.string().uuid(), household_id: z.string().uuid(), apartment_id: z.string().uuid(), name: z.string().trim().min(1).max(160),
  monthly_cents: cents, qty: z.number().int().min(1).max(600),
  start_original: z.string().date().refine((date) => date.endsWith('-01')),
  kind: z.enum(['pre_key', 'post_key', 'mensal']), paid: z.boolean(), counts_in_goal: z.boolean(),
  corrected: z.boolean(),
});
export const incomeSchema = z.object({
  id: z.string().uuid(), household_id: z.string().uuid(), category: z.enum(incomeCategories),
  amount_cents: cents.refine((value) => value > 0, 'O valor deve ser maior que zero.'),
  date: z.string().date(), description: z.string().trim().min(1).max(200), scope: z.enum(['house', 'personal']),
  repeat: z.boolean().optional(), end_month: z.string().date().nullable().optional(),
}).refine((d) => !d.end_month || d.end_month.slice(0, 7) >= d.date.slice(0, 7), 'A data final deve ser depois da primeira entrada.');
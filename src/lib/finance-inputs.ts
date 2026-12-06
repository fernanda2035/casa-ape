import { z } from 'zod';

export const incomeCategories = ['Salário', 'Freela', '13º', 'Férias', 'Presente'] as const;
/**
 * Reais typed the Brazilian way, in cents: "1.000" and "1.234,56" use dots for thousands and a comma for cents;
 * "10.5" (one or two digits after a single dot) is still read as decimals.
 */
export function parseMoney(value: string) {
  const text = value.trim();
  let whole: string; let fraction = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text) || /^\d+(,\d{1,2})?$/.test(text)) [whole = '', fraction = ''] = text.replace(/\./g, '').split(',');
  else if (/^\d+(\.\d{1,2})?$/.test(text)) [whole = '', fraction = ''] = text.split('.');
  else throw new Error('Informe um valor válido, como 1.234,56, com até duas casas decimais.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new Error('Informe um valor válido, como 1.234,56, com até duas casas decimais.');
  return cents;
}
/** Invite: the short code (ABCDE-23456, with or without the hyphen, any case) or an older link token (uuid). */
export const inviteTokenSchema = z.string().trim().refine(
  (value) => /^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/.test(value) || z.string().uuid().safeParse(value).success,
  'Digite o código do convite, como ABCDE-23456.',
).transform((value) => (value.length === 36 ? value.toLowerCase() : value.replace('-', '').toUpperCase()));
const cents = z.number().int().min(0).max(1_000_000_000_000);
/** Name of one apartment plan (same limit as the database). */
export const apartmentNameSchema = z.string().trim().min(1, 'Dê um nome ao planejamento.').max(80, 'Use até 80 caracteres.');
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
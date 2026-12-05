import { z } from 'zod';

const positiveCents = z.number().int().positive().max(1_000_000_000_000);
export const editTransactionSchema = z.object({
  id: z.string().uuid(), description: z.string().trim().min(1).max(200),
  amount_cents: positiveCents, category_id: z.string().uuid(), date: z.string().date(),
  scope: z.enum(['house', 'personal']),
});
export const editPlanSchema = z.object({
  id: z.string().uuid(), name: z.string().trim().min(1).max(160), amount_cents: positiveCents,
  category_id: z.string().uuid(), qty: z.number().int().min(1).max(600).nullable(),
  start_month: z.string().date().refine((value) => value.endsWith('-01')),
});
export const paymentSchema = z.object({
  id: z.string().uuid(), target: z.enum(['transaction', 'commitment', 'series']),
  target_id: z.string().uuid(), installment_no: z.number().int().min(1).max(600).default(1),
  amount_cents: positiveCents, payment_date: z.string().date(),
});
export const PLAN_END_WARNING = 'Encerrar este plano? As parcelas de meses futuros sem pagamento serão apagadas; as anteriores e as já pagas continuam no histórico.';

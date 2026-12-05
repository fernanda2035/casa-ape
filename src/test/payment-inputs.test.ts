import { describe, expect, it } from 'vitest';
import { editPlanSchema, editTransactionSchema, paymentSchema } from '@/lib/payment-inputs';
const id = 'a3c06058-c202-409a-8430-1d6fbcfef7c6';
describe('Edição e antecipação', () => {
  it('aceita editar nome, valor e categoria de um lançamento', () => {
    const result = editTransactionSchema.parse({ id, description: 'Novo nome', amount_cents: 60000, category_id: id, date: '2027-03-10', scope: 'personal' });
    expect(result.description).toBe('Novo nome'); expect(result.amount_cents).toBe(60000); expect(result.category_id).toBe(id);
  });
  it('aceita modificar a quantidade e o valor das parcelas', () => {
    const result = editPlanSchema.parse({ id, name: 'Plano editado', amount_cents: 20000, category_id: id, qty: 4, start_month: '2027-03-01' });
    expect(result.qty).toBe(4); expect(result.amount_cents).toBe(20000);
  });
  it('não aceita pagamento zero ou negativo', () => {
    const data = { id, target: 'series', target_id: id, installment_no: 2, payment_date: '2026-12-04' };
    expect(paymentSchema.safeParse({ ...data, amount_cents: 0 }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...data, amount_cents: -1 }).success).toBe(false);
  });
});
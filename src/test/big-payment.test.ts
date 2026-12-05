import { describe, expect, it } from 'vitest';
import { bigPayment } from '@/lib/apartment-calculations';
describe('Próximo pagamento grande', () => {
  it('pula parcelas comuns e pagamentos passados', () => {
    const p = [{ date: '2026-11-10', amount_cents: 500000 }, { date: '2027-01-10', amount_cents: 140000 }, { date: '2027-02-10', amount_cents: 140000 }, { date: '2027-03-10', amount_cents: 140000 }, { date: '2027-07-20', amount_cents: 479509 }];
    expect(bigPayment(p, '2026-12-05')?.date).toBe('2027-07-20');
  });
});

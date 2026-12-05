import { describe, expect, it } from 'vitest';
import { cardBills } from '@/lib/casa-calculations';

describe('Fatura por cartão', () => {
  it('soma os gastos do mês de cada cartão e junta os sem cartão', () => {
    const bills = cardBills([{ card_id: 'nu', amount_cents: 1000 }, { card_id: 'nu', amount_cents: 500 }, { card_id: null, amount_cents: 300 }, { card_id: 'apagado', amount_cents: 200 }], [{ id: 'nu', name: 'Nubank', due_day: 10 }, { id: 'inter', name: 'Inter', due_day: 5 }]);
    expect(bills.map((b) => [b.name, b.cents])).toEqual([['Nubank', 1500], ['Inter', 0], ['Sem cartão', 500]]);
  });
});

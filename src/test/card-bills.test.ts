import { describe, expect, it } from 'vitest';
import { cardBills } from '@/lib/casa-calculations';

describe('Fatura por cartão', () => {
  it('soma os gastos do mês de cada cartão e junta os sem cartão', () => {
    const bills = cardBills([{ card_id: 'nu', amount_cents: 1000 }, { card_id: 'nu', amount_cents: 500 }, { card_id: null, amount_cents: 300 }, { card_id: 'apagado', amount_cents: 200 }], [{ id: 'nu', name: 'Cartão A', due_day: 10 }, { id: 'inter', name: 'Cartão B', due_day: 5 }]);
    expect(bills.map((b) => [b.name, b.cents])).toEqual([['Cartão A', 1500], ['Cartão B', 0], ['Sem cartão', 500]]);
  });
});

import { describe, expect, it } from 'vitest';
import { homeListSummary } from '@/lib/home-items';
import type { Row } from '@/lib/casa-types';

const item = (o: Partial<Row<'home_items'>>): Row<'home_items'> => ({ id: 'x', household_id: 'h', name: 'Item', category: 'Eletro', priority: 1, estimated_cents: 100000, have: false, bought: false, paid_cents: null, notes: null, link: null, store: null, quantity: 1, created_by: 'u', created_at: '', ...o });
describe('Lista da casa', () => {
  it('meta soma só o que falta comprar até a prioridade escolhida, dividida pelos meses até as chaves', () => {
    const s = homeListSummary([item({}), item({ priority: 2, estimated_cents: 50000 }), item({ priority: 3 }), item({ have: true }), item({ bought: true, paid_cents: 90000 })], 2, 3);
    expect(s.byPriority).toEqual([100000, 50000, 100000]);
    expect(s.goal).toBe(150000);
    expect(s.perMonth).toBe(50000);
    expect(s.spent).toBe(90000);
  });
});

describe('Juntado para a lista', () => {
  it('quantidade multiplica o valor previsto e o já juntado reduz o que falta por mês', async () => {
    const { homeListSummary } = await import('@/lib/home-items');
    const items = [{ have: false, bought: false, priority: 1, estimated_cents: 1000, paid_cents: null, quantity: 3 }];
    const s = homeListSummary(items, 1, 2, 1000);
    expect(s.goal).toBe(3000); expect(s.missing).toBe(2000); expect(s.perMonth).toBe(1000);
  });
});

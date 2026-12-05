import { describe, expect, it } from 'vitest';
import { fundSummary } from '@/lib/apartment-fund';
const e = (kind: string, amount_cents: number, owner_user_id: string, purpose = 'outro') => ({ kind, amount_cents, owner_user_id, purpose });
describe('Caixinha do apê', () => {
  const entries = [e('deposit', 1000, 'eu'), e('deposit', 500, 'ele'), e('expense', 300, 'eu', 'moveis'), e('expense', 200, 'ele', 'conserto')];
  it('só meu dinheiro: meus depósitos menos minhas despesas', () => {
    expect(fundSummary(entries, 'eu', true)).toMatchObject({ deposits: 1000, spent: 300, balance: 700 });
  });
  it('meu + dele: soma tudo e separa por destino', () => {
    const s = fundSummary(entries, 'eu', false);
    expect(s.balance).toBe(1000);
    expect(s.byPurpose.map((p) => [p.key, p.cents])).toEqual([['moveis', 300], ['conserto', 200]]);
  });
});

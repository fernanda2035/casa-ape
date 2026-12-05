import { describe, expect, it } from 'vitest';
import { withDueDay } from '@/lib/casa-types';
describe('vencimento', () => {
  it('muda o dia e mantém o mês', () => { expect(withDueDay('2026-07-01', 15)).toBe('2026-07-15'); });
  it('dia 31 vira o último dia do mês', () => { expect(withDueDay('2027-02-01', 31)).toBe('2027-02-28'); expect(withDueDay('2026-04-10', 31)).toBe('2026-04-30'); });
});

import { describe, expect, it } from 'vitest';
import { investmentSummary, workspaceAreas, workspaceSchema, investmentEntrySchema } from '@/lib/workspace';
import { backupFixture, sourceHouse } from './backup-fixture';
import { monthlyLedger } from '@/lib/monthly-ledger';

describe('Começo pessoal e investimentos', () => {
  it('aceita começar só com o pessoal, sem casa, apê ou investimento', () => {
    expect(workspaceSchema.parse({ name: 'Meu pessoal', house: false, apartment: false })).toEqual({ name: 'Meu pessoal', house: false, apartment: false, investment_kind: 'both' });
  });
  it('aceita criar o pessoal junto com casa, apê e investimento', () => {
    expect(workspaceSchema.parse({ name: 'Minha casa', house: true, apartment: true, investment_name: 'Reserva', investment_kind: 'both' }).investment_name).toBe('Reserva');
  });
  it('as duas áreas podem ser ativadas independentemente', () => {
    expect(workspaceAreas({ house_enabled: false, apartment_enabled: true })).toEqual({ house: false, apartment: true });
    expect(workspaceAreas({ house_enabled: true, apartment_enabled: false })).toEqual({ house: true, apartment: false });
  });
  it('soma aportes, subtrai resgates e aceita rendimentos positivos e negativos', () => {
    expect(investmentSummary([{ kind: 'deposit', amount_cents: 100000 }, { kind: 'withdrawal', amount_cents: 20000 }, { kind: 'yield', amount_cents: 5000 }, { kind: 'yield', amount_cents: -1000 }])).toEqual({ deposits: 100000, withdrawals: 20000, yields: 4000, balance: 84000 });
  });
  it('rendimentos negativos são válidos, aportes negativos não', () => {
    const entry = { id: sourceHouse, household_id: sourceHouse, project_id: sourceHouse, entry_date: '2026-12-05', amount_cents: -100, description: '' };
    expect(investmentEntrySchema.safeParse({ ...entry, kind: 'yield' }).success).toBe(true);
    expect(investmentEntrySchema.safeParse({ ...entry, kind: 'deposit' }).success).toBe(false);
  });
  it('investimentos não mudam os saldos já calculados do orçamento', () => {
    const snapshot = backupFixture();
    const before = monthlyLedger(snapshot, snapshot.profiles[0]?.id ?? '');
    snapshot.investment_entries = [{ id: sourceHouse, household_id: sourceHouse, project_id: sourceHouse, created_by: '', kind: 'deposit', amount_cents: 100000, entry_date: '2026-12-05', description: '', created_at: '2026-12-05T21:00:00Z', transaction_id: null }];
    expect(monthlyLedger(snapshot, snapshot.profiles[0]?.id ?? '')).toEqual(before);
  });
});
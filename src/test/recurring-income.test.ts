import { describe, expect, it } from 'vitest';
import { openingBalance, recurringIncomeFor } from '@/lib/casa-calculations';

const r = { id: 'r', household_id: 'h', description: 'Salário', category_id: 'c', amount_cents: 200000, scope: 'personal', paid_by_user_id: 'u', start_month: '2026-12-01', end_month: '2027-03-01', created_by: 'u', created_at: '' };
const t = (date: string, recurring_income_id: string | null = 'r') => ({ date, category_id: 'c', paid_by_user_id: 'u', description: 'Salário', recurring_income_id });
describe('receitas recorrentes', () => {
  it('entra nos meses seguintes até a data final, sem repetir o primeiro mês nem meses já lançados', () => {
    const snap = { recurring_incomes: [r], transactions: [t('2026-12-05'), t('2027-02-05')] } as never;
    expect(recurringIncomeFor(snap, '2026-12-01')).toBe(0);
    expect(recurringIncomeFor(snap, '2027-01-01')).toBe(200000);
    expect(recurringIncomeFor(snap, '2027-02-01')).toBe(0);
    expect(recurringIncomeFor(snap, '2027-03-01')).toBe(200000);
    expect(recurringIncomeFor(snap, '2027-04-01')).toBe(0);
  });
  it('reconhece o mês lançado pela ligação (recurring_income_id), não pela descrição', () => {
    const other = { recurring_incomes: [r], transactions: [t('2027-01-05', null), { ...t('2027-02-05'), description: 'Outro nome' }] } as never;
    expect(recurringIncomeFor(other, '2027-01-01')).toBe(200000); // mesma descrição, sem ligação: ainda projeta
    expect(recurringIncomeFor(other, '2027-02-01')).toBe(0); // descrição diferente, mas ligada: não repete
  });
  it('sem data final repete para sempre', () => {
    expect(recurringIncomeFor({ recurring_incomes: [{ ...r, end_month: null }], transactions: [] } as never, '2029-12-01')).toBe(200000);
  });
  it('saldo inicial é o ponto de partida', () => {
    expect(openingBalance({ households: [{ opening_balance_cents: -50000 }] } as never)).toBe(-50000);
  });
});

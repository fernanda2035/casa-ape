import { describe, expect, it } from 'vitest';
import { addMonths } from '@/lib/casa-calculations';
import { monthlyLedger } from '@/lib/monthly-ledger';
import type { Row, Snapshot } from '@/lib/casa-types';
import { planMonthAmount } from '@/lib/payment-calculations';

const transaction = (values: Partial<Row<'transactions'>>): Row<'transactions'> => ({
  id: crypto.randomUUID(), household_id: 'h', date: '2026-11-10', description: 'Teste', amount_cents: 1000,
  category_id: 'expense', paid_by_user_id: 'owner', account_id: null, card_id: null, scope: 'house', nature: 'variable',
  installment_no: 1, installment_total: 1, plan_id: null, recurring_income_id: null, created_by: 'owner', ...values,
});
const snapshot = (transactions: Row<'transactions'>[]): Snapshot => ({
  profiles: [], households: [], household_members: [], accounts: [], cards: [], plans: [], card_payment_plan: [], card_purchases: [], investment_projects: [], investment_entries: [], market_rates: [],
  card_monthly_payments: [], apartments: [], property_plan: [], property_commitments: [], property_series: [], property_series_payments: [], financial_payments: [], works_progress: [], home_items: [], recurring_incomes: [], apartment_fund_entries: [],
  categories: [
    { id: 'expense', household_id: 'h', name: 'Mercado', kind: 'expense', monthly_cap_cents: null, created_by: 'owner' },
    { id: 'income', household_id: 'h', name: 'Salário', kind: 'income', monthly_cap_cents: null, created_by: 'owner' },
  ], transactions,
});

/** The Início summary: the month's row of the shared ledger (monthlyLedger). */
function summarizeMonth(data: Snapshot, userId: string, month: string) {
  const row = monthlyLedger(data, userId, month).rows.find((r) => r.month === month);
  return { income: row?.income ?? 0, house: row?.house ?? 0, personal: row?.personal ?? 0, balance: row?.balance ?? 0 };
}
const payment = (values: Partial<Row<'financial_payments'>>): Row<'financial_payments'> => ({ id: crypto.randomUUID(), household_id: 'h', transaction_id: null, commitment_id: null, series_id: null, installment_no: 1, amount_cents: 1000, payment_date: '2026-11-10', created_by: 'owner', ...values });

describe('Resumo do mês (Início, a partir do monthlyLedger)', () => {
  it('soma receitas, casa e somente as despesas pessoais do usuário', () => {
    const result = summarizeMonth(snapshot([
      transaction({ category_id: 'income', amount_cents: 500000 }),
      transaction({ scope: 'house', amount_cents: 120000 }),
      transaction({ scope: 'personal', amount_cents: 30000, created_by: 'owner' }),
      transaction({ scope: 'personal', amount_cents: 45000, created_by: 'partner', paid_by_user_id: 'partner' }),
    ]), 'owner', '2026-11');
    expect(result).toEqual({ income: 500000, house: 120000, personal: 30000, balance: 350000 });
  });
  it('receitas seguem a regra das despesas: da casa e as minhas, nunca a pessoal de outra pessoa', () => {
    const data = snapshot([
      transaction({ category_id: 'income', amount_cents: 500000, scope: 'personal' }),
      transaction({ category_id: 'income', amount_cents: 70000, scope: 'house', paid_by_user_id: 'partner', created_by: 'partner' }),
      transaction({ category_id: 'income', amount_cents: 900000, scope: 'personal', paid_by_user_id: 'partner', created_by: 'partner' }),
    ]);
    expect(summarizeMonth(data, 'owner', '2026-11').income).toBe(570000);
    expect(summarizeMonth(data, 'partner', '2026-11').income).toBe(970000);
  });
  it('ignora pagamento de lançamento que a pessoa não enxerga ou que não é dela', () => {
    const data = snapshot([transaction({ id: 'other', scope: 'personal', paid_by_user_id: 'partner', created_by: 'partner', date: '2027-03-10' })]);
    data.financial_payments = [
      payment({ transaction_id: 'hidden', amount_cents: 70000 }),
      payment({ transaction_id: 'other', amount_cents: 20000 }),
    ];
    expect(summarizeMonth(data, 'owner', '2026-11')).toEqual({ income: 0, house: 0, personal: 0, balance: 0 });
  });
  it('pagamento do apê (sem lançamento) continua contando no mês em que foi pago', () => {
    const data = snapshot([transaction({ date: '2026-11-01', amount_cents: 100 })]);
    data.financial_payments = [payment({ commitment_id: 'sinal', amount_cents: 50000 })];
    const row = monthlyLedger(data, 'owner', '2026-11').rows.at(-1);
    expect([row?.apartment, row?.spent]).toEqual([50000, 50100]);
  });
  it('ignora lançamentos de outro mês', () => {
    const result = summarizeMonth(snapshot([transaction({ date: '2026-10-31', amount_cents: 9000 })]), 'owner', '2026-11');
    expect(result.balance).toBe(0);
  });
  it('conta a antecipação no mês pago e somente o saldo no vencimento', () => {
    const item = transaction({ id: 'entry', date: '2027-02-10', amount_cents: 100000 });
    const data = snapshot([item]);
    data.financial_payments = [{ id: 'payment', household_id: 'h', transaction_id: 'entry', commitment_id: null, series_id: null, installment_no: 1, amount_cents: 40000, payment_date: '2026-11-10', created_by: 'owner' }];
    expect(summarizeMonth(data, 'owner', '2026-11').house).toBe(40000);
    expect(summarizeMonth(data, 'owner', '2027-02').house).toBe(60000);
  });
  it('não duplica pagamento feito no próprio mês do vencimento', () => {
    const data = snapshot([transaction({ id: 'entry', amount_cents: 100000 })]);
    data.financial_payments = [{ id: 'payment', household_id: 'h', transaction_id: 'entry', commitment_id: null, series_id: null, installment_no: 1, amount_cents: 100000, payment_date: '2026-11-10', created_by: 'owner' }];
    expect(summarizeMonth(data, 'owner', '2026-11').house).toBe(100000);
  });
});
describe('Calendário', () => {
  it('avança meses sem mudar o dia de referência', () => { expect(addMonths('2026-11-01', 14)).toBe('2028-01-01'); });
});
describe('Planos após antecipação', () => {
  it('reduz a previsão da parcela sem recriar o valor quitado', () => {
    const data = snapshot([transaction({ id: 'entry', plan_id: 'plan', date: '2027-02-01', amount_cents: 100000 })]);
    const plan: Row<'plans'> = { id: 'plan', household_id: 'h', name: 'Plano', amount_cents: 100000, qty: 1, category_id: 'expense', owner_user_id: 'owner', start_month: '2027-02-01', end_month: '2027-02-01', cut_candidate: false, cut_type: null, cut_decision: false, payment_method: 'pix_debit', scope: 'house', created_by: 'owner' };
    data.financial_payments = [{ id: 'payment', household_id: 'h', transaction_id: 'entry', commitment_id: null, series_id: null, installment_no: 1, amount_cents: 100000, payment_date: '2026-11-10', created_by: 'owner' }];
    expect(planMonthAmount(data, plan, '2027-02-01')).toBe(0);
  });
});

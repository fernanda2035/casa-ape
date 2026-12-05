import { describe, expect, it } from 'vitest';
import { addMonths, summarizeMonth } from '@/lib/casa-calculations';
import type { Row, Snapshot } from '@/lib/casa-types';
import { planMonthAmount } from '@/lib/payment-calculations';

const transaction = (values: Partial<Row<'transactions'>>): Row<'transactions'> => ({
  id: crypto.randomUUID(), household_id: 'h', date: '2026-11-10', description: 'Teste', amount_cents: 1000,
  category_id: 'expense', paid_by_user_id: 'owner', account_id: null, card_id: null, scope: 'house', nature: 'variable',
  installment_no: 1, installment_total: 1, plan_id: null, created_by: 'owner', ...values,
});
const snapshot = (transactions: Row<'transactions'>[]): Snapshot => ({
  profiles: [], households: [], household_members: [], accounts: [], cards: [], plans: [], card_payment_plan: [], card_purchases: [], investment_projects: [], investment_entries: [],
  card_monthly_payments: [], apartments: [], property_plan: [], property_commitments: [], property_series: [], property_series_payments: [], financial_payments: [], works_progress: [], home_items: [], recurring_incomes: [], apartment_fund_entries: [],
  categories: [
    { id: 'expense', household_id: 'h', name: 'Mercado', kind: 'expense', monthly_cap_cents: null, created_by: 'owner' },
    { id: 'income', household_id: 'h', name: 'Salário', kind: 'income', monthly_cap_cents: null, created_by: 'owner' },
  ], transactions,
});

describe('Resumo do mês', () => {
  it('soma receitas, casa e somente as despesas pessoais do usuário', () => {
    const result = summarizeMonth(snapshot([
      transaction({ category_id: 'income', amount_cents: 500000 }),
      transaction({ scope: 'house', amount_cents: 120000 }),
      transaction({ scope: 'personal', amount_cents: 30000, created_by: 'owner' }),
      transaction({ scope: 'personal', amount_cents: 45000, created_by: 'partner' }),
    ]), 'owner', '2026-11');
    expect(result).toEqual({ income: 500000, house: 120000, personal: 30000, balance: 350000 });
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

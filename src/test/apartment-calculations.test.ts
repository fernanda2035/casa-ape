import { describe, expect, it } from 'vitest';
import { apartmentPayments } from '@/lib/apartment-calculations';
import type { Row, Snapshot } from '@/lib/casa-types';

const series = (kind: string, overrides: Partial<Row<'property_series'>> = {}): Row<'property_series'> => ({ id: kind, household_id: 'house', name: kind, monthly_cents: 100000, qty: 3, start_original: '2027-02-01', start_scenario: null, kind, counts_in_goal: true, paid: false, corrected: false, created_by: 'owner', apartment_id: 'apto', ...overrides });
const snapshot = (items: Row<'property_series'>[]): Snapshot => ({ profiles: [], households: [], household_members: [], categories: [], accounts: [], cards: [], transactions: [], plans: [], card_payment_plan: [], card_purchases: [], card_monthly_payments: [], apartments: [], property_plan: [], property_commitments: [], property_series: items, property_series_payments: [], financial_payments: [], works_progress: [], home_items: [], recurring_incomes: [], apartment_fund_entries: [], investment_projects: [], investment_entries: [], market_rates: [] });
describe('Cronograma do apê', () => {
  it('gera o valor e os meses de cada parcela antes e após as chaves', () => {
    const payments = apartmentPayments(snapshot([series('pre_key'), series('post_key', { start_original: '2029-03-01', qty: 2 })]));
    expect(payments.map((item) => item.date)).toEqual(['2027-02-01', '2027-03-01', '2027-04-01', '2029-03-01', '2029-04-01']);
    expect(payments.reduce((sum, item) => sum + item.amount_cents, 0)).toBe(500000);
  });
  it('remove as parcelas marcadas como pagas', () => {
    expect(apartmentPayments(snapshot([series('pre_key', { paid: true })]))).toEqual([]);
  });
  it('remove uma parcela paga sem remover as outras', () => {
    const data = snapshot([series('pre_key')]);
    data.property_series_payments = [{ household_id: 'house', apartment_id: 'apto', series_id: 'pre_key', month: '2027-03-01', paid: true, created_by: 'owner' }];
    expect(apartmentPayments(data).map((item) => item.date)).toEqual(['2027-02-01', '2027-04-01']);
  });
  it('antecipa parte de uma parcela sem alterar as outras', () => {
    const data = snapshot([series('pre_key')]);
    data.financial_payments = [{ id: 'payment', household_id: 'house', transaction_id: null, commitment_id: null, series_id: 'pre_key', installment_no: 2, amount_cents: 40000, payment_date: '2026-12-04', created_by: 'owner' }];
    expect(apartmentPayments(data).map((item) => item.amount_cents)).toEqual([100000, 60000, 100000]);
  });
  it('quita somente a parcela escolhida', () => {
    const data = snapshot([series('pre_key')]);
    data.financial_payments = [{ id: 'payment', household_id: 'house', transaction_id: null, commitment_id: null, series_id: 'pre_key', installment_no: 2, amount_cents: 100000, payment_date: '2026-12-04', created_by: 'owner' }];
    expect(apartmentPayments(data).map((item) => item.installment_no)).toEqual([1, 3]);
  });
});
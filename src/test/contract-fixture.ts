import type { Contract } from '@/lib/apartment-contract';

/**
 * Fictitious apartment contract with round numbers, used only by tests.
 * The plan closes on the price: 15.000 entrada + 36.000 mensais + 15.000 intermediárias
 * + 5.000 subsídio + 229.000 financiados = R$ 300.000.
 */
export const sampleContract: Contract = {
  price: 30000000, down_total: 1500000, down_now: 600000, down_now_date: '2026-10-01', down_rest_qty: 3, down_rest_start: '2026-11-10',
  m1_value: 100000, m1_qty: 24, m1_start: '2027-02-20', m2_value: 50000, m2_qty: 24, m2_start: '2029-02-20',
  intermediates: [{ value: 500000, date: '2027-07-20' }, { value: 500000, date: '2027-12-20' }, { value: 500000, date: '2027-12-20' }],
  subsidy: 500000, fgts_balance: 200000, use_fgts: true,
  financed: 22900000, annual_rate: 0.06, term_months: 360, caixa_first: 150000, caixa_signing: '2027-01-20',
  works_start: '2026-03-01', works_end: '2028-11-01', keys: '2029-01-31', admin_fee: 2500, insurance: 6000, correction_rate: 0.06,
  fees_total: 1200000, fees_installment: 50000, fees_qty: 24, fees_start: '2027-01-20',
  extras: [{ name: 'Avaliação de engenharia', amount: 150000, date: '2027-01-20' }, { name: 'Ligações de luz e água', amount: 30000, date: '2029-01-01' }],
  proposal_income: 500000, monthly_income: 400000, condo: 40000, iptu: 5000,
};

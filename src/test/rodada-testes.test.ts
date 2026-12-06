// Rodada de testes (05/12/2026): só verifica, não corrige. Todos os valores são fictícios.
import { describe, expect, it } from 'vitest';
import { contractSchedule, contractFlow, intermediatesAfterFgts, corrected } from '@/lib/apartment-contract';
import { sampleContract as c } from './contract-fixture';
import { monthlyLedger, generalBalance, scenarioResult } from '@/lib/monthly-ledger';
import { personalMonth } from '@/lib/casa-calculations';
import { apartmentPayments } from '@/lib/apartment-calculations';
import { parseMoney } from '@/lib/finance-inputs';
import { withDueDay } from '@/lib/casa-types';
import type { Row, Snapshot } from '@/lib/casa-types';

const series = (key: string) => contractSchedule(c).find((i) => i.key === key) as Extract<ReturnType<typeof contractSchedule>[number], { table: 'series' }>;
const commit = (key: string) => contractSchedule(c).find((i) => i.key === key) as Extract<ReturnType<typeof contractSchedule>[number], { table: 'commitment' }>;
const endOf = (s: { start: string; qty: number }) => { const d = new Date(`${s.start}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + s.qty - 1); return d.toISOString().slice(0, 7); };

describe('Contrato do apê', () => {
  it('entrada total = 6.000 + 3 × 3.000 = 15.000', () => { expect(commit('down_now').amount_cents + series('down_rest').monthly_cents * 3).toBe(1500000); expect(series('down_rest').monthly_cents).toBe(300000); });
  it('Mensais 01 = 1.000 × 24, fev/2027–jan/2029 = 24.000', () => { const s = series('m1'); expect([s.monthly_cents * s.qty, s.start.slice(0, 7), endOf(s)]).toEqual([2400000, '2027-02', '2029-01']); });
  it('Mensais 02 = 500 × 24, fev/2029–jan/2031 = 12.000', () => { const s = series('m2'); expect([s.monthly_cents * s.qty, s.start.slice(0, 7), endOf(s)]).toEqual([1200000, '2029-02', '2031-01']); });
  it('Custas = 500 × 24, jan/2027–dez/2028 = 12.000', () => { const s = series('fees'); expect([s.monthly_cents * s.qty, s.start.slice(0, 7), endOf(s)]).toEqual([1200000, '2027-01', '2028-12']); });
  it('Intermediária 1 = (5.000 − 2.000 de FGTS) corrigida por 9 meses ≈ 3.134,01', () => { expect(commit('int1').amount_cents).toBe(313401); });
  it('Intermediárias 2 e 3 = 5.000 corrigidas por 14 meses ≈ 5.351,72 cada', () => { expect([commit('int2').amount_cents, commit('int3').amount_cents]).toEqual([535172, 535172]); });
  it('FGTS abate da 1ª para a última sem passar de 2.000', () => { const r = intermediatesAfterFgts(c); expect(r.map((i) => i.fgts)).toEqual([200000, 0, 0]); expect(intermediatesAfterFgts({ ...c, fgts_balance: 1000000 }).reduce((s, i) => s + i.fgts, 0)).toBe(1000000); });
  it('correção de 6% a.a. contada desde 01/10/2026', () => { expect(corrected(c, 100000, '2027-10-01')).toBe(106000); });
});

const cat = (id: string, kind: string) => ({ id, household_id: 'h', name: id, kind, monthly_cap_cents: null, created_by: 'u' }) as Row<'categories'>;
const tx = (id: string, date: string, category_id: string, amount_cents: number, extra: Partial<Row<'transactions'>> = {}) => ({ id, household_id: 'h', date, description: id, amount_cents, category_id, paid_by_user_id: 'u', account_id: null, card_id: null, scope: 'personal', nature: 'variable', installment_no: 1, installment_total: 1, plan_id: null, created_by: 'u', ...extra }) as Row<'transactions'>;
const snap = (extra: Partial<Snapshot> = {}) => ({ categories: [cat('sal', 'income'), cat('gasto', 'expense')], transactions: [], financial_payments: [], plans: [], recurring_incomes: [], households: [], apartments: [], property_plan: [], property_commitments: [], property_series: [], property_series_payments: [], ...extra }) as unknown as Snapshot;

describe('Resumo de dez/2026', () => {
  it('entradas 3.000 − pessoais 3.623,45 = −623,45', () => {
    const p = personalMonth(snap({ transactions: [tx('s', '2026-12-01', 'sal', 300000), tx('a', '2026-12-01', 'gasto', 350000), tx('b', '2026-12-01', 'gasto', 12345)] }), 'u', '2026-12');
    expect([p.income, p.total, p.remaining]).toEqual([300000, 362345, -62345]);
  });
});

describe('Previsão', () => {
  const rec = { description: 'Salário', category_id: 'sal', paid_by_user_id: 'u', amount_cents: 300000, start_month: '2026-12-01', end_month: null } as unknown as Row<'recurring_incomes'>;
  it('receita recorrente aparece em todos os meses futuros', () => {
    const l = monthlyLedger(snap({ transactions: [tx('Salário', '2026-12-01', 'sal', 300000)], recurring_incomes: [rec] }), 'u');
    expect(l.rows.filter((r) => r.month >= '2027-01').every((r) => r.income === 300000)).toBe(true);
  });
  it('reproduz R$ 0,00 a partir de jan/2027 quando o salário NÃO está marcado como recorrente (salário lançado só uma vez)', () => {
    const l = monthlyLedger(snap({ transactions: [tx('Salário', '2026-12-01', 'sal', 300000), tx('g', '2027-06-01', 'gasto', 100)] }), 'u');
    expect(l.rows.find((r) => r.month === '2027-01')?.income).toBe(0);
  });
  it('Início, Apê e Previsão dão os mesmos meses negativos e pior saldo', () => {
    const s = snap({ transactions: [tx('Salário', '2026-12-01', 'sal', 100000), tx('g1', '2026-12-05', 'gasto', 150000), tx('g2', '2027-03-05', 'gasto', 50000)], recurring_incomes: [rec] });
    const inicio = generalBalance(s, 'u', '2026-12');
    const ape = monthlyLedger(s, 'u');
    const prev = scenarioResult(monthlyLedger(s, 'u', undefined, { incomeOf: 'all' }), '2026-12');
    const worst = ape.rows.reduce((w, r) => Math.min(w, r.accumulated), Infinity);
    expect([inicio.negativeMonths, ape.negativeMonths, prev.negativeMonths]).toEqual([1, 1, 1]);
    expect(prev.worst?.accumulated).toBe(worst);
  });
  it('saldo inicial é o ponto de partida do acumulado', () => {
    const l = monthlyLedger(snap({ households: [{ opening_balance_cents: -50000 }] as never, transactions: [tx('g', '2029-12-01', 'gasto', 1000)] }), 'u');
    expect(l.rows[0]?.accumulated).toBe(-51000);
  });
});

describe('Casos de borda', () => {
  it('mês sem lançamentos entra com 0 e mantém o acumulado', () => {
    const l = monthlyLedger(snap({ transactions: [tx('a', '2029-10-01', 'gasto', 1000), tx('b', '2029-12-01', 'gasto', 1000)] }), 'u', '2029-12');
    expect(l.rows.map((r) => [r.month, r.balance, r.accumulated])).toEqual([['2029-10', -1000, -1000], ['2029-11', 0, -1000], ['2029-12', -1000, -2000]]);
  });
  it('vencimento 29/30/31 em mês curto vai para o último dia', () => { expect([withDueDay('2027-02-01', 29), withDueDay('2028-02-01', 30), withDueDay('2027-04-01', 31)]).toEqual(['2027-02-28', '2028-02-29', '2027-04-30']); });
  it('duas parcelas na mesma data (intermediárias 2 e 3) somam no mesmo mês', () => { expect(contractFlow(c).find((r) => r.month === '2027-12-01')?.intermediate).toBe(1070344); });
  it('duas parcelas na mesma data aparecem as duas na lista do apê', () => {
    const s = snap({ property_commitments: [{ id: 'i2', name: 'Intermediária 2', original_date: '2027-12-20', amount_cents: 535172, paid: false, kind: 'intermediaria', counts_in_goal: true }, { id: 'i3', name: 'Intermediária 3', original_date: '2027-12-20', amount_cents: 535172, paid: false, kind: 'intermediaria', counts_in_goal: true }] as never });
    expect(apartmentPayments(s).filter((p) => p.date === '2027-12-20')).toHaveLength(2);
  });
  it('valores com vírgula e ponto de milhar', () => { expect([parseMoney('1.400,00'), parseMoney('1400,5'), parseMoney('1400.50'), parseMoney('12.345.678,90')]).toEqual([140000, 140050, 140050, 1234567890]); });
});

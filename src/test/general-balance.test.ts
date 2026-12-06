import { describe, expect, it } from 'vitest';
import { generalBalance } from '@/lib/monthly-ledger';
import type { Row, Snapshot } from '@/lib/casa-types';

const cat = (id: string, kind: string) => ({ id, household_id: 'h', name: id, kind, monthly_cap_cents: null, created_by: 'u' }) as Row<'categories'>;
const tx = (id: string, date: string, category_id: string, amount_cents: number, extra: Partial<Row<'transactions'>> = {}) => ({ id, household_id: 'h', date, description: id, amount_cents, category_id, paid_by_user_id: 'u', account_id: null, card_id: null, scope: 'personal', nature: 'variable', installment_no: 1, installment_total: 1, plan_id: null, created_by: 'u', ...extra }) as Row<'transactions'>;
const snap = (transactions: Row<'transactions'>[]) => ({ categories: [cat('sal', 'income'), cat('gasto', 'expense')], transactions, financial_payments: [], plans: [], recurring_incomes: [], households: [], apartments: [], property_plan: [], property_commitments: [], property_series: [], property_series_payments: [] }) as unknown as Snapshot;

describe('Balanço geral', () => {
  it('leva a sobra ou a dívida de cada mês para o próximo e separa as parcelas futuras', () => {
    const b = generalBalance(snap([
      tx('s1', '2026-01-05', 'sal', 2000), tx('g1', '2026-01-10', 'gasto', 2500),
      tx('s2', '2026-02-05', 'sal', 3000), tx('g2', '2026-02-10', 'gasto', 1000),
      tx('p3', '2026-03-10', 'gasto', 400, { installment_no: 3, installment_total: 3, nature: 'installment' }),
    ]), 'u', '2026-02');
    expect(b.rows.map((r) => [r.balance, r.accumulated])).toEqual([[-500, -500], [2000, 1500]]);
    expect(b.accumulated).toBe(1500);
    expect(b.futureInstallments).toBe(400);
    expect(b.negativeMonths).toBe(2); // jan (−500) e mar (parcela −400) até o fim do ledger
  });
});

import { monthlyLedger } from '@/lib/monthly-ledger';
describe('Saldo único', () => {
  it('acumulado parte do saldo inicial e soma receitas recorrentes nos meses seguintes', () => {
    const s = { ...snap([tx('g', '2029-11-10', 'gasto', 1000)]), households: [{ opening_balance_cents: 500 }], recurring_incomes: [{ description: 'Salário', category_id: 'sal', paid_by_user_id: 'u', amount_cents: 300, start_month: '2029-11-01', end_month: null }] } as unknown as Snapshot;
    const l = monthlyLedger(s, 'u', '2029-12');
    expect(l.rows.map((r) => [r.month, r.balance, r.accumulated])).toEqual([['2029-11', -1000, -500], ['2029-12', 300, -200]]);
    expect(l.negativeMonths).toBe(1);
  });
});

import { scenarioResult } from '@/lib/monthly-ledger';
describe('Cenários da previsão', () => {
  const base = () => ({ ...snap([tx('g', '2029-10-10', 'gasto', 1000), tx('s', '2029-11-05', 'sal', 400, { paid_by_user_id: 'p', created_by: 'p', scope: 'house' }), tx('sp', '2029-11-06', 'sal', 5000, { paid_by_user_id: 'p', created_by: 'p', scope: 'personal' })]), recurring_incomes: [{ id: 'r', description: 'Salário', category_id: 'sal', paid_by_user_id: 'u', amount_cents: 1000, start_month: '2028-11-01', end_month: null }] }) as unknown as Snapshot;
  it('só minha renda ignora as entradas de outro membro; a renda pessoal de outro membro nunca entra', () => {
    const all = monthlyLedger(base(), 'u', undefined, { incomeOf: 'all' });
    const mine = monthlyLedger(base(), 'u', undefined, { incomeOf: 'mine' });
    expect(all.rows.find((r) => r.month === '2029-11')!.income).toBe(1400);
    expect(mine.rows.find((r) => r.month === '2029-11')!.income).toBe(1000);
  });
  it('reajuste anual sobe as entradas a cada 12 meses e mostra o retorno ao positivo', () => {
    const l = monthlyLedger(base(), 'u', undefined, { incomeOf: 'mine', raise: 0.1, raiseFrom: '2028-12' });
    expect(l.rows.find((r) => r.month === '2029-11')!.income).toBe(1000);
    expect(l.rows.find((r) => r.month === '2029-12')!.income).toBe(1100);
    const r = scenarioResult(monthlyLedger(base(), 'u', undefined, { incomeOf: 'mine' }), '2029-01');
    expect(r.worst!.month).toBe('2029-01');
  });
});

import { upcomingDue } from '@/lib/monthly-ledger';
describe('Próximos 30 dias', () => {
  it('lista o que venceu e não foi pago, depois o que vence em 30 dias, sem receitas', () => {
    const s = { ...snap([tx('b', '2026-12-20', 'gasto', 300), tx('a', '2026-12-10', 'gasto', 100), tx('velho', '2026-12-01', 'gasto', 50), tx('longe', '2027-01-20', 'gasto', 70), tx('sal', '2026-12-15', 'sal', 999)]), cards: [], card_monthly_payments: [] } as unknown as Snapshot;
    const due = upcomingDue(s, 'u', '2026-12-05');
    expect(due.map((u) => [u.name, u.overdue])).toEqual([['velho', true], ['a', false], ['b', false]]);
  });
  it('vencido pago não aparece; pago em parte mostra só o que falta', () => {
    const s = { ...snap([tx('pago', '2026-11-01', 'gasto', 500), tx('parte', '2026-11-02', 'gasto', 500)]), cards: [], card_monthly_payments: [] } as unknown as Snapshot;
    s.financial_payments = [
      { id: 'p1', household_id: 'h', transaction_id: 'pago', commitment_id: null, series_id: null, installment_no: 1, amount_cents: 500, payment_date: '2026-11-01', created_by: 'u' },
      { id: 'p2', household_id: 'h', transaction_id: 'parte', commitment_id: null, series_id: null, installment_no: 1, amount_cents: 200, payment_date: '2026-11-02', created_by: 'u' },
    ];
    expect(upcomingDue(s, 'u', '2026-12-05').map((u) => [u.name, u.amount, u.overdue])).toEqual([['parte', 300, true]]);
  });
  it('fatura: usa o que falta pagar (billStatus.left), só cartões da casa ou meus, e mostra fatura vencida', () => {
    const card = (id: string, scope: string, created_by: string) => ({ id, household_id: 'h', name: id, due_day: 10, closing_day: null, total_debt_cents: 0, scope, created_by });
    const s = { ...snap([
      tx('c1', '2026-12-02', 'gasto', 1000, { card_id: 'meu' }), tx('c2', '2026-12-03', 'gasto', 9000, { card_id: 'outro', paid_by_user_id: 'p', created_by: 'p' }),
      tx('c3', '2026-12-04', 'gasto', 400, { card_id: 'casa', scope: 'house', paid_by_user_id: 'p', created_by: 'p' }), tx('c4', '2026-11-04', 'gasto', 700, { card_id: 'meu' }),
    ]), cards: [card('meu', 'personal', 'u'), card('outro', 'personal', 'p'), card('casa', 'house', 'p')],
      card_monthly_payments: [{ id: 'f', household_id: 'h', card_id: 'meu', month: '2026-12-01', amount_cents: 600, scope: 'personal', created_by: 'u' }] } as unknown as Snapshot;
    const due = upcomingDue(s, 'u', '2026-12-05');
    expect(due.map((u) => [u.name, u.amount, u.date, u.overdue])).toEqual([
      ['Fatura meu', 700, '2026-11-10', true],
      ['Fatura meu', 400, '2026-12-10', false],
      ['Fatura casa', 400, '2026-12-10', false],
    ]);
  });
});

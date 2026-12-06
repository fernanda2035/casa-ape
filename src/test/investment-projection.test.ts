import { describe, expect, it } from 'vitest';
import { dataTables, type Row, type Snapshot } from '@/lib/casa-types';
import {
  annualRate, averageMonthlyExpenses, goalReached, incomeTaxRate, monthlyRate, parsePercent, percentText, projectInvestment,
  projectedToDate, projectionMonths, reservePlan, startingPoint,
} from '@/lib/investment-projection';
import { investmentProjectSchema } from '@/lib/workspace';

// Fictitious round amounts, in cents: 10.000,00 = 1_000_000.
const day = '2027-01-01';
const fromDeposit = (balance: number, annual: number, months: number, taxExempt = false, monthlyContribution = 0) =>
  projectInvestment({ today: day, balance, principal: balance, lots: balance ? [{ date: day, amount: balance }] : [], monthlyContribution, annual, months, taxExempt });

describe('Taxa efetiva anual', () => {
  it('pré = a própria taxa; CDI = CDI × % do CDI; IPCA+ = (1+IPCA)(1+spread)−1', () => {
    const rates = { cdi_annual: 0.1, ipca_annual: 0.045 };
    expect(annualRate({ rate_type: 'pre', rate_value: 0.12 }, rates)).toEqual({ ok: true, annual: 0.12 });
    const cdi = annualRate({ rate_type: 'cdi', rate_value: 1.1 }, rates);
    expect(cdi.ok && cdi.annual).toBeCloseTo(0.11, 12);
    const ipca = annualRate({ rate_type: 'ipca', rate_value: 0.06 }, rates);
    expect(ipca.ok && ipca.annual).toBeCloseTo(0.1077, 12); // 1,045 × 1,06 − 1
  });
  it('sem taxa preenchida, pede para preencher e não chuta um valor', () => {
    expect(annualRate({ rate_type: 'cdi', rate_value: 1 }, null)).toEqual({ ok: false, missing: 'Preencha o CDI em "Taxas de referência" para ver a projeção.' });
    expect(annualRate({ rate_type: 'ipca', rate_value: 0.06 }, { cdi_annual: 0.1, ipca_annual: null }).ok).toBe(false);
    expect(annualRate({ rate_type: 'pre', rate_value: null }, null)).toEqual({ ok: false, missing: 'Preencha a taxa do investimento para ver a projeção.' });
    expect(annualRate({ rate_type: 'none', rate_value: null }, { cdi_annual: 0.1, ipca_annual: 0.04 }).ok).toBe(false);
  });
  it('taxa mensal equivalente: (1+anual)^(1/12)−1', () => {
    expect(monthlyRate(0.12)).toBeCloseTo(0.009488792934, 11);
    expect((1 + monthlyRate(0.12)) ** 12).toBeCloseTo(1.12, 12);
  });
});

describe('Projeção conferida à mão', () => {
  it('pré 12% a.a., 10.000,00 por 12 meses: bruto 11.200,00; IR 17,5% (365 dias) sobre 1.200,00 = 210,00; líquido 10.990,00', () => {
    const rows = fromDeposit(1_000_000, 0.12, 12);
    expect(rows).toHaveLength(12);
    expect(rows[0]!.interest).toBeCloseTo(9_488.792934, 4); // 10.000,00 × 0,9488793%
    expect(rows[0]!.date).toBe('2027-02-01');
    expect(rows[11]!.gross).toBeCloseTo(1_120_000, 6);
    expect(rows[11]!.tax).toBeCloseTo(21_000, 6);
    expect(rows[11]!.net).toBeCloseTo(1_099_000, 6);
  });
  it('110% do CDI (CDI 10%) = 11% a.a., 5.000,00 por 6 meses: bruto 5.000 × √1,11; IR 20% (181 dias)', () => {
    const annual = 0.1 * 1.1;
    const rows = fromDeposit(500_000, annual, 6);
    const gross = 500_000 * Math.sqrt(1.11); // 526.782,69 centavos
    expect(rows[5]!.gross).toBeCloseTo(gross, 6);
    expect(rows[5]!.gross).toBeCloseTo(526_782.69, 1);
    expect(rows[5]!.tax).toBeCloseTo((gross - 500_000) * 0.2, 6);
    expect(rows[5]!.net).toBeCloseTo(521_426.15, 1);
  });
  it('IPCA 4,5% + 6%: 10,77% a.a., 10.000,00 por 12 meses: bruto 11.077,00; IR 17,5% de 1.077,00 = 188,475; líquido 10.888,525', () => {
    const rows = fromDeposit(1_000_000, 1.045 * 1.06 - 1, 12);
    expect(rows[11]!.gross).toBeCloseTo(1_107_700, 6);
    expect(rows[11]!.tax).toBeCloseTo(18_847.5, 6);
    expect(rows[11]!.net).toBeCloseTo(1_088_852.5, 6);
  });
  it('aporte mensal: juros sobre o saldo do mês anterior, depois o aporte; a idade média inclui os aportes novos', () => {
    const rows = projectInvestment({ today: day, balance: 0, principal: 0, lots: [], monthlyContribution: 100_000, annual: 0.12, months: 2, taxExempt: false });
    expect(rows[0]).toMatchObject({ contribution: 100_000, interest: 0, gross: 100_000, net: 100_000 });
    const r = monthlyRate(0.12);
    expect(rows[1]!.interest).toBeCloseTo(100_000 * r, 8);
    expect(rows[1]!.gross).toBeCloseTo(200_000 + 100_000 * r, 8);
    // Aportes em 01/02 e 01/03: idade média de 14 dias em 01/03 → 22,5%.
    expect(rows[1]!.tax).toBeCloseTo(100_000 * r * 0.225, 8);
  });
  it('não arredonda centavos no cálculo', () => {
    expect(Number.isInteger(fromDeposit(1_000_000, 0.12, 1)[0]!.gross)).toBe(false);
  });
});

describe('Imposto de renda regressivo', () => {
  it('22,5% até 180 dias, 20% até 360, 17,5% até 720 e 15% depois', () => {
    expect([0, 180, 181, 360, 361, 720, 721, 3000].map(incomeTaxRate)).toEqual([0.225, 0.225, 0.2, 0.2, 0.175, 0.175, 0.15, 0.15]);
  });
  it('usa a idade média dos aportes: 25 meses depois, 15%', () => {
    const rows = fromDeposit(1_000_000, 0.12, 25);
    const last = rows.at(-1)!;
    expect(last.tax).toBeCloseTo((last.gross - 1_000_000) * 0.15, 6);
  });
  it('isento: líquido igual ao bruto', () => {
    const rows = fromDeposit(1_000_000, 0.12, 12, true);
    expect(rows.every((r) => r.tax === 0 && r.net === r.gross)).toBe(true);
    expect(rows[11]!.net).toBeCloseTo(1_120_000, 6);
  });
});

describe('Período, meta e real × projetado', () => {
  it('24 meses por padrão, cortado no vencimento ou na data da meta (o que vier primeiro)', () => {
    expect(projectionMonths(day, 24)).toBe(24);
    expect(projectionMonths(day, 24, '2027-07-01')).toBe(6);
    expect(projectionMonths(day, 60, '2029-01-01', '2028-01-15')).toBe(12);
    expect(projectionMonths(day, 12, '2026-01-01')).toBe(12); // data passada não limita
  });
  it('meta atingida: o primeiro mês com líquido ≥ meta', () => {
    const rows = fromDeposit(1_000_000, 0.12, 24);
    const hit = goalReached(rows, 1_050_000, 1_000_000);
    expect(hit && hit !== 'now' && hit.net).toBeGreaterThanOrEqual(1_050_000);
    const index = rows.findIndex((r) => r === hit);
    expect(rows[index - 1]!.net).toBeLessThan(1_050_000);
  });
  it('meta não atingida no período, ou já atingida hoje', () => {
    expect(goalReached(fromDeposit(1_000_000, 0.12, 24), 2_000_000, 1_000_000)).toBeNull();
    expect(goalReached([], 500_000, 1_000_000)).toBe('now');
  });
  it('ponto de partida e diferença entre o projetado e o real até hoje', () => {
    const entries = [
      { kind: 'deposit', amount_cents: 1_000_000, entry_date: '2026-01-01' },
      { kind: 'withdrawal', amount_cents: 200_000, entry_date: '2026-07-01' },
      { kind: 'yield', amount_cents: 50_000, entry_date: '2026-12-01' },
    ];
    const start = startingPoint(entries, day);
    expect(start).toMatchObject({ balance: 850_000, principal: 800_000 });
    expect(start.lots).toEqual([{ date: '2026-01-01', amount: 800_000 }]);
    const expected = 1_000_000 * 1.1 ** (365 / 365) - 200_000 * 1.1 ** (184 / 365);
    expect(projectedToDate(entries, 0.1, day)).toBeCloseTo(expected, 6);
  });
  it('taxas digitadas em % viram fração', () => {
    expect([parsePercent('12,5'), parsePercent('110'), parsePercent('10.65'), parsePercent(''), parsePercent('abc')]).toEqual([0.125, 1.1, 0.1065, null, Number.NaN]);
    expect(percentText(1.1)).toBe('110');
    expect(percentText(0.1065)).toBe('10,65');
  });
  it('o formulário valida tipo de taxa e liquidez em dias', () => {
    const base = { household_id: '00000000-0000-4000-8000-000000000001', name: 'CDB', kind: 'investment', target_cents: 0, target_date: null };
    expect(investmentProjectSchema.safeParse({ ...base, rate_type: 'cdi', rate_value: 1.1 }).success).toBe(true);
    expect(investmentProjectSchema.safeParse({ ...base, rate_type: 'none', rate_value: 0.1 }).success).toBe(false);
    expect(investmentProjectSchema.safeParse({ ...base, liquidity: 'days' }).success).toBe(false);
    expect(investmentProjectSchema.safeParse({ ...base, liquidity: 'days', liquidity_days: 30 }).success).toBe(true);
  });
});

describe('Reserva de emergência', () => {
  const me = '00000000-0000-4000-8000-0000000000a1';
  const other = '00000000-0000-4000-8000-0000000000a2';
  const house = '00000000-0000-4000-8000-0000000000c1';
  const expense = '00000000-0000-4000-8000-0000000000d1';
  const invest = '00000000-0000-4000-8000-0000000000d2';
  let n = 0;
  const tx = (date: string, amount: number, scope: string, payer: string, category = expense): Row<'transactions'> => ({
    id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, household_id: house, created_by: payer, date, description: 'Gasto', amount_cents: amount, category_id: category,
    paid_by_user_id: payer, account_id: null, card_id: null, scope, nature: 'variable', installment_no: 1, installment_total: 1, plan_id: null, recurring_income_id: null,
  });
  const snapshot = () => {
    const s = Object.fromEntries(dataTables.map((t) => [t, []])) as unknown as Snapshot;
    s.categories = [{ id: expense, household_id: house, created_by: me, name: 'Mercado', kind: 'expense', monthly_cap_cents: null }, { id: invest, household_id: house, created_by: me, name: 'Investimentos', kind: 'expense', monthly_cap_cents: null }];
    for (const m of ['01', '02', '03', '04', '05', '06']) s.transactions.push(tx(`2027-${m}-10`, 100_000, 'personal', me));
    s.transactions.push(tx('2027-03-05', 30_000, 'house', me)); // minha parte paga da casa: conta
    s.transactions.push(tx('2027-03-05', 50_000, 'house', other)); // paga por outra pessoa: não conta
    s.transactions.push(tx('2027-04-02', 400_000, 'personal', me, invest)); // aporte no investimento: não é gasto
    s.transactions.push(tx('2027-07-03', 900_000, 'personal', me)); // mês ainda aberto: não conta
    return s;
  };
  it('média dos últimos 6 meses fechados pelo monthlyLedger: pessoais + o que paguei da casa', () => {
    const average = averageMonthlyExpenses(snapshot(), me, '2027-07-15');
    expect(average).toEqual({ average: (6 * 100_000 + 30_000) / 6, months: 6 });
  });
  it('sem meses fechados com dados, não chuta: pede para digitar', () => {
    expect(averageMonthlyExpenses(snapshot(), me, '2027-01-15')).toBeNull();
  });
  it('meta = meses × média; quanto tem, quanto falta, % e meses para completar com o aporte', () => {
    expect(reservePlan({ months: 6, average: 105_000, balance: 330_000, monthlyContribution: 50_000 })).toEqual({ target: 630_000, balance: 330_000, missing: 300_000, percent: (330_000 / 630_000) * 100, monthsToComplete: 6 });
    expect(reservePlan({ months: 6, average: 100_000, balance: 700_000, monthlyContribution: 0 })).toMatchObject({ missing: 0, percent: 100, monthsToComplete: 0 });
    expect(reservePlan({ months: 6, average: 100_000, balance: 0, monthlyContribution: 0 }).monthsToComplete).toBeNull();
  });
});

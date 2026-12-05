import { addMonths } from './casa-calculations';

/** Contract terms of the apartment purchase, mirroring the "Premissas" sheet. Money in cents, dates YYYY-MM-DD, rates as fractions. */
export type Contract = {
  price: number; down_total: number; down_now: number; down_now_date: string; down_rest_qty: number; down_rest_start: string;
  m1_value: number; m1_qty: number; m1_start: string; m2_value: number; m2_qty: number; m2_start: string;
  intermediates: { value: number; date: string }[];
  subsidy: number; fgts_balance: number; use_fgts: boolean;
  financed: number; annual_rate: number; term_months: number; caixa_first: number; caixa_signing: string;
  works_start: string; works_end: string; keys: string; admin_fee: number; insurance: number; correction_rate: number;
  fees_total: number; fees_installment: number; fees_qty: number; fees_start: string;
  extras: { name: string; amount: number; date: string }[];
  proposal_income: number; monthly_income: number; condo: number; iptu: number;
};

/** Values from the "Minha simulação" scenario of Planejamento_Apartamento_2.xlsx. */
export const spreadsheetContract: Contract = {
  price: 28900000, down_total: 1476481, down_now: 400000, down_now_date: '2026-10-02', down_rest_qty: 3, down_rest_start: '2026-11-10',
  m1_value: 140000, m1_qty: 26, m1_start: '2027-02-20', m2_value: 60208, m2_qty: 24, m2_start: '2029-02-20',
  intermediates: [{ value: 479509, date: '2027-07-20' }, { value: 479509, date: '2027-12-20' }, { value: 479509, date: '2027-12-20' }],
  subsidy: 500000, fgts_balance: 200000, use_fgts: true,
  financed: 20400000, annual_rate: 0.065, term_months: 360, caixa_first: 134346, caixa_signing: '2027-01-20',
  works_start: '2026-03-01', works_end: '2028-11-01', keys: '2029-01-31', admin_fee: 2500, insurance: 6000, correction_rate: 0.06,
  fees_total: 1276845, fees_installment: 60106, fees_qty: 24, fees_start: '2027-01-20',
  extras: [{ name: 'Avaliação de engenharia da Caixa', amount: 150000, date: '2027-01-20' }, { name: 'Ligações de luz e água + vistoria', amount: 30000, date: '2029-01-01' }],
  proposal_income: 489452, monthly_income: 330000, condo: 35000, iptu: 6000,
};

export function readContract(assumptions: unknown): Contract | null {
  if (!assumptions || typeof assumptions !== 'object' || Array.isArray(assumptions)) return null;
  const value = (assumptions as Record<string, unknown>)['contract'];
  return value && typeof value === 'object' ? { ...spreadsheetContract, ...(value as Partial<Contract>) } : null;
}

const month = (date: string) => `${date.slice(0, 7)}-01`;
export const monthsBetween = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
/** Builder installments grow by the annual correction from the down-payment month. */
export const corrected = (c: Contract, cents: number, date: string) => Math.round(cents * (1 + c.correction_rate) ** (Math.max(0, monthsBetween(c.down_now_date, date)) / 12));

/** Intermediate payments after the FGTS balance is applied, first to last. */
export function intermediatesAfterFgts(c: Contract) {
  let fgts = c.use_fgts ? c.fgts_balance : 0;
  return c.intermediates.map((item) => { const used = Math.min(fgts, item.value); fgts -= used; return { ...item, fgts: used, due: item.value - used }; });
}

export type ScheduleItem =
  | { key: string; table: 'commitment'; name: string; kind: string; date: string; amount_cents: number; counts_in_goal: boolean }
  | { key: string; table: 'series'; name: string; kind: string; start: string; monthly_cents: number; qty: number; corrected: boolean; counts_in_goal: boolean };

/** The payments the contract creates in the app's apartment schedule. */
export function contractSchedule(c: Contract): ScheduleItem[] {
  const items: ScheduleItem[] = [];
  if (c.down_now > 0) items.push({ key: 'down_now', table: 'commitment', name: 'Entrada à vista', kind: 'entrada', date: c.down_now_date, amount_cents: c.down_now, counts_in_goal: true });
  const rest = c.down_total - c.down_now;
  if (rest > 0 && c.down_rest_qty > 0) items.push({ key: 'down_rest', table: 'series', name: 'Restante da entrada', kind: 'entrada', start: month(c.down_rest_start), monthly_cents: Math.round(rest / c.down_rest_qty), qty: c.down_rest_qty, corrected: false, counts_in_goal: true });
  if (c.m1_value > 0 && c.m1_qty > 0) items.push({ key: 'm1', table: 'series', name: 'Mensais 01 (obra)', kind: 'mensal', start: month(c.m1_start), monthly_cents: c.m1_value, qty: c.m1_qty, corrected: true, counts_in_goal: true });
  if (c.m2_value > 0 && c.m2_qty > 0) items.push({ key: 'm2', table: 'series', name: 'Mensais 02 (pós-chaves)', kind: 'post_key', start: month(c.m2_start), monthly_cents: c.m2_value, qty: c.m2_qty, corrected: true, counts_in_goal: false });
  intermediatesAfterFgts(c).forEach((item, i) => { if (item.due > 0) items.push({ key: `int${i + 1}`, table: 'commitment', name: `Intermediária ${i + 1}`, kind: 'intermediaria', date: item.date, amount_cents: corrected(c, item.due, item.date), counts_in_goal: true }); });
  if (c.fees_installment > 0 && c.fees_qty > 0) items.push({ key: 'fees', table: 'series', name: 'Custas da documentação', kind: 'custas', start: month(c.fees_start), monthly_cents: c.fees_installment, qty: c.fees_qty, corrected: false, counts_in_goal: true });
  c.extras.forEach((item, i) => { if (item.amount > 0) items.push({ key: `extra${i + 1}`, table: 'commitment', name: item.name, kind: 'avaliacao', date: item.date, amount_cents: item.amount, counts_in_goal: true }); });
  return items;
}

/** Share of the works finished in a month: the household's estimate when set, otherwise a straight line from start to end. */
export function worksPct(c: Contract, m: string, progress: Record<string, number>) {
  const saved = progress[m];
  if (saved !== undefined) return saved / 100;
  const total = Math.max(1, monthsBetween(c.works_start, c.works_end));
  return Math.min(1, Math.max(0, monthsBetween(c.works_start, m) / total));
}

export type FlowRow = { month: string; phase: 'Obra' | 'Pós-chaves'; down: number; builder: number; intermediate: number; fees: number; extras: number; works: number; caixa: number; condo: number; total: number; ratio: number; leftover: number };

/** Month-by-month cost of the apartment, like the "Fluxo Mensal" sheet, through December 2031 or two years after the keys. */
export function contractFlow(c: Contract, progress: Record<string, number> = {}): FlowRow[] {
  const monthlyRate = (1 + c.annual_rate) ** (1 / 12) - 1;
  const first = month([c.down_now_date, c.down_rest_start, c.m1_start, c.fees_start].sort()[0] ?? c.down_now_date);
  const keys = month(c.keys);
  const last = [addMonths(keys, 24), '2031-12-01'].sort().at(-1) ?? '2031-12-01';
  const ints = intermediatesAfterFgts(c);
  const rows: FlowRow[] = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const inSeries = (start: string, qty: number) => { const i = monthsBetween(month(start), m); return i >= 0 && i < qty; };
    const down = (month(c.down_now_date) === m ? c.down_now : 0) + (inSeries(c.down_rest_start, c.down_rest_qty) ? Math.round((c.down_total - c.down_now) / Math.max(1, c.down_rest_qty)) : 0);
    const builder = (inSeries(c.m1_start, c.m1_qty) ? corrected(c, c.m1_value, m) : 0) + (inSeries(c.m2_start, c.m2_qty) ? corrected(c, c.m2_value, m) : 0);
    const intermediate = ints.filter((item) => month(item.date) === m).reduce((sum, item) => sum + corrected(c, item.due, item.date), 0);
    const fees = inSeries(c.fees_start, c.fees_qty) ? c.fees_installment : 0;
    const extras = c.extras.filter((item) => month(item.date) === m).reduce((sum, item) => sum + item.amount, 0);
    const building = m > month(c.caixa_signing) && m <= keys;
    const works = building ? Math.round(c.financed * worksPct(c, m, progress) * monthlyRate) + c.admin_fee + c.insurance : 0;
    const caixa = m > keys && monthsBetween(keys, m) <= c.term_months ? c.caixa_first : 0;
    const condo = m > keys ? c.condo + c.iptu : 0;
    const total = down + builder + intermediate + fees + extras + works + caixa;
    const monthly = builder + fees + works + caixa;
    rows.push({ month: m, phase: m > keys ? 'Pós-chaves' : 'Obra', down, builder, intermediate, fees, extras, works, caixa, condo, total, ratio: c.proposal_income ? monthly / c.proposal_income : 0, leftover: c.monthly_income - total - condo });
  }
  return rows;
}

/** Headline numbers of the "Resumo" and "Checagem da Proposta" sheets. */
export function contractSummary(c: Contract, progress: Record<string, number> = {}) {
  const flow = contractFlow(c, progress);
  const sum = (key: keyof Omit<FlowRow, 'month' | 'phase'>, rows = flow) => rows.reduce((total, row) => total + row[key], 0);
  const peak = flow.reduce<FlowRow | undefined>((best, row) => (!best || row.total + row.condo > best.total + best.condo ? row : best), undefined);
  const worstRatio = flow.reduce<FlowRow | undefined>((best, row) => (!best || row.ratio > best.ratio ? row : best), undefined);
  const building = flow.filter((row) => row.phase === 'Obra' && row.month > month(c.caixa_signing));
  const afterKeys = flow.filter((row) => row.phase === 'Pós-chaves').slice(0, 24);
  const nominalBuilder = c.m1_value * c.m1_qty + c.m2_value * c.m2_qty;
  const intermediates = c.intermediates.reduce((total, item) => total + item.value, 0);
  return {
    flow,
    totals: { down: sum('down'), builder: sum('builder') + sum('intermediate'), works: sum('works'), documents: sum('fees') + sum('extras'), caixa: sum('caixa') },
    peak, worstRatio, limit: 0.5,
    overLimitCents: worstRatio ? Math.max(0, Math.round(worstRatio.ratio * c.proposal_income - 0.5 * c.proposal_income)) : 0,
    monthsOverLimit: flow.filter((row) => row.ratio > 0.5).length,
    avgBuilding: building.length ? Math.round(building.reduce((total, row) => total + row.total - row.intermediate, 0) / building.length) : 0,
    avgAfterKeys: afterKeys.length ? Math.round(afterKeys.reduce((total, row) => total + row.total + row.condo, 0) / afterKeys.length) : 0,
    negativeMonths: flow.filter((row) => row.leftover < 0).length,
    proSoluto: c.price ? nominalBuilder / c.price : 0,
    proSolutoAfterKeys: c.price ? (c.m2_value * c.m2_qty) / c.price : 0,
    closingGap: c.down_total + nominalBuilder + intermediates + c.subsidy + c.financed - c.price,
  };
}

export type Phase = { key: 'entrada' | 'obra' | 'chaves' | 'pos'; label: string; detail: string; start: string; end: string; months: number; typical: number };

/** Timeline phases from the contract flow, each with its typical (median) monthly payment. */
export function contractPhases(c: Contract, progress: Record<string, number> = {}): Phase[] {
  const flow = contractFlow(c, progress);
  const keys = month(c.keys);
  const median = (values: number[]) => { const v = values.filter((x) => x > 0).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : 0; };
  const downRows = flow.filter((r) => r.down > 0);
  const downEnd = downRows.at(-1)?.month ?? flow[0]?.month ?? keys;
  const groups: [Phase['key'], string, string, FlowRow[], (r: FlowRow) => number][] = [
    ['entrada', 'Entrada', 'Sinal e parcelas da entrada', flow.filter((r) => r.month <= downEnd), (r) => r.down],
    ['obra', 'Obra', 'Mensais 01 + evolução de obra', flow.filter((r) => r.month > downEnd && r.month < keys), (r) => r.builder + r.works],
    ['chaves', 'Chaves', 'Mês da entrega', flow.filter((r) => r.month === keys), (r) => r.total],
    ['pos', 'Pós-chaves', 'Mensais 02 + Caixa', flow.filter((r) => r.month > keys).slice(0, 24), (r) => r.builder + r.caixa],
  ];
  return groups.filter(([, , , rows]) => rows.length).map(([key, label, detail, rows, value]) => ({ key, label, detail, start: rows[0]!.month, end: rows.at(-1)!.month, months: rows.length, typical: median(rows.map(value)) }));
}

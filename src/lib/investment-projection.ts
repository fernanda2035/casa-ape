/**
 * Investment projection: pure functions, no network. Amounts are in cents as decimal numbers;
 * rounding to whole cents happens only on display (money()).
 */
import { addMonths } from './casa-calculations';
import { monthlyLedger } from './monthly-ledger';
import type { Row, Snapshot } from './casa-types';

export const rateTypes = ['pre', 'cdi', 'ipca', 'none'] as const;
export type RateType = typeof rateTypes[number];
export const rateTypeLabels: Record<RateType, string> = { pre: 'Prefixado (% ao ano)', cdi: '% do CDI', ipca: 'IPCA + taxa', none: 'Sem taxa definida' };
export const liquidities = ['daily', 'maturity', 'days'] as const;
export type Liquidity = typeof liquidities[number];
export const liquidityLabels: Record<Liquidity, string> = { daily: 'Diária', maturity: 'No vencimento', days: 'Depois de alguns dias' };
export const horizons = [12, 24, 60] as const;

export type RateInput = { rate_type: string; rate_value: number | null };
export type MarketRates = { cdi_annual: number | null; ipca_annual: number | null } | null | undefined;

/** Effective annual rate: pré = rate; CDI = cdi × % do CDI; IPCA+ = (1+ipca)(1+spread)−1. Never guesses a missing rate. */
export function annualRate(project: RateInput, rates: MarketRates): { ok: true; annual: number } | { ok: false; missing: string } {
  const value = project.rate_value === null ? null : Number(project.rate_value);
  if (project.rate_type === 'none') return { ok: false, missing: 'Escolha o tipo de taxa do investimento para ver a projeção.' };
  if (value === null || !Number.isFinite(value)) return { ok: false, missing: 'Preencha a taxa do investimento para ver a projeção.' };
  if (project.rate_type === 'pre') return { ok: true, annual: value };
  if (project.rate_type === 'cdi') {
    const cdi = rates?.cdi_annual;
    return cdi === null || cdi === undefined ? { ok: false, missing: 'Preencha o CDI em "Taxas de referência" para ver a projeção.' } : { ok: true, annual: Number(cdi) * value };
  }
  if (project.rate_type === 'ipca') {
    const ipca = rates?.ipca_annual;
    return ipca === null || ipca === undefined ? { ok: false, missing: 'Preencha o IPCA em "Taxas de referência" para ver a projeção.' } : { ok: true, annual: (1 + Number(ipca)) * (1 + value) - 1 };
  }
  return { ok: false, missing: 'Escolha o tipo de taxa do investimento para ver a projeção.' };
}

/** Monthly rate equivalent to an annual effective rate. */
export const monthlyRate = (annual: number) => (1 + annual) ** (1 / 12) - 1;

/** Regressive income tax on the gain, by the age of the money in days. */
export function incomeTaxRate(days: number) {
  if (days <= 180) return 0.225;
  if (days <= 360) return 0.2;
  if (days <= 720) return 0.175;
  return 0.15;
}

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from.slice(0, 10)}T12:00:00Z`)) / dayMs);

/** Same day `n` months later, clamped to the month's last day (31/01 + 1 = 28 or 29/02). */
export function addMonthsKeepDay(date: string, n: number) {
  const target = addMonths(date, n).slice(0, 7);
  const lastDay = new Date(Date.UTC(Number(target.slice(0, 4)), Number(target.slice(5, 7)), 0)).getUTCDate();
  return `${target}-${String(Math.min(Number(date.slice(8, 10)), lastDay)).padStart(2, '0')}`;
}

/** Months to project: the chosen horizon, cut at the maturity or the goal date (whichever comes first, if after today). */
export function projectionMonths(today: string, chosen: number, ...limits: (string | null | undefined)[]) {
  let months = chosen;
  for (const limit of limits) {
    if (!limit || limit <= today) continue;
    let n = 0;
    while (n < months && addMonthsKeepDay(today, n + 1) <= limit) n++;
    months = n;
  }
  return months;
}

export type Lot = { date: string; amount: number };
/** Average age in days of the money put in, weighted by amount. */
export function averageAge(lots: Lot[], on: string) {
  const total = lots.reduce((s, l) => s + l.amount, 0);
  return total > 0 ? lots.reduce((s, l) => s + l.amount * daysBetween(l.date, on), 0) / total : 0;
}

export type ProjectionRow = { index: number; date: string; contribution: number; interest: number; gross: number; tax: number; net: number; principal: number };
export type ProjectionInput = {
  today: string; balance: number; principal: number; lots: Lot[];
  monthlyContribution: number; annual: number; months: number; taxExempt: boolean;
};

/**
 * Month by month from today: interest on last month's balance, then the planned contribution.
 * Net = gross − income tax on the gain (gross − principal), at the rate for the average age of the contributions.
 */
export function projectInvestment(input: ProjectionInput): ProjectionRow[] {
  const rate = monthlyRate(input.annual);
  const lots = [...input.lots];
  let gross = input.balance; let principal = input.principal;
  const rows: ProjectionRow[] = [];
  for (let index = 1; index <= input.months; index++) {
    const date = addMonthsKeepDay(input.today, index);
    const interest = gross * rate;
    gross += interest + input.monthlyContribution;
    principal += input.monthlyContribution;
    if (input.monthlyContribution > 0) lots.push({ date, amount: input.monthlyContribution });
    const tax = input.taxExempt ? 0 : Math.max(0, gross - principal) * incomeTaxRate(averageAge(lots, date));
    rows.push({ index, date, contribution: input.monthlyContribution, interest, gross, tax, net: gross - tax, principal });
  }
  return rows;
}

type EntryLike = Pick<Row<'investment_entries'>, 'kind' | 'amount_cents' | 'entry_date'>;

/** Starting point for the projection from the recorded entries: balance, principal (put in minus taken out) and the lots that make it. */
export function startingPoint(entries: EntryLike[], today: string) {
  const past = entries.filter((e) => e.entry_date <= today);
  const deposits = past.filter((e) => e.kind === 'deposit');
  const put = deposits.reduce((s, e) => s + e.amount_cents, 0);
  const taken = past.filter((e) => e.kind === 'withdrawal').reduce((s, e) => s + e.amount_cents, 0);
  const yields = past.filter((e) => e.kind === 'yield').reduce((s, e) => s + e.amount_cents, 0);
  const principal = Math.max(0, put - taken);
  // Withdrawals take money out proportionally from every deposit, so the average age stays the same.
  const scale = put > 0 ? principal / put : 0;
  return { balance: put - taken + yields, principal, lots: deposits.map((e) => ({ date: e.entry_date, amount: e.amount_cents * scale })) };
}

/** First projected month whose net balance reaches the goal; 'now' if it is already reached; null if not within the period. */
export function goalReached(rows: ProjectionRow[], target: number, currentNet: number): ProjectionRow | 'now' | null {
  if (target <= 0) return null;
  if (currentNet >= target) return 'now';
  return rows.find((r) => r.net >= target) ?? null;
}

/**
 * What the entries would be worth today at the effective rate (gross, compounding by day), to compare with the
 * balance recorded by hand. Manual yields are not part of it: they are what the comparison measures.
 */
export function projectedToDate(entries: EntryLike[], annual: number, today: string) {
  return entries.filter((e) => e.entry_date <= today && e.kind !== 'yield').reduce((sum, e) => {
    const grown = e.amount_cents * (1 + annual) ** (daysBetween(e.entry_date, today) / 365);
    return sum + (e.kind === 'deposit' ? grown : -grown);
  }, 0);
}

/** Lançamentos that are money moved into or out of investments: they are not spending for the reserve. */
export function investmentTransactionIds(snapshot: Pick<Snapshot, 'investment_entries' | 'transactions' | 'categories'>) {
  const linked = new Set(snapshot.investment_entries.flatMap((e) => (e.transaction_id ? [e.transaction_id] : [])));
  const categories = new Set(snapshot.categories.filter((c) => ['investimentos', 'resgate de investimentos'].includes(c.name.trim().toLowerCase())).map((c) => c.id));
  return new Set(snapshot.transactions.filter((t) => linked.has(t.id) || categories.has(t.category_id)).map((t) => t.id));
}

/**
 * Average of my expenses over the last `months` closed months, from monthlyLedger: my personal expenses plus the house
 * expenses I paid (not the apartment, not money moved into investments). Months before my first data are left out.
 * Null when there is no closed month with data.
 */
export function averageMonthlyExpenses(snapshot: Snapshot, userId: string, today: string, months = 6) {
  const skip = investmentTransactionIds(snapshot);
  const mine: Snapshot = {
    ...snapshot,
    transactions: snapshot.transactions.filter((t) => !skip.has(t.id) && (t.scope !== 'house' || t.paid_by_user_id === userId)),
    plans: snapshot.plans.filter((p) => p.scope !== 'house' || p.owner_user_id === userId),
  };
  const lastClosed = addMonths(today, -1).slice(0, 7);
  const firstMonth = addMonths(today, -months).slice(0, 7);
  const rows = monthlyLedger(mine, userId, lastClosed).rows.filter((r) => r.month >= firstMonth && r.month <= lastClosed);
  if (!rows.length) return null;
  return { average: rows.reduce((s, r) => s + r.house + r.personal, 0) / rows.length, months: rows.length };
}

/** Emergency reserve: goal = months × average monthly expenses; how much is there, what is missing and when it completes. */
export function reservePlan({ months, average, balance, monthlyContribution }: { months: number; average: number; balance: number; monthlyContribution: number }) {
  const target = months * average;
  const missing = Math.max(0, target - balance);
  const percent = target > 0 ? Math.min(100, Math.max(0, (balance / target) * 100)) : 0;
  const monthsToComplete = missing === 0 ? 0 : monthlyContribution > 0 ? Math.ceil(missing / monthlyContribution) : null;
  return { target, balance, missing, percent, monthsToComplete };
}

/** "12,5" → 0.125 and "110" → 1.1 (percent typed by the person, as a fraction); blank → null; invalid → NaN. */
export function parsePercent(text: string) {
  const raw = text.trim().replace('%', '').trim();
  const clean = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  if (!clean) return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value / 100 : Number.NaN;
}
/** 0.125 → "12,5" (for inputs); null → "". */
export const percentText = (fraction: number | null | undefined) =>
  fraction === null || fraction === undefined ? '' : String(Number((Number(fraction) * 100).toFixed(6))).replace('.', ',');
/** 0.1077 → "10,77%". */
export const percentLabel = (fraction: number) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(fraction * 100)}%`;

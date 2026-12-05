import { addMonths, openingBalance, recurringIncomeFor } from './casa-calculations';
import type { Snapshot } from './casa-types';
import { apartmentPayments } from './apartment-calculations';
import { transactionRemaining } from './payment-calculations';

export const LEDGER_END = '2029-12';

export type LedgerRow = { month: string; income: number; spent: number; balance: number; accumulated: number };

/**
 * The single source of monthly and accumulated balance for Início, Apê and Previsão.
 * Income: income lançamentos + projected recurring incomes. Spent: house + my personal expenses (still owed),
 * payments on their date, active plans not yet lançados, and apartment payments. Accumulated starts at the opening balance.
 * A negative month is one whose own result (balance) is below zero.
 */
export type LedgerOptions = { incomeOf?: 'all' | 'mine'; raise?: number; raiseFrom?: string };

export function monthlyLedger(snapshot: Snapshot, userId: string, end = LEDGER_END, options: LedgerOptions = {}) {
  if (options.incomeOf === 'mine') {
    const incomeIds = new Set(snapshot.categories.filter((c) => c.kind === 'income').map((c) => c.id));
    snapshot = { ...snapshot, transactions: snapshot.transactions.filter((t) => !incomeIds.has(t.category_id) || t.paid_by_user_id === userId), recurring_incomes: snapshot.recurring_incomes.filter((r) => r.paid_by_user_id === userId) };
  }
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const apartment = apartmentPayments(snapshot);
  const starts = [
    ...snapshot.transactions.map((t) => t.date.slice(0, 7)),
    ...apartment.map((a) => a.date.slice(0, 7)),
    ...snapshot.recurring_incomes.map((r) => r.start_month.slice(0, 7)),
    ...snapshot.plans.filter((p) => !p.cut_decision).map((p) => p.start_month.slice(0, 7)),
  ].sort();
  const rows: LedgerRow[] = [];
  let accumulated = openingBalance(snapshot);
  if (!starts.length) return { rows, negativeMonths: 0, opening: accumulated };
  const mine = (t: { scope: string; created_by: string }) => t.scope === 'house' || t.created_by === userId;
  for (let month = starts[0]!; month <= end; month = addMonths(month, 1).slice(0, 7)) {
    let income = recurringIncomeFor(snapshot, month); let spent = 0;
    for (const t of snapshot.transactions) {
      if (!t.date.startsWith(month)) continue;
      const plan = t.plan_id ? snapshot.plans.find((p) => p.id === t.plan_id) : undefined;
      if (plan?.cut_decision) continue;
      if (categories.get(t.category_id)?.kind === 'income') income += t.amount_cents;
      else if (mine(t)) spent += transactionRemaining(snapshot, t);
    }
    for (const p of snapshot.financial_payments) {
      if (!p.payment_date.startsWith(month)) continue;
      const t = snapshot.transactions.find((x) => x.id === p.transaction_id);
      if (!t || mine(t)) spent += p.amount_cents;
    }
    const first = `${month}-01`;
    for (const plan of snapshot.plans) {
      if (plan.cut_decision || plan.payment_method === 'card_in_bill' || plan.start_month > first || (plan.end_month && plan.end_month < first) || !mine(plan)) continue;
      const represented = snapshot.transactions.some((t) => t.plan_id === plan.id && (plan.qty !== null || t.date.startsWith(month)));
      if (!represented) spent += plan.amount_cents;
    }
    for (const a of apartment) if (a.date.startsWith(month)) spent += a.amount_cents;
    if (options.raise && options.raiseFrom && month > options.raiseFrom) {
      const diff = (Number(month.slice(0, 4)) - Number(options.raiseFrom.slice(0, 4))) * 12 + Number(month.slice(5, 7)) - Number(options.raiseFrom.slice(5, 7));
      income = Math.round(income * (1 + options.raise) ** Math.floor(diff / 12));
    }
    const balance = income - spent; accumulated += balance;
    rows.push({ month, income, spent, balance, accumulated });
  }
  return { rows, negativeMonths: rows.filter((r) => r.balance < 0).length, opening: openingBalance(snapshot) };
}

/** Início: the shared ledger up to the chosen month, plus what is still owed ahead. */
export function generalBalance(snapshot: Snapshot, userId: string, currentMonth: string) {
  const ledger = monthlyLedger(snapshot, userId);
  const past = ledger.rows.filter((r) => r.month <= currentMonth);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const futureInstallments = snapshot.transactions
    .filter((t) => t.date.slice(0, 7) > currentMonth && t.installment_total > 1 && categories.get(t.category_id)?.kind !== 'income' && (t.scope === 'house' || t.created_by === userId))
    .reduce((sum, t) => sum + transactionRemaining(snapshot, t), 0);
  return { rows: past, accumulated: past.at(-1)?.accumulated ?? ledger.opening, futureInstallments, negativeMonths: ledger.negativeMonths, totalMonths: ledger.rows.length, projected: ledger.rows.at(-1)?.accumulated ?? ledger.opening, projectedMonth: ledger.rows.at(-1)?.month ?? null };
}

/** Scenario summary from a ledger: negative months (whole ledger and from `start`), worst accumulated balance from `start`, and the first month back to positive after the first negative one. */
export function scenarioResult(ledger: ReturnType<typeof monthlyLedger>, start: string) {
  const rows = ledger.rows.filter((r) => r.month >= start);
  const worst = rows.reduce<LedgerRow | null>((w, r) => (!w || r.accumulated < w.accumulated ? r : w), null);
  const firstNegative = rows.find((r) => r.accumulated < 0);
  const back = firstNegative ? rows.find((r) => r.month > firstNegative.month && r.accumulated >= 0) ?? null : null;
  return { negativeMonths: ledger.negativeMonths, totalMonths: ledger.rows.length, aheadNegative: rows.filter((r) => r.balance < 0).length, worst, everNegative: Boolean(firstNegative), back };
}

export type Upcoming = { key: string; date: string; name: string; amount: number; kind: 'Apê' | 'Parcela' | 'Despesa' | 'Fatura' };

/** Bills due from today through the next 30 days: apartment payments, expenses still owed (house or mine) and card bills on their due day; sorted by date. */
export function upcomingDue(snapshot: Snapshot, userId: string, today: string, days = 30): Upcoming[] {
  const end = new Date(`${today}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + days);
  const last = end.toISOString().slice(0, 10);
  const inRange = (d: string) => d >= today && d <= last;
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const out: Upcoming[] = [];
  for (const a of apartmentPayments(snapshot)) { const d = a.date.length === 10 ? a.date : `${a.date.slice(0, 7)}-01`; if (inRange(d)) out.push({ key: `a-${a.id}-${a.installment_no}`, date: d, name: a.name, amount: a.amount_cents, kind: 'Apê' }); }
  for (const t of snapshot.transactions) {
    if (!inRange(t.date) || categories.get(t.category_id)?.kind === 'income' || t.card_id || !(t.scope === 'house' || t.created_by === userId)) continue;
    const left = transactionRemaining(snapshot, t);
    if (left > 0) out.push({ key: `t-${t.id}`, date: t.date, name: t.installment_total > 1 ? `${t.description} · ${t.installment_no}/${t.installment_total}` : t.description, amount: left, kind: t.installment_total > 1 ? 'Parcela' : 'Despesa' });
  }
  for (const card of snapshot.cards) {
    for (const base of [today, last]) {
      const month = base.slice(0, 7);
      const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
      const d = `${month}-${String(Math.min(card.due_day, lastDay)).padStart(2, '0')}`;
      if (!inRange(d) || out.some((u) => u.key === `c-${card.id}-${month}`)) continue;
      const bill = snapshot.transactions.filter((t) => t.card_id === card.id && t.date.startsWith(month)).reduce((s, t) => s + t.amount_cents, 0);
      const paid = snapshot.card_monthly_payments.some((p) => p.card_id === card.id && p.month.startsWith(month));
      if (bill > 0 && !paid) out.push({ key: `c-${card.id}-${month}`, date: d, name: `Fatura ${card.name}`, amount: bill, kind: 'Fatura' });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

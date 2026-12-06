import { addMonths, billStatus, openingBalance, recurringIncomeFor } from './casa-calculations';
import { today as currentDay, type Snapshot } from './casa-types';
import { apartmentPayments } from './apartment-calculations';
import { transactionRemaining } from './payment-calculations';

/** Years the ledger looks ahead from today when nothing is scheduled further. */
export const LEDGER_YEARS = 5;
const LEDGER_MAX_YEARS = 50;

/**
 * Last month (YYYY-MM) of the ledger: today + 5 years, or the last scheduled item if later
 * (apartment payment, lançamento, plan end or last installment, recurring income end), capped at 50 years.
 */
export function ledgerEnd(snapshot: Snapshot, now = currentDay()) {
  const first = `${now.slice(0, 7)}-01`;
  const dates = [
    addMonths(first, LEDGER_YEARS * 12),
    ...apartmentPayments(snapshot).map((a) => a.date),
    ...snapshot.transactions.map((t) => t.date),
    ...snapshot.plans.filter((p) => !p.cut_decision).flatMap((p) => p.end_month ? [p.end_month] : p.qty ? [addMonths(p.start_month, p.qty - 1)] : []),
    ...snapshot.recurring_incomes.flatMap((r) => r.end_month ? [r.end_month] : []),
  ].map((d) => d.slice(0, 7)).sort();
  const cap = addMonths(first, LEDGER_MAX_YEARS * 12).slice(0, 7);
  const last = dates.at(-1)!;
  return last > cap ? cap : last;
}

/** House rows count for everyone; personal rows only for the person they belong to. */
export const isMine = (row: { scope: string; paid_by_user_id: string }, userId: string) => row.scope === 'house' || row.paid_by_user_id === userId;

export type LedgerRow = { month: string; income: number; spent: number; house: number; personal: number; apartment: number; balance: number; accumulated: number };

/**
 * The single source of monthly and accumulated balance for Início, Apê and Previsão.
 * Income: income lançamentos + projected recurring incomes. Spent: house + my personal expenses (still owed),
 * payments on their date, active plans not yet lançados, and apartment payments. Accumulated starts at the opening balance.
 * A negative month is one whose own result (balance) is below zero.
 */
export type LedgerOptions = { incomeOf?: 'all' | 'mine'; raise?: number; raiseFrom?: string };

export function monthlyLedger(snapshot: Snapshot, userId: string, end = ledgerEnd(snapshot), options: LedgerOptions = {}) {
  if (options.incomeOf === 'mine') {
    const incomeIds = new Set(snapshot.categories.filter((c) => c.kind === 'income').map((c) => c.id));
    snapshot = { ...snapshot, transactions: snapshot.transactions.filter((t) => !incomeIds.has(t.category_id) || t.paid_by_user_id === userId), recurring_incomes: snapshot.recurring_incomes.filter((r) => r.paid_by_user_id === userId) };
  }
  // Income follows the same rule as expenses: the house's, plus my own.
  snapshot = { ...snapshot, recurring_incomes: snapshot.recurring_incomes.filter((r) => isMine(r, userId)) };
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const transactions = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const plans = new Map(snapshot.plans.map((p) => [p.id, p]));
  const apartment = apartmentPayments(snapshot);
  const mine = (t: { scope: string; paid_by_user_id: string }) => isMine(t, userId);
  // Payments that count: on my (or the house's) visible lançamentos, and on apartment items.
  const counted = snapshot.financial_payments.filter((p) => { if (!p.transaction_id) return true; const t = transactions.get(p.transaction_id); return Boolean(t && mine(t)); });
  const starts = [
    ...snapshot.transactions.map((t) => t.date.slice(0, 7)),
    ...counted.map((p) => p.payment_date.slice(0, 7)),
    ...apartment.map((a) => a.date.slice(0, 7)),
    ...snapshot.recurring_incomes.map((r) => r.start_month.slice(0, 7)),
    ...snapshot.plans.filter((p) => !p.cut_decision).map((p) => p.start_month.slice(0, 7)),
  ].sort();
  const rows: LedgerRow[] = [];
  let accumulated = openingBalance(snapshot);
  if (!starts.length) return { rows, negativeMonths: 0, opening: accumulated, end };
  for (let month = starts[0]!; month <= end; month = addMonths(month, 1).slice(0, 7)) {
    let income = recurringIncomeFor(snapshot, month); let house = 0; let personal = 0; let apartmentSpent = 0;
    const add = (scope: string, cents: number) => { if (scope === 'house') house += cents; else personal += cents; };
    for (const t of snapshot.transactions) {
      if (!t.date.startsWith(month) || !mine(t)) continue;
      if (t.plan_id && plans.get(t.plan_id)?.cut_decision) continue;
      if (categories.get(t.category_id)?.kind === 'income') income += t.amount_cents;
      else add(t.scope, transactionRemaining(snapshot, t));
    }
    // A payment on a lançamento I cannot see (or that is not mine) is not my expense: it is not in `counted`.
    for (const p of counted) {
      if (!p.payment_date.startsWith(month)) continue;
      const t = p.transaction_id ? transactions.get(p.transaction_id) : undefined;
      if (t) add(t.scope, p.amount_cents); else apartmentSpent += p.amount_cents;
    }
    const first = `${month}-01`;
    for (const plan of snapshot.plans) {
      if (plan.cut_decision || plan.payment_method === 'card_in_bill' || plan.start_month > first || (plan.end_month && plan.end_month < first) || !isMine({ scope: plan.scope, paid_by_user_id: plan.owner_user_id }, userId)) continue;
      const represented = snapshot.transactions.some((t) => t.plan_id === plan.id && (plan.qty !== null || t.date.startsWith(month)));
      if (!represented) add(plan.scope, plan.amount_cents);
    }
    for (const a of apartment) if (a.date.startsWith(month)) apartmentSpent += a.amount_cents;
    if (options.raise && options.raiseFrom && month > options.raiseFrom) {
      const diff = (Number(month.slice(0, 4)) - Number(options.raiseFrom.slice(0, 4))) * 12 + Number(month.slice(5, 7)) - Number(options.raiseFrom.slice(5, 7));
      income = Math.round(income * (1 + options.raise) ** Math.floor(diff / 12));
    }
    const spent = house + personal + apartmentSpent;
    const balance = income - spent; accumulated += balance;
    rows.push({ month, income, spent, house, personal, apartment: apartmentSpent, balance, accumulated });
  }
  return { rows, negativeMonths: rows.filter((r) => r.balance < 0).length, opening: openingBalance(snapshot), end };
}

/** Início: the shared ledger up to the chosen month, plus what is still owed ahead. */
export function generalBalance(snapshot: Snapshot, userId: string, currentMonth: string) {
  const ledger = monthlyLedger(snapshot, userId);
  const past = ledger.rows.filter((r) => r.month <= currentMonth);
  const current = ledger.rows.find((r) => r.month === currentMonth) ?? null;
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const futureInstallments = snapshot.transactions
    .filter((t) => t.date.slice(0, 7) > currentMonth && t.installment_total > 1 && categories.get(t.category_id)?.kind !== 'income' && isMine(t, userId))
    .reduce((sum, t) => sum + transactionRemaining(snapshot, t), 0);
  return { rows: past, current, end: ledger.end, accumulated: past.at(-1)?.accumulated ?? ledger.opening, futureInstallments, negativeMonths: ledger.negativeMonths, totalMonths: ledger.rows.length, projected: ledger.rows.at(-1)?.accumulated ?? ledger.opening, projectedMonth: ledger.rows.at(-1)?.month ?? null };
}

/** Scenario summary from a ledger: negative months (whole ledger and from `start`), worst accumulated balance from `start`, and the first month back to positive after the first negative one. */
export function scenarioResult(ledger: ReturnType<typeof monthlyLedger>, start: string) {
  const rows = ledger.rows.filter((r) => r.month >= start);
  const worst = rows.reduce<LedgerRow | null>((w, r) => (!w || r.accumulated < w.accumulated ? r : w), null);
  const firstNegative = rows.find((r) => r.accumulated < 0);
  const back = firstNegative ? rows.find((r) => r.month > firstNegative.month && r.accumulated >= 0) ?? null : null;
  return { negativeMonths: ledger.negativeMonths, totalMonths: ledger.rows.length, aheadNegative: rows.filter((r) => r.balance < 0).length, worst, everNegative: Boolean(firstNegative), back };
}

export type Upcoming = { key: string; date: string; name: string; amount: number; kind: 'Apê' | 'Parcela' | 'Despesa' | 'Fatura'; overdue: boolean };

/**
 * What is still owed up to `days` ahead, overdue items included (date before today and not paid in full):
 * apartment payments, expenses still owed (house or mine, outside cards) and what is left of each card bill
 * (house cards and mine) on its due day. Overdue first, then by date.
 */
export function upcomingDue(snapshot: Snapshot, userId: string, today: string, days = 30): Upcoming[] {
  const end = new Date(`${today}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + days);
  const last = end.toISOString().slice(0, 10);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const out: Upcoming[] = [];
  const push = (item: Omit<Upcoming, 'overdue'>) => { if (item.date <= last && item.amount > 0) out.push({ ...item, overdue: item.date < today }); };
  for (const a of apartmentPayments(snapshot)) push({ key: `a-${a.id}-${a.installment_no}`, date: a.date.length === 10 ? a.date : `${a.date.slice(0, 7)}-01`, name: a.name, amount: a.amount_cents, kind: 'Apê' });
  for (const t of snapshot.transactions) {
    if (categories.get(t.category_id)?.kind === 'income' || t.card_id || !isMine(t, userId)) continue;
    push({ key: `t-${t.id}`, date: t.date, name: t.installment_total > 1 ? `${t.description} · ${t.installment_no}/${t.installment_total}` : t.description, amount: transactionRemaining(snapshot, t), kind: t.installment_total > 1 ? 'Parcela' : 'Despesa' });
  }
  for (const card of snapshot.cards) {
    if (!(card.scope === 'house' || card.created_by === userId)) continue;
    const spent = snapshot.transactions.filter((t) => t.card_id === card.id);
    const months = [...new Set(spent.map((t) => t.date.slice(0, 7)))];
    for (const month of months) {
      const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
      const bill = spent.filter((t) => t.date.startsWith(month)).reduce((s, t) => s + t.amount_cents, 0);
      const payment = snapshot.card_monthly_payments.find((p) => p.card_id === card.id && p.month.startsWith(month));
      push({ key: `c-${card.id}-${month}`, date: `${month}-${String(Math.min(card.due_day, lastDay)).padStart(2, '0')}`, name: `Fatura ${card.name}`, amount: billStatus(bill, payment ? payment.amount_cents : null).left, kind: 'Fatura' });
    }
  }
  return out.sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.date.localeCompare(b.date) || b.amount - a.amount);
}

/**
 * The due list as Início shows it: overdue items only from the last `days` days (60 by default), unless `all`.
 * `overdue` is the full count of overdue items, for "Ver todos (N)".
 */
export function recentDue(items: Upcoming[], today: string, all = false, days = 60) {
  const start = new Date(`${today}T12:00:00Z`); start.setUTCDate(start.getUTCDate() - days);
  const from = start.toISOString().slice(0, 10);
  const overdue = items.filter((item) => item.overdue).length;
  const shown = all ? items : items.filter((item) => !item.overdue || item.date >= from);
  return { shown, overdue, hidden: items.length - shown.length };
}

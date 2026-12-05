import type { Snapshot } from './casa-types';
import { transactionRemaining } from './payment-calculations';

export function summarizeMonth(snapshot: Snapshot, userId: string, month: string) {
  const categories = new Map(snapshot.categories.map((category) => [category.id, category]));
  const transactions = snapshot.transactions.filter((transaction) => transaction.date.startsWith(month));
  let income = 0; let house = 0; let personal = 0;
  for (const transaction of transactions) {
    if (categories.get(transaction.category_id)?.kind === 'income') income += transaction.amount_cents;
    else if (transaction.scope === 'house') house += transactionRemaining(snapshot, transaction);
    else if (transaction.created_by === userId) personal += transactionRemaining(snapshot, transaction);
  }
  for (const payment of snapshot.financial_payments.filter((item) => item.payment_date.startsWith(month))) {
    const transaction = snapshot.transactions.find((item) => item.id === payment.transaction_id);
    if (!transaction) { house += payment.amount_cents; continue; }
    if (transaction.scope === 'house') house += payment.amount_cents;
    else if (transaction.created_by === userId) personal += payment.amount_cents;
  }
  return { income, house, personal, balance: income - house - personal };
}

export function addMonths(month: string, amount: number) {
  const date = new Date(`${month.slice(0,7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0,10);
}

/** Personal month view: my income and my personal expenses (paid by me), like the "Plano de vida mensal" sheet. */
export function personalMonth(snapshot: Snapshot, userId: string, month: string) {
  const categories = new Map(snapshot.categories.map((category) => [category.id, category]));
  const mine = snapshot.transactions.filter((item) => item.date.startsWith(month) && item.paid_by_user_id === userId);
  const incomeItems = mine.filter((item) => categories.get(item.category_id)?.kind === 'income');
  const expenses = mine.filter((item) => item.scope === 'personal' && categories.get(item.category_id)?.kind !== 'income').sort((a, b) => b.amount_cents - a.amount_cents);
  const income = incomeItems.reduce((sum, item) => sum + item.amount_cents, 0);
  const total = expenses.reduce((sum, item) => sum + item.amount_cents, 0);
  const byCategory = new Map<string, number>();
  for (const item of expenses) { const name = categories.get(item.category_id)?.name || 'Sem categoria'; byCategory.set(name, (byCategory.get(name) ?? 0) + item.amount_cents); }
  const installments = expenses.filter((item) => item.installment_total > 1).reduce((sum, item) => sum + item.amount_cents, 0);
  return { incomeItems, expenses, income, total, installments, remaining: income - total, categories: [...byCategory].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents) };
}

/** Monthly bill per card: the sum of the month's expenses marked with that card; unmarked ones go to "Sem cartão". */
export function cardBills(expenses: { card_id: string | null; amount_cents: number }[], cards: { id: string; name: string; due_day: number }[]) {
  const bills = cards.map((card) => ({ id: card.id as string | null, name: card.name, due_day: card.due_day as number | null, cents: 0, count: 0 }));
  const none = { id: null as string | null, name: 'Sem cartão', due_day: null as number | null, cents: 0, count: 0 };
  for (const item of expenses) { const bill = bills.find((b) => b.id === item.card_id) ?? none; bill.cents += item.amount_cents; bill.count += 1; }
  return [...bills, ...(none.count ? [none] : [])];
}

/** Starting point of every accumulated balance, set in Perfil e casa. */
export function openingBalance(snapshot: Pick<Snapshot, 'households'>) {
  return snapshot.households?.[0]?.opening_balance_cents ?? 0;
}

/** Recurring incomes projected into a month after their first month, until the optional end month; skipped when the month already has the same income lançada. */
export function recurringIncomeFor(snapshot: Pick<Snapshot, 'recurring_incomes' | 'transactions'>, month: string) {
  const m = month.slice(0, 7);
  return snapshot.recurring_incomes.filter((r) => m > r.start_month.slice(0, 7) && (!r.end_month || m <= r.end_month.slice(0, 7))
    && !snapshot.transactions.some((t) => t.date.startsWith(m) && t.category_id === r.category_id && t.paid_by_user_id === r.paid_by_user_id && t.description === r.description))
    .reduce((sum, r) => sum + r.amount_cents, 0);
}
/** Card bill status for the month: paid in full, partly paid (with what is left) or open. */
export function billStatus(billCents: number, paidCents: number | null) {
  if (paidCents === null) return { status: 'aberta' as const, left: billCents };
  const left = Math.max(0, billCents - paidCents);
  return { status: left > 0 ? 'parcial' as const : 'paga' as const, left };
}



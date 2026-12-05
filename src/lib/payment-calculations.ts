import type { Row, Snapshot } from './casa-types';

export type PaymentTarget = { target: 'transaction' | 'commitment' | 'series'; target_id: string; installment_no?: number };
export function targetPayments(snapshot: Snapshot, target: PaymentTarget) {
  return snapshot.financial_payments.filter((payment) => target.target === 'transaction'
    ? payment.transaction_id === target.target_id
    : target.target === 'commitment' ? payment.commitment_id === target.target_id
      : payment.series_id === target.target_id && payment.installment_no === (target.installment_no ?? 1));
}
export function paidFor(snapshot: Snapshot, target: PaymentTarget) {
  return targetPayments(snapshot, target).reduce((sum, payment) => sum + payment.amount_cents, 0);
}
export function transactionRemaining(snapshot: Snapshot, item: Row<'transactions'>) {
  return Math.max(0, item.amount_cents - paidFor(snapshot, { target: 'transaction', target_id: item.id }));
}
export function planMonthAmount(snapshot: Snapshot, plan: Row<'plans'>, month: string) {
  if (plan.cut_decision || plan.payment_method === 'card_in_bill' || plan.start_month > month || (plan.end_month && plan.end_month < month)) return 0;
  const linked = snapshot.transactions.filter((item) => item.plan_id === plan.id);
  const monthEntries = linked.filter((item) => item.date.startsWith(month.slice(0, 7)));
  if (linked.length && (plan.qty !== null || monthEntries.length)) return monthEntries.reduce((sum, item) => sum + transactionRemaining(snapshot, item), 0);
  return plan.amount_cents;
}
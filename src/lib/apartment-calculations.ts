import { addMonths } from './casa-calculations';
import type { Snapshot } from './casa-types';
import { paidFor } from './payment-calculations';
import { forApartment } from './apartments';

/** The contract of the chosen apartment (one per apartment); null when it has none yet. */
export function apartmentPlan(snapshot: Snapshot, apartmentId: string | null | undefined) {
  return apartmentId ? snapshot.property_plan.find((plan) => plan.apartment_id === apartmentId) ?? null : null;
}

/**
 * Pending payments of one apartment. With `apartmentId`, rows of other apartments are ignored;
 * without it, the snapshot must already be scoped with forApartment (as the app context does).
 */
export function apartmentPayments(snapshot: Snapshot, apartmentId?: string | null) {
  if (apartmentId !== undefined) snapshot = forApartment(snapshot, apartmentId);
  const plan = snapshot.property_plan.length === 1 ? snapshot.property_plan[0] : undefined;
  const originals = [...snapshot.property_commitments.filter((item) => item.kind !== 'chaves').map((item) => item.original_date), ...snapshot.property_series.filter((item) => item.kind !== 'post_key').map((item) => item.start_original)].sort();
  const originalStart = originals[0];
  const offset = plan?.scenario === 'adiado' && plan.plan_start_month && originalStart
    ? (Number(plan.plan_start_month.slice(0, 4)) - Number(originalStart.slice(0, 4))) * 12 + Number(plan.plan_start_month.slice(5, 7)) - Number(originalStart.slice(5, 7)) : 0;
  const assumptions = plan?.assumptions;
  const annualRate = assumptions && typeof assumptions === 'object' && !Array.isArray(assumptions) && typeof assumptions['annual_correction_rate'] === 'number' ? assumptions['annual_correction_rate'] : 0;
  const baseMonth = assumptions && typeof assumptions === 'object' && !Array.isArray(assumptions) && typeof assumptions['correction_base_month'] === 'string' ? assumptions['correction_base_month'] : originalStart;
  const shift = (date: string) => {
    const shifted = addMonths(date, offset);
    const lastDay = new Date(Date.UTC(Number(shifted.slice(0, 4)), Number(shifted.slice(5, 7)), 0)).getUTCDate();
    return `${shifted.slice(0, 7)}-${String(Math.min(Number(date.slice(8, 10)), lastDay)).padStart(2, '0')}`;
  };
  const commitments = snapshot.property_commitments.filter((item) => !item.paid).map((item) => ({ id: item.id, target: 'commitment' as const, installment_no: 1, name: item.name, date: item.kind === 'chaves' ? item.original_date : offset ? shift(item.original_date) : item.original_date, amount_cents: Math.max(0, item.amount_cents - paidFor(snapshot, { target: 'commitment', target_id: item.id })), counts_in_goal: item.counts_in_goal })).filter((item) => item.amount_cents > 0);
  const series = snapshot.property_series.filter((item) => !item.paid).flatMap((item) => Array.from({ length: item.qty }, (_, i) => {
    const month = addMonths(item.start_original, i + (item.kind === 'post_key' ? 0 : offset));
    if (snapshot.property_series_payments.some((payment) => payment.series_id === item.id && payment.month === month && payment.paid)) return [];
    const elapsed = baseMonth ? Math.max(0, (Number(month.slice(0, 4)) - Number(baseMonth.slice(0, 4))) * 12 + Number(month.slice(5, 7)) - Number(baseMonth.slice(5, 7))) : 0;
    const amount = Math.max(0, Math.round(item.monthly_cents * (item.corrected ? (1 + annualRate) ** (elapsed / 12) : 1)) - paidFor(snapshot, { target: 'series', target_id: item.id, installment_no: i + 1 }));
    return amount > 0 ? [{ id: item.id, target: 'series' as const, installment_no: i + 1, name: `${item.name} · ${i + 1}/${item.qty}`, date: month, amount_cents: amount, counts_in_goal: item.counts_in_goal }] : [];
  }).flat());
  return [...commitments, ...series].sort((a, b) => a.date.localeCompare(b.date));
}
/** Next "big" apartment payment from today: at least twice the median installment and never under R$ 1.000. */
export function bigPayment<T extends { date: string; amount_cents: number }>(payments: T[], today: string) {
  const amounts = payments.map((p) => p.amount_cents).sort((a, b) => a - b);
  const median = amounts.length ? amounts[Math.floor(amounts.length / 2)]! : 0;
  const threshold = Math.max(100000, median * 2);
  return payments.filter((p) => p.date.slice(0, 10) >= today.slice(0, 7) && p.amount_cents >= threshold).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

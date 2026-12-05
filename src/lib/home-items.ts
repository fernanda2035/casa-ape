import type { Row } from './casa-types';

/** Totals of the house list, like the "Móveis" sheet: what is still to buy per priority, and the monthly saving until the keys. */
type Item = Pick<Row<'home_items'>, 'have' | 'bought' | 'priority' | 'estimated_cents' | 'paid_cents' | 'quantity'>;
export const itemCost = (item: Pick<Item, 'estimated_cents' | 'quantity'>) => item.estimated_cents * (item.quantity || 1);
export function homeListSummary(items: Item[], upToPriority: number, monthsLeft: number, saved = 0) {
  const toBuy = items.filter((item) => !item.have && !item.bought);
  const byPriority = [1, 2, 3].map((p) => toBuy.filter((item) => item.priority === p).reduce((sum, item) => sum + itemCost(item), 0));
  const total = byPriority.reduce((a, b) => a + b, 0);
  const goal = byPriority.slice(0, upToPriority).reduce((a, b) => a + b, 0);
  const spent = items.filter((item) => item.bought).reduce((sum, item) => sum + (item.paid_cents ?? itemCost(item)), 0);
  const missing = Math.max(0, goal - saved);
  return { byPriority, total, goal, spent, saved, missing, savedPct: goal ? Math.min(1, saved / goal) : saved > 0 ? 1 : 0, perMonth: monthsLeft > 0 ? Math.ceil(missing / monthsLeft) : missing };
}

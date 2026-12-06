import type { dataTables } from './casa-types';

type Table = typeof dataTables[number];
export const PAGE_SIZE = 500;
/** Stable order for paging: the primary key (tables without an id column list theirs). */
export const pageOrder: Record<Table, string[]> = {
  profiles: ['id'], households: ['id'], household_members: ['household_id', 'user_id'], categories: ['id'], accounts: ['id'], cards: ['id'],
  transactions: ['id'], plans: ['id'], card_payment_plan: ['id'], card_purchases: ['id'], card_monthly_payments: ['id'], apartments: ['id'],
  property_plan: ['apartment_id'], property_commitments: ['id'], property_series: ['id'], property_series_payments: ['series_id', 'month'],
  financial_payments: ['id'], works_progress: ['household_id', 'apartment_id', 'month'], home_items: ['id'], recurring_incomes: ['id'],
  apartment_fund_entries: ['id'], investment_projects: ['id'], investment_entries: ['id'], market_rates: ['user_id'],
};

type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>;
type Query = { order: (column: string) => Query; range: (from: number, to: number) => Page };
export type Reader = { from: (table: Table) => { select: (columns: string) => Query } };

/** Every row of a table the caller can see, 500 at a time, ordered by key so pages never skip or repeat rows. */
export async function readAllRows(client: Reader, table: Table): Promise<unknown[]> {
  const all: unknown[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    let query = client.from(table).select('*');
    for (const column of pageOrder[table]) query = query.order(column);
    const { data, error } = await query.range(start, start + PAGE_SIZE - 1);
    if (error || !data) throw new Error('Não foi possível carregar os dados.');
    all.push(...data);
    if (data.length < PAGE_SIZE) return all;
  }
}

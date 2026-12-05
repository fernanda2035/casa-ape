import type { Database } from '@/integrations/supabase/types';
export type Tables = Database['public']['Tables'];
export type Row<T extends keyof Tables> = Tables[T]['Row'];
export const dataTables = ['profiles','households','household_members','categories','accounts','cards','transactions','plans','card_payment_plan','card_purchases','card_monthly_payments','apartments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','home_items','recurring_incomes','apartment_fund_entries','investment_projects','investment_entries'] as const;
export type Snapshot = { [K in typeof dataTables[number]]: Tables[K]['Row'][] };
export const money = (cents: number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
export const today = () => new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
export const monthOf = (date: string) => `${date.slice(0,7)}-01`;
export const formatDate = (date: string) => { const [y, m, d] = date.slice(0, 10).split('-'); return d ? `${d}/${m}/${y}` : date; };
export const monthLabel = (month: string) => new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${month.slice(0,7)}-01T12:00:00Z`));
export type EntryInput = {
  id: string; description: string; category: string; amount_cents: number; date: string;
  scope: 'house' | 'personal'; nature: 'fixed' | 'installment' | 'variable';
  paid_by_user_id: string; account_id: string | null; card_id: string | null; installments: number;
};

/** Same month as `date`, on `day`, clamped to the month's last day (31 → 28/02). */
export function withDueDay(date: string, day: number) {
  const last = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

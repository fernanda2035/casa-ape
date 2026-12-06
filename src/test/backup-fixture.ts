import { dataTables, type Snapshot } from '@/lib/casa-types';
import { contractSchedule } from '@/lib/apartment-contract';
import { sampleContract } from './contract-fixture';

export const sourceHouse = '00000000-0000-4000-8000-000000000001';
export const sourceUser = '00000000-0000-4000-8000-000000000002';
export const targetHouse = '00000000-0000-4000-8000-000000000003';
export const targetUser = '00000000-0000-4000-8000-000000000004';
export const partnerUser = '00000000-0000-4000-8000-000000000005';
export const sourceApartment = '00000000-0000-4000-8000-000000000006';

export function backupFixture(): Snapshot {
  let n = 10;
  const id = () => `10000000-0000-4000-8000-${String(n++).padStart(12, '0')}`;
  const stamp = '2026-12-05T20:00:00.000Z';
  const base = { household_id: sourceHouse, created_by: sourceUser };
  const apt = { ...base, apartment_id: sourceApartment };
  const incomeId = id(), expenseId = id(), accountId = id(), cardId = id(), planId = id(), txId = id();
  const s = Object.fromEntries(dataTables.map(t => [t, []])) as unknown as Snapshot;
  s.households = [{ id: sourceHouse, created_by: sourceUser, name: 'Casa de exemplo', opening_balance_cents: 80000, home_list_saved_cents: 50000, house_enabled: true, apartment_enabled: true }];
  s.household_members = [{ household_id: sourceHouse, user_id: sourceUser, role: 'owner', left_at: null }];
  s.profiles = [{ id: sourceUser, full_name: 'Pessoa exemplo', email: 'nao-exportar@example.test', avatar_url: null, pronoun: 'neutro', created_at: stamp, updated_at: stamp }];
  s.categories = [{ ...base, id: incomeId, name: 'Salário', kind: 'income', monthly_cap_cents: null }, { ...base, id: expenseId, name: 'Casa', kind: 'expense', monthly_cap_cents: 60000 }];
  s.accounts = [{ ...base, id: accountId, name: 'Conta', kind: 'bank', due_day: null }];
  s.cards = [{ ...base, id: cardId, name: 'Cartão exemplo', due_day: 7, closing_day: 29, scope: 'personal', total_debt_cents: 100000 }];
  s.plans = [{ ...base, id: planId, name: 'Internet', amount_cents: 10000, qty: null, category_id: expenseId, owner_user_id: sourceUser, start_month: '2026-12-01', end_month: null, cut_candidate: true, cut_type: 'Reduzir', cut_decision: false, payment_method: 'pix_debit', scope: 'house' }];
  s.transactions = [{ ...base, id: txId, date: '2026-12-07', description: 'Compra', amount_cents: 50000, category_id: expenseId, paid_by_user_id: sourceUser, account_id: accountId, card_id: cardId, scope: 'personal', nature: 'installment', installment_no: 1, installment_total: 3, plan_id: null, recurring_income_id: null }, { ...base, id: id(), date: '2026-12-01', description: 'Salário', amount_cents: 300000, category_id: incomeId, paid_by_user_id: sourceUser, account_id: accountId, card_id: null, scope: 'personal', nature: 'variable', installment_no: 1, installment_total: 1, plan_id: null, recurring_income_id: null }];
  s.recurring_incomes = [{ ...base, id: id(), created_at: stamp, description: 'Salário', category_id: incomeId, amount_cents: 300000, paid_by_user_id: sourceUser, start_month: '2026-12-01', end_month: null, scope: 'personal' }];
  s.card_purchases = [{ ...base, id: id(), description: 'Compra', card_id: cardId, category_id: expenseId, total_cents: 150000, installments: 3, first_month: '2026-12-01', scope: 'personal' }];
  s.card_payment_plan = [{ ...base, id: id(), month: '2026-12-01', amount_cents: 50000, scope: 'personal' }];
  s.card_monthly_payments = [{ ...base, id: id(), card_id: cardId, month: '2026-12-01', amount_cents: 25000, scope: 'personal' }];
  s.apartments = [{ ...base, id: sourceApartment, name: 'Meu apê', created_at: stamp, archived_at: null }];
  const links: Record<string, string> = {};
  for (const schedule of contractSchedule(sampleContract)) {
    const itemId = id(); links[schedule.key] = itemId;
    if (schedule.table === 'commitment') s.property_commitments.push({ ...apt, id: itemId, name: schedule.name, amount_cents: schedule.amount_cents, original_date: schedule.date, scenario_date: null, paid: false, kind: schedule.kind, counts_in_goal: schedule.counts_in_goal });
    else s.property_series.push({ ...apt, id: itemId, name: schedule.name, monthly_cents: schedule.monthly_cents, qty: schedule.qty, start_original: schedule.start, start_scenario: null, corrected: schedule.corrected, kind: schedule.kind, counts_in_goal: schedule.counts_in_goal, paid: false });
  }
  s.property_plan = [{ ...apt, manual_variable_cents: 120000, saved_today_cents: 100000, count_other_cards: false, count_card_payments: false, scenario: 'original', plan_start_month: null, assumptions: { contract: JSON.parse(JSON.stringify(sampleContract)), contract_ids: links, total_price_cents: sampleContract.price, discount_cents: 250000, keys_date: sampleContract.keys, annual_correction_rate: 0.06, correction_base_month: '2026-10-01', secret_not_allowed: 'nao-exportar' } }];
  const firstSeries = s.property_series[0];
  if (firstSeries) s.property_series_payments = [{ ...apt, series_id: firstSeries.id, month: firstSeries.start_original, paid: true }];
  s.financial_payments = [{ ...base, id: id(), transaction_id: txId, commitment_id: null, series_id: null, installment_no: 1, amount_cents: 10000, payment_date: '2026-12-05' }];
  s.works_progress = [{ ...apt, month: '2027-01-01', estimated_pct: 20, measured_pct: 18.5 }];
  s.apartment_fund_entries = [{ ...apt, id: id(), created_at: stamp, entry_date: '2026-12-05', kind: 'deposit', purpose: 'moveis', description: 'Reserva', amount_cents: 40000, owner_user_id: sourceUser }];
  s.home_items = [{ ...base, id: id(), created_at: stamp, name: 'Geladeira', category: 'Eletrodomésticos', priority: 1, estimated_cents: 240000, have: false, bought: false, paid_cents: null, notes: 'Medir cozinha', link: 'https://example.test/produto', store: 'Loja exemplo', quantity: 1 }];
  return s;
}
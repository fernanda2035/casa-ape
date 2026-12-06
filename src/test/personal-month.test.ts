import { describe, expect, it } from 'vitest';
import { personalMonth } from '@/lib/casa-calculations';
import type { Row, Snapshot } from '@/lib/casa-types';

const t = (v: Partial<Row<'transactions'>>): Row<'transactions'> => ({ id: crypto.randomUUID(), household_id: 'h', date: '2025-12-05', description: 'x', amount_cents: 1000, category_id: 'lazer', paid_by_user_id: 'eu', account_id: null, card_id: null, scope: 'personal', nature: 'variable', installment_no: 1, installment_total: 1, plan_id: null, recurring_income_id: null, created_by: 'eu', ...v });
const snap = (transactions: Row<'transactions'>[]) => ({ transactions, financial_payments: [], categories: [
  { id: 'lazer', household_id: 'h', name: 'Lazer', kind: 'expense', monthly_cap_cents: null, created_by: 'eu' },
  { id: 'salario', household_id: 'h', name: 'Salário', kind: 'income', monthly_cap_cents: null, created_by: 'eu' },
] } as unknown as Snapshot);

describe('Gastos pessoais do mês', () => {
  it('restante = salário − meus gastos pessoais, sem contar casa, outro membro ou outro mês', () => {
    const r = personalMonth(snap([
      t({ category_id: 'salario', amount_cents: 200000 }),
      t({ amount_cents: 3000, installment_no: 2, installment_total: 3 }),
      t({ amount_cents: 5000, scope: 'house' }),
      t({ amount_cents: 7000, paid_by_user_id: 'outro', created_by: 'outro' }),
      t({ amount_cents: 9000, date: '2026-01-05' }),
    ]), 'eu', '2025-12');
    expect(r.income).toBe(200000);
    expect(r.total).toBe(3000);
    expect(r.installments).toBe(3000);
    expect(r.remaining).toBe(197000);
  });
});

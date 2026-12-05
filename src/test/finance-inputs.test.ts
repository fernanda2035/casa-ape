import { describe, expect, it } from 'vitest';
import { apartmentSchema, incomeCategories, incomeSchema, parseMoney, seriesSchema } from '@/lib/finance-inputs';
import { validScreen } from '@/lib/last-screen';

const id = 'a3c06058-c202-409a-8430-1d6fbcfef7c6';
describe('Valores do apê', () => {
  it('aceita valores em reais sem perder centavos', () => {
    expect(parseMoney('1.427,46')).toBe(142746);
    expect(parseMoney('4000')).toBe(400000);
    expect(() => parseMoney('-10')).toThrow();
  });
  it('não permite um desconto maior que o total', () => {
    expect(apartmentSchema.safeParse({ household_id: id, apartment_id: id, total_price_cents: 400000, discount_cents: 400001, saved_today_cents: 0, keys_date: null }).success).toBe(false);
  });
  it.each(['pre_key', 'post_key'])('salva parcelas na fase %s', (kind) => {
    expect(seriesSchema.parse({ id, household_id: id, apartment_id: id, name: 'Parcelas', monthly_cents: 142746, qty: 12, start_original: '2027-02-01', kind, paid: false, counts_in_goal: true, corrected: false }).kind).toBe(kind);
  });
});
describe('Receitas', () => {
  it.each(['Salário', 'Freela', '13º', 'Férias', 'Presente'])('aceita a categoria %s', (category) => {
    expect(incomeSchema.parse({ id, household_id: id, amount_cents: 489452, date: '2027-03-01', category, description: category, scope: 'personal' }).category).toBe(category);
  });
  it('rejeita valor zero e categoria fora da lista', () => {
    const input = { id, household_id: id, amount_cents: 0, date: '2027-03-01', category: 'Salário', description: 'Salário', scope: 'personal' };
    expect(incomeSchema.safeParse(input).success).toBe(false);
    expect(incomeSchema.safeParse({ ...input, amount_cents: 100, category: 'Inventada' }).success).toBe(false);
    expect(incomeCategories).toHaveLength(5);
  });
});
describe('Última tela', () => {
  it('restaura telas do app e rejeita endereços externos', () => {
    expect(validScreen('/ape')).toBe('/ape');
    expect(validScreen('/lancar')).toBe('/lancar');
    expect(validScreen('https://example.com')).toBe('/inicio');
  });
});
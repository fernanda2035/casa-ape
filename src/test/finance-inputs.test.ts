import { describe, expect, it } from 'vitest';
import { incomeCategories, incomeSchema, inviteTokenSchema, parseMoney, seriesSchema } from '@/lib/finance-inputs';
import { validScreen } from '@/lib/last-screen';

const id = 'a3c06058-c202-409a-8430-1d6fbcfef7c6';
describe('Valores do apê', () => {
  it('aceita valores em reais sem perder centavos', () => {
    expect(parseMoney('1.234,56')).toBe(123456);
    expect(parseMoney('5000')).toBe(500000);
    expect(() => parseMoney('-10')).toThrow();
  });
  it('lê ponto de milhar e vírgula de centavos', () => {
    expect(parseMoney('1.000')).toBe(100000);
    expect(parseMoney('1.234,56')).toBe(123456);
    expect(parseMoney('12.345.678,9')).toBe(1234567890);
    expect(parseMoney('1234,5')).toBe(123450);
    expect(parseMoney('10.5')).toBe(1050);
    expect(parseMoney(' 0,07 ')).toBe(7);
    expect(parseMoney('1.15')).toBe(115);
  });
  it.each(['', 'abc', '1,234,56', '1.23.4', '12.3456', '1,999', '1.0000'])('recusa "%s"', (value) => {
    expect(() => parseMoney(value)).toThrow();
  });
  it.each(['pre_key', 'post_key'])('salva parcelas na fase %s', (kind) => {
    expect(seriesSchema.parse({ id, household_id: id, apartment_id: id, name: 'Parcelas', monthly_cents: 123456, qty: 12, start_original: '2027-02-01', kind, paid: false, counts_in_goal: true, corrected: false }).kind).toBe(kind);
  });
});
describe('Receitas', () => {
  it.each(['Salário', 'Freela', '13º', 'Férias', 'Presente'])('aceita a categoria %s', (category) => {
    expect(incomeSchema.parse({ id, household_id: id, amount_cents: 500000, date: '2027-03-01', category, description: category, scope: 'personal' }).category).toBe(category);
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
describe('Código de convite', () => {
  it.each([['ABCDE-23456', 'ABCDE23456'], ['abcde23456', 'ABCDE23456'], [' ABCDE-23456 ', 'ABCDE23456']])('aceita %s', (typed, sent) => {
    expect(inviteTokenSchema.parse(typed)).toBe(sent);
  });
  it('continua aceitando o convite antigo em uuid', () => {
    expect(inviteTokenSchema.parse(id.toUpperCase())).toBe(id);
  });
  it.each(['ABCD-2345', 'ABCDE--23456', 'ABCDE 23456', 'ABCDE-234567', 'drop table'])('recusa %s', (typed) => {
    expect(inviteTokenSchema.safeParse(typed).success).toBe(false);
  });
});

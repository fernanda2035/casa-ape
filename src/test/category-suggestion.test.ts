import { describe, expect, it } from 'vitest';
import { matchCategory, suggestFromHistory } from '@/lib/category-suggestion';

describe('Sugestão de categoria', () => {
  const list = ['Mercado', 'Farmácia', 'Transporte'];
  it('aceita só categorias que já existem, ignorando acento e maiúsculas', () => {
    expect(matchCategory(' farmacia. ', list)).toBe('Farmácia');
  });
  it('não inventa categoria nova', () => {
    expect(matchCategory('Lazer', list)).toBeNull();
    expect(matchCategory('nenhuma', list)).toBeNull();
  });
});

describe('Sugestão pelo histórico da casa', () => {
  const history = [
    { description: 'Mercado Extra', category: 'Mercado' },
    { description: 'Uber para o trabalho', category: 'Transporte' },
    { description: 'Drogaria São Paulo', category: 'Farmácia' },
  ];
  it('reconhece a mesma descrição em maiúsculas e sem acento', () => {
    expect(suggestFromHistory('DROGARIA SAO PAULO', history)).toBe('Farmácia');
  });
  it('sugere pela palavra em comum', () => {
    expect(suggestFromHistory('uber aeroporto', history)).toBe('Transporte');
  });
  it('devolve null quando nada é parecido', () => {
    expect(suggestFromHistory('Cinema', history)).toBeNull();
  });
});

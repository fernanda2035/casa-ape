import { describe, expect, it } from 'vitest';
import { suggestFromHistory } from '@/lib/category-suggestion';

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

describe('Só sugere pelo histórico', () => {
  it('o módulo não oferece mais a busca por resposta solta (matchCategory)', async () => {
    expect(Object.keys(await import('@/lib/category-suggestion'))).toEqual(['suggestFromHistory']);
  });
});

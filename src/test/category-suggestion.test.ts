import { describe, expect, it } from 'vitest';
import { matchCategory } from '@/lib/category-suggestion';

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

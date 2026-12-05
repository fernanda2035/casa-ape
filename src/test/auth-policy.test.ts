import { describe, expect, it } from 'vitest';
import { requiresAuthenticator } from '@/lib/auth-policy';

describe('Autenticador opcional', () => {
  it('permite e-mail e senha sem autenticador configurado', () => {
    expect(requiresAuthenticator('aal1', 'aal1')).toBe(false);
  });
  it('mantém a segunda etapa para quem ativou o autenticador', () => {
    expect(requiresAuthenticator('aal1', 'aal2')).toBe(true);
  });
  it('não pede novamente um código já confirmado', () => {
    expect(requiresAuthenticator('aal2', 'aal2')).toBe(false);
  });
});
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/app-shell';
import { backupFixture, sourceUser } from './backup-fixture';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getUser: async () => ({ data: { user: { id: sourceUser } } }), signOut: vi.fn() } } }));
vi.mock('@/lib/use-assurance', () => ({ useAssurance: () => ({ loading: false, required: false, refresh: vi.fn() }) }));
vi.mock('@/lib/casa.functions', () => ({ getSnapshot: vi.fn() }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: backupFixture(), isLoading: false, error: null, refetch: vi.fn() }),
  useQueryClient: () => ({ cancelQueries: vi.fn(), clear: vi.fn() }),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouterState: () => '/pessoal',
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Menu lateral com conta e dados simulados, sem acesso ao Supabase', () => {
  it('esconde e reabre o menu sem perder o conteúdo da tela', async () => {
    render(<AppShell><input aria-label="Valor em edição" defaultValue="125" /></AppShell>);
    const field = await screen.findByRole('textbox', { name: 'Valor em edição' });
    fireEvent.change(field, { target: { value: '250' } });
    fireEvent.click(screen.getByRole('button', { name: 'Esconder menu lateral' }));
    expect(screen.getByRole('button', { name: 'Mostrar menu lateral' })).toHaveAttribute('aria-expanded', 'false');
    expect(field).toHaveValue('250');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar menu lateral' }));
    expect(screen.getByRole('button', { name: 'Esconder menu lateral' })).toHaveAttribute('aria-expanded', 'true');
    expect(field).toHaveValue('250');
  });
  it('no celular, "Mais" abre Apê, Lista, Projetos, Perfil e casa e Sair', async () => {
    render(<AppShell><p>Tela</p></AppShell>);
    const more = await screen.findByRole('button', { name: 'Mais' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('region', { name: 'Mais opções' });
    for (const label of ['Apê', 'Lista da casa', 'Projetos', 'Perfil e casa', 'Sair']) expect(menu).toHaveTextContent(label);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });
});

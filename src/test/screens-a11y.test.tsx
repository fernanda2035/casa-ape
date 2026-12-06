import { readFileSync } from 'node:fs';
import { Wallet } from 'lucide-react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { activityEvents, useIdleLogout } from '@/lib/use-idle-logout';
import { arrowIndex } from '@/lib/roving';
import { storageGet, storageRemove, storageSet } from '@/lib/safe-storage';
import { Spinner } from '@/components/spinner';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/empty-state';
import { Onboarding } from '@/components/onboarding';
import { MfaGate } from '@/components/mfa-gate';
import { screenTitle } from '@/components/app-shell';

const mfa = vi.hoisted(() => ({ listFactors: vi.fn(), unenroll: vi.fn(), enroll: vi.fn(), challengeAndVerify: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { mfa } } }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => vi.fn() }));
vi.mock('@/lib/casa.functions', () => ({ acceptInvite: vi.fn(), getSnapshot: vi.fn() }));
vi.mock('@/lib/workspace.functions', () => ({ createWorkspace: vi.fn() }));
// jsdom has no ResizeObserver; the Radix checkbox of "Pessoal + projetos" measures itself with it.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const read = (path: string) => readFileSync(path, 'utf8');

describe('Saída por inatividade', () => {
  it('avisa 1 minuto antes, "Continuar conectado" recomeça a contagem e sai depois de 15 minutos parados', () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useIdleLogout(onTimeout));
    act(() => { vi.advanceTimersByTime(14 * 60 * 1000 - 1); });
    expect(result.current.warning).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.warning).toBe(true);
    act(() => { result.current.stay(); });
    expect(result.current.warning).toBe(false);
    act(() => { vi.advanceTimersByTime(14 * 60 * 1000); });
    expect(result.current.warning).toBe(true);
    act(() => { vi.advanceTimersByTime(60 * 1000); });
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(result.current.warning).toBe(false);
  });
  it('rolar a página (scroll) e a roda do mouse (wheel) também contam como atividade', () => {
    expect(activityEvents).toEqual(expect.arrayContaining(['scroll', 'wheel', 'pointerdown', 'keydown', 'touchstart']));
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    renderHook(() => useIdleLogout(onTimeout));
    for (const fire of [() => fireEvent.scroll(document), () => fireEvent.wheel(window), () => fireEvent.scroll(document)]) {
      act(() => { vi.advanceTimersByTime(10 * 60 * 1000); fire(); });
    }
    act(() => { vi.advanceTimersByTime(14 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(60 * 1000); });
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });
  it('o app mostra o aviso com o botão "Continuar conectado"', () => {
    const shell = read('src/components/app-shell.tsx');
    expect(shell).toContain('role="alertdialog"');
    expect(shell).toContain('>Continuar conectado<');
  });
});

describe('Componentes acessíveis', () => {
  it('spinner anuncia o carregamento com role="status" e texto', () => {
    render(<Spinner label="Apagando…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Apagando…');
  });
  it('PageHeader e EmptyState sem descrição não geram <p> vazio', () => {
    const { container } = render(<><PageHeader eyebrow="X" title="Título" /><EmptyState icon={Wallet} title="Vazio" /></>);
    expect([...container.querySelectorAll('p')].filter((p) => !p.textContent)).toEqual([]);
  });
  it('setas, Home e End andam entre as opções e dão a volta', () => {
    expect(arrowIndex('ArrowRight', 2, 3)).toBe(0);
    expect(arrowIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(arrowIndex('ArrowDown', 0, 3)).toBe(1);
    expect(arrowIndex('End', 0, 3)).toBe(2);
    expect(arrowIndex('Home', 2, 3)).toBe(0);
    expect(arrowIndex('Enter', 0, 3)).toBeNull();
  });
});

describe('Armazenamento do navegador sem erros', () => {
  it('quando o navegador bloqueia o storage, nada quebra', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(storageGet('session', 'casa_invite')).toBeNull();
    expect(storageSet('local', 'casa-theme', 'dark')).toBe(false);
    expect(() => storageRemove('session', 'casa_invite')).not.toThrow();
  });
  it('nenhuma tela usa sessionStorage/localStorage sem try', () => {
    for (const path of ['src/components/onboarding.tsx', 'src/components/app-shell.tsx', 'src/routes/auth.tsx']) {
      const lines = read(path).split('\n').filter((line) => /(session|local)Storage\./.test(line));
      expect(lines.filter((line) => !line.includes('try')), path).toEqual([]);
    }
  });
});

describe('Primeiro acesso e autenticador', () => {
  it('escolha do começo é um radiogroup com setas e tem botão Sair', () => {
    const signOut = vi.fn();
    render(<Onboarding onDone={async () => {}} onSignOut={signOut} />);
    const group = screen.getByRole('radiogroup', { name: 'Como começar' });
    const first = screen.getByRole('radio', { name: 'Só meu pessoal' });
    expect(group).toContainElement(first);
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(first).toHaveAttribute('tabindex', '0');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    const second = screen.getByRole('radio', { name: 'Pessoal + projetos' });
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(second).toHaveFocus();
    expect(first).toHaveAttribute('tabindex', '-1');
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });
  it('MfaGate oferece Sair quando recebe onSignOut', async () => {
    mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: 'f', status: 'verified' }], all: [] }, error: null });
    const signOut = vi.fn();
    render(<MfaGate onVerified={() => {}} onSignOut={signOut} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });
  it('a mensagem de erro ao desativar o autenticador não pede código', () => {
    const settings = read('src/components/authenticator-settings.tsx');
    expect(settings).not.toContain('Confirme seu código e tente novamente');
    expect(settings).toContain('Não foi possível desativar o autenticador agora.');
  });
});

describe('Telas', () => {
  it('"Criar minha conta" abre o cadastro (?modo=cadastro)', () => {
    expect(read('src/routes/index.tsx')).toContain("search={{ modo: 'cadastro' }}");
    const auth = read('src/routes/auth.tsx');
    expect(auth).toContain("search['modo'] === 'cadastro'");
    expect(auth).toContain("modo === 'cadastro' ? 'signup' : 'signin'");
  });
  it('edição de lançamento só oferece "Casa" com a área da casa ativada', () => {
    const actions = read('src/components/financial-actions.tsx');
    expect(actions).toContain('const houseScope = workspaceAreas(household).house');
    expect(actions).toContain("houseScope || item.scope === 'house'");
  });
  it('Pessoal: faturas do mês escolhido no ano todo, controles só para si e "De quem" só para a pessoa responsável', () => {
    const page = read('src/routes/_authenticated/_app/pessoal.tsx');
    expect(page).toContain('const monthData = wholeYear ? personalMonth(snapshot, viewing, month) : data;');
    expect(page).toContain('cardBills(monthData.expenses, cards)');
    expect(page).toContain("const canChoosePerson = role === 'owner'");
    expect(page).toContain('{isMe && showNewCard &&');
    expect(page).toContain('{!isMe ? null :');
    expect(page).toContain("`${paid === null ? 'Marcar como paga' : 'Alterar valor'} – ${bill.name}`");
  });
  it('confirmação, carregamento e erro ao apagar da caixinha, parar receita e copiar o código', () => {
    const fund = read('src/components/apartment-fund.tsx');
    expect(fund).toContain('window.confirm');
    expect(fund).toContain('<Spinner label="Apagando…" />');
    const income = read('src/components/income-form.tsx');
    expect(income).toContain('Parar de repetir');
    expect(income).toContain('`Parar – ${r.description}`');
    const casa = read('src/routes/_authenticated/_app/casa.tsx');
    expect(casa).toContain('Não foi possível copiar. Selecione o código acima e copie manualmente.');
  });
  it('Lista: total juntado acompanha o refresh e filtros e botões informam o estado', () => {
    const list = read('src/routes/_authenticated/_app/lista.tsx');
    expect(list).toContain('useEffect(() => { setSavedText(centsText(savedCents)); }, [savedCents]);');
    expect(list).toContain('aria-pressed={filter === f}');
    expect(list).toContain('aria-pressed={item.have} aria-label={`Já tenho – ${item.name}`}');
    expect(list).toContain("aria-expanded={editing === 'new'}");
  });
  it('título do investimento e menu "Mais" no celular com Apê, Lista e Casa', () => {
    expect(screenTitle('/investimentos/abc')).toBe('Meu investimento');
    expect(screenTitle('/lista')).toBe('Lista da casa');
    const shell = read('src/components/app-shell.tsx');
    for (const text of ["label: 'Apê'", "label: 'Lista da casa'", "label: 'Perfil e casa'", 'aria-controls="more-menu"']) expect(shell).toContain(text);
    expect(read('src/routes/_authenticated/_app/investimentos.$id.tsx')).toContain('document.title = `${project.name} | Casa & Apê`');
  });
  it('Previsão não menciona importar planilha', () => {
    expect(read('src/routes/_authenticated/_app/previsao.tsx')).not.toMatch(/planilha/i);
  });
  it('grupos, abas, tabela do gráfico e avatar decorativo', () => {
    expect(read('src/routes/_authenticated/_app/lancar.tsx')).toContain('role="group" aria-label="Tipo de lançamento"');
    const ape = read('src/routes/_authenticated/_app/ape.tsx');
    for (const text of ['role="tabpanel"', 'aria-controls="ape-panel"', 'arrowIndex(event.key']) expect(ape).toContain(text);
    expect(read('src/routes/_authenticated/_app/parcelas.tsx')).toContain('Ver os valores em tabela');
    expect(read('src/components/profile-avatar.tsx')).toContain("alt={decorative || !profile ? '' :");
    expect(read('src/components/app-shell.tsx')).toContain('<ProfileAvatar profile={value.profile} decorative className="size-7" />');
  });
  it('.eyebrow e rótulos da barra inferior com pelo menos 12px', () => {
    const css = read('src/styles.css');
    expect(css).toContain('.eyebrow { font-size:12px;');
    expect(css).toMatch(/\.bottom-nav a,\.bottom-nav button\{[^}]*font-size:12px/);
  });
});

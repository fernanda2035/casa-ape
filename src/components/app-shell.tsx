import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { Building2, CalendarClock, ChartNoAxesCombined, Home, LoaderCircle, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun, Wallet, Target } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { getSnapshot } from '@/lib/casa.functions';
import type { Row, Snapshot } from '@/lib/casa-types';
import { useAssurance } from '@/lib/use-assurance';
import { MfaGate } from '@/components/mfa-gate';
import { Onboarding } from '@/components/onboarding';
import { ProfileAvatar } from '@/components/profile-avatar';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { rememberScreen } from '@/lib/last-screen';
import { forApartment, householdApartments, lastApartment, pickApartment, rememberApartment } from '@/lib/apartments';
import { workspaceAreas } from '@/lib/workspace';
import { EmptyState } from '@/components/empty-state';

const navItems = [
  { to: '/inicio', label: 'Início', icon: Home },
  { to: '/lancar', label: 'Lançar', icon: Plus },
  { to: '/pessoal', label: 'Pessoal', icon: Wallet },
  { to: '/parcelas', label: 'Parcelas', icon: CalendarClock },
  { to: '/ape', label: 'Apê', icon: Building2 },
  { to: '/projetos', label: 'Projetos', icon: Target },
  { to: '/previsao', label: 'Previsão', icon: ChartNoAxesCombined },
] as const;
const titles: Record<string, string> = { '/inicio': 'Início', '/lancar': 'Novo lançamento', '/parcelas': 'Parcelas e planos', '/ape': 'Nosso apê', '/previsao': 'Previsão financeira', '/casa': 'Perfil e casa', '/pessoal': 'Meus gastos', '/lista': 'Lista da casa', '/projetos': 'Meus projetos' };

type CasaContextValue = {
  /** Scoped to the chosen apartment: Início, Apê and Previsão all count the same plan. */
  snapshot: Snapshot; userId: string; household: Row<'households'>; role: 'owner' | 'partner';
  profile: Row<'profiles'> | null; refresh: () => Promise<unknown>;
  /** The household's apartment plans, the chosen one (null when none) and how to choose another. */
  apartments: Row<'apartments'>[]; apartment: Row<'apartments'> | null; selectApartment: (id: string) => void;
};
const CasaContext = createContext<CasaContextValue | null>(null);
export function useCasa() {
  const value = useContext(CasaContext);
  if (!value) throw new Error('useCasa precisa estar dentro da área da casa.');
  return value;
}

function ThemeToggle() {
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  function toggle() {
    const next = !dark; setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('casa-theme', next ? 'dark' : 'light');
  }
  return <Button variant="ghost" size="icon" onClick={toggle} aria-label={dark ? 'Usar tema claro' : 'Usar tema escuro'}>{dark ? <Sun /> : <Moon />}</Button>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { loading: assuranceLoading, required, refresh: refreshAssurance } = useAssurance();
  const [userId, setUserId] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // ?apto=<id> on /ape picks the apartment; otherwise the last one seen, then the first one.
  const urlApartment = useRouterState({ select: (state) => {
    const value = state.location.pathname === '/ape' ? (state.location.search as { apto?: unknown }).apto : undefined;
    return typeof value === 'string' ? value : null;
  } });
  const [chosenApartment, setChosenApartment] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id || '')); }, []);
  useEffect(() => { if (userId) rememberScreen(userId, pathname); }, [userId, pathname]);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['casa-snapshot'], queryFn: () => getSnapshot(), enabled: !assuranceLoading && !required && !!userId,
    staleTime: 20_000, gcTime: 0, refetchOnWindowFocus: true,
  });

  const signOut = useCallback(async () => {
    await queryClient.cancelQueries(); queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: '/auth', replace: true });
  }, [navigate, queryClient]);

  useEffect(() => {
    let timer = 0;
    const restart = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { void signOut(); }, 15 * 60 * 1000); };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, restart, { passive: true })); restart();
    return () => { window.clearTimeout(timer); events.forEach((event) => window.removeEventListener(event, restart)); };
  }, [signOut]);

  const value = useMemo<CasaContextValue | null>(() => {
    const household = data?.households[0];
    if (!data || !household || !userId) return null;
    const membership = data.household_members.find((member) => member.household_id === household.id && member.user_id === userId);
    if (!membership) return null;
    const apartments = householdApartments(data, household.id);
    const apartmentId = pickApartment(apartments, urlApartment, chosenApartment ?? lastApartment(userId));
    const selectApartment = (id: string) => { setChosenApartment(id); rememberApartment(userId, id); };
    return {
      snapshot: forApartment(data, apartmentId), userId, household, role: membership.role as 'owner' | 'partner', profile: data.profiles.find((item) => item.id === userId) || null, refresh: refetch,
      apartments, apartment: apartments.find((item) => item.id === apartmentId) ?? null, selectApartment,
    };
  }, [data, userId, refetch, urlApartment, chosenApartment]);
  // Keep what is on screen as the choice, including an apartment opened by link (?apto), so other screens follow it.
  const shownApartment = value?.apartment?.id ?? null;
  useEffect(() => { if (userId && shownApartment) { setChosenApartment(shownApartment); rememberApartment(userId, shownApartment); } }, [userId, shownApartment]);

  if (assuranceLoading || !userId) return <div className="flex min-h-screen items-center justify-center"><LoaderCircle className="animate-spin text-primary" aria-label="Carregando" /></div>;
  if (required) return <MfaGate onVerified={async () => { await refreshAssurance(); }} />;
  if (isLoading) return <div className="flex min-h-screen items-center justify-center"><LoaderCircle className="animate-spin text-primary" aria-label="Carregando dados" /></div>;
  if (error) return <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center"><h1 className="text-xl font-semibold">Não foi possível abrir sua casa</h1><p className="mt-2 text-sm text-muted-foreground">Verifique sua conexão. Seus dados continuam protegidos.</p><Button className="mt-5" onClick={() => void refetch()}>Tentar novamente</Button></div>;
  if (!value) return <Onboarding onDone={refetch} />;

  const areas = workspaceAreas(value.household);
  const visibleNav = navItems.filter(item => item.to !== '/ape' || areas.apartment);
  const mobileNav = visibleNav.filter(item => item.to !== '/ape');
  const unavailable = (pathname === '/ape' && !areas.apartment) || (pathname === '/lista' && !areas.house);

  return <CasaContext.Provider value={value}>
    {sidebarOpen && <aside id="app-sidebar" className="app-sidebar">
      <Link to="/inicio" className="mb-9 flex items-center gap-3 px-2"><span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Home className="size-4" /></span><span className="font-display text-lg font-bold">Casa & Apê</span></Link>
      <p className="eyebrow mb-3 px-3">Organização</p>
      <nav className="space-y-1" aria-label="Navegação principal">{visibleNav.map(({ to, label, icon: Icon }) => <Link key={to} to={to} className="nav-item" activeProps={{ className: 'active' }}><Icon className="size-[18px]" />{label}</Link>)}</nav>
      <div className="mt-auto space-y-3 border-t pt-4">
        <Link to="/casa" className="nav-item" activeProps={{ className: 'active' }}><ProfileAvatar profile={value.profile} className="size-7" /><span className="min-w-0 flex-1 truncate">{value.profile?.full_name || 'Meu perfil'}</span></Link>
        <div className="flex items-center justify-between px-2"><span className="inline-flex items-center gap-2 text-xs text-muted-foreground"><span className="status-dot" />{value.household.name}</span><Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Sair da conta"><LogOut /></Button></div>
      </div>
    </aside>}
    <div className="app-main" data-sidebar-open={sidebarOpen}>
      <header className="topbar"><div className="flex min-w-0 items-center gap-3"><TooltipProvider><Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="hidden shrink-0 md:inline-flex" onClick={() => setSidebarOpen(open => !open)} aria-label={sidebarOpen ? 'Esconder menu lateral' : 'Mostrar menu lateral'} aria-expanded={sidebarOpen} aria-controls="app-sidebar">{sidebarOpen ? <PanelLeftClose /> : <PanelLeftOpen />}</Button></TooltipTrigger><TooltipContent side="bottom">{sidebarOpen ? 'Esconder menu lateral' : 'Mostrar menu lateral'}</TooltipContent></Tooltip></TooltipProvider><div className="min-w-0"><p className="eyebrow md:hidden">{value.household.name}</p><h1 className="mt-0.5 text-lg font-semibold">{titles[pathname] || 'Casa & Apê'}</h1></div></div><div className="flex items-center gap-1"><ThemeToggle /><Link to="/casa" className="md:hidden" aria-label="Abrir perfil e casa"><ProfileAvatar profile={value.profile} className="ml-1 size-9" /></Link></div></header>
      <main className="page-content animate-in-soft">{unavailable ? <EmptyState icon={Target} title="Este projeto ainda não foi criado" description="" action={<Button asChild><Link to="/projetos"><Plus />Meus projetos</Link></Button>} /> : children}
        <footer className="mt-10 border-t pt-4 text-center text-xs text-muted-foreground" aria-label="Autoria do app">
          Criado por <span className="font-display font-semibold text-foreground">Fernanda Siqueira</span>
        </footer>
      </main>
    </div>
    <nav className="bottom-nav" aria-label="Navegação principal">{mobileNav.map(({ to, label, icon: Icon }) => <Link key={to} to={to} activeProps={{ className: 'active' }}><Icon className="size-5" />{label}</Link>)}</nav>
  </CasaContext.Provider>;
}

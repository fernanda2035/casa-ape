import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Building2, Home, Plus, ArrowRight, TrendingUp } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/page-header';
import { InvestmentProjectForm } from '@/components/investment-project-form';
import { ArchivedApartments } from '@/components/apartment-switcher';
import { EmergencyReserveCard } from '@/components/emergency-reserve-card';
import { MarketRatesCard } from '@/components/market-rates-card';
import { enableWorkspaceArea } from '@/lib/workspace.functions';
import { investmentSummary, projectKindLabels, projectKinds, workspaceAreas } from '@/lib/workspace';
import { money } from '@/lib/casa-types';

export const Route = createFileRoute('/_authenticated/_app/projetos')({
  head: () => ({ meta: [{ title: 'Meus projetos | Casa & Apê' }, { name: 'description', content: 'Crie sua casa, planeje um apartamento e acompanhe metas e investimentos quando quiser.' }, { property: 'og:title', content: 'Meus projetos | Casa & Apê' }, { property: 'og:description', content: 'Finanças pessoais primeiro, casa e investimentos no seu tempo.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Projetos,
});
function Projetos() {
  const { household, snapshot, userId, role, refresh, apartments } = useCasa();
  const areas = workspaceAreas(household);
  const enable = useServerFn(enableWorkspaceArea);
  const navigate = useNavigate();
  const [name, setName] = useState(areas.house ? household.name : 'Minha casa');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const projects = (snapshot.investment_projects ?? []).filter(p => p.household_id === household.id && p.created_by === userId);
  async function activate(area: 'house' | 'apartment') {
    setBusy(true); setError('');
    try { await enable({ data: { household_id: household.id, area, name } }); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível criar o projeto.'); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeader eyebrow="Seu próximo passo" title="Meus projetos" />
    <section className="grid gap-4 sm:grid-cols-2" aria-label="Casa e apê">
      <article className="min-w-0 rounded-lg border bg-card p-5"><Home className="size-6 text-primary" /><h3 className="mt-3 break-words text-lg font-semibold">{areas.house ? household.name : 'Minha casa'}</h3>
        {areas.house ? <Button asChild variant="outline" className="mt-4"><Link to="/casa">Perfil e casa<ArrowRight /></Link></Button> : role === 'owner' ? <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); void activate('house'); }}><label>Nome da casa<input value={name} onChange={e => setName(e.target.value)} maxLength={100} required /></label><Button disabled={busy}>{busy ? <Spinner /> : <Plus />}Criar casa</Button></form> : <p className="mt-3 text-sm text-muted-foreground">A pessoa responsável pela casa pode criar a casa.</p>}
      </article>
      <article className="min-w-0 rounded-lg border bg-card p-5"><Building2 className="size-6 text-primary" /><h3 className="mt-3 text-lg font-semibold">{apartments.length > 1 ? 'Meus apês' : 'Meu apê'}</h3>
        {areas.apartment ? apartments.length ? <ul className="mt-3 divide-y" aria-label="Apês da casa">{apartments.map(a => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2"><span className="min-w-0 break-words text-sm font-medium">{a.name}</span><Button asChild size="sm" variant="outline"><Link to="/ape" search={{ apto: a.id }} aria-label={`Abrir ${a.name}`}>Abrir<ArrowRight /></Link></Button></li>)}</ul> : <Button asChild variant="outline" className="mt-4"><Link to="/ape">Abrir apê<ArrowRight /></Link></Button> : role === 'owner' ? <Button className="mt-4" disabled={busy} onClick={() => void activate('apartment')}>{busy ? <Spinner /> : <Plus />}Criar apê</Button> : <p className="mt-3 text-sm text-muted-foreground">A pessoa responsável pela casa pode criar o apê.</p>}
      </article>
    </section>
    {areas.apartment && <ArchivedApartments />}
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    <section className="mt-8 border-t pt-6" aria-label="Meus investimentos">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h3 className="min-w-0 text-lg font-semibold">Meus investimentos</h3><Button size="icon" variant="outline" aria-label="Novo investimento" title="Novo investimento" aria-expanded={creating} aria-controls="new-investment-form" onClick={() => setCreating(v => !v)}><Plus /></Button></div>
      {creating && <div id="new-investment-form" className="mt-5 max-w-xl"><InvestmentProjectForm onDone={id => { setCreating(false); void navigate({ to: '/investimentos/$id', params: { id } }); }} /></div>}
      {projects.length ? <ul className="mt-4 grid gap-4 sm:grid-cols-2">{projects.map(p => { const summary = investmentSummary((snapshot.investment_entries ?? []).filter(e => e.project_id === p.id)); const kind = projectKinds.find(k => k === p.kind) ?? 'both'; return <li key={p.id} className="min-w-0 rounded-lg border bg-card p-5"><TrendingUp className="size-5 text-primary" /><h4 className="mt-3 break-words font-semibold">{p.name}</h4><p className="mt-1 text-xs text-muted-foreground">{projectKindLabels[kind]}</p><p className="mt-3 font-display text-xl font-semibold">{money(summary.balance)}</p>{p.target_cents > 0 && <p className="mt-1 text-xs text-muted-foreground">Meta: {money(p.target_cents)}</p>}<Button asChild variant="outline" className="mt-4"><Link to="/investimentos/$id" params={{ id: p.id }}>Abrir investimento<ArrowRight /></Link></Button></li>; })}</ul> : <p className="mt-4 text-sm text-muted-foreground">Nenhum investimento cadastrado.</p>}
      <p className="mt-5 text-xs text-muted-foreground">Investimentos são só seus e têm saldo separado do orçamento. O backup não inclui estes projetos, movimentos e taxas.</p>
    </section>
    <EmergencyReserveCard />
    <div className="mt-8"><MarketRatesCard /></div>
  </>;
}
import { useEffect, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Plus, TrendingUp, Settings2 } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { InvestmentProjectForm } from '@/components/investment-project-form';
import { EmptyState } from '@/components/empty-state';
import { addInvestmentEntry } from '@/lib/workspace.functions';
import { investmentSummary } from '@/lib/workspace';
import { formatDate, money, today, type Row } from '@/lib/casa-types';
import { parseMoney } from '@/lib/finance-inputs';

export const Route = createFileRoute('/_authenticated/_app/investimentos/$id')({
  head: () => ({ meta: [{ title: 'Meu investimento | Casa & Apê' }, { name: 'description', content: 'Acompanhe aportes, resgates, rendimentos e o progresso da sua meta.' }, { property: 'og:title', content: 'Meu investimento | Casa & Apê' }, { property: 'og:description', content: 'Seu histórico de aplicações e dinheiro guardado.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: InvestmentRoute,
});
function InvestmentRoute() {
  const { snapshot, userId, household } = useCasa();
  const { id } = Route.useParams();
  const project = (snapshot.investment_projects ?? []).find(p => p.id === id && p.created_by === userId && p.household_id === household.id);
  return project ? <Investment project={project} /> : <EmptyState icon={TrendingUp} title="Investimento não encontrado" action={<Button asChild><Link to="/projetos">Meus projetos</Link></Button>} />;
}
function Investment({ project }: { project: Row<'investment_projects'> }) {
  const { snapshot, refresh } = useCasa();
  const save = useServerFn(addInvestmentEntry);
  const [editing, setEditing] = useState(false);
  // The tab title names the investment being viewed.
  useEffect(() => { document.title = `${project.name} | Casa & Apê`; }, [project.name]);
  const [kind, setKind] = useState<'deposit' | 'withdrawal' | 'yield'>('deposit');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const entries = (snapshot.investment_entries ?? []).filter(e => e.project_id === project.id).sort((a,b) => b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at));
  const summary = investmentSummary(entries);
  const progress = project.target_cents > 0 ? Math.max(0, Math.min(100, summary.balance / project.target_cents * 100)) : 0;
  const names = { deposit: 'Aporte', withdrawal: 'Resgate', yield: 'Rendimento' } as const;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const negative = kind === 'yield' && value.trim().startsWith('-');
      const amount = parseMoney(negative ? value.trim().slice(1) : value) * (negative ? -1 : 1);
      await save({ data: { project_id: project.id, household_id: project.household_id, kind, amount_cents: amount, entry_date: date, description } });
      await refresh(); setValue(''); setDescription(''); setMessage('Movimento registrado.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível registrar.'); }
    finally { setBusy(false); }
  }
  return <>
    <Button asChild variant="ghost" className="mb-4"><Link to="/projetos"><ArrowLeft />Meus projetos</Link></Button>
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><div className="min-w-0"><p className="eyebrow">Meu investimento</p><h2 className="mt-2 break-words text-2xl font-semibold">{project.name}</h2>{project.target_date && <p className="mt-2 text-sm text-muted-foreground">Prazo: {formatDate(project.target_date)}</p>}</div><Button variant="outline" size="icon" aria-label={`Editar projeto – ${project.name}`} title="Editar projeto" aria-expanded={editing} aria-controls="investment-edit-form" onClick={() => setEditing(v => !v)}><Settings2 /></Button></header>
    {editing && <section id="investment-edit-form" className="mt-5 max-w-xl border-t pt-5"><InvestmentProjectForm project={project} onDone={() => setEditing(false)} /></section>}
    <section className="mt-6 grid gap-4 sm:grid-cols-3" aria-label="Saldo do investimento">{[{label:'Saldo atual',value:summary.balance},{label:'Aportes menos resgates',value:summary.deposits-summary.withdrawals},{label:'Rendimentos registrados',value:summary.yields}].map(item => <article key={item.label} className="min-w-0 rounded-lg border bg-card p-5"><p className="text-sm text-muted-foreground">{item.label}</p><p className={`mt-2 break-words font-display text-xl font-semibold ${item.value < 0 ? 'text-destructive' : ''}`}>{money(item.value)}</p></article>)}</section>
    {project.target_cents > 0 && <section className="mt-6"><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm"><p className="min-w-0 break-words">Meta: {money(project.target_cents)}</p><p>{Math.round(progress)}%</p></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progresso da meta" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary" style={{ width: `${progress}%` }} /></div></section>}
    <section className="mt-8 border-t pt-6"><h3 className="mb-4 text-lg font-semibold">Registrar movimento</h3><form onSubmit={submit} className="grid max-w-xl gap-4 sm:grid-cols-2"><label>Movimento<select value={kind} onChange={e => { const k = e.target.value; if (k === 'deposit' || k === 'withdrawal' || k === 'yield') setKind(k); }}>{Object.entries(names).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label><label>Valor (R$)<input inputMode={kind === 'yield' ? 'text' : 'decimal'} value={value} onChange={e => setValue(e.target.value)} placeholder="0,00" required />{kind === 'yield' && <span className="text-xs text-muted-foreground">Use sinal de menos para uma perda.</span>}</label><label>Data<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label><label>Descrição (opcional)<input value={description} onChange={e => setDescription(e.target.value)} maxLength={200} /></label>{error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}{message && <p role="status" className="text-sm text-success sm:col-span-2">{message}</p>}<Button disabled={busy} className="sm:col-span-2">{busy ? <Spinner /> : <Plus />}Registrar movimento</Button></form></section>
    <section className="mt-8 border-t pt-6"><h3 className="text-lg font-semibold">Histórico</h3>{entries.length ? <ul className="mt-3 divide-y">{entries.map(e => <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3"><div className="min-w-0"><p className="break-words font-medium">{names[e.kind as keyof typeof names]}{e.description ? ` · ${e.description}` : ''}</p><p className="text-xs text-muted-foreground">{formatDate(e.entry_date)}</p></div><p className={`shrink-0 text-sm font-semibold ${e.kind === 'withdrawal' || e.amount_cents < 0 ? 'text-destructive' : 'text-success'}`}>{e.kind === 'withdrawal' ? '− ' : ''}{money(e.amount_cents)}</p></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Nenhum movimento registrado.</p>}</section>
    <p className="mt-6 text-xs text-muted-foreground">Saldo separado do orçamento; rendimentos são registrados por você, sem conexão com bancos. O backup v1 não inclui investimentos.</p>
  </>;
}
import { useEffect, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Plus, TrendingUp, Settings2, Trash2 } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { InvestmentProjectForm } from '@/components/investment-project-form';
import { MarketRatesCard } from '@/components/market-rates-card';
import { ProjectionChart } from '@/components/projection-chart';
import { EmptyState } from '@/components/empty-state';
import { addInvestmentEntry, deleteInvestmentEntry } from '@/lib/workspace.functions';
import { investmentSummary } from '@/lib/workspace';
import { annualRate, goalReached, horizons, liquidityLabels, liquidities, percentLabel, projectInvestment, projectedToDate, projectionMonths, startingPoint } from '@/lib/investment-projection';
import { formatDate, money, monthLabel, today, type Row } from '@/lib/casa-types';
import { parseMoney } from '@/lib/finance-inputs';

export const Route = createFileRoute('/_authenticated/_app/investimentos/$id')({
  head: () => ({ meta: [{ title: 'Meu investimento | Casa & Apê' }, { name: 'description', content: 'Acompanhe aportes, resgates, rendimentos, a projeção e o progresso da sua meta.' }, { property: 'og:title', content: 'Meu investimento | Casa & Apê' }, { property: 'og:description', content: 'Seu histórico de aplicações e dinheiro guardado.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: InvestmentRoute,
});
function InvestmentRoute() {
  const { snapshot, userId, household } = useCasa();
  const { id } = Route.useParams();
  const project = (snapshot.investment_projects ?? []).find(p => p.id === id && p.created_by === userId && p.household_id === household.id);
  return project ? <Investment project={project} /> : <EmptyState icon={TrendingUp} title="Investimento não encontrado" action={<Button asChild><Link to="/projetos">Meus projetos</Link></Button>} />;
}
const names = { deposit: 'Aporte', withdrawal: 'Resgate', yield: 'Rendimento' } as const;

function Investment({ project }: { project: Row<'investment_projects'> }) {
  const { snapshot, userId } = useCasa();
  const [editing, setEditing] = useState(false);
  // The tab title names the investment being viewed.
  useEffect(() => { document.title = `${project.name} | Casa & Apê`; }, [project.name]);
  const entries = (snapshot.investment_entries ?? []).filter(e => e.project_id === project.id).sort((a,b) => b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at));
  const summary = investmentSummary(entries);
  const rate = annualRate(project, (snapshot.market_rates ?? []).find(r => r.user_id === userId));
  const progress = project.target_cents > 0 ? Math.max(0, Math.min(100, summary.balance / project.target_cents * 100)) : 0;
  const liquidity = liquidities.find(l => l === project.liquidity) ?? 'daily';
  const where = [project.institution, project.product].filter(Boolean).join(' · ');
  const cards = [
    { label: 'Saldo atual', value: money(summary.balance), negative: summary.balance < 0 },
    { label: 'Total aportado', value: money(summary.deposits - summary.withdrawals), negative: false, hint: 'Aportes menos resgates' },
    { label: 'Rendimento registrado', value: money(summary.yields), negative: summary.yields < 0 },
    { label: 'Taxa efetiva anual', value: rate.ok ? percentLabel(rate.annual) : '—', negative: false },
  ];
  return <>
    <Button asChild variant="ghost" className="mb-4"><Link to="/projetos"><ArrowLeft />Meus projetos</Link></Button>
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><div className="min-w-0"><p className="eyebrow">{project.is_emergency_reserve ? 'Minha reserva de emergência' : 'Meu investimento'}</p><h2 className="mt-2 break-words text-2xl font-semibold">{project.name}</h2>
      {where && <p className="mt-2 break-words text-sm text-muted-foreground">{where}</p>}
      <p className="mt-1 text-sm text-muted-foreground">Liquidez: {liquidityLabels[liquidity]}{liquidity === 'days' && project.liquidity_days ? ` (${project.liquidity_days} dias)` : ''}{project.maturity_date ? ` · Vence em ${formatDate(project.maturity_date)}` : ''}{project.target_date ? ` · Prazo da meta: ${formatDate(project.target_date)}` : ''}{project.tax_exempt ? ' · Isento de IR' : ''}</p></div>
      <Button variant="outline" size="icon" aria-label={`Editar projeto – ${project.name}`} title="Editar projeto" aria-expanded={editing} aria-controls="investment-edit-form" onClick={() => setEditing(v => !v)}><Settings2 /></Button></header>
    {editing && <section id="investment-edit-form" className="mt-5 max-w-xl border-t pt-5"><InvestmentProjectForm project={project} onDone={() => setEditing(false)} /></section>}
    <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Resumo do investimento">{cards.map(item => <article key={item.label} className="min-w-0 rounded-lg border bg-card p-5"><p className="text-sm text-muted-foreground">{item.label}</p><p className={`mt-2 break-words font-display text-xl font-semibold ${item.negative ? 'text-destructive' : ''}`}>{item.value}</p>{item.hint && <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>}</article>)}</section>
    {project.target_cents > 0 && <section className="mt-6"><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm"><p className="min-w-0 break-words">Meta: {money(project.target_cents)}</p><p>{Math.round(progress)}%</p></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progresso da meta" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary" style={{ width: `${progress}%` }} /></div></section>}
    <Projection project={project} entries={entries} rate={rate} />
    {(project.rate_type === 'cdi' || project.rate_type === 'ipca') && <div className="mt-6 max-w-xl"><MarketRatesCard /></div>}
    <EntryForm project={project} />
    <History entries={entries} />
    <p className="mt-6 text-xs text-muted-foreground">Investimentos são só seus: as outras pessoas da casa não veem. O saldo do investimento fica separado do orçamento, e o backup não inclui investimentos.</p>
  </>;
}

function Projection({ project, entries, rate }: { project: Row<'investment_projects'>; entries: Row<'investment_entries'>[]; rate: ReturnType<typeof annualRate> }) {
  const [horizon, setHorizon] = useState<number>(24);
  const now = today();
  if (!rate.ok) return <section className="mt-8 border-t pt-6" aria-labelledby="projection-title"><h3 id="projection-title" className="text-lg font-semibold">Projeção</h3><p className="mt-3 text-sm text-muted-foreground">{rate.missing}</p></section>;
  const start = startingPoint(entries, now);
  const months = projectionMonths(now, horizon, project.maturity_date, project.target_date);
  const rows = projectInvestment({ today: now, ...start, monthlyContribution: project.monthly_contribution_cents, annual: rate.annual, months, taxExempt: project.tax_exempt });
  const goal = goalReached(rows, project.target_cents, start.balance);
  const expected = projectedToDate(entries, rate.annual, now);
  const difference = start.balance - expected;
  const cut = months < horizon ? (project.maturity_date && project.maturity_date > now && (!project.target_date || project.maturity_date <= project.target_date) ? ' (até o vencimento)' : ' (até o prazo da meta)') : '';
  return <section className="mt-8 border-t pt-6" aria-labelledby="projection-title">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3"><h3 id="projection-title" className="min-w-0 text-lg font-semibold">Projeção</h3>
      <label className="text-sm">Período<select value={horizon} onChange={e => setHorizon(Number(e.target.value))}>{horizons.map(h => <option key={h} value={h}>{h} meses</option>)}</select></label></div>
    <p className="mt-2 text-sm text-muted-foreground">A {percentLabel(rate.annual)} ao ano, começando com {money(start.balance)}{project.monthly_contribution_cents > 0 ? ` e aportando ${money(project.monthly_contribution_cents)} por mês` : ''}; {months} {months === 1 ? 'mês' : 'meses'}{cut}.</p>
    {project.target_cents > 0 && <p className="mt-2 text-sm font-medium">{goal === 'now' ? 'Você já atingiu a meta.' : goal ? `Quando atinjo a meta: ${monthLabel(goal.date)} (líquido de ${money(goal.net)}).` : 'Quando atinjo a meta: não atinge no período.'}</p>}
    {rows.length ? <>
      <div className="mt-4"><ProjectionChart rows={rows} /></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[36rem] text-sm"><caption className="sr-only">Projeção mês a mês</caption>
        <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="py-2 pr-3 font-medium">Mês</th><th scope="col" className="py-2 pr-3 text-right font-medium">Aporte</th><th scope="col" className="py-2 pr-3 text-right font-medium">Juros</th><th scope="col" className="py-2 pr-3 text-right font-medium">Saldo bruto</th><th scope="col" className="py-2 text-right font-medium">Saldo líquido</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.index} className="border-b last:border-0"><th scope="row" className="py-2 pr-3 text-left font-normal">{monthLabel(r.date)}</th><td className="py-2 pr-3 text-right">{money(r.contribution)}</td><td className="py-2 pr-3 text-right">{money(r.interest)}</td><td className="py-2 pr-3 text-right">{money(r.gross)}</td><td className="py-2 text-right font-medium">{money(r.net)}</td></tr>)}</tbody>
      </table></div>
    </> : <p className="mt-3 text-sm text-muted-foreground">Sem meses para projetar antes do vencimento ou do prazo da meta.</p>}
    {entries.some(e => e.kind === 'deposit') && <p className="mt-4 text-sm"><span className="text-muted-foreground">Projetado até hoje, com os seus aportes e resgates: {money(expected)}. Saldo registrado: {money(start.balance)}. </span><span className={`font-medium ${difference < 0 ? 'text-destructive' : 'text-success'}`}>{difference === 0 ? 'Sem diferença.' : `Diferença: ${difference > 0 ? '+' : '−'}${money(Math.abs(difference))} ${difference > 0 ? 'acima' : 'abaixo'} do projetado.`}</span></p>}
    <p className="mt-3 text-xs text-muted-foreground">{project.tax_exempt ? 'Investimento isento: o líquido é igual ao bruto.' : 'Líquido = bruto menos o imposto de renda sobre o rendimento: 22,5% até 180 dias, 20% até 360, 17,5% até 720 e 15% depois, pela idade média dos aportes.'} O IOF (só em resgates com menos de 30 dias) não entra na conta. É uma estimativa com a taxa de hoje, sem garantia de rendimento.</p>
  </section>;
}

function EntryForm({ project }: { project: Row<'investment_projects'> }) {
  const { refresh } = useCasa();
  const save = useServerFn(addInvestmentEntry);
  const [kind, setKind] = useState<'deposit' | 'withdrawal' | 'yield'>('deposit');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [alsoPersonal, setAlsoPersonal] = useState(true);
  // One id per movement: retrying after an error never records it twice.
  const [entryId, setEntryId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const negative = kind === 'yield' && value.trim().startsWith('-');
      const amount = parseMoney(negative ? value.trim().slice(1) : value) * (negative ? -1 : 1);
      const personal = alsoPersonal && kind !== 'yield';
      await save({ data: { id: entryId, project_id: project.id, household_id: project.household_id, kind, amount_cents: amount, entry_date: date, description, also_personal: personal } });
      await refresh(); setValue(''); setDescription(''); setEntryId(crypto.randomUUID());
      setMessage(personal ? `Movimento registrado e lançado no seu Pessoal como ${kind === 'deposit' ? 'despesa' : 'receita'}.` : 'Movimento registrado.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível registrar.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-8 border-t pt-6"><h3 className="mb-4 text-lg font-semibold">Registrar movimento</h3>
    <form onSubmit={submit} className="grid max-w-xl gap-4 sm:grid-cols-2">
      <label>Movimento<select value={kind} onChange={e => { const k = e.target.value; if (k === 'deposit' || k === 'withdrawal' || k === 'yield') setKind(k); }}>{Object.entries(names).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Valor (R$)<input inputMode={kind === 'yield' ? 'text' : 'decimal'} value={value} onChange={e => setValue(e.target.value)} placeholder="0,00" required />{kind === 'yield' && <span className="text-xs text-muted-foreground">Use sinal de menos para uma perda.</span>}</label>
      <label>Data<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
      <label>Descrição (opcional)<input value={description} onChange={e => setDescription(e.target.value)} maxLength={200} /></label>
      {kind !== 'yield' && <label className="flex min-h-11 flex-row items-start gap-3 sm:col-span-2"><Checkbox className="mt-1" checked={alsoPersonal} onCheckedChange={v => setAlsoPersonal(v === true)} /><span>Também lançar no meu Pessoal<span className="block text-xs text-muted-foreground">{kind === 'deposit' ? 'O aporte vira uma despesa pessoal na categoria "Investimentos" e sai do saldo do mês.' : 'O resgate vira uma receita pessoal e volta para o saldo do mês.'} Apagar um apaga o outro.</span></span></label>}
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      {message && <p role="status" className="text-sm text-success sm:col-span-2">{message}</p>}
      <Button disabled={busy} className="sm:col-span-2">{busy ? <Spinner /> : <Plus />}Registrar movimento</Button>
    </form></section>;
}

function History({ entries }: { entries: Row<'investment_entries'>[] }) {
  const { refresh } = useCasa();
  const remove = useServerFn(deleteInvestmentEntry);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  async function drop(entry: Row<'investment_entries'>) {
    const label = `${names[entry.kind as keyof typeof names]} de ${money(entry.amount_cents)} em ${formatDate(entry.entry_date)}`;
    if (!window.confirm(entry.transaction_id ? `Apagar ${label}? O lançamento ligado a ele no seu Pessoal também será apagado.` : `Apagar ${label}?`)) return;
    setBusy(entry.id); setError('');
    try { await remove({ data: { id: entry.id } }); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível apagar.'); }
    finally { setBusy(null); }
  }
  return <section className="mt-8 border-t pt-6"><h3 className="text-lg font-semibold">Histórico</h3>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {entries.length ? <ul className="mt-3 divide-y">{entries.map(e => <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-3"><div className="min-w-0"><p className="break-words font-medium">{names[e.kind as keyof typeof names]}{e.description ? ` · ${e.description}` : ''}</p><p className="text-xs text-muted-foreground">{formatDate(e.entry_date)}{e.transaction_id ? ' · lançado no Pessoal' : ''}</p></div><p className={`shrink-0 text-sm font-semibold ${e.kind === 'withdrawal' || e.amount_cents < 0 ? 'text-destructive' : 'text-success'}`}>{e.kind === 'withdrawal' ? '− ' : ''}{money(e.amount_cents)}</p><Button variant="ghost" size="icon" disabled={busy === e.id} aria-label={`Apagar movimento – ${names[e.kind as keyof typeof names]} de ${formatDate(e.entry_date)}`} title="Apagar movimento" onClick={() => void drop(e)}>{busy === e.id ? <Spinner /> : <Trash2 />}</Button></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Nenhum movimento registrado.</p>}
  </section>;
}

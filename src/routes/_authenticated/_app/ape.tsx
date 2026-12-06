import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Building2, CalendarClock, FileText, PiggyBank, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { bigPayment } from '@/lib/apartment-calculations';
import { ApartmentTimeline } from '@/components/apartment-timeline';
import { ApartmentFund } from '@/components/apartment-fund';
import { contractPhases, readContract } from '@/lib/apartment-contract';
import { useCasa } from '@/components/app-shell';
import { PageHeader } from '@/components/page-header';
import { ApartmentEditor } from '@/components/apartment-editor';
import { ApartmentPayments } from '@/components/apartment-payments';
import { formatDate, money, monthLabel, today } from '@/lib/casa-types';
import { apartmentPayments, apartmentPlan } from '@/lib/apartment-calculations';
import { ApartmentManager, ApartmentSwitcher } from '@/components/apartment-switcher';
import { EmptyState } from '@/components/empty-state';
import { arrowIndex, focusSibling } from '@/lib/roving';

const apeTabs = [{ key: 'resumo', label: 'Resumo' }, { key: 'contrato', label: 'Configurar contrato' }] as const;

export const Route = createFileRoute('/_authenticated/_app/ape')({
  head: () => ({ meta: [{ title: 'O apê | Casa & Apê' }, { name: 'description', content: 'Valores do apartamento, descontos, entrada, documentação e parcelas antes e após as chaves.' }, { property: 'og:title', content: 'O apê | Casa & Apê' }, { property: 'og:description', content: 'Planejamento de cada pagamento do apartamento.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  // ?apto=<id> opens one apartment plan; anything else is ignored and the app picks the last one seen.
  validateSearch: (search: Record<string, unknown>): { apto?: string } => {
    const apto = search['apto'];
    return typeof apto === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(apto) ? { apto } : {};
  },
  component: Ape,
});
function Ape() {
  const { apartment, role } = useCasa();
  const navigate = useNavigate();
  const open = (id: string | null) => { void navigate({ to: '/ape', search: id ? { apto: id } : {} }); };
  return <>
    <PageHeader eyebrow="Rumo às chaves" title="O apê" description="Cada valor, cada data, cada passo até a chave." />
    <Link to="/lista" className="panel mb-4 flex items-center justify-between p-4 text-sm font-medium hover:border-primary">Lista da casa: móveis, eletros e utilidades para comprar<span className="text-primary">Abrir →</span></Link>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><ApartmentSwitcher onSelect={open} /><ApartmentManager onOpen={open} /></div>
    {apartment ? <ApartmentPlan key={apartment.id} /> : <EmptyState icon={Building2} title="Nenhum planejamento de apê" description={role === 'owner' ? 'Crie um planejamento para cadastrar o contrato, as parcelas e a caixinha.' : 'A pessoa responsável pela casa pode criar um planejamento.'} />}
  </>;
}

/** One apartment plan; the context snapshot is already scoped to it. */
function ApartmentPlan() {
  const { snapshot, apartment } = useCasa();
  const plan = apartmentPlan(snapshot, apartment?.id);
  const payments = apartmentPayments(snapshot);
  const goalPayments = payments.filter((item) => item.counts_in_goal);
  const goal = goalPayments.reduce((sum, item) => sum + item.amount_cents, 0);
  const remaining = Math.max(0, goal - (plan?.saved_today_cents ?? 0));
  const deadline = goalPayments.at(-1)?.date;
  const current = today();
  const monthsLeft = deadline ? Math.max(1, (Number(deadline.slice(0, 4)) - Number(current.slice(0, 4))) * 12 + Number(deadline.slice(5, 7)) - Number(current.slice(5, 7)) + 1) : 0;
  const contract = readContract(plan?.assumptions);
  const phases = contract ? contractPhases(contract, Object.fromEntries(snapshot.works_progress.map((row) => [row.month, Number(row.measured_pct ?? row.estimated_pct)]))) : [];
  const [tab, setTab] = useState<'resumo' | 'contrato'>('resumo');
  const monthTarget = monthsLeft ? Math.ceil(remaining / monthsLeft) : 0;
  const paidThisMonth = snapshot.financial_payments.filter((p) => (p.commitment_id || p.series_id) && p.payment_date.startsWith(current.slice(0, 7))).reduce((sum, p) => sum + p.amount_cents, 0);
  const progress = monthTarget ? Math.min(1, paidThisMonth / monthTarget) : 0;
  const next = bigPayment(payments, current);
  const days = next ? Math.round((Date.parse(`${next.date.slice(0, 10)}T12:00:00Z`) - Date.parse(`${current}T12:00:00Z`)) / 86400000) : 0;
  return <>
    <div className="mb-5 flex gap-2" role="tablist" aria-label="Seções do apê">{apeTabs.map((item, index) => <Button key={item.key} id={`ape-tab-${item.key}`} role="tab" aria-selected={tab === item.key} aria-controls="ape-panel" tabIndex={tab === item.key ? 0 : -1} variant={tab === item.key ? 'default' : 'outline'} onClick={() => setTab(item.key)}
      onKeyDown={(event) => { const next = arrowIndex(event.key, index, apeTabs.length); if (next === null) return; event.preventDefault(); setTab(apeTabs[next]!.key); focusSibling(event.currentTarget, 'tab', next); }}>{item.label}</Button>)}</div>
    <div id="ape-panel" role="tabpanel" aria-labelledby={`ape-tab-${tab}`}>
    {tab === 'resumo' && !contract ? <>
    <section className="panel flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3"><FileText className="mt-0.5 size-5 shrink-0 text-primary" /><p className="font-medium">Cadastre o contrato do seu apê para ver a linha do tempo e as parcelas</p></div>
      <Button onClick={() => setTab('contrato')}>Cadastrar contrato</Button>
    </section>
    <ApartmentFund />
    </> : tab === 'resumo' ? <>
    <section className="grid gap-4 sm:grid-cols-3">
      <article className="panel p-5"><PiggyBank className="size-5 text-primary" /><p className="mt-4 text-sm text-muted-foreground">Ainda falta</p><p className="metric-value mt-2">{money(remaining)}</p><p className="mt-2 text-xs text-muted-foreground">{money(plan?.saved_today_cents ?? 0)} já guardados de {money(goal)}</p></article>
      <article className="panel p-5"><Target className="size-5 text-primary" /><p className="mt-4 text-sm text-muted-foreground">Guardar este mês</p><p className="metric-value mt-2">{monthsLeft ? money(monthTarget) : '—'}</p>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progresso do mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><div className={`h-full rounded-full ${progress >= 1 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${progress * 100}%` }} /></div>
        <p className="mt-2 text-xs text-muted-foreground">{progress >= 1 ? 'Meta do mês cumprida' : `${money(paidThisMonth)} pagos no apê este mês · faltam ${money(Math.max(0, monthTarget - paidThisMonth))}`}</p></article>
      <article className="panel p-5"><CalendarClock className="size-5 text-primary" /><p className="mt-4 text-sm text-muted-foreground">Próximo pagamento grande</p>{next ? <><p className="metric-value mt-2">{money(next.amount_cents)}</p><p className="mt-2 text-xs text-muted-foreground">{next.name} · {formatDate(next.date.length === 10 ? next.date : `${next.date.slice(0, 7)}-01`)} · {days <= 0 ? 'vence agora' : `faltam ${days} dias`}</p></> : <p className="mt-3 font-display text-xl font-semibold">Nenhum à frente</p>}</article>
    </section>
    <ApartmentFund />
    <ApartmentTimeline phases={phases} />
    <ApartmentEditor view="details" extraCards={[{ label: 'Último pagamento da meta', value: deadline ? monthLabel(deadline) : '—', note: monthsLeft ? `${monthsLeft} meses · cenário ${plan?.scenario ?? 'original'}` : undefined }]} />
    <ApartmentPayments />
    </> : <ApartmentEditor view="form" />}
    </div>
  </>;
}

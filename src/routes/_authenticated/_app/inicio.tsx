import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Building2, Plus, ReceiptText, WalletCards } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { formatDate, money, monthLabel, today } from '@/lib/casa-types';
import { generalBalance, recentDue, upcomingDue } from '@/lib/monthly-ledger';
import { apartmentPayments } from '@/lib/apartment-calculations';
import { workspaceAreas } from '@/lib/workspace';

export const Route = createFileRoute('/_authenticated/_app/inicio')({
  head: () => ({ meta: [{ title: 'Início | Casa & Apê' }, { name: 'description', content: 'Resumo mensal das receitas, gastos da casa e despesas pessoais da casa.' }, { property: 'og:title', content: 'Início | Casa & Apê' }, { property: 'og:description', content: 'O mês financeiro da casa em uma visão clara.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Inicio,
});
function Inicio() {
  const { snapshot, userId, profile, household } = useCasa();
  const areas = workspaceAreas(household);
  const [month, setMonth] = useState(today().slice(0,7));
  const categories = new Map(snapshot.categories.map((category) => [category.id, category]));
  const recent = snapshot.transactions.filter((item) => item.date.startsWith(month)).sort((a,b) => b.date.localeCompare(a.date)).slice(0,6);
  const overall = generalBalance(snapshot, userId, month);
  // Same numbers as the month row of the shared ledger (monthlyLedger), like Apê and Previsão.
  const summary = overall.current ?? { income: 0, house: 0, personal: 0, apartment: 0, balance: 0 };
  const apartmentLeft = apartmentPayments(snapshot).filter((item) => item.date.slice(0, 7) > month).reduce((sum, item) => sum + item.amount_cents, 0);
  const upcoming = upcomingDue(snapshot, userId, today());
  const overdue = upcoming.filter((u) => u.overdue);
  const [allOverdue, setAllOverdue] = useState(false);
  // Overdue items older than 60 days stay behind "Ver todos (N)".
  const due = recentDue(upcoming, today(), allOverdue);
  const firstName = profile?.full_name.split(' ')[0] || 'você';
  return <>
    <PageHeader eyebrow={`Olá, ${firstName}`} title={areas.house ? 'O mês da casa, sem surpresas' : 'Meu mês, sem surpresas'} description={areas.house ? 'Acompanhe o que entrou, o que é da casa e o que é só seu.' : 'Meu orçamento pessoal'} action={<label className="min-w-40">Mês do resumo<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>} />
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={`Resumo de ${monthLabel(`${month}-01`)}`}>
      <Metric title="Entradas" value={summary.income} icon={ArrowUpRight} />
      {areas.house && <Metric title="Gastos da casa" value={summary.house} icon={WalletCards} />}
      <Metric title="Meus pessoais" value={summary.personal} icon={ArrowDownLeft} />
      {(areas.apartment || summary.apartment > 0) && <Metric title="Apê no mês" value={summary.apartment} icon={Building2} />}
      <Metric title="Saldo do mês" value={summary.balance} icon={ReceiptText} emphasis />
    </section>
    <section className="panel mt-6 p-5" aria-label="Vencidos e próximos 30 dias">
      <div className="flex flex-wrap items-end justify-between gap-2"><h3 className="panel-title">{overdue.length ? 'Vencidos e próximos 30 dias' : 'Próximos 30 dias'}</h3><p className="text-xs text-muted-foreground">{upcoming.length ? `${upcoming.length} vencimentos · ${money(upcoming.reduce((s, u) => s + u.amount, 0))}` : ''}</p></div>
      {overdue.length > 0 && <p role="status" className="mt-2 text-sm text-destructive">{overdue.length === 1 ? '1 conta venceu e não foi paga' : `${overdue.length} contas venceram e não foram pagas`}: {money(overdue.reduce((s, u) => s + u.amount, 0))}</p>}
      {due.shown.length ? <ol id="due-list" className="mt-3 divide-y">{due.shown.map((u) => <li key={u.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"><span className={`w-24 shrink-0 text-sm font-medium tabular-nums ${u.overdue ? 'text-destructive' : ''}`}>{formatDate(u.date)}</span><span className="min-w-0"><span className="block truncate text-sm">{u.name}</span><span className="text-xs text-muted-foreground">{u.overdue ? <span className="font-medium text-destructive">Vencido · </span> : null}{u.kind}</span></span><span className="shrink-0 text-sm font-semibold">{money(u.amount)}</span></li>)}</ol> : null}
      {(due.hidden > 0 || allOverdue) && <Button type="button" variant="ghost" size="sm" className="mt-2" aria-expanded={allOverdue} aria-controls="due-list" onClick={() => setAllOverdue((v) => !v)}>{allOverdue ? 'Mostrar só os últimos 60 dias' : `Ver todos (${due.overdue})`}</Button>}
      {due.shown.length ? null : <p className="mt-3 text-sm text-muted-foreground">{upcoming.length ? 'Nada venceu nos últimos 60 dias e nada vence nos próximos 30.' : 'Nada vencido e nada vence nos próximos 30 dias.'}</p>}
    </section>
    <section className="panel mt-6 p-5" aria-label="Balanço geral">
      <div className="flex flex-wrap items-end justify-between gap-2"><h3 className="panel-title">Balanço geral</h3><p className="text-xs text-muted-foreground">Tudo o que entrou menos tudo o que saiu, somando mês a mês até {monthLabel(`${month}-01`)}</p></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className={`rounded-lg border p-4 ${overall.projected < 0 ? 'border-destructive/40' : 'border-success/40'}`}><p className="text-sm text-muted-foreground">Saldo projetado</p><p className={`metric-value mt-2 ${overall.projected < 0 ? 'text-destructive' : 'text-success'}`}>{money(overall.projected)}</p><p className="mt-1 text-xs text-muted-foreground">{overall.projectedMonth ? `Em ${monthLabel(`${overall.projectedMonth}-01`)} · hoje: ${money(overall.accumulated)}` : 'Sem dados ainda'} · {overall.negativeMonths} de {overall.totalMonths} meses no negativo</p></article>
        <article className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">Parcelas que ainda vão vir</p><p className="metric-value mt-2">{money(overall.futureInstallments)}</p><p className="mt-1 text-xs text-muted-foreground">Compras parceladas depois deste mês</p></article>
        {areas.apartment && <article className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">Apê ainda a pagar</p><p className="metric-value mt-2">{money(apartmentLeft)}</p><p className="mt-1 text-xs text-muted-foreground">Entrada, parcelas e documentação futuras</p></article>}
        <article className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">Situação depois das parcelas</p><p className={`metric-value mt-2 ${overall.accumulated - overall.futureInstallments < 0 ? 'text-destructive' : 'text-success'}`}>{money(overall.accumulated - overall.futureInstallments)}</p><p className="mt-1 text-xs text-muted-foreground">Acumulado menos parcelas futuras (sem o apê)</p></article>
      </div>
      {overall.rows.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">Ver mês a mês</summary><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr><th>Mês</th><th className="text-right">Entrou</th><th className="text-right">Saiu</th><th className="text-right">Resultado</th><th className="text-right">Acumulado</th></tr></thead><tbody>{[...overall.rows].reverse().map((row) => <tr key={row.month}><td>{monthLabel(`${row.month}-01`)}</td><td className="text-right">{money(row.income)}</td><td className="text-right">{money(row.spent)}</td><td className={`text-right ${row.balance < 0 ? 'text-destructive' : 'text-success'}`}>{money(row.balance)}</td><td className={`text-right font-semibold ${row.accumulated < 0 ? 'text-destructive' : ''}`}>{money(row.accumulated)}</td></tr>)}</tbody></table></div></details>}
    </section>
    <section className="panel mt-6 overflow-hidden">
      <div className="flex items-center justify-between border-b px-5 py-4 sm:px-6"><div><h3 className="panel-title">Últimos lançamentos</h3><p className="mt-1 text-xs text-muted-foreground">{monthLabel(`${month}-01`)}</p></div><Button asChild variant="outline" size="sm"><Link to="/lancar"><Plus />Lançar</Link></Button></div>
      {recent.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px]"><thead><tr><th>Descrição</th><th>Categoria</th><th>Data</th><th>Escopo</th><th className="text-right">Valor</th></tr></thead><tbody>{recent.map((item) => { const category = categories.get(item.category_id); const income = category?.kind === 'income'; return <tr key={item.id}><td className="font-medium">{item.description}{item.installment_total>1 && <span className="ml-2 text-xs text-muted-foreground">{item.installment_no}/{item.installment_total}</span>}</td><td>{category?.name || 'Sem categoria'}</td><td>{formatDate(item.date)}</td><td><span className="rounded-full bg-muted px-2.5 py-1 text-xs">{item.scope==='house'?'Casa':'Pessoal'}</span></td><td className={`text-right font-semibold ${income?'text-success':''}`}>{income?'+':'−'} {money(item.amount_cents)}</td></tr>; })}</tbody></table></div> : <EmptyState icon={ReceiptText} title="Nenhum lançamento neste mês" description="Comece registrando uma despesa da casa ou pessoal. Ela aparecerá aqui e na previsão." action={<Button asChild><Link to="/lancar">Fazer primeiro lançamento<ArrowRight /></Link></Button>} />}
    </section>
    {!areas.house && <Button asChild variant="outline" className="mt-5"><Link to="/projetos"><Plus />Criar casa ou investimento</Link></Button>}
    {areas.house && <p className="mt-5 text-xs leading-5 text-muted-foreground">Despesas pessoais das outras pessoas da casa não entram no seu resumo. A pessoa responsável pela casa tem acesso de leitura a todas, conforme as regras de privacidade.</p>}
  </>;
}
function Metric({ title, value, icon: Icon, emphasis=false }: { title:string; value:number; icon:typeof ArrowUpRight; emphasis?:boolean }) {
  return <article className={`panel p-5 ${emphasis?'border-primary/40':''}`}><div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">{title}</p><Icon className="size-4 text-muted-foreground" /></div><p className={`metric-value mt-3 ${value<0?'text-destructive':''}`}>{money(value)}</p></article>;
}

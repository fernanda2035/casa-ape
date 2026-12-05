import { createFileRoute, Link } from '@tanstack/react-router';
import { CalendarClock, Plus } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { addMonths } from '@/lib/casa-calculations';
import { money, monthLabel, monthOf, today } from '@/lib/casa-types';
import { PlanEdit, PlanEnd, TransactionAdvance } from '@/components/financial-actions';
import { planMonthAmount, transactionRemaining } from '@/lib/payment-calculations';

export const Route = createFileRoute('/_authenticated/_app/parcelas')({
  head: () => ({ meta: [{ title: 'Parcelas e planos | Casa & Apê' }, { name: 'description', content: 'Acompanhe parcelas ativas, valores restantes e os próximos 36 meses.' }, { property: 'og:title', content: 'Parcelas e planos | Casa & Apê' }, { property: 'og:description', content: 'O peso das parcelas no orçamento do casal.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Parcelas,
});
function Parcelas() {
  const { snapshot, userId } = useCasa();
  const current = monthOf(today());
  const categories = new Map(snapshot.categories.map((item) => [item.id,item.name]));
  const active = snapshot.plans.filter((plan) => !plan.end_month || plan.end_month>=current);
  const monthly = active.reduce((sum,plan)=>sum+planMonthAmount(snapshot,plan,current),0);
  const months = Array.from({length:36},(_,index)=>addMonths(current,index));
  const bars = months.map((month)=>snapshot.plans.reduce((sum,plan)=>sum+planMonthAmount(snapshot,plan,month),0));
  const max = Math.max(...bars,1);
  return <>
    <PageHeader eyebrow="Compromissos" title="Parcelas sob controle" description="Veja quanto ainda falta e como os planos distribuem o peso nos próximos meses." action={<Button asChild><Link to="/lancar"><Plus />Novo parcelado</Link></Button>} />
    <div className="grid gap-4 sm:grid-cols-3"><div className="panel p-5"><p className="text-sm text-muted-foreground">Total mensal ativo</p><p className="metric-value mt-2">{money(monthly)}</p></div><div className="panel p-5"><p className="text-sm text-muted-foreground">Planos ativos</p><p className="metric-value mt-2">{active.length}</p></div><div className="panel p-5"><p className="text-sm text-muted-foreground">Candidatos a corte</p><p className="metric-value mt-2">{active.filter((plan)=>plan.cut_candidate).length}</p></div></div>
    <section className="panel mt-6 p-5 sm:p-6"><div className="flex items-end justify-between"><div><h3 className="panel-title">Próximos 36 meses</h3></div><span className="text-xs text-muted-foreground">até {monthLabel(months[35] ?? current)}</span></div>{active.length?<div className="mt-7 flex h-44 items-end gap-1" role="img" aria-label="Gráfico de barras dos valores mensais dos planos">{bars.map((value,index)=><div key={months[index]} className="group relative flex h-full flex-1 items-end"><div className="w-full rounded-t-sm bg-primary/75" style={{height:`${Math.max(value/max*100,value?3:0)}%`}} /><span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background group-hover:block">{monthLabel(months[index] ?? current)}: {money(value)}</span></div>)}</div>:<p className="py-8 text-center text-sm text-muted-foreground">Nenhum plano ativo.</p>}</section>
    <section className="mt-6"><h3 className="panel-title">Todos os planos</h3>{snapshot.plans.length ? <div className="mt-4 divide-y">{snapshot.plans.map((plan) => { const linked = snapshot.transactions.filter((item) => item.plan_id === plan.id).sort((a,b) => a.installment_no-b.installment_no); const remaining = linked.filter((item) => item.date >= current).reduce((sum,item) => sum + transactionRemaining(snapshot,item),0); return <div key={plan.id} className="py-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h4 className="break-words font-semibold">{plan.name}</h4><p className="mt-1 text-xs text-muted-foreground">{categories.get(plan.category_id) || 'Sem categoria'} · {plan.scope === 'house' ? 'Casa' : 'Pessoal'} · {plan.end_month ? `Até ${monthLabel(plan.end_month)}` : 'Recorrente'}</p></div>{(plan.created_by === userId || plan.scope === 'house') && <div className="flex shrink-0 items-start"><PlanEdit item={plan} /><PlanEnd item={plan} /></div>}</div><div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm"><span>{money(plan.amount_cents)} {plan.qty ? `× ${plan.qty}` : '/ mês'}</span><span>Falta pagar: <strong>{linked.length ? money(remaining) : plan.qty ? money(plan.amount_cents * plan.qty) : 'Sem prazo final'}</strong></span><span className={plan.cut_decision ? 'text-destructive' : 'text-muted-foreground'}>{plan.cut_decision ? 'Fora da previsão' : plan.cut_candidate ? 'Candidato a corte' : 'Ativo'}</span></div>{linked.length > 0 && <details className="mt-3"><summary className="min-h-11 cursor-pointer text-sm font-medium">Parcelas individuais</summary><div className="divide-y">{linked.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm">Parcela {item.installment_no}/{item.installment_total} · {item.date.split('-').reverse().join('/')}</p><p className="mt-1 text-xs text-muted-foreground">{transactionRemaining(snapshot,item) === 0 ? 'Pago' : `Restante: ${money(transactionRemaining(snapshot,item))}`}</p></div>{(item.created_by === userId || item.scope === 'house') && <TransactionAdvance item={item} />}</div>)}</div></details>}</div>; })}</div> : <EmptyState icon={CalendarClock} title="Nenhuma parcela por aqui" description="Nenhum plano cadastrado na sua casa." action={<Button asChild><Link to="/lancar">Criar lançamento parcelado</Link></Button>} />}</section>
  </>;
}

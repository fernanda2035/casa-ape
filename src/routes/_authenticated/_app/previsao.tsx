import { createFileRoute, Link } from '@tanstack/react-router';
import { ChartNoAxesCombined, MoveDown, MoveUp, Plus } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { ledgerEnd, monthlyLedger, scenarioResult, type LedgerOptions } from '@/lib/monthly-ledger';
import { useState } from 'react';
import { ForecastChart, type Milestone } from '@/components/forecast-chart';
import { readContract } from '@/lib/apartment-contract';
import { money, monthLabel, monthOf, today } from '@/lib/casa-types';
import { apartmentPayments, apartmentPlan } from '@/lib/apartment-calculations';
import { ApartmentSwitcher } from '@/components/apartment-switcher';
import { transactionRemaining } from '@/lib/payment-calculations';

export const Route = createFileRoute('/_authenticated/_app/previsao')({
  head: () => ({ meta: [{ title: 'Previsão financeira | Casa & Apê' }, { name: 'description', content: 'Projeção mensal do orçamento, saldo acumulado e meses que precisam de atenção.' }, { property: 'og:title', content: 'Previsão financeira | Casa & Apê' }, { property: 'og:description', content: 'Antecipe os meses apertados e planeje os próximos passos.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Previsao,
});
type Scenario = 'mine' | 'partner' | 'raise';
const scenarioNames: Record<Scenario, string> = { mine: 'Só minha renda', partner: 'Minha renda + receitas da casa', raise: 'Com reajuste salarial anual' };
function Previsao() {
  const { snapshot, userId, apartment: chosen } = useCasa();
  const start = monthOf(today()).slice(0,7);
  const [scenario, setScenario] = useState<Scenario>('partner');
  const [raiseText, setRaiseText] = useState('5');
  const raise = Math.min(50, Math.max(0, Number(raiseText.replace(',', '.')) || 0)) / 100;
  const options: Record<Scenario, LedgerOptions> = { mine: { incomeOf: 'mine' }, partner: { incomeOf: 'all' }, raise: { incomeOf: 'all', raise, raiseFrom: start } };
  const end = ledgerEnd(snapshot);
  const endLabel = monthLabel(`${end}-01`);
  const scenarios = (Object.keys(options) as Scenario[]).map((key) => { const l = monthlyLedger(snapshot, userId, end, options[key]); return { key, ledger: l, result: scenarioResult(l, start) }; });
  const ledger = scenarios.find((item) => item.key === scenario)!.ledger;
  const apartment = apartmentPayments(snapshot);
  const rows = ledger.rows.filter((row)=>row.month>=start).map((row)=>({month:`${row.month}-01`,income:row.income,expense:row.spent,balance:row.balance,cumulative:row.accumulated}));
  const contract = readContract(apartmentPlan(snapshot, chosen?.id)?.assumptions);
  const milestones: Milestone[] = contract ? [...contract.intermediates.map((item)=>({month:item.date.slice(0,7),label:'Intermediária'})),{month:contract.caixa_signing.slice(0,7),label:'Assinatura Caixa'},{month:contract.keys.slice(0,7),label:'Chaves'}].filter((m)=>m.month) : [];
  const hasData=snapshot.transactions.length>0||snapshot.recurring_incomes.length>0||snapshot.plans.length>0||apartment.length>0;
  return <>
    <PageHeader eyebrow={`Até ${endLabel}`} title="Enxergue antes de decidir" description="A projeção usa os lançamentos e planos existentes. Meses negativos continuam sinalizados: o app nunca diz que o orçamento fecha quando não fecha." action={<Button asChild variant="outline"><Link to="/lancar"><Plus />Adicionar dados</Link></Button>} />
    <div className="mb-5"><ApartmentSwitcher /></div>
    {hasData?<><section className="panel mb-6 p-5"><h3 className="panel-title">Saldo acumulado mês a mês</h3><p className="mt-1 text-sm text-muted-foreground">Área vermelha: abaixo de zero. Linhas tracejadas: marcos do apê.</p><div className="mt-4"><ForecastChart rows={rows} milestones={milestones} /></div></section><section className="panel p-5"><div className="flex flex-wrap items-end gap-3"><fieldset><legend className="mb-2 text-sm font-medium">Cenário do gráfico e da tabela</legend><div className="flex flex-wrap gap-2">{(Object.keys(scenarioNames) as Scenario[]).map((key)=><Button key={key} type="button" variant={scenario===key?'default':'outline'} aria-pressed={scenario===key} onClick={()=>setScenario(key)}>{key==='raise'?`Com reajuste anual de ${raiseText||0}%`:scenarioNames[key]}</Button>)}</div></fieldset><label className="w-36">Reajuste anual (%)<input inputMode="decimal" value={raiseText} onChange={(e)=>setRaiseText(e.target.value)} /></label></div>
<div className="mt-5 overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><thead><tr><th></th>{scenarios.map((item)=><th key={item.key} className={`text-right ${item.key===scenario?'text-primary':''}`}>{item.key==='raise'?`Reajuste ${raiseText||0}% a.a.`:scenarioNames[item.key]}</th>)}</tr></thead><tbody>
<tr><td>Meses no negativo</td>{scenarios.map((item)=><td key={item.key} className="text-right font-semibold">{item.result.negativeMonths} <span className="text-xs font-normal text-muted-foreground">de {item.result.totalMonths} · {item.result.aheadNegative} à frente</span></td>)}</tr>
<tr><td>Pior saldo acumulado</td>{scenarios.map((item)=><td key={item.key} className={`text-right font-semibold ${item.result.worst&&item.result.worst.accumulated<0?'text-destructive':''}`}>{item.result.worst?<>{money(item.result.worst.accumulated)} <span className="text-xs font-normal text-muted-foreground">{monthLabel(item.result.worst.month)}</span></>:'—'}</td>)}</tr>
<tr><td>Retorno ao positivo</td>{scenarios.map((item)=><td key={item.key} className="text-right font-semibold">{!item.result.everNegative?'Sempre positivo':item.result.back?monthLabel(item.result.back.month):`Não volta até ${endLabel}`}</td>)}</tr>
</tbody></table></div><p className="mt-3 text-xs text-muted-foreground">"Só minha renda" conta apenas as entradas em seu nome. "Minha renda + receitas da casa" soma também as entradas lançadas como da casa; as entradas pessoais das outras pessoas nunca entram. O reajuste é aplicado sobre essas entradas uma vez por ano, a partir deste mês.</p></section><details className="panel mt-6 overflow-hidden"><summary className="cursor-pointer border-b px-5 py-4"><h3 className="panel-title inline">Projeção mês a mês</h3></summary><div className="max-h-[560px] overflow-auto"><table className="w-full min-w-[700px]"><thead className="sticky top-0"><tr><th>Mês</th><th className="text-right">Entradas</th><th className="text-right">Saídas</th><th className="text-right">Sobra</th><th className="text-right">Acumulado</th></tr></thead><tbody>{rows.map((row)=><tr key={row.month}><td className="font-medium">{monthLabel(row.month)}</td><td className="text-right"><span className="inline-flex items-center gap-1 text-success"><MoveUp className="size-3" />{money(row.income)}</span></td><td className="text-right"><span className="inline-flex items-center gap-1"><MoveDown className="size-3" />{money(row.expense)}</span></td><td className={`text-right ${row.balance<0?'text-destructive':''}`}>{money(row.balance)}</td><td className={`text-right font-semibold ${row.cumulative<0?'text-destructive':''}`}>{money(row.cumulative)}</td></tr>)}</tbody></table></div></details></>:<section className="panel"><EmptyState icon={ChartNoAxesCombined} title="A previsão começa com seus dados" description="Cadastre lançamentos e parcelas para começar. Não usamos números fictícios para estimar o futuro." action={<Button asChild><Link to="/lancar">Fazer primeiro lançamento</Link></Button>} /></section>}
  </>;
}

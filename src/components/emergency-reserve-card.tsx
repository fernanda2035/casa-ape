import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, LifeBuoy, Plus, Save } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Spinner } from '@/components/spinner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { createInvestmentProject, saveReserve } from '@/lib/workspace.functions';
import { investmentSummary } from '@/lib/workspace';
import { averageMonthlyExpenses, reservePlan } from '@/lib/investment-projection';
import { parseMoney } from '@/lib/finance-inputs';
import { money, today, type Row } from '@/lib/casa-types';

/** Emergency reserve: goal = months × average of my expenses (last 6 closed months, from monthlyLedger) or a value I type. */
export function EmergencyReserveCard() {
  const { snapshot, userId, household, refresh } = useCasa();
  const reserve = (snapshot.investment_projects ?? []).find(p => p.household_id === household.id && p.created_by === userId && p.is_emergency_reserve);
  const create = useServerFn(createInvestmentProject);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function start() {
    setBusy(true); setError('');
    try {
      await create({ data: { household_id: household.id, name: 'Reserva de emergência', kind: 'goal', target_cents: 0, target_date: null, institution: null, product: null, rate_type: 'none', rate_value: null, liquidity: 'daily', liquidity_days: null, maturity_date: null, tax_exempt: false, monthly_contribution_cents: 0, is_emergency_reserve: true } });
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível criar a reserva.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-8 min-w-0 rounded-lg border bg-card p-5" aria-labelledby="reserve-title">
    <div className="flex items-center gap-2"><LifeBuoy className="size-5 text-primary" /><h3 id="reserve-title" className="text-lg font-semibold">Reserva de emergência</h3></div>
    {reserve ? <ReserveDetails key={reserve.id} reserve={reserve} /> : <>
      <p className="mt-2 text-sm text-muted-foreground">Dinheiro guardado para imprevistos, em geral alguns meses dos seus gastos, num lugar que dá para sacar no mesmo dia.</p>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <Button className="mt-4" disabled={busy} onClick={() => void start()}>{busy ? <Spinner /> : <Plus />}Criar minha reserva</Button>
    </>}
  </section>;
}

function ReserveDetails({ reserve }: { reserve: Row<'investment_projects'> }) {
  const { snapshot, userId, household, refresh } = useCasa();
  const save = useServerFn(saveReserve);
  const ledger = averageMonthlyExpenses(snapshot, userId, today());
  const [months, setMonths] = useState(String(reserve.reserve_months));
  const [custom, setCustom] = useState(reserve.reserve_expense_cents !== null);
  const [typed, setTyped] = useState(reserve.reserve_expense_cents !== null ? (reserve.reserve_expense_cents / 100).toFixed(2).replace('.', ',') : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const balance = investmentSummary((snapshot.investment_entries ?? []).filter(e => e.project_id === reserve.id)).balance;
  const monthCount = Number(months);
  const typedCents = (() => { try { return typed.trim() ? parseMoney(typed) : null; } catch { return null; } })();
  const average = custom ? typedCents : ledger?.average ?? null;
  const plan = average !== null && Number.isInteger(monthCount) && monthCount >= 1 ? reservePlan({ months: monthCount, average, balance, monthlyContribution: reserve.monthly_contribution_cents }) : null;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (!Number.isInteger(monthCount) || monthCount < 1 || monthCount > 60) throw new Error('Informe de 1 a 60 meses.');
      const expense = custom ? parseMoney(typed) : null;
      const target = Math.round(monthCount * (custom ? expense ?? 0 : ledger?.average ?? 0));
      await save({ data: { household_id: household.id, id: reserve.id, reserve_months: monthCount, reserve_expense_cents: expense, target_cents: target } });
      await refresh(); setMessage('Reserva salva.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a reserva.'); }
    finally { setBusy(false); }
  }
  return <>
    <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="min-w-0">Quantos meses de gastos?<input inputMode="numeric" value={months} onChange={e => setMonths(e.target.value)} required /></label>
      <div className="min-w-0 text-sm"><p className="font-medium">Média de gastos</p>
        <p className="mt-1 text-muted-foreground">{ledger ? `${money(ledger.average)} por mês, nos últimos ${ledger.months} ${ledger.months === 1 ? 'mês fechado' : 'meses fechados'} (seus gastos pessoais e o que você pagou da casa).` : 'Ainda não há meses fechados com gastos. Digite um valor.'}</p></div>
      <label className="flex min-h-11 min-w-0 flex-row items-center gap-3"><Checkbox checked={custom} onCheckedChange={v => setCustom(v === true)} />Digitar outro valor</label>
      {custom && <label className="min-w-0">Gasto por mês (R$)<input inputMode="decimal" value={typed} onChange={e => setTyped(e.target.value)} placeholder="0,00" required /></label>}
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      {message && <p role="status" className="text-sm text-success sm:col-span-2">{message}</p>}
      <Button variant="outline" disabled={busy} className="sm:col-span-2 sm:justify-self-start">{busy ? <Spinner /> : <Save />}Salvar reserva</Button>
    </form>
    {plan ? <div className="mt-5 border-t pt-4">
      <dl className="grid gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-muted-foreground">Meta</dt><dd className="font-semibold">{money(plan.target)}</dd></div>
        <div><dt className="text-muted-foreground">Você tem</dt><dd className="font-semibold">{money(plan.balance)}</dd></div>
        <div><dt className="text-muted-foreground">Falta</dt><dd className="font-semibold">{money(plan.missing)}</dd></div>
        <div><dt className="text-muted-foreground">Completa em</dt><dd className="font-semibold">{plan.monthsToComplete === 0 ? 'Completa' : plan.monthsToComplete === null ? 'Defina um aporte mensal' : `${plan.monthsToComplete} ${plan.monthsToComplete === 1 ? 'mês' : 'meses'}`}</dd></div>
      </dl>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progresso da reserva" aria-valuenow={Math.round(plan.percent)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary" style={{ width: `${plan.percent}%` }} /></div>
      <p className="mt-1 text-xs text-muted-foreground">{Math.round(plan.percent)}% da meta{reserve.monthly_contribution_cents > 0 ? `, com aporte de ${money(reserve.monthly_contribution_cents)} por mês (sem contar rendimentos)` : ''}.</p>
    </div> : null}
    {reserve.liquidity !== 'daily' && <p role="note" className="mt-4 rounded-md border border-warning bg-warning-soft p-3 text-sm">Reserva costuma ficar onde dá para sacar no mesmo dia.</p>}
    <Button asChild variant="outline" className="mt-4"><Link to="/investimentos/$id" params={{ id: reserve.id }}>Abrir reserva<ArrowRight /></Link></Button>
  </>;
}

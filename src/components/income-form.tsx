import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { ArrowDownLeft } from 'lucide-react';
import { useCasa } from './app-shell';
import { Button } from './ui/button';
import { createIncome, deleteRecurringIncome } from '@/lib/casa.functions';
import { money, monthLabel } from '@/lib/casa-types';
import { incomeCategories, parseMoney } from '@/lib/finance-inputs';
import { today } from '@/lib/casa-types';
import { Repeat, Trash2 } from 'lucide-react';
import { workspaceAreas } from '@/lib/workspace';

export function IncomeForm() {
  const { household, refresh, snapshot, userId, role } = useCasa();
  const areas = workspaceAreas(household);
  const save = useServerFn(createIncome);
  const stop = useServerFn(deleteRecurringIncome);
  const [repeat, setRepeat] = useState(false);
  const [endMonth, setEndMonth] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<typeof incomeCategories[number]>('Salário');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<'house' | 'personal'>('personal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [stopping, setStopping] = useState('');
  const [stopError, setStopError] = useState('');
  async function stopRecurring(item: { id: string; description: string }) {
    if (!window.confirm(`Parar de repetir "${item.description}"? Os meses já lançados continuam.`)) return;
    setStopping(item.id); setStopError('');
    try { await stop({ data: { id: item.id } }); await refresh(); }
    catch (cause) { setStopError(cause instanceof Error ? cause.message : 'Não foi possível parar a repetição.'); }
    finally { setStopping(''); }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await save({ data: { id: crypto.randomUUID(), household_id: household.id, amount_cents: parseMoney(amount), category, date, description: description.trim() || category, scope, repeat, end_month: repeat && endMonth ? `${endMonth}-01` : null } });
      await refresh(); setAmount(''); setDescription(''); setMessage(repeat ? 'Receita salva e repetindo todo mês.' : 'Receita salva.'); setRepeat(false); setEndMonth('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a receita.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid max-w-3xl gap-5 sm:grid-cols-2">
    <label>Quanto entrou (R$)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" required /></label>
    <label>Data da entrada<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
    <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium">Categoria da receita</legend><div className="flex flex-wrap gap-2">{incomeCategories.map((item) => <Button type="button" key={item} variant={category === item ? 'default' : 'outline'} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</Button>)}</div></fieldset>
    <label>Descrição (opcional)<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} placeholder={category} /></label>
    <label>Escopo<select value={scope} onChange={(event) => setScope(event.target.value === 'house' ? 'house' : 'personal')}><option value="personal">Pessoal</option>{areas.house && <option value="house">Casa</option>}</select></label>
    <fieldset className="grid gap-3 rounded-lg border p-4 sm:col-span-2 sm:grid-cols-2"><label className="flex min-h-11 flex-row items-center gap-2"><input type="checkbox" className="size-4" checked={repeat} onChange={(event) => setRepeat(event.target.checked)} />Repetir todo mês</label>{repeat && <label>Até quando (opcional)<input type="month" value={endMonth} min={date.slice(0, 7)} onChange={(event) => setEndMonth(event.target.value)} /><span className="text-xs font-normal text-muted-foreground">Deixe vazio para repetir sem data final.</span></label>}</fieldset>
    <div className="sm:col-span-2">{error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}{message && <p role="status" className="mb-3 text-sm text-success">{message}</p>}<Button disabled={busy}>{busy ? <Spinner /> : <ArrowDownLeft />}Salvar receita</Button></div>
    {snapshot.recurring_incomes.length > 0 && <section className="sm:col-span-2"><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Repeat className="size-4" aria-hidden="true" />Receitas que se repetem</h3>{stopError && <p role="alert" className="mb-2 text-sm text-destructive">{stopError}</p>}<ul className="divide-y rounded-lg border">{snapshot.recurring_incomes.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"><div className="min-w-0"><p className="truncate font-medium">{r.description}</p><p className="text-xs text-muted-foreground">{money(r.amount_cents)} por mês · desde {monthLabel(r.start_month)}{r.end_month ? ` até ${monthLabel(r.end_month)}` : ' · sem data final'}</p></div>{(r.created_by === userId || role === 'owner') && <Button type="button" variant="ghost" size="sm" aria-label={`Parar – ${r.description}`} disabled={stopping === r.id} onClick={() => void stopRecurring(r)}>{stopping === r.id ? <Spinner label="Parando…" /> : <Trash2 />}Parar</Button>}</li>)}</ul></section>}
  </form>;
}
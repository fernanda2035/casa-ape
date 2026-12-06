import { useEffect, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { createFileRoute } from '@tanstack/react-router';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { suggestFromHistory } from '@/lib/category-suggestion';
import { activeMembers } from '@/lib/household-profiles';
import { useCasa } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { createEntry, deleteEntry } from '@/lib/casa.functions';
import { deleteFinancialPlan } from '@/lib/payments.functions';
import { PLAN_END_WARNING } from '@/lib/payment-inputs';
import { formatDate, money, today } from '@/lib/casa-types';
import { IncomeForm } from '@/components/income-form';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { PaymentHistory, TransactionAdvance, TransactionEdit } from '@/components/financial-actions';
import { transactionRemaining } from '@/lib/payment-calculations';
import { workspaceAreas } from '@/lib/workspace';
import { parseMoney } from '@/lib/finance-inputs';

export const Route = createFileRoute('/_authenticated/_app/lancar')({
  head: () => ({ meta: [{ title: 'Receitas e despesas | Casa & Apê' }, { name: 'description', content: 'Registre receitas de salário, freela, 13º, férias e presentes, além de despesas e parcelas.' }, { property: 'og:title', content: 'Receitas e despesas | Casa & Apê' }, { property: 'og:description', content: 'Entradas e gastos dentro do orçamento da casa.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Lancar,
});
function Lancar() {
  const { snapshot, userId, role, refresh, household } = useCasa();
  const areas = workspaceAreas(household);
  const [mode, setMode] = useState<'expense' | 'income'>('expense');
  useEffect(() => {
    try { if (localStorage.getItem(`casa-entry-mode:${userId}`) === 'income') setMode('income'); } catch { /* Storage can be unavailable. */ }
  }, [userId]);
  function changeMode(next: 'expense' | 'income') {
    setMode(next);
    try { localStorage.setItem(`casa-entry-mode:${userId}`, next); } catch { /* Keep the selected view in memory. */ }
  }
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState(today());
  const [scope, setScope] = useState<'house' | 'personal'>('personal');
  const [nature, setNature] = useState<'fixed' | 'variable'>('variable');
  const [installments, setInstallments] = useState(1);
  const [responsible, setResponsible] = useState(userId);
  const [payment, setPayment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [suggestion, setSuggestion] = useState<string | null>(null);
  useEffect(() => {
    const text = description.trim();
    if (mode !== 'expense' || text.length < 3) { setSuggestion(null); return; }
    // Local suggestion from the household's own past expenses: no network, no waiting.
    const expenseNames = new Map(snapshot.categories.filter((item) => item.kind === 'expense').map((item) => [item.id, item.name]));
    const history = snapshot.transactions.flatMap((item) => {
      const name = expenseNames.get(item.category_id);
      return name ? [{ description: item.description, category: name }] : [];
    });
    const found = suggestFromHistory(text, history);
    setSuggestion(found);
    if (found && !category) setCategory(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [description, mode, snapshot.transactions, snapshot.categories]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await createEntry({ data: {
        id: crypto.randomUUID(), description, category, amount_cents: parseMoney(amount), date,
        scope, nature: installments > 1 ? 'installment' : nature, paid_by_user_id: scope === 'personal' ? userId : responsible,
        account_id: payment.startsWith('account:') ? payment.slice(8) : null,
        card_id: payment.startsWith('card:') ? payment.slice(5) : null, installments,
      } });
      await refresh(); setDescription(''); setAmount(''); setCategory(''); setMessage('Lançamento salvo.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar. Tente novamente.'); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    // An installment belongs to a plan: end the plan instead of deleting one installment.
    const planId = snapshot.transactions.find((item) => item.id === id)?.plan_id;
    if (!window.confirm(planId ? PLAN_END_WARNING : 'Excluir este lançamento?')) return;
    setBusy(true); setError('');
    try { if (planId) await deleteFinancialPlan({ data: { id: planId } }); else await deleteEntry({ data: { id } }); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível excluir este lançamento.'); }
    finally { setBusy(false); }
  }
  const categoryMap = new Map(snapshot.categories.map((item) => [item.id, item]));
  const recent = snapshot.transactions.filter((item) => (categoryMap.get(item.category_id)?.kind === 'income') === (mode === 'income')).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  return <>
    <div className="mb-6 flex gap-2" role="group" aria-label="Tipo de lançamento"><Button variant={mode === 'expense' ? 'default' : 'outline'} aria-pressed={mode === 'expense'} onClick={() => changeMode('expense')}><ArrowUpRight />Despesa</Button><Button variant={mode === 'income' ? 'default' : 'outline'} aria-pressed={mode === 'income'} onClick={() => changeMode('income')}><ArrowDownLeft />Receita</Button></div>
    {mode === 'income' ? <IncomeForm /> : <form onSubmit={submit} className="grid max-w-3xl gap-5 sm:grid-cols-2">
      <label>{installments > 1 ? 'Valor de cada parcela (R$)' : 'Valor (R$)'}<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" required /></label>
      <label>Descrição<input value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={200} /></label>
      <label>Categoria<input list="categories" value={category} onChange={(event) => setCategory(event.target.value)} required maxLength={80} /><datalist id="categories">{snapshot.categories.filter((item) => item.kind === 'expense').map((item) => <option key={item.id} value={item.name} />)}</datalist>{suggestion && <span role="status" className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Sparkles className="size-3.5 shrink-0 text-primary" />Sugestão: <strong className="text-foreground">{suggestion}</strong>{suggestion !== category && <button type="button" className="min-h-11 font-medium text-primary underline" onClick={() => setCategory(suggestion)}>Usar</button>}</span>}</label>
      {scope === 'house' && <label>Responsável<select value={responsible} onChange={(event) => setResponsible(event.target.value)}>{activeMembers(snapshot, household.id).map((member) => <option key={member.user_id} value={member.user_id}>{snapshot.profiles.find((item) => item.id === member.user_id)?.full_name || 'Membro da casa'}</option>)}</select></label>}
      <label>Conta ou cartão<select value={payment} onChange={(event) => setPayment(event.target.value)}><option value="">A confirmar</option>{snapshot.accounts.map((item) => <option key={item.id} value={`account:${item.id}`}>{item.name}</option>)}{snapshot.cards.map((item) => <option key={item.id} value={`card:${item.id}`}>{item.name}</option>)}</select></label>
      <label>Data<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
      <label>Escopo<select value={scope} onChange={(event) => setScope(event.target.value === 'house' ? 'house' : 'personal')}><option value="personal">Pessoal</option>{areas.house && <option value="house">Casa</option>}</select></label>
      <label>Parcelas<input type="number" inputMode="numeric" min={1} max={48} value={installments} onChange={(event) => setInstallments(Number(event.target.value))} required /></label>
      {installments === 1 && <label>Natureza<select value={nature} onChange={(event) => setNature(event.target.value === 'fixed' ? 'fixed' : 'variable')}><option value="variable">Variável</option><option value="fixed">Fixa</option></select></label>}
      <div className="sm:col-span-2">{error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}{message && <p role="status" className="mb-3 text-sm text-success">{message}</p>}<Button disabled={busy}>{busy ? <Spinner /> : <Plus />}Salvar lançamento</Button></div>
    </form>}
    <section className="mt-8 border-t pt-6"><h2 className="text-lg font-semibold">{mode === 'income' ? 'Últimas receitas' : 'Últimas despesas'}</h2><div className="mt-4 divide-y">{recent.length ? recent.map((item) => <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-4"><div className="min-w-0"><p className="break-words font-medium">{item.description}</p><p className="text-xs text-muted-foreground">{formatDate(item.date)} · {categoryMap.get(item.category_id)?.name} · {item.scope === 'house' ? 'Casa' : 'Pessoal'}{item.installment_total > 1 ? ` · ${item.installment_no}/${item.installment_total}` : ''}</p>{mode === 'expense' && transactionRemaining(snapshot, item) !== item.amount_cents && <p className="mt-1 text-xs text-success">{transactionRemaining(snapshot, item) === 0 ? 'Pago' : `Restante: ${money(transactionRemaining(snapshot, item))}`}</p>}</div><span className={`shrink-0 text-sm font-semibold ${mode === 'income' ? 'text-success' : ''}`}>{mode === 'income' ? '+ ' : ''}{money(item.amount_cents)}</span><div className="col-span-2 flex flex-wrap justify-end gap-1">{(item.created_by === userId || item.scope === 'house') && <><TransactionEdit item={item} />{mode === 'expense' && <TransactionAdvance item={item} />}</>}{(item.created_by === userId || role === 'owner') && <Button variant="ghost" size="icon" aria-label={`Excluir ${item.description}`} disabled={busy} onClick={() => void remove(item.id)}><Trash2 /></Button>}</div></div>) : <p className="py-5 text-sm text-muted-foreground">Nenhum lançamento registrado.</p>}</div></section>
    <PaymentHistory />
  </>;
}
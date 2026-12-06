import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Trash2 } from 'lucide-react';
import { activeMembers, personLabel } from '@/lib/household-profiles';
import { useCasa } from './app-shell';
import { Button } from './ui/button';
import { deleteFundEntry, saveFundEntry } from '@/lib/casa.functions';
import { fundPurposes, fundSummary, type FundPurpose } from '@/lib/apartment-fund';
import { formatDate, money, today } from '@/lib/casa-types';
import { parseMoney } from '@/lib/finance-inputs';

export function ApartmentFund() {
  const { snapshot, userId, household, apartment, role, refresh } = useCasa();
  const save = useServerFn(saveFundEntry);
  const remove = useServerFn(deleteFundEntry);
  const [onlyMine, setOnlyMine] = useState(false);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'deposit' | 'expense'>('expense');
  const [purpose, setPurpose] = useState<FundPurpose>('moveis');
  const [owner, setOwner] = useState(userId);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState('');
  const [listError, setListError] = useState('');
  async function removeEntry(entry: { id: string; description: string }) {
    if (!window.confirm(`Apagar o movimento "${entry.description}" da caixinha?`)) return;
    setDeleting(entry.id); setListError('');
    try { await remove({ data: { id: entry.id } }); await refresh(); }
    catch (cause) { setListError(cause instanceof Error ? cause.message : 'Não foi possível apagar.'); }
    finally { setDeleting(''); }
  }
  // History names show "(ex-membro)" for whoever left; only people still in the house can be chosen.
  const name = (id: string) => personLabel(snapshot, id, userId, true);
  const people = activeMembers(snapshot, household.id).map((m) => m.user_id);
  const entries = snapshot.apartment_fund_entries;
  const summary = fundSummary(entries, userId, onlyMine);
  const list = [...(onlyMine ? entries.filter((e) => e.owner_user_id === userId) : entries)].sort((a, b) => b.entry_date.localeCompare(a.entry_date));
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (!apartment) throw new Error('Escolha um planejamento do apê.');
      await save({ data: { household_id: household.id, apartment_id: apartment.id, entry_date: date, kind, purpose, description: description.trim() || (kind === 'deposit' ? 'Depósito' : fundPurposes[purpose]), amount_cents: parseMoney(amount), owner_user_id: owner } });
      await refresh(); setAmount(''); setDescription('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <section className="panel mt-6 p-5" aria-label="Caixinha do apê">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="panel-title">Caixinha do apê</h2><p className="mt-1 text-sm text-muted-foreground">Dinheiro separado só para o apartamento.</p></div>
      <div className="flex gap-2" role="group" aria-label="De quem é o dinheiro"><Button size="sm" variant={onlyMine ? 'default' : 'outline'} aria-pressed={onlyMine} onClick={() => setOnlyMine(true)}>Só meu dinheiro</Button><Button size="sm" variant={!onlyMine ? 'default' : 'outline'} aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>Todos da casa</Button></div></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <article className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">Saldo na caixinha</p><p className={`metric-value mt-2 ${summary.balance < 0 ? 'text-destructive' : 'text-success'}`}>{money(summary.balance)}</p></article>
      <article className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">Guardado</p><p className="metric-value mt-2">{money(summary.deposits)}</p></article>
      <article className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">Gasto</p><p className="metric-value mt-2">{money(summary.spent)}</p>{summary.byPurpose.length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">{summary.byPurpose.map((p) => <li key={p.key} className="flex justify-between gap-2"><span>{p.label}</span><span>{money(p.cents)}</span></li>)}</ul>}</article>
    </div>
    <div className="mt-4"><Button size="sm" variant="outline" aria-expanded={open} aria-controls="fund-form" onClick={() => setOpen(!open)}><Plus />{open ? 'Fechar' : 'Lançar na caixinha'}</Button></div>
    {open && <form id="fund-form" onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <fieldset className="sm:col-span-2 xl:col-span-3"><legend className="mb-2 text-sm font-medium">O que é</legend><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant={kind === 'deposit' ? 'default' : 'outline'} aria-pressed={kind === 'deposit'} onClick={() => setKind('deposit')}>Depósito</Button><Button type="button" size="sm" variant={kind === 'expense' ? 'default' : 'outline'} aria-pressed={kind === 'expense'} onClick={() => setKind('expense')}>Gasto com o apê</Button></div></fieldset>
      {kind === 'expense' && <label>Para quê<select value={purpose} onChange={(e) => setPurpose(e.target.value as FundPurpose)}>{(Object.keys(fundPurposes) as FundPurpose[]).map((k) => <option key={k} value={k}>{fundPurposes[k]}</option>)}</select></label>}
      <label>Dinheiro de quem<select value={owner} onChange={(e) => setOwner(e.target.value)}>{people.map((id) => <option key={id} value={id}>{name(id)}</option>)}</select></label>
      <label>Valor (R$)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" required /></label>
      <label>Data<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
      <label className="sm:col-span-2">Descrição (opcional)<input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder={kind === 'deposit' ? 'Depósito' : 'Ex.: geladeira, conserto do chuveiro'} /></label>
      <div className="sm:col-span-2 xl:col-span-3">{error && <p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}<Button disabled={busy}>{busy ? <Spinner /> : <Plus />}Salvar</Button></div>
    </form>}
    {list.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">Ver movimentos ({list.length})</summary>{listError && <p role="alert" className="mt-2 text-sm text-destructive">{listError}</p>}<ul className="mt-2 divide-y">{list.map((e) => <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-2 text-sm"><span className="min-w-0"><span className="block truncate">{e.description}</span><span className="text-xs text-muted-foreground">{formatDate(e.entry_date)} · {e.kind === 'deposit' ? 'Depósito' : fundPurposes[e.purpose as FundPurpose]} · dinheiro de {name(e.owner_user_id)}</span></span><span className={`font-semibold ${e.kind === 'deposit' ? 'text-success' : ''}`}>{e.kind === 'deposit' ? '+ ' : '− '}{money(e.amount_cents)}</span>{(e.created_by === userId || role === 'owner') ? <Button variant="ghost" size="icon" aria-label={`Apagar – ${e.description}`} disabled={deleting === e.id} onClick={() => void removeEntry(e)}>{deleting === e.id ? <Spinner label="Apagando…" /> : <Trash2 />}</Button> : <span />}</li>)}</ul></details>}
  </section>;
}

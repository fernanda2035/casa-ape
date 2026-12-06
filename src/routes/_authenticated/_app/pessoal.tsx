import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Plus, Wallet } from 'lucide-react';
import { activeMembers, personLabel } from '@/lib/household-profiles';
import { useCasa } from '@/components/app-shell';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { formatDate, money, monthLabel, today } from '@/lib/casa-types';
import { billStatus, cardBills, personalMonth } from '@/lib/casa-calculations';
import { useServerFn } from '@tanstack/react-start';
import { CreditCard } from 'lucide-react';
import { createCard, setCardDueDay, setCardPayment, setEntryCard, setEntryDueDay } from '@/lib/casa.functions';
import { parseMoney } from '@/lib/finance-inputs';

export const Route = createFileRoute('/_authenticated/_app/pessoal')({
  head: () => ({ meta: [{ title: 'Meus gastos | Casa & Apê' }, { name: 'description', content: 'Seu plano de vida mensal: salário, gastos pessoais, parcelas e quanto resta.' }, { property: 'og:title', content: 'Meus gastos | Casa & Apê' }, { property: 'og:description', content: 'Gastos pessoais do mês, por categoria.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Pessoal,
});
function Pessoal() {
  const { snapshot, userId, household, refresh, role } = useCasa();
  const changeCard = useServerFn(setEntryCard);
  const addCard = useServerFn(createCard);
  const payCard = useServerFn(setCardPayment);
  const changeCardDue = useServerFn(setCardDueDay);
  const changeDue = useServerFn(setEntryDueDay);
  const [editDue, setEditDue] = useState<string | null>(null);
  async function saveCardDue(id: string, day: number) { setBusy(`due-${id}`); try { await changeCardDue({ data: { id, due_day: day } }); await refresh(); setEditDue(null); } catch (cause) { setCardError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); } finally { setBusy(''); } }
  async function saveEntryDue(id: string, day: number, series: boolean) { setBusy(`due-${id}`); try { await changeDue({ data: { id, due_day: day, series } }); await refresh(); setEditDue(null); } catch (cause) { setCardError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); } finally { setBusy(''); } }
  const [paying, setPaying] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [cardError, setCardError] = useState('');
  const [showNewCard, setShowNewCard] = useState(false);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [wholeYear, setWholeYear] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [cardFilter, setCardFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | 'parcelado' | 'avista'>('');
  const period = wholeYear ? month.slice(0, 4) : month;
  const [personId, setPersonId] = useState(userId);
  // Only people still in the house: personal rows of ex-members stay in the database, out of this choice.
  const people = activeMembers(snapshot, household.id).map((m) => ({ id: m.user_id, name: personLabel(snapshot, m.user_id, userId) }));
  // Only the person responsible for the house can look at someone else's personal expenses (as the access rules allow).
  const canChoosePerson = role === 'owner' && people.length > 1;
  const viewing = canChoosePerson && people.some((p) => p.id === personId) ? personId : userId;
  const isMe = viewing === userId;
  const viewingName = people.find((p) => p.id === viewing)?.name ?? '';
  const data = personalMonth(snapshot, viewing, period);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const max = data.categories[0]?.cents ?? 1;
  const cards = snapshot.cards;
  const usedCategories = [...new Set(data.expenses.map((item) => categories.get(item.category_id) || 'Sem categoria'))].sort();
  const term = search.trim().toLowerCase();
  const filtered = data.expenses.filter((item) => (!term || item.description.toLowerCase().includes(term))
    && (!catFilter || (categories.get(item.category_id) || 'Sem categoria') === catFilter)
    && (!cardFilter || (cardFilter === 'none' ? !item.card_id : item.card_id === cardFilter))
    && (!typeFilter || (typeFilter === 'parcelado' ? item.installment_total > 1 : item.installment_total <= 1)));
  const filteredTotal = filtered.reduce((sum, item) => sum + item.amount_cents, 0);
  const anyFilter = Boolean(term || catFilter || cardFilter || typeFilter);
  const clearFilters = () => { setSearch(''); setCatFilter(''); setCardFilter(''); setTypeFilter(''); };
  // Bills, their payment and status always belong to the chosen month, also when the list shows the whole year.
  const monthData = wholeYear ? personalMonth(snapshot, viewing, month) : data;
  const bills = cardBills(monthData.expenses, cards);
  async function pickCard(id: string, cardId: string) {
    setBusy(id); setCardError('');
    try { await changeCard({ data: { id, card_id: cardId || null } }); await refresh(); } catch (cause) { setCardError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); } finally { setBusy(''); }
  }
  const paidFor = (cardId: string) => snapshot.card_monthly_payments.find((p) => p.card_id === cardId && p.month === `${month}-01`)?.amount_cents ?? null;
  async function savePayment(cardId: string, amount: number | null) {
    setBusy(`pay-${cardId}`); setCardError('');
    try { await payCard({ data: { household_id: household.id, card_id: cardId, month: `${month}-01`, amount_cents: amount } }); await refresh(); setPaying(null); } catch (cause) { setCardError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); } finally { setBusy(''); }
  }
  async function submitCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget); setBusy('card'); setCardError('');
    try { await addCard({ data: { household_id: household.id, name: String(f.get('name')), due_day: Number(f.get('due')) } }); await refresh(); setShowNewCard(false); } catch (cause) { setCardError(cause instanceof Error ? cause.message : 'Não foi possível criar.'); } finally { setBusy(''); }
  }
  return <>
    <PageHeader eyebrow="Plano de vida mensal" title={isMe ? "Meus gastos pessoais" : `Gastos pessoais de ${viewingName}`} description={`${isMe ? "Só o que é seu" : `Só o que é de ${viewingName}`} em ${wholeYear ? month.slice(0, 4) : monthLabel(`${month}-01`)}. Gastos da casa ficam no Início.`} action={<div className="flex flex-wrap items-end gap-3">{canChoosePerson && <label className="min-w-40">De quem<select value={viewing} onChange={(e) => setPersonId(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}<label className="min-w-40">Mês<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label><label className="flex min-h-11 flex-row items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={wholeYear} onChange={(e) => setWholeYear(e.target.checked)} />Ver o ano todo ({month.slice(0, 4)})</label></div>} />
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card title="Entradas" value={data.income} />
      <Card title="Total de despesas" value={data.total} />
      <Card title="Em parcelas" value={data.installments} />
      <Card title="Restam" value={data.remaining} strong />
    </section>
    <section className="panel mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="panel-title">Faturas de {monthLabel(`${month}-01`)}</h3>{isMe && <Button size="sm" variant="outline" aria-expanded={showNewCard} aria-controls="new-card-form" onClick={() => setShowNewCard(!showNewCard)}><Plus />Novo cartão</Button>}</div>
      {isMe && showNewCard && <form id="new-card-form" onSubmit={submitCard} className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_auto]"><label>Nome do cartão<input name="name" required maxLength={80} placeholder="Ex.: Nubank" /></label><label>Dia do vencimento<input name="due" type="number" min={1} max={31} required defaultValue={10} /></label><Button className="self-end" disabled={busy === 'card'}>Salvar cartão</Button></form>}
      {cardError && <p role="alert" className="mt-3 text-sm text-destructive">{cardError}</p>}
      {bills.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{bills.map((bill) => <article key={bill.id ?? 'none'} className="rounded-lg border p-4"><p className="flex items-center gap-2 text-sm text-muted-foreground"><CreditCard className="size-4" />{bill.name}</p><p className="metric-value mt-2">{money(bill.cents)}</p><p className="mt-1 text-xs text-muted-foreground">{bill.count} gastos{bill.due_day ? `${(() => { const cl = cards.find((c) => c.id === bill.id)?.closing_day; return cl ? ` · vira dia ${cl}` : ''; })()} · vence dia ${bill.due_day}` : ' · escolha o cartão na lista abaixo'}</p>{isMe && bill.id && (() => { const id = bill.id; return editDue === `card-${id}` ? <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void saveCardDue(id, Number(new FormData(e.currentTarget).get('dia'))); }}><label className="min-w-0 flex-1 text-xs">Dia do vencimento<input name="dia" type="number" min={1} max={31} required autoFocus defaultValue={bill.due_day ?? 10} /></label><Button size="sm" disabled={busy === `due-${id}`}>Salvar</Button></form> : <button type="button" className="mt-1 text-xs text-primary underline" aria-label={`Mudar vencimento – ${bill.name}`} onClick={() => setEditDue(`card-${id}`)}>Mudar vencimento</button>; })()}{bill.id && (() => { const id = bill.id; const paid = paidFor(id); const st = billStatus(bill.cents, paid); return <div className="mt-3 border-t pt-3 text-sm">
          <p className={st.status === 'paga' ? 'font-semibold text-success' : st.status === 'parcial' ? 'font-semibold text-warning' : 'text-muted-foreground'}>{st.status === 'paga' ? `Paga · ${money(paid ?? 0)}` : st.status === 'parcial' ? `Pago ${money(paid ?? 0)} · faltam ${money(st.left)}` : 'Fatura em aberto'}</p>
          {!isMe ? null : paying === id ? <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('valor') || ''); try { void savePayment(id, parseMoney(v)); } catch (cause) { setCardError(cause instanceof Error ? cause.message : 'Valor inválido.'); } }}><label className="min-w-0 flex-1 text-xs">Valor pago (R$)<input name="valor" inputMode="decimal" autoFocus required defaultValue={((paid ?? bill.cents) / 100).toFixed(2).replace('.', ',')} /></label><Button size="sm" disabled={busy === `pay-${id}`}>Salvar</Button></form>
          : <div className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant={paid === null ? 'default' : 'outline'} aria-label={`${paid === null ? 'Marcar como paga' : 'Alterar valor'} – ${bill.name}`} onClick={() => setPaying(id)}>{paid === null ? 'Marcar como paga' : 'Alterar valor'}</Button>{paid !== null && <Button size="sm" variant="ghost" aria-label={`Desfazer pagamento – ${bill.name}`} disabled={busy === `pay-${id}`} onClick={() => void savePayment(id, null)}>Desfazer</Button>}</div>}
        </div>; })()}</article>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Cadastre seus cartões para ver a fatura de cada um.</p>}
    </section>
    <div className="mt-6 grid min-w-0 gap-6 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className="panel min-w-0 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4"><h3 className="panel-title">O que é</h3><Button asChild variant="outline" size="sm"><Link to="/lancar"><Plus />Lançar</Link></Button></div>
        <div className="grid gap-3 border-b px-5 py-4 sm:grid-cols-2 xl:grid-cols-4">
          <label>Buscar<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ex.: uber, shopee" /></label>
          <label>Categoria<select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}><option value="">Todas</option>{usedCategories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          <label>Cartão<select value={cardFilter} onChange={(e) => setCardFilter(e.target.value)}><option value="">Todos</option><option value="none">Sem cartão</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Tipo<select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as '' | 'parcelado' | 'avista')}><option value="">Todos</option><option value="parcelado">Parcelados</option><option value="avista">À vista</option></select></label>
          {anyFilter && <p className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2 xl:col-span-4"><span>{filtered.length} gastos · <strong>{money(filteredTotal)}</strong></span><Button type="button" size="sm" variant="ghost" onClick={clearFilters}>Limpar filtros</Button></p>}
        </div>
        {data.expenses.length ? <div className="max-w-full overflow-x-auto" role="region" aria-label="Lista de despesas pessoais" tabIndex={0}><table className="w-full min-w-[680px] [&_th]:px-3 [&_td]:px-3 [&_td:first-child]:max-w-64 [&_td:first-child]:whitespace-normal [&_td:first-child]:break-words"><thead><tr><th>O que é</th>{wholeYear && <th>Data</th>}<th>Categoria</th><th>Parcela</th><th>Vence</th><th>Cartão</th><th className="text-right">Valor</th></tr></thead><tbody>
          {filtered.map((item) => <tr key={item.id} className={item.installment_total > 1 ? 'bg-success/5' : ''}><td className="font-medium">{item.description}</td>{wholeYear && <td>{formatDate(item.date)}</td>}<td>{categories.get(item.category_id) || 'Sem categoria'}</td><td>{item.installment_total > 1 ? `${item.installment_no}/${item.installment_total}` : '—'}</td><td>{!isMe ? (item.card_id ? 'na fatura' : `dia ${Number(item.date.slice(8, 10))}`) : editDue === item.id ? <form className="flex min-w-48 flex-col gap-1" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void saveEntryDue(item.id, Number(f.get('dia')), f.get('serie') === 'on'); }}><span className="flex items-end gap-1"><input aria-label={`Dia de vencimento de ${item.description}`} name="dia" type="number" min={1} max={31} required autoFocus className="w-16" defaultValue={Number(item.date.slice(8, 10))} /><Button size="sm" disabled={busy === `due-${item.id}`}>Salvar</Button><Button size="sm" type="button" variant="ghost" onClick={() => setEditDue(null)}>Cancelar</Button></span><label className="flex items-center gap-1 text-xs font-normal"><input type="checkbox" name="serie" defaultChecked className="w-auto" />{item.installment_total > 1 ? 'Mudar também as próximas parcelas' : 'Mudar também nos próximos meses'}</label></form> : <button type="button" className="text-primary underline" title="Mudar dia de vencimento" aria-label={`Mudar dia de vencimento – ${item.description}`} onClick={() => setEditDue(item.id)}>{item.card_id ? 'na fatura' : `dia ${Number(item.date.slice(8, 10))}`}</button>}</td><td>{!isMe ? (cards.find((c) => c.id === item.card_id)?.name ?? 'Sem cartão') : <select aria-label={`Cartão de ${item.description}`} className="min-w-32" value={item.card_id ?? ''} disabled={busy === item.id} onChange={(e) => void pickCard(item.id, e.target.value)}><option value="">Sem cartão</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</td><td className="text-right font-semibold">{money(item.amount_cents)}</td></tr>)}
        </tbody></table></div> : <EmptyState icon={Wallet} title="Nenhum gasto pessoal neste mês" description="Lance uma despesa como Pessoal para ela aparecer aqui." action={<Button asChild><Link to="/lancar">Lançar gasto</Link></Button>} />}
      </section>
      <section className="panel p-5">
        <h3 className="panel-title">Por categoria</h3>
        {data.categories.length ? <ul className="mt-4 space-y-3">{data.categories.map((c) => <li key={c.name}><button type="button" onClick={() => setCatFilter(catFilter === c.name ? '' : c.name)} className={`block w-full rounded-md p-1 text-left ${catFilter === c.name ? 'bg-accent' : ''}`} aria-pressed={catFilter === c.name}><div className="flex justify-between gap-2 text-sm"><span className="min-w-0 truncate">{c.name}</span><span className="shrink-0 font-semibold">{money(c.cents)}</span></div><div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(4, (c.cents / max) * 100)}%` }} /></div></button></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Sem gastos ainda.</p>}
      </section>
    </div>
  </>;
}
function Card({ title, value, strong = false }: { title: string; value: number; strong?: boolean }) {
  return <article className={`panel p-5 ${strong ? 'border-primary/40' : ''}`}><p className="text-sm text-muted-foreground">{title}</p><p className={`metric-value mt-3 ${value < 0 ? 'text-destructive' : ''}`}>{money(value)}</p></article>;
}

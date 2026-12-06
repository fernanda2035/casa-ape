import { useEffect, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Check, ExternalLink, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { deleteHomeItem, saveHomeItem, setHomeListSaved } from '@/lib/casa.functions';
import { parseMoney } from '@/lib/finance-inputs';
import { money, today, type Row } from '@/lib/casa-types';
import { homeListSummary, itemCost } from '@/lib/home-items';
import { monthsBetween, readContract } from '@/lib/apartment-contract';
import { apartmentPlan } from '@/lib/apartment-calculations';

export const Route = createFileRoute('/_authenticated/_app/lista')({
  head: () => ({ meta: [{ title: 'Lista da casa | Casa & Apê' }, { name: 'description', content: 'Móveis, eletrodomésticos e utilidades para comprar para o apê, por prioridade.' }, { property: 'og:title', content: 'Lista da casa | Casa & Apê' }, { property: 'og:description', content: 'Planeje as compras da casa nova.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Lista,
});

const priorities = { 1: 'Precisa na mudança', 2: 'Primeiros meses', 3: 'Pode esperar' } as const;
type Filter = 'falta' | 'comprados' | 'todos';

// Only http(s) links become clickable; anything else (e.g. javascript:) hides the button.
function safeLink(link: string | null | undefined): string | null {
  const value = link?.trim();
  if (!value || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Cents as the text of a money field: 1234 → "12,34". */
function centsText(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function Lista() {
  const { snapshot, household, apartment, refresh, role } = useCasa();
  const saveSaved = useServerFn(setHomeListSaved);
  const savedCents = household.home_list_saved_cents ?? 0;
  const [savedText, setSavedText] = useState(centsText(savedCents));
  // Follow refresh: when the saved total changes (here or in another session), show the new value.
  useEffect(() => { setSavedText(centsText(savedCents)); }, [savedCents]);
  const [storeFilter, setStoreFilter] = useState('');
  const items = snapshot.home_items;
  const save = useServerFn(saveHomeItem);
  const remove = useServerFn(deleteHomeItem);
  const [upTo, setUpTo] = useState(1);
  const [filter, setFilter] = useState<Filter>('falta');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<Row<'home_items'> | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const contract = readContract(apartmentPlan(snapshot, apartment?.id)?.assumptions);
  const keys = contract?.keys;
  const monthsLeft = keys ? Math.max(1, monthsBetween(today(), keys)) : 0;
  const summary = homeListSummary(items, upTo, monthsLeft, household.home_list_saved_cents ?? 0);
  const stores = [...new Set(items.map((item) => item.store).filter((s): s is string => Boolean(s)))].sort();
  const categories = [...new Set(items.map((item) => item.category))].sort();
  const visible = items
    .filter((item) => filter === 'todos' || (filter === 'comprados' ? item.bought || item.have : !item.bought && !item.have))
    .filter((item) => !category || item.category === category)
    .filter((item) => !storeFilter || item.store === storeFilter)
    .sort((a, b) => a.priority - b.priority || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await action(); await refresh(); setEditing(null); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); } finally { setBusy(false); }
  }
  const base = (item: Row<'home_items'>) => ({ id: item.id, household_id: household.id, name: item.name, category: item.category, priority: item.priority, estimated_cents: item.estimated_cents, have: item.have, bought: item.bought, paid_cents: item.paid_cents, notes: item.notes, link: item.link, store: item.store, quantity: item.quantity });
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget);
    const current = editing && editing !== 'new' ? editing : null;
    await run(() => save({ data: { id: current?.id ?? crypto.randomUUID(), household_id: household.id, name: String(f.get('name')), category: String(f.get('category')) || 'Outros', priority: Number(f.get('priority')), estimated_cents: parseMoney(String(f.get('estimated')) || '0'), have: current?.have ?? false, bought: String(f.get('bought')) === 'on', paid_cents: String(f.get('paid') || '').trim() ? parseMoney(String(f.get('paid'))) : null, notes: String(f.get('notes') || '').trim() || null, link: String(f.get('link') || '').trim() || null, store: String(f.get('store') || '').trim() || null, quantity: Math.max(1, Math.min(99, Number(f.get('quantity')) || 1)) } }));
  }
  const form = (item: Row<'home_items'> | null) => <form onSubmit={submit} className="panel grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr]">
    <label>Item<input name="name" defaultValue={item?.name ?? ''} required maxLength={160} /></label>
    <label>Categoria<input name="category" list="home-categories" defaultValue={item?.category ?? ''} placeholder="Eletro, Cozinha…" /></label>
    <label>Prioridade<select name="priority" defaultValue={item?.priority ?? 2}>{([1, 2, 3] as const).map((p) => <option key={p} value={p}>{p} — {priorities[p]}</option>)}</select></label>
    <label>Valor previsto (R$, cada)<input name="estimated" inputMode="decimal" defaultValue={item ? (item.estimated_cents / 100).toFixed(2).replace('.', ',') : ''} /></label>
    <label>Quantidade<input name="quantity" type="number" min={1} max={99} defaultValue={item?.quantity ?? 1} /></label>
    <label>Onde comprar<input name="store" list="home-stores" defaultValue={item?.store ?? ''} maxLength={120} placeholder="Magalu, Leroy, Shopee…" /></label>
    <label>Link do produto<input name="link" type="url" defaultValue={item?.link ?? ''} maxLength={500} placeholder="https://…" /></label>
    <label className="flex min-h-11 flex-row items-center gap-2 self-end"><input name="bought" type="checkbox" className="size-4" defaultChecked={item?.bought ?? false} />Comprado</label>
    <label>Valor pago (R$)<input name="paid" inputMode="decimal" defaultValue={item?.paid_cents != null ? (item.paid_cents / 100).toFixed(2).replace('.', ',') : ''} placeholder="Se já comprou" /></label>
    <label className="sm:col-span-2">Observação<input name="notes" defaultValue={item?.notes ?? ''} maxLength={300} placeholder="Modelo, cor, medida…" /></label>
    <div className="flex items-end gap-2"><Button disabled={busy}>{busy ? <Spinner /> : <Check />}Salvar</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}><X />Cancelar</Button></div>
  </form>;

  return <>
    <PageHeader eyebrow="Casa nova" title="Lista da casa" description="Móveis, eletros e utilidades para ir planejando antes das chaves." />
    <datalist id="home-stores">{stores.map((s) => <option key={s} value={s} />)}</datalist>
    <datalist id="home-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
    <section className="grid gap-4 sm:grid-cols-4">
      {([1, 2, 3] as const).map((p) => <article key={p} className="panel p-4"><p className="text-xs text-muted-foreground">Prioridade {p} · {priorities[p]}</p><p className="metric-value mt-1">{money(summary.byPriority[p - 1] ?? 0)}</p></article>)}
      <article className="panel p-4"><p className="text-xs text-muted-foreground">Total que falta comprar</p><p className="metric-value mt-1">{money(summary.total)}</p><p className="mt-1 text-xs text-muted-foreground">{money(summary.spent)} já gastos</p></article>
    </section>
    <section className="panel mt-4 p-4" aria-label="Quanto já juntei">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-muted-foreground">Já juntei para a lista</p><p className="metric-value mt-1 text-success">{money(summary.saved)}</p><p className="text-xs text-muted-foreground">{summary.missing ? `Faltam ${money(summary.missing)} para a meta de ${money(summary.goal)}` : 'Meta coberta!'}</p></div>
      {role === 'owner' && <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(() => saveSaved({ data: { household_id: household.id, cents: parseMoney(savedText || '0') } })); }}><label className="w-40">Atualizar total (R$)<input inputMode="decimal" value={savedText} onChange={(event) => setSavedText(event.target.value)} /></label><Button size="sm" disabled={busy}><Save />Salvar</Button></form>}</div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Quanto da meta já foi juntado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(summary.savedPct * 100)}><div className="h-full rounded-full bg-success" style={{ width: `${summary.savedPct * 100}%` }} /></div>
    </section>
    <section className="panel mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <label className="flex-row items-center gap-2">Guardar para os itens até a prioridade<select value={upTo} onChange={(event) => setUpTo(Number(event.target.value))} className="w-auto">{[1, 2, 3].map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
      <p className="text-sm">Meta <strong>{money(summary.goal)}</strong> · falta juntar <strong>{money(summary.missing)}</strong> · guardar <strong className="text-primary">{money(summary.perMonth)}/mês</strong> {keys ? `por ${monthsLeft} meses até as chaves` : '(defina a entrega das chaves no Apê)'}</p>
    </section>
    <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filtros da lista">
      {(['falta', 'comprados', 'todos'] as const).map((f) => <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'falta' ? 'Falta comprar' : f === 'comprados' ? 'Comprados / já tenho' : 'Todos'}</Button>)}
      <select aria-label="Categoria" value={category} onChange={(event) => setCategory(event.target.value)} className="w-auto"><option value="">Todas as categorias</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      {stores.length > 0 && <select aria-label="Loja" value={storeFilter} onChange={(event) => setStoreFilter(event.target.value)} className="w-auto"><option value="">Todas as lojas</option>{stores.map((s) => <option key={s} value={s}>{s}</option>)}</select>}
      <Button size="sm" variant="outline" className="ml-auto" aria-expanded={editing === 'new'} aria-controls="new-home-item" onClick={() => setEditing(editing === 'new' ? null : 'new')}><Plus />Adicionar item</Button>
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {editing === 'new' && <div id="new-home-item" className="mt-3">{form(null)}</div>}
    <ul className="mt-4 divide-y rounded-lg border">{visible.map((item) => editing !== 'new' && editing?.id === item.id ? <li key={item.id} className="p-2">{form(item)}</li> :
      <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 sm:flex">
        <div className="min-w-0 sm:flex-1"><p className={`truncate font-medium ${item.bought || item.have ? 'text-muted-foreground line-through' : ''}`}>{item.name}</p><p className="text-xs text-muted-foreground">{item.quantity > 1 ? `${item.quantity}× · ` : ''}{item.category} · prioridade {item.priority}{item.store ? ` · ${item.store}` : ''}{item.notes ? ` · ${item.notes}` : ''}</p>{safeLink(item.link) && <a href={safeLink(item.link)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline">Ver produto<ExternalLink className="size-3" /></a>}</div>
        <span className="shrink-0 tabular-nums">{money(item.bought && item.paid_cents !== null ? item.paid_cents : itemCost(item))}{!item.estimated_cents && !item.bought ? <span className="block text-xs text-warning">sem valor previsto</span> : null}</span>
        <div className="col-span-2 flex shrink-0 flex-wrap gap-1">
          <Button size="sm" variant={item.bought ? 'default' : 'outline'} aria-pressed={item.bought} aria-label={`Comprado – ${item.name}`} disabled={busy} onClick={() => run(() => save({ data: { ...base(item), bought: !item.bought, paid_cents: item.bought ? null : item.paid_cents } }))}>{item.bought ? 'Comprado' : 'Marcar comprado'}</Button>
          <Button size="sm" variant={item.have ? 'default' : 'ghost'} aria-pressed={item.have} aria-label={`Já tenho – ${item.name}`} disabled={busy} onClick={() => run(() => save({ data: { ...base(item), have: !item.have } }))}>Já tenho</Button>
          <Button size="icon" variant="ghost" aria-label={`Editar – ${item.name}`} onClick={() => setEditing(item)}><Pencil /></Button>
          <Button size="icon" variant="ghost" aria-label={`Remover – ${item.name}`} disabled={busy} onClick={() => { if (confirm(`Remover ${item.name}?`)) void run(() => remove({ data: { id: item.id } })); }}><Trash2 /></Button>
        </div>
      </li>)}
      {!visible.length && <li className="p-6 text-center text-sm text-muted-foreground">Nada aqui por enquanto.</li>}
    </ul>
  </>;
}

import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Check, LoaderCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCasa } from './app-shell';
import { Button } from './ui/button';
import { removeApartmentItem, saveCommitment, saveSeries } from '@/lib/casa.functions';
import { commitmentSchema, parseMoney, seriesSchema } from '@/lib/finance-inputs';
import { addMonths } from '@/lib/casa-calculations';
import { money, monthLabel, today, type Row } from '@/lib/casa-types';
import { AdvancePayment, PaymentHistory } from './financial-actions';
import { apartmentPayments } from '@/lib/apartment-calculations';

const labels = { sinal: 'Sinal', entrada: 'Entrada', avaliacao: 'Avaliação', custas: 'Documentação', intermediaria: 'Intermediária', chaves: 'Chaves' } as const;
const phaseLabels = { pre_key: 'Antes das chaves', post_key: 'Após as chaves', mensal: 'Mensais' } as const;

export function ApartmentPayments() {
  const { snapshot, household, apartment, role, refresh } = useCasa();
  const apartmentId = apartment?.id ?? '';
  const saveOne = useServerFn(saveCommitment);
  const saveMany = useServerFn(saveSeries);
  const removeItem = useServerFn(removeApartmentItem);
  const [editing, setEditing] = useState<Row<'property_commitments'> | null>(null);
  const [editingSeries, setEditingSeries] = useState<Row<'property_series'> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function perform(action: () => Promise<unknown>, text: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); await refresh(); setMessage(text); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  async function submitOne(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
    await perform(async () => {
      const data = commitmentSchema.parse({ id: editing?.id ?? crypto.randomUUID(), household_id: household.id, apartment_id: apartmentId, name: fields.get('name'), kind: fields.get('kind'), amount_cents: parseMoney(String(fields.get('amount'))), original_date: fields.get('date'), paid: fields.get('paid') === 'on', counts_in_goal: fields.get('goal') === 'on' });
      await saveOne({ data }); setEditing(null); form.reset();
    }, 'Pagamento salvo.');
  }
  async function submitMany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
    await perform(async () => {
      const data = seriesSchema.parse({ id: editingSeries?.id ?? crypto.randomUUID(), household_id: household.id, apartment_id: apartmentId, name: fields.get('name'), kind: fields.get('kind'), monthly_cents: parseMoney(String(fields.get('amount'))), qty: Number(fields.get('qty')), start_original: `${fields.get('month')}-01`, paid: fields.get('paid') === 'on', counts_in_goal: fields.get('goal') === 'on', corrected: editingSeries?.corrected ?? false });
      await saveMany({ data }); setEditingSeries(null); form.reset();
    }, 'Parcelas salvas.');
  }
  const onePayload = (item: Row<'property_commitments'>) => commitmentSchema.parse(item);
  const manyPayload = (item: Row<'property_series'>) => seriesSchema.parse({ ...item, kind: item.kind in phaseLabels ? item.kind : 'mensal' });
  const deleteItem = (table: 'property_commitments' | 'property_series', id: string) => {
    if (window.confirm('Excluir este pagamento e suas parcelas?')) void perform(() => removeItem({ data: { table, id } }), 'Pagamento excluído.');
  };
  return <>
    <section className="mt-8 border-t pt-6"><h2 className="text-lg font-semibold">Entrada e documentação</h2>
      {role === 'owner' && <form key={editing?.id ?? 'new'} onSubmit={submitOne} className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label>Nome do pagamento<input name="name" required maxLength={160} defaultValue={editing?.name ?? ''} placeholder="Entrada, cartório…" /></label>
        <label>Tipo<select name="kind" defaultValue={editing?.kind ?? 'entrada'}>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Valor do pagamento (R$)<input name="amount" inputMode="decimal" required defaultValue={editing ? (editing.amount_cents / 100).toFixed(2).replace('.', ',') : ''} placeholder="0,00" /></label>
        <label>Data do pagamento<input name="date" type="date" required defaultValue={editing?.original_date ?? today()} /></label>
        <div className="flex flex-wrap items-center gap-5 sm:col-span-2"><label className="!flex items-center gap-2"><input name="goal" type="checkbox" defaultChecked={editing?.counts_in_goal ?? true} />Conta na meta</label><label className="!flex items-center gap-2"><input name="paid" type="checkbox" defaultChecked={editing?.paid ?? false} />Já pago</label></div>
        <div className="flex gap-2 sm:col-span-2 xl:justify-end"><Button disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <Plus />}{editing ? 'Salvar pagamento' : 'Adicionar pagamento'}</Button>{editing && <Button type="button" variant="ghost" aria-label="Cancelar edição do pagamento" onClick={() => setEditing(null)}><X /></Button>}</div>
      </form>}
      <div className="mt-5 divide-y">{snapshot.property_commitments.length === 0 && <p className="py-4 text-sm text-muted-foreground">Nenhum pagamento cadastrado.</p>}{snapshot.property_commitments.map((item) => <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]"><div className="min-w-0 flex-1"><p className={`break-words font-medium ${item.paid ? 'text-muted-foreground line-through' : ''}`}>{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.original_date.split('-').reverse().join('/')} · {labels[item.kind as keyof typeof labels] ?? item.kind}{item.paid ? ' · Pago' : ''}</p></div><strong className="text-sm">{money(item.amount_cents)}</strong>{role === 'owner' && <div className="col-span-2 flex justify-end sm:col-span-1"><Button type="button" variant="ghost" size="icon" title={item.paid ? 'Marcar como pendente' : 'Marcar como pago'} aria-label={`${item.paid ? 'Desmarcar pagamento de' : 'Marcar pago'} ${item.name}`} disabled={busy} onClick={() => void perform(() => saveOne({ data: { ...onePayload(item), paid: !item.paid } }), 'Pagamento atualizado.')}><Check className={item.paid ? 'text-success' : 'text-muted-foreground'} /></Button><Button type="button" variant="ghost" size="icon" title="Editar pagamento" aria-label={`Editar ${item.name}`} onClick={() => setEditing(item)}><Pencil /></Button><Button type="button" variant="ghost" size="icon" title="Excluir pagamento" aria-label={`Excluir ${item.name}`} onClick={() => deleteItem('property_commitments', item.id)} disabled={busy}><Trash2 /></Button></div>}</div>)}</div>
    </section>
    <section className="mt-8 border-t pt-6"><h2 className="text-lg font-semibold">Parcelas antes e após as chaves</h2>
      {role === 'owner' && <form key={editingSeries?.id ?? 'new-series'} onSubmit={submitMany} className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <label>Nome das parcelas<input name="name" required maxLength={160} defaultValue={editingSeries?.name ?? ''} placeholder="Parcelas da construtora…" /></label>
        <label>Período<select name="kind" defaultValue={editingSeries?.kind ?? 'pre_key'}>{Object.entries(phaseLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Valor de cada parcela (R$)<input name="amount" inputMode="decimal" required defaultValue={editingSeries ? (editingSeries.monthly_cents / 100).toFixed(2).replace('.', ',') : ''} placeholder="0,00" /></label>
        <label>Quantidade de parcelas<input name="qty" type="number" inputMode="numeric" min={1} max={600} required defaultValue={editingSeries?.qty ?? 1} /></label>
        <label>Mês da primeira parcela<input name="month" type="month" required defaultValue={editingSeries?.start_original.slice(0, 7) ?? today().slice(0, 7)} /></label>
        <div className="flex flex-wrap items-center gap-4"><label className="!flex items-center gap-2"><input type="checkbox" name="goal" defaultChecked={editingSeries?.counts_in_goal ?? true} />Conta na meta</label><label className="!flex items-center gap-2"><input type="checkbox" name="paid" defaultChecked={editingSeries?.paid ?? false} />Todas pagas</label></div>
        <div className="flex gap-2 sm:col-span-2 xl:col-span-3"><Button disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <Plus />}{editingSeries ? 'Salvar parcelas' : 'Adicionar parcelas'}</Button>{editingSeries && <Button type="button" variant="ghost" aria-label="Cancelar edição das parcelas" onClick={() => setEditingSeries(null)}><X /></Button>}</div>
      </form>}
      <div className="mt-5 divide-y">{snapshot.property_series.length === 0 && <p className="py-4 text-sm text-muted-foreground">Nenhuma parcela cadastrada.</p>}{snapshot.property_series.map((item) => <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]"><div className="min-w-0 flex-1"><p className={`break-words font-medium ${item.paid ? 'text-muted-foreground line-through' : ''}`}>{item.name}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{phaseLabels[item.kind as keyof typeof phaseLabels] ?? item.kind} · {item.qty}x · {monthLabel(item.start_original)} a {monthLabel(addMonths(item.start_original, item.qty - 1))}{item.paid ? ' · Pagas' : ''}</p></div><div className="text-right"><strong className="text-sm">{money(item.monthly_cents)} / mês</strong><p className="mt-1 text-xs text-muted-foreground">{money(item.monthly_cents * item.qty)} base total</p></div>{role === 'owner' && <div className="col-span-2 flex justify-end sm:col-span-1"><Button type="button" variant="ghost" size="icon" title={item.paid ? 'Marcar como pendentes' : 'Marcar todas como pagas'} aria-label={`${item.paid ? 'Desmarcar parcelas de' : 'Marcar pagas'} ${item.name}`} disabled={busy} onClick={() => void perform(() => saveMany({ data: { ...manyPayload(item), paid: !item.paid } }), 'Parcelas atualizadas.')}><Check className={item.paid ? 'text-success' : 'text-muted-foreground'} /></Button><Button type="button" variant="ghost" size="icon" title="Editar parcelas" aria-label={`Editar ${item.name}`} onClick={() => setEditingSeries(item)}><Pencil /></Button><Button type="button" variant="ghost" size="icon" title="Excluir parcelas" aria-label={`Excluir ${item.name}`} onClick={() => deleteItem('property_series', item.id)} disabled={busy}><Trash2 /></Button></div>}</div>)}</div>
    </section>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}{message && <p role="status" className="mt-4 text-sm text-success">{message}</p>}
    <section className="mt-8 border-t pt-6"><details><summary className="min-h-11 cursor-pointer text-lg font-semibold">Parcelas e valores pendentes</summary><div className="mt-4 divide-y">{apartmentPayments(snapshot, apartment?.id ?? null).map((item) => <div key={`${item.target}:${item.id}:${item.installment_no}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-4"><div className="min-w-0"><p className="break-words font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.date.split('-').reverse().join('/')}</p></div><strong className="shrink-0 text-sm">{money(item.amount_cents)}</strong>{role === 'owner' && <div className="col-span-2 flex justify-end"><AdvancePayment target={{ target: item.target, target_id: item.id, installment_no: item.installment_no }} name={item.name} remaining={item.amount_cents} /></div>}</div>)}{apartmentPayments(snapshot).length === 0 && <p className="py-4 text-sm text-muted-foreground">Nenhum pagamento pendente.</p>}</div></details></section>
    <PaymentHistory apartment />
  </>;
}
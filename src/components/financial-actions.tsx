import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Banknote, CircleStop, Pencil, Save, Undo2 } from 'lucide-react';
import { useCasa } from './app-shell';
import { workspaceAreas } from '@/lib/workspace';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { deleteFinancialPlan, editFinancialPlan, editTransaction, recordPayment, undoPayment } from '@/lib/payments.functions';
import { PLAN_END_WARNING } from '@/lib/payment-inputs';
import { parseMoney } from '@/lib/finance-inputs';
import { money, today, type Row } from '@/lib/casa-types';
import { transactionRemaining, type PaymentTarget } from '@/lib/payment-calculations';

const valueText = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export function TransactionEdit({ item }: { item: Row<'transactions'> }) {
  const { snapshot, refresh, household } = useCasa();
  // Like Lançar: "Casa" only when the house area is on (an entry already in the house keeps it).
  const houseScope = workspaceAreas(household).house;
  const save = useServerFn(editTransaction);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const kind = snapshot.categories.find((category) => category.id === item.category_id)?.kind;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try {
      await save({ data: { id: item.id, description: String(form.get('description')), amount_cents: parseMoney(String(form.get('amount'))), category_id: String(form.get('category')), date: String(form.get('date')), scope: form.get('scope') === 'house' ? 'house' : 'personal' } });
      await refresh(); setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); setError(''); } }}>
    <Button variant="ghost" size="icon" title="Editar lançamento" aria-label={`Editar ${item.description}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Pencil /></Button>
    <DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Editar lançamento</DialogTitle><DialogDescription>{item.description}{item.installment_total > 1 ? ` · Parcela ${item.installment_no}/${item.installment_total}` : ''}</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <label>Nome<input name="description" required maxLength={200} defaultValue={item.description} /></label>
        <label>Valor deste lançamento (R$)<input name="amount" inputMode="decimal" required defaultValue={valueText(item.amount_cents)} /></label>
        <label>Categoria<select name="category" defaultValue={item.category_id}>{snapshot.categories.filter((category) => category.kind === kind).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Data<input name="date" type="date" required defaultValue={item.date} /></label>
        <label>Escopo<select name="scope" defaultValue={item.scope}><option value="personal">Pessoal</option>{(houseScope || item.scope === 'house') && <option value="house">Casa</option>}</select></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy}>{busy ? <Spinner /> : <Save />}Salvar alterações</Button>
      </form>
    </DialogContent>
  </Dialog>;
}

/** Ends a plan through delete_financial_plan (never a direct delete): future unpaid installments go, history stays. */
export function PlanEnd({ item }: { item: Row<'plans'> }) {
  const { refresh } = useCasa();
  const end = useServerFn(deleteFinancialPlan);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    if (!window.confirm(PLAN_END_WARNING)) return;
    setBusy(true); setError('');
    try { await end({ data: { id: item.id } }); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível encerrar o plano.'); }
    finally { setBusy(false); }
  }
  return <>
    <Button variant="ghost" size="icon" title="Encerrar plano" aria-label={`Encerrar plano ${item.name}`} disabled={busy} onClick={() => void run()}>{busy ? <Spinner /> : <CircleStop />}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </>;
}

export function PlanEdit({ item }: { item: Row<'plans'> }) {
  const { snapshot, refresh } = useCasa();
  const save = useServerFn(editFinancialPlan);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try {
      const qty = String(form.get('qty')).trim();
      await save({ data: { id: item.id, name: String(form.get('name')), amount_cents: parseMoney(String(form.get('amount'))), category_id: String(form.get('category')), qty: qty ? Number(qty) : null, start_month: `${form.get('month')}-01` } });
      await refresh(); setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); setError(''); } }}>
    <Button variant="ghost" size="icon" title="Editar plano" aria-label={`Editar plano ${item.name}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Pencil /></Button>
    <DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Editar plano</DialogTitle><DialogDescription>{item.name}</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <label>Nome<input name="name" required maxLength={160} defaultValue={item.name} /></label>
        <label>Valor de cada parcela futura (R$)<input name="amount" inputMode="decimal" required defaultValue={valueText(item.amount_cents)} /></label>
        <label>Categoria<select name="category" defaultValue={item.category_id}>{snapshot.categories.filter((category) => category.kind === 'expense').map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Quantidade de parcelas<input name="qty" type="number" min={1} max={600} defaultValue={item.qty ?? ''} placeholder="Recorrente sem fim" /></label>
        <label>Mês inicial<input name="month" type="month" required defaultValue={item.start_month.slice(0, 7)} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy}>{busy ? <Spinner /> : <Save />}Salvar plano</Button>
      </form>
    </DialogContent>
  </Dialog>;
}

export function AdvancePayment({ target, name, remaining }: { target: PaymentTarget; name: string; remaining: number }) {
  const { refresh } = useCasa();
  const save = useServerFn(recordPayment);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestId, setRequestId] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try {
      await save({ data: { ...target, installment_no: target.installment_no ?? 1, id: requestId, amount_cents: parseMoney(String(form.get('amount'))), payment_date: String(form.get('date')) } });
      await refresh(); setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível registrar o pagamento.'); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); setError(''); } }}>
    <Button type="button" variant="outline" size="sm" disabled={remaining <= 0} aria-label={`Antecipar ${name}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setRequestId(crypto.randomUUID()); setOpen(true); }}><Banknote />Antecipar</Button>
    <DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Registrar pagamento</DialogTitle><DialogDescription>{name}</DialogDescription></DialogHeader>
      <p className="text-sm">Saldo restante <strong>{money(remaining)}</strong></p>
      <form onSubmit={submit} className="grid gap-4">
        <label>Valor pago agora (R$)<input name="amount" inputMode="decimal" required defaultValue={valueText(remaining)} /></label>
        <label>Data do pagamento<input name="date" type="date" required max={today()} defaultValue={today()} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy}>{busy ? <Spinner /> : <Banknote />}Confirmar pagamento</Button>
      </form>
    </DialogContent>
  </Dialog>;
}

export function PaymentHistory({ apartment = false }: { apartment?: boolean }) {
  const { snapshot, refresh, role, userId } = useCasa();
  const undo = useServerFn(undoPayment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const payments = snapshot.financial_payments.filter((item) => apartment ? item.transaction_id === null : item.transaction_id !== null).sort((a, b) => b.payment_date.localeCompare(a.payment_date));
  async function remove(id: string) {
    if (!window.confirm('Desfazer este pagamento e devolver o valor ao saldo pendente?')) return;
    setBusy(true); setError('');
    try { await undo({ data: { id } }); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível desfazer.'); }
    finally { setBusy(false); }
  }
  if (!payments.length) return null;
  return <section className="mt-8 border-t pt-6"><h2 className="text-lg font-semibold">Histórico de pagamentos</h2><div className="mt-4 divide-y">{payments.map((item) => {
    const transaction = snapshot.transactions.find((entry) => entry.id === item.transaction_id);
    const name = transaction?.description ?? snapshot.property_commitments.find((entry) => entry.id === item.commitment_id)?.name ?? snapshot.property_series.find((entry) => entry.id === item.series_id)?.name ?? 'Pagamento';
    const allowed = apartment ? role === 'owner' : item.created_by === userId && (transaction?.created_by === userId || transaction?.scope === 'house');
    return <div key={item.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="break-words font-medium">{name}{item.series_id ? ` · Parcela ${item.installment_no}` : ''}</p><p className="text-xs text-muted-foreground">{item.payment_date.split('-').reverse().join('/')}</p></div><strong className="shrink-0 text-sm text-success">{money(item.amount_cents)}</strong>{allowed && <Button variant="ghost" size="icon" title="Desfazer pagamento" aria-label={`Desfazer pagamento de ${name}`} disabled={busy} onClick={() => void remove(item.id)}><Undo2 /></Button>}</div>;
  })}</div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</section>;
}

export function TransactionAdvance({ item }: { item: Row<'transactions'> }) {
  const { snapshot } = useCasa();
  return <AdvancePayment target={{ target: 'transaction', target_id: item.id }} name={`${item.description}${item.installment_total > 1 ? ` · ${item.installment_no}/${item.installment_total}` : ''}`} remaining={transactionRemaining(snapshot, item)} />;
}
import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCasa } from './app-shell';
import { Button } from './ui/button';
import { archiveApartment, createApartment, deleteApartment, renameApartment } from '@/lib/casa.functions';
import { apartmentNameSchema } from '@/lib/finance-inputs';
import { ARCHIVE_APARTMENT_WARNING, DELETE_APARTMENT_WARNING, archivedApartments } from '@/lib/apartments';

/** "Mostrando: <nome>" — only when the household has more than one apartment plan. */
export function ApartmentSwitcher({ onSelect }: { onSelect?: (id: string) => void }) {
  const { apartments, apartment, selectApartment } = useCasa();
  if (apartments.length < 2 || !apartment) return null;
  return <label className="!flex max-w-md items-center gap-2 text-sm font-medium">
    <span className="shrink-0">Mostrando:</span>
    <select aria-label="Planejamento do apê" value={apartment.id} onChange={(event) => { selectApartment(event.target.value); onSelect?.(event.target.value); }}>
      {apartments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </label>;
}

/** Owner-only: new plan (empty contract), rename, archive and delete. `onOpen` shows a plan by id, or the default one with null. */
export function ApartmentManager({ onOpen }: { onOpen: (id: string | null) => void }) {
  const { household, role, apartment, refresh } = useCasa();
  const create = useServerFn(createApartment);
  const rename = useServerFn(renameApartment);
  const remove = useServerFn(deleteApartment);
  const archive = useServerFn(archiveApartment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (role !== 'owner') return null;
  const askName = (current = '') => {
    const typed = window.prompt('Nome do planejamento (até 80 caracteres)', current);
    if (typed === null) return null;
    const parsed = apartmentNameSchema.safeParse(typed);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Nome inválido.'); return null; }
    return parsed.data;
  };
  async function run(action: () => Promise<string | null | undefined>) {
    setBusy(true); setError('');
    try { const next = await action(); await refresh(); if (next !== undefined) onOpen(next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  function add() {
    const name = askName();
    if (name) void run(() => create({ data: { household_id: household.id, name } }));
  }
  function edit() {
    if (!apartment) return;
    const name = askName(apartment.name);
    if (name && name !== apartment.name) void run(async () => { await rename({ data: { id: apartment.id, name } }); return undefined; });
  }
  function store() {
    if (!apartment || !window.confirm(ARCHIVE_APARTMENT_WARNING)) return;
    void run(async () => { await archive({ data: { id: apartment.id, archived: true } }); return null; });
  }
  function drop() {
    if (!apartment || !window.confirm(DELETE_APARTMENT_WARNING)) return;
    void run(async () => { await remove({ data: { id: apartment.id } }); return null; });
  }
  return <div className="flex flex-wrap items-center gap-2">
    <Button size="sm" disabled={busy} onClick={add}>{busy ? <Spinner /> : <Plus />}Novo planejamento</Button>
    {apartment && <Button size="sm" variant="outline" disabled={busy} onClick={edit}><Pencil />Renomear</Button>}
    {apartment && <Button size="sm" variant="outline" disabled={busy} onClick={store}><Archive />Arquivar</Button>}
    {apartment && <Button size="sm" variant="outline" disabled={busy} onClick={drop}><Trash2 />Excluir</Button>}
    {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
  </div>;
}

/** Archived apartment plans of the household; the owner can restore each one to the selector. */
export function ArchivedApartments() {
  const { snapshot, household, role, refresh, selectApartment } = useCasa();
  const archive = useServerFn(archiveApartment);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState('');
  const archived = archivedApartments(snapshot, household.id);
  if (!archived.length) return null;
  async function restore(id: string) {
    setRestoring(id); setError('');
    try { await archive({ data: { id, archived: false } }); await refresh(); selectApartment(id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível restaurar.'); }
    finally { setRestoring(null); }
  }
  return <section className="mt-4 min-w-0 rounded-lg border bg-card p-5" aria-labelledby="archived-apartments-title">
    <h3 id="archived-apartments-title" className="text-base font-semibold">Apês arquivados</h3>
    <p className="mt-1 text-sm text-muted-foreground">Não aparecem no seletor, mas os pagamentos já registrados continuam contando no saldo.</p>
    <ul className="mt-3 divide-y">{archived.map((item) => <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
      <span className="min-w-0 break-words text-sm font-medium">{item.name}</span>
      {role === 'owner' && <Button size="sm" variant="outline" aria-label={`Restaurar – ${item.name}`} disabled={restoring !== null} onClick={() => void restore(item.id)}>{restoring === item.id ? <Spinner label="Restaurando…" /> : <ArchiveRestore />}Restaurar</Button>}
    </li>)}</ul>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </section>;
}

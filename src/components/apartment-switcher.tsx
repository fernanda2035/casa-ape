import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useCasa } from './app-shell';
import { Button } from './ui/button';
import { createApartment, deleteApartment, renameApartment } from '@/lib/casa.functions';
import { apartmentNameSchema } from '@/lib/finance-inputs';
import { DELETE_APARTMENT_WARNING } from '@/lib/apartments';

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

/** Owner-only: new plan (empty contract), rename and delete. `onOpen` shows a plan by id, or the default one with null. */
export function ApartmentManager({ onOpen }: { onOpen: (id: string | null) => void }) {
  const { household, role, apartment, refresh } = useCasa();
  const create = useServerFn(createApartment);
  const rename = useServerFn(renameApartment);
  const remove = useServerFn(deleteApartment);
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
  function drop() {
    if (!apartment || !window.confirm(DELETE_APARTMENT_WARNING)) return;
    void run(async () => { await remove({ data: { id: apartment.id } }); return null; });
  }
  return <div className="flex flex-wrap items-center gap-2">
    <Button size="sm" disabled={busy} onClick={add}>{busy ? <Spinner /> : <Plus />}Novo planejamento</Button>
    {apartment && <Button size="sm" variant="outline" disabled={busy} onClick={edit}><Pencil />Renomear</Button>}
    {apartment && <Button size="sm" variant="outline" disabled={busy} onClick={drop}><Trash2 />Excluir</Button>}
    {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
  </div>;
}

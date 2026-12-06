import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Save } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { createInvestmentProject, editInvestmentProject } from '@/lib/workspace.functions';
import { projectKinds, projectKindLabels } from '@/lib/workspace';
import { parseMoney } from '@/lib/finance-inputs';
import type { Row } from '@/lib/casa-types';

export function InvestmentProjectForm({ project, onDone }: { project?: Row<'investment_projects'>; onDone: (id: string) => void }) {
  const { household, refresh } = useCasa();
  const create = useServerFn(createInvestmentProject);
  const edit = useServerFn(editInvestmentProject);
  const [name, setName] = useState(project?.name ?? '');
  const [kind, setKind] = useState<typeof projectKinds[number]>(projectKinds.find(k => k === project?.kind) ?? 'both');
  const [target, setTarget] = useState(project?.target_cents ? (project.target_cents / 100).toFixed(2).replace('.', ',') : '');
  const [date, setDate] = useState(project?.target_date ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const data = { household_id: household.id, name, kind, target_cents: target.trim() ? parseMoney(target) : 0, target_date: date || null };
      const id = project ? await edit({ data: { ...data, id: project.id } }) : await create({ data });
      await refresh(); onDone(id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid min-w-0 gap-4 sm:grid-cols-2">
    <label className="min-w-0 sm:col-span-2">Nome<input value={name} onChange={e => setName(e.target.value)} maxLength={100} required /></label>
    <label className="min-w-0 sm:col-span-2">Tipo<select value={kind} onChange={e => { const value = projectKinds.find(k => k === e.target.value); if (value) setKind(value); }}>{projectKinds.map(k => <option key={k} value={k}>{projectKindLabels[k]}</option>)}</select></label>
    <label className="min-w-0">Meta (R$, opcional)<input inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} placeholder="0,00" /></label>
    <label className="min-w-0">Prazo (opcional)<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <Button disabled={busy} className="sm:col-span-2">{busy ? <Spinner /> : <Save />}{project ? 'Salvar projeto' : 'Criar investimento'}</Button>
  </form>;
}
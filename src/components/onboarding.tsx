import { useEffect, useState } from 'react';
import { Home, KeyRound, LoaderCircle, Mail, Wallet } from 'lucide-react';
import { acceptInvite } from '@/lib/casa.functions';
import { createWorkspace } from '@/lib/workspace.functions';
import { useServerFn } from '@tanstack/react-start';
import { Checkbox } from '@/components/ui/checkbox';
import { projectKindLabels, projectKinds } from '@/lib/workspace';
import { Button } from '@/components/ui/button';

export function Onboarding({ onDone }: { onDone: () => Promise<unknown> }) {
  const [mode, setMode] = useState<'personal' | 'create' | 'invite'>('personal');
  const create = useServerFn(createWorkspace);
  const join = useServerFn(acceptInvite);
  const [house, setHouse] = useState(true);
  const [apartment, setApartment] = useState(false);
  const [investment, setInvestment] = useState(false);
  const [investmentName, setInvestmentName] = useState('');
  const [investmentKind, setInvestmentKind] = useState<typeof projectKinds[number]>('both');
  const [name, setName] = useState('Minha casa');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const invite = sessionStorage.getItem('casa_invite');
    if (invite) { setToken(invite); setMode('invite'); }
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (mode !== 'invite') {
        if (mode === 'create' && !house && !apartment && !investment) throw new Error('Escolha um projeto ou comece só com o pessoal.');
        await create({ data: { name: mode === 'create' && house ? name : 'Meu pessoal', house: mode === 'create' && house, apartment: mode === 'create' && apartment, ...(mode === 'create' && investment ? { investment_name: investmentName } : {}), investment_kind: investmentKind } });
      }
      else {
        await join({ data: { token: token.trim() } });
        sessionStorage.removeItem('casa_invite');
      }
      await onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível continuar. Confira os dados e tente novamente.');
    } finally { setBusy(false); }
  }

  return <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-10">
    <section className="panel w-full p-6 sm:p-8">
      <div className="empty-icon mb-5"><Wallet className="size-5" /></div>
      <p className="eyebrow">Casa & Apê</p>
      <h1 className="mt-2 text-2xl font-semibold">Por onde você quer começar?</h1>
      <div className="mt-6 grid gap-2" role="tablist" aria-label="Como começar">
        {([{ key: 'personal', label: 'Só meu pessoal' }, { key: 'create', label: 'Pessoal + projetos' }, { key: 'invite', label: 'Tenho convite de uma casa' }] as const).map(item => <Button key={item.key} type="button" role="tab" aria-selected={mode === item.key} variant={mode === item.key ? 'default' : 'outline'} onClick={() => { setMode(item.key); setError(''); }}>{item.label}</Button>)}
      </div>
      <form onSubmit={submit} className="mt-6 space-y-5">
        {mode === 'create' ? <>
          <fieldset className="space-y-3"><legend className="mb-3 text-sm font-medium">Projetos para começar agora</legend>
            <label className="flex min-h-11 flex-row items-center gap-3"><Checkbox checked={house} onCheckedChange={v => setHouse(v === true)} />Casa</label>
            <label className="flex min-h-11 flex-row items-center gap-3"><Checkbox checked={apartment} onCheckedChange={v => setApartment(v === true)} />Apê</label>
            <label className="flex min-h-11 flex-row items-center gap-3"><Checkbox checked={investment} onCheckedChange={v => setInvestment(v === true)} />Outro investimento</label>
          </fieldset>
          {house && <label>Nome da casa<input value={name} onChange={(event) => setName(event.target.value)} minLength={1} maxLength={100} required /></label>}
          {investment && <><label>Nome do investimento<input value={investmentName} onChange={e => setInvestmentName(e.target.value)} maxLength={100} required /></label><label>Tipo<select value={investmentKind} onChange={e => { const kind = projectKinds.find(k => k === e.target.value); if (kind) setInvestmentKind(kind); }}>{projectKinds.map(k => <option key={k} value={k}>{projectKindLabels[k]}</option>)}</select></label></>}
        </> : mode === 'invite' ? <>
          <label>Código do convite<input value={token} onChange={(event) => setToken(event.target.value)} required placeholder="Ex.: ABCDE-23456" autoComplete="off" /></label>
          <p className="flex gap-2 text-xs leading-5 text-muted-foreground"><Mail className="mt-0.5 size-4 shrink-0" />Peça o código para a pessoa responsável pela casa. Cada código vale por 7 dias e para uma pessoa.</p>
        </> : null}
        {error && <p role="alert" className="rounded-md bg-rose-soft p-3 text-sm text-destructive">{error}</p>}
        <Button className="w-full" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : mode === 'invite' ? <KeyRound /> : mode === 'create' ? <Home /> : <Wallet />}{mode === 'personal' ? 'Começar com meu pessoal' : mode === 'create' ? 'Criar pessoal e projetos' : 'Entrar na casa'}</Button>
      </form>
    </section>
  </main>;
}

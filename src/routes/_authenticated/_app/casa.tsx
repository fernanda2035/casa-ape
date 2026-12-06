import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { createFileRoute } from '@tanstack/react-router';
import { Save, Copy, Share2, KeyRound, LogOut } from 'lucide-react';
import { createInviteCode, leaveHousehold, removeMember, setOpeningBalance, transferOwnership } from '@/lib/casa.functions';
import { useServerFn } from '@tanstack/react-start';
import { money } from '@/lib/casa-types';
import { parseMoney } from '@/lib/finance-inputs';
import { useCasa } from '@/components/app-shell';
import { ProfileAvatar } from '@/components/profile-avatar';
import { AuthenticatorSettings } from '@/components/authenticator-settings';
import { BackupSettings } from '@/components/backup-settings';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { HouseholdProfiles, type MemberActions } from '@/components/household-profiles';
import type { HouseholdProfile } from '@/lib/household-profiles';
import { householdProfiles } from '@/lib/household-profiles';
import { asPronoun, pronounLabels, pronouns, roleLabel, type Pronoun } from '@/lib/people';
import { workspaceAreas } from '@/lib/workspace';
import { Link } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/_app/casa')({
  head: () => ({ meta: [{ title: 'Perfil, casa e backup | Casa & Apê' }, { name: 'description', content: 'Perfil, segurança, saldo inicial e backup dos dados financeiros da sua casa.' }, { property: 'og:title', content: 'Perfil, casa e backup | Casa & Apê' }, { property: 'og:description', content: 'Cuide da sua conta e guarde uma cópia dos dados da casa.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Casa,
});
function Casa() {
  const { profile, role, userId, household, snapshot, refresh } = useCasa();
  const areas = workspaceAreas(household);
  const [name, setName] = useState(profile?.full_name || '');
  const [pronoun, setPronoun] = useState<Pronoun>(asPronoun(profile?.pronoun));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.from('profiles').update({ full_name: name.trim(), pronoun }).eq('id', userId).select('id');
      if (error || !data?.length) throw new Error();
      await refresh(); setMessage('Perfil atualizado.');
    } catch { setMessage('Não foi possível salvar o perfil. Tente novamente.'); }
    finally { setBusy(false); }
  }
  return <div className="max-w-xl">
    <div className="mb-6 flex min-w-0 items-center gap-4"><ProfileAvatar profile={profile} decorative className="size-16 shrink-0" /><div className="min-w-0"><h2 className="break-words text-2xl font-semibold">{profile?.full_name || 'Meu perfil'}</h2><p className="text-sm text-muted-foreground">{areas.house ? `${household.name} · ${roleLabel(role)}` : 'Meu espaço pessoal'}</p></div></div>
    <form onSubmit={save} className="space-y-5">
      <label>Nome<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} autoComplete="name" /></label>
      <label>Como prefere que a gente se refira a você?<select value={pronoun} onChange={(event) => setPronoun(asPronoun(event.target.value))}>{pronouns.map((p) => <option key={p} value={p}>{pronounLabels[p]}</option>)}</select></label>
      <label>E-mail<input value={profile?.email || ''} type="email" readOnly /></label>
      {areas.house && <label>Papel<input value={roleLabel(role)} readOnly /></label>}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      <Button disabled={busy}>{busy ? <Spinner /> : <Save />}Salvar perfil</Button>
    </form>
    <Button asChild variant="outline" className="mt-5"><Link to="/projetos">Meus projetos</Link></Button>
    {areas.house && <HouseMembers />}
    {areas.house && role === 'owner' && <InviteCode householdId={household.id} />}
    <OpeningBalance />
    <BackupSettings />
    <PasswordChange />
    <AuthenticatorSettings />
  </div>;
}
/**
 * People of the house. The person responsible can pass the role on or remove someone; a member can leave.
 * Every action asks for confirmation. Whoever leaves keeps the history and becomes an ex-member.
 */
function HouseMembers() {
  const { role, userId, household, snapshot, refresh } = useCasa();
  const remove = useServerFn(removeMember);
  const leave = useServerFn(leaveHousehold);
  const transfer = useServerFn(transferOwnership);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const profiles = householdProfiles(snapshot, household.id, userId);
  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key); setError('');
    try { await action(); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível concluir. Tente novamente.'); }
    finally { setBusy(null); }
  }
  const nameOf = (profile: HouseholdProfile) => profile.full_name || 'esta pessoa';
  const manage: MemberActions | undefined = role === 'owner' ? {
    busy,
    onRemove: (profile) => {
      if (!window.confirm(`Remover ${nameOf(profile)} da casa? Os lançamentos continuam no histórico, com "(ex-membro)", e os planos e receitas recorrentes dessa pessoa terminam neste mês.`)) return;
      void run(`remove-${profile.id}`, () => remove({ data: { household_id: household.id, user_id: profile.id } }));
    },
    onTransfer: (profile) => {
      if (!window.confirm(`Passar a responsabilidade pela casa para ${nameOf(profile)}? Você continua na casa como membro.`)) return;
      void run(`transfer-${profile.id}`, () => transfer({ data: { household_id: household.id, user_id: profile.id } }));
    },
  } : undefined;
  function leaveHouse() {
    if (!window.confirm('Sair da casa? Você perde o acesso aos dados da casa na hora. Seus lançamentos ficam no histórico, e seus planos e receitas recorrentes terminam neste mês. Para voltar, peça um convite novo.')) return;
    void run('leave', () => leave({ data: { household_id: household.id } }));
  }
  return <>
    <HouseholdProfiles profiles={profiles} houseName={household.name} {...(manage ? { manage } : {})} />
    {role !== 'owner' && <Button variant="outline" className="mt-4" disabled={busy !== null} onClick={leaveHouse}>{busy === 'leave' ? <Spinner label="Saindo…" /> : <LogOut />}Sair da casa</Button>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </>;
}

function InviteCode({ householdId }: { householdId: string }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  async function generate() {
    setBusy(true); setNote('');
    try { setCode(await createInviteCode({ data: { household_id: householdId } })); }
    catch { setNote('Não foi possível gerar o código. Tente novamente.'); }
    finally { setBusy(false); }
  }
  const text = `Entre na casa no Casa & Apê com o código ${code} (vale por 7 dias).`;
  const [copying, setCopying] = useState(false);
  async function share() {
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); setNote('Mensagem copiada.'); } }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setNote('Não foi possível enviar nem copiar. Copie o código manualmente.'); }
  }
  async function copy() {
    setCopying(true); setNote('');
    try {
      if (!navigator.clipboard) throw new Error('sem área de transferência');
      await navigator.clipboard.writeText(code);
      setNote('Código copiado.');
    } catch { setNote('Não foi possível copiar. Selecione o código acima e copie manualmente.'); }
    finally { setCopying(false); }
  }
  return <section className="panel mt-8 p-5">
    <h3 className="panel-title">Convidar para a casa</h3>
    <p className="mt-1 text-sm text-muted-foreground">Gere um código e envie para quem vai fazer parte. Cada código vale por 7 dias e para uma pessoa, que entra como membro da casa.</p>
    {code && <p className="mt-4 rounded-md bg-muted p-4 text-center font-mono text-2xl font-bold tracking-widest" role="group" aria-label="Código de convite">{code}</p>}
    {note && <p role="status" className="mt-3 text-sm text-muted-foreground">{note}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      <Button type="button" variant={code ? 'outline' : 'default'} disabled={busy} onClick={() => void generate()}>{busy ? <Spinner /> : <KeyRound />}{code ? 'Gerar outro código' : 'Gerar código'}</Button>
      {code && <><Button type="button" onClick={() => void share()}><Share2 />Enviar</Button><Button type="button" variant="outline" disabled={copying} onClick={() => void copy()}>{copying ? <Spinner label="Copiando…" /> : <Copy />}Copiar</Button></>}
    </div>
  </section>;
}

function OpeningBalance() {
  const { household, role, refresh } = useCasa();
  const save = useServerFn(setOpeningBalance);
  const current = household.opening_balance_cents ?? 0;
  const [value, setValue] = useState((current / 100).toFixed(2).replace('.', ','));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const negative = value.trim().startsWith('-');
      const cents = parseMoney(value.replace('-', '')) * (negative ? -1 : 1);
      await save({ data: { household_id: household.id, cents } }); await refresh(); setMessage('Saldo inicial salvo.');
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <section className="panel mt-8 p-5">
    <h3 className="panel-title">Saldo inicial</h3>
    <p className="mt-1 text-sm text-muted-foreground">Quanto havia em conta (ou de dívida) antes dos lançamentos. Todo saldo acumulado do app começa daqui. Use sinal de menos para dívida.</p>
    {role === 'owner' ? <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3"><label className="min-w-48">Saldo inicial (R$)<input inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} placeholder="0,00" /></label><Button disabled={busy}>{busy ? <Spinner /> : <Save />}Salvar</Button></form> : <p className="mt-4 font-semibold">{money(current)}</p>}
    {message && <p role="status" className="mt-3 text-sm">{message}</p>}
  </section>;
}
function PasswordChange() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  async function change(event: React.FormEvent) {
    event.preventDefault(); setNote('');
    if (password.length < 8) { setNote('A senha precisa ter pelo menos 8 caracteres.'); return; }
    if (password !== confirm) { setNote('As duas senhas não são iguais.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password, current_password: current });
    setBusy(false);
    if (error) setNote(error.code === 'current_password_required' || error.code === 'invalid_credentials' || /current password/i.test(error.message) ? 'A senha atual não confere. Confira e tente novamente.' : error.message.toLowerCase().includes('same') ? 'Escolha uma senha diferente da atual.' : 'Não foi possível trocar a senha. Escolha uma senha mais forte e tente novamente.');
    else { setCurrent(''); setPassword(''); setConfirm(''); setNote('Senha trocada. Use a nova senha no próximo acesso.'); }
  }
  return <form onSubmit={change} className="panel mt-8 space-y-4 p-5">
    <h3 className="panel-title">Trocar senha</h3>
    <label>Senha atual<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></label>
    <label>Nova senha<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={8} /></label>
    <label>Repita a nova senha<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={8} /></label>
    {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
    <Button disabled={busy}>{busy ? <Spinner /> : <KeyRound />}Salvar nova senha</Button>
  </form>;
}

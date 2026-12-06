import { useEffect, useState } from 'react';
import { storageSet } from '@/lib/safe-storage';
import { Spinner } from '@/components/spinner';
import { pronounLabels, pronouns, type Pronoun } from '@/lib/people';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Home, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { requiresAuthenticator } from '@/lib/auth-policy';
import { MfaGate } from '@/components/mfa-gate';
import { Button } from '@/components/ui/button';
import { lastScreen } from '@/lib/last-screen';

import { getRememberMe, setRememberMe } from '@/lib/remember-me';
const LAST_EMAIL_KEY = 'casa-last-email';

export const Route = createFileRoute('/auth')({
  validateSearch: (search: Record<string, unknown>): { convite?: string; modo?: 'cadastro' } => ({
    ...(typeof search['convite'] === 'string' ? { convite: search['convite'] } : {}),
    ...(search['modo'] === 'cadastro' ? { modo: 'cadastro' as const } : {}),
  }),
  head: () => ({ meta: [{ title: 'Entrar | Casa & Apê' }, { name: 'description', content: 'Acesse o controle financeiro da sua casa com senha e autenticador opcional.' }, { property: 'og:title', content: 'Entrar | Casa & Apê' }, { property: 'og:description', content: 'Acesso protegido ao controle financeiro da casa.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { convite, modo } = Route.useSearch();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(modo === 'cadastro' ? 'signup' : 'signin');
  const [name, setName] = useState('');
  const [pronoun, setPronoun] = useState<Pronoun>('neutro');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [mfa, setMfa] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [remembered, setRemembered] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  useEffect(() => { setKeepSignedIn(getRememberMe()); }, []);
  useEffect(() => {
    try { const saved = localStorage.getItem(LAST_EMAIL_KEY) || ''; if (saved) { setRemembered(saved); setEmail((current) => current || saved); } } catch { /* Storage can be unavailable. */ }
  }, []);
  function rememberEmail(value: string) { try { localStorage.setItem(LAST_EMAIL_KEY, value.trim().toLowerCase()); } catch { /* Optional convenience. */ } }
  function forgetEmail() { try { localStorage.removeItem(LAST_EMAIL_KEY); } catch { /* Optional convenience. */ } setRemembered(''); setEmail(''); }

  useEffect(() => {
    if (convite) storageSet('session', 'casa_invite', convite);
    void supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assurance && !requiresAuthenticator(assurance.currentLevel, assurance.nextLevel)) { await navigate({ to: lastScreen(data.user.id), replace: true }); return; }
        setMfa(true);
      }
      setChecking(false);
    });
  }, [convite, navigate]);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    if (mode === 'forgot') {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
      if (resetError) setError('Não foi possível enviar o e-mail. Confira o endereço e tente novamente.');
      else setMessage('Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.');
      setBusy(false); return;
    }
    if (mode === 'signup') {
      const { data, error: signUpError } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin, data: { full_name: name.trim(), pronoun } } });
      if (!signUpError) rememberEmail(email);
      if (signUpError) setError(signUpError.message.includes('already registered') ? 'Este e-mail já está cadastrado. Entre com sua senha.' : 'Não foi possível criar sua conta. Confira os dados e tente novamente.');
      else if (!data.session) setMessage('Conta criada. Abra o e-mail que enviamos para confirmar seu cadastro antes de entrar.');
      else await navigate({ to: '/inicio', replace: true });
    } else {
      const { data: signedIn, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) setError('E-mail ou senha não conferem. Se você acabou de se cadastrar, confirme o e-mail primeiro.');
      else if (signedIn.user) { setRememberMe(keepSignedIn); if (keepSignedIn) rememberEmail(email); else forgetEmail(); await navigate({ to: lastScreen(signedIn.user.id), replace: true }); }
    }
    setBusy(false);
  }

  async function switchAccount() {
    await supabase.auth.signOut(); setMfa(false); setMode('signin'); setPassword('');
  }

  if (checking) return <div className="flex min-h-screen items-center justify-center"><Spinner className="text-primary" label="Carregando…" /></div>;
  if (mfa) return <><MfaGate onVerified={() => navigate({ to: '/inicio', replace: true })} /><div className="fixed bottom-5 left-1/2 -translate-x-1/2"><Button variant="ghost" onClick={() => void switchAccount()}>Entrar com outra conta</Button></div></>;

  return <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
    <section className="hidden flex-col justify-between bg-primary p-12 text-primary-foreground lg:flex">
      <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-lg border border-primary-foreground/30"><Home className="size-5" /></span><span className="font-display text-xl font-bold">Casa & Apê</span></div>
      <div className="max-w-lg"><p className="eyebrow !text-primary-foreground/70">Seu futuro, com clareza</p><h1 className="mt-5 font-display text-5xl font-semibold leading-[1.12]">Clareza para a casa de hoje. Planejamento para o apê de amanhã.</h1><p className="mt-6 max-w-md text-base leading-7 text-primary-foreground/80">Lançamentos, parcelas e planos reunidos em um espaço seguro para a casa.</p></div>
      <p className="flex items-center gap-2 text-sm text-primary-foreground/75"><ShieldCheck className="size-4" />Acesso por senha. Autenticador opcional.</p>
    </section>
    <section className="flex items-center justify-center px-5 py-10 sm:px-10">
      <div className="w-full max-w-md">
        <div className="mb-10 flex items-center gap-3 lg:hidden"><span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Home className="size-4" /></span><span className="font-display text-lg font-bold">Casa & Apê</span></div>
        {mode === 'forgot' && <button onClick={() => { setMode('signin'); setError(''); setMessage(''); }} className="mb-5 flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" />Voltar para entrar</button>}
        <p className="eyebrow">{mode === 'signup' ? 'Comece por aqui' : mode === 'forgot' ? 'Recuperar acesso' : 'Que bom ter você de volta'}</p>
        <h2 className="mt-2 text-3xl font-semibold">{mode === 'signup' ? 'Crie sua conta' : mode === 'forgot' ? 'Receba um link seguro' : 'Entre na sua casa'}</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{mode === 'signup' ? 'Seu nome e e-mail formam seu perfil. O papel na casa é definido pelo convite.' : mode === 'forgot' ? 'Enviaremos as instruções para o e-mail cadastrado.' : 'Use seu e-mail e senha. O autenticador só será solicitado se você o ativar.'}</p>
        {convite && <p className="mt-5 rounded-lg border bg-accent p-3 text-sm text-accent-foreground">Seu convite está guardado. Entre ou crie sua conta para usar o código de convite.</p>}
        <form onSubmit={submit} className="mt-7 space-y-5">
          {mode === 'signup' && <label>Qual nome devemos usar?<input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={80} autoComplete="name" required placeholder="Seu nome" /></label>}
          {mode === 'signup' && <fieldset><legend className="mb-2 text-sm font-medium">Como prefere que a gente se refira a você?</legend><div className="flex flex-wrap gap-2" role="radiogroup">{pronouns.map((p) => <Button key={p} type="button" role="radio" aria-checked={pronoun === p} variant={pronoun === p ? 'default' : 'outline'} onClick={() => setPronoun(p)}>{pronounLabels[p]}</Button>)}</div></fieldset>}
          <label>E-mail<div className="relative"><Mail className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required className="!pl-10" placeholder="voce@email.com" /></div>{remembered && email === remembered && <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs font-normal text-muted-foreground">Último e-mail usado neste aparelho.<button type="button" className="min-h-11 font-medium text-primary underline" onClick={forgetEmail}>Usar outro e-mail</button></span>}</label>
          {mode !== 'forgot' && <label>Senha<div className="relative"><LockKeyhole className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} required className="!pl-10" placeholder="Mínimo de 8 caracteres" /></div></label>}
          {mode === 'signin' && <label className="flex min-h-11 flex-row items-center gap-2 text-sm font-normal"><input type="checkbox" className="size-4" checked={keepSignedIn} onChange={(event) => setKeepSignedIn(event.target.checked)} />Lembrar de mim neste aparelho</label>}
          {error && <p role="alert" className="rounded-md bg-rose-soft p-3 text-sm text-destructive">{error}</p>}
          {message && <p role="status" className="rounded-md bg-accent p-3 text-sm text-accent-foreground">{message}</p>}
          <Button className="w-full" size="lg" disabled={busy}>{busy && <Spinner />}{mode === 'signup' ? 'Criar conta' : mode === 'forgot' ? 'Enviar link' : 'Entrar com segurança'}</Button>
        </form>
        <div className="mt-5 text-center text-sm">
          {mode === 'signin' && <button className="min-h-11 text-primary" onClick={() => { setMode('forgot'); setError(''); setMessage(''); }}>Esqueci minha senha</button>}
          {mode !== 'forgot' && <p className="text-muted-foreground">{mode === 'signin' ? 'Ainda não tem conta?' : 'Já tem uma conta?'} <button className="min-h-11 font-semibold text-primary" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setMessage(''); }}>{mode === 'signin' ? 'Criar agora' : 'Entrar'}</button></p>}
        </div>
      </div>
    </section>
  </main>;
}

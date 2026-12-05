import { useEffect, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { LoaderCircle, LockKeyhole } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/reset-password')({
  head: () => ({ meta: [{ title: 'Nova senha | Casa & Apê' }, { name: 'description', content: 'Crie uma nova senha para acessar o Casa & Apê com segurança.' }, { property: 'og:title', content: 'Nova senha | Casa & Apê' }, { property: 'og:description', content: 'Recupere o acesso ao controle financeiro do casal.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [valid, setValid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    setValid(hash.get('type') === 'recovery'); setReady(true);
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError('');
    if (password !== confirmation) { setError('As senhas precisam ser iguais.'); return; }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) setError('Não foi possível trocar a senha. Abra novamente o link mais recente recebido por e-mail.');
    else await navigate({ to: '/inicio', replace: true });
    setBusy(false);
  }
  if (!ready) return <div className="flex min-h-screen items-center justify-center"><LoaderCircle className="animate-spin" /></div>;
  return <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-10"><section className="panel w-full p-6 sm:p-8"><div className="empty-icon mb-5"><LockKeyhole className="size-5" /></div><p className="eyebrow">Recuperação de acesso</p><h1 className="mt-2 text-2xl font-semibold">Crie uma nova senha</h1>{valid ? <form onSubmit={submit} className="mt-6 space-y-5"><label>Nova senha<input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required /></label><label>Repita a nova senha<input type="password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" required /></label>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button className="w-full" disabled={busy}>{busy && <LoaderCircle className="animate-spin" />}Salvar nova senha</Button></form> : <><p className="mt-4 text-sm leading-6 text-muted-foreground">Este link não é válido ou já foi usado. Solicite uma nova recuperação de senha.</p><Button asChild className="mt-6 w-full"><Link to="/auth">Voltar para o acesso</Link></Button></>}</section></main>;
}

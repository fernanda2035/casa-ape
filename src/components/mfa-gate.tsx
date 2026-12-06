import { useEffect, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { KeyRound, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

export function MfaGate({ onVerified, onCancel, onSignOut }: { onVerified: () => void | Promise<void>; onCancel?: () => void; onSignOut?: () => void }) {
  const [factorId, setFactorId] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadFactors() {
    setLoading(true); setError('');
    try {
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      const verified = data.totp.find((factor) => factor.status === 'verified');
      setFactorId(verified?.id || '');
    } catch { setError('Não foi possível verificar o autenticador. Tente novamente.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadFactors(); }, []);

  async function enroll() {
    setBusy(true); setError('');
    try {
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      for (const factor of factors.all.filter((item) => item.factor_type === 'totp' && item.status === 'unverified' && item.friendly_name?.startsWith('Casa & Apê'))) {
        const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
        if (removeError) throw removeError;
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Casa & Apê' });
      if (enrollError) throw enrollError;
      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
    } catch { setError('Não foi possível iniciar o cadastro. Tente novamente.'); }
    finally { setBusy(false); }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError('Digite os 6 números mostrados no autenticador.'); return; }
    setBusy(true); setError('');
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (verifyError) throw verifyError;
      setCode(''); setSecret(''); setQrCode('');
      await onVerified();
    } catch { setError('Código não confirmado. Confira a hora do aparelho e tente o código atual.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center px-5 py-10">
      <section className="panel w-full p-6 sm:p-8" aria-labelledby="mfa-title">
        <div className="empty-icon mb-5"><ShieldCheck aria-hidden="true" className="size-5" /></div>
        <p className="eyebrow mb-2">{onCancel ? 'Segurança opcional' : 'Autenticador ativado'}</p>
        <h1 id="mfa-title" className="text-2xl font-semibold">Confirme que é você</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Use um aplicativo autenticador para proteger os dados financeiros da sua casa.</p>
        {loading ? <Spinner className="mx-auto my-8  text-primary" label="Carregando…" /> : !factorId ? (
          <Button className="mt-6 w-full" onClick={error ? loadFactors : enroll} disabled={busy}>
            {busy ? <Spinner /> : <Smartphone />} {error ? 'Tentar novamente' : 'Configurar autenticador'}
          </Button>
        ) : (
          <form className="mt-6 space-y-5" onSubmit={verify}>
            {qrCode && <div className="rounded-lg border bg-card p-4 text-center">
              <img className="mx-auto size-44" src={qrCode.startsWith('data:') ? qrCode : `data:image/svg+xml;utf8,${encodeURIComponent(qrCode)}`} alt="Código QR para cadastrar o Casa & Apê no autenticador" />
              <p className="mt-3 text-xs text-muted-foreground">Não conseguiu ler? Chave manual:</p>
              <code className="mt-1 block break-all text-xs">{secret}</code>
            </div>}
            <label htmlFor="mfa-code">Código de 6 números
              <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} placeholder="000000" className="text-center text-2xl tracking-[0.4em]" autoFocus />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" disabled={busy || !factorId}>{busy ? <Spinner /> : <KeyRound />} Confirmar código</Button>
          </form>
        )}
        {error && !factorId && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        {onCancel && <Button variant="ghost" className="mt-4 w-full" disabled={busy} onClick={onCancel}>Voltar ao perfil</Button>}
        {onSignOut && <Button variant="ghost" className="mt-4 w-full" disabled={busy} onClick={onSignOut}><LogOut />Sair</Button>}
      </section>
    </div>
  );
}

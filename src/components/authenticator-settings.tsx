import { useEffect, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { MfaGate } from '@/components/mfa-gate';

export function AuthenticatorSettings() {
  const [factorId, setFactorId] = useState('');
  const [loading, setLoading] = useState(true);
  const [configuring, setConfiguring] = useState(false);
  const [error, setError] = useState('');
  async function refresh() {
    setLoading(true); setError('');
    try {
      const { data, error: cause } = await supabase.auth.mfa.listFactors();
      if (cause) throw cause;
      setFactorId(data.totp.find((factor) => factor.status === 'verified')?.id || '');
    } catch { setError('Não foi possível consultar o autenticador.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  async function disable() {
    if (!window.confirm('Desativar o autenticador? Você continuará entrando com e-mail e senha.')) return;
    setLoading(true); setError('');
    try {
      const { error: cause } = await supabase.auth.mfa.unenroll({ factorId });
      if (cause) throw cause;
      await refresh();
    } catch { setError('Não foi possível desativar o autenticador agora. Verifique sua conexão e tente novamente.'); }
    finally { setLoading(false); }
  }
  if (configuring) return <MfaGate onCancel={() => setConfiguring(false)} onVerified={async () => { setConfiguring(false); await refresh(); }} />;
  return <section className="mt-8 border-t pt-6">
    <h2 className="text-lg font-semibold">Segurança da conta</h2>
    <p className="mt-2 text-sm text-muted-foreground">Autenticador: {loading ? 'consultando…' : factorId ? 'ativado' : 'não ativado (opcional)'}</p>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <div className="mt-4 flex flex-wrap gap-3">
      <Button variant="outline" disabled={loading} onClick={() => error ? void refresh() : factorId ? void disable() : setConfiguring(true)}>{loading ? <Spinner /> : factorId ? <ShieldOff /> : <ShieldCheck />}{error ? 'Tentar novamente' : factorId ? 'Desativar autenticador' : 'Ativar autenticador'}</Button>
    </div>
  </section>;
}
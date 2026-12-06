import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Save } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Spinner } from '@/components/spinner';
import { Button } from '@/components/ui/button';
import { saveMarketRates } from '@/lib/workspace.functions';
import { parsePercent, percentText } from '@/lib/investment-projection';
import { formatDate } from '@/lib/casa-types';

/** The person's own CDI and IPCA (yearly), typed by hand: the app never fetches rates from the internet. */
export function MarketRatesCard() {
  const { snapshot, userId, refresh } = useCasa();
  const rates = (snapshot.market_rates ?? []).find(r => r.user_id === userId);
  const save = useServerFn(saveMarketRates);
  const [cdi, setCdi] = useState(percentText(rates?.cdi_annual));
  const [ipca, setIpca] = useState(percentText(rates?.ipca_annual));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const cdiAnnual = parsePercent(cdi); const ipcaAnnual = parsePercent(ipca);
      if (Number.isNaN(cdiAnnual) || Number.isNaN(ipcaAnnual)) throw new Error('Informe as taxas como números, por exemplo 10,65.');
      await save({ data: { cdi_annual: cdiAnnual, ipca_annual: ipcaAnnual } });
      await refresh(); setMessage('Taxas salvas.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar as taxas.'); }
    finally { setBusy(false); }
  }
  return <section className="min-w-0 rounded-lg border bg-card p-5" aria-labelledby="market-rates-title">
    <h3 id="market-rates-title" className="text-lg font-semibold">Taxas de referência</h3>
    <p className="mt-1 text-xs text-muted-foreground">{rates ? `Atualizado em ${formatDate(rates.updated_at)}.` : 'Ainda não preenchidas.'} Confira as taxas atuais no site do seu banco ou do Banco Central.</p>
    <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="min-w-0">CDI (% ao ano)<input inputMode="decimal" value={cdi} onChange={e => setCdi(e.target.value)} placeholder="0,00" /></label>
      <label className="min-w-0">IPCA (% em 12 meses)<input inputMode="decimal" value={ipca} onChange={e => setIpca(e.target.value)} placeholder="0,00" /></label>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      {message && <p role="status" className="text-sm text-success sm:col-span-2">{message}</p>}
      <Button variant="outline" disabled={busy} className="sm:col-span-2">{busy ? <Spinner /> : <Save />}Salvar taxas</Button>
    </form>
  </section>;
}

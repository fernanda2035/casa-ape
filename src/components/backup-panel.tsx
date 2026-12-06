import { useRef, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { Download, FileJson, FileSpreadsheet, ShieldCheck, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDate, money } from '@/lib/casa-types';
import { backupTables, backupCounts, otherResponsibleCount, hasFinancialData, MAX_BACKUP_BYTES, type Backup, type BackupTable } from '@/lib/backup-schema';
import { backupBlob, backupCsv, backupFilename, downloadBackupFile, parseBackupText } from '@/lib/backup';
import { confirmBackupImport, type BackupDestination, type BackupReader, type BackupImporter } from '@/lib/backup-actions';

export const backupLabels: Record<BackupTable, string> = {
  households: 'Casa e saldos iniciais', categories: 'Categorias e limites', accounts: 'Contas', cards: 'Cartões', plans: 'Planos e despesas mensais', transactions: 'Lançamentos', recurring_incomes: 'Receitas recorrentes', card_purchases: 'Compras parceladas no cartão', card_payment_plan: 'Planos de pagamento de cartão', card_monthly_payments: 'Faturas pagas', apartments: 'Planejamentos de apê', property_plan: 'Contrato e meta do apê', property_commitments: 'Compromissos do apê', property_series: 'Séries de parcelas do apê', property_series_payments: 'Parcelas marcadas como pagas', financial_payments: 'Pagamentos registrados', works_progress: 'Evolução de obra', apartment_fund_entries: 'Movimentos da caixinha', home_items: 'Lista da casa',
};
type Props = { isOwner: boolean; householdName: string; readBackup: BackupReader; importData: BackupImporter; onImported: () => Promise<unknown> };

export function BackupPanel({ isOwner, householdName, readBackup, importData, onImported }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preparedExport, setPreparedExport] = useState<{ backup: Backup; format: 'json' | 'csv' } | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [destination, setDestination] = useState<BackupDestination | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [importSucceeded, setImportSucceeded] = useState(false);
  const others = pending ? otherResponsibleCount(pending) : 0;
  const replaces = destination ? hasFinancialData(destination.backup) : false;
  const multipleMembers = (destination?.memberCount ?? 1) !== 1;
  const counts = pending ? backupCounts(pending) : null;
  const assumptions = pending?.data.property_plan[0]?.['assumptions'] as Record<string, unknown> | undefined;
  const contract = assumptions?.['contract'] as Record<string, unknown> | undefined;

  async function prepareExport(format: 'json' | 'csv') {
    setBusy(true); setMessage(''); setPreparedExport(null);
    try { const result = await readBackup(); setPreparedExport({ backup: result.backup, format }); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Não foi possível preparar o arquivo.'); }
    finally { setBusy(false); }
  }
  function downloadExport() {
    if (!preparedExport) return;
    try {
      const { backup, format } = preparedExport;
      downloadBackupFile(format === 'json' ? backupBlob(backup) : new Blob([backupCsv(backup)], { type: 'text/csv;charset=utf-8' }), format === 'json' ? backupFilename(backup) : `casa-ape-lancamentos-${backup.exported_at.slice(0, 10)}.csv`);
      setMessage('Download iniciado. Guarde o arquivo em um lugar seguro.');
    } catch { setMessage('Não foi possível iniciar o download. Tente novamente.'); }
  }
  function cancel() { setPending(null); setDestination(null); setConfirmation(''); setMessage(''); if (fileInput.current) fileInput.current.value = ''; }
  async function selectFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setPending(null); setDestination(null); setConfirmation(''); setMessage(''); setPreparedExport(null); setImportSucceeded(false);
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('O arquivo ultrapassa 5 MB.');
      const backup = parseBackupText(await file.text()); setPending(backup);
      if (otherResponsibleCount(backup) === 0) setDestination(await readBackup());
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Não foi possível ler o arquivo.'); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  function importConfirmed() {
    if (!pending || !destination || busy) return;
    setBusy(true); setMessage('');
    // The first part of this call runs before its first await, retaining download activation.
    void confirmBackupImport({ backup: pending, destination, confirmation, isOwner, importData,
      downloadSafety: b => downloadBackupFile(backupBlob(b), `casa-ape-backup-${b.exported_at.slice(0, 10)}-antes-importacao.json`),
    }).then(async () => {
      setPending(null); setDestination(null); setConfirmation(''); setPreparedExport(null); setImportSucceeded(true);
      setMessage('Dados importados. A importação foi registrada sem valores financeiros.');
      try { await onImported(); } catch { setMessage('Dados importados. Recarregue a página para atualizar os saldos.'); }
    }).catch(cause => {
      setMessage(cause instanceof Error ? cause.message : 'A importação não foi concluída. Nenhum dado foi alterado.');
      // A failed/stale attempt requires a fresh destination backup rather than reusing the old one.
      setDestination(null);
    }).finally(() => setBusy(false));
  }

  return <section className="mt-8 border-t pt-6" aria-labelledby="backup-title">
    <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" /><h3 id="backup-title" className="panel-title">Backup dos dados</h3></div>
    <p className="mt-2 text-sm text-muted-foreground">{householdName} · O arquivo contém dados financeiros. Guarde-o em um lugar seguro; contas de acesso e convites não são transferidos.</p>
    <div className="mt-4 flex flex-col gap-2 sm:items-start">
      <Button type="button" variant="outline" disabled={busy} onClick={() => void prepareExport('json')}><FileJson />Exportar dados da casa</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void prepareExport('csv')}><FileSpreadsheet />Exportar lançamentos em CSV</Button>
      {isOwner && <><input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="Arquivo de backup" onChange={event => void selectFile(event)} /><Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}><Upload />Importar backup</Button></>}
    </div>
    {!isOwner && <p className="mt-3 text-sm text-muted-foreground">Só a pessoa responsável pela casa pode importar ou substituir os dados.</p>}
    {busy && <p role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner className="size-4" />Aguarde…</p>}
    {preparedExport && <div className="mt-4 flex flex-wrap items-center gap-3"><Button type="button" disabled={busy} onClick={downloadExport}><Download />Baixar {preparedExport.format === 'json' ? 'JSON' : 'CSV'}</Button><span className="text-xs text-muted-foreground">{formatDate(preparedExport.backup.exported_at.slice(0, 10))}</span></div>}
    {pending && counts && <div className="mt-6 space-y-4 border-t pt-5">
      <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Prévia da importação</h4><Button type="button" variant="ghost" size="icon" aria-label="Cancelar importação" disabled={busy} onClick={cancel}><X /></Button></div>
      <p className="text-sm text-muted-foreground">Destino: {householdName}. “Eu” será você, que está importando.</p>
      {contract && <dl className="grid gap-3 sm:grid-cols-3"><div><dt className="text-xs text-muted-foreground">Valor do imóvel</dt><dd className="mt-1 font-semibold">{money(Number(contract['price']))}</dd></div><div><dt className="text-xs text-muted-foreground">Entrada</dt><dd className="mt-1 font-semibold">{money(Number(contract['down_total']))}</dd></div><div><dt className="text-xs text-muted-foreground">Chaves</dt><dd className="mt-1 font-semibold">{formatDate(String(contract['keys']))}</dd></div></dl>}
      {!contract && <p className="text-sm text-muted-foreground">Sem contrato cadastrado neste backup.</p>}
      <dl className="divide-y text-sm">{backupTables.map(t => <div key={t} className="flex items-start justify-between gap-4 py-2"><dt className="min-w-0">{backupLabels[t]}</dt><dd className="shrink-0 font-medium tabular-nums">{counts[t]}</dd></div>)}</dl>
      {others > 0 ? <p role="alert" className="text-sm text-destructive">Este backup tem {others} registros de outro responsável. A versão 1 só importa dados marcados como “eu”; a importação está bloqueada e nada será gravado.</p> : multipleMembers ? <p role="alert" className="text-sm text-destructive">Esta casa tem mais de um membro. A versão 1 só permite importar em uma casa com um único membro; nenhum dado será alterado.</p> : <>
        {replaces && <div className="space-y-3"><p className="text-sm text-destructive">Esta casa já tem dados. Eles serão substituídos, sem mesclar. Um backup da casa atual será baixado automaticamente antes da substituição.</p><label>Digite SUBSTITUIR para confirmar<input value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" spellCheck={false} /></label></div>}
        {!busy && !destination && <p role="alert" className="text-sm text-destructive">Selecione novamente o arquivo para atualizar o backup da casa de destino antes de tentar importar.</p>}
        <div className="flex flex-col gap-2 sm:flex-row"><Button type="button" variant={replaces ? 'destructive' : 'default'} disabled={busy || !destination || (replaces && confirmation !== 'SUBSTITUIR')} onClick={importConfirmed}><Upload />{replaces ? 'Substituir tudo' : 'Confirmar importação'}</Button><Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancelar</Button></div>
      </>}
    </div>}
    {message && <p role={importSucceeded ? 'status' : 'alert'} className="mt-4 text-sm">{message}</p>}
  </section>;
}
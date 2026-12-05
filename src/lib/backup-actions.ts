import { parseBackup, otherResponsibleCount, hasFinancialData, type Backup } from './backup-schema';

export type BackupDestination = { backup: Backup; revision: string; memberCount?: number };
export type BackupImportInput = { backup: Backup; revision: string; confirmation: '' | 'SUBSTITUIR' };
export type BackupReader = () => Promise<BackupDestination>;
export type BackupImporter = (input: BackupImportInput) => Promise<unknown>;

/** Called directly from a click: the safety download is synchronous and precedes any write. */
export async function confirmBackupImport(options: {
  backup: Backup; destination: BackupDestination; confirmation: string; isOwner: boolean;
  downloadSafety: (backup: Backup) => void; importData: BackupImporter;
}) {
  if (!options.isOwner) throw new Error('Só a pessoa responsável pela casa pode importar.');
  if ((options.destination.memberCount ?? 1) !== 1) throw new Error('A versão 1 só importa em uma casa com um único membro.');
  const backup = parseBackup(options.backup);
  const others = otherResponsibleCount(backup);
  if (others > 0) throw new Error(`${others} registros de outro responsável. A importação está bloqueada na versão 1.`);
  const replaces = hasFinancialData(options.destination.backup);
  if (replaces && options.confirmation !== 'SUBSTITUIR') throw new Error('Digite SUBSTITUIR para confirmar.');
  if (replaces) options.downloadSafety(options.destination.backup);
  return options.importData({ backup, revision: options.destination.revision, confirmation: replaces ? 'SUBSTITUIR' : '' });
}
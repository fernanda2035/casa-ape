import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackupPanel } from '@/components/backup-panel';
import { exportBackup } from '@/lib/backup';
import { backupFixture, sourceHouse, sourceUser } from './backup-fixture';

const download = vi.hoisted(() => vi.fn());
vi.mock('@/lib/backup', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/backup')>();
  return { ...actual, downloadBackupFile: download };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const backup = () => exportBackup(backupFixture(), sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
function upload(value = backup()) {
  const file = new File([JSON.stringify(value)], 'exemplo.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => JSON.stringify(value) });
  fireEvent.change(screen.getByLabelText('Arquivo de backup'), { target: { files: [file] } });
}
describe('Botões de backup com respostas simuladas, sem gravar no banco', () => {
  it('prepara e baixa JSON/CSV com tipos e nomes corretos', async () => {
    render(<BackupPanel isOwner householdName="Casa de exemplo" readBackup={async () => ({ backup: backup(), revision: 'r1' })} importData={vi.fn()} onImported={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportar dados da casa' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar JSON' }));
    expect(download).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/json;charset=utf-8' }), 'casa-ape-backup-2026-12-05.json');
    fireEvent.click(screen.getByRole('button', { name: 'Exportar lançamentos em CSV' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar CSV' }));
    expect(download).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'text/csv;charset=utf-8' }), 'casa-ape-lancamentos-2026-12-05.csv');
  });
  it('cancelar a prévia não altera nada nem baixa arquivo', async () => {
    const importData = vi.fn();
    render(<BackupPanel isOwner householdName="Casa de exemplo" readBackup={async () => ({ backup: backup(), revision: 'r1' })} importData={importData} onImported={vi.fn()} />);
    upload(); await screen.findByRole('button', { name: 'Substituir tudo' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(importData).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
  });
  it('SUBSTITUIR baixa a segurança antes de importar e atualiza a casa', async () => {
    const order: string[] = []; download.mockImplementation(() => { order.push('backup'); });
    const importData = vi.fn(async () => { order.push('importar'); }); const onImported = vi.fn(async () => {});
    render(<BackupPanel isOwner householdName="Casa de exemplo" readBackup={async () => ({ backup: backup(), revision: 'r1' })} importData={importData} onImported={onImported} />);
    upload(); const button = await screen.findByRole('button', { name: 'Substituir tudo' });
    fireEvent.click(button); expect(importData).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Digite SUBSTITUIR para confirmar'), { target: { value: 'SUBSTITUIR' } });
    fireEvent.click(button);
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['backup', 'importar']);
    expect(download).toHaveBeenCalledWith(expect.any(Blob), 'casa-ape-backup-2026-12-05-antes-importacao.json');
  });
  it('não lê o destino nem grava se houver outro responsável', async () => {
    const b = backup(); const tx = b.data.transactions[0]; if (!tx) throw new Error('Fixture inválida'); tx['paid_by_user_id'] = 'parceiro:1';
    const readBackup = vi.fn(); const importData = vi.fn();
    render(<BackupPanel isOwner householdName="Casa de exemplo" readBackup={readBackup} importData={importData} onImported={vi.fn()} />);
    upload(b); await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(readBackup).not.toHaveBeenCalled(); expect(importData).not.toHaveBeenCalled();
  });
});
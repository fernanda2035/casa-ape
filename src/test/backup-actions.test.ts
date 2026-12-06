import { describe, expect, it, vi } from 'vitest';
import { confirmBackupImport } from '@/lib/backup-actions';
import { exportBackup } from '@/lib/backup';
import { backupFixture, sourceHouse, sourceUser } from './backup-fixture';

const b = () => exportBackup(backupFixture(), sourceHouse, sourceUser);
describe('Confirmação e backup de segurança antes de gravar', () => {
  it('não grava nem baixa nada sem SUBSTITUIR', async () => {
    const downloadSafety = vi.fn(); const importData = vi.fn();
    await expect(confirmBackupImport({ backup: b(), destination: { backup: b(), revision: 'r1' }, confirmation: 'substituir', isOwner: true, downloadSafety, importData })).rejects.toThrow('SUBSTITUIR');
    expect(downloadSafety).not.toHaveBeenCalled(); expect(importData).not.toHaveBeenCalled();
  });
  it('baixa automaticamente o destino antes de chamar a importação', async () => {
    const order: string[] = [];
    const downloadSafety = vi.fn(() => { order.push('backup'); }); const importData = vi.fn(async () => { order.push('gravar'); });
    const destination = { backup: b(), revision: 'r1' };
    await confirmBackupImport({ backup: b(), destination, confirmation: 'SUBSTITUIR', isOwner: true, downloadSafety, importData });
    expect(order).toEqual(['backup', 'gravar']); expect(downloadSafety).toHaveBeenCalledWith(destination.backup);
    expect(importData).toHaveBeenCalledWith({ backup: expect.anything(), revision: 'r1', confirmation: 'SUBSTITUIR' });
  });
  it('se o download falhar, não inicia nenhuma gravação', async () => {
    const importData = vi.fn();
    await expect(confirmBackupImport({ backup: b(), destination: { backup: b(), revision: 'r1' }, confirmation: 'SUBSTITUIR', isOwner: true, downloadSafety: () => { throw new Error('Download bloqueado'); }, importData })).rejects.toThrow('Download bloqueado');
    expect(importData).not.toHaveBeenCalled();
  });
  it('bloqueia registros de outra pessoa na ação, mesmo sem depender da tela', async () => {
    const importData = vi.fn();
    await expect(confirmBackupImport({ backup: b(), destination: { backup: b(), revision: 'r1' }, confirmation: 'SUBSTITUIR', isOwner: false, downloadSafety: vi.fn(), importData })).rejects.toThrow('Só a pessoa responsável pela casa pode importar.');
    expect(importData).not.toHaveBeenCalled();
  });
  it('registros de outro responsável nunca chegam à gravação', async () => {
    const backup = b(); const row = backup.data.transactions[0]; if (!row) throw new Error('Fixture inválida'); row['paid_by_user_id'] = 'pessoa:1';
    const importData = vi.fn();
    await expect(confirmBackupImport({ backup, destination: { backup: b(), revision: 'r1' }, confirmation: 'SUBSTITUIR', isOwner: true, downloadSafety: vi.fn(), importData })).rejects.toThrow('1 registros');
    expect(importData).not.toHaveBeenCalled();
  });
  it('casa com dois membros não baixa nem grava', async () => {
    const downloadSafety = vi.fn(); const importData = vi.fn();
    await expect(confirmBackupImport({ backup: b(), destination: { backup: b(), revision: 'r1', memberCount: 2 }, confirmation: 'SUBSTITUIR', isOwner: true, downloadSafety, importData })).rejects.toThrow('único membro');
    expect(downloadSafety).not.toHaveBeenCalled(); expect(importData).not.toHaveBeenCalled();
  });
});
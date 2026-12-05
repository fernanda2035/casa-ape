import { describe, expect, it } from 'vitest';
import { exportBackup, restoreBackupForTest, backupCsv, backupFilename } from '@/lib/backup';
import { backupTables, parseBackup, parseBackupText, otherResponsibleCount, backupCounts, hasFinancialData, MAX_BACKUP_BYTES } from '@/lib/backup-schema';
import { monthlyLedger } from '@/lib/monthly-ledger';
import { backupFixture, sourceHouse, sourceUser, targetHouse, targetUser, partnerUser } from './backup-fixture';

const exported = () => exportBackup(backupFixture(), sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
describe('Backup portátil v1 — sem banco de produção', () => {
  it('preserva quantidades dos 18 tipos e refaz IDs sem identidade de login', () => {
    const b = exported(); let n = 0;
    const restored = restoreBackupForTest(b, targetHouse, targetUser, () => `novo-${++n}`);
    const again = exportBackup(restored, targetHouse, targetUser, b.exported_at);
    expect(backupCounts(again)).toEqual(backupCounts(b));
    expect(backupTables.every(t => b.data[t].length > 0)).toBe(true);
    expect(again).toEqual(b);
    expect(restored.transactions[0]?.id).not.toBe(backupFixture().transactions[0]?.id);
    expect(restored.transactions[0]?.paid_by_user_id).toBe(targetUser);
  });
  it('preserva soma dos lançamentos, parcelas e entrada de R$ 15.000,00', () => {
    const source = backupFixture(); let n = 0;
    const dest = restoreBackupForTest(exported(), targetHouse, targetUser, () => `novo-${++n}`);
    expect(dest.transactions.reduce((s, r) => s + r.amount_cents, 0)).toBe(380000);
    expect(dest.property_series.reduce((s, r) => s + r.monthly_cents * r.qty, 0)).toBe(source.property_series.reduce((s, r) => s + r.monthly_cents * r.qty, 0));
    const entry = dest.property_commitments.filter(r => r.kind === 'entrada').reduce((s, r) => s + r.amount_cents, 0) + dest.property_series.filter(r => r.kind === 'entrada').reduce((s, r) => s + r.monthly_cents * r.qty, 0);
    expect(entry).toBe(1500000);
  });
  it('não altera nenhum resultado mensal/acumulado ou cenário da Previsão', () => {
    const source = backupFixture(); let n = 0;
    const dest = restoreBackupForTest(exported(), targetHouse, targetUser, () => `novo-${++n}`);
    for (const options of [{}, { incomeOf: 'mine' as const }, { incomeOf: 'mine' as const, raise: 0.05, raiseFrom: '2026-12' }]) {
      expect(monthlyLedger(dest, targetUser, '2029-12', options)).toEqual(monthlyLedger(source, sourceUser, '2029-12', options));
    }
  });
  it('não exporta e-mail, UUIDs de origem, perfis nem premissas desconhecidas', () => {
    const text = JSON.stringify(exported());
    for (const forbidden of [sourceHouse, sourceUser, 'nao-exportar@example.test', 'secret_not_allowed', 'household_members', 'profiles']) expect(text).not.toContain(forbidden);
    expect(exported().data.property_plan[0]?.['assumptions']).toHaveProperty('discount_cents', 250000);
  });
  it('inclui somente a casa ativa, sem puxar outra casa do snapshot', () => {
    const s = backupFixture(); const category = s.categories[0];
    if (!category) throw new Error('Fixture inválida');
    s.categories.push({ ...category, id: 'outra', household_id: targetHouse, name: 'Outra casa' });
    expect(exportBackup(s, sourceHouse, sourceUser).data.categories).toHaveLength(2);
  });
  it('mostra e bloqueia registros de outro responsável sem converter para casa', () => {
    const s = backupFixture(); const tx = s.transactions[0];
    if (!tx) throw new Error('Fixture inválida');
    tx.paid_by_user_id = partnerUser;
    const b = exportBackup(s, sourceHouse, sourceUser);
    expect(otherResponsibleCount(b)).toBe(1);
    expect(b.data.transactions[0]?.['scope']).toBe('personal');
    expect(() => restoreBackupForTest(b, targetHouse, targetUser, () => 'novo')).toThrow('Outro responsável');
  });
  it('rejeita app/versão desconhecidos', () => {
    expect(() => parseBackup({ ...exported(), app: 'outro' })).toThrow();
    expect(() => parseBackup({ ...exported(), schema_version: 3 })).toThrow();
  });
  it('rejeita arquivos acima de 5 MB', () => {
    expect(() => parseBackupText(' '.repeat(MAX_BACKUP_BYTES + 1))).toThrow('5 MB');
  });
  it('rejeita datas inexistentes, valores em texto e IDs de login', () => {
    for (const change of [{ date: '2026-02-30' }, { amount_cents: '500,00' }, { paid_by_user_id: sourceUser }]) {
      const b = exported(); const tx = b.data.transactions[0];
      if (!tx) throw new Error('Fixture inválida');
      Object.assign(tx, change); expect(() => parseBackup(b)).toThrow();
    }
  });
  it('rejeita referências ausentes, duplicadas e links de script', () => {
    const b = exported(); b.data.cards = [];
    expect(() => parseBackup(b)).toThrow();
    const duplicate = exported(); const row = duplicate.data.transactions[0];
    if (!row) throw new Error('Fixture inválida');
    duplicate.data.transactions.push({ ...row }); expect(() => parseBackup(duplicate)).toThrow();
    const unsafe = exported(); const item = unsafe.data.home_items[0];
    if (!item) throw new Error('Fixture inválida');
    item['link'] = 'javascript:alert(1)'; expect(() => parseBackup(unsafe)).toThrow();
  });
  it('CSV usa ponto e vírgula, vírgula decimal e neutraliza fórmulas', () => {
    const b = exported(); const tx = b.data.transactions[0];
    if (!tx) throw new Error('Fixture inválida');
    tx['description'] = '=HYPERLINK("teste"); compra';
    const csv = backupCsv(b);
    expect(csv).toContain('data;descrição;categoria;escopo;valor');
    expect(csv).toContain('2026-12-07;"\'=HYPERLINK(""teste""); compra";"Casa";pessoal;500,00');
    expect(backupFilename(b)).toBe('casa-ape-backup-2026-12-05.json');
  });
  it('mantém saldo inicial e total guardado e identifica casa com dados', () => {
    const b = exported(); expect(hasFinancialData(b)).toBe(true);
    expect(b.data.households[0]).toMatchObject({ opening_balance_cents: 80000, home_list_saved_cents: 50000 });
    for (const t of backupTables) if (t !== 'households') b.data[t] = [];
    expect(hasFinancialData(b)).toBe(true);
    const h = b.data.households[0]; if (!h) throw new Error('Fixture inválida');
    h['opening_balance_cents'] = 0; h['home_list_saved_cents'] = 0;
    expect(hasFinancialData(b)).toBe(false);
  });
});
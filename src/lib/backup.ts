import { dataTables, type Snapshot } from './casa-types';
import { backupTables, rowSpecs, assumptionSpec, parseBackup, parseBackupText, personFields, references, MAX_BACKUP_BYTES, type Backup, type BackupTable, type PortableRow } from './backup-schema';

export function exportBackup(snapshot: Snapshot, householdId: string, userId: string, exportedAt = new Date().toISOString()): Backup {
  const house = snapshot.households.find(h => h.id === householdId);
  if (!house) throw new Error('Casa não encontrada.');
  const rows = {} as Record<BackupTable, PortableRow[]>;
  for (const t of backupTables) rows[t] = snapshot[t].filter(r => t === 'households' ? 'id' in r && r.id === householdId : 'household_id' in r && r.household_id === householdId);
  const ids = new Map<string, string>();
  for (const t of backupTables) rows[t].forEach((r, i) => { if (typeof r['id'] === 'string' && t !== 'households') ids.set(r['id'], `${t}-${i + 1}`); });
  const people = new Map<string, string>([[userId, 'eu']]);
  const person = (id: unknown) => {
    if (typeof id !== 'string') throw new Error('Responsável inválido.');
    let label = people.get(id);
    if (!label) { label = `parceiro:${people.size}`; people.set(id, label); }
    return label;
  };
  const ref = (id: unknown) => {
    if (id === null) return null;
    if (typeof id !== 'string' || !ids.has(id)) throw new Error('Há uma ligação que você não pode exportar.');
    return ids.get(id);
  };
  const data = {} as Backup['data'];
  for (const t of backupTables) data[t] = rows[t].map(row => {
    const clean: PortableRow = {};
    for (const field of Object.keys(rowSpecs[t].fields ?? {})) {
      if (personFields.some(f => f === field)) clean[field] = person(row[field]);
      else if (field === 'id') clean[field] = ref(row[field]);
      else if (references[field]) clean[field] = ref(row[field]);
      else if (field === 'assumptions') {
        const a = row[field];
        if (!a || typeof a !== 'object' || Array.isArray(a)) throw new Error('Premissas inválidas.');
        const safe: PortableRow = {};
        for (const key of Object.keys(assumptionSpec.fields ?? {})) {
          const v = (a as PortableRow)[key];
          if (v === undefined) continue;
          if (key === 'contract_ids') safe[key] = Object.fromEntries(Object.entries(v as PortableRow).map(([k, id]) => [k, ref(id)]));
          else if (key === 'contract' && v && typeof v === 'object') {
            const fields = assumptionSpec.fields?.['contract']?.fields ?? {};
            safe[key] = Object.fromEntries(Object.keys(fields).map(k => [k, (v as PortableRow)[k]]));
          } else safe[key] = v;
        }
        clean[field] = safe;
      } else clean[field] = row[field];
    }
    return clean;
  });
  const backup = parseBackup({ app: 'casa-ape', schema_version: 1, exported_at: exportedAt, data });
  if (new TextEncoder().encode(JSON.stringify(backup, null, 2)).byteLength > MAX_BACKUP_BYTES) throw new Error('Os dados ultrapassam o limite de 5 MB desta versão.');
  return backup;
}

/** Normalize the RPC's identity-free household projection only inside the exporter. */
export function exportProjectedBackup(input: unknown, householdId: string, userId: string): Backup {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Dados de backup inválidos.');
  const projected = input as Record<string, unknown>;
  const rows: Record<string, unknown[]> = Object.fromEntries(dataTables.map(t => [t, []]));
  for (const t of backupTables) {
    const items = projected[t];
    if (!Array.isArray(items)) throw new Error('Dados de backup inválidos.');
    rows[t] = items.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Registro de backup inválido.');
      return t === 'households' ? { ...item, id: householdId, created_by: userId } : { ...item, household_id: householdId };
    });
  }
  return exportBackup(rows as Snapshot, householdId, userId);
}

/** Pure reconstruction for mock round-trip tests, never a database write. SQL performs the real ID allocation. */
export function restoreBackupForTest(backup: Backup, householdId: string, userId: string, newId: () => string): Snapshot {
  const b = parseBackup(backup);
  if (backupTables.some(t => b.data[t].some(r => personFields.some(f => r[f] !== undefined && r[f] !== 'eu')))) throw new Error('Outro responsável não pode ser importado na versão 1.');
  const ids = new Map<string, string>();
  for (const t of backupTables) for (const r of b.data[t]) if (typeof r['id'] === 'string') ids.set(r['id'], newId());
  const result: Record<string, unknown[]> = { profiles: [], household_members: [] };
  for (const t of backupTables) result[t] = b.data[t].map(r => {
    const out: PortableRow = { ...r, household_id: householdId, created_by: userId };
    if (t === 'households') { delete out['household_id']; out['id'] = householdId; }
    if (typeof r['id'] === 'string') out['id'] = ids.get(r['id']);
    for (const f of personFields) if (f in r) out[f] = userId;
    for (const f of Object.keys(references)) if (typeof r[f] === 'string') out[f] = ids.get(r[f]);
    if (t === 'property_plan') {
      const a = r['assumptions'] as PortableRow;
      out['assumptions'] = { ...a, ...(a['contract_ids'] ? { contract_ids: Object.fromEntries(Object.entries(a['contract_ids'] as PortableRow).map(([k, id]) => [k, ids.get(String(id))])) } : {}) };
    }
    return out;
  });
  return result as Snapshot;
}

const csvCell = (value: string) => {
  const safe = /^[\s]*[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
};
export function backupCsv(backup: Backup) {
  const names = new Map(backup.data.categories.map(r => [r['id'], String(r['name'])]));
  return '\uFEFFdata;descrição;categoria;escopo;valor\r\n' + backup.data.transactions.map(r => [String(r['date']), csvCell(String(r['description'])), csvCell(names.get(r['category_id']) ?? ''), r['scope'] === 'house' ? 'casa' : 'pessoal', (Number(r['amount_cents']) / 100).toFixed(2).replace('.', ',')].join(';')).join('\r\n');
}
export const backupFilename = (backup: Backup) => `casa-ape-backup-${backup.exported_at.slice(0, 10)}.json`;
export function downloadBackupFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const backupBlob = (backup: Backup) => new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
export { parseBackupText };
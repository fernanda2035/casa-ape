// @vitest-environment node
// All database work below runs in a disposable, in-memory PostgreSQL instance.
// No Supabase client, network connection, real account or production write is used.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apartmentScopedTables, backupTables, backupTablesV1, rowSpecs, backupSpec, backupSpecV1, type Backup, type FieldSpec } from '@/lib/backup-schema';
import { exportBackup } from '@/lib/backup';
import { monthlyLedger } from '@/lib/monthly-ledger';
import type { Snapshot } from '@/lib/casa-types';
import { backupFixture, sourceHouse, sourceUser, targetHouse, targetUser, partnerUser, sourceApartment } from './backup-fixture';

/** A marked part of a migration in supabase/migrations (functions only; the mock tables below stand in for the schema). */
function migrationSection(file: string, marker: string) {
  const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
  const start = sql.indexOf(`-- >>> ${marker}`); const end = sql.indexOf(`-- <<< ${marker}`);
  if (start < 0 || end < start) throw new Error(`Trecho "${marker}" não encontrado em ${file}.`);
  return sql.slice(start, end);
}
const backupV2Sql = () => migrationSection('20261126000016_apartments.sql', 'backup v2');
/** The same household as a version 1 file: no apartments table and no apartment_id. */
function asV1(backup: Backup) {
  const data = Object.fromEntries(backupTablesV1.map(t => [t, backup.data[t].map(row => {
    const { apartment_id: _ignored, ...rest } = row; return (apartmentScopedTables as readonly string[]).includes(t) ? rest : row;
  })]));
  return { app: 'casa-ape', schema_version: 1, exported_at: backup.exported_at, data };
}

const db = new PGlite();
const portable = () => exportBackup(backupFixture(), sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
function columnType(name: string, spec: FieldSpec) {
  if (name === 'id' || name === 'created_by' || name.endsWith('_id')) return 'uuid';
  if (spec.type === 'boolean') return 'boolean';
  if (spec.type === 'number') return spec.integer ? 'bigint' : 'numeric';
  if (spec.type === 'object' || spec.type === 'array') return 'jsonb';
  if (spec.format === 'date' || spec.format === 'month') return 'date';
  return 'text';
}
async function signIn(user: string) { await db.query("SELECT set_config('test.user_id',$1,false)", [user]); }
async function readDestination() {
  const r = await db.query<{ value: Snapshot; revision: string }>('SELECT public.read_household_backup($1) AS value, public.household_backup_revision($1) AS revision', [targetHouse]);
  const row = r.rows[0]; if (!row) throw new Error('Snapshot ausente'); return { rows: row.value, revision: row.revision };
}
async function importLocal(backup = portable(), confirmation = '') {
  const state = await readDestination();
  return db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(backup), state.revision, confirmation]);
}
beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user_id',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated,anon; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon;
    CREATE TABLE public.households(id uuid PRIMARY KEY, name text NOT NULL, opening_balance_cents bigint NOT NULL DEFAULT 0, home_list_saved_cents bigint NOT NULL DEFAULT 0, created_by uuid NOT NULL);
    CREATE TABLE public.household_members(household_id uuid REFERENCES public.households(id),user_id uuid,role text,PRIMARY KEY(household_id,user_id));
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid()) $$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') $$;
    CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),household_id uuid,user_id uuid,action text,table_name text,row_id text,at timestamptz DEFAULT now());`);
  for (const table of backupTables) {
    if (table === 'households') continue;
    const fields = rowSpecs[table].fields ?? {};
    const columns = Object.entries(fields).map(([name, spec]) => `${name} ${columnType(name, spec)} ${spec.nullable ? '' : 'NOT NULL'} ${name === 'id' ? 'PRIMARY KEY' : ''}`);
    columns.push('household_id uuid NOT NULL REFERENCES public.households(id)');
    await db.exec(`CREATE TABLE public.${table}(${columns.join(',')});`);
  }
  await db.exec(`ALTER TABLE public.transactions ADD CONSTRAINT tx_category FOREIGN KEY(category_id) REFERENCES public.categories(id);
    ALTER TABLE public.transactions ADD CONSTRAINT tx_card FOREIGN KEY(card_id) REFERENCES public.cards(id);
    ALTER TABLE public.financial_payments ADD CONSTRAINT payment_target FOREIGN KEY(transaction_id) REFERENCES public.transactions(id);
    CREATE FUNCTION public.reject_mock_transaction() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.description='Falhar no teste' THEN RAISE EXCEPTION 'Falha simulada'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER mock_failure BEFORE INSERT ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.reject_mock_transaction();`);
  for (const table of backupTables) {
    const h = table === 'households' ? 'id' : 'household_id';
    const scoped = rowSpecs[table].fields?.['scope'] ? ` AND (scope='house' OR created_by=auth.uid() OR public.is_owner(${h}))` : '';
    await db.exec(`GRANT SELECT,INSERT,UPDATE,DELETE ON public.${table} TO authenticated;
      ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY read_rows ON public.${table} FOR SELECT TO authenticated USING(public.is_member(${h})${scoped});`);
  }
  await db.exec(readFileSync('supabase/migrations/20261126000009_portable_household_backup_v1.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261126000010_backup_import_static_commands.sql', 'utf8'));
  await db.exec(backupV2Sql());
  await db.exec(migrationSection('20261126000017_safer_access_rules.sql', 'backup mensagens'));
  await db.exec(migrationSection('20261126000018_invite_and_calculations.sql', 'backup spec'));
  await db.exec(migrationSection('20261126000019_neutral_language_pronoun.sql', 'backup spec pessoa'));
  await db.query('INSERT INTO public.households(id,name,created_by) VALUES($1,$2,$3)', [targetHouse, 'Destino vazio', targetUser]);
  await db.query('INSERT INTO public.household_members VALUES($1,$2,$3)', [targetHouse, targetUser, 'owner']);
  await db.exec('SET ROLE authenticated'); await signIn(targetUser);
}, 60000);
afterAll(async () => { await db.close(); });

describe('RPC real executada só em PostgreSQL local descartável', () => {
  it('não executa SQL dinâmico na função privilegiada', async () => {
    const result = await db.query<{ body: string }>("SELECT prosrc AS body FROM pg_proc WHERE oid='public.import_household_backup(uuid,jsonb,text,text)'::regprocedure");
    expect(result.rows[0]?.body).toBeTruthy();
    expect(result.rows[0]?.body).not.toMatch(/\bEXECUTE\b/i);
  });
  it('rejeita nomes de campos maliciosos sem alterar o destino', async () => {
    const before = await readDestination();
    const b = portable();
    const row = b.data.transactions[0];
    if (!row) throw new Error('Fixture inválida');
    row['description); DELETE FROM public.households; --'] = 'ataque';
    await expect(importLocal(b, 'SUBSTITUIR')).rejects.toThrow('Backup inválido');
    expect(await readDestination()).toEqual(before);
  });
  it('trata texto semelhante a SQL como dado, nunca como comando', async () => {
    const b = portable();
    const row = b.data.transactions[0];
    if (!row) throw new Error('Fixture inválida');
    const text = "Compra'); DELETE FROM public.households; --";
    row['description'] = text;
    await importLocal(b, 'SUBSTITUIR');
    const { rows } = await readDestination();
    expect(rows.transactions.some(t => t.description === text)).toBe(true);
    expect(rows.households).toHaveLength(1);
    await db.exec('RESET ROLE');
    for (const table of [...backupTables].reverse()) {
      if (table !== 'households') await db.query(`DELETE FROM public.${table} WHERE household_id=$1`, [targetHouse]);
    }
    await db.query('UPDATE public.households SET name=$1, opening_balance_cents=0, home_list_saved_cents=0 WHERE id=$2', ['Destino vazio', targetHouse]);
    await db.exec('SET ROLE authenticated');
  });
  it('não permite importar na casa de outra pessoa', async () => {
    const before = await readDestination();
    await expect(db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [sourceHouse, JSON.stringify(portable()), before.revision, 'SUBSTITUIR'])).rejects.toThrow('Só a pessoa responsável pela casa pode importar.');
    expect(await readDestination()).toEqual(before);
  });
  it('usa exatamente a mesma especificação que o Zod e esconde a revisão interna', async () => {
    const spec = await db.query<{ v1: unknown; v2: unknown }>('SELECT public.backup_spec_v1() AS v1, public.backup_spec_v2() AS v2');
    expect(spec.rows[0]?.v1).toEqual(backupSpecV1);
    expect(spec.rows[0]?.v2).toEqual(backupSpec);
    await expect(db.query('SELECT public._household_revision($1)', [targetHouse])).rejects.toThrow('permission denied');
  });
  it('a leitura da casa nunca retorna id nem created_by', async () => {
    const { rows } = await readDestination();
    expect(Object.keys(rows.households[0] ?? {}).sort()).toEqual(['home_list_saved_cents', 'name', 'opening_balance_cents']);
  });
  it('importa em casa vazia com novos IDs e mesmos totais/Previsão', async () => {
    await importLocal();
    const { rows } = await readDestination();
    for (const t of backupTables) expect(rows[t].length).toBe(portable().data[t].length);
    expect(rows.transactions[0]?.created_by).toBe(targetUser);
    expect(rows.transactions[0]?.id).not.toBe(backupFixture().transactions[0]?.id);
    expect(rows.transactions.reduce((s, r) => s + r.amount_cents, 0)).toBe(350000);
    const entry = rows.property_commitments.filter(r => r.kind === 'entrada').reduce((s, r) => s + r.amount_cents, 0) + rows.property_series.filter(r => r.kind === 'entrada').reduce((s, r) => s + r.monthly_cents * r.qty, 0);
    expect(entry).toBe(1500000);
    expect(monthlyLedger(rows, targetUser)).toEqual(monthlyLedger(backupFixture(), sourceUser));
  });
  it('exige SUBSTITUIR para casa com dados e preserva tudo ao recusar', async () => {
    const before = await readDestination();
    await expect(importLocal()).rejects.toThrow('SUBSTITUIR');
    expect(await readDestination()).toEqual(before);
  });
  it('desfaz exclusões e inserções se um registro falhar no meio', async () => {
    const before = await readDestination(); const bad = portable();
    const row = bad.data.transactions[0]; if (!row) throw new Error('Fixture inválida');
    row['description'] = 'Falhar no teste';
    await expect(importLocal(bad, 'SUBSTITUIR')).rejects.toThrow('Falha simulada');
    expect(await readDestination()).toEqual(before);
  });
  it('revalida outros responsáveis dentro da função, sem depender da tela', async () => {
    const b = portable(); const row = b.data.transactions[0]; if (!row) throw new Error('Fixture inválida');
    row['paid_by_user_id'] = 'pessoa:1';
    await expect(importLocal(b, 'SUBSTITUIR')).rejects.toThrow('outra pessoa');
  });
  it('bloqueia revisão desatualizada, evitando apagar alterações posteriores ao backup', async () => {
    await expect(db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(portable()), 'desatualizada', 'SUBSTITUIR'])).rejects.toThrow('A casa mudou');
  });
  it('rejeita arquivo com campos desconhecidos ou ligação ausente no SQL', async () => {
    const b = portable(); const row = b.data.transactions[0]; if (!row) throw new Error('Fixture inválida');
    row['token'] = 'nao-permitido'; await expect(importLocal(b, 'SUBSTITUIR')).rejects.toThrow('Backup inválido');
    delete row['token']; row['category_id'] = 'categories-999'; await expect(importLocal(b, 'SUBSTITUIR')).rejects.toThrow('Ligação ausente');
  });
  it('registra pessoa, instante e contagens sem valores financeiros', async () => {
    await importLocal(portable(), 'SUBSTITUIR');
    await db.exec('RESET ROLE');
    const audit = await db.query<{ user_id: string; at: Date; import_counts: Record<string, number> }>("SELECT user_id,at,import_counts FROM public.audit_log WHERE action='IMPORT_BACKUP' ORDER BY at DESC LIMIT 1");
    const row = audit.rows[0]; if (!row) throw new Error('Auditoria ausente');
    expect(row.user_id).toBe(targetUser); expect(row.at).toBeTruthy();
    expect(row.import_counts['transactions']).toBe(2);
    expect(Object.keys(row.import_counts).sort()).toEqual([...backupTables].sort());
    expect(JSON.stringify(row.import_counts)).not.toContain('amount_cents');
    await db.exec('SET ROLE authenticated');
  });
  it('membro não importa; não membro não exporta; anon não executa', async () => {
    const ownerState = await readDestination();
    await db.exec('RESET ROLE');
    await db.query('INSERT INTO public.household_members VALUES($1,$2,$3)', [targetHouse, partnerUser, 'partner']);
    await db.exec('SET ROLE authenticated');
    await signIn(partnerUser);
    const partnerRows = await db.query<{ value: Snapshot }>('SELECT public.read_household_backup($1) AS value', [targetHouse]);
    expect(partnerRows.rows[0]?.value.cards).toHaveLength(0);
    await expect(db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(portable()), ownerState.revision, 'SUBSTITUIR'])).rejects.toThrow('Só a pessoa responsável pela casa pode importar.');
    await signIn(sourceUser); await expect(readDestination()).rejects.toThrow('Acesso negado');
    await db.exec('RESET ROLE; SET ROLE anon');
    await expect(db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(portable()), '', 'SUBSTITUIR'])).rejects.toThrow('permission denied');
    await db.exec('RESET ROLE');
    await db.query('DELETE FROM public.household_members WHERE user_id=$1', [partnerUser]);
    await db.exec('SET ROLE authenticated'); await signIn(targetUser);
  });
  it('importa um backup v1 criando o apê "Meu apê" com tudo dentro', async () => {
    const v1 = asV1(portable());
    expect(v1.data).not.toHaveProperty('apartments');
    const state = await readDestination();
    await db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(v1), state.revision, 'SUBSTITUIR']);
    const { rows } = await readDestination();
    expect(rows.apartments).toHaveLength(1);
    expect(rows.apartments[0]?.name).toBe('Meu apê');
    const apartmentId = rows.apartments[0]?.id;
    for (const t of apartmentScopedTables) {
      expect(rows[t].length).toBe(v1.data[t]?.length);
      expect(rows[t].every(row => row.apartment_id === apartmentId)).toBe(true);
    }
    expect(monthlyLedger(rows, targetUser)).toEqual(monthlyLedger(backupFixture(), sourceUser));
  });
  it('mantém dois apês separados ao exportar e importar', async () => {
    const two = backupFixture();
    const other = '00000000-0000-4000-8000-000000000007';
    two.apartments.push({ id: other, household_id: sourceHouse, name: 'Apê da praia', created_by: sourceUser, created_at: '2026-12-05T21:00:00.000Z', archived_at: null });
    two.property_plan.push({ ...two.property_plan[0]!, apartment_id: other, saved_today_cents: 777, assumptions: {} });
    two.apartment_fund_entries.push({ ...two.apartment_fund_entries[0]!, id: '00000000-0000-4000-8000-000000000008', apartment_id: other, amount_cents: 1234, description: 'Praia' });
    const backup = exportBackup(two, sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
    const state = await readDestination();
    await db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(backup), state.revision, 'SUBSTITUIR']);
    const { rows } = await readDestination();
    const beach = rows.apartments.find(a => a.name === 'Apê da praia'); const mine = rows.apartments.find(a => a.name === 'Meu apê');
    expect(beach && mine && beach.id !== mine.id).toBe(true);
    expect(rows.property_plan.find(p => p.apartment_id === beach?.id)?.saved_today_cents).toBe(777);
    expect(rows.apartment_fund_entries.filter(e => e.apartment_id === beach?.id).map(e => e.description)).toEqual(['Praia']);
    expect(rows.property_commitments.every(c => c.apartment_id === mine?.id)).toBe(true);
    expect(rows.property_series_payments.every(p => p.apartment_id === mine?.id)).toBe(true);
    expect(sourceApartment).not.toBe(mine?.id);
  });
  it('recusa parcela paga ligada a outro apê', async () => {
    const b = portable();
    b.data.apartments.push({ id: 'apartments-2', created_by: 'eu', name: 'Outro' });
    const paid = b.data.property_series_payments[0]; if (!paid) throw new Error('Fixture inválida');
    paid['apartment_id'] = 'apartments-2';
    const state = await readDestination();
    await expect(db.query('SELECT public.import_household_backup($1,$2::jsonb,$3,$4)', [targetHouse, JSON.stringify(b), state.revision, 'SUBSTITUIR'])).rejects.toThrow('outro apê');
  });
  it('impede substituir uma casa com mais de um membro', async () => {
    await db.exec('RESET ROLE');
    await db.query('INSERT INTO public.household_members VALUES($1,$2,$3)', [targetHouse, partnerUser, 'partner']);
    await db.exec('SET ROLE authenticated'); await signIn(targetUser);
    const before = await readDestination();
    await expect(importLocal(portable(), 'SUBSTITUIR')).rejects.toThrow('único membro');
    expect(await readDestination()).toEqual(before);
    await db.exec('RESET ROLE');
    await db.query('DELETE FROM public.household_members WHERE user_id=$1', [partnerUser]);
    await db.exec('SET ROLE authenticated');
  });
});
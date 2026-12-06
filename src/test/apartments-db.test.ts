// @vitest-environment node
// Disposable in-memory PostgreSQL only: runs the schema part of the apartments migration
// over tables shaped like the base schema. No Supabase client, network or real account.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const owner = '00000000-0000-4000-8000-0000000000a1';
const partner = '00000000-0000-4000-8000-0000000000a2';
const stranger = '00000000-0000-4000-8000-0000000000a3';
const withData = '00000000-0000-4000-8000-0000000000c1';
const personalOnly = '00000000-0000-4000-8000-0000000000c2';
const otherHouse = '00000000-0000-4000-8000-0000000000c3';
const series = '00000000-0000-4000-8000-0000000000d1';

function apartmentsSchemaSql() {
  const sql = readFileSync('supabase/migrations/20261126000016_apartments.sql', 'utf8');
  const end = sql.indexOf('-- >>> backup v2');
  if (end < 0) throw new Error('Marcador do backup v2 não encontrado.');
  return sql.slice(0, end);
}
async function as(user: string | null) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('test.user', $1, false)", [user ?? '']);
  if (user) await db.exec('SET ROLE authenticated');
}
const apartmentsOf = async (h: string) => (await db.query<{ id: string; name: string }>('SELECT id, name FROM public.apartments WHERE household_id=$1 ORDER BY created_at, name', [h])).rows;

beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, anon; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
    CREATE TABLE public.households(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, created_by uuid NOT NULL, apartment_enabled boolean NOT NULL DEFAULT true);
    CREATE TABLE public.household_members(household_id uuid REFERENCES public.households(id) ON DELETE CASCADE, user_id uuid, role text, PRIMARY KEY(household_id, user_id));
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid()) $$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') $$;
    CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid, user_id uuid, action text NOT NULL, table_name text NOT NULL, row_id text NOT NULL, at timestamptz NOT NULL DEFAULT now());
    CREATE FUNCTION public.audit_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
    -- Same keys as the base schema (default constraint names included).
    CREATE TABLE public.property_plan(household_id uuid PRIMARY KEY REFERENCES public.households(id) ON DELETE CASCADE, saved_today_cents bigint NOT NULL DEFAULT 0, assumptions jsonb NOT NULL DEFAULT '{}', created_by uuid NOT NULL DEFAULT auth.uid());
    CREATE TABLE public.property_commitments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE, name text NOT NULL, amount_cents bigint NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid());
    CREATE TABLE public.property_series(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE, name text NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid());
    CREATE TABLE public.property_series_payments(household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE, series_id uuid NOT NULL REFERENCES public.property_series(id) ON DELETE CASCADE, month date NOT NULL, paid boolean NOT NULL DEFAULT true, created_by uuid NOT NULL DEFAULT auth.uid(), PRIMARY KEY(series_id, month));
    CREATE TABLE public.works_progress(household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE, month date NOT NULL, estimated_pct numeric NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid(), PRIMARY KEY(household_id, month));
    CREATE TABLE public.apartment_fund_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE, entry_date date NOT NULL DEFAULT '2026-01-01', amount_cents bigint NOT NULL, created_by uuid NOT NULL);
    CREATE INDEX apartment_fund_household_idx ON public.apartment_fund_entries(household_id);`);
  for (const t of ['property_plan', 'property_commitments', 'property_series', 'property_series_payments', 'works_progress']) {
    await db.exec(`CREATE TRIGGER ${t}_audit AFTER INSERT OR UPDATE OR DELETE ON public.${t} FOR EACH ROW EXECUTE FUNCTION public.audit_row();
      ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY; GRANT SELECT, INSERT, UPDATE, DELETE ON public.${t} TO authenticated;
      CREATE POLICY ${t}_read ON public.${t} FOR SELECT TO authenticated USING (public.is_member(household_id));
      CREATE POLICY ${t}_write ON public.${t} FOR ALL TO authenticated USING (public.is_owner(household_id)) WITH CHECK (public.is_owner(household_id));`);
  }
  // Supabase grants everything on new public tables by default; the migration must take it back.
  await db.exec('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated, anon');
  // Data that existed before the migration.
  await db.query(`INSERT INTO public.households(id, name, created_by, apartment_enabled) VALUES ($1,'Casa',$4,true), ($2,'Pessoal',$5,false), ($3,'Outra',$5,false)`, [withData, personalOnly, otherHouse, owner, stranger]);
  await db.query(`INSERT INTO public.household_members VALUES ($1,$2,'owner'), ($1,$3,'partner'), ($4,$5,'owner')`, [withData, owner, partner, otherHouse, stranger]);
  await db.query('INSERT INTO public.property_plan(household_id, saved_today_cents, created_by) VALUES ($1, 500, $2)', [withData, owner]);
  await db.query(`INSERT INTO public.property_series(id, household_id, name, created_by) VALUES ($1,$2,'Mensais',$3)`, [series, withData, owner]);
  await db.query(`INSERT INTO public.property_series_payments(household_id, series_id, month, created_by) VALUES ($1,$2,'2027-01-01',$3)`, [withData, series, owner]);
  await db.query(`INSERT INTO public.works_progress(household_id, month, estimated_pct, created_by) VALUES ($1,'2027-01-01',10,$2)`, [withData, owner]);
  await db.query('INSERT INTO public.apartment_fund_entries(household_id, amount_cents, created_by) VALUES ($1, 100, $2), ($3, 200, $4)', [withData, owner, otherHouse, stranger]);
  await db.exec(apartmentsSchemaSql());
}, 60000);
afterAll(async () => { await db.close(); });

describe('Migração dos apês, PostgreSQL local', () => {
  it('cria "Meu apê" onde há dados ou área de apê e liga as linhas existentes a ele', async () => {
    const [mine] = await apartmentsOf(withData);
    expect(mine?.name).toBe('Meu apê');
    expect(await apartmentsOf(otherHouse)).toHaveLength(1); // área desligada, mas com caixinha
    expect(await apartmentsOf(personalOnly)).toHaveLength(0);
    for (const t of ['property_plan', 'property_series', 'property_series_payments', 'works_progress']) {
      const r = await db.query<{ apartment_id: string }>(`SELECT apartment_id FROM public.${t} WHERE household_id=$1`, [withData]);
      expect(r.rows.map((x) => x.apartment_id)).toEqual([mine?.id]);
    }
    const nulls = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name='apartment_id' AND is_nullable='YES' AND table_schema='public'");
    expect(nulls.rows[0]?.n).toBe(0);
  });
  it('membro (não responsável) lê os apês, mas não cria, renomeia nem exclui', async () => {
    await as(partner);
    expect(await apartmentsOf(withData)).toHaveLength(1);
    await expect(db.query("INSERT INTO public.apartments(household_id, name) VALUES ($1, 'De outro membro')", [withData])).rejects.toThrow('row-level security');
    expect((await db.query("UPDATE public.apartments SET name='x' WHERE household_id=$1", [withData])).affectedRows).toBe(0);
    expect((await db.query('DELETE FROM public.apartments WHERE household_id=$1', [withData])).affectedRows).toBe(0);
    await as(stranger);
    expect(await apartmentsOf(withData)).toHaveLength(0);
    await as(null);
  });
  it('a pessoa responsável cria um segundo apê; um contrato por apê; dados não vão para o apê de outra casa', async () => {
    await as(owner);
    const created = await db.query<{ id: string }>("INSERT INTO public.apartments(household_id, name) VALUES ($1, 'Apê da praia') RETURNING id", [withData]);
    const beach = created.rows[0]!.id;
    await expect(db.query("UPDATE public.apartments SET household_id=$1 WHERE id=$2", [otherHouse, beach])).rejects.toThrow('permission denied');
    await db.query('INSERT INTO public.property_plan(household_id, apartment_id, saved_today_cents) VALUES ($1,$2,700)', [withData, beach]);
    await expect(db.query('INSERT INTO public.property_plan(household_id, apartment_id) VALUES ($1,$2)', [withData, beach])).rejects.toThrow('property_plan_pkey');
    await db.query(`INSERT INTO public.works_progress(household_id, apartment_id, month, estimated_pct) VALUES ($1,$2,'2027-01-01',50)`, [withData, beach]);
    await as(null);
    const [foreign] = await apartmentsOf(otherHouse);
    await expect(db.query(`INSERT INTO public.property_series(household_id, apartment_id, name, created_by) VALUES ($1,$2,'x',$3)`, [withData, foreign!.id, owner])).rejects.toThrow('property_series_apartment_fkey');
    await expect(db.query(`INSERT INTO public.property_series_payments(household_id, apartment_id, series_id, month, created_by) VALUES ($1,$2,$3,'2027-02-01',$4)`, [withData, beach, series, owner])).rejects.toThrow('property_series_payments_series_apartment_fkey');
    const plans = await db.query<{ saved_today_cents: number }>('SELECT saved_today_cents FROM public.property_plan WHERE household_id=$1 ORDER BY saved_today_cents', [withData]);
    expect(plans.rows.map((r) => Number(r.saved_today_cents))).toEqual([500, 700]);
  });
  it('excluir um apê apaga só o contrato, obra e caixinha dele', async () => {
    const [mine, beach] = await apartmentsOf(withData);
    await as(owner);
    await db.query('DELETE FROM public.apartments WHERE id=$1', [beach!.id]);
    await as(null);
    const left = await db.query<{ apartment_id: string }>('SELECT apartment_id FROM public.property_plan WHERE household_id=$1 UNION ALL SELECT apartment_id FROM public.works_progress WHERE household_id=$1', [withData]);
    expect(left.rows.map((r) => r.apartment_id)).toEqual([mine!.id, mine!.id]);
  });
  it('ativar a área de apê sem nenhum apê cria "Meu apê" ao fim da transação', async () => {
    await db.query('UPDATE public.households SET apartment_enabled=true WHERE id=$1', [personalOnly]);
    expect((await apartmentsOf(personalOnly)).map((a) => a.name)).toEqual(['Meu apê']);
    // Created and turned off in the same transaction (create_personal_workspace): no leftover apartment.
    await db.exec(`BEGIN; INSERT INTO public.households(id, name, created_by) VALUES ('00000000-0000-4000-8000-0000000000c9','Só eu','${stranger}');
      UPDATE public.households SET apartment_enabled=false WHERE id='00000000-0000-4000-8000-0000000000c9'; COMMIT;`);
    expect(await apartmentsOf('00000000-0000-4000-8000-0000000000c9')).toHaveLength(0);
  });
});

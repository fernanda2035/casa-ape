// @vitest-environment node
// Disposable in-memory PostgreSQL for the investments migration; no Supabase client, network or real account.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const me = '00000000-0000-4000-8000-0000000000a1';
const other = '00000000-0000-4000-8000-0000000000a2';
const house = '00000000-0000-4000-8000-0000000000c1';
const project = '00000000-0000-4000-8000-0000000000e1';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function as(user: string | null) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('test.user', $1, false)", [user ?? '']);
  if (user) await db.exec('SET ROLE authenticated');
}
async function failure(sql: string, params: unknown[] = []) {
  try { await db.query(sql, params); } catch (cause) { return cause as { code?: string; message: string }; }
  throw new Error('Era para falhar.');
}
const rows = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const record = (entry: string, kind: string, amount: number, personal: boolean) =>
  db.query('SELECT public.record_investment_entry($1,$2,$3,$4,$5,$6,$7)', [entry, project, kind, amount, '2027-01-10', '', personal]);

beforeAll(async () => {
  // Same columns, grants and read rules as the real tables (migrations 11 and 17), reduced to what the new migration uses.
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, anon; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
    CREATE TABLE auth.users(id uuid PRIMARY KEY); GRANT SELECT ON auth.users TO authenticated;
    CREATE TABLE public.households(id uuid PRIMARY KEY);
    CREATE TABLE public.household_members(household_id uuid, user_id uuid, role text, PRIMARY KEY(household_id, user_id));
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid()) $$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') $$;
    CREATE TABLE public.categories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, name text NOT NULL, kind text NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid(), UNIQUE(household_id, id));
    CREATE UNIQUE INDEX categories_household_name_idx ON public.categories(household_id, lower(name));
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY; GRANT SELECT, INSERT ON public.categories TO authenticated;
    CREATE POLICY categories_read ON public.categories FOR SELECT TO authenticated USING (public.is_member(household_id));
    CREATE POLICY categories_insert ON public.categories FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = auth.uid());
    CREATE TABLE public.transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, date date NOT NULL, description text NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents > 0),
      category_id uuid NOT NULL, paid_by_user_id uuid NOT NULL DEFAULT auth.uid(), scope text NOT NULL, nature text NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid(),
      FOREIGN KEY (household_id, category_id) REFERENCES public.categories(household_id, id));
    ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY; GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;
    CREATE POLICY tx_read ON public.transactions FOR SELECT TO authenticated USING (public.is_member(household_id) AND (scope='house' OR created_by=auth.uid() OR public.is_owner(household_id)));
    CREATE POLICY tx_insert ON public.transactions FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by=auth.uid() AND (scope='house' OR paid_by_user_id=auth.uid()));
    CREATE POLICY tx_update ON public.transactions FOR UPDATE TO authenticated USING (public.is_member(household_id) AND (scope='house' OR created_by=auth.uid()));
    CREATE POLICY tx_delete ON public.transactions FOR DELETE TO authenticated USING (public.is_member(household_id) AND (created_by=auth.uid() OR public.is_owner(household_id)));
    CREATE TABLE public.investment_projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), created_by uuid NOT NULL DEFAULT auth.uid(),
      name text NOT NULL, kind text NOT NULL, target_cents bigint NOT NULL DEFAULT 0, target_date date, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id, household_id));
    GRANT SELECT, INSERT, DELETE ON public.investment_projects TO authenticated; GRANT UPDATE(name, kind, target_cents, target_date) ON public.investment_projects TO authenticated;
    ALTER TABLE public.investment_projects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY investment_projects_read ON public.investment_projects FOR SELECT TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
    CREATE POLICY investment_projects_insert ON public.investment_projects FOR INSERT TO authenticated WITH CHECK(created_by=(select auth.uid()) AND public.is_member(household_id));
    CREATE POLICY investment_projects_update ON public.investment_projects FOR UPDATE TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id)) WITH CHECK(created_by=(select auth.uid()) AND public.is_member(household_id));
    CREATE TABLE public.investment_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), project_id uuid NOT NULL,
      created_by uuid NOT NULL DEFAULT auth.uid(), kind text NOT NULL CHECK(kind IN ('deposit','withdrawal','yield')), entry_date date NOT NULL,
      amount_cents bigint NOT NULL CHECK(amount_cents<>0 AND (kind='yield' OR amount_cents>0)), description text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY(project_id,household_id) REFERENCES public.investment_projects(id,household_id) ON DELETE CASCADE);
    GRANT SELECT, INSERT, DELETE ON public.investment_entries TO authenticated;
    ALTER TABLE public.investment_entries ENABLE ROW LEVEL SECURITY;
    CREATE POLICY investment_entries_read ON public.investment_entries FOR SELECT TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
    CREATE POLICY investment_entries_insert ON public.investment_entries FOR INSERT TO authenticated WITH CHECK(created_by=(select auth.uid()) AND public.is_member(household_id) AND EXISTS(SELECT 1 FROM public.investment_projects p WHERE p.id=project_id AND p.household_id=investment_entries.household_id AND p.created_by=(select auth.uid())));
    CREATE POLICY investment_entries_delete ON public.investment_entries FOR DELETE TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
    -- Stand-in for the backup importer: it deletes and recreates the household's lançamentos.
    CREATE FUNCTION public.import_household_backup(h uuid, payload jsonb, expected_revision text, confirmation text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
    BEGIN DELETE FROM public.transactions WHERE household_id = h; RETURN '{}'::jsonb; END $$;`);
  await db.query('INSERT INTO auth.users VALUES ($1), ($2)', [me, other]);
  await db.query('INSERT INTO public.households VALUES ($1)', [house]);
  await db.query("INSERT INTO public.household_members VALUES ($1,$2,'owner'), ($1,$3,'partner')", [house, me, other]);
  await db.query("INSERT INTO public.investment_projects(id, household_id, created_by, name, kind) VALUES ($1,$2,$3,'CDB exemplo','investment')", [project, house, me]);
  await db.exec(readFileSync('supabase/migrations/20261126000023_investment_returns.sql', 'utf8'));
}, 60000);
afterAll(async () => { await db.close(); });

describe('Aporte e resgate ligados ao Pessoal, PostgreSQL local', () => {
  it('depósito com "Também lançar no meu Pessoal": despesa pessoal em "Investimentos" (criada) e o movimento guarda o lançamento', async () => {
    await as(me);
    await record(id(1), 'deposit', 123_456, true);
    const [entry] = await rows<{ transaction_id: string }>('SELECT transaction_id FROM public.investment_entries WHERE id=$1', [id(1)]);
    expect(entry?.transaction_id).toBeTruthy();
    expect(await rows('SELECT t.amount_cents::int AS amount, t.scope, t.paid_by_user_id AS payer, t.description, c.name, c.kind FROM public.transactions t JOIN public.categories c ON c.id=t.category_id WHERE t.id=$1', [entry?.transaction_id]))
      .toEqual([{ amount: 123_456, scope: 'personal', payer: me, description: 'Aporte: CDB exemplo', name: 'Investimentos', kind: 'expense' }]);
  });
  it('idempotente pelo id: repetir não cria outro movimento nem outro lançamento', async () => {
    await as(me);
    await record(id(1), 'deposit', 123_456, true);
    expect(await rows('SELECT count(*)::int AS n FROM public.transactions')).toEqual([{ n: 1 }]);
    expect(await rows('SELECT count(*)::int AS n FROM public.investment_entries')).toEqual([{ n: 1 }]);
  });
  it('depósito sem lançar no Pessoal: só o movimento', async () => {
    await as(me);
    await record(id(2), 'deposit', 500_000, false);
    expect(await rows('SELECT transaction_id FROM public.investment_entries WHERE id=$1', [id(2)])).toEqual([{ transaction_id: null }]);
    expect(await rows('SELECT count(*)::int AS n FROM public.transactions')).toEqual([{ n: 1 }]);
  });
  it('resgate vira receita pessoal; rendimento nunca vira lançamento', async () => {
    await as(me);
    await record(id(3), 'withdrawal', 100_000, true);
    await record(id(4), 'yield', 1_234, true);
    expect(await rows("SELECT c.name, c.kind FROM public.investment_entries e JOIN public.transactions t ON t.id=e.transaction_id JOIN public.categories c ON c.id=t.category_id WHERE e.id=$1", [id(3)]))
      .toEqual([{ name: 'Resgate de investimentos', kind: 'income' }]);
    expect(await rows('SELECT transaction_id FROM public.investment_entries WHERE id=$1', [id(4)])).toEqual([{ transaction_id: null }]);
  });
  it('mudar valor ou data em Lançar acompanha o movimento', async () => {
    await as(me);
    await db.query("UPDATE public.transactions SET amount_cents=200000, date='2027-01-12' WHERE id=(SELECT transaction_id FROM public.investment_entries WHERE id=$1)", [id(1)]);
    expect(await rows("SELECT amount_cents::int AS amount, entry_date::text AS date FROM public.investment_entries WHERE id=$1", [id(1)])).toEqual([{ amount: 200_000, date: '2027-01-12' }]);
  });
  it('apagar o movimento apaga o lançamento, e apagar o lançamento apaga o movimento', async () => {
    await as(me);
    const [linked] = await rows<{ t: string }>('SELECT transaction_id AS t FROM public.investment_entries WHERE id=$1', [id(1)]);
    await db.query('DELETE FROM public.investment_entries WHERE id=$1', [id(1)]);
    expect(await rows('SELECT 1 FROM public.transactions WHERE id=$1', [linked?.t])).toHaveLength(0);
    const [withdrawal] = await rows<{ t: string }>('SELECT transaction_id AS t FROM public.investment_entries WHERE id=$1', [id(3)]);
    await db.query('DELETE FROM public.transactions WHERE id=$1', [withdrawal?.t]);
    expect(await rows('SELECT 1 FROM public.investment_entries WHERE id=$1', [id(3)])).toHaveLength(0);
  });
  it('substituir por backup desliga os movimentos antes, e eles ficam', async () => {
    await as(me);
    await record(id(5), 'deposit', 300_000, true);
    await db.query("SELECT public.import_household_backup($1, '{}'::jsonb, '', '')", [house]);
    expect(await rows('SELECT transaction_id FROM public.investment_entries WHERE id=$1', [id(5)])).toEqual([{ transaction_id: null }]);
    expect(await rows('SELECT count(*)::int AS n FROM public.transactions')).toEqual([{ n: 0 }]);
    await as(other);
    expect((await failure("SELECT public.import_household_backup($1, '{}'::jsonb, '', '')", [house])).code).toBe('42501');
    expect((await failure("SELECT public.import_household_backup_core($1, '{}'::jsonb, '', '')", [house])).message).toMatch(/permission denied/);
  });
});

describe('Privacidade dos investimentos e das taxas', () => {
  it('cada pessoa grava e lê só as próprias taxas de referência', async () => {
    await as(me);
    await db.query('SELECT public.set_market_rates(0.1065, 0.045)');
    expect(await rows('SELECT cdi_annual::float AS cdi, ipca_annual::float AS ipca FROM public.market_rates')).toEqual([{ cdi: 0.1065, ipca: 0.045 }]);
    await db.query('SELECT public.set_market_rates(0.11)');
    expect(await rows('SELECT cdi_annual::float AS cdi, ipca_annual AS ipca FROM public.market_rates')).toEqual([{ cdi: 0.11, ipca: null }]);
    expect((await failure('UPDATE public.market_rates SET user_id=$1', [other])).message).toMatch(/permission denied/);
  });
  it('outra pessoa da casa não lê investimentos, movimentos nem taxas, e não lança no investimento de outra pessoa', async () => {
    await as(other);
    for (const table of ['investment_projects', 'investment_entries', 'market_rates']) expect(await rows(`SELECT 1 FROM public.${table}`), table).toHaveLength(0);
    expect(await rows('SELECT 1 FROM public.transactions')).toHaveLength(0);
    expect((await failure("SELECT public.record_investment_entry($1,$2,'deposit',100,'2027-01-10','',true)", [id(9), project])).code).toBe('P0002');
    expect(await rows('UPDATE public.investment_projects SET rate_value=0.2 WHERE id=$1 RETURNING id', [project])).toHaveLength(0);
  });
  it('as colunas novas são editáveis por quem criou o projeto; a autoria (created_by), não', async () => {
    await as(me);
    expect(await rows("UPDATE public.investment_projects SET rate_type='cdi', rate_value=1.1, liquidity='days', liquidity_days=30, tax_exempt=true, monthly_contribution_cents=50000 WHERE id=$1 RETURNING id", [project])).toHaveLength(1);
    expect((await failure('UPDATE public.investment_projects SET created_by=$2 WHERE id=$1', [project, other])).message).toMatch(/permission denied/);
    expect((await failure("UPDATE public.investment_projects SET liquidity='daily' WHERE id=$1", [project])).code).toBe('23514'); // dias sem liquidez em dias
  });
  it('no máximo uma reserva de emergência por pessoa na casa', async () => {
    await as(me);
    await db.query("INSERT INTO public.investment_projects(household_id, name, kind, is_emergency_reserve) VALUES ($1,'Reserva','goal',true)", [house]);
    expect((await failure("INSERT INTO public.investment_projects(household_id, name, kind, is_emergency_reserve) VALUES ($1,'Outra','goal',true)", [house])).code).toBe('23505');
    await as(other);
    await db.query("INSERT INTO public.investment_projects(household_id, name, kind, is_emergency_reserve) VALUES ($1,'Reserva','goal',true)", [house]);
  });
});

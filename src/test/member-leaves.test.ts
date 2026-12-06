// @vitest-environment node
// Disposable in-memory PostgreSQL for the member-leaves migration; no Supabase client, network or real account.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monthlyLedger } from '@/lib/monthly-ledger';
import { activeMembers, householdProfiles, personLabel } from '@/lib/household-profiles';
import { backupFixture, partnerUser, sourceHouse, sourceUser } from './backup-fixture';

const db = new PGlite();
const owner = '00000000-0000-4000-8000-0000000000a1';
const member = '00000000-0000-4000-8000-0000000000a2';
const other = '00000000-0000-4000-8000-0000000000a3';
const house = '00000000-0000-4000-8000-0000000000c1';
const category = '00000000-0000-4000-8000-0000000000d1';
const [memberPlan, futurePlan, memberIncome] = ['e1', 'e2', 'e3'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);
const thisMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
const month = (offset: number) => new Date(Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth() + offset, 1)).toISOString().slice(0, 10);
const inviteCode = 'ABCDE23456';

async function as(user: string | null) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('test.user', $1, false)", [user ?? '']);
  if (user) await db.exec('SET ROLE authenticated');
}
async function failure(sql: string, params: unknown[] = []) {
  try { await db.query(sql, params); } catch (cause) { return cause as { code?: string; message: string }; }
  throw new Error('Era para falhar.');
}
const count = async (sql: string, params: unknown[] = []) => Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM (${sql}) x`, params)).rows[0]?.n);

beforeAll(async () => {
  // Same shape and read rules as the real tables, reduced to the columns the migration touches.
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, anon; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated, anon;
    CREATE TABLE storage.objects(name text, bucket_id text);
    CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(name, '/') $$;
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY avatars_read ON storage.objects FOR SELECT TO authenticated USING (true);
    CREATE TABLE public.households(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, created_by uuid);
    CREATE TABLE public.household_members(household_id uuid REFERENCES public.households(id), user_id uuid UNIQUE, role text, PRIMARY KEY(household_id, user_id));
    CREATE TABLE public.profiles(id uuid PRIMARY KEY, full_name text);
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid()) $$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') $$;
    ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.household_members TO authenticated;
    CREATE POLICY members_read ON public.household_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_member(household_id));
    CREATE POLICY members_delete ON public.household_members FOR DELETE TO authenticated USING (public.is_owner(household_id) OR user_id = auth.uid());
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY; GRANT SELECT ON public.profiles TO authenticated;
    CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (true);
    CREATE TABLE public.household_invites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid, token_hash text, email text, expires_at timestamptz, accepted_at timestamptz);
    CREATE TABLE public.plans(id uuid PRIMARY KEY, household_id uuid NOT NULL, owner_user_id uuid, scope text NOT NULL DEFAULT 'house', start_month date NOT NULL, end_month date);
    CREATE TABLE public.recurring_incomes(id uuid PRIMARY KEY, household_id uuid NOT NULL, paid_by_user_id uuid, scope text NOT NULL DEFAULT 'house', start_month date NOT NULL, end_month date);
    CREATE TABLE public.transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, paid_by_user_id uuid, scope text NOT NULL, date date NOT NULL, amount_cents bigint NOT NULL,
      plan_id uuid REFERENCES public.plans(id) ON DELETE RESTRICT, recurring_income_id uuid REFERENCES public.recurring_incomes(id), FOREIGN KEY (household_id, paid_by_user_id) REFERENCES public.household_members(household_id, user_id));
    CREATE TABLE public.financial_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid, transaction_id uuid REFERENCES public.transactions(id) ON DELETE CASCADE);
    CREATE TABLE public.apartment_fund_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, owner_user_id uuid);
    GRANT SELECT, INSERT, UPDATE ON public.transactions, public.plans, public.recurring_incomes TO authenticated;
    ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY; ALTER TABLE public.recurring_incomes ENABLE ROW LEVEL SECURITY;
    CREATE POLICY tx_read ON public.transactions FOR SELECT TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR paid_by_user_id = auth.uid() OR public.is_owner(household_id)));
    CREATE POLICY tx_insert ON public.transactions FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id));
    CREATE POLICY plans_read ON public.plans FOR SELECT TO authenticated USING (public.is_member(household_id));
    CREATE POLICY incomes_read ON public.recurring_incomes FOR SELECT TO authenticated USING (public.is_member(household_id));`);
  await db.query("INSERT INTO public.households(id, name, created_by) VALUES ($1,'Casa de exemplo',$2)", [house, owner]);
  await db.query("INSERT INTO public.household_members VALUES ($1,$2,'owner'), ($1,$3,'partner'), ($1,$4,'partner')", [house, owner, member, other]);
  await db.query("INSERT INTO public.profiles VALUES ($1,'Pessoa A'), ($2,'Pessoa B'), ($3,'Pessoa C')", [owner, member, other]);
  // Plano do membro: começou há 2 meses, 6 parcelas; uma futura já tem pagamento registrado.
  await db.query("INSERT INTO public.plans VALUES ($1,$2,$3,'house',$4,NULL), ($5,$2,$3,'house',$6,NULL)", [memberPlan, house, member, month(-2), futurePlan, month(3)]);
  for (let i = -2; i <= 3; i++) {
    await db.query("INSERT INTO public.transactions(household_id, paid_by_user_id, scope, date, amount_cents, plan_id) VALUES ($1,$2,'house',$3,12345,$4)", [house, member, month(i), memberPlan]);
  }
  await db.query("INSERT INTO public.financial_payments(household_id, transaction_id) SELECT $1, id FROM public.transactions WHERE date=$2", [house, month(2)]);
  await db.query("INSERT INTO public.transactions(household_id, paid_by_user_id, scope, date, amount_cents) VALUES ($1,$2,'personal',$3,50000), ($1,$4,'house',$3,100000)", [house, member, month(-1), owner]);
  await db.query("INSERT INTO public.recurring_incomes VALUES ($1,$2,$3,'personal',$4,NULL)", [memberIncome, house, member, month(-1)]);
  await db.query("INSERT INTO public.household_invites(household_id, token_hash, email, expires_at) VALUES ($1, encode(sha256(convert_to($2,'UTF8')),'hex'), '*', now() + interval '7 days')", [house, inviteCode]);
  await db.exec(readFileSync('supabase/migrations/20261126000022_member_leaves.sql', 'utf8'));
}, 60000);
afterAll(async () => { await db.close(); });

const houseTotal = async () => { await as(owner); return Number((await db.query<{ s: string }>("SELECT coalesce(sum(amount_cents),0)::text AS s FROM public.transactions WHERE date < $1", [month(1)])).rows[0]?.s); };

describe('Saída de membro, PostgreSQL local', () => {
  let before = 0;
  it('um membro comum não consegue remover outro, nem apagar a linha direto', async () => {
    before = await houseTotal();
    await as(other);
    expect((await failure('SELECT public.remove_member($1,$2)', [house, member])).code).toBe('42501');
    expect((await failure('DELETE FROM public.household_members WHERE user_id=$1', [member])).message).toMatch(/permission denied/);
    expect((await failure("UPDATE public.household_members SET left_at=now() WHERE user_id=$1", [member])).message).toMatch(/permission denied/);
    await as(owner);
    expect((await failure('SELECT public.remove_member($1,$2)', [house, owner])).message).toContain('passe a responsabilidade');
  });

  it('a pessoa responsável remove; quem saiu não lê nada da casa e não lança mais', async () => {
    await as(member);
    expect(await count('SELECT 1 FROM public.transactions')).toBeGreaterThan(0);
    await as(owner);
    await db.query('SELECT public.remove_member($1,$2)', [house, member]);
    await as(member);
    for (const table of ['transactions', 'plans', 'recurring_incomes']) expect(await count(`SELECT 1 FROM public.${table}`), table).toBe(0);
    expect(await count('SELECT 1 FROM public.household_members WHERE household_id=$1 AND user_id<>$2', [house, member])).toBe(0);
    expect(await count('SELECT 1 FROM public.profiles WHERE id<>$1', [member])).toBe(0);
    expect((await failure("INSERT INTO public.transactions(household_id, paid_by_user_id, scope, date, amount_cents) VALUES ($1,$2,'house',$3,100)", [house, member, month(0)])).code).toBe('42501');
    expect((await failure('SELECT public.leave_household($1)', [house])).code).toBe('42501');
    // Quem ficou não lança em nome de quem saiu.
    await as(owner);
    expect((await failure("INSERT INTO public.transactions(household_id, paid_by_user_id, scope, date, amount_cents) VALUES ($1,$2,'house',$3,100)", [house, member, month(0)])).message).toBe('Quem pagou precisa ser membro ativo da casa.');
  });

  it('os saldos antigos não mudam: a linha do membro e os lançamentos passados ficam', async () => {
    expect(await houseTotal()).toBe(before);
    await as(owner);
    expect(await count('SELECT 1 FROM public.household_members WHERE user_id=$1 AND left_at IS NOT NULL', [member])).toBe(1);
    expect(await count("SELECT 1 FROM public.transactions WHERE paid_by_user_id=$1 AND scope='personal'", [member])).toBe(1);
  });

  it('os planos e receitas recorrentes de quem saiu são encerrados no mês da saída', async () => {
    await as(null);
    const plan = (await db.query<{ end_month: string }>("SELECT end_month::text FROM public.plans WHERE id=$1", [memberPlan])).rows[0];
    expect(plan?.end_month).toBe(month(0));
    const dates = (await db.query<{ d: string }>('SELECT date::text AS d FROM public.transactions WHERE plan_id=$1 ORDER BY date', [memberPlan])).rows.map((r) => r.d);
    expect(dates).toEqual([month(-2), month(-1), month(0), month(2)]); // a parcela futura com pagamento fica
    expect(await count('SELECT 1 FROM public.plans WHERE id=$1', [futurePlan])).toBe(0);
    expect((await db.query<{ e: string }>('SELECT end_month::text AS e FROM public.recurring_incomes WHERE id=$1', [memberIncome])).rows[0]?.e).toBe(month(0));
  });

  it('quem saiu volta pelo convite, na mesma linha, como membro', async () => {
    await as(member);
    await db.query('SELECT public.accept_invite($1)', ['abcde-23456']);
    await as(null);
    expect((await db.query('SELECT role, left_at FROM public.household_members WHERE user_id=$1', [member])).rows).toEqual([{ role: 'partner', left_at: null }]);
    await as(member);
    expect(await count('SELECT 1 FROM public.transactions')).toBeGreaterThan(0);
  });

  it('a pessoa responsável só sai depois de passar a responsabilidade', async () => {
    await as(owner);
    expect((await failure('SELECT public.leave_household($1)', [house])).message).toBe('Antes de sair, passe a responsabilidade pela casa a outro membro.');
    await as(member);
    expect((await failure('SELECT public.transfer_ownership($1,$2)', [house, member])).code).toBe('42501');
    await as(owner);
    await db.query('SELECT public.transfer_ownership($1,$2)', [house, member]);
    await db.query('SELECT public.leave_household($1)', [house]);
    await as(null);
    expect((await db.query('SELECT user_id, role, left_at IS NULL AS active FROM public.household_members ORDER BY user_id')).rows).toEqual([
      { user_id: owner, role: 'partner', active: false }, { user_id: member, role: 'owner', active: true }, { user_id: other, role: 'partner', active: true }]);
  });
});

describe('Ex-membro nas telas', () => {
  const snapshot = () => {
    const s = backupFixture();
    const base = s.profiles[0];
    if (!base) throw new Error('Missing fixture profile');
    s.profiles.push({ ...base, id: partnerUser, full_name: 'Pessoa exemplo B' });
    s.household_members.push({ household_id: sourceHouse, user_id: partnerUser, role: 'partner', left_at: '2026-12-01T12:00:00.000Z' });
    s.transactions.push({ ...s.transactions[1]!, id: '20000000-0000-4000-8000-000000000001', paid_by_user_id: partnerUser, scope: 'house', category_id: s.categories[1]!.id, amount_cents: 123456, description: 'Mercado' });
    return s;
  };
  it('no histórico, o nome de quem saiu aparece com "(ex-membro)"', () => {
    expect(personLabel(snapshot(), partnerUser, sourceUser)).toBe('Pessoa exemplo B (ex-membro)');
    expect(personLabel(snapshot(), sourceUser, sourceUser)).toBe('Eu');
  });
  it('ex-membros não aparecem nos seletores nem na prévia dos perfis', () => {
    expect(activeMembers(snapshot(), sourceHouse).map((m) => m.user_id)).toEqual([sourceUser]);
    expect(householdProfiles(snapshot(), sourceHouse, sourceUser)).toEqual([]);
  });
  it('os gastos da casa pagos por quem saiu continuam contando nos saldos', () => {
    const left = snapshot();
    const active = snapshot();
    active.household_members[1]!.left_at = null;
    expect(monthlyLedger(left, sourceUser)).toEqual(monthlyLedger(active, sourceUser));
    const withoutIt = snapshot();
    withoutIt.transactions.pop();
    expect(monthlyLedger(left, sourceUser)).not.toEqual(monthlyLedger(withoutIt, sourceUser));
  });
  it('Perfil e casa pede confirmação antes de remover, passar a responsabilidade ou sair', () => {
    const page = readFileSync('src/routes/_authenticated/_app/casa.tsx', 'utf8');
    expect(page.match(/window\.confirm\(/g)?.length).toBeGreaterThanOrEqual(3);
    for (const text of ['Remover da casa', 'Passar responsabilidade', 'Sair da casa']) expect(page + readFileSync('src/components/household-profiles.tsx', 'utf8')).toContain(text);
  });
});

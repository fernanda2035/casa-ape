// @vitest-environment node
// Disposable in-memory PostgreSQL only (PGlite): runs the marked parts of migration 000018 over
// tables shaped like the real schema. No Supabase client, network or real account.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contractSchedule, emptyContract, type Contract } from '@/lib/apartment-contract';

const file = '20261126000018_invite_and_calculations.sql';
function section(marker: string) {
  const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
  const start = sql.indexOf(`-- >>> ${marker}`); const end = sql.indexOf(`-- <<< ${marker}`);
  if (start < 0 || end < start) throw new Error(`Trecho "${marker}" não encontrado em ${file}.`);
  return sql.slice(start, end);
}

const db = new PGlite();
const owner = '00000000-0000-4000-8000-0000000000a1';
const partner = '00000000-0000-4000-8000-0000000000a2';
const joiner = '00000000-0000-4000-8000-0000000000a3';
const house = '00000000-0000-4000-8000-0000000000c1';
const apt = '00000000-0000-4000-8000-0000000000d1';
const salary = '00000000-0000-4000-8000-0000000000e1';
const groceries = '00000000-0000-4000-8000-0000000000e2';
const plan = '00000000-0000-4000-8000-0000000000f1';

async function as(user: string | null, email = '') {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('test.user', $1, false), set_config('test.email', $2, false)", [user ?? '', email]);
  if (user) await db.exec('SET ROLE authenticated');
}
async function failure(sql: string, params: unknown[] = []) {
  try { await db.query(sql, params); } catch (error) { return (error as { code?: string }).code; }
  return 'ok';
}
const rows = async <T,>(sql: string, params: unknown[] = []) => { await as(null); return (await db.query<T>(sql, params)).rows; };

beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user', true), '')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('email', current_setting('test.email', true)) $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, anon; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated, anon;
    CREATE TABLE public.households(id uuid PRIMARY KEY, name text NOT NULL);
    CREATE TABLE public.household_members(household_id uuid REFERENCES public.households(id) ON DELETE CASCADE, user_id uuid UNIQUE, role text NOT NULL, PRIMARY KEY(household_id, user_id));
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid()) $$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') $$;
    CREATE TABLE public.household_invites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), token_hash text NOT NULL UNIQUE, email text NOT NULL DEFAULT '*', expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', accepted_at timestamptz);
    CREATE TABLE public.categories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), name text NOT NULL, kind text NOT NULL DEFAULT 'expense', created_by uuid NOT NULL DEFAULT auth.uid(), UNIQUE(household_id, id));
    CREATE UNIQUE INDEX categories_household_name_idx ON public.categories(household_id, lower(name));
    CREATE TABLE public.recurring_incomes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), description text NOT NULL, category_id uuid NOT NULL, amount_cents bigint NOT NULL,
      scope text NOT NULL, paid_by_user_id uuid NOT NULL, start_month date NOT NULL, end_month date, created_by uuid NOT NULL DEFAULT auth.uid(), CHECK (end_month IS NULL OR end_month >= start_month),
      FOREIGN KEY (household_id, category_id) REFERENCES public.categories(household_id, id) ON DELETE CASCADE);
    CREATE TABLE public.plans(id uuid PRIMARY KEY, household_id uuid NOT NULL REFERENCES public.households(id), UNIQUE(household_id, id));
    CREATE TABLE public.transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), date date NOT NULL, description text NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents > 0),
      category_id uuid NOT NULL, paid_by_user_id uuid NOT NULL DEFAULT auth.uid(), scope text NOT NULL DEFAULT 'personal', nature text NOT NULL DEFAULT 'variable', installment_no integer NOT NULL DEFAULT 1, installment_total integer NOT NULL DEFAULT 1,
      plan_id uuid, created_by uuid NOT NULL DEFAULT auth.uid(), FOREIGN KEY (household_id, category_id) REFERENCES public.categories(household_id, id), FOREIGN KEY (household_id, plan_id) REFERENCES public.plans(household_id, id) ON DELETE RESTRICT);
    CREATE TABLE public.apartments(id uuid PRIMARY KEY, household_id uuid NOT NULL REFERENCES public.households(id), name text NOT NULL, UNIQUE(household_id, id));
    CREATE TABLE public.property_plan(apartment_id uuid PRIMARY KEY, household_id uuid NOT NULL, saved_today_cents bigint NOT NULL DEFAULT 0, assumptions jsonb NOT NULL DEFAULT '{}', created_by uuid NOT NULL DEFAULT auth.uid(),
      FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments(household_id, id) ON DELETE CASCADE);
    CREATE TABLE public.property_commitments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, apartment_id uuid NOT NULL, name text NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents >= 0), original_date date NOT NULL,
      paid boolean NOT NULL DEFAULT false, kind text NOT NULL CHECK (kind IN ('sinal','entrada','avaliacao','custas','mensal','intermediaria','assinatura_caixa','chaves')), counts_in_goal boolean NOT NULL DEFAULT true, created_by uuid NOT NULL DEFAULT auth.uid(),
      FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments(household_id, id) ON DELETE CASCADE);
    CREATE TABLE public.property_series(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, apartment_id uuid NOT NULL, name text NOT NULL, monthly_cents bigint NOT NULL CHECK (monthly_cents >= 0), qty integer NOT NULL CHECK (qty BETWEEN 1 AND 600),
      start_original date NOT NULL CHECK (extract(day FROM start_original) = 1), corrected boolean NOT NULL DEFAULT false, kind text NOT NULL, counts_in_goal boolean NOT NULL DEFAULT true, paid boolean NOT NULL DEFAULT false, created_by uuid NOT NULL DEFAULT auth.uid(),
      FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments(household_id, id) ON DELETE CASCADE);
    CREATE TABLE public.property_series_payments(series_id uuid NOT NULL REFERENCES public.property_series(id) ON DELETE CASCADE, month date NOT NULL, paid boolean NOT NULL DEFAULT true, household_id uuid NOT NULL, PRIMARY KEY(series_id, month));
    CREATE TABLE public.financial_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, transaction_id uuid REFERENCES public.transactions(id) ON DELETE CASCADE,
      commitment_id uuid REFERENCES public.property_commitments(id) ON DELETE CASCADE, series_id uuid REFERENCES public.property_series(id) ON DELETE CASCADE, installment_no integer NOT NULL DEFAULT 1, amount_cents bigint NOT NULL, payment_date date NOT NULL);`);
  // Row level security shaped like the real policies.
  await db.exec(`
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY; CREATE POLICY c_all ON public.categories FOR ALL TO authenticated USING (public.is_member(household_id)) WITH CHECK (public.is_member(household_id));
    ALTER TABLE public.recurring_incomes ENABLE ROW LEVEL SECURITY;
    CREATE POLICY r_read ON public.recurring_incomes FOR SELECT TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid() OR public.is_owner(household_id)));
    CREATE POLICY r_insert ON public.recurring_incomes FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = auth.uid() AND paid_by_user_id = auth.uid());
    ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY t_read ON public.transactions FOR SELECT TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid() OR paid_by_user_id = auth.uid() OR public.is_owner(household_id)));
    CREATE POLICY t_insert ON public.transactions FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = auth.uid() AND (scope = 'house' OR paid_by_user_id = auth.uid()));
    CREATE POLICY t_update ON public.transactions FOR UPDATE TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid())) WITH CHECK (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid()));
    ALTER TABLE public.apartments ENABLE ROW LEVEL SECURITY;
    CREATE POLICY a_read ON public.apartments FOR SELECT TO authenticated USING (public.is_member(household_id));
    CREATE POLICY a_update ON public.apartments FOR UPDATE TO authenticated USING (public.is_owner(household_id)) WITH CHECK (public.is_owner(household_id));
    ALTER TABLE public.financial_payments ENABLE ROW LEVEL SECURITY;
    CREATE POLICY fp_read ON public.financial_payments FOR SELECT TO authenticated USING (public.is_owner(household_id));
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;`);
  for (const t of ['property_plan', 'property_commitments', 'property_series', 'property_series_payments']) {
    await db.exec(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY ${t}_read ON public.${t} FOR SELECT TO authenticated USING (public.is_member(household_id));
      CREATE POLICY ${t}_write ON public.${t} FOR ALL TO authenticated USING (public.is_owner(household_id)) WITH CHECK (public.is_owner(household_id));`);
  }
  await db.query(`INSERT INTO public.households VALUES ($1, 'Casa')`, [house]);
  await db.query(`INSERT INTO public.household_members VALUES ($1, $2, 'owner'), ($1, $3, 'partner')`, [house, owner, partner]);
  await db.query(`INSERT INTO public.categories(id, household_id, name, kind, created_by) VALUES ($1, $3, 'Salário', 'income', $4), ($2, $3, 'Mercado', 'expense', $4)`, [salary, groceries, house, owner]);
  await db.query(`INSERT INTO public.apartments VALUES ($1, $2, 'Meu apê')`, [apt, house]);
  await db.query(`INSERT INTO public.plans VALUES ($1, $2)`, [plan, house]);
  // Data from before the migration: a recurrence and the entries the app used to match by description.
  await db.query(`INSERT INTO public.recurring_incomes(id, household_id, description, category_id, amount_cents, scope, paid_by_user_id, start_month, end_month, created_by)
    VALUES ('00000000-0000-4000-8000-0000000000aa', $1, 'Salário', $2, 300000, 'personal', $3, '2026-10-01', '2026-12-01', $3)`, [house, salary, owner]);
  await db.query(`INSERT INTO public.transactions(id, household_id, date, description, amount_cents, category_id, paid_by_user_id, created_by) VALUES
    ('00000000-0000-4000-8000-000000000101', $1, '2026-10-05', 'Salário', 300000, $2, $3, $3),
    ('00000000-0000-4000-8000-000000000102', $1, '2026-11-05', 'Bônus', 50000, $2, $3, $3),
    ('00000000-0000-4000-8000-000000000103', $1, '2027-01-05', 'Salário', 300000, $2, $3, $3)`, [house, salary, owner]);
  await db.exec(section('convite'));
  await db.exec(section('coluna recorrente'));
  await db.exec(section('receitas'));
  await db.exec(section('vencimento'));
  await db.exec(section('contrato'));
}, 60000);
afterAll(async () => { await db.close(); });

describe('Convite com código curto', () => {
  beforeAll(async () => {
    await as(null);
    await db.query(`INSERT INTO public.household_invites(household_id, token_hash) VALUES ($1, encode(sha256(convert_to('ABCDE23456', 'UTF8')), 'hex')), ($1, encode(sha256(convert_to('ZZZZZ99999', 'UTF8')), 'hex'))`, [house]);
  });
  it('aceita o código com hífen e em minúsculas, e o código não vale duas vezes', async () => {
    await as(joiner, 'quem@exemplo.com');
    expect((await db.query<{ h: string }>('SELECT public.accept_invite($1) AS h', ['abcde-23456'])).rows[0]?.h).toBe(house);
    expect(await rows('SELECT role FROM public.household_members WHERE user_id = $1', [joiner])).toEqual([{ role: 'partner' }]);
    await as(null);
    await db.query('DELETE FROM public.household_members WHERE user_id = $1', [joiner]);
    await as(joiner);
    expect(await failure('SELECT public.accept_invite($1)', ['ABCDE23456'])).toBe('P0002');
  });
  it('código inválido devolve P0002; quem já é membro recebe 23505', async () => {
    await as(joiner);
    expect(await failure('SELECT public.accept_invite($1)', ['QQQQQ-11111'])).toBe('P0002');
    await as(partner);
    expect(await failure('SELECT public.accept_invite($1)', ['ZZZZZ-99999'])).toBe('23505');
  });
});

describe('Ligação do lançamento com a receita recorrente', () => {
  it('a migração liga só os lançamentos que o app reconhecia pela descrição, dentro do período', async () => {
    const linked = await rows<{ description: string; date: string; r: string | null }>("SELECT description, to_char(date, 'YYYY-MM') AS date, recurring_income_id AS r FROM public.transactions ORDER BY date");
    expect(linked.map((t) => [t.description, t.date, t.r !== null])).toEqual([['Salário', '2026-10', true], ['Bônus', '2026-11', false], ['Salário', '2027-01', false]]);
  });
  it('apagar a recorrência mantém os lançamentos, só tira a ligação', async () => {
    await as(null);
    await db.query("DELETE FROM public.recurring_incomes WHERE id = '00000000-0000-4000-8000-0000000000aa'");
    expect(await rows("SELECT recurring_income_id FROM public.transactions WHERE id = '00000000-0000-4000-8000-000000000101'")).toEqual([{ recurring_income_id: null }]);
  });
});

describe('create_income: receita e recorrência numa transação só', () => {
  const entry = '00000000-0000-4000-8000-000000000201';
  const call = (id: string, values: { category?: string; date?: string; description?: string; recurring?: boolean } = {}) => db.query(
    'SELECT public.create_income($1, $2, $3, 450000, $4::date, $5, $6, $7) AS id',
    [id, house, values.category ?? 'Freela', values.date ?? '2027-02-10', values.description ?? 'Cliente A', 'personal', values.recurring ?? false]);
  it('com repetição cria lançamento e recorrência ligados; repetir a chamada não duplica nada', async () => {
    await as(partner);
    await call(entry, { recurring: true });
    await call(entry, { recurring: true });
    const r = await rows<{ id: string; start_month: string }>("SELECT id, to_char(start_month, 'YYYY-MM-DD') AS start_month FROM public.recurring_incomes WHERE description = 'Cliente A'");
    const t = await rows<{ recurring_income_id: string }>('SELECT recurring_income_id FROM public.transactions WHERE id = $1', [entry]);
    expect(r).toHaveLength(1);
    expect(r[0]?.start_month).toBe('2027-02-01');
    expect(t).toEqual([{ recurring_income_id: r[0]?.id }]);
    expect(await rows("SELECT kind FROM public.categories WHERE name = 'Freela'")).toEqual([{ kind: 'income' }]);
  });
  it('um mês lançado à parte, com a mesma descrição, fica ligado à recorrência; outra descrição não', async () => {
    await as(partner);
    await call('00000000-0000-4000-8000-000000000202', { date: '2027-03-11' });
    await call('00000000-0000-4000-8000-000000000203', { date: '2027-03-12', description: 'Cliente B' });
    const t = await rows<{ description: string; linked: boolean }>("SELECT description, recurring_income_id IS NOT NULL AS linked FROM public.transactions WHERE date >= '2027-03-01' ORDER BY date");
    expect(t).toEqual([{ description: 'Cliente A', linked: true }, { description: 'Cliente B', linked: false }]);
  });
  it('categoria de despesa com o mesmo nome é recusada com código próprio e nada é gravado', async () => {
    await as(partner);
    expect(await failure('SELECT public.create_income($1, $2, $3, 100, $4::date, $5, $6, true)', ['00000000-0000-4000-8000-000000000204', house, 'mercado', '2027-04-01', 'X', 'personal'])).toBe('CA001');
    expect(await rows("SELECT id FROM public.transactions WHERE id = '00000000-0000-4000-8000-000000000204'")).toEqual([]);
  });
  it('quem não é da casa não lança', async () => {
    await as(joiner);
    expect(await failure('SELECT public.create_income($1, $2, $3, 100, $4::date, $5, $6)', ['00000000-0000-4000-8000-000000000205', house, 'Freela', '2027-04-01', 'X', 'personal'])).toBe('42501');
  });
});

describe('set_entry_due_day: série pelo plan_id', () => {
  const ids = ['301', '302', '303', '304', '305'].map((n) => `00000000-0000-4000-8000-000000000${n}`);
  beforeAll(async () => {
    await as(null);
    await db.query(`INSERT INTO public.transactions(id, household_id, date, description, amount_cents, category_id, paid_by_user_id, created_by, scope, plan_id, installment_no, installment_total) VALUES
      ($1, $6, '2027-01-05', 'Geladeira', 1000, $7, $8, $8, 'house', $9, 1, 3),
      ($2, $6, '2027-02-05', 'Geladeira', 1000, $7, $8, $8, 'house', $9, 2, 3),
      ($3, $6, '2027-03-05', 'Geladeira', 1000, $7, $8, $8, 'house', $9, 3, 3),
      ($4, $6, '2027-02-05', 'Geladeira', 1000, $7, $8, $8, 'house', NULL, 2, 3),
      ($5, $6, '2027-02-05', 'Fogão', 1000, $7, $8, $8, 'personal', NULL, 1, 1)`, [...ids, house, groceries, owner, plan]);
  });
  const dates = async () => (await rows<{ id: string; d: string }>("SELECT id, to_char(date, 'YYYY-MM-DD') AS d FROM public.transactions WHERE id = ANY($1) ORDER BY id", [ids])).map((r) => r.d);
  it('muda esta e as seguintes do mesmo plano, não as de mesma descrição fora dele; 31 vira o último dia', async () => {
    await as(partner);
    expect((await db.query<{ n: number }>('SELECT public.set_entry_due_day($1, 31, true) AS n', [ids[1]])).rows[0]?.n).toBe(2);
    expect(await dates()).toEqual(['2027-01-05', '2027-02-28', '2027-03-31', '2027-02-05', '2027-02-05']);
  });
  it('sem série muda só o lançamento', async () => {
    await as(partner);
    await db.query('SELECT public.set_entry_due_day($1, 10, false)', [ids[0]]);
    expect((await dates())[0]).toBe('2027-01-10');
  });
  it('gasto pessoal de outra pessoa: não encontrado e nada muda; dia inválido é recusado', async () => {
    await as(partner);
    expect(await failure('SELECT public.set_entry_due_day($1, 1, false)', [ids[4]])).toBe('P0002');
    expect(await failure('SELECT public.set_entry_due_day($1, 32, false)', [ids[0]])).toBe('22023');
    expect((await dates())[4]).toBe('2027-02-05');
  });
});

describe('save_contract: agenda do apê numa transação', () => {
  const first = '11111111-1111-4111-8111-111111111111';
  const second = '22222222-2222-4222-8222-222222222222';
  const contract = (intermediates: Contract['intermediates'], extra: Partial<Contract> = {}): Contract => ({
    ...emptyContract, price: 30000000, down_total: 1000000, down_now: 0, down_now_date: '2027-01-10', down_rest_qty: 3, down_rest_start: '2027-01-10',
    keys: '2029-01-31', intermediates, ...extra,
  });
  const save = (c: Contract) => db.query<{ ids: Record<string, string> }>('SELECT public.save_contract($1, $2, 0, 0, $3, $4) AS ids', [house, apt, JSON.stringify(c), JSON.stringify(contractSchedule(c))]);
  const items = async () => rows<{ id: string; name: string; amount: string }>(`SELECT id, name, amount_cents::text AS amount FROM public.property_commitments WHERE apartment_id = $1
    UNION ALL SELECT id, name, (monthly_cents * qty)::text FROM public.property_series WHERE apartment_id = $1 ORDER BY name`, [apt]);
  it('só a pessoa responsável salva', async () => {
    await as(partner);
    expect(await failure('SELECT public.save_contract($1, $2, 0, 0, $3, $4)', [house, apt, '{}', '[]'])).toBe('42501');
  });
  it('cria os itens com ids estáveis e a diferença de centavos na última parcela da entrada', async () => {
    await as(owner);
    const ids = (await save(contract([{ id: first, value: 500000, date: '2027-06-01' }, { id: second, value: 700000, date: '2027-12-01' }]))).rows[0]!.ids;
    expect(Object.keys(ids).sort()).toEqual([first, second, 'down_rest', 'down_rest_last'].sort());
    const list = await items();
    // R$ 10.000,00 em 3: 2 × 3.333,33 e a última com 3.333,34.
    expect(list.map((i) => [i.name, i.amount])).toEqual([['Intermediária 1', '500000'], ['Intermediária 2', '700000'], ['Restante da entrada', '666666'], ['Restante da entrada · 3/3', '333334']]);
    const plan = await rows<{ ids: Record<string, string>; price: number }>("SELECT assumptions->'contract_ids' AS ids, (assumptions->>'total_price_cents')::int AS price FROM public.property_plan WHERE apartment_id = $1", [apt]);
    expect(plan[0]).toEqual({ ids, price: 30000000 });
  });
  it('tirar a 1ª intermediária não move a 2ª para o lugar dela; item com pagamento nunca é apagado', async () => {
    await as(owner);
    const before = (await rows<{ ids: Record<string, string> }>("SELECT assumptions->'contract_ids' AS ids FROM public.property_plan WHERE apartment_id = $1", [apt]))[0]!.ids;
    await as(null);
    await db.query('INSERT INTO public.financial_payments(household_id, commitment_id, amount_cents, payment_date) VALUES ($1, $2, 1000, $3)', [house, before[first], '2027-05-01']);
    await as(owner);
    const after = (await save(contract([{ id: second, value: 800000, date: '2027-12-01' }]))).rows[0]!.ids;
    expect(after[second]).toBe(before[second]);
    expect(after[first]).toBe(before[first]); // pago em parte: continua na agenda
    await save(contract([]));
    const ids = (await rows<{ ids: Record<string, string> }>("SELECT assumptions->'contract_ids' AS ids FROM public.property_plan WHERE apartment_id = $1", [apt]))[0]!.ids;
    expect(ids[first]).toBe(before[first]);
    expect(ids[second]).toBeUndefined();
    expect((await items()).map((i) => i.id)).not.toContain(before[second]);
  });
  it('um item inválido desfaz tudo: nenhum item muda e as premissas ficam como estavam', async () => {
    await as(owner);
    const before = await items();
    const plan = await rows('SELECT assumptions FROM public.property_plan WHERE apartment_id = $1', [apt]);
    const bad = contract([], { down_total: 2000000 });
    const schedule = [...contractSchedule(bad), { key: 'quebrado', table: 'commitment', name: 'X', kind: 'inventado', date: '2027-01-01', amount_cents: 1, counts_in_goal: true }];
    await as(owner);
    expect(await failure('SELECT public.save_contract($1, $2, 0, 0, $3, $4)', [house, apt, JSON.stringify(bad), JSON.stringify(schedule)])).toBe('23514');
    expect(await items()).toEqual(before);
    expect(await rows('SELECT assumptions FROM public.property_plan WHERE apartment_id = $1', [apt])).toEqual(plan);
  });
});

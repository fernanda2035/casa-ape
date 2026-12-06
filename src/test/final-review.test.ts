// @vitest-environment node
// Disposable in-memory PostgreSQL for the archive migration; no Supabase client, network or real account.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dbMessage } from '@/lib/db-errors';
import { recentDue, type Upcoming } from '@/lib/monthly-ledger';

const db = new PGlite();
const owner = '00000000-0000-4000-8000-0000000000a1';
const member = '00000000-0000-4000-8000-0000000000a2';
const house = '00000000-0000-4000-8000-0000000000c1';
const [paid, funded, empty, archivable] = ['e1', 'e2', 'e3', 'e4'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);

async function as(user: string | null) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('test.user', $1, false)", [user ?? '']);
  if (user) await db.exec('SET ROLE authenticated');
}
async function failure(sql: string, params: unknown[] = []) {
  try { await db.query(sql, params); } catch (cause) { return cause as { code?: string; message: string }; }
  throw new Error('Era para falhar.');
}

beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, anon; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
    CREATE TABLE public.households(id uuid PRIMARY KEY);
    CREATE TABLE public.household_members(household_id uuid, user_id uuid, role text, PRIMARY KEY(household_id, user_id));
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid()) $$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') $$;
    -- Same grants and policies as the apartments migration.
    CREATE TABLE public.apartments(id uuid PRIMARY KEY, household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE, name text NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (household_id, id));
    ALTER TABLE public.apartments ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT, DELETE ON public.apartments TO authenticated; GRANT UPDATE (name) ON public.apartments TO authenticated;
    CREATE POLICY apartments_read ON public.apartments FOR SELECT TO authenticated USING (public.is_member(household_id));
    CREATE POLICY apartments_update ON public.apartments FOR UPDATE TO authenticated USING (public.is_owner(household_id)) WITH CHECK (public.is_owner(household_id));
    CREATE POLICY apartments_delete ON public.apartments FOR DELETE TO authenticated USING (public.is_owner(household_id));
    CREATE TABLE public.property_commitments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, apartment_id uuid NOT NULL, FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments(household_id, id) ON DELETE CASCADE);
    CREATE TABLE public.property_series(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, apartment_id uuid NOT NULL, FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments(household_id, id) ON DELETE CASCADE);
    CREATE TABLE public.financial_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, commitment_id uuid REFERENCES public.property_commitments(id) ON DELETE CASCADE, series_id uuid REFERENCES public.property_series(id) ON DELETE CASCADE, amount_cents bigint NOT NULL);
    CREATE TABLE public.apartment_fund_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL, apartment_id uuid NOT NULL, amount_cents bigint NOT NULL, FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments(household_id, id) ON DELETE CASCADE);`);
  await db.query('INSERT INTO public.households VALUES ($1)', [house]);
  await db.query("INSERT INTO public.household_members VALUES ($1,$2,'owner'), ($1,$3,'partner')", [house, owner, member]);
  for (const [id, name] of [[paid, 'Pago'], [funded, 'Com caixinha'], [empty, 'Vazio'], [archivable, 'Arquivar']] as const) {
    await db.query('INSERT INTO public.apartments(id, household_id, name, created_by) VALUES ($1,$2,$3,$4)', [id, house, name, owner]);
  }
  const series = await db.query<{ id: string }>('INSERT INTO public.property_series(household_id, apartment_id) VALUES ($1,$2) RETURNING id', [house, paid]);
  await db.query('INSERT INTO public.financial_payments(household_id, series_id, amount_cents) VALUES ($1,$2,100)', [house, series.rows[0]?.id]);
  await db.query('INSERT INTO public.apartment_fund_entries(household_id, apartment_id, amount_cents) VALUES ($1,$2,100)', [house, funded]);
  await db.query('INSERT INTO public.property_commitments(household_id, apartment_id) VALUES ($1,$2)', [house, empty]);
  await db.exec(readFileSync('supabase/migrations/20261126000021_archive_apartments.sql', 'utf8'));
}, 60000);
afterAll(async () => { await db.close(); });

const names = async () => { await as(null); return (await db.query<{ name: string }>('SELECT name FROM public.apartments ORDER BY name')).rows.map((r) => r.name); };

describe('Excluir ou arquivar um planejamento de apê, PostgreSQL local', () => {
  it('ninguém apaga direto na tabela: só pela função', async () => {
    await as(owner);
    expect((await failure('DELETE FROM public.apartments WHERE id=$1', [empty])).message).toMatch(/permission denied/);
  });
  it('com pagamento registrado ou caixinha, recusa (P0001) e pede para arquivar', async () => {
    for (const id of [paid, funded]) {
      await as(owner);
      const error = await failure('SELECT public.delete_apartment($1)', [id]);
      expect([error.code, error.message]).toEqual(['P0001', 'Este planejamento tem pagamentos registrados. Arquive em vez de excluir.']);
    }
    expect(await names()).toContain('Pago');
  });
  it('membro não exclui; a pessoa responsável exclui o que não tem pagamentos (com parcelas junto)', async () => {
    await as(member);
    expect((await failure('SELECT public.delete_apartment($1)', [empty])).code).toBe('42501');
    await as(owner);
    await db.query('SELECT public.delete_apartment($1)', [empty]);
    expect(await names()).not.toContain('Vazio');
    await as(null);
    expect((await db.query('SELECT 1 FROM public.property_commitments WHERE apartment_id=$1', [empty])).rows).toHaveLength(0);
  });
  it('só a pessoa responsável arquiva e restaura; o planejamento e os pagamentos ficam', async () => {
    await as(member);
    expect((await db.query('UPDATE public.apartments SET archived_at=now() WHERE id=$1 RETURNING id', [paid])).rows).toHaveLength(0);
    await as(owner);
    expect((await db.query('UPDATE public.apartments SET archived_at=now() WHERE id=$1 RETURNING id', [paid])).rows).toHaveLength(1);
    expect((await failure('UPDATE public.apartments SET created_by=$2 WHERE id=$1', [paid, member])).message).toMatch(/permission denied/);
    await as(null);
    expect((await db.query('SELECT 1 FROM public.financial_payments')).rows).toHaveLength(1);
    await as(owner);
    await db.query('UPDATE public.apartments SET archived_at=NULL WHERE id=$1', [paid]);
    await as(null);
    expect((await db.query<{ a: string | null }>('SELECT archived_at AS a FROM public.apartments WHERE id=$1', [paid])).rows[0]?.a).toBeNull();
  });
});

describe('Mensagens de erro do banco', () => {
  it('P0001 (RAISE EXCEPTION das nossas funções, em português) aparece como está', () => {
    expect(dbMessage({ code: 'P0001', message: 'Essa categoria é de receita. Escolha uma categoria de despesa.' }, 'Falhou.')).toBe('Essa categoria é de receita. Escolha uma categoria de despesa.');
  });
  it('os outros códigos continuam com a mensagem genérica, sem o texto do Postgres', () => {
    expect(dbMessage({ code: 'XX000', message: 'relation "x" does not exist' }, 'Falhou.')).toBe('Falhou.');
    expect(dbMessage({ code: '23505', message: 'duplicate key value violates unique constraint "x"' }, 'Falhou.')).toBe('Esse registro já existe.');
    expect(dbMessage({ code: 'P0001', message: '' }, 'Falhou.')).toBe('Falhou.');
  });
});

describe('Início: vencidos dos últimos 60 dias', () => {
  const item = (key: string, date: string, overdue: boolean): Upcoming => ({ key, date, name: key, amount: 100, kind: 'Despesa', overdue });
  const items = [item('antigo', '2026-09-01', true), item('limite', '2026-10-06', true), item('recente', '2026-11-20', true), item('proximo', '2026-12-10', false)];
  it('mostra só os vencidos dos últimos 60 dias e conta todos para "Ver todos (N)"', () => {
    const due = recentDue(items, '2026-12-05');
    expect(due.shown.map((u) => u.key)).toEqual(['limite', 'recente', 'proximo']);
    expect([due.overdue, due.hidden]).toEqual([3, 1]);
  });
  it('"Ver todos" mostra tudo', () => {
    expect(recentDue(items, '2026-12-05', true).shown).toHaveLength(4);
  });
  it('a tela tem o botão "Ver todos (N)"', () => {
    expect(readFileSync('src/routes/_authenticated/_app/inicio.tsx', 'utf8')).toContain('`Ver todos (${due.overdue})`');
  });
});

describe('Textos e dados de exemplo', () => {
  it('Previsão: cenário "Minha renda + receitas da casa" com explicação', () => {
    const page = readFileSync('src/routes/_authenticated/_app/previsao.tsx', 'utf8');
    expect(page).toContain("partner: 'Minha renda + receitas da casa'");
    expect(page).toContain('as entradas pessoais das outras pessoas nunca entram');
    expect(page).not.toContain('Com toda a renda da casa');
  });
  it('testes e seed sem nomes de bancos reais', () => {
    for (const path of ['src/test/card-bills.test.ts', 'src/test/backup-fixture.ts', 'supabase/seed.example.sql']) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(/Nubank|'Inter'/);
    }
  });
  it('project_id do Supabase é casa-ape', () => {
    expect(readFileSync('supabase/config.jsonc', 'utf8')).toContain('"project_id": "casa-ape"');
  });
});

// @vitest-environment node
// Disposable local PostgreSQL only; no Supabase credentials or production writes.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';

const db = new PGlite();
const user = '00000000-0000-4000-8000-000000000011';
const other = '00000000-0000-4000-8000-000000000012';
let personalHouse = '';
async function signIn(id: string) { await db.query("SELECT set_config('test.user', $1, false)", [id]); }
beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.user',true),'')::uuid$$;
    GRANT USAGE ON SCHEMA auth TO authenticated,anon;
    CREATE TABLE public.households(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL,created_by uuid NOT NULL);
    CREATE TABLE public.household_members(household_id uuid NOT NULL REFERENCES public.households(id),user_id uuid,role text);
    CREATE TABLE public.test_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),household_id uuid REFERENCES public.households(id),amount_cents bigint);
    CREATE FUNCTION public.session_assurance_ok() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IS NOT NULL AND coalesce(current_setting('test.mfa_block',true),'')<>'yes'$$;
    CREATE FUNCTION public.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid())$$;
    CREATE FUNCTION public.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$SELECT public.session_assurance_ok() AND EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner')$$;
    CREATE FUNCTION public.create_household(house_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE h uuid; BEGIN IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Auth'; END IF; IF EXISTS(SELECT 1 FROM public.household_members WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Already joined'; END IF; INSERT INTO public.households(name,created_by) VALUES(house_name,auth.uid()) RETURNING id INTO h; INSERT INTO public.household_members VALUES(h,auth.uid(),'owner'); RETURN h; END$$;
    GRANT SELECT,UPDATE ON public.households TO authenticated;
    ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
    CREATE POLICY house_read ON public.households FOR SELECT TO authenticated USING(public.is_member(id));
    CREATE POLICY house_update ON public.households FOR UPDATE TO authenticated USING(public.is_owner(id)) WITH CHECK(public.is_owner(id));`);
  await db.exec(readFileSync('supabase/migrations/20261126000011_optional_personal_workspace_and_investments.sql','utf8'));
  await db.exec('SET ROLE authenticated');
}, 30000);
afterAll(async () => { await db.close(); });
describe('Criação opcional e privacidade, PostgreSQL local', () => {
  it('cria apenas o pessoal, sem ativar casa ou apê', async () => {
    await signIn(user);
    const result = await db.query<{id:string}>("SELECT public.create_personal_workspace('Meu pessoal') as id");
    personalHouse = result.rows[0]?.id ?? '';
    expect(personalHouse).not.toBe('');
    const flags = await db.query('SELECT house_enabled,apartment_enabled FROM public.households WHERE id=$1', [personalHouse]);
    expect(flags.rows[0]).toEqual({ house_enabled: false, apartment_enabled: false });
  });
  it('ativar casa e apê depois preserva os lançamentos e a mesma identidade', async () => {
    await db.exec('RESET ROLE');
    await db.query('INSERT INTO public.test_transactions(household_id,amount_cents) VALUES($1,12345)', [personalHouse]);
    await db.exec('SET ROLE authenticated'); await signIn(user);
    await db.query("UPDATE public.households SET house_enabled=true,apartment_enabled=true,name='Minha casa' WHERE id=$1",[personalHouse]);
    await db.exec('RESET ROLE');
    const result = await db.query('SELECT household_id,amount_cents FROM public.test_transactions');
    expect(result.rows).toEqual([{household_id:personalHouse,amount_cents:12345}]);
    await db.exec('SET ROLE authenticated');
  });
  it('cria ambos e um investimento na mesma operação', async () => {
    await signIn(other);
    const result = await db.query<{id:string}>("SELECT public.create_personal_workspace('Casa',true,true,'Reserva','both') as id");
    const h = result.rows[0]?.id;
    const flags = await db.query('SELECT house_enabled,apartment_enabled FROM public.households WHERE id=$1',[h]);
    expect(flags.rows[0]).toEqual({house_enabled:true,apartment_enabled:true});
    const projects = await db.query('SELECT name,kind FROM public.investment_projects');
    expect(projects.rows).toEqual([{name:'Reserva',kind:'both'}]);
  });
  it('não dá acesso aos investimentos privados de outro membro da mesma casa', async () => {
    await db.exec('RESET ROLE');
    await db.query("INSERT INTO public.household_members VALUES($1,$2,'partner')",[personalHouse,other]);
    const project = await db.query<{id:string}>("INSERT INTO public.investment_projects(household_id,created_by,name,kind) VALUES($1,$2,'Privado','both') RETURNING id",[personalHouse,user]);
    const id = project.rows[0]?.id;
    await db.exec('SET ROLE authenticated'); await signIn(other);
    expect((await db.query('SELECT id FROM public.investment_projects WHERE id=$1',[id])).rows).toEqual([]);
    await expect(db.query("INSERT INTO public.investment_entries(household_id,project_id,created_by,kind,entry_date,amount_cents) VALUES($1,$2,$3,'deposit','2026-12-05',100)",[personalHouse,id,other])).rejects.toThrow();
  });
  it('o caminho de criação não ignora uma exigência de segundo fator', async () => {
    await signIn('00000000-0000-4000-8000-000000000013');
    await db.exec("SELECT set_config('test.mfa_block','yes',false)");
    await expect(db.query("SELECT public.create_personal_workspace('Bloqueado')")).rejects.toThrow('Verifique seu acesso');
    await db.exec("SELECT set_config('test.mfa_block','',false)");
  });
  it('pessoas não autenticadas não podem chamar a criação', async () => {
    const result = await db.query<{allowed:boolean}>("SELECT has_function_privilege('anon','public.create_personal_workspace(text,boolean,boolean,text,text)','execute') AS allowed");
    expect(result.rows[0]?.allowed).toBe(false);
  });
});
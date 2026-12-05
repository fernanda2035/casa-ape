ALTER TABLE public.households ADD COLUMN house_enabled boolean NOT NULL DEFAULT true, ADD COLUMN apartment_enabled boolean NOT NULL DEFAULT true;
CREATE TABLE public.investment_projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), created_by uuid NOT NULL,
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100), kind text NOT NULL CHECK(kind IN ('goal','investment','both')),
 target_cents bigint NOT NULL DEFAULT 0 CHECK(target_cents BETWEEN 0 AND 1000000000000), target_date date, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id, household_id)
);
GRANT SELECT, INSERT, DELETE ON public.investment_projects TO authenticated;
GRANT UPDATE(name, kind, target_cents, target_date) ON public.investment_projects TO authenticated;
GRANT ALL ON public.investment_projects TO service_role;
ALTER TABLE public.investment_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY investment_projects_read ON public.investment_projects FOR SELECT TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
CREATE POLICY investment_projects_insert ON public.investment_projects FOR INSERT TO authenticated WITH CHECK(created_by=(select auth.uid()) AND public.is_member(household_id));
CREATE POLICY investment_projects_update ON public.investment_projects FOR UPDATE TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id)) WITH CHECK(created_by=(select auth.uid()) AND public.is_member(household_id));
CREATE POLICY investment_projects_delete ON public.investment_projects FOR DELETE TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
CREATE INDEX investment_projects_owner_house ON public.investment_projects(created_by,household_id,created_at);
CREATE INDEX investment_projects_house ON public.investment_projects(household_id);
CREATE TABLE public.investment_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES public.households(id), project_id uuid NOT NULL,
 created_by uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('deposit','withdrawal','yield')), entry_date date NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN -1000000000000 AND 1000000000000 AND amount_cents<>0 AND (kind='yield' OR amount_cents>0)),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=200), created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(project_id,household_id) REFERENCES public.investment_projects(id,household_id)
);
GRANT SELECT, INSERT, DELETE ON public.investment_entries TO authenticated;
GRANT ALL ON public.investment_entries TO service_role;
ALTER TABLE public.investment_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY investment_entries_read ON public.investment_entries FOR SELECT TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
CREATE POLICY investment_entries_insert ON public.investment_entries FOR INSERT TO authenticated WITH CHECK(created_by=(select auth.uid()) AND public.is_member(household_id) AND EXISTS(SELECT 1 FROM public.investment_projects p WHERE p.id=project_id AND p.household_id=investment_entries.household_id AND p.created_by=(select auth.uid())));
CREATE POLICY investment_entries_delete ON public.investment_entries FOR DELETE TO authenticated USING(created_by=(select auth.uid()) AND public.is_member(household_id));
CREATE INDEX investment_entries_owner_house ON public.investment_entries(created_by,household_id,entry_date);
CREATE INDEX investment_entries_project_house ON public.investment_entries(project_id,household_id);
CREATE INDEX investment_entries_house ON public.investment_entries(household_id);
CREATE OR REPLACE FUNCTION public.create_personal_workspace(space_name text, with_house boolean DEFAULT false, with_apartment boolean DEFAULT false, investment_name text DEFAULT NULL, investment_kind text DEFAULT 'both') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE h uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Verifique seu acesso' USING ERRCODE='42501'; END IF;
 IF length(btrim(space_name)) NOT BETWEEN 1 AND 100 OR space_name IS NULL OR with_house IS NULL OR with_apartment IS NULL THEN RAISE EXCEPTION 'Nome ou opções inválidos'; END IF;
 IF investment_name IS NOT NULL AND (length(btrim(investment_name)) NOT BETWEEN 1 AND 100 OR investment_kind NOT IN ('goal','investment','both') OR investment_kind IS NULL) THEN RAISE EXCEPTION 'Investimento inválido'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 h:=public.create_household(space_name);
 UPDATE public.households SET house_enabled=with_house, apartment_enabled=with_apartment WHERE id=h AND created_by=auth.uid();
 IF investment_name IS NOT NULL THEN INSERT INTO public.investment_projects(household_id,created_by,name,kind) VALUES(h,auth.uid(),btrim(investment_name),investment_kind); END IF;
 RETURN h;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_personal_workspace(text,boolean,boolean,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.create_personal_workspace(text,boolean,boolean,text,text) TO authenticated;
COMMENT ON TABLE public.investment_projects IS 'Private user investment goals and applications. Not included in portable backup schema version 1.';
COMMENT ON TABLE public.investment_entries IS 'Separate investment ledger: deposits, withdrawals and signed yields. Does not feed monthlyLedger or portable backup v1.';
CREATE TABLE public.apartment_fund_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('deposit','expense')),
  purpose text NOT NULL DEFAULT 'outro' CHECK (purpose IN ('pagamento','moveis','eletro','conserto','outro')),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 200),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  owner_user_id uuid NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apartment_fund_entries TO authenticated;
GRANT ALL ON public.apartment_fund_entries TO service_role;
ALTER TABLE public.apartment_fund_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY fund_read ON public.apartment_fund_entries FOR SELECT TO authenticated USING ((select public.is_member(household_id)));
CREATE POLICY fund_insert ON public.apartment_fund_entries FOR INSERT TO authenticated WITH CHECK ((select public.is_member(household_id)) AND created_by = (select auth.uid()));
CREATE POLICY fund_update ON public.apartment_fund_entries FOR UPDATE TO authenticated USING ((select public.is_member(household_id))) WITH CHECK ((select public.is_member(household_id)));
CREATE POLICY fund_delete ON public.apartment_fund_entries FOR DELETE TO authenticated USING ((select public.is_member(household_id)) AND (created_by = (select auth.uid()) OR (select public.is_owner(household_id))));
CREATE INDEX apartment_fund_household_idx ON public.apartment_fund_entries (household_id, entry_date);
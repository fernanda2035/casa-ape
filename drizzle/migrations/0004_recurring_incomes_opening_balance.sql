ALTER TABLE public.households ADD COLUMN opening_balance_cents bigint NOT NULL DEFAULT 0;
CREATE TABLE public.recurring_incomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 200),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  scope text NOT NULL CHECK (scope IN ('house','personal')),
  paid_by_user_id uuid NOT NULL,
  start_month date NOT NULL,
  end_month date,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_month IS NULL OR end_month >= start_month)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_incomes TO authenticated;
GRANT ALL ON public.recurring_incomes TO service_role;
ALTER TABLE public.recurring_incomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY ri_read ON public.recurring_incomes FOR SELECT TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid() OR public.is_owner(household_id)));
CREATE POLICY ri_insert ON public.recurring_incomes FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = auth.uid());
CREATE POLICY ri_update ON public.recurring_incomes FOR UPDATE TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid())) WITH CHECK (public.is_member(household_id) AND (scope = 'house' OR created_by = auth.uid()));
CREATE POLICY ri_delete ON public.recurring_incomes FOR DELETE TO authenticated USING (public.is_member(household_id) AND (created_by = auth.uid() OR public.is_owner(household_id)));
CREATE INDEX recurring_incomes_household_idx ON public.recurring_incomes (household_id);
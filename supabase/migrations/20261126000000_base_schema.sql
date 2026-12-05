-- Esquema base do Casa & Apê.
-- Reconstruído a partir do código do app (tipos gerados, regras do AGENTS.md e plano original),
-- porque a versão inicial do banco só existia na nuvem do Lovable e não vinha no código exportado.
-- As migrações seguintes (share code, backup, investimentos...) são as originais do projeto.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ───────────────────────── Perfis ─────────────────────────
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 80),
  avatar_url text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
  email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.handle_auth_user_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url, email)
  VALUES (
    NEW.id,
    left(coalesce(nullif(btrim(NEW.raw_user_meta_data->>'full_name'),''), nullif(btrim(NEW.raw_user_meta_data->>'name'),''), split_part(coalesce(NEW.email,'usuario'),'@',1)),80),
    nullif(NEW.raw_user_meta_data->>'avatar_url',''),
    lower(coalesce(NEW.email,''))
  )
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, updated_at = now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_auth_user_profile() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER profiles_touch BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ───────────────────────── Casa e membros ─────────────────────────
CREATE TABLE public.households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  created_by uuid NOT NULL DEFAULT auth.uid()
);

CREATE TABLE public.household_members (
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','partner')),
  PRIMARY KEY (household_id, user_id)
);
CREATE INDEX household_members_user_idx ON public.household_members(user_id);

CREATE TABLE public.household_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'partner' CHECK (role = 'partner'),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz
);

-- 2FA é opcional: só quem tem autenticador verificado precisa estar em aal2.
CREATE OR REPLACE FUNCTION public.session_assurance_ok()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT auth.uid() IS NOT NULL AND (
    coalesce(auth.jwt()->>'aal','aal1') = 'aal2'
    OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified')
  )
$$;

CREATE OR REPLACE FUNCTION public.is_member(h uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.session_assurance_ok() AND EXISTS (SELECT 1 FROM public.household_members WHERE household_id = h AND user_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.is_owner(h uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.session_assurance_ok() AND EXISTS (SELECT 1 FROM public.household_members WHERE household_id = h AND user_id = auth.uid() AND role = 'owner')
$$;

CREATE OR REPLACE FUNCTION public.create_household(house_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Verifique seu acesso' USING ERRCODE = '42501'; END IF;
  IF house_name IS NULL OR char_length(btrim(house_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Nome inválido'; END IF;
  IF EXISTS (SELECT 1 FROM public.household_members WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Usuario ja vinculado a uma casa'; END IF;
  INSERT INTO public.households(name, created_by) VALUES (btrim(house_name), auth.uid()) RETURNING id INTO h;
  INSERT INTO public.household_members(household_id, user_id, role) VALUES (h, auth.uid(), 'owner');
  RETURN h;
END $$;

-- ───────────────────────── Cadastros ─────────────────────────
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  kind text NOT NULL DEFAULT 'expense' CHECK (kind IN ('income','expense')),
  monthly_cap_cents bigint CHECK (monthly_cap_cents IS NULL OR monthly_cap_cents >= 0),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  UNIQUE (household_id, id)
);
CREATE UNIQUE INDEX categories_household_name_idx ON public.categories (household_id, lower(name));

CREATE OR REPLACE FUNCTION public.trim_category_name()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.name := btrim(regexp_replace(NEW.name, '\s+', ' ', 'g')); RETURN NEW; END $$;
CREATE TRIGGER categories_trim BEFORE INSERT OR UPDATE OF name ON public.categories FOR EACH ROW EXECUTE FUNCTION public.trim_category_name();

CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  kind text NOT NULL DEFAULT 'bank' CHECK (kind IN ('bank','card')),
  due_day integer CHECK (due_day BETWEEN 1 AND 31),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  UNIQUE (household_id, id)
);

CREATE TABLE public.cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  due_day integer NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  total_debt_cents bigint NOT NULL DEFAULT 0 CHECK (total_debt_cents >= 0),
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('house','personal')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  UNIQUE (household_id, id)
);

-- ───────────────────────── Planos e lançamentos ─────────────────────────
CREATE TABLE public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  qty integer CHECK (qty IS NULL OR qty BETWEEN 1 AND 600),
  category_id uuid NOT NULL,
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  start_month date NOT NULL CHECK (extract(day FROM start_month) = 1),
  end_month date CHECK (end_month IS NULL OR extract(day FROM end_month) = 1),
  cut_candidate boolean NOT NULL DEFAULT false,
  cut_type text CHECK (cut_type IS NULL OR char_length(cut_type) <= 80),
  cut_decision boolean NOT NULL DEFAULT false,
  payment_method text NOT NULL DEFAULT 'tbd' CHECK (payment_method IN ('pix_debit','loan','card_in_bill','tbd')),
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('house','personal')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  UNIQUE (household_id, id),
  CHECK (end_month IS NULL OR end_month >= start_month),
  FOREIGN KEY (household_id, category_id) REFERENCES public.categories(household_id, id)
);

CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  date date NOT NULL,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 200),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  category_id uuid NOT NULL,
  paid_by_user_id uuid NOT NULL DEFAULT auth.uid(),
  account_id uuid,
  card_id uuid,
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('house','personal')),
  nature text NOT NULL DEFAULT 'variable' CHECK (nature IN ('fixed','installment','variable')),
  installment_no integer NOT NULL DEFAULT 1 CHECK (installment_no BETWEEN 1 AND 600),
  installment_total integer NOT NULL DEFAULT 1 CHECK (installment_total BETWEEN 1 AND 600),
  plan_id uuid,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  CHECK (installment_no <= installment_total),
  FOREIGN KEY (household_id, category_id) REFERENCES public.categories(household_id, id),
  FOREIGN KEY (household_id, account_id) REFERENCES public.accounts(household_id, id),
  FOREIGN KEY (household_id, card_id) REFERENCES public.cards(household_id, id),
  FOREIGN KEY (household_id, plan_id) REFERENCES public.plans(household_id, id) ON DELETE CASCADE,
  FOREIGN KEY (household_id, paid_by_user_id) REFERENCES public.household_members(household_id, user_id)
);
CREATE INDEX transactions_household_date_idx ON public.transactions (household_id, date);
CREATE INDEX transactions_plan_idx ON public.transactions (plan_id);

CREATE TABLE public.card_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 200),
  card_id uuid,
  category_id uuid NOT NULL,
  total_cents bigint NOT NULL CHECK (total_cents > 0),
  installments integer NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 600),
  first_month date NOT NULL CHECK (extract(day FROM first_month) = 1),
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('house','personal')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  FOREIGN KEY (household_id, card_id) REFERENCES public.cards(household_id, id),
  FOREIGN KEY (household_id, category_id) REFERENCES public.categories(household_id, id)
);

CREATE TABLE public.card_payment_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('house','personal')),
  created_by uuid NOT NULL DEFAULT auth.uid()
);

CREATE TABLE public.card_monthly_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  card_id uuid NOT NULL,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('house','personal')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  UNIQUE (card_id, month),
  FOREIGN KEY (household_id, card_id) REFERENCES public.cards(household_id, id) ON DELETE CASCADE
);

-- ───────────────────────── Apê ─────────────────────────
CREATE TABLE public.property_plan (
  household_id uuid PRIMARY KEY REFERENCES public.households(id) ON DELETE CASCADE,
  manual_variable_cents bigint NOT NULL DEFAULT 153500 CHECK (manual_variable_cents >= 0),
  saved_today_cents bigint NOT NULL DEFAULT 0 CHECK (saved_today_cents >= 0),
  count_other_cards boolean NOT NULL DEFAULT false,
  count_card_payments boolean NOT NULL DEFAULT false,
  scenario text NOT NULL DEFAULT 'original' CHECK (scenario IN ('original','adiado')),
  plan_start_month date CHECK (plan_start_month IS NULL OR extract(day FROM plan_start_month) = 1),
  assumptions jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(assumptions) = 'object'),
  created_by uuid NOT NULL DEFAULT auth.uid()
);

CREATE TABLE public.property_commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  original_date date NOT NULL,
  scenario_date date,
  paid boolean NOT NULL DEFAULT false,
  kind text NOT NULL CHECK (kind IN ('sinal','entrada','avaliacao','custas','mensal','intermediaria','assinatura_caixa','chaves')),
  counts_in_goal boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL DEFAULT auth.uid()
);

CREATE TABLE public.property_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
  monthly_cents bigint NOT NULL CHECK (monthly_cents >= 0),
  qty integer NOT NULL CHECK (qty BETWEEN 1 AND 600),
  start_original date NOT NULL CHECK (extract(day FROM start_original) = 1),
  start_scenario date CHECK (start_scenario IS NULL OR extract(day FROM start_scenario) = 1),
  corrected boolean NOT NULL DEFAULT false,
  kind text NOT NULL CHECK (char_length(kind) BETWEEN 1 AND 80),
  counts_in_goal boolean NOT NULL DEFAULT true,
  paid boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid()
);

CREATE TABLE public.property_series_payments (
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  series_id uuid NOT NULL REFERENCES public.property_series(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  paid boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  PRIMARY KEY (series_id, month)
);

CREATE TABLE public.works_progress (
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  estimated_pct numeric NOT NULL CHECK (estimated_pct BETWEEN 0 AND 100),
  measured_pct numeric CHECK (measured_pct IS NULL OR measured_pct BETWEEN 0 AND 100),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  PRIMARY KEY (household_id, month)
);

-- Pagamentos parciais/totais de lançamentos e parcelas do apê.
CREATE TABLE public.financial_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE CASCADE,
  commitment_id uuid REFERENCES public.property_commitments(id) ON DELETE CASCADE,
  series_id uuid REFERENCES public.property_series(id) ON DELETE CASCADE,
  installment_no integer NOT NULL DEFAULT 1 CHECK (installment_no BETWEEN 1 AND 600),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  payment_date date NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  CHECK (num_nonnulls(transaction_id, commitment_id, series_id) = 1)
);
CREATE INDEX financial_payments_household_idx ON public.financial_payments (household_id);

-- Pagamento só pode apontar para algo da mesma casa.
CREATE OR REPLACE FUNCTION public.check_payment_target()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_house uuid;
BEGIN
  IF NEW.transaction_id IS NOT NULL THEN SELECT household_id INTO target_house FROM public.transactions WHERE id = NEW.transaction_id;
  ELSIF NEW.commitment_id IS NOT NULL THEN SELECT household_id INTO target_house FROM public.property_commitments WHERE id = NEW.commitment_id;
  ELSE SELECT household_id INTO target_house FROM public.property_series WHERE id = NEW.series_id; END IF;
  IF target_house IS DISTINCT FROM NEW.household_id THEN RAISE EXCEPTION 'Pagamento de outra casa' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER financial_payments_target BEFORE INSERT OR UPDATE ON public.financial_payments FOR EACH ROW EXECUTE FUNCTION public.check_payment_target();

-- ───────────────────────── Auditoria ─────────────────────────
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid,
  user_id uuid,
  action text NOT NULL,
  table_name text NOT NULL,
  row_id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_household_idx ON public.audit_log (household_id, at);

-- Registra só ids e ação (nunca valores ou e-mails).
CREATE OR REPLACE FUNCTION public.audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb := to_jsonb(coalesce(NEW, OLD)); rid text;
BEGIN
  rid := coalesce(r->>'id', concat_ws(':', r->>'household_id', r->>'series_id', r->>'month'));
  INSERT INTO public.audit_log(household_id, user_id, action, table_name, row_id)
  VALUES (CASE WHEN TG_TABLE_NAME = 'households' THEN (r->>'id')::uuid ELSE (r->>'household_id')::uuid END, auth.uid(), TG_OP, TG_TABLE_NAME, rid);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_row() FROM public, anon, authenticated;

-- ───────────────────────── Permissões (RLS) ─────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','households','household_members','household_invites','categories','accounts','cards','plans','transactions','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','works_progress','financial_payments','audit_log'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;

  -- Dados com escopo casa/pessoal: pessoais só para quem criou, quem pagou, ou a dona.
  FOREACH t IN ARRAY ARRAY['cards','plans','transactions','card_purchases','card_payment_plan','card_monthly_payments'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format($p$CREATE POLICY %1$s_read ON public.%1$I FOR SELECT TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid()) OR %2$s OR public.is_owner(household_id)))$p$,
      t, CASE WHEN t = 'transactions' THEN 'paid_by_user_id = (select auth.uid())' WHEN t = 'plans' THEN 'owner_user_id = (select auth.uid())' ELSE 'false' END);
    EXECUTE format($p$CREATE POLICY %1$s_insert ON public.%1$I FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_update ON public.%1$I FOR UPDATE TO authenticated USING (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid()))) WITH CHECK (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid())))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_delete ON public.%1$I FOR DELETE TO authenticated USING (public.is_member(household_id) AND (created_by = (select auth.uid()) OR public.is_owner(household_id)))$p$, t);
  END LOOP;

  -- Cadastros compartilhados da casa.
  FOREACH t IN ARRAY ARRAY['categories','accounts'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format($p$CREATE POLICY %1$s_read ON public.%1$I FOR SELECT TO authenticated USING (public.is_member(household_id))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_insert ON public.%1$I FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_update ON public.%1$I FOR UPDATE TO authenticated USING (public.is_member(household_id)) WITH CHECK (public.is_member(household_id))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_delete ON public.%1$I FOR DELETE TO authenticated USING (public.is_member(household_id) AND (created_by = (select auth.uid()) OR public.is_owner(household_id)))$p$, t);
  END LOOP;

  -- Apê e obra: membros leem, só a dona escreve.
  FOREACH t IN ARRAY ARRAY['property_plan','property_commitments','property_series','property_series_payments','works_progress'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format($p$CREATE POLICY %1$s_read ON public.%1$I FOR SELECT TO authenticated USING (public.is_member(household_id))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_insert ON public.%1$I FOR INSERT TO authenticated WITH CHECK (public.is_owner(household_id) AND created_by = (select auth.uid()))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_update ON public.%1$I FOR UPDATE TO authenticated USING (public.is_owner(household_id)) WITH CHECK (public.is_owner(household_id))$p$, t);
    EXECUTE format($p$CREATE POLICY %1$s_delete ON public.%1$I FOR DELETE TO authenticated USING (public.is_owner(household_id))$p$, t);
  END LOOP;

  -- Auditoria em todas as tabelas financeiras.
  FOREACH t IN ARRAY ARRAY['households','household_members','categories','accounts','cards','plans','transactions','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','works_progress','financial_payments'] LOOP
    EXECUTE format('CREATE TRIGGER %1$s_audit AFTER INSERT OR UPDATE OR DELETE ON public.%1$I FOR EACH ROW EXECUTE FUNCTION public.audit_row()', t);
  END LOOP;
END $$;

-- Perfis: cada um edita o seu; membros da mesma casa se enxergam.
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;
CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (
  id = (select auth.uid()) OR EXISTS (
    SELECT 1 FROM public.household_members mine JOIN public.household_members theirs ON theirs.household_id = mine.household_id
    WHERE mine.user_id = (select auth.uid()) AND theirs.user_id = profiles.id));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

-- Casa: membros leem; só a dona altera. Criação só pela função create_household.
GRANT SELECT, UPDATE ON public.households TO authenticated;
CREATE POLICY households_read ON public.households FOR SELECT TO authenticated USING (public.is_member(id));
CREATE POLICY households_update ON public.households FOR UPDATE TO authenticated USING (public.is_owner(id)) WITH CHECK (public.is_owner(id));

-- Membros: todos leem; só a dona remove parceiros. Entrada só por convite.
GRANT SELECT, DELETE ON public.household_members TO authenticated;
CREATE POLICY members_read ON public.household_members FOR SELECT TO authenticated USING (public.is_member(household_id));
CREATE POLICY members_delete ON public.household_members FOR DELETE TO authenticated USING (public.is_owner(household_id) AND role = 'partner');

-- Convites: só a dona vê (os códigos ficam só como hash).
GRANT SELECT, DELETE ON public.household_invites TO authenticated;
CREATE POLICY invites_read ON public.household_invites FOR SELECT TO authenticated USING (public.is_owner(household_id));
CREATE POLICY invites_delete ON public.household_invites FOR DELETE TO authenticated USING (public.is_owner(household_id));

-- Pagamentos: membros da casa registram; quem registrou ou a dona desfaz.
GRANT SELECT, INSERT, DELETE ON public.financial_payments TO authenticated;
CREATE POLICY payments_read ON public.financial_payments FOR SELECT TO authenticated USING (public.is_member(household_id));
CREATE POLICY payments_insert ON public.financial_payments FOR INSERT TO authenticated WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()));
CREATE POLICY payments_delete ON public.financial_payments FOR DELETE TO authenticated USING (public.is_member(household_id) AND (created_by = (select auth.uid()) OR public.is_owner(household_id)));

-- Auditoria: só a dona lê; ninguém escreve diretamente.
GRANT SELECT ON public.audit_log TO authenticated;
CREATE POLICY audit_read ON public.audit_log FOR SELECT TO authenticated USING (public.is_owner(household_id));

-- ───────────────────────── Funções de lançamento ─────────────────────────
-- Mesmo mês de `m`, no dia `d` (limitado ao último dia do mês).
CREATE OR REPLACE FUNCTION public.month_with_day(m date, d integer)
RETURNS date LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT make_date(extract(year FROM m)::int, extract(month FROM m)::int,
    least(d, extract(day FROM (date_trunc('month', m) + interval '1 month - 1 day'))::int))
$$;

-- Cria um lançamento; com parcelas, cria um plano e uma transação por mês (tudo atômico).
-- Roda com as permissões de quem chama (RLS vale normalmente). O id do aparelho evita duplicar no reenvio.
CREATE OR REPLACE FUNCTION public.create_entry(
  entry_id uuid, entry_description text, entry_category text, entry_amount_cents bigint, entry_date date,
  entry_scope text, entry_nature text, entry_paid_by uuid,
  entry_account uuid DEFAULT NULL, entry_card uuid DEFAULT NULL, entry_installments integer DEFAULT 1)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE h uuid; cat uuid; cat_kind text; plan uuid; n integer := coalesce(entry_installments, 1); i integer; start date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Verifique seu acesso' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE id = entry_id) THEN RETURN entry_id; END IF;
  SELECT household_id INTO h FROM public.household_members WHERE user_id = auth.uid() LIMIT 1;
  IF h IS NULL THEN RAISE EXCEPTION 'Crie ou entre em uma casa antes de lançar.'; END IF;
  IF n NOT BETWEEN 1 AND 48 THEN RAISE EXCEPTION 'Parcelas entre 1 e 48.'; END IF;
  IF (n > 1) <> (entry_nature = 'installment') THEN RAISE EXCEPTION 'Use a natureza parcelada quando houver mais de uma parcela.'; END IF;
  IF entry_account IS NOT NULL AND entry_card IS NOT NULL THEN RAISE EXCEPTION 'Escolha conta ou cartão, não os dois.'; END IF;

  SELECT id, kind INTO cat, cat_kind FROM public.categories WHERE household_id = h AND lower(name) = lower(btrim(entry_category));
  IF cat IS NULL THEN
    INSERT INTO public.categories(household_id, name, kind, created_by) VALUES (h, btrim(entry_category), 'expense', auth.uid()) RETURNING id INTO cat;
  ELSIF cat_kind <> 'expense' THEN
    RAISE EXCEPTION 'Essa categoria é de receita. Escolha uma categoria de despesa.';
  END IF;

  IF n = 1 THEN
    INSERT INTO public.transactions(id, household_id, date, description, amount_cents, category_id, paid_by_user_id, account_id, card_id, scope, nature, created_by)
    VALUES (entry_id, h, entry_date, btrim(entry_description), entry_amount_cents, cat, entry_paid_by, entry_account, entry_card, entry_scope, entry_nature, auth.uid());
    RETURN entry_id;
  END IF;

  start := date_trunc('month', entry_date)::date;
  INSERT INTO public.plans(household_id, name, amount_cents, qty, category_id, owner_user_id, start_month, end_month, payment_method, scope, created_by)
  VALUES (h, btrim(entry_description), entry_amount_cents, n, cat, entry_paid_by, start, (start + make_interval(months => n - 1))::date,
          CASE WHEN entry_card IS NOT NULL THEN 'card_in_bill' ELSE 'pix_debit' END, entry_scope, auth.uid())
  RETURNING id INTO plan;
  FOR i IN 1..n LOOP
    INSERT INTO public.transactions(id, household_id, date, description, amount_cents, category_id, paid_by_user_id, account_id, card_id, scope, nature, installment_no, installment_total, plan_id, created_by)
    VALUES (CASE WHEN i = 1 THEN entry_id ELSE gen_random_uuid() END, h,
            public.month_with_day((start + make_interval(months => i - 1))::date, extract(day FROM entry_date)::int),
            btrim(entry_description), entry_amount_cents, cat, entry_paid_by, entry_account, entry_card, entry_scope, 'installment', i, n, plan, auth.uid());
  END LOOP;
  RETURN entry_id;
END $$;

-- Edita nome/valor/categoria/parcelas/início de um plano e refaz o cronograma.
-- Parcelas já pagas (com pagamento registrado) ou de meses passados ficam como estão;
-- o número da parcela é estável, então pagamentos continuam ligados quando as datas mudam.
CREATE OR REPLACE FUNCTION public.edit_financial_plan(
  plan_id_input uuid, plan_name text, plan_amount bigint, plan_category uuid,
  plan_qty integer DEFAULT NULL, plan_start date DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE p public.plans; tpl public.transactions; start date; day integer; current_month date := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date; i integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Verifique seu acesso' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.plans WHERE id = plan_id_input FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.categories WHERE id = plan_category AND household_id = p.household_id AND kind = 'expense') THEN RAISE EXCEPTION 'Escolha uma categoria de despesa válida.'; END IF;
  IF plan_qty IS NOT NULL AND plan_qty NOT BETWEEN 1 AND 600 THEN RAISE EXCEPTION 'Quantidade de parcelas inválida.'; END IF;
  start := coalesce(date_trunc('month', plan_start)::date, p.start_month);

  UPDATE public.plans SET name = btrim(plan_name), amount_cents = plan_amount, category_id = plan_category, qty = plan_qty, start_month = start,
    end_month = CASE WHEN plan_qty IS NOT NULL THEN (start + make_interval(months => plan_qty - 1))::date ELSE p.end_month END
  WHERE id = p.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para editar este plano.' USING ERRCODE = '42501'; END IF;

  SELECT * INTO tpl FROM public.transactions WHERE plan_id = p.id ORDER BY installment_no LIMIT 1;
  IF NOT FOUND THEN RETURN true; END IF; -- plano sem lançamentos ligados (ex.: recorrente)
  day := extract(day FROM tpl.date)::int;

  -- Parcelas abertas: novo nome, valor, categoria e data.
  UPDATE public.transactions t SET description = btrim(plan_name), amount_cents = plan_amount, category_id = plan_category,
    date = public.month_with_day((start + make_interval(months => t.installment_no - 1))::date, day)
  WHERE t.plan_id = p.id AND t.date >= current_month
    AND NOT EXISTS (SELECT 1 FROM public.financial_payments f WHERE f.transaction_id = t.id);

  IF plan_qty IS NOT NULL THEN
    DELETE FROM public.transactions t WHERE t.plan_id = p.id AND t.installment_no > plan_qty
      AND NOT EXISTS (SELECT 1 FROM public.financial_payments f WHERE f.transaction_id = t.id);
    IF EXISTS (SELECT 1 FROM public.transactions WHERE plan_id = p.id AND installment_no > plan_qty) THEN
      RAISE EXCEPTION 'Há parcelas pagas depois da nova quantidade. Desfaça esses pagamentos antes.';
    END IF;
    FOR i IN 1..plan_qty LOOP
      IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE plan_id = p.id AND installment_no = i) THEN
        INSERT INTO public.transactions(household_id, date, description, amount_cents, category_id, paid_by_user_id, account_id, card_id, scope, nature, installment_no, installment_total, plan_id, created_by)
        VALUES (p.household_id, public.month_with_day((start + make_interval(months => i - 1))::date, day), btrim(plan_name), plan_amount, plan_category,
                tpl.paid_by_user_id, tpl.account_id, tpl.card_id, tpl.scope, 'installment', i, plan_qty, p.id, auth.uid());
      END IF;
    END LOOP;
    UPDATE public.transactions SET installment_total = plan_qty WHERE plan_id = p.id;
  END IF;
  RETURN true;
END $$;

REVOKE EXECUTE ON FUNCTION public.create_household(text), public.create_entry(uuid,text,text,bigint,date,text,text,uuid,uuid,uuid,integer),
  public.edit_financial_plan(uuid,text,bigint,uuid,integer,date), public.is_member(uuid), public.is_owner(uuid), public.session_assurance_ok() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_household(text), public.create_entry(uuid,text,text,bigint,date,text,text,uuid,uuid,uuid,integer),
  public.edit_financial_plan(uuid,text,bigint,uuid,integer,date), public.is_member(uuid), public.is_owner(uuid), public.session_assurance_ok() TO authenticated;

-- ───────────────────────── Fotos de perfil ─────────────────────────
INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY avatars_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'avatars');
CREATE POLICY avatars_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY avatars_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY avatars_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);

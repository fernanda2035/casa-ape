-- Investimentos: onde está o dinheiro, rentabilidade, taxas de referência, reserva de emergência e
-- aportes/resgates ligados ao Pessoal. Investimentos continuam privados de quem criou e fora do backup.

-- ───────────── Onde está o dinheiro ─────────────
ALTER TABLE public.investment_projects
  ADD COLUMN institution text CHECK (institution IS NULL OR char_length(institution) <= 80),
  ADD COLUMN product text CHECK (product IS NULL OR char_length(product) <= 80),
  ADD COLUMN rate_type text NOT NULL DEFAULT 'none' CHECK (rate_type IN ('pre', 'cdi', 'ipca', 'none')),
  -- Fração: % a.a. no pré (0,12 = 12%), % do CDI (1,10 = 110%) ou spread do IPCA+ (0,06 = IPCA + 6%).
  ADD COLUMN rate_value numeric(12, 8) CHECK (rate_value IS NULL OR rate_value BETWEEN 0 AND 10),
  ADD COLUMN liquidity text NOT NULL DEFAULT 'daily' CHECK (liquidity IN ('daily', 'maturity', 'days')),
  ADD COLUMN liquidity_days integer,
  ADD COLUMN maturity_date date,
  ADD COLUMN tax_exempt boolean NOT NULL DEFAULT false,
  ADD COLUMN monthly_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (monthly_contribution_cents BETWEEN 0 AND 1000000000000),
  ADD COLUMN is_emergency_reserve boolean NOT NULL DEFAULT false,
  -- Reserva: quantos meses de gastos e, se a pessoa preferir, a média digitada (nula = média do ledger).
  ADD COLUMN reserve_months smallint NOT NULL DEFAULT 6 CHECK (reserve_months BETWEEN 1 AND 60),
  ADD COLUMN reserve_expense_cents bigint CHECK (reserve_expense_cents IS NULL OR reserve_expense_cents BETWEEN 0 AND 1000000000000),
  ADD CONSTRAINT investment_projects_rate_type_value_check CHECK (rate_type <> 'none' OR rate_value IS NULL),
  ADD CONSTRAINT investment_projects_liquidity_days_rule CHECK ((liquidity = 'days') = (liquidity_days IS NOT NULL) AND (liquidity_days IS NULL OR liquidity_days BETWEEN 1 AND 3650));
COMMENT ON COLUMN public.investment_projects.rate_value IS 'Fração: % a.a. no pré, % do CDI (1,10 = 110%) ou spread do IPCA+. Nula enquanto a pessoa não preenche.';

-- No máximo uma reserva de emergência por pessoa em cada casa.
CREATE UNIQUE INDEX investment_projects_one_reserve ON public.investment_projects (household_id, created_by) WHERE is_emergency_reserve;

REVOKE UPDATE ON public.investment_projects FROM authenticated;
GRANT UPDATE (name, kind, target_cents, target_date, institution, product, rate_type, rate_value, liquidity, liquidity_days,
  maturity_date, tax_exempt, monthly_contribution_cents, is_emergency_reserve, reserve_months, reserve_expense_cents)
  ON public.investment_projects TO authenticated;

-- ───────────── Taxas de referência (sem internet) ─────────────
CREATE TABLE public.market_rates (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  cdi_annual numeric(12, 8) CHECK (cdi_annual IS NULL OR cdi_annual BETWEEN -1 AND 10),
  ipca_annual numeric(12, 8) CHECK (ipca_annual IS NULL OR ipca_annual BETWEEN -1 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.market_rates IS 'CDI e IPCA anuais (fração) digitados pela própria pessoa, para a projeção dos investimentos. Fora do backup.';
ALTER TABLE public.market_rates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_rates FROM authenticated, anon;
GRANT SELECT, INSERT ON public.market_rates TO authenticated;
GRANT UPDATE (cdi_annual, ipca_annual, updated_at) ON public.market_rates TO authenticated;
GRANT ALL ON public.market_rates TO service_role;
CREATE POLICY market_rates_read ON public.market_rates FOR SELECT TO authenticated USING (public.session_assurance_ok() AND user_id = (select auth.uid()));
CREATE POLICY market_rates_insert ON public.market_rates FOR INSERT TO authenticated WITH CHECK (public.session_assurance_ok() AND user_id = (select auth.uid()));
CREATE POLICY market_rates_update ON public.market_rates FOR UPDATE TO authenticated USING (public.session_assurance_ok() AND user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

-- Grava as duas taxas de uma vez, com a data de atualização.
CREATE OR REPLACE FUNCTION public.set_market_rates(cdi numeric DEFAULT NULL, ipca numeric DEFAULT NULL) RETURNS timestamptz
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE stamp timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.market_rates(user_id, cdi_annual, ipca_annual, updated_at) VALUES (auth.uid(), cdi, ipca, now())
  ON CONFLICT (user_id) DO UPDATE SET cdi_annual = EXCLUDED.cdi_annual, ipca_annual = EXCLUDED.ipca_annual, updated_at = now()
  RETURNING updated_at INTO stamp;
  RETURN stamp;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_market_rates(numeric, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_market_rates(numeric, numeric) TO authenticated;

-- ───────────── Aporte/resgate ligado ao Pessoal ─────────────
-- O movimento guarda o lançamento que criou; apagar o lançamento apaga o movimento (cascata),
-- e apagar o movimento apaga o lançamento (gatilho abaixo).
ALTER TABLE public.investment_entries ADD COLUMN transaction_id uuid UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public.investment_entry_drop_transaction() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.transaction_id IS NOT NULL THEN
    DELETE FROM public.transactions WHERE id = OLD.transaction_id AND household_id = OLD.household_id AND created_by = OLD.created_by;
  END IF;
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.investment_entry_drop_transaction() FROM public, anon, authenticated;
CREATE TRIGGER investment_entries_drop_transaction AFTER DELETE ON public.investment_entries FOR EACH ROW EXECUTE FUNCTION public.investment_entry_drop_transaction();

-- Editar valor ou data do lançamento em Lançar acompanha o movimento ligado.
CREATE OR REPLACE FUNCTION public.investment_entry_follow_transaction() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.investment_entries SET amount_cents = NEW.amount_cents, entry_date = NEW.date
  WHERE transaction_id = NEW.id AND (amount_cents, entry_date) IS DISTINCT FROM (NEW.amount_cents, NEW.date);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.investment_entry_follow_transaction() FROM public, anon, authenticated;
CREATE TRIGGER transactions_follow_investment AFTER UPDATE OF amount_cents, date ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.investment_entry_follow_transaction();

-- Registra aporte, resgate ou rendimento numa transação, idempotente pelo id do movimento.
-- Com also_personal (aporte ou resgate), cria também um lançamento pessoal: o aporte vira despesa
-- na categoria "Investimentos" e o resgate vira receita em "Resgate de investimentos" (criadas se faltarem).
CREATE OR REPLACE FUNCTION public.record_investment_entry(
  entry_id uuid, project uuid, entry_kind text, amount bigint, entry_date date, entry_description text DEFAULT '', also_personal boolean DEFAULT true)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); p public.investment_projects; e public.investment_entries; cat public.categories;
  cat_name text; cat_kind text; tx uuid; label text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('investment_entry:' || entry_id::text, 0));
  SELECT * INTO e FROM public.investment_entries WHERE id = entry_id;
  IF FOUND THEN RETURN e.id; END IF;
  SELECT * INTO p FROM public.investment_projects WHERE id = project AND created_by = me;
  IF NOT FOUND OR NOT public.is_member(p.household_id) THEN RAISE EXCEPTION 'Investimento não encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF entry_kind NOT IN ('deposit', 'withdrawal', 'yield') THEN RAISE EXCEPTION 'Movimento inválido.' USING ERRCODE = '22023'; END IF;

  IF also_personal AND entry_kind <> 'yield' THEN
    cat_name := CASE entry_kind WHEN 'deposit' THEN 'Investimentos' ELSE 'Resgate de investimentos' END;
    cat_kind := CASE entry_kind WHEN 'deposit' THEN 'expense' ELSE 'income' END;
    SELECT * INTO cat FROM public.categories WHERE household_id = p.household_id AND lower(name) = lower(cat_name);
    IF NOT FOUND THEN
      INSERT INTO public.categories(household_id, name, kind, created_by) VALUES (p.household_id, cat_name, cat_kind, me)
        ON CONFLICT DO NOTHING RETURNING * INTO cat;
      IF cat.id IS NULL THEN SELECT * INTO cat FROM public.categories WHERE household_id = p.household_id AND lower(name) = lower(cat_name); END IF;
    END IF;
    IF cat.kind IS DISTINCT FROM cat_kind THEN
      RAISE EXCEPTION 'A categoria "%" já existe com outro tipo. Renomeie essa categoria para lançar no Pessoal.', cat_name;
    END IF;
    label := CASE entry_kind WHEN 'deposit' THEN 'Aporte: ' ELSE 'Resgate: ' END || p.name;
    INSERT INTO public.transactions(household_id, date, description, amount_cents, category_id, paid_by_user_id, scope, nature, created_by)
    VALUES (p.household_id, entry_date, left(label, 200), amount, cat.id, me, 'personal', 'variable', me)
    RETURNING id INTO tx;
  END IF;

  INSERT INTO public.investment_entries(id, household_id, project_id, created_by, kind, entry_date, amount_cents, description, transaction_id)
  VALUES (entry_id, p.household_id, p.id, me, entry_kind, entry_date, amount, coalesce(entry_description, ''), tx);
  RETURN entry_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_investment_entry(uuid, uuid, text, bigint, date, text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_investment_entry(uuid, uuid, text, bigint, date, text, boolean) TO authenticated;

-- ───────────── Backup ─────────────
-- O backup não leva investimentos, mas substituir os dados apaga e recria os lançamentos da casa.
-- Antes disso, os movimentos ligados se desligam do lançamento, para não sumirem com ele: o movimento
-- fica no investimento, e o lançamento volta do backup como uma despesa ou receita comum.
ALTER FUNCTION public.import_household_backup(uuid, jsonb, text, text) RENAME TO import_household_backup_core;
REVOKE EXECUTE ON FUNCTION public.import_household_backup_core(uuid, jsonb, text, text) FROM public, anon, authenticated;
CREATE FUNCTION public.import_household_backup(h uuid, payload jsonb, expected_revision text, confirmation text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_owner(h) THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode importar.' USING ERRCODE = '42501'; END IF;
  UPDATE public.investment_entries SET transaction_id = NULL WHERE household_id = h AND transaction_id IS NOT NULL;
  RETURN public.import_household_backup_core(h, payload, expected_revision, confirmation);
END $$;
REVOKE EXECUTE ON FUNCTION public.import_household_backup(uuid, jsonb, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_household_backup(uuid, jsonb, text, text) TO authenticated;

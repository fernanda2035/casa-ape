-- Convite e cálculos corrigidos.
-- 1. accept_invite: aceita o código curto com ou sem hífen e usa códigos de erro distintos (a tela mapeia por código).
-- 2. transactions.recurring_income_id: o lançamento guarda a receita recorrente a que pertence.
-- 3. create_income: receita (e recorrência) numa só transação, idempotente pelo id do lançamento.
-- 4. set_entry_due_day: muda o vencimento de um gasto ou de toda a série (mesmo plan_id) numa só transação.
-- 5. save_contract: salva o contrato do apê e refaz a agenda numa só transação, sem apagar item com pagamento.
-- 6. backup_spec_v2: intermediárias e extras do contrato podem levar um id estável.
-- Trechos marcados com ">>>" e "<<<" são executados pelos testes em PostgreSQL local (PGlite).

-- >>> convite
CREATE OR REPLACE FUNCTION public.accept_invite(token text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE inv public.household_invites; tok text := btrim(token);
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  -- Short code ABCDE-23456: with or without the hyphen, any case. Older links carry a uuid.
  IF tok ~ '^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$' THEN tok := upper(replace(tok, '-', '')); END IF;
  SELECT * INTO inv FROM public.household_invites WHERE token_hash = encode(sha256(convert_to(tok, 'UTF8')), 'hex') FOR UPDATE;
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at <= now() OR (inv.email <> '*' AND inv.email <> lower(coalesce(auth.jwt()->>'email', ''))) THEN
    RAISE EXCEPTION 'Convite inválido ou expirado.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.households WHERE id = inv.household_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.household_members WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Esta conta já faz parte de uma casa.' USING ERRCODE = '23505'; END IF;
  INSERT INTO public.household_members(household_id, user_id, role) VALUES (inv.household_id, auth.uid(), 'partner');
  UPDATE public.household_invites SET accepted_at = now() WHERE id = inv.id;
  RETURN inv.household_id;
END $$;
-- <<< convite

-- >>> coluna recorrente
ALTER TABLE public.recurring_incomes ADD CONSTRAINT recurring_incomes_household_id_id_key UNIQUE (household_id, id);
ALTER TABLE public.transactions ADD COLUMN recurring_income_id uuid;
-- Stopping a recurrence keeps its lançamentos; they just lose the link.
ALTER TABLE public.transactions ADD CONSTRAINT transactions_recurring_income_fkey
  FOREIGN KEY (household_id, recurring_income_id) REFERENCES public.recurring_incomes(household_id, id) ON DELETE SET NULL (recurring_income_id);
CREATE INDEX transactions_recurring_income_idx ON public.transactions(recurring_income_id) WHERE recurring_income_id IS NOT NULL;
-- Existing entries: linked once here the way the app used to match them on every read
-- (same household, category, person and description, within the recurrence).
UPDATE public.transactions t SET recurring_income_id = r.id
  FROM public.recurring_incomes r
 WHERE t.recurring_income_id IS NULL AND t.household_id = r.household_id AND t.category_id = r.category_id
   AND t.paid_by_user_id = r.paid_by_user_id AND t.description = r.description
   AND t.date >= r.start_month AND (r.end_month IS NULL OR date_trunc('month', t.date) <= r.end_month);
-- <<< coluna recorrente

-- >>> receitas
-- Income in one step. The same entry_id twice (double click, retry) returns the first entry and
-- never creates a second recurrence. A one-off entry in a month of a recurrence with the same
-- category, person and description is linked to it, so the forecast does not count that month twice.
CREATE OR REPLACE FUNCTION public.create_income(
  entry_id uuid, h uuid, category_name text, amount bigint, entry_date date, entry_description text, entry_scope text,
  make_recurring boolean DEFAULT false, recurring_end date DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); cat public.categories; rid uuid; first_month date := date_trunc('month', entry_date)::date;
BEGIN
  IF me IS NULL OR NOT public.is_member(h) THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  IF category_name IS NULL OR char_length(btrim(category_name)) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Categoria inválida.' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('create_income:' || entry_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.transactions WHERE id = entry_id) THEN RETURN entry_id; END IF;
  SELECT * INTO cat FROM public.categories WHERE household_id = h AND lower(name) = lower(btrim(category_name));
  IF NOT FOUND THEN
    INSERT INTO public.categories(household_id, name, kind, created_by) VALUES (h, btrim(category_name), 'income', me)
      ON CONFLICT DO NOTHING RETURNING * INTO cat;
    IF cat.id IS NULL THEN SELECT * INTO cat FROM public.categories WHERE household_id = h AND lower(name) = lower(btrim(category_name)); END IF;
  END IF;
  IF cat.id IS NULL THEN RAISE EXCEPTION 'Categoria não encontrada.' USING ERRCODE = 'P0002'; END IF;
  IF cat.kind <> 'income' THEN RAISE EXCEPTION 'Já existe uma categoria de despesa com esse nome.' USING ERRCODE = 'CA001'; END IF;
  IF make_recurring THEN
    INSERT INTO public.recurring_incomes(household_id, description, category_id, amount_cents, scope, paid_by_user_id, start_month, end_month, created_by)
    VALUES (h, entry_description, cat.id, amount, entry_scope, me, first_month, date_trunc('month', recurring_end)::date, me)
    RETURNING id INTO rid;
  ELSE
    SELECT r.id INTO rid FROM public.recurring_incomes r
     WHERE r.household_id = h AND r.category_id = cat.id AND r.paid_by_user_id = me AND r.description = entry_description
       AND r.start_month <= first_month AND (r.end_month IS NULL OR r.end_month >= first_month)
       AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.recurring_income_id = r.id AND date_trunc('month', t.date) = first_month)
     ORDER BY r.start_month, r.id LIMIT 1;
  END IF;
  INSERT INTO public.transactions(id, household_id, description, amount_cents, date, scope, nature, category_id, paid_by_user_id, created_by, recurring_income_id)
  VALUES (entry_id, h, entry_description, amount, entry_date, entry_scope, 'variable', cat.id, me, me, rid);
  RETURN entry_id;
END $$;
REVOKE ALL ON FUNCTION public.create_income(uuid, uuid, text, bigint, date, text, text, boolean, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_income(uuid, uuid, text, bigint, date, text, text, boolean, date) TO authenticated;

-- After a backup import (whose lançamentos carry no link), relinks a household's entries to its recurrences.
CREATE OR REPLACE FUNCTION public.link_recurring_income_entries(h uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE changed integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_member(h) THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  UPDATE public.transactions t SET recurring_income_id = r.id
    FROM public.recurring_incomes r
   WHERE t.household_id = h AND r.household_id = h AND t.recurring_income_id IS NULL AND t.category_id = r.category_id
     AND t.paid_by_user_id = r.paid_by_user_id AND t.description = r.description
     AND t.date >= r.start_month AND (r.end_month IS NULL OR date_trunc('month', t.date) <= r.end_month);
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.link_recurring_income_entries(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.link_recurring_income_entries(uuid) TO authenticated;
-- <<< receitas

-- >>> vencimento
-- New due day for one expense or, with whole_series, for every entry of the same plan from its month on.
-- All or nothing: if any entry of the series cannot be changed by the caller, nothing changes.
CREATE OR REPLACE FUNCTION public.set_entry_due_day(entry_id uuid, due_day integer, whole_series boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE t public.transactions; expected integer; changed integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  IF due_day IS NULL OR due_day NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'Dia de vencimento inválido.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM public.transactions WHERE id = entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gasto não encontrado.' USING ERRCODE = 'P0002'; END IF;
  SELECT count(*) INTO expected FROM public.transactions x
   WHERE x.id = t.id OR (whole_series AND t.plan_id IS NOT NULL AND x.household_id = t.household_id AND x.plan_id = t.plan_id AND x.date >= date_trunc('month', t.date));
  UPDATE public.transactions x
     SET date = (date_trunc('month', x.date) + make_interval(days => least(due_day, extract(day FROM date_trunc('month', x.date) + interval '1 month - 1 day')::integer) - 1))::date
   WHERE x.id = t.id OR (whole_series AND t.plan_id IS NOT NULL AND x.household_id = t.household_id AND x.plan_id = t.plan_id AND x.date >= date_trunc('month', t.date));
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> expected THEN RAISE EXCEPTION 'Sem permissão para mudar todas as parcelas.' USING ERRCODE = '42501'; END IF;
  RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.set_entry_due_day(uuid, integer, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_entry_due_day(uuid, integer, boolean) TO authenticated;
-- <<< vencimento

-- >>> contrato
-- Saves an apartment contract and rebuilds its schedule in one transaction. Each schedule item has a
-- stable key (fixed parts by name, intermediates and extras by their own id), kept in
-- assumptions.contract_ids. An item that leaves the schedule is deleted only when nothing was paid on it.
CREATE OR REPLACE FUNCTION public.save_contract(h uuid, apt uuid, saved_today bigint, discount bigint, contract jsonb, items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  old_assumptions jsonb; old_ids jsonb; ids jsonb := '{}'::jsonb; item jsonb; item_key text; item_id uuid; old_value text; n integer;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_owner(h) THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode alterar o apê.' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(contract) IS DISTINCT FROM 'object' OR jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_array_length(items) > 100 THEN
    RAISE EXCEPTION 'Contrato inválido.' USING ERRCODE = '22023';
  END IF;
  -- One save at a time per apartment plan.
  PERFORM 1 FROM public.apartments WHERE id = apt AND household_id = h FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Planejamento do apê não encontrado.' USING ERRCODE = 'P0002'; END IF;
  SELECT assumptions INTO old_assumptions FROM public.property_plan WHERE apartment_id = apt AND household_id = h FOR UPDATE;
  IF jsonb_typeof(old_assumptions) IS DISTINCT FROM 'object' THEN old_assumptions := '{}'::jsonb; END IF;
  old_ids := CASE WHEN jsonb_typeof(old_assumptions->'contract_ids') = 'object' THEN old_assumptions->'contract_ids' ELSE '{}'::jsonb END;

  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    item_key := item->>'key';
    IF item_key IS NULL OR item_key !~ '^[A-Za-z0-9_-]{1,60}$' OR ids ? item_key THEN RAISE EXCEPTION 'Item do contrato inválido.' USING ERRCODE = '22023'; END IF;
    old_value := old_ids->>item_key;
    item_id := CASE WHEN old_value ~ uuid_pattern THEN old_value::uuid ELSE gen_random_uuid() END;
    IF item->>'table' = 'commitment' THEN
      INSERT INTO public.property_commitments AS c (id, household_id, apartment_id, name, kind, amount_cents, original_date, counts_in_goal, created_by)
      VALUES (item_id, h, apt, item->>'name', item->>'kind', (item->>'amount_cents')::bigint, (item->>'date')::date, (item->>'counts_in_goal')::boolean, auth.uid())
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, amount_cents = excluded.amount_cents,
        original_date = excluded.original_date, counts_in_goal = excluded.counts_in_goal
      WHERE c.household_id = h AND c.apartment_id = apt;
    ELSIF item->>'table' = 'series' THEN
      INSERT INTO public.property_series AS s (id, household_id, apartment_id, name, kind, monthly_cents, qty, start_original, corrected, counts_in_goal, created_by)
      VALUES (item_id, h, apt, item->>'name', item->>'kind', (item->>'monthly_cents')::bigint, (item->>'qty')::integer, (item->>'start')::date,
        (item->>'corrected')::boolean, (item->>'counts_in_goal')::boolean, auth.uid())
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, monthly_cents = excluded.monthly_cents, qty = excluded.qty,
        start_original = excluded.start_original, corrected = excluded.corrected, counts_in_goal = excluded.counts_in_goal
      WHERE s.household_id = h AND s.apartment_id = apt;
    ELSE
      RAISE EXCEPTION 'Item do contrato inválido.' USING ERRCODE = '22023';
    END IF;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 1 THEN RAISE EXCEPTION 'Item do contrato ligado a outro apê.' USING ERRCODE = '42501'; END IF;
    ids := ids || jsonb_build_object(item_key, item_id);
  END LOOP;

  FOR item_key, old_value IN SELECT key, value FROM jsonb_each_text(old_ids) LOOP
    CONTINUE WHEN ids ? item_key OR old_value !~ uuid_pattern;
    item_id := old_value::uuid;
    IF EXISTS (SELECT 1 FROM public.financial_payments WHERE commitment_id = item_id OR series_id = item_id)
       OR EXISTS (SELECT 1 FROM public.property_series_payments WHERE series_id = item_id AND paid)
       OR EXISTS (SELECT 1 FROM public.property_commitments WHERE id = item_id AND paid)
       OR EXISTS (SELECT 1 FROM public.property_series WHERE id = item_id AND paid) THEN
      ids := ids || jsonb_build_object(item_key, item_id); -- has a payment: kept
    ELSE
      DELETE FROM public.property_commitments WHERE id = item_id AND household_id = h AND apartment_id = apt;
      DELETE FROM public.property_series WHERE id = item_id AND household_id = h AND apartment_id = apt;
    END IF;
  END LOOP;

  INSERT INTO public.property_plan AS p (household_id, apartment_id, saved_today_cents, assumptions, created_by)
  VALUES (h, apt, saved_today, old_assumptions || jsonb_build_object(
    'contract', contract, 'contract_ids', ids, 'total_price_cents', contract->'price', 'discount_cents', discount,
    'keys_date', contract->'keys', 'annual_correction_rate', contract->'correction_rate',
    'correction_base_month', to_char(date_trunc('month', (contract->>'down_now_date')::date), 'YYYY-MM-DD')), auth.uid())
  ON CONFLICT (apartment_id) DO UPDATE SET saved_today_cents = excluded.saved_today_cents, assumptions = excluded.assumptions
  WHERE p.household_id = h;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode alterar o apê.' USING ERRCODE = '42501'; END IF;
  RETURN ids;
END $$;
REVOKE ALL ON FUNCTION public.save_contract(uuid, uuid, bigint, bigint, jsonb, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_contract(uuid, uuid, bigint, bigint, jsonb, jsonb) TO authenticated;
-- <<< contrato

-- >>> backup spec
-- Version 2 now lets contract intermediates and extras carry their stable id (same spec as backupSpec in backup-schema.ts).
CREATE OR REPLACE FUNCTION public.backup_spec_v2()
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $fn$
SELECT $spec${"type":"object","fields":{"app":{"type":"string","enum":["casa-ape"]},"schema_version":{"type":"number","enum":[2]},"exported_at":{"type":"string","format":"datetime"},"data":{"type":"object","fields":{"households":{"type":"array","items":{"type":"object","fields":{"name":{"type":"string","min":1,"max":100},"opening_balance_cents":{"type":"number","integer":true,"min":-1000000000000,"max":1000000000000},"home_list_saved_cents":{"type":"number","integer":true,"min":0,"max":1000000000000}}},"max":1},"categories":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"kind":{"type":"string","enum":["income","expense"]},"monthly_cap_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"nullable":true}}},"max":10000},"accounts":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"kind":{"type":"string","enum":["bank","card"]},"due_day":{"type":"number","integer":true,"min":1,"max":31,"nullable":true}}},"max":10000},"cards":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"due_day":{"type":"number","integer":true,"min":1,"max":31},"closing_day":{"type":"number","integer":true,"min":1,"max":31,"nullable":true},"total_debt_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"plans":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"qty":{"type":"number","integer":true,"min":1,"max":600,"nullable":true},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"owner_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"start_month":{"type":"string","format":"month"},"end_month":{"type":"string","format":"month","nullable":true},"cut_candidate":{"type":"boolean"},"cut_type":{"type":"string","min":0,"max":80,"nullable":true},"cut_decision":{"type":"boolean"},"payment_method":{"type":"string","enum":["pix_debit","loan","card_in_bill","tbd"]},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"transactions":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"date":{"type":"string","format":"date"},"description":{"type":"string","min":1,"max":200},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"paid_by_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"account_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"scope":{"type":"string","enum":["house","personal"]},"nature":{"type":"string","enum":["fixed","installment","variable"]},"installment_no":{"type":"number","integer":true,"min":1,"max":600},"installment_total":{"type":"number","integer":true,"min":1,"max":600},"plan_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true}}},"max":10000},"recurring_incomes":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"description":{"type":"string","min":1,"max":200},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]},"paid_by_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"start_month":{"type":"string","format":"date"},"end_month":{"type":"string","format":"date","nullable":true}}},"max":10000},"card_purchases":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"description":{"type":"string","min":1,"max":200},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"total_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"installments":{"type":"number","integer":true,"min":1,"max":600},"first_month":{"type":"string","format":"month"},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"card_payment_plan":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"month":{"type":"string","format":"month"},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"card_monthly_payments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"month":{"type":"string","format":"month"},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"apartments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80}}},"max":100},"property_plan":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"manual_variable_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"saved_today_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"count_other_cards":{"type":"boolean"},"count_card_payments":{"type":"boolean"},"scenario":{"type":"string","enum":["original","adiado"]},"plan_start_month":{"type":"string","format":"month","nullable":true},"assumptions":{"type":"object","fields":{"contract":{"type":"object","fields":{"price":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_total":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_now":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_now_date":{"type":"string","format":"date"},"down_rest_qty":{"type":"number","integer":true,"min":0,"max":120},"down_rest_start":{"type":"string","format":"date"},"m1_value":{"type":"number","integer":true,"min":0,"max":1000000000000},"m1_qty":{"type":"number","integer":true,"min":0,"max":240},"m1_start":{"type":"string","format":"date"},"m2_value":{"type":"number","integer":true,"min":0,"max":1000000000000},"m2_qty":{"type":"number","integer":true,"min":0,"max":240},"m2_start":{"type":"string","format":"date"},"intermediates":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|int[1-9][0-9]*|extra[1-9][0-9]*)$","max":40,"optional":true},"value":{"type":"number","integer":true,"min":0,"max":1000000000000},"date":{"type":"string","format":"date"}}},"max":12},"subsidy":{"type":"number","integer":true,"min":0,"max":1000000000000},"fgts_balance":{"type":"number","integer":true,"min":0,"max":1000000000000},"use_fgts":{"type":"boolean"},"financed":{"type":"number","integer":true,"min":0,"max":1000000000000},"annual_rate":{"type":"number","min":0,"max":1},"term_months":{"type":"number","integer":true,"min":0,"max":480},"caixa_first":{"type":"number","integer":true,"min":0,"max":1000000000000},"caixa_signing":{"type":"string","format":"date"},"works_start":{"type":"string","format":"date"},"works_end":{"type":"string","format":"date"},"keys":{"type":"string","format":"date"},"admin_fee":{"type":"number","integer":true,"min":0,"max":1000000000000},"insurance":{"type":"number","integer":true,"min":0,"max":1000000000000},"correction_rate":{"type":"number","min":0,"max":1},"fees_total":{"type":"number","integer":true,"min":0,"max":1000000000000},"fees_installment":{"type":"number","integer":true,"min":0,"max":1000000000000},"fees_qty":{"type":"number","integer":true,"min":0,"max":240},"fees_start":{"type":"string","format":"date"},"extras":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|int[1-9][0-9]*|extra[1-9][0-9]*)$","max":40,"optional":true},"name":{"type":"string","min":1,"max":160},"amount":{"type":"number","integer":true,"min":0,"max":1000000000000},"date":{"type":"string","format":"date"}}},"max":20},"proposal_income":{"type":"number","integer":true,"min":0,"max":1000000000000},"monthly_income":{"type":"number","integer":true,"min":0,"max":1000000000000},"condo":{"type":"number","integer":true,"min":0,"max":1000000000000},"iptu":{"type":"number","integer":true,"min":0,"max":1000000000000}},"optional":true},"contract_ids":{"type":"object","values":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"optional":true},"total_price_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"optional":true},"discount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"optional":true},"keys_date":{"type":"string","format":"date","optional":true},"annual_correction_rate":{"type":"number","min":0,"max":1,"optional":true},"correction_base_month":{"type":"string","format":"month","optional":true}}},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"property_commitments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"original_date":{"type":"string","format":"date"},"scenario_date":{"type":"string","format":"date","nullable":true},"paid":{"type":"boolean"},"kind":{"type":"string","enum":["sinal","entrada","avaliacao","custas","mensal","intermediaria","assinatura_caixa","chaves"]},"counts_in_goal":{"type":"boolean"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"property_series":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"monthly_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"qty":{"type":"number","integer":true,"min":1,"max":600},"start_original":{"type":"string","format":"month"},"start_scenario":{"type":"string","format":"month","nullable":true},"corrected":{"type":"boolean"},"kind":{"type":"string","min":1,"max":80},"counts_in_goal":{"type":"boolean"},"paid":{"type":"boolean"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"property_series_payments":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"series_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"month":{"type":"string","format":"month"},"paid":{"type":"boolean"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"financial_payments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"transaction_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"commitment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"series_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"installment_no":{"type":"number","integer":true,"min":1,"max":600},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"payment_date":{"type":"string","format":"date"}}},"max":10000},"works_progress":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"month":{"type":"string","format":"month"},"estimated_pct":{"type":"number","min":0,"max":100},"measured_pct":{"type":"number","min":0,"max":100,"nullable":true},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"apartment_fund_entries":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"entry_date":{"type":"string","format":"date"},"kind":{"type":"string","enum":["deposit","expense"]},"purpose":{"type":"string","enum":["pagamento","moveis","eletro","conserto","outro"]},"description":{"type":"string","min":1,"max":200},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"owner_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"home_items":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"category":{"type":"string","min":1,"max":60},"priority":{"type":"number","integer":true,"min":1,"max":3},"estimated_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"have":{"type":"boolean"},"bought":{"type":"boolean"},"paid_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"nullable":true},"notes":{"type":"string","min":0,"max":300,"nullable":true},"link":{"type":"string","format":"url","max":500,"nullable":true},"store":{"type":"string","min":0,"max":120,"nullable":true},"quantity":{"type":"number","integer":true,"min":1,"max":99}}},"max":10000}}}}}$spec$::jsonb
$fn$;
REVOKE ALL ON FUNCTION public.backup_spec_v2() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.backup_spec_v2() TO authenticated;
-- <<< backup spec

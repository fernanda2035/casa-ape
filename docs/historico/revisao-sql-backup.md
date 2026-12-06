> **Documento histórico; não reflete o app atual.**

# SQL da importação — conferência antes de aplicar

Não há dados reais nem credenciais neste SQL. A função verifica a dona da casa, mantém MFA quando habilitado, valida o arquivo, bloqueia outros responsáveis e faz a substituição numa transação. O backup de segurança é baixado pelo botão antes de chamar a função; a revisão evita substituir dados alterados depois da prévia.

Campos excluídos: `households.id`, `households.created_by`; `property_plan.household_id`, `property_plan.created_by` não preserva a identidade original (só “eu”/“parceiro”). Premissas desconhecidas não são exportadas; `contract_ids` troca UUIDs por IDs locais. Todos os outros campos financeiros destas duas tabelas são preservados.

A revisão enviada foi incorporada: especificação no servidor, casa com um membro, bloqueio por casa e limites de tempo. Acrescentei bloqueios das linhas apenas desta casa para que edições comuns também não passem durante a substituição; a leitura da revisão também exige MFA quando habilitado. Sem LOCK TABLE global.

```sql
-- Portable backup v1. No source-household data is changed by this migration.
ALTER TABLE public.audit_log ADD COLUMN IF NOT EXISTS import_counts jsonb;
COMMENT ON COLUMN public.audit_log.import_counts IS 'Record counts by allowlisted type for IMPORT_BACKUP; never financial values.';

-- Shared server specification; tests compare it with the client Zod specification.
CREATE OR REPLACE FUNCTION public.backup_spec_v1()
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $fn$
  SELECT $spec${"type":"object","fields":{"app":{"type":"string","enum":["casa-ape"]},"schema_version":{"type":"number","enum":[1]},"exported_at":{"type":"string","format":"datetime"},"data":{"type":"object","fields":{"households":{"type":"array","items":{"type":"object","fields":{"name":{"type":"string","min":1,"max":100},"opening_balance_cents":{"type":"number","integer":true,"min":-1000000000000,"max":1000000000000},"home_list_saved_cents":{"type":"number","integer":true,"min":0,"max":1000000000000}}},"max":1},"categories":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"kind":{"type":"string","enum":["income","expense"]},"monthly_cap_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"nullable":true}}},"max":10000},"accounts":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"kind":{"type":"string","enum":["bank","card"]},"due_day":{"type":"number","integer":true,"min":1,"max":31,"nullable":true}}},"max":10000},"cards":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"due_day":{"type":"number","integer":true,"min":1,"max":31},"closing_day":{"type":"number","integer":true,"min":1,"max":31,"nullable":true},"total_debt_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"plans":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"qty":{"type":"number","integer":true,"min":1,"max":600,"nullable":true},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"owner_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"start_month":{"type":"string","format":"month"},"end_month":{"type":"string","format":"month","nullable":true},"cut_candidate":{"type":"boolean"},"cut_type":{"type":"string","min":0,"max":80,"nullable":true},"cut_decision":{"type":"boolean"},"payment_method":{"type":"string","enum":["pix_debit","loan","card_in_bill","tbd"]},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"transactions":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"date":{"type":"string","format":"date"},"description":{"type":"string","min":1,"max":200},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"paid_by_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"account_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"scope":{"type":"string","enum":["house","personal"]},"nature":{"type":"string","enum":["fixed","installment","variable"]},"installment_no":{"type":"number","integer":true,"min":1,"max":600},"installment_total":{"type":"number","integer":true,"min":1,"max":600},"plan_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true}}},"max":10000},"recurring_incomes":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"description":{"type":"string","min":1,"max":200},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]},"paid_by_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"start_month":{"type":"string","format":"date"},"end_month":{"type":"string","format":"date","nullable":true}}},"max":10000},"card_purchases":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"description":{"type":"string","min":1,"max":200},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"total_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"installments":{"type":"number","integer":true,"min":1,"max":600},"first_month":{"type":"string","format":"month"},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"card_payment_plan":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"month":{"type":"string","format":"month"},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"card_monthly_payments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"month":{"type":"string","format":"month"},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"property_plan":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"manual_variable_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"saved_today_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"count_other_cards":{"type":"boolean"},"count_card_payments":{"type":"boolean"},"scenario":{"type":"string","enum":["original","adiado"]},"plan_start_month":{"type":"string","format":"month","nullable":true},"assumptions":{"type":"object","fields":{"contract":{"type":"object","fields":{"price":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_total":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_now":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_now_date":{"type":"string","format":"date"},"down_rest_qty":{"type":"number","integer":true,"min":0,"max":120},"down_rest_start":{"type":"string","format":"date"},"m1_value":{"type":"number","integer":true,"min":0,"max":1000000000000},"m1_qty":{"type":"number","integer":true,"min":0,"max":240},"m1_start":{"type":"string","format":"date"},"m2_value":{"type":"number","integer":true,"min":0,"max":1000000000000},"m2_qty":{"type":"number","integer":true,"min":0,"max":240},"m2_start":{"type":"string","format":"date"},"intermediates":{"type":"array","items":{"type":"object","fields":{"value":{"type":"number","integer":true,"min":0,"max":1000000000000},"date":{"type":"string","format":"date"}}},"max":12},"subsidy":{"type":"number","integer":true,"min":0,"max":1000000000000},"fgts_balance":{"type":"number","integer":true,"min":0,"max":1000000000000},"use_fgts":{"type":"boolean"},"financed":{"type":"number","integer":true,"min":0,"max":1000000000000},"annual_rate":{"type":"number","min":0,"max":1},"term_months":{"type":"number","integer":true,"min":0,"max":480},"caixa_first":{"type":"number","integer":true,"min":0,"max":1000000000000},"caixa_signing":{"type":"string","format":"date"},"works_start":{"type":"string","format":"date"},"works_end":{"type":"string","format":"date"},"keys":{"type":"string","format":"date"},"admin_fee":{"type":"number","integer":true,"min":0,"max":1000000000000},"insurance":{"type":"number","integer":true,"min":0,"max":1000000000000},"correction_rate":{"type":"number","min":0,"max":1},"fees_total":{"type":"number","integer":true,"min":0,"max":1000000000000},"fees_installment":{"type":"number","integer":true,"min":0,"max":1000000000000},"fees_qty":{"type":"number","integer":true,"min":0,"max":240},"fees_start":{"type":"string","format":"date"},"extras":{"type":"array","items":{"type":"object","fields":{"name":{"type":"string","min":1,"max":160},"amount":{"type":"number","integer":true,"min":0,"max":1000000000000},"date":{"type":"string","format":"date"}}},"max":20},"proposal_income":{"type":"number","integer":true,"min":0,"max":1000000000000},"monthly_income":{"type":"number","integer":true,"min":0,"max":1000000000000},"condo":{"type":"number","integer":true,"min":0,"max":1000000000000},"iptu":{"type":"number","integer":true,"min":0,"max":1000000000000}},"optional":true},"contract_ids":{"type":"object","values":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"optional":true},"total_price_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"optional":true},"discount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"optional":true},"keys_date":{"type":"string","format":"date","optional":true},"annual_correction_rate":{"type":"number","min":0,"max":1,"optional":true},"correction_base_month":{"type":"string","format":"month","optional":true}}}}},"max":1},"property_commitments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"original_date":{"type":"string","format":"date"},"scenario_date":{"type":"string","format":"date","nullable":true},"paid":{"type":"boolean"},"kind":{"type":"string","enum":["sinal","entrada","avaliacao","custas","mensal","intermediaria","assinatura_caixa","chaves"]},"counts_in_goal":{"type":"boolean"}}},"max":10000},"property_series":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"monthly_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"qty":{"type":"number","integer":true,"min":1,"max":600},"start_original":{"type":"string","format":"month"},"start_scenario":{"type":"string","format":"month","nullable":true},"corrected":{"type":"boolean"},"kind":{"type":"string","min":1,"max":80},"counts_in_goal":{"type":"boolean"},"paid":{"type":"boolean"}}},"max":10000},"property_series_payments":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"series_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"month":{"type":"string","format":"month"},"paid":{"type":"boolean"}}},"max":10000},"financial_payments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"transaction_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"commitment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"series_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"installment_no":{"type":"number","integer":true,"min":1,"max":600},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"payment_date":{"type":"string","format":"date"}}},"max":10000},"works_progress":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"month":{"type":"string","format":"month"},"estimated_pct":{"type":"number","min":0,"max":100},"measured_pct":{"type":"number","min":0,"max":100,"nullable":true}}},"max":10000},"apartment_fund_entries":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"entry_date":{"type":"string","format":"date"},"kind":{"type":"string","enum":["deposit","expense"]},"purpose":{"type":"string","enum":["pagamento","moveis","eletro","conserto","outro"]},"description":{"type":"string","min":1,"max":200},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"owner_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"}}},"max":10000},"home_items":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"category":{"type":"string","min":1,"max":60},"priority":{"type":"number","integer":true,"min":1,"max":3},"estimated_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"have":{"type":"boolean"},"bought":{"type":"boolean"},"paid_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"nullable":true},"notes":{"type":"string","min":0,"max":300,"nullable":true},"link":{"type":"string","format":"url","max":500,"nullable":true},"store":{"type":"string","min":0,"max":120,"nullable":true},"quantity":{"type":"number","integer":true,"min":1,"max":99}}},"max":10000}}}}}$spec$::jsonb
$fn$;
REVOKE ALL ON FUNCTION public.backup_spec_v1() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.backup_spec_v1() TO authenticated;

-- Pure recursive validation; the same specification drives Zod in the app.
CREATE OR REPLACE FUNCTION public.validate_backup_json(v jsonb, s jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE k text; child jsonb; x jsonb; n numeric; d date; stamp timestamptz; typ text;
BEGIN
  IF v IS NULL THEN RETURN coalesce((s->>'optional')::boolean,false); END IF;
  IF v='null'::jsonb THEN RETURN coalesce((s->>'nullable')::boolean,false); END IF;
  typ := s->>'type';
  IF jsonb_typeof(v) <> typ THEN RETURN false; END IF;
  IF s ? 'enum' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s->'enum') e WHERE e=v) THEN RETURN false; END IF;
  IF typ='number' THEN
    n := (v#>>'{}')::numeric;
    IF coalesce((s->>'integer')::boolean,false) AND n<>trunc(n) THEN RETURN false; END IF;
    IF s ? 'min' AND n<(s->>'min')::numeric OR s ? 'max' AND n>(s->>'max')::numeric THEN RETURN false; END IF;
  ELSIF typ='string' THEN
    k := v#>>'{}';
    IF s ? 'min' AND char_length(k)<(s->>'min')::integer OR char_length(k)>coalesce((s->>'max')::integer,1000) THEN RETURN false; END IF;
    IF s ? 'pattern' AND k !~ (s->>'pattern') THEN RETURN false; END IF;
    IF s->>'format' IN ('date','month') THEN
      IF k !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
      d := k::date;
      IF to_char(d,'YYYY-MM-DD')<>k OR s->>'format'='month' AND extract(day from d)<>1 THEN RETURN false; END IF;
    ELSIF s->>'format'='datetime' THEN
      IF k !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' THEN RETURN false; END IF;
      stamp:=k::timestamptz;
    ELSIF s->>'format'='url' AND k !~* '^https?://[^[:space:]<>"'']+$' THEN RETURN false;
    END IF;
  ELSIF typ='array' THEN
    IF jsonb_array_length(v)>coalesce((s->>'max')::integer,10000) THEN RETURN false; END IF;
    FOR x IN SELECT value FROM jsonb_array_elements(v) LOOP
      IF NOT public.validate_backup_json(x,s->'items') THEN RETURN false; END IF;
    END LOOP;
  ELSIF typ='object' THEN
    IF s ? 'values' THEN
      IF (SELECT count(*) FROM jsonb_object_keys(v))>200 THEN RETURN false; END IF;
      FOR k,x IN SELECT key,value FROM jsonb_each(v) LOOP
        IF k !~ '^[a-z][a-z0-9_]{0,79}$' OR NOT public.validate_backup_json(x,s->'values') THEN RETURN false; END IF;
      END LOOP;
    ELSE
      FOR k IN SELECT jsonb_object_keys(v) LOOP IF NOT (s->'fields' ? k) THEN RETURN false; END IF; END LOOP;
      FOR k,child IN SELECT key,value FROM jsonb_each(s->'fields') LOOP
        IF NOT public.validate_backup_json(v->k,child) THEN RETURN false; END IF;
      END LOOP;
    END IF;
  ELSIF typ<>'boolean' THEN RETURN false;
  END IF;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.validate_backup_json(jsonb,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.validate_backup_json(jsonb,jsonb) TO authenticated;

-- Export projection: invoker permissions and no identity columns on households.
CREATE OR REPLACE FUNCTION public.read_household_backup(h uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $fn$
DECLARE res jsonb; part jsonb; t text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_member(h) THEN RAISE EXCEPTION 'Acesso negado.' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object('households',coalesce(jsonb_agg(jsonb_build_object(
    'name',r.name,'opening_balance_cents',r.opening_balance_cents,'home_list_saved_cents',r.home_list_saved_cents)),'[]'::jsonb))
    INTO res FROM public.households r WHERE r.id=h;
  FOREACH t IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'] LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(r) - ''household_id'' ORDER BY to_jsonb(r)::text), ''[]''::jsonb) FROM public.%I r WHERE r.household_id=$1',t) INTO part USING h;
    res:=res || jsonb_build_object(t,part);
  END LOOP;
  RETURN res;
END $fn$;
REVOKE ALL ON FUNCTION public.read_household_backup(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.read_household_backup(uuid) TO authenticated;

-- Private full-household revision. Only the checked owner wrapper and importer can call it.
CREATE OR REPLACE FUNCTION public._household_revision(h uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE acc text:=''; part text; t text;
BEGIN
  SELECT md5(coalesce(to_jsonb(r)::text,'')) INTO part FROM public.households r WHERE r.id=h;
  acc:=acc || coalesce(part,'');
  FOREACH t IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'] LOOP
    EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(r)::text,''|'' ORDER BY to_jsonb(r)::text),'''')) FROM public.%I r WHERE r.household_id=$1',t) INTO part USING h;
    acc:=acc || t || ':' || part || ';';
  END LOOP;
  RETURN md5(acc);
END $fn$;
REVOKE ALL ON FUNCTION public._household_revision(uuid) FROM public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.household_backup_revision(h uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') THEN RAISE EXCEPTION 'Somente a dona pode importar.' USING ERRCODE='42501'; END IF;
  RETURN public._household_revision(h);
END $fn$;
REVOKE ALL ON FUNCTION public.household_backup_revision(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.household_backup_revision(uuid) TO authenticated;

-- Only the destination owner may call the atomic replacement.
CREATE OR REPLACE FUNCTION public.import_household_backup(h uuid, payload jsonb, expected_revision text, confirmation text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp SET statement_timeout='30s' SET lock_timeout='5s' AS $fn$
DECLARE
  actor uuid := auth.uid();
  spec constant jsonb := public.backup_spec_v1();
  allowed constant text[] := ARRAY['households','categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'];
  refs constant jsonb := '{"category_id":"categories","account_id":"accounts","card_id":"cards","plan_id":"plans","transaction_id":"transactions","commitment_id":"property_commitments","series_id":"property_series"}'::jsonb;
  ids jsonb := '{}'::jsonb; prepared jsonb := '{}'::jsonb; counts jsonb := '{}'::jsonb;
  before_state jsonb; before_rows jsonb; table_name text; r jsonb; mapped jsonb; f text; target text; id text; collist text;
  a jsonb; contract_links jsonb; house jsonb; exists_data boolean := false; flag jsonb; member_count integer;
BEGIN
  IF actor IS NULL OR NOT public.session_assurance_ok() OR NOT EXISTS (
    SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner'
  ) THEN RAISE EXCEPTION 'Somente a dona pode importar.' USING ERRCODE='42501'; END IF;
  SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
  IF member_count<>1 THEN RAISE EXCEPTION 'Importação só em casa com um único membro (versão 1).' USING ERRCODE='42501'; END IF;
  IF payload IS NULL OR octet_length(payload::text)>5242880 OR NOT public.validate_backup_json(payload,spec)
    OR jsonb_array_length(payload->'data'->'households')<>1 THEN
    RAISE EXCEPTION 'Backup invalido ou maior que 5 MB.' USING ERRCODE='22023';
  END IF;
  -- Validate anonymous owners and local IDs before touching destination rows.
  FOREACH table_name IN ARRAY allowed LOOP
    counts:=counts || jsonb_build_object(table_name,jsonb_array_length(payload->'data'->table_name));
    FOR r IN SELECT value FROM jsonb_array_elements(payload->'data'->table_name) LOOP
      FOREACH f IN ARRAY ARRAY['created_by','paid_by_user_id','owner_user_id'] LOOP
        IF r ? f AND r->>f<>'eu' THEN RAISE EXCEPTION 'Backup com outro responsavel: importacao bloqueada na versao 1.' USING ERRCODE='22023'; END IF;
      END LOOP;
      IF r ? 'id' THEN
        id:=r->>'id';
        IF id !~ ('^' || table_name || '-[1-9][0-9]*$') OR ids ? id THEN RAISE EXCEPTION 'ID local invalido ou duplicado.' USING ERRCODE='22023'; END IF;
        ids:=ids || jsonb_build_object(id,gen_random_uuid()::text);
      END IF;
    END LOOP;
  END LOOP;
  FOREACH table_name IN ARRAY allowed LOOP
    CONTINUE WHEN table_name='households';
    prepared:=prepared || jsonb_build_object(table_name,'[]'::jsonb);
    FOR r IN SELECT value FROM jsonb_array_elements(payload->'data'->table_name) LOOP
      mapped:=r || jsonb_build_object('household_id',h,'created_by',actor);
      IF r ? 'id' THEN mapped:=jsonb_set(mapped,'{id}',ids->(r->>'id')); END IF;
      FOREACH f IN ARRAY ARRAY['paid_by_user_id','owner_user_id'] LOOP
        IF r ? f THEN mapped:=jsonb_set(mapped,ARRAY[f],to_jsonb(actor)); END IF;
      END LOOP;
      FOR f,target IN SELECT key,value#>>'{}' FROM jsonb_each(refs) LOOP
        IF r ? f AND r->f<>'null'::jsonb THEN
          id:=r->>f;
          IF NOT (ids ? id) OR id !~ ('^' || target || '-[1-9][0-9]*$') THEN RAISE EXCEPTION 'Ligacao ausente ou incorreta.' USING ERRCODE='22023'; END IF;
          mapped:=jsonb_set(mapped,ARRAY[f],ids->id);
        END IF;
      END LOOP;
      IF table_name='transactions' AND (r->>'installment_no')::integer>(r->>'installment_total')::integer THEN RAISE EXCEPTION 'Parcela invalida.'; END IF;
      IF table_name='financial_payments' AND num_nonnulls(r->>'transaction_id',r->>'commitment_id',r->>'series_id')<>1 THEN RAISE EXCEPTION 'Pagamento sem destino unico.'; END IF;
      IF table_name IN ('plans','recurring_incomes') AND r->>'end_month' IS NOT NULL AND r->>'end_month'<r->>'start_month' THEN RAISE EXCEPTION 'Fim anterior ao inicio.'; END IF;
      IF table_name='property_plan' THEN
        a:=r->'assumptions'; contract_links:='{}'::jsonb;
        IF (a->'contract'->>'down_now')::numeric>(a->'contract'->>'down_total')::numeric THEN RAISE EXCEPTION 'Entrada invalida.'; END IF;
        FOR f,id IN SELECT key,value#>>'{}' FROM jsonb_each(coalesce(a->'contract_ids','{}'::jsonb)) LOOP
          IF NOT (ids ? id) OR id !~ '^property_(commitments|series)-[1-9][0-9]*$' THEN RAISE EXCEPTION 'Ligacao do contrato ausente.'; END IF;
          contract_links:=contract_links || jsonb_build_object(f,ids->id);
        END LOOP;
        IF a ? 'contract_ids' THEN a:=jsonb_set(a,'{contract_ids}',contract_links); END IF;
        mapped:=jsonb_set(mapped,'{assumptions}',a);
      END IF;
      prepared:=jsonb_set(prepared,ARRAY[table_name],(prepared->table_name) || jsonb_build_array(mapped));
    END LOOP;
  END LOOP;
  -- No global table lock. Serialize imports and lock only rows belonging to this house.
  PERFORM pg_advisory_xact_lock(hashtextextended('casa-ape-import:' || h::text,0));
  PERFORM 1 FROM public.households destination WHERE destination.id=h FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Casa de destino invalida.' USING ERRCODE='42501'; END IF;
  -- Parent FOR UPDATE also blocks new dependent rows through their household foreign keys.
  PERFORM 1 FROM public.household_members member WHERE member.household_id=h FOR UPDATE;
  FOREACH table_name IN ARRAY allowed LOOP
    CONTINUE WHEN table_name='households';
    EXECUTE format('SELECT 1 FROM public.%I WHERE household_id=$1 FOR UPDATE',table_name) USING h;
  END LOOP;
  SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
  IF member_count<>1 OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'A casa mudou de membros. Abra a prévia novamente.' USING ERRCODE='40001'; END IF;
  IF expected_revision IS NULL OR expected_revision<>public._household_revision(h) THEN RAISE EXCEPTION 'A casa mudou. Abra a previa novamente e baixe um backup atualizado.' USING ERRCODE='40001'; END IF;
  before_rows:=public.read_household_backup(h);
  FOREACH table_name IN ARRAY allowed LOOP
    IF table_name<>'households' AND jsonb_array_length(before_rows->table_name)>0 THEN exists_data:=true; END IF;
  END LOOP;
  house:=before_rows->'households'->0;
  exists_data:=exists_data OR coalesce((house->>'opening_balance_cents')::bigint,0)<>0 OR coalesce((house->>'home_list_saved_cents')::bigint,0)<>0;
  IF exists_data AND confirmation IS DISTINCT FROM 'SUBSTITUIR' THEN RAISE EXCEPTION 'Digite SUBSTITUIR e salve o backup antes de continuar.' USING ERRCODE='22023'; END IF;
  -- All following writes share this transaction. Any trigger/constraint failure rolls back everything.
  FOREACH table_name IN ARRAY ARRAY['financial_payments','property_series_payments','transactions','recurring_incomes','card_purchases','card_monthly_payments','card_payment_plan','plans','property_commitments','property_series','works_progress','property_plan','apartment_fund_entries','home_items','cards','accounts','categories'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE household_id=$1',table_name) USING h;
  END LOOP;
  house:=payload->'data'->'households'->0;
  UPDATE public.households destination SET name=house->>'name',opening_balance_cents=(house->>'opening_balance_cents')::bigint,home_list_saved_cents=(house->>'home_list_saved_cents')::bigint WHERE destination.id=h;
  FOREACH table_name IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','works_progress','home_items','apartment_fund_entries','financial_payments'] LOOP
    FOR mapped IN SELECT value FROM jsonb_array_elements(prepared->table_name) LOOP
      -- Restore paid flags only after ledger insertion, without disabling any validation trigger.
      IF table_name IN ('property_commitments','property_series') THEN mapped:=jsonb_set(mapped,'{paid}','false'::jsonb); END IF;
      SELECT string_agg(format('%I',key),',' ORDER BY key) INTO collist FROM jsonb_object_keys(mapped) key;
      EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1)',table_name,collist,collist,table_name) USING mapped;
    END LOOP;
  END LOOP;
  FOREACH table_name IN ARRAY ARRAY['property_commitments','property_series'] LOOP
    FOR flag IN SELECT value FROM jsonb_array_elements(prepared->table_name) LOOP
      IF (flag->>'paid')::boolean THEN EXECUTE format('UPDATE public.%I SET paid=true WHERE id=$1 AND household_id=$2',table_name) USING (flag->>'id')::uuid,h; END IF;
    END LOOP;
  END LOOP;
  INSERT INTO public.audit_log(household_id,user_id,action,table_name,row_id,at,import_counts)
    VALUES(h,actor,'IMPORT_BACKUP','households',h::text,clock_timestamp(),counts);
  RETURN jsonb_build_object('counts',counts);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.import_household_backup(uuid,jsonb,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_household_backup(uuid,jsonb,text,text) TO authenticated;

```

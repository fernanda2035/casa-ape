-- Vários planejamentos de apê na mesma casa.
-- Antes: property_plan tinha household_id como chave (um apê por casa) e as tabelas do apê
-- eram ligadas só à casa. Agora cada linha pertence a um apê (apartments), e a chave
-- estrangeira composta (household_id, apartment_id) impede apontar para o apê de outra casa.

-- ───────────────────────── Tabela de apês ─────────────────────────
CREATE TABLE public.apartments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, id)
);
COMMENT ON TABLE public.apartments IS 'Planejamentos de apê da casa. Membros leem; só a pessoa responsável cria, renomeia e exclui (a exclusão apaga contrato, parcelas, obra e caixinha).';
ALTER TABLE public.apartments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.apartments FROM anon, authenticated;
GRANT ALL ON public.apartments TO service_role;
GRANT SELECT, INSERT, DELETE ON public.apartments TO authenticated;
GRANT UPDATE (name) ON public.apartments TO authenticated;
-- Mesmas regras das tabelas property_*: membros leem, só a dona escreve.
CREATE POLICY apartments_read ON public.apartments FOR SELECT TO authenticated USING (public.is_member(household_id));
CREATE POLICY apartments_insert ON public.apartments FOR INSERT TO authenticated WITH CHECK (public.is_owner(household_id) AND created_by = (select auth.uid()));
CREATE POLICY apartments_update ON public.apartments FOR UPDATE TO authenticated USING (public.is_owner(household_id)) WITH CHECK (public.is_owner(household_id));
CREATE POLICY apartments_delete ON public.apartments FOR DELETE TO authenticated USING (public.is_owner(household_id));

-- ───────────────────────── Dados existentes ─────────────────────────
-- Toda casa com dados de apê ou com a área de apê ativada ganha um apê "Meu apê".
INSERT INTO public.apartments (household_id, name, created_by)
SELECT h.id, 'Meu apê', h.created_by FROM public.households h
WHERE h.apartment_enabled
   OR EXISTS (SELECT 1 FROM public.property_plan x WHERE x.household_id = h.id)
   OR EXISTS (SELECT 1 FROM public.property_commitments x WHERE x.household_id = h.id)
   OR EXISTS (SELECT 1 FROM public.property_series x WHERE x.household_id = h.id)
   OR EXISTS (SELECT 1 FROM public.property_series_payments x WHERE x.household_id = h.id)
   OR EXISTS (SELECT 1 FROM public.works_progress x WHERE x.household_id = h.id)
   OR EXISTS (SELECT 1 FROM public.apartment_fund_entries x WHERE x.household_id = h.id);

-- O preenchimento não é uma alteração de dados das pessoas: não gera auditoria linha a linha.
ALTER TABLE public.property_plan DISABLE TRIGGER property_plan_audit;
ALTER TABLE public.property_commitments DISABLE TRIGGER property_commitments_audit;
ALTER TABLE public.property_series DISABLE TRIGGER property_series_audit;
ALTER TABLE public.property_series_payments DISABLE TRIGGER property_series_payments_audit;
ALTER TABLE public.works_progress DISABLE TRIGGER works_progress_audit;

ALTER TABLE public.property_plan ADD COLUMN apartment_id uuid;
ALTER TABLE public.property_commitments ADD COLUMN apartment_id uuid;
ALTER TABLE public.property_series ADD COLUMN apartment_id uuid;
ALTER TABLE public.property_series_payments ADD COLUMN apartment_id uuid;
ALTER TABLE public.works_progress ADD COLUMN apartment_id uuid;
ALTER TABLE public.apartment_fund_entries ADD COLUMN apartment_id uuid;

UPDATE public.property_plan x SET apartment_id = a.id FROM public.apartments a WHERE a.household_id = x.household_id;
UPDATE public.property_commitments x SET apartment_id = a.id FROM public.apartments a WHERE a.household_id = x.household_id;
UPDATE public.property_series x SET apartment_id = a.id FROM public.apartments a WHERE a.household_id = x.household_id;
UPDATE public.property_series_payments x SET apartment_id = a.id FROM public.apartments a WHERE a.household_id = x.household_id;
UPDATE public.works_progress x SET apartment_id = a.id FROM public.apartments a WHERE a.household_id = x.household_id;
UPDATE public.apartment_fund_entries x SET apartment_id = a.id FROM public.apartments a WHERE a.household_id = x.household_id;

ALTER TABLE public.property_plan ENABLE TRIGGER property_plan_audit;
ALTER TABLE public.property_commitments ENABLE TRIGGER property_commitments_audit;
ALTER TABLE public.property_series ENABLE TRIGGER property_series_audit;
ALTER TABLE public.property_series_payments ENABLE TRIGGER property_series_payments_audit;
ALTER TABLE public.works_progress ENABLE TRIGGER works_progress_audit;

ALTER TABLE public.property_plan ALTER COLUMN apartment_id SET NOT NULL;
ALTER TABLE public.property_commitments ALTER COLUMN apartment_id SET NOT NULL;
ALTER TABLE public.property_series ALTER COLUMN apartment_id SET NOT NULL;
ALTER TABLE public.property_series_payments ALTER COLUMN apartment_id SET NOT NULL;
ALTER TABLE public.works_progress ALTER COLUMN apartment_id SET NOT NULL;
ALTER TABLE public.apartment_fund_entries ALTER COLUMN apartment_id SET NOT NULL;

-- ───────────────────────── Chaves ─────────────────────────
-- Chave composta: o apê precisa ser da mesma casa da linha. Excluir o apê apaga tudo dele.
ALTER TABLE public.property_plan ADD CONSTRAINT property_plan_apartment_fkey FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments (household_id, id) ON DELETE CASCADE;
ALTER TABLE public.property_commitments ADD CONSTRAINT property_commitments_apartment_fkey FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments (household_id, id) ON DELETE CASCADE;
ALTER TABLE public.property_series ADD CONSTRAINT property_series_apartment_fkey FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments (household_id, id) ON DELETE CASCADE;
ALTER TABLE public.property_series_payments ADD CONSTRAINT property_series_payments_apartment_fkey FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments (household_id, id) ON DELETE CASCADE;
ALTER TABLE public.works_progress ADD CONSTRAINT works_progress_apartment_fkey FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments (household_id, id) ON DELETE CASCADE;
ALTER TABLE public.apartment_fund_entries ADD CONSTRAINT apartment_fund_entries_apartment_fkey FOREIGN KEY (household_id, apartment_id) REFERENCES public.apartments (household_id, id) ON DELETE CASCADE;

-- Um contrato por apê.
ALTER TABLE public.property_plan DROP CONSTRAINT property_plan_pkey;
ALTER TABLE public.property_plan ADD PRIMARY KEY (apartment_id);
CREATE INDEX property_plan_household_idx ON public.property_plan (household_id, apartment_id);
-- Andamento da obra: um mês por apê.
ALTER TABLE public.works_progress DROP CONSTRAINT works_progress_pkey;
ALTER TABLE public.works_progress ADD PRIMARY KEY (household_id, apartment_id, month);
-- Parcela paga só no mesmo apê da sua série.
ALTER TABLE public.property_series ADD CONSTRAINT property_series_id_apartment_key UNIQUE (id, apartment_id);
ALTER TABLE public.property_series_payments ADD CONSTRAINT property_series_payments_series_apartment_fkey FOREIGN KEY (series_id, apartment_id) REFERENCES public.property_series (id, apartment_id) ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX property_commitments_apartment_idx ON public.property_commitments (household_id, apartment_id);
CREATE INDEX property_series_apartment_idx ON public.property_series (household_id, apartment_id);
CREATE INDEX property_series_payments_apartment_idx ON public.property_series_payments (household_id, apartment_id);
DROP INDEX public.apartment_fund_household_idx;
CREATE INDEX apartment_fund_household_idx ON public.apartment_fund_entries (household_id, apartment_id, entry_date);

-- ───────────────────────── Gatilhos ─────────────────────────
-- Auditoria: o identificador de linhas sem id (contrato, obra) passa a incluir o apê.
CREATE OR REPLACE FUNCTION public.audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb := to_jsonb(coalesce(NEW, OLD)); rid text;
BEGIN
  rid := coalesce(r->>'id', concat_ws(':', r->>'household_id', r->>'apartment_id', r->>'series_id', r->>'month'));
  INSERT INTO public.audit_log(household_id, user_id, action, table_name, row_id)
  VALUES (CASE WHEN TG_TABLE_NAME = 'households' THEN (r->>'id')::uuid ELSE (r->>'household_id')::uuid END, auth.uid(), TG_OP, TG_TABLE_NAME, rid);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_row() FROM public, anon, authenticated;
CREATE TRIGGER apartments_audit AFTER INSERT OR UPDATE OR DELETE ON public.apartments FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- check_payment_target continua igual: o pagamento aponta para um compromisso ou série,
-- que já carrega o apê; a regra "mesma casa" segue valendo e a chave composta cuida do resto.

-- Área de apê ativada sem nenhum apê: cria "Meu apê" (contrato vazio).
-- Vale para create_household, create_personal_workspace e enableWorkspaceArea. O gatilho é
-- adiado para o fim da transação, então create_personal_workspace(with_apartment => false),
-- que desliga a área logo após criar a casa, não fica com um apê sobrando.
CREATE OR REPLACE FUNCTION public.ensure_first_apartment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO public.apartments (household_id, name, created_by)
  SELECT h.id, 'Meu apê', h.created_by FROM public.households h
  WHERE h.id = NEW.id AND h.apartment_enabled
    AND NOT EXISTS (SELECT 1 FROM public.apartments a WHERE a.household_id = h.id);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.ensure_first_apartment() FROM public, anon, authenticated;
CREATE CONSTRAINT TRIGGER households_first_apartment AFTER INSERT OR UPDATE OF apartment_enabled ON public.households
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ensure_first_apartment();

-- >>> backup v2 (o teste backup-db.test.ts executa este trecho num PostgreSQL descartável)
-- Backup portátil versão 2: inclui os apês e o apartment_id de cada linha do apê.
CREATE OR REPLACE FUNCTION public.backup_spec_v2()
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $fn$
SELECT $spec${"type":"object","fields":{"app":{"type":"string","enum":["casa-ape"]},"schema_version":{"type":"number","enum":[2]},"exported_at":{"type":"string","format":"datetime"},"data":{"type":"object","fields":{"households":{"type":"array","items":{"type":"object","fields":{"name":{"type":"string","min":1,"max":100},"opening_balance_cents":{"type":"number","integer":true,"min":-1000000000000,"max":1000000000000},"home_list_saved_cents":{"type":"number","integer":true,"min":0,"max":1000000000000}}},"max":1},"categories":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"kind":{"type":"string","enum":["income","expense"]},"monthly_cap_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"nullable":true}}},"max":10000},"accounts":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"kind":{"type":"string","enum":["bank","card"]},"due_day":{"type":"number","integer":true,"min":1,"max":31,"nullable":true}}},"max":10000},"cards":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80},"due_day":{"type":"number","integer":true,"min":1,"max":31},"closing_day":{"type":"number","integer":true,"min":1,"max":31,"nullable":true},"total_debt_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"plans":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"qty":{"type":"number","integer":true,"min":1,"max":600,"nullable":true},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"owner_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"start_month":{"type":"string","format":"month"},"end_month":{"type":"string","format":"month","nullable":true},"cut_candidate":{"type":"boolean"},"cut_type":{"type":"string","min":0,"max":80,"nullable":true},"cut_decision":{"type":"boolean"},"payment_method":{"type":"string","enum":["pix_debit","loan","card_in_bill","tbd"]},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"transactions":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"date":{"type":"string","format":"date"},"description":{"type":"string","min":1,"max":200},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"paid_by_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"account_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"scope":{"type":"string","enum":["house","personal"]},"nature":{"type":"string","enum":["fixed","installment","variable"]},"installment_no":{"type":"number","integer":true,"min":1,"max":600},"installment_total":{"type":"number","integer":true,"min":1,"max":600},"plan_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true}}},"max":10000},"recurring_incomes":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"description":{"type":"string","min":1,"max":200},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]},"paid_by_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"start_month":{"type":"string","format":"date"},"end_month":{"type":"string","format":"date","nullable":true}}},"max":10000},"card_purchases":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"description":{"type":"string","min":1,"max":200},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"category_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"total_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"installments":{"type":"number","integer":true,"min":1,"max":600},"first_month":{"type":"string","format":"month"},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"card_payment_plan":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"month":{"type":"string","format":"month"},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"card_monthly_payments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"card_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"month":{"type":"string","format":"month"},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"scope":{"type":"string","enum":["house","personal"]}}},"max":10000},"apartments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":80}}},"max":100},"property_plan":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"manual_variable_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"saved_today_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"count_other_cards":{"type":"boolean"},"count_card_payments":{"type":"boolean"},"scenario":{"type":"string","enum":["original","adiado"]},"plan_start_month":{"type":"string","format":"month","nullable":true},"assumptions":{"type":"object","fields":{"contract":{"type":"object","fields":{"price":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_total":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_now":{"type":"number","integer":true,"min":0,"max":1000000000000},"down_now_date":{"type":"string","format":"date"},"down_rest_qty":{"type":"number","integer":true,"min":0,"max":120},"down_rest_start":{"type":"string","format":"date"},"m1_value":{"type":"number","integer":true,"min":0,"max":1000000000000},"m1_qty":{"type":"number","integer":true,"min":0,"max":240},"m1_start":{"type":"string","format":"date"},"m2_value":{"type":"number","integer":true,"min":0,"max":1000000000000},"m2_qty":{"type":"number","integer":true,"min":0,"max":240},"m2_start":{"type":"string","format":"date"},"intermediates":{"type":"array","items":{"type":"object","fields":{"value":{"type":"number","integer":true,"min":0,"max":1000000000000},"date":{"type":"string","format":"date"}}},"max":12},"subsidy":{"type":"number","integer":true,"min":0,"max":1000000000000},"fgts_balance":{"type":"number","integer":true,"min":0,"max":1000000000000},"use_fgts":{"type":"boolean"},"financed":{"type":"number","integer":true,"min":0,"max":1000000000000},"annual_rate":{"type":"number","min":0,"max":1},"term_months":{"type":"number","integer":true,"min":0,"max":480},"caixa_first":{"type":"number","integer":true,"min":0,"max":1000000000000},"caixa_signing":{"type":"string","format":"date"},"works_start":{"type":"string","format":"date"},"works_end":{"type":"string","format":"date"},"keys":{"type":"string","format":"date"},"admin_fee":{"type":"number","integer":true,"min":0,"max":1000000000000},"insurance":{"type":"number","integer":true,"min":0,"max":1000000000000},"correction_rate":{"type":"number","min":0,"max":1},"fees_total":{"type":"number","integer":true,"min":0,"max":1000000000000},"fees_installment":{"type":"number","integer":true,"min":0,"max":1000000000000},"fees_qty":{"type":"number","integer":true,"min":0,"max":240},"fees_start":{"type":"string","format":"date"},"extras":{"type":"array","items":{"type":"object","fields":{"name":{"type":"string","min":1,"max":160},"amount":{"type":"number","integer":true,"min":0,"max":1000000000000},"date":{"type":"string","format":"date"}}},"max":20},"proposal_income":{"type":"number","integer":true,"min":0,"max":1000000000000},"monthly_income":{"type":"number","integer":true,"min":0,"max":1000000000000},"condo":{"type":"number","integer":true,"min":0,"max":1000000000000},"iptu":{"type":"number","integer":true,"min":0,"max":1000000000000}},"optional":true},"contract_ids":{"type":"object","values":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"optional":true},"total_price_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"optional":true},"discount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"optional":true},"keys_date":{"type":"string","format":"date","optional":true},"annual_correction_rate":{"type":"number","min":0,"max":1,"optional":true},"correction_base_month":{"type":"string","format":"month","optional":true}}},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"property_commitments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"amount_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"original_date":{"type":"string","format":"date"},"scenario_date":{"type":"string","format":"date","nullable":true},"paid":{"type":"boolean"},"kind":{"type":"string","enum":["sinal","entrada","avaliacao","custas","mensal","intermediaria","assinatura_caixa","chaves"]},"counts_in_goal":{"type":"boolean"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"property_series":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"monthly_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"qty":{"type":"number","integer":true,"min":1,"max":600},"start_original":{"type":"string","format":"month"},"start_scenario":{"type":"string","format":"month","nullable":true},"corrected":{"type":"boolean"},"kind":{"type":"string","min":1,"max":80},"counts_in_goal":{"type":"boolean"},"paid":{"type":"boolean"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"property_series_payments":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"series_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"month":{"type":"string","format":"month"},"paid":{"type":"boolean"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"financial_payments":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"transaction_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"commitment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"series_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80,"nullable":true},"installment_no":{"type":"number","integer":true,"min":1,"max":600},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"payment_date":{"type":"string","format":"date"}}},"max":10000},"works_progress":{"type":"array","items":{"type":"object","fields":{"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"month":{"type":"string","format":"month"},"estimated_pct":{"type":"number","min":0,"max":100},"measured_pct":{"type":"number","min":0,"max":100,"nullable":true},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"apartment_fund_entries":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"entry_date":{"type":"string","format":"date"},"kind":{"type":"string","enum":["deposit","expense"]},"purpose":{"type":"string","enum":["pagamento","moveis","eletro","conserto","outro"]},"description":{"type":"string","min":1,"max":200},"amount_cents":{"type":"number","integer":true,"min":1,"max":1000000000000},"owner_user_id":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"apartment_id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80}}},"max":10000},"home_items":{"type":"array","items":{"type":"object","fields":{"id":{"type":"string","pattern":"^[a-z_]+-[1-9][0-9]*$","max":80},"created_by":{"type":"string","pattern":"^(eu|parceiro:[1-9][0-9]*)$"},"name":{"type":"string","min":1,"max":160},"category":{"type":"string","min":1,"max":60},"priority":{"type":"number","integer":true,"min":1,"max":3},"estimated_cents":{"type":"number","integer":true,"min":0,"max":1000000000000},"have":{"type":"boolean"},"bought":{"type":"boolean"},"paid_cents":{"type":"number","integer":true,"min":0,"max":1000000000000,"nullable":true},"notes":{"type":"string","min":0,"max":300,"nullable":true},"link":{"type":"string","format":"url","max":500,"nullable":true},"store":{"type":"string","min":0,"max":120,"nullable":true},"quantity":{"type":"number","integer":true,"min":1,"max":99}}},"max":10000}}}}}$spec$::jsonb
$fn$;
REVOKE ALL ON FUNCTION public.backup_spec_v2() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.backup_spec_v2() TO authenticated;

CREATE OR REPLACE FUNCTION public.read_household_backup(h uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $fn$
DECLARE res jsonb; part jsonb; t text;
BEGIN
IF auth.uid() IS NULL OR NOT public.is_member(h) THEN RAISE EXCEPTION 'Acesso negado.' USING ERRCODE='42501'; END IF;
SELECT jsonb_build_object('households',coalesce(jsonb_agg(jsonb_build_object('name',r.name,'opening_balance_cents',r.opening_balance_cents,'home_list_saved_cents',r.home_list_saved_cents)),'[]'::jsonb)) INTO res FROM public.households r WHERE r.id=h;
FOREACH t IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','apartments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'] LOOP
EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(r) - ''household_id'' ORDER BY to_jsonb(r)::text), ''[]''::jsonb) FROM public.%I r WHERE r.household_id=$1',t) INTO part USING h;
res:=res || jsonb_build_object(t,part);
END LOOP;
RETURN res;
END $fn$;
REVOKE ALL ON FUNCTION public.read_household_backup(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.read_household_backup(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public._household_revision(h uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE acc text:=''; part text; t text;
BEGIN
SELECT md5(coalesce(to_jsonb(r)::text,'')) INTO part FROM public.households r WHERE r.id=h;
acc:=acc || coalesce(part,'');
FOREACH t IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','apartments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'] LOOP
EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(r)::text,''|'' ORDER BY to_jsonb(r)::text),'''')) FROM public.%I r WHERE r.household_id=$1',t) INTO part USING h;
acc:=acc || t || ':' || part || ';';
END LOOP;
RETURN md5(acc);
END $fn$;
REVOKE ALL ON FUNCTION public._household_revision(uuid) FROM public, anon, authenticated;

-- Importação: aceita v1 (vira um apê "Meu apê") e v2. Continua com SQL estático e listas de colunas explícitas.
CREATE OR REPLACE FUNCTION public.import_household_backup(h uuid, payload jsonb, expected_revision text, confirmation text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp SET statement_timeout='30s' SET lock_timeout='5s' AS $fn$
DECLARE
actor uuid := auth.uid();
spec constant jsonb := public.backup_spec_v2();
allowed constant text[] := ARRAY['households','categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','apartments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'];
refs constant jsonb := '{"apartment_id":"apartments","category_id":"categories","account_id":"accounts","card_id":"cards","plan_id":"plans","transaction_id":"transactions","commitment_id":"property_commitments","series_id":"property_series"}'::jsonb;
ids jsonb := '{}'::jsonb; prepared jsonb := '{}'::jsonb; counts jsonb := '{}'::jsonb;
before_rows jsonb; table_name text; r jsonb; mapped jsonb; f text; target text; id text;
a jsonb; contract_links jsonb; house jsonb; exists_data boolean := false; flag jsonb; member_count integer; upgraded jsonb; part jsonb; seen jsonb := '{}'::jsonb; dup text;
BEGIN
IF actor IS NULL OR NOT public.session_assurance_ok() OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'Somente a dona pode importar.' USING ERRCODE='42501'; END IF;
SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
IF member_count<>1 THEN RAISE EXCEPTION 'Importação só em casa com um único membro (versão 1).' USING ERRCODE='42501'; END IF;
IF payload IS NULL OR octet_length(payload::text)>5242880 THEN RAISE EXCEPTION 'Backup invalido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
-- Versão 1 continua aceita: vira versão 2 com um apê "Meu apê" que recebe todas as linhas do apê.
IF payload->'schema_version'='1'::jsonb THEN
IF NOT public.validate_backup_json(payload,public.backup_spec_v1()) THEN RAISE EXCEPTION 'Backup invalido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
upgraded:=(payload->'data') || jsonb_build_object('apartments',jsonb_build_array(jsonb_build_object('id','apartments-1','created_by','eu','name','Meu apê')));
FOREACH table_name IN ARRAY ARRAY['property_plan','property_commitments','property_series','property_series_payments','works_progress','apartment_fund_entries'] LOOP
SELECT coalesce(jsonb_agg(value || '{"apartment_id":"apartments-1"}'::jsonb),'[]'::jsonb) INTO part FROM jsonb_array_elements(upgraded->table_name);
upgraded:=jsonb_set(upgraded,ARRAY[table_name],part);
END LOOP;
payload:=jsonb_build_object('app',payload->'app','schema_version',2,'exported_at',payload->'exported_at','data',upgraded);
END IF;
IF NOT public.validate_backup_json(payload,spec) OR jsonb_array_length(payload->'data'->'households')<>1 THEN RAISE EXCEPTION 'Backup invalido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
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
IF table_name IN ('property_plan','works_progress') THEN
dup:=table_name || ':' || (r->>'apartment_id') || ':' || coalesce(r->>'month','');
IF seen ? dup THEN RAISE EXCEPTION 'Registro duplicado no mesmo apê.' USING ERRCODE='22023'; END IF;
seen:=seen || jsonb_build_object(dup,true);
END IF;
IF table_name='property_series_payments' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload->'data'->'property_series') s WHERE s->>'id'=r->>'series_id' AND s->>'apartment_id'=r->>'apartment_id') THEN RAISE EXCEPTION 'Parcela paga ligada a outro apê.' USING ERRCODE='22023'; END IF;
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
PERFORM pg_advisory_xact_lock(hashtextextended('casa-ape-import:' || h::text,0));
PERFORM 1 FROM public.households destination WHERE destination.id=h FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Casa de destino invalida.' USING ERRCODE='42501'; END IF;
PERFORM 1 FROM public.household_members member WHERE member.household_id=h FOR UPDATE;
PERFORM 1 FROM public.categories WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.accounts WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.cards WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.plans WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.transactions WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.recurring_incomes WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.card_purchases WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.card_payment_plan WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.card_monthly_payments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.apartments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_plan WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_commitments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_series WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_series_payments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.financial_payments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.works_progress WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.apartment_fund_entries WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.home_items WHERE household_id=h FOR UPDATE;
SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
IF member_count<>1 OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'A casa mudou de membros. Abra a prévia novamente.' USING ERRCODE='40001'; END IF;
IF expected_revision IS NULL OR expected_revision<>public._household_revision(h) THEN RAISE EXCEPTION 'A casa mudou. Abra a previa novamente e baixe um backup atualizado.' USING ERRCODE='40001'; END IF;
before_rows:=public.read_household_backup(h);
FOREACH table_name IN ARRAY allowed LOOP
IF table_name NOT IN ('households','apartments') AND jsonb_array_length(before_rows->table_name)>0 THEN exists_data:=true; END IF;
END LOOP;
house:=before_rows->'households'->0;
exists_data:=exists_data OR coalesce((house->>'opening_balance_cents')::bigint,0)<>0 OR coalesce((house->>'home_list_saved_cents')::bigint,0)<>0;
IF exists_data AND confirmation IS DISTINCT FROM 'SUBSTITUIR' THEN RAISE EXCEPTION 'Digite SUBSTITUIR e salve o backup antes de continuar.' USING ERRCODE='22023'; END IF;
DELETE FROM public.financial_payments WHERE household_id=h;
DELETE FROM public.property_series_payments WHERE household_id=h;
DELETE FROM public.transactions WHERE household_id=h;
DELETE FROM public.recurring_incomes WHERE household_id=h;
DELETE FROM public.card_purchases WHERE household_id=h;
DELETE FROM public.card_monthly_payments WHERE household_id=h;
DELETE FROM public.card_payment_plan WHERE household_id=h;
DELETE FROM public.plans WHERE household_id=h;
DELETE FROM public.property_commitments WHERE household_id=h;
DELETE FROM public.property_series WHERE household_id=h;
DELETE FROM public.works_progress WHERE household_id=h;
DELETE FROM public.property_plan WHERE household_id=h;
DELETE FROM public.apartment_fund_entries WHERE household_id=h;
DELETE FROM public.home_items WHERE household_id=h;
DELETE FROM public.cards WHERE household_id=h;
DELETE FROM public.accounts WHERE household_id=h;
DELETE FROM public.categories WHERE household_id=h;
DELETE FROM public.apartments WHERE household_id=h;
house:=payload->'data'->'households'->0;
UPDATE public.households destination SET name=house->>'name',opening_balance_cents=(house->>'opening_balance_cents')::bigint,home_list_saved_cents=(house->>'home_list_saved_cents')::bigint WHERE destination.id=h;
FOREACH table_name IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','apartments','property_plan','property_commitments','property_series','property_series_payments','works_progress','home_items','apartment_fund_entries','financial_payments'] LOOP
FOR mapped IN SELECT value FROM jsonb_array_elements(prepared->table_name) LOOP
IF table_name IN ('property_commitments','property_series') THEN mapped:=jsonb_set(mapped,'{paid}','false'::jsonb); END IF;
CASE table_name
WHEN 'categories' THEN
INSERT INTO public.categories(id,created_by,name,kind,monthly_cap_cents,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.kind,restored.monthly_cap_cents,restored.household_id FROM jsonb_populate_record(NULL::public.categories,mapped) AS restored;
WHEN 'accounts' THEN
INSERT INTO public.accounts(id,created_by,name,kind,due_day,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.kind,restored.due_day,restored.household_id FROM jsonb_populate_record(NULL::public.accounts,mapped) AS restored;
WHEN 'cards' THEN
INSERT INTO public.cards(id,created_by,name,due_day,closing_day,total_debt_cents,scope,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.due_day,restored.closing_day,restored.total_debt_cents,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.cards,mapped) AS restored;
WHEN 'plans' THEN
INSERT INTO public.plans(id,created_by,name,amount_cents,qty,category_id,owner_user_id,start_month,end_month,cut_candidate,cut_type,cut_decision,payment_method,scope,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.amount_cents,restored.qty,restored.category_id,restored.owner_user_id,restored.start_month,restored.end_month,restored.cut_candidate,restored.cut_type,restored.cut_decision,restored.payment_method,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.plans,mapped) AS restored;
WHEN 'transactions' THEN
INSERT INTO public.transactions(id,created_by,date,description,amount_cents,category_id,paid_by_user_id,account_id,card_id,scope,nature,installment_no,installment_total,plan_id,household_id)
SELECT restored.id,restored.created_by,restored.date,restored.description,restored.amount_cents,restored.category_id,restored.paid_by_user_id,restored.account_id,restored.card_id,restored.scope,restored.nature,restored.installment_no,restored.installment_total,restored.plan_id,restored.household_id FROM jsonb_populate_record(NULL::public.transactions,mapped) AS restored;
WHEN 'recurring_incomes' THEN
INSERT INTO public.recurring_incomes(id,created_by,description,category_id,amount_cents,scope,paid_by_user_id,start_month,end_month,household_id)
SELECT restored.id,restored.created_by,restored.description,restored.category_id,restored.amount_cents,restored.scope,restored.paid_by_user_id,restored.start_month,restored.end_month,restored.household_id FROM jsonb_populate_record(NULL::public.recurring_incomes,mapped) AS restored;
WHEN 'card_purchases' THEN
INSERT INTO public.card_purchases(id,created_by,description,card_id,category_id,total_cents,installments,first_month,scope,household_id)
SELECT restored.id,restored.created_by,restored.description,restored.card_id,restored.category_id,restored.total_cents,restored.installments,restored.first_month,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.card_purchases,mapped) AS restored;
WHEN 'card_payment_plan' THEN
INSERT INTO public.card_payment_plan(id,created_by,month,amount_cents,scope,household_id)
SELECT restored.id,restored.created_by,restored.month,restored.amount_cents,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.card_payment_plan,mapped) AS restored;
WHEN 'card_monthly_payments' THEN
INSERT INTO public.card_monthly_payments(id,created_by,card_id,month,amount_cents,scope,household_id)
SELECT restored.id,restored.created_by,restored.card_id,restored.month,restored.amount_cents,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.card_monthly_payments,mapped) AS restored;
WHEN 'apartments' THEN
INSERT INTO public.apartments(id,created_by,name,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.household_id FROM jsonb_populate_record(NULL::public.apartments,mapped) AS restored;
WHEN 'property_plan' THEN
INSERT INTO public.property_plan(apartment_id,created_by,manual_variable_cents,saved_today_cents,count_other_cards,count_card_payments,scenario,plan_start_month,assumptions,household_id)
SELECT restored.apartment_id,restored.created_by,restored.manual_variable_cents,restored.saved_today_cents,restored.count_other_cards,restored.count_card_payments,restored.scenario,restored.plan_start_month,restored.assumptions,restored.household_id FROM jsonb_populate_record(NULL::public.property_plan,mapped) AS restored;
WHEN 'property_commitments' THEN
INSERT INTO public.property_commitments(apartment_id,id,created_by,name,amount_cents,original_date,scenario_date,paid,kind,counts_in_goal,household_id)
SELECT restored.apartment_id,restored.id,restored.created_by,restored.name,restored.amount_cents,restored.original_date,restored.scenario_date,restored.paid,restored.kind,restored.counts_in_goal,restored.household_id FROM jsonb_populate_record(NULL::public.property_commitments,mapped) AS restored;
WHEN 'property_series' THEN
INSERT INTO public.property_series(apartment_id,id,created_by,name,monthly_cents,qty,start_original,start_scenario,corrected,kind,counts_in_goal,paid,household_id)
SELECT restored.apartment_id,restored.id,restored.created_by,restored.name,restored.monthly_cents,restored.qty,restored.start_original,restored.start_scenario,restored.corrected,restored.kind,restored.counts_in_goal,restored.paid,restored.household_id FROM jsonb_populate_record(NULL::public.property_series,mapped) AS restored;
WHEN 'property_series_payments' THEN
INSERT INTO public.property_series_payments(apartment_id,created_by,series_id,month,paid,household_id)
SELECT restored.apartment_id,restored.created_by,restored.series_id,restored.month,restored.paid,restored.household_id FROM jsonb_populate_record(NULL::public.property_series_payments,mapped) AS restored;
WHEN 'financial_payments' THEN
INSERT INTO public.financial_payments(id,created_by,transaction_id,commitment_id,series_id,installment_no,amount_cents,payment_date,household_id)
SELECT restored.id,restored.created_by,restored.transaction_id,restored.commitment_id,restored.series_id,restored.installment_no,restored.amount_cents,restored.payment_date,restored.household_id FROM jsonb_populate_record(NULL::public.financial_payments,mapped) AS restored;
WHEN 'works_progress' THEN
INSERT INTO public.works_progress(apartment_id,created_by,month,estimated_pct,measured_pct,household_id)
SELECT restored.apartment_id,restored.created_by,restored.month,restored.estimated_pct,restored.measured_pct,restored.household_id FROM jsonb_populate_record(NULL::public.works_progress,mapped) AS restored;
WHEN 'apartment_fund_entries' THEN
INSERT INTO public.apartment_fund_entries(apartment_id,id,created_by,entry_date,kind,purpose,description,amount_cents,owner_user_id,household_id)
SELECT restored.apartment_id,restored.id,restored.created_by,restored.entry_date,restored.kind,restored.purpose,restored.description,restored.amount_cents,restored.owner_user_id,restored.household_id FROM jsonb_populate_record(NULL::public.apartment_fund_entries,mapped) AS restored;
WHEN 'home_items' THEN
INSERT INTO public.home_items(id,created_by,name,category,priority,estimated_cents,have,bought,paid_cents,notes,link,store,quantity,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.category,restored.priority,restored.estimated_cents,restored.have,restored.bought,restored.paid_cents,restored.notes,restored.link,restored.store,restored.quantity,restored.household_id FROM jsonb_populate_record(NULL::public.home_items,mapped) AS restored;
ELSE RAISE EXCEPTION 'Tipo de registro não permitido.' USING ERRCODE='22023';
END CASE;
END LOOP;
END LOOP;
FOREACH table_name IN ARRAY ARRAY['property_commitments','property_series'] LOOP
FOR flag IN SELECT value FROM jsonb_array_elements(prepared->table_name) LOOP
IF (flag->>'paid')::boolean THEN
CASE table_name
WHEN 'property_commitments' THEN UPDATE public.property_commitments SET paid=true WHERE id=(flag->>'id')::uuid AND household_id=h;
WHEN 'property_series' THEN UPDATE public.property_series SET paid=true WHERE id=(flag->>'id')::uuid AND household_id=h;
ELSE RAISE EXCEPTION 'Tipo de registro não permitido.' USING ERRCODE='22023';
END CASE;
END IF;
END LOOP;
END LOOP;
INSERT INTO public.audit_log(household_id,user_id,action,table_name,row_id,at,import_counts) VALUES(h,actor,'IMPORT_BACKUP','households',h::text,clock_timestamp(),counts);
RETURN jsonb_build_object('counts',counts);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.import_household_backup(uuid,jsonb,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_household_backup(uuid,jsonb,text,text) TO authenticated;
-- <<< backup v2

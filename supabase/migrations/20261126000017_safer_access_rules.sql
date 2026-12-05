-- Regras de acesso mais seguras.
-- Cada bloco abaixo corrige um ponto; o comentário explica o que muda e por quê.

-- ───────────────────────── Funções de apoio ─────────────────────────
-- Diz se uma pessoa é membro de uma casa, sem depender do RLS de quem chama.
CREATE OR REPLACE FUNCTION public.is_household_member(h uuid, person uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.household_members WHERE household_id = h AND user_id = person)
$$;
-- Regra de escopo: no pessoal, quem cria e a pessoa dona do gasto (pagou/responsável) são quem está logado;
-- na casa, a pessoa dona do gasto precisa ser membro da casa. Tabelas sem essa coluna passam NULL.
CREATE OR REPLACE FUNCTION public.scope_person_ok(h uuid, row_scope text, creator uuid, person uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN row_scope = 'personal' THEN creator = auth.uid() AND (person IS NULL OR person = auth.uid())
              ELSE person IS NULL OR public.is_household_member(h, person) END
$$;
REVOKE EXECUTE ON FUNCTION public.is_household_member(uuid,uuid), public.scope_person_ok(uuid,text,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_household_member(uuid,uuid), public.scope_person_ok(uuid,text,uuid,uuid) TO authenticated;

-- ───────────────────────── Gastos pessoais só da própria pessoa ─────────────────────────
-- Antes, um membro podia lançar no "pessoal" com outra pessoa como pagante/responsável.
-- Agora o pessoal exige created_by e paid_by_user_id/owner_user_id = quem está logado,
-- e o da casa exige que o pagante/responsável seja membro da casa.
DO $$
DECLARE t text; person text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cards','plans','transactions','card_purchases','card_payment_plan','card_monthly_payments','recurring_incomes'] LOOP
    person := CASE t WHEN 'transactions' THEN 'paid_by_user_id' WHEN 'recurring_incomes' THEN 'paid_by_user_id' WHEN 'plans' THEN 'owner_user_id' ELSE 'NULL::uuid' END;
    IF t = 'recurring_incomes' THEN
      DROP POLICY ri_insert ON public.recurring_incomes;
      DROP POLICY ri_update ON public.recurring_incomes;
    ELSE
      EXECUTE format('DROP POLICY %I ON public.%I', t || '_insert', t);
      EXECUTE format('DROP POLICY %I ON public.%I', t || '_update', t);
    END IF;
    EXECUTE format($p$CREATE POLICY %1$s_insert ON public.%1$I FOR INSERT TO authenticated
      WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()) AND public.scope_person_ok(household_id, scope, created_by, %2$s))$p$, t, person);
    EXECUTE format($p$CREATE POLICY %1$s_update ON public.%1$I FOR UPDATE TO authenticated
      USING (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid())))
      WITH CHECK (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid())) AND public.scope_person_ok(household_id, scope, created_by, %2$s))$p$, t, person);
  END LOOP;
END $$;

-- Fatura de cartão: só para um cartão que a pessoa enxerga (da casa ou criado por ela).
DROP POLICY card_monthly_payments_insert ON public.card_monthly_payments;
DROP POLICY card_monthly_payments_update ON public.card_monthly_payments;
CREATE POLICY card_monthly_payments_insert ON public.card_monthly_payments FOR INSERT TO authenticated
  WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()) AND public.scope_person_ok(household_id, scope, created_by, NULL::uuid)
    AND EXISTS (SELECT 1 FROM public.cards c WHERE c.id = card_monthly_payments.card_id AND c.household_id = card_monthly_payments.household_id
                AND (c.scope = 'house' OR c.created_by = (select auth.uid()))));
CREATE POLICY card_monthly_payments_update ON public.card_monthly_payments FOR UPDATE TO authenticated
  USING (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid())))
  WITH CHECK (public.is_member(household_id) AND (scope = 'house' OR created_by = (select auth.uid())) AND public.scope_person_ok(household_id, scope, created_by, NULL::uuid)
    AND EXISTS (SELECT 1 FROM public.cards c WHERE c.id = card_monthly_payments.card_id AND c.household_id = card_monthly_payments.household_id
                AND (c.scope = 'house' OR c.created_by = (select auth.uid()))));

-- Quem criou e a casa de um registro não mudam depois: impede "doar" ou mover linhas por UPDATE.
CREATE OR REPLACE FUNCTION public.keep_row_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.household_id IS DISTINCT FROM OLD.household_id THEN
    RAISE EXCEPTION 'Não é possível mudar quem criou o registro nem a casa dele.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cards','plans','transactions','card_purchases','card_payment_plan','card_monthly_payments','recurring_incomes','apartment_fund_entries','home_items','categories','accounts'] LOOP
    EXECUTE format('CREATE TRIGGER %1$s_keep_owner BEFORE UPDATE ON public.%1$I FOR EACH ROW EXECUTE FUNCTION public.keep_row_owner()', t);
  END LOOP;
END $$;

-- create_entry: valida quem pagou com a mesma regra (pessoal = você; casa = membro da casa).
CREATE OR REPLACE FUNCTION public.create_entry(
  entry_id uuid, entry_description text, entry_category text, entry_amount_cents bigint, entry_date date,
  entry_scope text, entry_nature text, entry_paid_by uuid,
  entry_account uuid DEFAULT NULL, entry_card uuid DEFAULT NULL, entry_installments integer DEFAULT 1)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE h uuid; cat uuid; cat_kind text; plan uuid; n integer := coalesce(entry_installments, 1); i integer; start date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Verifique seu acesso.' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE id = entry_id) THEN RETURN entry_id; END IF;
  SELECT household_id INTO h FROM public.household_members WHERE user_id = auth.uid() LIMIT 1;
  IF h IS NULL THEN RAISE EXCEPTION 'Crie ou entre em uma casa antes de lançar.'; END IF;
  IF entry_scope = 'personal' AND entry_paid_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Um gasto pessoal só pode ser lançado no seu nome.' USING ERRCODE = '42501';
  END IF;
  IF entry_scope = 'house' AND NOT public.is_household_member(h, entry_paid_by) THEN
    RAISE EXCEPTION 'Quem pagou precisa ser membro da casa.' USING ERRCODE = '42501';
  END IF;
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

-- ───────────────────────── Pagamentos (financial_payments) ─────────────────────────
-- Antes, qualquer membro lia todos os pagamentos da casa, inclusive de gastos pessoais alheios.
-- Agora só lê, registra ou desfaz quem enxerga o lançamento-alvo (o EXISTS roda com o RLS de quem pede),
-- e pagamentos de parcelas do apê (commitment/series) ficam só com a pessoa responsável pela casa.
-- check_payment_target continua igual: ele já garante que o alvo é da mesma casa.
DROP POLICY payments_read ON public.financial_payments;
DROP POLICY payments_insert ON public.financial_payments;
DROP POLICY payments_delete ON public.financial_payments;
CREATE POLICY payments_read ON public.financial_payments FOR SELECT TO authenticated USING (
  public.is_member(household_id) AND (
    (transaction_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.transactions t WHERE t.id = financial_payments.transaction_id))
    OR (commitment_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.property_commitments c WHERE c.id = financial_payments.commitment_id))
    OR (series_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.property_series s WHERE s.id = financial_payments.series_id))));
CREATE POLICY payments_insert ON public.financial_payments FOR INSERT TO authenticated WITH CHECK (
  public.is_member(household_id) AND created_by = (select auth.uid()) AND (
    (transaction_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.transactions t WHERE t.id = financial_payments.transaction_id AND t.household_id = financial_payments.household_id))
    OR (commitment_id IS NOT NULL AND public.is_owner(household_id) AND EXISTS (SELECT 1 FROM public.property_commitments c WHERE c.id = financial_payments.commitment_id AND c.household_id = financial_payments.household_id))
    OR (series_id IS NOT NULL AND public.is_owner(household_id) AND EXISTS (SELECT 1 FROM public.property_series s WHERE s.id = financial_payments.series_id AND s.household_id = financial_payments.household_id))));
CREATE POLICY payments_delete ON public.financial_payments FOR DELETE TO authenticated USING (
  public.is_member(household_id) AND (created_by = (select auth.uid()) OR public.is_owner(household_id)) AND (
    (transaction_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.transactions t WHERE t.id = financial_payments.transaction_id))
    OR ((commitment_id IS NOT NULL OR series_id IS NOT NULL) AND public.is_owner(household_id))));

-- ───────────────────────── Permissões por coluna ─────────────────────────
-- O privilégio padrão do Supabase dá UPDATE em todas as colunas, o que anulava os GRANTs por coluna:
-- dava para trocar o e-mail do perfil ou o dono de um investimento. Tira o UPDATE amplo e devolve só as colunas certas.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;
REVOKE UPDATE ON public.investment_projects FROM authenticated;
GRANT UPDATE (name, kind, target_cents, target_date) ON public.investment_projects TO authenticated;

-- Tabelas criadas a partir da migração 000004 receberam acesso total para anon pelo privilégio padrão.
REVOKE ALL ON public.home_items, public.recurring_incomes, public.apartment_fund_entries,
  public.investment_projects, public.investment_entries, public.apartments FROM anon;

-- ───────────────────────── Caixinha do apê ─────────────────────────
-- Antes, qualquer membro editava qualquer lançamento da caixinha. Agora só quem criou ou a pessoa
-- responsável pela casa edita, e o "dinheiro de quem" (owner_user_id) precisa ser membro da casa.
DROP POLICY fund_insert ON public.apartment_fund_entries;
DROP POLICY fund_update ON public.apartment_fund_entries;
CREATE POLICY fund_insert ON public.apartment_fund_entries FOR INSERT TO authenticated
  WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()) AND public.is_household_member(household_id, owner_user_id));
CREATE POLICY fund_update ON public.apartment_fund_entries FOR UPDATE TO authenticated
  USING (public.is_member(household_id) AND (created_by = (select auth.uid()) OR public.is_owner(household_id)))
  WITH CHECK (public.is_member(household_id) AND (created_by = (select auth.uid()) OR public.is_owner(household_id)) AND public.is_household_member(household_id, owner_user_id));

-- ───────────────────────── Autenticador ─────────────────────────
-- Perfis e fotos passam a exigir o autenticador (aal2) de quem o ativou, como o resto dos dados.
DROP POLICY profiles_read ON public.profiles;
CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (
  public.session_assurance_ok() AND (
    id = (select auth.uid()) OR EXISTS (
      SELECT 1 FROM public.household_members mine JOIN public.household_members theirs ON theirs.household_id = mine.household_id
      WHERE mine.user_id = (select auth.uid()) AND theirs.user_id = profiles.id)));
DROP POLICY avatars_read ON storage.objects;
CREATE POLICY avatars_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'avatars' AND public.session_assurance_ok() AND (
    (storage.foldername(name))[1] = (select auth.uid())::text
    OR EXISTS (
      SELECT 1 FROM public.household_members mine
      JOIN public.household_members theirs ON theirs.household_id = mine.household_id
      WHERE mine.user_id = (select auth.uid()) AND theirs.user_id::text = (storage.foldername(name))[1])));

-- ───────────────────────── Chaves compostas com household_id ─────────────────────────
-- Uma receita recorrente não pode usar categoria de outra casa, nem uma parcela paga apontar para série de outra casa.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.recurring_incomes r JOIN public.categories c ON c.id = r.category_id WHERE c.household_id <> r.household_id) THEN
    RAISE EXCEPTION 'Há receitas recorrentes com categoria de outra casa. Corrija esses registros antes desta migração.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.property_series_payments p JOIN public.property_series s ON s.id = p.series_id WHERE s.household_id <> p.household_id) THEN
    RAISE EXCEPTION 'Há parcelas pagas ligadas a séries de outra casa. Corrija esses registros antes desta migração.';
  END IF;
END $$;
ALTER TABLE public.recurring_incomes DROP CONSTRAINT recurring_incomes_category_id_fkey;
ALTER TABLE public.recurring_incomes ADD CONSTRAINT recurring_incomes_category_fkey
  FOREIGN KEY (household_id, category_id) REFERENCES public.categories (household_id, id) ON DELETE CASCADE;
ALTER TABLE public.property_series ADD CONSTRAINT property_series_household_id_id_key UNIQUE (household_id, id);
ALTER TABLE public.property_series_payments DROP CONSTRAINT property_series_payments_series_id_fkey;
ALTER TABLE public.property_series_payments ADD CONSTRAINT property_series_payments_series_fkey
  FOREIGN KEY (household_id, series_id) REFERENCES public.property_series (household_id, id) ON DELETE CASCADE;

-- ───────────────────────── Membros ─────────────────────────
-- Cada conta participa de uma casa só. As funções já checavam isso, mas sem trava no banco
-- dois convites aceitos ao mesmo tempo podiam passar. Antes de criar a trava, confere se já há duplicados.
DO $$
BEGIN
  IF EXISTS (SELECT user_id FROM public.household_members GROUP BY user_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Há contas em mais de uma casa. Resolva esses vínculos antes desta migração.';
  END IF;
END $$;
ALTER TABLE public.household_members ADD CONSTRAINT household_members_user_id_key UNIQUE (user_id);
DROP INDEX IF EXISTS public.household_members_user_idx; -- a trava acima já cria um índice por user_id

-- Mensagens em português correto e neutro nas funções de casa e convite.
CREATE OR REPLACE FUNCTION public.create_household(house_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  IF house_name IS NULL OR char_length(btrim(house_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Nome inválido.'; END IF;
  IF EXISTS (SELECT 1 FROM public.household_members WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Esta conta já faz parte de uma casa.'; END IF;
  INSERT INTO public.households(name, created_by) VALUES (btrim(house_name), auth.uid()) RETURNING id INTO h;
  INSERT INTO public.household_members(household_id, user_id, role) VALUES (h, auth.uid(), 'owner');
  RETURN h;
END $$;

CREATE OR REPLACE FUNCTION public.create_invite_code(h uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE code text := ''; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(10); i int;
BEGIN
  IF NOT public.is_owner(h) THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE='42501'; END IF;
  FOR i IN 0..9 LOOP code := code || substr(alphabet, (get_byte(b,i) % 32)+1, 1); END LOOP;
  INSERT INTO public.household_invites(household_id,email,token_hash,created_by)
  VALUES(h,'*',encode(sha256(convert_to(code,'UTF8')),'hex'),auth.uid());
  RETURN code;
END $$;

CREATE OR REPLACE FUNCTION public.create_invite(h uuid, recipient text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE tok text;
BEGIN
  IF NOT public.is_owner(h) THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE='42501'; END IF;
  IF length(recipient)>254 OR recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'E-mail inválido.'; END IF;
  tok:=gen_random_uuid()::text;
  INSERT INTO public.household_invites(household_id,email,token_hash,created_by) VALUES(h,lower(btrim(recipient)),encode(sha256(convert_to(tok,'UTF8')),'hex'),auth.uid());
  RETURN tok;
END $$;

-- accept_invite volta a travar a casa (FOR UPDATE) enquanto inclui o novo membro.
CREATE OR REPLACE FUNCTION public.accept_invite(token text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE inv public.household_invites; tok text := btrim(token);
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE='42501'; END IF;
  IF tok ~ '^[A-Za-z0-9-]{10,11}$' THEN tok := upper(replace(tok,'-','')); END IF;
  SELECT * INTO inv FROM public.household_invites WHERE token_hash=encode(sha256(convert_to(tok,'UTF8')),'hex') FOR UPDATE;
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at<=now() OR (inv.email<>'*' AND inv.email<>lower(coalesce(auth.jwt()->>'email',''))) THEN RAISE EXCEPTION 'Convite inválido ou expirado.'; END IF;
  PERFORM 1 FROM public.households WHERE id=inv.household_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.household_members WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Esta conta já faz parte de uma casa.'; END IF;
  INSERT INTO public.household_members(household_id,user_id,role) VALUES(inv.household_id,auth.uid(),'partner');
  UPDATE public.household_invites SET accepted_at=now() WHERE id=inv.id;
  RETURN inv.household_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_invite(uuid,text), public.accept_invite(text), public.create_invite_code(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_invite(uuid,text), public.accept_invite(text), public.create_invite_code(uuid) TO authenticated;

-- ───────────────────────── Planos ─────────────────────────
-- Apagar um plano não pode mais levar junto as parcelas já lançadas (e os pagamentos delas).
-- Para encerrar um plano, use delete_financial_plan.
ALTER TABLE public.transactions DROP CONSTRAINT transactions_household_id_plan_id_fkey;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_household_id_plan_id_fkey
  FOREIGN KEY (household_id, plan_id) REFERENCES public.plans (household_id, id) ON DELETE RESTRICT;

-- Encerra um plano: apaga só as parcelas de meses futuros que não têm pagamento e fixa end_month.
-- O que é passado, do mês atual ou já pago fica no histórico. Um plano que ainda não começou e
-- fica sem nenhuma parcela é apagado. Retorna 'ended' ou 'deleted'. Roda com o RLS de quem chama.
CREATE OR REPLACE FUNCTION public.delete_financial_plan(plan_id_input uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE p public.plans; current_month date := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date;
  next_month date; expected integer; removed integer; last_month date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.plans WHERE id = plan_id_input FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado.'; END IF;
  next_month := (current_month + interval '1 month')::date;
  SELECT count(*) INTO expected FROM public.transactions t WHERE t.plan_id = p.id AND t.date >= next_month
    AND NOT EXISTS (SELECT 1 FROM public.financial_payments f WHERE f.transaction_id = t.id);
  WITH gone AS (
    DELETE FROM public.transactions t WHERE t.plan_id = p.id AND t.date >= next_month
      AND NOT EXISTS (SELECT 1 FROM public.financial_payments f WHERE f.transaction_id = t.id)
    RETURNING 1)
  SELECT count(*) INTO removed FROM gone;
  IF removed <> expected THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  SELECT max(date_trunc('month', t.date))::date INTO last_month FROM public.transactions t WHERE t.plan_id = p.id;
  IF last_month IS NULL AND p.start_month > current_month THEN
    DELETE FROM public.plans WHERE id = p.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
    RETURN 'deleted';
  END IF;
  UPDATE public.plans SET end_month = coalesce(last_month, greatest(p.start_month, current_month)) WHERE id = p.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  RETURN 'ended';
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_financial_plan(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_financial_plan(uuid) TO authenticated;

-- edit_financial_plan: ao reduzir a quantidade, só apaga parcelas futuras sem pagamento
-- (antes apagava também as de meses passados); e, ao mudar o início de um plano sem quantidade,
-- move o end_month junto (antes ficava o antigo e podia terminar antes de começar).
CREATE OR REPLACE FUNCTION public.edit_financial_plan(
  plan_id_input uuid, plan_name text, plan_amount bigint, plan_category uuid,
  plan_qty integer DEFAULT NULL, plan_start date DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE p public.plans; tpl public.transactions; start date; day integer; shift integer;
  current_month date := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date; i integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.plans WHERE id = plan_id_input FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.categories WHERE id = plan_category AND household_id = p.household_id AND kind = 'expense') THEN RAISE EXCEPTION 'Escolha uma categoria de despesa válida.'; END IF;
  IF plan_qty IS NOT NULL AND plan_qty NOT BETWEEN 1 AND 600 THEN RAISE EXCEPTION 'Quantidade de parcelas inválida.'; END IF;
  start := coalesce(date_trunc('month', plan_start)::date, p.start_month);
  shift := (extract(year FROM start)::int - extract(year FROM p.start_month)::int) * 12 + extract(month FROM start)::int - extract(month FROM p.start_month)::int;

  UPDATE public.plans SET name = btrim(plan_name), amount_cents = plan_amount, category_id = plan_category, qty = plan_qty, start_month = start,
    end_month = CASE WHEN plan_qty IS NOT NULL THEN (start + make_interval(months => plan_qty - 1))::date
                     WHEN p.end_month IS NOT NULL THEN (p.end_month + make_interval(months => shift))::date
                     ELSE NULL END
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
    DELETE FROM public.transactions t WHERE t.plan_id = p.id AND t.installment_no > plan_qty AND t.date >= current_month
      AND NOT EXISTS (SELECT 1 FROM public.financial_payments f WHERE f.transaction_id = t.id);
    IF EXISTS (SELECT 1 FROM public.transactions WHERE plan_id = p.id AND installment_no > plan_qty) THEN
      RAISE EXCEPTION 'Há parcelas pagas ou de meses passados depois da nova quantidade. Use uma quantidade maior.';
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

-- ───────────────────────── Investimentos ─────────────────────────
-- Sem CASCADE, apagar uma casa ou um projeto falhava por causa dos movimentos ligados.
ALTER TABLE public.investment_projects DROP CONSTRAINT investment_projects_household_id_fkey;
ALTER TABLE public.investment_projects ADD CONSTRAINT investment_projects_household_id_fkey
  FOREIGN KEY (household_id) REFERENCES public.households (id) ON DELETE CASCADE;
ALTER TABLE public.investment_entries DROP CONSTRAINT investment_entries_household_id_fkey;
ALTER TABLE public.investment_entries ADD CONSTRAINT investment_entries_household_id_fkey
  FOREIGN KEY (household_id) REFERENCES public.households (id) ON DELETE CASCADE;
ALTER TABLE public.investment_entries DROP CONSTRAINT investment_entries_project_id_household_id_fkey;
ALTER TABLE public.investment_entries ADD CONSTRAINT investment_entries_project_id_household_id_fkey
  FOREIGN KEY (project_id, household_id) REFERENCES public.investment_projects (id, household_id) ON DELETE CASCADE;

-- ───────────────────────── Auditoria ─────────────────────────
-- As tabelas criadas depois da base ficaram sem registro de auditoria e sem created_by automático.
-- A auditoria guarda só ids e a ação, nunca valores.
ALTER TABLE public.recurring_incomes ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.apartment_fund_entries ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.investment_projects ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.investment_entries ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.home_items ALTER COLUMN created_by SET DEFAULT auth.uid();
CREATE TRIGGER home_items_audit AFTER INSERT OR UPDATE OR DELETE ON public.home_items FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER recurring_incomes_audit AFTER INSERT OR UPDATE OR DELETE ON public.recurring_incomes FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER apartment_fund_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.apartment_fund_entries FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER investment_projects_audit AFTER INSERT OR UPDATE OR DELETE ON public.investment_projects FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER investment_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.investment_entries FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- >>> backup mensagens (o teste backup-db.test.ts executa este trecho num PostgreSQL descartável)
-- Backup: mesmas regras, mensagens em português correto e neutro.
CREATE OR REPLACE FUNCTION public.household_backup_revision(h uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
IF auth.uid() IS NULL OR NOT public.session_assurance_ok() OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=auth.uid() AND role='owner') THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode importar.' USING ERRCODE='42501'; END IF;
RETURN public._household_revision(h);
END $fn$;
REVOKE ALL ON FUNCTION public.household_backup_revision(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.household_backup_revision(uuid) TO authenticated;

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
IF actor IS NULL OR NOT public.session_assurance_ok() OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode importar.' USING ERRCODE='42501'; END IF;
SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
IF member_count<>1 THEN RAISE EXCEPTION 'A importação só é possível numa casa com um único membro.' USING ERRCODE='42501'; END IF;
IF payload IS NULL OR octet_length(payload::text)>5242880 THEN RAISE EXCEPTION 'Backup inválido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
-- Versão 1 continua aceita: vira versão 2 com um apê "Meu apê" que recebe todas as linhas do apê.
IF payload->'schema_version'='1'::jsonb THEN
IF NOT public.validate_backup_json(payload,public.backup_spec_v1()) THEN RAISE EXCEPTION 'Backup inválido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
upgraded:=(payload->'data') || jsonb_build_object('apartments',jsonb_build_array(jsonb_build_object('id','apartments-1','created_by','eu','name','Meu apê')));
FOREACH table_name IN ARRAY ARRAY['property_plan','property_commitments','property_series','property_series_payments','works_progress','apartment_fund_entries'] LOOP
SELECT coalesce(jsonb_agg(value || '{"apartment_id":"apartments-1"}'::jsonb),'[]'::jsonb) INTO part FROM jsonb_array_elements(upgraded->table_name);
upgraded:=jsonb_set(upgraded,ARRAY[table_name],part);
END LOOP;
payload:=jsonb_build_object('app',payload->'app','schema_version',2,'exported_at',payload->'exported_at','data',upgraded);
END IF;
IF NOT public.validate_backup_json(payload,spec) OR jsonb_array_length(payload->'data'->'households')<>1 THEN RAISE EXCEPTION 'Backup inválido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
FOREACH table_name IN ARRAY allowed LOOP
counts:=counts || jsonb_build_object(table_name,jsonb_array_length(payload->'data'->table_name));
FOR r IN SELECT value FROM jsonb_array_elements(payload->'data'->table_name) LOOP
FOREACH f IN ARRAY ARRAY['created_by','paid_by_user_id','owner_user_id'] LOOP
IF r ? f AND r->>f<>'eu' THEN RAISE EXCEPTION 'Backup com registros de outra pessoa: a importação está bloqueada.' USING ERRCODE='22023'; END IF;
END LOOP;
IF r ? 'id' THEN
id:=r->>'id';
IF id !~ ('^' || table_name || '-[1-9][0-9]*$') OR ids ? id THEN RAISE EXCEPTION 'ID local inválido ou duplicado.' USING ERRCODE='22023'; END IF;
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
IF NOT (ids ? id) OR id !~ ('^' || target || '-[1-9][0-9]*$') THEN RAISE EXCEPTION 'Ligação ausente ou incorreta.' USING ERRCODE='22023'; END IF;
mapped:=jsonb_set(mapped,ARRAY[f],ids->id);
END IF;
END LOOP;
IF table_name='transactions' AND (r->>'installment_no')::integer>(r->>'installment_total')::integer THEN RAISE EXCEPTION 'Parcela inválida.'; END IF;
IF table_name='financial_payments' AND num_nonnulls(r->>'transaction_id',r->>'commitment_id',r->>'series_id')<>1 THEN RAISE EXCEPTION 'Pagamento sem destino único.'; END IF;
IF table_name IN ('plans','recurring_incomes') AND r->>'end_month' IS NOT NULL AND r->>'end_month'<r->>'start_month' THEN RAISE EXCEPTION 'Fim anterior ao início.'; END IF;
IF table_name IN ('property_plan','works_progress') THEN
dup:=table_name || ':' || (r->>'apartment_id') || ':' || coalesce(r->>'month','');
IF seen ? dup THEN RAISE EXCEPTION 'Registro duplicado no mesmo apê.' USING ERRCODE='22023'; END IF;
seen:=seen || jsonb_build_object(dup,true);
END IF;
IF table_name='property_series_payments' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload->'data'->'property_series') s WHERE s->>'id'=r->>'series_id' AND s->>'apartment_id'=r->>'apartment_id') THEN RAISE EXCEPTION 'Parcela paga ligada a outro apê.' USING ERRCODE='22023'; END IF;
IF table_name='property_plan' THEN
a:=r->'assumptions'; contract_links:='{}'::jsonb;
IF (a->'contract'->>'down_now')::numeric>(a->'contract'->>'down_total')::numeric THEN RAISE EXCEPTION 'Entrada inválida.'; END IF;
FOR f,id IN SELECT key,value#>>'{}' FROM jsonb_each(coalesce(a->'contract_ids','{}'::jsonb)) LOOP
IF NOT (ids ? id) OR id !~ '^property_(commitments|series)-[1-9][0-9]*$' THEN RAISE EXCEPTION 'Ligação do contrato ausente.'; END IF;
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
IF NOT FOUND THEN RAISE EXCEPTION 'Casa de destino inválida.' USING ERRCODE='42501'; END IF;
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
IF expected_revision IS NULL OR expected_revision<>public._household_revision(h) THEN RAISE EXCEPTION 'A casa mudou. Abra a prévia novamente e baixe um backup atualizado.' USING ERRCODE='40001'; END IF;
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
-- <<< backup mensagens

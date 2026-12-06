-- Saída de membro: a linha em household_members fica (com left_at), então os lançamentos
-- de quem saiu continuam válidos (a chave estrangeira de quem pagou aponta para essa linha).
-- Quem saiu perde o acesso na hora, porque is_member() e is_owner() passam a exigir left_at nulo.

ALTER TABLE public.household_members ADD COLUMN left_at timestamptz;
COMMENT ON COLUMN public.household_members.left_at IS 'Quando a pessoa saiu ou foi removida da casa (nulo = ativa). A linha fica para manter o histórico.';

-- Membros ativos e responsável ativa.
CREATE OR REPLACE FUNCTION public.is_member(h uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.session_assurance_ok() AND EXISTS (
    SELECT 1 FROM public.household_members WHERE household_id = h AND user_id = auth.uid() AND left_at IS NULL)
$$;
CREATE OR REPLACE FUNCTION public.is_owner(h uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.session_assurance_ok() AND EXISTS (
    SELECT 1 FROM public.household_members WHERE household_id = h AND user_id = auth.uid() AND role = 'owner' AND left_at IS NULL)
$$;
CREATE OR REPLACE FUNCTION public.is_active_member(h uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.household_members WHERE household_id = h AND user_id = person AND left_at IS NULL)
$$;
REVOKE EXECUTE ON FUNCTION public.is_active_member(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_active_member(uuid, uuid) TO authenticated;

-- Perfis e fotos: só quem está ativo na casa vê as outras pessoas. Ex-membros continuam
-- visíveis para quem ficou (o nome aparece no histórico com "(ex-membro)").
DROP POLICY profiles_read ON public.profiles;
CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (
  public.session_assurance_ok() AND (id = (select auth.uid()) OR EXISTS (
    SELECT 1 FROM public.household_members mine JOIN public.household_members theirs ON theirs.household_id = mine.household_id
    WHERE mine.user_id = (select auth.uid()) AND mine.left_at IS NULL AND theirs.user_id = profiles.id)));
DROP POLICY avatars_read ON storage.objects;
CREATE POLICY avatars_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'avatars' AND public.session_assurance_ok() AND ((storage.foldername(name))[1] = (select auth.uid())::text OR EXISTS (
    SELECT 1 FROM public.household_members mine JOIN public.household_members theirs ON theirs.household_id = mine.household_id
    WHERE mine.user_id = (select auth.uid()) AND mine.left_at IS NULL AND theirs.user_id::text = (storage.foldername(objects.name))[1])));

-- Ninguém mexe direto em household_members: entrar, sair, remover e passar a responsabilidade
-- são as funções abaixo (e accept_invite / create_household).
DROP POLICY IF EXISTS members_delete ON public.household_members;
REVOKE ALL ON public.household_members FROM authenticated, anon;
GRANT SELECT ON public.household_members TO authenticated;

-- Quem paga ou é dono de um lançamento novo precisa estar ativo na casa. Linhas antigas de
-- ex-membros continuam editáveis enquanto ninguém troca quem pagou.
CREATE OR REPLACE FUNCTION public.active_payer_check() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE payer uuid := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
BEGIN
  IF payer IS NOT NULL AND (TG_OP = 'INSERT' OR payer IS DISTINCT FROM (to_jsonb(OLD) ->> TG_ARGV[0])::uuid)
     AND NOT public.is_active_member(NEW.household_id, payer) THEN
    RAISE EXCEPTION 'Quem pagou precisa ser membro ativo da casa.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transactions_active_payer BEFORE INSERT OR UPDATE OF paid_by_user_id ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.active_payer_check('paid_by_user_id');
CREATE TRIGGER plans_active_payer BEFORE INSERT OR UPDATE OF owner_user_id ON public.plans FOR EACH ROW EXECUTE FUNCTION public.active_payer_check('owner_user_id');
CREATE TRIGGER recurring_incomes_active_payer BEFORE INSERT OR UPDATE OF paid_by_user_id ON public.recurring_incomes FOR EACH ROW EXECUTE FUNCTION public.active_payer_check('paid_by_user_id');
CREATE TRIGGER apartment_fund_active_owner BEFORE INSERT OR UPDATE OF owner_user_id ON public.apartment_fund_entries FOR EACH ROW EXECUTE FUNCTION public.active_payer_check('owner_user_id');

-- Encerra a participação de uma pessoa: left_at, e planos e receitas recorrentes dela terminam
-- no mês da saída. O que já passou fica; parcelas de meses seguintes sem pagamento são apagadas,
-- como em delete_financial_plan. Uso interno das funções abaixo.
CREATE OR REPLACE FUNCTION public._end_membership(h uuid, person uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE leave_month date := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date;
  next_month date := (date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') + interval '1 month')::date;
BEGIN
  UPDATE public.household_members SET left_at = now() WHERE household_id = h AND user_id = person AND left_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Essa pessoa não faz parte da casa.' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM public.transactions t USING public.plans p
  WHERE t.plan_id = p.id AND p.household_id = h AND p.owner_user_id = person AND t.date >= next_month
    AND NOT EXISTS (SELECT 1 FROM public.financial_payments f WHERE f.transaction_id = t.id);
  -- Planos que ainda nem começaram e ficaram sem parcelas somem; os outros terminam no mês da saída.
  DELETE FROM public.plans p WHERE p.household_id = h AND p.owner_user_id = person AND p.start_month > leave_month
    AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.plan_id = p.id);
  UPDATE public.plans SET end_month = greatest(start_month, leave_month)
  WHERE household_id = h AND owner_user_id = person AND (end_month IS NULL OR end_month > leave_month);

  DELETE FROM public.recurring_incomes r WHERE r.household_id = h AND r.paid_by_user_id = person AND r.start_month > leave_month
    AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.recurring_income_id = r.id);
  UPDATE public.recurring_incomes SET end_month = greatest(start_month, leave_month)
  WHERE household_id = h AND paid_by_user_id = person AND (end_month IS NULL OR end_month > leave_month);
END $$;
REVOKE EXECUTE ON FUNCTION public._end_membership(uuid, uuid) FROM public, anon, authenticated;

-- A pessoa responsável remove um membro (nunca a si mesma).
CREATE OR REPLACE FUNCTION public.remove_member(h uuid, member uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.households WHERE id = h FOR UPDATE;
  IF NOT public.is_owner(h) THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode remover membros.' USING ERRCODE = '42501'; END IF;
  IF member = auth.uid() THEN RAISE EXCEPTION 'Para sair da casa, passe a responsabilidade a outro membro e use "Sair da casa".'; END IF;
  PERFORM public._end_membership(h, member);
  RETURN true;
END $$;

-- O próprio membro sai. A pessoa responsável só sai sem mais ninguém ativo na casa;
-- se houver, precisa antes passar a responsabilidade (transfer_ownership).
CREATE OR REPLACE FUNCTION public.leave_household(h uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.households WHERE id = h FOR UPDATE;
  IF NOT public.is_member(h) THEN RAISE EXCEPTION 'Você não faz parte desta casa.' USING ERRCODE = '42501'; END IF;
  IF public.is_owner(h) THEN
    IF EXISTS (SELECT 1 FROM public.household_members WHERE household_id = h AND user_id <> auth.uid() AND left_at IS NULL) THEN
      RAISE EXCEPTION 'Antes de sair, passe a responsabilidade pela casa a outro membro.';
    END IF;
    -- Sem ninguém ativo, a casa fica sem pessoa responsável: nenhuma função de responsável vale para quem saiu.
    UPDATE public.household_members SET role = 'partner' WHERE household_id = h AND user_id = auth.uid();
  END IF;
  PERFORM public._end_membership(h, auth.uid());
  RETURN true;
END $$;

-- A pessoa responsável passa o papel a outro membro ativo e vira membro.
CREATE OR REPLACE FUNCTION public.transfer_ownership(h uuid, member uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.households WHERE id = h FOR UPDATE;
  IF NOT public.is_owner(h) THEN RAISE EXCEPTION 'Só a pessoa responsável pela casa pode passar a responsabilidade.' USING ERRCODE = '42501'; END IF;
  IF member = auth.uid() OR NOT public.is_active_member(h, member) THEN RAISE EXCEPTION 'Escolha outro membro ativo da casa.'; END IF;
  UPDATE public.household_members SET role = 'partner' WHERE household_id = h AND user_id = auth.uid();
  UPDATE public.household_members SET role = 'owner' WHERE household_id = h AND user_id = member;
  RETURN true;
END $$;

REVOKE EXECUTE ON FUNCTION public.remove_member(uuid, uuid), public.leave_household(uuid), public.transfer_ownership(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.remove_member(uuid, uuid), public.leave_household(uuid), public.transfer_ownership(uuid, uuid) TO authenticated;

-- Voltar: quem saiu desta casa entra de novo pelo convite, na mesma linha (left_at volta a nulo),
-- então UNIQUE (user_id) continua valendo. Quem saiu de outra casa só pode voltar para ela.
CREATE OR REPLACE FUNCTION public.accept_invite(token text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.household_invites; tok text := btrim(token); mine public.household_members;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  -- Short code ABCDE-23456: with or without the hyphen, any case. Older links carry a uuid.
  IF tok ~ '^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$' THEN tok := upper(replace(tok, '-', '')); END IF;
  SELECT * INTO inv FROM public.household_invites WHERE token_hash = encode(sha256(convert_to(tok, 'UTF8')), 'hex') FOR UPDATE;
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at <= now() OR (inv.email <> '*' AND inv.email <> lower(coalesce(auth.jwt()->>'email', ''))) THEN
    RAISE EXCEPTION 'Convite inválido ou expirado.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.households WHERE id = inv.household_id FOR UPDATE;
  SELECT * INTO mine FROM public.household_members WHERE user_id = auth.uid() FOR UPDATE;
  IF FOUND THEN
    IF mine.left_at IS NULL THEN RAISE EXCEPTION 'Esta conta já faz parte de uma casa.' USING ERRCODE = '23505'; END IF;
    IF mine.household_id <> inv.household_id THEN RAISE EXCEPTION 'Esta conta saiu de outra casa e só pode voltar para ela, com um convite de lá.'; END IF;
    UPDATE public.household_members SET left_at = NULL, role = 'partner' WHERE household_id = inv.household_id AND user_id = auth.uid();
  ELSE
    INSERT INTO public.household_members(household_id, user_id, role) VALUES (inv.household_id, auth.uid(), 'partner');
  END IF;
  UPDATE public.household_invites SET accepted_at = now() WHERE id = inv.id;
  RETURN inv.household_id;
END $$;

-- Criar casa: mensagem clara para quem saiu de uma casa.
CREATE OR REPLACE FUNCTION public.create_household(house_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501'; END IF;
  IF house_name IS NULL OR char_length(btrim(house_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Nome inválido.'; END IF;
  IF EXISTS (SELECT 1 FROM public.household_members WHERE user_id = auth.uid() AND left_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Esta conta saiu de uma casa e só pode voltar para ela, com um convite de lá.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.household_members WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Esta conta já faz parte de uma casa.'; END IF;
  INSERT INTO public.households(name, created_by) VALUES (btrim(house_name), auth.uid()) RETURNING id INTO h;
  INSERT INTO public.household_members(household_id, user_id, role) VALUES (h, auth.uid(), 'owner');
  RETURN h;
END $$;

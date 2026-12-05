CREATE OR REPLACE FUNCTION public.create_invite_code(h uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE code text := ''; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(10); i int;
BEGIN
  IF NOT public.is_owner(h) THEN RAISE EXCEPTION 'Sem permissao' USING ERRCODE='42501'; END IF;
  FOR i IN 0..9 LOOP code := code || substr(alphabet, (get_byte(b,i) % 32)+1, 1); END LOOP;
  INSERT INTO public.household_invites(household_id,email,token_hash,created_by)
  VALUES(h,'*',encode(sha256(convert_to(code,'UTF8')),'hex'),auth.uid());
  RETURN code;
END $$;

CREATE OR REPLACE FUNCTION public.create_invite(h uuid, recipient text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE tok text; BEGIN IF NOT public.is_owner(h) THEN RAISE EXCEPTION 'Sem permissao' USING ERRCODE='42501'; END IF; IF length(recipient)>254 OR recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Email invalido'; END IF; tok:=gen_random_uuid()::text; INSERT INTO public.household_invites(household_id,email,token_hash,created_by) VALUES(h,lower(btrim(recipient)),encode(sha256(convert_to(tok,'UTF8')),'hex'),auth.uid()); RETURN tok; END $function$;

CREATE OR REPLACE FUNCTION public.accept_invite(token text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE inv public.household_invites; tok text := btrim(token); BEGIN IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN RAISE EXCEPTION 'Verifique duas etapas' USING ERRCODE='42501'; END IF;
 IF tok ~ '^[A-Za-z0-9-]{10,11}$' THEN tok := upper(replace(tok,'-','')); END IF;
 SELECT * INTO inv FROM public.household_invites WHERE token_hash=encode(sha256(convert_to(tok,'UTF8')),'hex') FOR UPDATE;
 IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at<=now() OR (inv.email<>'*' AND inv.email<>lower(coalesce(auth.jwt()->>'email',''))) THEN RAISE EXCEPTION 'Convite invalido ou expirado'; END IF;
 IF EXISTS(SELECT 1 FROM public.household_members WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Usuario ja vinculado a uma casa'; END IF;
 INSERT INTO public.household_members(household_id,user_id,role) VALUES(inv.household_id,auth.uid(),'partner');
 UPDATE public.household_invites SET accepted_at=now() WHERE id=inv.id; RETURN inv.household_id; END $function$;
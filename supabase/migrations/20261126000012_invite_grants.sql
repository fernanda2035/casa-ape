-- Permissões das funções de convite (as migrações originais não fixavam todas).
REVOKE EXECUTE ON FUNCTION public.create_invite(uuid,text), public.accept_invite(text), public.create_invite_code(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_invite(uuid,text), public.accept_invite(text), public.create_invite_code(uuid) TO authenticated;

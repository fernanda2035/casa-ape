DROP TRIGGER IF EXISTS on_auth_user_profile ON auth.users;
CREATE TRIGGER on_auth_user_profile AFTER INSERT OR UPDATE OF email ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_profile();
INSERT INTO public.profiles (id, full_name, avatar_url, email)
SELECT u.id,
  left(coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''), nullif(btrim(u.raw_user_meta_data->>'name'),''), split_part(coalesce(u.email,'usuario'),'@',1)),80),
  nullif(u.raw_user_meta_data->>'avatar_url',''), lower(coalesce(u.email,''))
FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=u.id)
ON CONFLICT (id) DO NOTHING;
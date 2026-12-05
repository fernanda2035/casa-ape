-- Foto de perfil: só a própria e as dos membros da mesma casa.
DROP POLICY IF EXISTS avatars_read ON storage.objects;
CREATE POLICY avatars_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'avatars' AND (
    (storage.foldername(name))[1] = (select auth.uid())::text
    OR EXISTS (
      SELECT 1 FROM public.household_members mine
      JOIN public.household_members theirs ON theirs.household_id = mine.household_id
      WHERE mine.user_id = (select auth.uid()) AND theirs.user_id::text = (storage.foldername(name))[1])));

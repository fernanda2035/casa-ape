-- Lista da casa: as regras originais conferiam só se a pessoa era da casa, sem passar por
-- is_member(). Com isso, quem ativou o autenticador podia ver e editar a lista sem ele (aal1).
-- Mesmas permissões de antes, agora com a exigência do autenticador de is_member().
DROP POLICY IF EXISTS home_items_select ON public.home_items;
DROP POLICY IF EXISTS home_items_insert ON public.home_items;
DROP POLICY IF EXISTS home_items_update ON public.home_items;
DROP POLICY IF EXISTS home_items_delete ON public.home_items;

CREATE POLICY home_items_select ON public.home_items FOR SELECT TO authenticated
  USING (public.is_member(household_id));
CREATE POLICY home_items_insert ON public.home_items FOR INSERT TO authenticated
  WITH CHECK (public.is_member(household_id) AND created_by = (select auth.uid()));
CREATE POLICY home_items_update ON public.home_items FOR UPDATE TO authenticated
  USING (public.is_member(household_id)) WITH CHECK (public.is_member(household_id));
CREATE POLICY home_items_delete ON public.home_items FOR DELETE TO authenticated
  USING (public.is_member(household_id));

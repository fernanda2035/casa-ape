-- Planejamentos de apê podem ser arquivados, e não excluídos, quando já têm pagamentos.
-- Arquivado some do seletor, mas os pagamentos registrados continuam contando no saldo.
ALTER TABLE public.apartments ADD COLUMN archived_at timestamptz;
COMMENT ON COLUMN public.apartments.archived_at IS 'Quando o planejamento foi arquivado (nulo = ativo). Só a pessoa responsável arquiva e restaura.';
-- A política apartments_update (só a pessoa responsável) continua valendo para esta coluna.
GRANT UPDATE (archived_at) ON public.apartments TO authenticated;

-- Excluir passa só pela função abaixo, que confere pagamentos e caixinha antes.
-- O importador de backup e a exclusão da casa (cascata) não dependem desta permissão.
REVOKE DELETE ON public.apartments FROM authenticated;

-- Exclui um planejamento sem pagamentos: contrato, parcelas e obra vão junto (cascata).
-- Com pagamentos (financial_payments) ou movimentos da caixinha, recusa e pede para arquivar.
CREATE OR REPLACE FUNCTION public.delete_apartment(apartment_id_input uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.apartments;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_assurance_ok() THEN
    RAISE EXCEPTION 'Confirme o código do autenticador.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.apartments WHERE id = apartment_id_input FOR UPDATE;
  IF NOT FOUND OR NOT public.is_owner(a.household_id) THEN
    RAISE EXCEPTION 'Só a pessoa responsável pela casa pode excluir planejamentos do apê.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
       SELECT 1 FROM public.financial_payments f
       LEFT JOIN public.property_commitments c ON c.id = f.commitment_id
       LEFT JOIN public.property_series s ON s.id = f.series_id
       WHERE f.household_id = a.household_id AND (c.apartment_id = a.id OR s.apartment_id = a.id))
     OR EXISTS (SELECT 1 FROM public.apartment_fund_entries e WHERE e.household_id = a.household_id AND e.apartment_id = a.id) THEN
    RAISE EXCEPTION 'Este planejamento tem pagamentos registrados. Arquive em vez de excluir.' USING ERRCODE = 'P0001';
  END IF;
  DELETE FROM public.apartments WHERE id = a.id;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_apartment(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_apartment(uuid) TO authenticated;

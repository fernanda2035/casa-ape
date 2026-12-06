-- O padrão antigo de property_plan.manual_variable_cents era um valor real de uma planilha.
-- Planejamentos novos começam em 0; quem usa o valor manual preenche o seu.
-- Linhas já gravadas não mudam.
ALTER TABLE public.property_plan ALTER COLUMN manual_variable_cents SET DEFAULT 0;

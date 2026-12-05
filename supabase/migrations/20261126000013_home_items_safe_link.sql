-- Só aceita links http/https nos itens da lista (bloqueia "javascript:" e afins mesmo gravando por fora do app).
UPDATE public.home_items SET link = NULL WHERE link IS NOT NULL AND link !~* '^https?://';
ALTER TABLE public.home_items ADD CONSTRAINT home_items_link_http CHECK (link IS NULL OR link ~* '^https?://[^[:space:]<>"'']+$');

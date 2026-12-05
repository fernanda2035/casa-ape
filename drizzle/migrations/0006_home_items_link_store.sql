ALTER TABLE public.home_items ADD COLUMN link text CHECK (link IS NULL OR char_length(link) <= 500);
ALTER TABLE public.home_items ADD COLUMN store text CHECK (store IS NULL OR char_length(store) <= 120);
ALTER TABLE public.home_items ADD COLUMN quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99);
ALTER TABLE public.households ADD COLUMN home_list_saved_cents bigint NOT NULL DEFAULT 0 CHECK (home_list_saved_cents >= 0);
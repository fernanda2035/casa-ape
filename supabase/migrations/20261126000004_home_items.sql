create table public.home_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 160),
  category text not null default 'Outros' check (length(btrim(category)) between 1 and 60),
  priority integer not null default 2 check (priority between 1 and 3),
  estimated_cents bigint not null default 0 check (estimated_cents >= 0),
  have boolean not null default false,
  bought boolean not null default false,
  paid_cents bigint check (paid_cents >= 0),
  notes text check (notes is null or length(notes) <= 300),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.home_items to authenticated;
grant all on public.home_items to service_role;
alter table public.home_items enable row level security;
create index home_items_household_idx on public.home_items (household_id, priority);
create policy home_items_select on public.home_items for select to authenticated using (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
create policy home_items_insert on public.home_items for insert to authenticated with check (household_id in (select household_id from public.household_members where user_id = (select auth.uid())) and created_by = (select auth.uid()));
create policy home_items_update on public.home_items for update to authenticated using (household_id in (select household_id from public.household_members where user_id = (select auth.uid()))) with check (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
create policy home_items_delete on public.home_items for delete to authenticated using (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
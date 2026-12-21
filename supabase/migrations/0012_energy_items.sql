-- 20.12: Life energy items he can edit, remove and add.
-- energy_item: one row per change to a built-in item (id = 'shower', 'workout', ...) and per item he adds
-- (id = a client-made uuid, so a retried offline save never duplicates). No row = the built-in default.
-- Removing sets removed_on (the item stops counting that day; history keeps it). Rows are never deleted.
create table public.energy_item (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (length(id) between 1 and 40),
  title text not null check (length(title) between 1 and 40),
  label text not null check (length(label) between 1 and 9),
  icon text not null check (length(icon) between 1 and 30),
  deadline text not null check (deadline ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  added_on date not null,
  removed_on date,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.energy_item enable row level security;
create policy "energy_item_select_own" on public.energy_item for select to authenticated
  using (user_id = (select auth.uid()));
create policy "energy_item_insert_own" on public.energy_item for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "energy_item_update_own" on public.energy_item for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.energy_item from anon;
create trigger energy_item_touch before update on public.energy_item
  for each row execute function public.measurement_week_touch();

-- energy_tick: the daily tick of an item he added (built-in items keep their checkin_day columns).
create table public.energy_tick (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  item_id text not null check (length(item_id) between 1 and 40),
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, day, item_id)
);
alter table public.energy_tick enable row level security;
create policy "energy_tick_select_own" on public.energy_tick for select to authenticated
  using (user_id = (select auth.uid()));
create policy "energy_tick_insert_own" on public.energy_tick for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "energy_tick_update_own" on public.energy_tick for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.energy_tick from anon;
create trigger energy_tick_touch before update on public.energy_tick
  for each row execute function public.measurement_week_touch();

-- A removal is never undone by a later save from a device that had not seen it yet (an old or queued edit
-- sends removed_on = null): the first removal date stays. There is no "un-remove" in the app.
create or replace function public.energy_item_keep_removal() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.removed_on := coalesce(old.removed_on, new.removed_on);
  return new;
end $$;
revoke execute on function public.energy_item_keep_removal() from public, anon, authenticated;
create trigger energy_item_keep_removal before update on public.energy_item
  for each row execute function public.energy_item_keep_removal();

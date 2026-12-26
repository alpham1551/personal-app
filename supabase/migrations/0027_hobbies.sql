-- Hobbies: the list behind the automatic Hobbies check. One row per hobby (id = a client-made uuid, so a retried
-- offline save never duplicates). A day's practice is a row of energy_tick (item_id = the hobby's id).
-- Removing sets removed_on (it stops counting that day; history keeps it). Rows are never deleted.
-- Apply BEFORE deploying the app that reads it.
create table public.hobby (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid primary key,
  title text not null check (length(title) between 1 and 40),
  icon text not null check (length(icon) between 1 and 30),
  added_on date not null,
  removed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hobby_user on public.hobby (user_id);
alter table public.hobby enable row level security;
create policy "hobby_select_own" on public.hobby for select to authenticated
  using (user_id = (select auth.uid()));
create policy "hobby_insert_own" on public.hobby for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "hobby_update_own" on public.hobby for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.hobby from anon;
create trigger hobby_touch before update on public.hobby
  for each row execute function public.measurement_week_touch();
-- As for energy_item: a save from a device that had not seen the removal never undoes it.
create trigger hobby_keep_removal before update on public.hobby
  for each row execute function public.energy_item_keep_removal();

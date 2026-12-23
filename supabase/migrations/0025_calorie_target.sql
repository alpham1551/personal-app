-- The daily calorie target can change. One row per change: `kcal` counts from `from_day` until the next change.
-- Days before the first row keep settings.calorie_budget, so past days never move. No rows = nothing changes.
-- Apply BEFORE deploying the app that reads it.
create table public.calorie_target (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  from_day date not null,
  kcal int not null check (kcal between 500 and 10000),
  updated_at timestamptz not null default now(),
  primary key (user_id, from_day)
);
alter table public.calorie_target enable row level security;
create policy "calorie_target_select_own" on public.calorie_target for select to authenticated
  using (user_id = (select auth.uid()));
create policy "calorie_target_insert_own" on public.calorie_target for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "calorie_target_update_own" on public.calorie_target for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.calorie_target from anon;
create trigger calorie_target_touch before update on public.calorie_target
  for each row execute function public.measurement_week_touch();

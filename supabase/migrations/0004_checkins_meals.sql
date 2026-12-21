-- Phase 3: daily checks (one row per day) and meals typed by hand.

create table public.checkin_day (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  movement boolean not null default false,
  sunlight boolean not null default false,
  parents boolean not null default false,
  friend boolean not null default false,
  recharge boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.checkin_day enable row level security;

create policy "checkin_day_select_own" on public.checkin_day for select to authenticated
  using (user_id = (select auth.uid()));
create policy "checkin_day_insert_own" on public.checkin_day for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "checkin_day_update_own" on public.checkin_day for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.checkin_day from anon;

create trigger checkin_day_touch before update on public.checkin_day
  for each row execute function public.measurement_week_touch();

-- id is made by the client (crypto.randomUUID()) so a retried offline add never duplicates.
create table public.meal (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  eaten_at timestamptz not null,
  name text not null check (length(name) between 1 and 120),
  kcal int not null check (kcal between 0 and 10000),
  updated_at timestamptz not null default now()
);
alter table public.meal enable row level security;

create policy "meal_select_own" on public.meal for select to authenticated
  using (user_id = (select auth.uid()));
create policy "meal_insert_own" on public.meal for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "meal_update_own" on public.meal for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "meal_delete_own" on public.meal for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.meal from anon;

create index meal_user_day on public.meal (user_id, day);

create trigger meal_touch before update on public.meal
  for each row execute function public.measurement_week_touch();

-- Phase 2: weekly measurements (the master copy) + Life Excel sync bookkeeping.

create table public.measurement_week (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  week int not null check (week >= 0),
  week_start date not null,
  weight_kg numeric(5,1),
  neck_cm numeric(5,1),
  chest_cm numeric(5,1),
  bicep_cm numeric(5,1),
  waist_cm numeric(5,1),
  hip_cm numeric(5,1),
  thigh_cm numeric(5,1),
  -- US Navy, metric. The app computes it with the height in settings (see 0021).
  body_fat numeric(5,2),
  updated_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.measurement_week enable row level security;

create policy "measurement_week_select_own" on public.measurement_week for select to authenticated
  using (user_id = (select auth.uid()));
create policy "measurement_week_insert_own" on public.measurement_week for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "measurement_week_update_own" on public.measurement_week for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.measurement_week from anon;

create or replace function public.measurement_week_touch() returns trigger
language plpgsql security invoker set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;
revoke execute on function public.measurement_week_touch() from public, anon, authenticated;

create trigger measurement_week_touch before update on public.measurement_week
  for each row execute function public.measurement_week_touch();

-- Last values both sides agreed on. Service role only.
create table public.sync_state (
  user_id uuid not null references auth.users on delete cascade,
  week int not null,
  snapshot jsonb not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.sync_state enable row level security;
revoke all on public.sync_state from anon, authenticated;
-- Explicit deny for clients (applied as migration measurements_sync_state_deny).
create policy "sync_state_no_client_access" on public.sync_state for all to anon, authenticated using (false) with check (false);

-- Overwritten Sheet values and skipped cells. Owner can read; only the service role writes.
create table public.sync_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  week int,
  field text,
  sheet_value text,
  app_value text,
  note text
);
alter table public.sync_log enable row level security;
create policy "sync_log_select_own" on public.sync_log for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.sync_log from anon, authenticated;
grant select on public.sync_log to authenticated;
create index sync_log_user_at on public.sync_log (user_id, at desc);

-- Keep-awake / health check, callable without signing in.
create or replace function public.ping() returns text
language sql stable security invoker set search_path = ''
as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon, authenticated;

-- One row of settings per user, visible only to that user.
create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  calorie_budget int not null default 2000,
  workouts_per_week int not null default 3,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;

create policy "settings_select_own" on public.settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "settings_insert_own" on public.settings for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "settings_update_own" on public.settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.settings from anon;

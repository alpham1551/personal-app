-- 20.12: Friends (replaces Home & rent in the app; the rent tables stay until he says to drop them),
-- My card private lines, and to-dos tied to a friend. Rows are made by the app or imported once from
-- the Life Excel "Friends Database" tab (seed in the private personal-app-data repo, never here).
-- Owner-only through RLS, like every other table.

create table public.friend (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 120),
  nickname text check (length(nickname) <= 60),
  birth_day smallint check (birth_day between 1 and 31),
  birth_month smallint check (birth_month between 1 and 12),
  birth_year smallint check (birth_year between 1900 and 2100),
  bday_task_year smallint,
  city text check (length(city) <= 80),
  circle text check (length(circle) <= 80),
  closeness text check (closeness in ('Close friend', 'Friend', 'Acquaintance', 'Contact')),
  know_from text check (length(know_from) <= 200),
  work text[] not null default '{}',
  likes text[] not null default '{}',
  dislikes text[] not null default '{}',
  gifts text[] not null default '{}',
  family text check (length(family) <= 2000),
  address text check (length(address) <= 1000),
  email text check (length(email) <= 200),
  phone text check (length(phone) <= 60),
  notes text check (length(notes) <= 4000),
  sheet_row integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((birth_day is null) = (birth_month is null))
);
create index friend_user_name on public.friend (user_id, name);

create table public.my_private (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null check (length(label) between 1 and 60),
  value text not null default '' check (length(value) <= 500),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['friend', 'my_private'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.measurement_week_touch()', t || '_touch', t);
  end loop;
end $$;

-- A to-do from or for a friend. Deleting the friend keeps the to-do and its (now dangling) link, so Undo restores it.
-- No foreign key on purpose (review 20.12): to-dos and friends sync from separate offline queues, and a
-- to-do reaching the server before (or after the delete of) its friend must not be refused and lost.
-- The app treats a link to a missing friend as no link.
alter table public.todo add column friend_id uuid;
create index todo_friend on public.todo (friend_id) where friend_id is not null;

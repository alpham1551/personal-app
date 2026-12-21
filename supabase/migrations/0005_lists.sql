-- Phase 4: groceries (groups, catalog items, trips) and to-dos. Ids are made by the client
-- (crypto.randomUUID()) so a retried offline save never duplicates. Owner-only through RLS.

create table public.grocery_group (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('category', 'frequency')),
  name text not null check (length(name) between 1 and 60),
  position int not null,
  updated_at timestamptz not null default now()
);
create unique index grocery_group_name on public.grocery_group (user_id, kind, lower(name));

create table public.grocery_item (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 120),
  category_id uuid not null references public.grocery_group on delete restrict,
  frequency_id uuid not null references public.grocery_group on delete restrict,
  position int not null,
  qty int not null default 0 check (qty between 0 and 99),
  got boolean not null default false,
  auto_added boolean not null default false,
  updated_at timestamptz not null default now()
);
create unique index grocery_item_name on public.grocery_item (user_id, lower(name));
create index grocery_item_category on public.grocery_item (category_id);
create index grocery_item_frequency on public.grocery_item (frequency_id);

create table public.grocery_trip (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  finished_at timestamptz not null,
  day date not null,
  updated_at timestamptz not null default now()
);
create index grocery_trip_user_finished on public.grocery_trip (user_id, finished_at);

create table public.grocery_trip_line (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  trip_id uuid not null references public.grocery_trip on delete cascade,
  item_id uuid references public.grocery_item on delete set null,
  name text not null check (length(name) between 1 and 120),
  qty int not null check (qty between 1 and 99),
  updated_at timestamptz not null default now()
);
create index grocery_trip_line_item on public.grocery_trip_line (user_id, item_id);
create index grocery_trip_line_trip on public.grocery_trip_line (trip_id);

create table public.todo (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(title) between 1 and 200),
  category text not null check (category in ('Task', 'Movie', 'Book', 'Other')),
  due date,
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index todo_user_done_due on public.todo (user_id, done, due);

do $$
declare t text;
begin
  foreach t in array array['grocery_group', 'grocery_item', 'grocery_trip', 'grocery_trip_line', 'todo'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.measurement_week_touch()', t || '_touch', t);
  end loop;
end $$;

-- The Saturday (Bucharest date) of the last weekly auto-add run.
alter table public.settings add column grocery_autoadd_week date;

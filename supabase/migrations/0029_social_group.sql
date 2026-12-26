-- Social groups (second view of Friends): a named group, the friends in it, and a dated 1-10 score per visit.
-- member_ids holds friend ids without a foreign key on purpose, like todo.friend_id: friends and groups sync from
-- separate offline queues, and Undo on a deleted friend brings the link back. The app ignores ids it does not know.
-- visits: [{ key, date, score, note }]. "When we met" is the first visit. Friends are not changed by this table.
-- Apply BEFORE deploying the app that reads it.
create table public.social_group (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 80),
  member_ids uuid[] not null default '{}',
  visits jsonb not null default '[]' check (jsonb_typeof(visits) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index social_group_user_name on public.social_group (user_id, name);
alter table public.social_group enable row level security;
create policy "social_group_select_own" on public.social_group for select to authenticated
  using (user_id = (select auth.uid()));
create policy "social_group_insert_own" on public.social_group for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "social_group_update_own" on public.social_group for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "social_group_delete_own" on public.social_group for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.social_group from anon;
create trigger social_group_touch before update on public.social_group
  for each row execute function public.measurement_week_touch();

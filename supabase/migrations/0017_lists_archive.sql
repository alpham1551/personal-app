-- 20.12: Lists archive. Ticked items stay 30 days in a collapsed "Archive" under each list, then go for good.
-- To-dos need no new column (done + done_at). A grocery tick becomes one grocery_trip_line with its own
-- tick time (bought_at) and Bucharest day; shopping trips are gone, so trip_id is only kept for old rows.
-- Safe to run twice. RLS stays as set in 0005.

alter table public.grocery_trip_line add column if not exists bought_at timestamptz;
alter table public.grocery_trip_line add column if not exists day date;
update public.grocery_trip_line l set bought_at = t.finished_at, day = t.day
  from public.grocery_trip t
  where l.trip_id = t.id and (l.bought_at is null or l.day is null);
alter table public.grocery_trip_line alter column bought_at set not null;
alter table public.grocery_trip_line alter column day set not null;
alter table public.grocery_trip_line alter column trip_id drop not null;

-- 20.12 default 4: deleting a grocery from the repository deletes its archive lines too
-- (with "set null" they would show but could never be unticked).
alter table public.grocery_trip_line drop constraint if exists grocery_trip_line_item_id_fkey;
alter table public.grocery_trip_line add constraint grocery_trip_line_item_id_fkey
  foreign key (item_id) references public.grocery_item on delete cascade;

-- 20.12: an offline phone re-uploading a row that already passed 30 days is silently skipped
-- (return null = no write, no error), so the outbox drains and the row is not brought back.
create or replace function public.todo_skip_expired() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.done and new.done_at is not null and new.done_at < now() - interval '30 days' then
    return null;
  end if;
  return new;
end $$;
revoke execute on function public.todo_skip_expired() from public, anon, authenticated;
drop trigger if exists todo_skip_expired on public.todo;
create trigger todo_skip_expired before insert or update on public.todo
  for each row execute function public.todo_skip_expired();

-- Same guard for grocery lines. 20.12: a line from an older app copy still open on the phone
-- (finished trip, no bought_at/day) takes them from its trip instead of being refused and lost.
create or replace function public.grocery_trip_line_skip_expired() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.bought_at is null or new.day is null) and new.trip_id is not null then
    select coalesce(new.bought_at, t.finished_at), coalesce(new.day, t.day)
      into new.bought_at, new.day
      from public.grocery_trip t where t.id = new.trip_id;
  end if;
  if new.bought_at < now() - interval '30 days' then
    return null;
  end if;
  return new;
end $$;
revoke execute on function public.grocery_trip_line_skip_expired() from public, anon, authenticated;
drop trigger if exists grocery_trip_line_skip_expired on public.grocery_trip_line;
create trigger grocery_trip_line_skip_expired before insert or update on public.grocery_trip_line
  for each row execute function public.grocery_trip_line_skip_expired();

-- 20.12: the 30-day delete runs on the server, so it happens even if the app is not opened.
-- "done_at is not null" guards rows without a tick time: they are never deleted by mistake.
create or replace function public.purge_lists_archive() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.todo
    where done and done_at is not null and done_at < now() - interval '30 days';
  delete from public.grocery_trip_line
    where bought_at < now() - interval '30 days';
  delete from public.grocery_trip t
    where not exists (select 1 from public.grocery_trip_line l where l.trip_id = t.id);
end $$;
revoke execute on function public.purge_lists_archive() from public, anon, authenticated;

-- Supabase installs pg_cron into pg_catalog (docs: guides/cron/install).
create extension if not exists pg_cron with schema pg_catalog;

-- Daily at 01:00 UTC = 03:00 Bucharest in winter (04:00 in summer). Unschedule first so a re-run keeps one job.
select cron.unschedule(jobid) from cron.job where jobname = 'purge-lists-archive';
select cron.schedule('purge-lists-archive', '0 1 * * *', 'select public.purge_lists_archive()');

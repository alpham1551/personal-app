-- 20.12 his rule: every friendship starts as Acquaintance and can move up to Friend, then Close friend.
-- "Contact" and "not set" are gone. A trigger turns anything else (e.g. from an older app copy still open on the phone)
-- into Acquaintance, so the check never refuses a save.
create or replace function public.friend_closeness_ladder() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.closeness is null or new.closeness not in ('Acquaintance', 'Friend', 'Close friend') then
    new.closeness := 'Acquaintance';
  end if;
  return new;
end $$;
revoke execute on function public.friend_closeness_ladder() from public, anon, authenticated;
-- Trigger first (review 20.12): every write from here on is mapped, so the checks below cannot meet a new bad row.
drop trigger if exists friend_closeness_ladder on public.friend;
create trigger friend_closeness_ladder before insert or update of closeness on public.friend
  for each row execute function public.friend_closeness_ladder();

update public.friend set closeness = 'Acquaintance' where closeness is null or closeness not in ('Acquaintance', 'Friend', 'Close friend');
alter table public.friend drop constraint if exists friend_closeness_check;
alter table public.friend add constraint friend_closeness_check check (closeness in ('Acquaintance', 'Friend', 'Close friend'));
alter table public.friend alter column closeness set default 'Acquaintance';
alter table public.friend alter column closeness set not null;

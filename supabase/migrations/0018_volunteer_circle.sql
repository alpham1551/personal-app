-- Anyone mentioned as a volunteer (circle or "know from"; a word starting with "volunt": volunteer, Romanian voluntar;
-- not "involuntary") sits in the owner's volunteer circle, settings.volunteer_circle. Unset: nothing changes.
-- A partner stays Partner; "know from" and city are never changed.
-- A trigger applies it to every write (an older app copy still open on the phone included), like 0016 does for closeness.
-- Order on push: deploy the app first, let the phone update, then apply this.

create or replace function public.friend_volunteer_circle() returns trigger
language plpgsql set search_path = '' as $$
declare target text;
begin
  select nullif(btrim(s.volunteer_circle), '') into target from public.settings s where s.user_id = new.user_id;
  if target is not null
     and lower(btrim(coalesce(new.circle, ''))) <> 'partner'
     and (coalesce(new.circle, '') || ' ' || coalesce(new.know_from, '')) ~* '\mvolunt' then
    new.circle := target;
  end if;
  return new;
end $$;
revoke execute on function public.friend_volunteer_circle() from public, anon, authenticated;
drop trigger if exists friend_volunteer_circle on public.friend;
create trigger friend_volunteer_circle before insert or update of circle, know_from on public.friend
  for each row execute function public.friend_volunteer_circle();

-- Existing rows follow the same rule once.
update public.friend f set circle = s.volunteer_circle
  from public.settings s
  where s.user_id = f.user_id and nullif(btrim(s.volunteer_circle), '') is not null
    and lower(btrim(coalesce(f.circle, ''))) <> 'partner'
    and (coalesce(f.circle, '') || ' ' || coalesce(f.know_from, '')) ~* '\mvolunt'
    and f.circle is distinct from s.volunteer_circle;

-- Apply once every open app copy has the 'Partner' version: older rows move over and the check returns.
update public.todo set category = 'Partner' where category not in ('Task', 'Partner', 'Recommendation');
alter table public.todo drop constraint if exists todo_category_check;
alter table public.todo add constraint todo_category_check check (category in ('Task', 'Partner', 'Recommendation'));

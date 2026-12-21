-- 20.12: Lists keep only Task, Partner and Recommendation (Movie + Book merged).
alter table public.todo drop constraint todo_category_check;
update public.todo set category = 'Recommendation' where category in ('Movie', 'Book', 'Other');
alter table public.todo add constraint todo_category_check check (category in ('Task', 'Partner', 'Recommendation'));

-- 20.12: everyone is an acquaintance until he says otherwise.
update public.friend set closeness = 'Acquaintance' where closeness is null;
alter table public.friend alter column closeness set default 'Acquaintance';

-- 20.12: a one-off fill of empty cities ran here. The rules now live in settings.city_rules and the app applies them.

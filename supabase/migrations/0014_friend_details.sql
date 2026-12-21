-- 20.12: friend details (free-text sections), yearly special dates (to-dos 7 days ahead, like birthdays),
-- times together, the day a partner relationship started, and a partner to-do list.
-- Lists are jsonb arrays the app reads defensively; only the app writes them, owner-only through RLS (0013).

alter table public.friend
  add column together_since date,
  add column details jsonb not null default '[]'::jsonb check (jsonb_typeof(details) = 'array'),
  add column special_dates jsonb not null default '[]'::jsonb check (jsonb_typeof(special_dates) = 'array'),
  add column moments jsonb not null default '[]'::jsonb check (jsonb_typeof(moments) = 'array');

alter table public.todo drop constraint todo_category_check;
alter table public.todo add constraint todo_category_check check (category in ('Task', 'Movie', 'Book', 'Other', 'Partner'));

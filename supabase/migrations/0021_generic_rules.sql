-- Apply BEFORE the app that writes body_fat and the 'Partner' category goes live.

-- Body fat needs the owner's height, which lives in settings, so the app computes and saves it.
-- Dropping the expression keeps the values already stored.
alter table public.measurement_week alter column body_fat drop expression if exists;

-- The partner to-do list is stored as 'Partner'; what it is called comes from settings.partner_list_label.
-- The category check is off while app copies switch over (old and new values both save); 0022 puts it back.
alter table public.todo drop constraint if exists todo_category_check;

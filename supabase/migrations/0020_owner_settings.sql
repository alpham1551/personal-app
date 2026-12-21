-- The owner's own values live in their settings row, never in the app's code (the repository is public).
-- Every column is optional: unset means the app shows a neutral default.
alter table public.settings
  add column if not exists height_cm numeric(4,1) check (height_cm is null or height_cm between 100 and 250),
  add column if not exists waist_goal_cm numeric(5,1),
  add column if not exists waist_goal_low_cm numeric(5,1),
  add column if not exists measure_start date,
  add column if not exists private_suggested text[],
  add column if not exists partner_list_label text,
  add column if not exists city_rules jsonb,
  add column if not exists volunteer_circle text;
alter table public.settings alter column calorie_budget set default 2000;
alter table public.settings alter column workouts_per_week set default 3;

-- The name shown on My card.
alter table public.my_card add column if not exists display_name text;

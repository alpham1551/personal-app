-- Waist pace line: a milestone (cm), the day to reach it, and the day the line starts from. All optional, set by the owner.
alter table public.settings
  add column if not exists waist_pace_cm numeric(5,1) check (waist_pace_cm is null or waist_pace_cm between 40 and 250),
  add column if not exists waist_pace_by date,
  add column if not exists waist_pace_from date;

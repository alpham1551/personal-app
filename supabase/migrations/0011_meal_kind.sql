-- F6 (20.12): a meal type picked from a dropdown. Old meals keep their typed names and no type.
alter table public.meal add column kind text check (kind in ('Breakfast', 'Lunch', 'Dinner', 'Snack', 'Junk'));

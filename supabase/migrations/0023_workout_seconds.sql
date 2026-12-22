-- Recorded runs keep their exact time (without the pauses) in seconds. Typed activities leave it empty.
-- Adds one empty column; existing rows do not change. Apply BEFORE deploying the app that reads it.
alter table public.workout add column seconds int check (seconds between 1 and 86400);

-- Phase 5: routines and workouts (replaces Repcount).
-- One row per routine and one per workout; exercises and their sets live in a jsonb array on the row,
-- so an offline save is one upsert and can never arrive half-written.
--   routine.exercises: [{ "name": text, "sets": int }]
--   workout.exercises: [{ "name": text, "sets": [{ "kg": number|null, "reps": int|null, "note": text, "done": bool }] }]
-- ids are made by the client (crypto.randomUUID()) so a retried offline save never duplicates.

create table public.routine (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 80),
  notes text not null default '' check (length(notes) <= 500),
  exercises jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  position int not null default 0,
  archived boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.routine enable row level security;

create policy "routine_select_own" on public.routine for select to authenticated
  using (user_id = (select auth.uid()));
create policy "routine_insert_own" on public.routine for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "routine_update_own" on public.routine for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.routine from anon;

create index routine_user on public.routine (user_id);
create trigger routine_touch before update on public.routine
  for each row execute function public.measurement_week_touch();

-- kind: routine (a logged routine) or a free activity (run, box = shadowboxing, yoga, other).
-- routine_id has no foreign key on purpose: a routine made offline may reach the server after its first workout.
create table public.workout (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  kind text not null check (kind in ('routine', 'run', 'box', 'yoga', 'other')),
  routine_id uuid,
  name text not null check (length(name) between 1 and 80),
  started_at timestamptz,
  ended_at timestamptz,
  body_kg numeric(5,1) check (body_kg between 30 and 300),
  notes text not null default '' check (length(notes) <= 1000),
  minutes int check (minutes between 1 and 1440),
  km numeric(5,2) check (km between 0 and 300),
  exercises jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  finished boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.workout enable row level security;

create policy "workout_select_own" on public.workout for select to authenticated
  using (user_id = (select auth.uid()));
create policy "workout_insert_own" on public.workout for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "workout_update_own" on public.workout for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "workout_delete_own" on public.workout for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.workout from anon;

create index workout_user_day on public.workout (user_id, day desc);
create trigger workout_touch before update on public.workout
  for each row execute function public.measurement_week_touch();

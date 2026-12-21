-- Phase 6: Home & rent. A flat (current or previous), its bills by month covered, monthly meter
-- readings and issues/notes. Ids are made by the client (crypto.randomUUID()) so a retried
-- offline save never duplicates. Owner-only through RLS.

create table public.flat (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  is_current boolean not null default true,
  label text not null default 'Current flat' check (length(label) between 1 and 60),
  address text check (length(address) <= 200),
  landlord text check (length(landlord) <= 120),
  contract_start date,
  contract_end date,
  rent_amount numeric(10, 2) check (rent_amount >= 0),
  rent_currency text not null default 'EUR' check (rent_currency in ('EUR', 'RON')),
  rent_due_day int not null default 5 check (rent_due_day between 1 and 28),
  deposit text check (length(deposit) <= 120),
  -- First month the electricity and building-fee bills cover (first day of that month).
  utilities_from date,
  -- Months after the covered month in which those bills arrive (Nov bills in Jan = 2).
  utility_lag int not null default 2 check (utility_lag between 0 and 3),
  updated_at timestamptz not null default now()
);
create unique index flat_one_current on public.flat (user_id) where is_current;

create table public.bill (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  flat_id uuid not null references public.flat on delete cascade,
  kind text not null check (kind in ('rent', 'electricity', 'fees')),
  -- The month the bill covers (first day of that month).
  month date not null check (extract(day from month) = 1),
  amount numeric(10, 2) check (amount >= 0),
  currency text not null default 'RON' check (currency in ('EUR', 'RON')),
  -- What the rent cost in RON on the day it was paid (optional).
  amount_ron numeric(10, 2) check (amount_ron >= 0),
  paid_on date,
  updated_at timestamptz not null default now()
);
create unique index bill_one_per_month on public.bill (flat_id, kind, month);

create table public.meter_reading (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  flat_id uuid not null references public.flat on delete cascade,
  month date not null check (extract(day from month) = 1),
  read_on date not null,
  cold numeric(12, 3) check (cold >= 0),
  hot numeric(12, 3) check (hot >= 0),
  power numeric(12, 3) check (power >= 0),
  -- Use for the month when it cannot be worked out from two readings (meters replaced, imported Δ).
  cold_use numeric(12, 3),
  hot_use numeric(12, 3),
  power_use numeric(12, 3),
  updated_at timestamptz not null default now()
);
create unique index meter_reading_one_per_month on public.meter_reading (flat_id, month);

create table public.rent_note (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  flat_id uuid not null references public.flat on delete cascade,
  title text not null check (length(title) between 1 and 200),
  body text check (length(body) <= 2000),
  noted_on date not null,
  fixed boolean not null default false,
  fixed_on date,
  updated_at timestamptz not null default now()
);
create index rent_note_flat on public.rent_note (flat_id, fixed, noted_on);

do $$
declare t text;
begin
  foreach t in array array['flat', 'bill', 'meter_reading', 'rent_note'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.measurement_week_touch()', t || '_touch', t);
  end loop;
end $$;

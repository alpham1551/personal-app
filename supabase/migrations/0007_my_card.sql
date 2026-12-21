-- Phase 7a: My card. One row per user: the title line under the name and the 3 links the card
-- turns into QR codes. The links are typed in the app (or stored by hand in the database), never
-- in this public repo. Owner-only through RLS.

create table public.my_card (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  title text check (length(title) <= 80),
  linkedin text check (length(linkedin) <= 200),
  whatsapp text check (length(whatsapp) <= 200),
  revolut text check (length(revolut) <= 200),
  updated_at timestamptz not null default now()
);

alter table public.my_card enable row level security;
create policy my_card_select_own on public.my_card for select to authenticated using (user_id = (select auth.uid()));
create policy my_card_insert_own on public.my_card for insert to authenticated with check (user_id = (select auth.uid()));
create policy my_card_update_own on public.my_card for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy my_card_delete_own on public.my_card for delete to authenticated using (user_id = (select auth.uid()));
create trigger my_card_touch before update on public.my_card for each row execute function public.measurement_week_touch();

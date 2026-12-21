-- F3 (20.12): two new hand checks, both due 12:00. The movement column stays: days before F3 read it as "Workout done".
alter table public.checkin_day add column shower boolean not null default false;
alter table public.checkin_day add column meditation boolean not null default false;

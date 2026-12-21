-- 20.12: the landlord's IBAN for paying rent (shown in Rent details). Value lives only in the database.
alter table public.flat add column landlord_iban text check (length(landlord_iban) <= 40);

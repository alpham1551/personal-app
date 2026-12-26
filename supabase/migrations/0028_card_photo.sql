-- My card: the owner's photo, a small square image as a data: address (shown instead of the initials). Unset = initials.
-- Covered by the table's row-level security: only the owner reads it. The image itself never goes into this repo.
-- Apply BEFORE deploying the app that reads it.
alter table public.my_card
  add column if not exists photo text check (photo is null or (photo ~ '^data:image/(jpeg|png|webp);base64,' and length(photo) <= 60000));

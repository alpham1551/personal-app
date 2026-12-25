-- The owner's own names and icons for the 4 lists: {"Groceries": {"name": "…", "icon": "cart"}}. Unset = the app's defaults.
-- Only what is shown changes; the stored list keys (todo.category) stay as they are.
-- Apply BEFORE deploying the app that reads it.
alter table public.settings
  add column if not exists list_looks jsonb check (list_looks is null or jsonb_typeof(list_looks) = 'object');

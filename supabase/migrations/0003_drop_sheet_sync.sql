-- 19.12.2026: no spreadsheet sync. Supabase is the only live store;
-- backups are .sql files in a private repo. The sync tables from 0002 were empty when dropped.
drop table if exists public.sync_log;
drop table if exists public.sync_state;

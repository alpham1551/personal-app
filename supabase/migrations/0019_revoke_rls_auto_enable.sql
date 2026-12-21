-- The RLS auto-enable event-trigger helper ran as its owner but anyone could call it over the API.
-- Event triggers fire without an EXECUTE check, so it keeps working.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

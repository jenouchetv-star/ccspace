-- Security review 2026-12-31 (applied to the live database as migration security_tidy_2026_12_31).
-- The live database already had these closed; this file keeps them closed if older setup files are re-run, and
-- removes leftover table privileges that RLS blocked but that should not exist. migration.sql now matches.
--   1. support_tickets / subscribers: no direct anonymous inserts (messages and sign-ups go through edge functions).
--   2. unsubscribe_newsletter(text): not callable from the browser; only the signed unsubscribe link reaches it.
--   3. profiles: a signed-in user reads only their own row; active admins read the roster.
drop policy if exists "public insert" on public.support_tickets;
drop policy if exists "public insert" on public.subscribers;
revoke all on public.support_tickets from anon;
revoke all on public.subscribers from anon;
revoke truncate, references, trigger on public.support_tickets from authenticated;
revoke truncate, references, trigger on public.subscribers from authenticated;
revoke truncate, references, trigger on public.profiles from authenticated;
revoke execute on function public.unsubscribe_newsletter(text) from public, anon, authenticated;
drop policy if exists "authenticated read" on public.profiles;
drop policy if exists "own row or admin read" on public.profiles;
create policy "own row or admin read" on public.profiles for select to authenticated using ((id = auth.uid()) or public.is_active_admin());

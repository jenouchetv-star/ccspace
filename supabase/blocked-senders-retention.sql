-- Chike's Creative Space - blocked senders are kept 12 months (compliance review 2026-12-31, owner 2027-01-01:
-- "keep 12 months").
--
-- blocked_senders holds the email address, IP address and message of anyone who sent abuse through the site's
-- forms, whether the filter blocked them (source "auto") or an admin did by hand. Each row is deleted 12 months
-- after it was made. A sender who comes back after that and sends abuse again is blocked again by the same filter.
-- The Privacy Policy's "How long we keep it" list says the same.
--
-- A pg_cron job runs the delete once a day, inside the database (no web call, no secret). Run this whole file in
-- the SQL Editor once; running it again just replaces the job.

create extension if not exists pg_cron;

create or replace function public.purge_old_blocked_senders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  gone integer;
begin
  delete from public.blocked_senders where created_at < now() - interval '12 months';
  get diagnostics gone = row_count;
  return gone;
end;
$$;

-- only the daily job (run as the database owner) uses it; nobody can call it through the API
revoke all on function public.purge_old_blocked_senders() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'purge-old-blocked-senders';
select cron.schedule('purge-old-blocked-senders', '17 3 * * *', $$select public.purge_old_blocked_senders();$$);

-- Check it is scheduled:
--   select jobname, schedule, command from cron.job where jobname = 'purge-old-blocked-senders';
-- See what it did:
--   select status, return_message, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'purge-old-blocked-senders') order by start_time desc limit 5;

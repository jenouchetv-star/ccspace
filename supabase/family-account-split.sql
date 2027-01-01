-- Chike's Creative Space - stopping emails and deleting a family account are two different things
-- (compliance review 2026-12-31; owner 2027-01-01: "go with your picks and build it").
--
--   unsubscribe_newsletter(id)   stops newsletters only. The family keeps signing in, and every child's profile,
--                                progress, pictures and songs stay. It sets data.newsletter = false; status stays
--                                "published". (Replaces the live version, which deleted the whole account.)
--   delete_family_account(id)    erases the family straight away: the subscribers row, and through its cascades
--                                every child, their progress, answers, quiz results and days, Art Space pictures,
--                                Sound Space songs, locks, limits, newsletter send records and AR links; plus the
--                                rows that are not linked by a foreign key (sign-ins, sign-in codes, TV pairings,
--                                business card requests, kiosk send records and messages sent to us). Nothing can be
--                                undone.
--
-- newsletter: a row without the field is treated as "on" (every family who joined before this change joined the
-- mailing list). New sign-ups store their own choice from the join form's separate, unticked box.
--
-- Neither writes an admin notice: the live database has no notifications table.
--
-- Both are called only by the portal and unsubscribe Edge Functions (service role); nobody can call them through
-- the API. Run this whole file in the SQL Editor once; running it again is harmless.

create or replace function public.unsubscribe_newsletter(target_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  sub_email text;
begin
  select data->>'email' into sub_email from subscribers
    where id = target_id and coalesce(data->>'status', '') = 'published' and coalesce(data->>'newsletter', 'true') <> 'false';
  if sub_email is null then
    return;
  end if;

  update subscribers
    set data = data || jsonb_build_object('newsletter', false, 'newsletterOffAt', now(), 'updatedAt', now())
    where id = target_id;

end;
$$;
revoke execute on function public.unsubscribe_newsletter(text) from public, anon, authenticated;

create or replace function public.delete_family_account(target_id text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  sub_email text;
  v_hash text;
begin
  select lower(trim(data->>'email')) into sub_email from subscribers where id = target_id;
  if not found then
    return false;
  end if;
  sub_email := coalesce(sub_email, '');
  v_hash := encode(sha256(convert_to(sub_email, 'UTF8')), 'hex');

  -- sign-ins first: a session used mid-delete would otherwise write member_activity again
  delete from portal_sessions where subscriber_id = target_id;
  delete from portal_tokens where subscriber_id = target_id or email_hash in (v_hash, 'code:' || v_hash);
  delete from tv_links where paired_by = target_id;

  if sub_email <> '' then
    delete from card_requests where lower(data->>'email') = sub_email;
    delete from kiosk_email_sends where hash = encode(sha256(convert_to('kiosk|' || sub_email, 'UTF8')), 'hex');
    delete from support_tickets where lower(coalesce(data->>'email', '')) = sub_email;
  end if;

  -- the cascades take every child and everything saved for the family
  delete from subscribers where id = target_id;

  return true;
end;
$$;
revoke execute on function public.delete_family_account(text) from public, anon, authenticated;

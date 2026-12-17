-- Chike's Creative Space - game kiosks on restaurant tablets (owner, 2026-12-17;
-- spec docs/superpowers/specs/2026-12-17-game-kiosk-design.md).
--
--   kiosks             one row per restaurant: { name, code, on, show: "all"|"free", createdAt, sharedLog: [{ to, by, at }] },
--                      id "kiosk-<code>". Admins add and change them (Admin -> Kiosks); the kiosk Edge Function reads
--                      them with the service role.
--   kiosk_events       what happened on a kiosk: a play (a free game or book opened), a QR scan (someone landed on the
--                      site from a kiosk's QR code) or an email sent. Written only by the kiosk function.
--   kiosk_email_sends  the email limits. Only a SHA-256 of each address is kept, never the address.
--   kiosk_counts()     per kiosk, per kind (and type), the last 30 days and all time. Admins only.
--
-- Run once in the SQL Editor AFTER the site push (deploy order: site, this file, then the kiosk function). Safe to run
-- again.

create table if not exists kiosks (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table kiosks enable row level security;
revoke all on kiosks from public, anon;
grant select, insert, update, delete on kiosks to authenticated;
drop policy if exists "admin select" on kiosks;
create policy "admin select" on kiosks for select to authenticated using (is_active_admin());
drop policy if exists "admin insert" on kiosks;
create policy "admin insert" on kiosks for insert to authenticated with check (is_active_admin());
drop policy if exists "admin update" on kiosks;
create policy "admin update" on kiosks for update to authenticated using (is_active_admin()) with check (is_active_admin());
drop policy if exists "admin delete" on kiosks;
create policy "admin delete" on kiosks for delete to authenticated using (is_active_admin());

create table if not exists kiosk_events (
  id bigserial primary key,
  code text not null,
  kind text not null check (kind in ('play', 'qr', 'email')),
  type text,
  item text,
  at timestamptz not null default now()
);
create index if not exists kiosk_events_code_at on kiosk_events (code, at);
alter table kiosk_events enable row level security;
revoke all on kiosk_events from public, anon, authenticated;
grant select on kiosk_events to authenticated;
drop policy if exists "admin read" on kiosk_events;
create policy "admin read" on kiosk_events for select to authenticated using (is_active_admin());

create table if not exists kiosk_email_sends (
  id bigserial primary key,
  hash text not null,
  what text not null,
  item text,
  code text not null,
  at timestamptz not null default now()
);
create index if not exists kiosk_email_sends_hash_at on kiosk_email_sends (hash, at);
create index if not exists kiosk_email_sends_code_at on kiosk_email_sends (code, at);
alter table kiosk_email_sends enable row level security;
revoke all on kiosk_email_sends from public, anon, authenticated;

create or replace function kiosk_counts()
returns table (code text, kind text, type text, last30 bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_active_admin() then raise exception 'admins only'; end if;
  return query
    select e.code, e.kind, e.type,
           count(*) filter (where e.at > now() - interval '30 days'),
           count(*)
    from kiosk_events e
    group by e.code, e.kind, e.type;
end $$;
revoke all on function kiosk_counts() from public, anon;
grant execute on function kiosk_counts() to authenticated;

-- so Admin -> Kiosks updates when another admin changes a kiosk
do $$ begin
  alter publication supabase_realtime add table kiosks;
exception when duplicate_object then null; end $$;

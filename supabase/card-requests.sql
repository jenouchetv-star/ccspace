-- Chike's Creative Space - card_requests (owner, 2026-12-03: the admins' business cards)
--
-- One row per "Send me the card" on /card/<slug>: { email, card: "jeno" | "leeandria", news: bool, at, ip (a hash) }.
-- Written only by the send-card Edge Function (service role); read and deleted only by an active admin
-- (Admin -> Card requests, db.list("cardRequests") in index.html). Run once in the SQL Editor.

create table if not exists card_requests (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table card_requests enable row level security;
revoke all on card_requests from public, anon;
grant select, delete on card_requests to authenticated;
drop policy if exists "admin read" on card_requests;
create policy "admin read" on card_requests for select to authenticated using (is_active_admin());
drop policy if exists "admin delete" on card_requests;
create policy "admin delete" on card_requests for delete to authenticated using (is_active_admin());

-- so the admin list updates as requests come in
do $$ begin
  alter publication supabase_realtime add table card_requests;
exception when duplicate_object then null; end $$;

-- Draft article share links (owner, 2026-12-10).
--
-- An admin can let someone who is not an admin read one draft article at
-- /preview/<article id>, after typing a PIN. The PIN stops working after a
-- set number of successful openings (5 by default), and after 50 wrong
-- guesses. Applied as migration "article_share_links".
--
-- 1. Drafts were readable by anyone through the API ("public read" was
--    `true`), so a PIN on the page alone would have locked nothing. Now only
--    published articles are public; admins still read everything.
-- 2. article_shares holds one PIN per article, stored as a bcrypt hash. Only
--    admins can see the row (never the hash) or remove it.
-- 3. article_share_set (admins only) sets or replaces the PIN and starts the
--    count again. article_preview (anyone) checks the PIN, counts one use and
--    returns the article. It is rate limited per address (10 tries in 10 minutes).

-- (Two policies, not one: the anon role may not run is_active_admin(), so a single
-- policy that calls it hid every article from visitors. Migration "article_share_links_anon_policy_fix".)
drop policy if exists "public read" on public.articles;
create policy "public read" on public.articles for select to anon
  using ((data ->> 'status') = 'published');
drop policy if exists "signed-in read" on public.articles;
create policy "signed-in read" on public.articles for select to authenticated
  using ((data ->> 'status') = 'published' or public.is_active_admin());

create table if not exists public.article_shares (
  article_id text primary key references public.articles(id) on delete cascade,
  pin_hash   text not null,
  uses       int  not null default 0,
  max_uses   int  not null default 5 check (max_uses between 1 and 100),
  fails      int  not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.article_shares enable row level security;
revoke all on public.article_shares from anon, authenticated;
grant select (article_id, uses, max_uses, fails, created_at, updated_at) on public.article_shares to authenticated;
grant delete on public.article_shares to authenticated;
drop policy if exists "admin read" on public.article_shares;
create policy "admin read" on public.article_shares for select to authenticated using (public.is_active_admin());
drop policy if exists "admin delete" on public.article_shares;
create policy "admin delete" on public.article_shares for delete to authenticated using (public.is_active_admin());

create or replace function public.article_share_set(p_id text, p_pin text, p_max int default 5)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pin text := upper(btrim(coalesce(p_pin, '')));
  m int := coalesce(p_max, 5);
begin
  if not public.is_active_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(pin) < 4 or length(pin) > 32 then raise exception 'The PIN needs 4 to 32 letters or numbers.'; end if;
  if m < 1 or m > 100 then raise exception 'Uses must be between 1 and 100.'; end if;
  if not exists (select 1 from public.articles where id = p_id) then raise exception 'No article with that id.'; end if;
  insert into public.article_shares as s (article_id, pin_hash, uses, max_uses, fails, updated_at)
    values (p_id, extensions.crypt(pin, extensions.gen_salt('bf', 8)), 0, m, 0, now())
  on conflict (article_id) do update
    set pin_hash = excluded.pin_hash, uses = 0, max_uses = excluded.max_uses, fails = 0, updated_at = now();
  return jsonb_build_object('uses', 0, 'max', m);
end $$;

create or replace function public.article_preview(p_id text, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.article_shares;
  a jsonb;
  ip text := coalesce(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1), '');
begin
  if not public.rate_take('article-preview', ip, 10, 600) then return jsonb_build_object('error', 'slow'); end if;
  select * into s from public.article_shares where article_id = p_id for update;
  if not found then return jsonb_build_object('error', 'closed'); end if;
  if s.uses >= s.max_uses or s.fails >= 50 then return jsonb_build_object('error', 'used_up'); end if;
  if s.pin_hash <> extensions.crypt(upper(btrim(coalesce(p_pin, ''))), s.pin_hash) then
    update public.article_shares set fails = fails + 1 where article_id = p_id;
    return jsonb_build_object('error', 'wrong_pin');
  end if;
  select data into a from public.articles where id = p_id;
  if a is null then return jsonb_build_object('error', 'closed'); end if;
  update public.article_shares set uses = uses + 1, updated_at = now() where article_id = p_id;
  return jsonb_build_object('article', a || jsonb_build_object('id', p_id), 'left', s.max_uses - s.uses - 1);
end $$;

revoke all on function public.article_share_set(text, text, int) from public, anon;
grant execute on function public.article_share_set(text, text, int) to authenticated;
revoke all on function public.article_preview(text, text) from public;
grant execute on function public.article_preview(text, text) to anon, authenticated;

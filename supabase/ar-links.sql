-- Chike's Creative Space - Float the Board (owner, 2026-11-30; docs/superpowers/specs/2026-11-30-float-the-board-design.md):
-- a child's link code for the AR page, the once-only session summaries, and how long a child spent on each idea.
--
-- ar_links     a child's code for /ar/float-the-board/?k=<code>, made by kid-progress's ar_link with the family's
--              session. Only the SHA-256 of the 128-bit code is kept. It is write-only: it can add this activity's
--              summary for that child (ar_summary) and show the start card's first name (ar_link_info), nothing more.
--              It lasts 7 days, and a new one for the same child and activity replaces the old.
-- ar_sessions  one row per summary sent (its session id), so the same session is never counted twice.
-- child_game_answers.seconds  how long the child took on an idea (0 to 3600), shown on the parent report as
--              "about N minutes".
--
-- The kid-progress Edge Function reads and writes these with the service role. They are closed to the browser roles:
-- row level security on, no policies, and no grants. Everything goes with the child (and so with the member).
-- Needs: subscribers, children (supabase/kid-progress.sql), child_game_answers (supabase/game-answers.sql).
-- Safe to run again. Apply at the owner's push, together with the kid-progress deploy.

create table if not exists public.ar_links (
  code_hash text primary key check (char_length(code_hash) = 64),
  subscriber_id text not null references public.subscribers(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  activity text not null check (activity in ('float-the-board')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists ar_links_child_idx on public.ar_links (child_id, activity);
alter table public.ar_links enable row level security;
revoke all on table public.ar_links from public, anon, authenticated;

create table if not exists public.ar_sessions (
  session_id text primary key check (char_length(session_id) between 16 and 64),
  child_id uuid references public.children(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.ar_sessions enable row level security;
revoke all on table public.ar_sessions from public, anon, authenticated;

alter table public.child_game_answers add column if not exists seconds integer check (seconds between 0 and 3600);

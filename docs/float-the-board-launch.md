# Float the Board: launch checklist (for the owner's push)

Built on branch `sound-space` (plan `docs/superpowers/plans/2026-11-30-float-the-board.md`, ledger beside it). Nothing
below was run during the build: no SQL, no deploy, no rows. Do these in this order, at the push.

## 1. Database: apply `supabase/ar-links.sql`

Run the whole file once in the Supabase SQL editor (it is safe to run again). It adds:

- `ar_links`: a child's link code, kept only as its SHA-256, 7 days, one per child for this activity.
- `ar_sessions`: one row per summary, so a session is never counted twice.
- `child_game_answers.seconds`: how long each idea took (0 to 3600).

All three are service-role only (row level security on, no policies, no grants). Needs `kid-progress.sql`,
`game-answers.sql` (and `progress-days.sql` for hints, tries and skill) already applied.

## 2. Deploy the `kid-progress` Edge Function

Deploy `supabase/functions/kid-progress/index.ts` with verify_jwt off, as before. It adds `ar_link`, `ar_link_info`
and `ar_summary`, and the report's answer rows now carry `sec` (seconds). Apply step 1 first: until then a summary
still saves without its seconds, and a link code can't be made.

## 3. Insert the activity row

```sql
insert into activities (id, data) values ('act-float-the-board', jsonb_build_object(
  'id', 'act-float-the-board', 'slug', 'float-the-board',
  'title', 'Float the Board',
  'summary', 'A little circuit board floats over your table. Tap its parts to find out what they do, then build a path for electricity and light up its LED.',
  'type', 'computer', 'ar', 'float-the-board', 'device', 'phones', 'character', 'chike',
  'ageMin', 5, 'ageMax', 11, 'timeMinutes', 6, 'difficulty', 'easy', 'setting', 'indoor', 'adultSupport', 'nearby',
  'status', 'published', 'createdAt', now()::text, 'updatedAt', now()::text
)) on conflict (id) do nothing;
```

The page is `/activity/act-float-the-board` (Create > Digital Activities). It is free for everyone (no lock).

## 4. Bump the service worker

In `sw.js`, bump `CACHE_VERSION` (it is `ccs-v319` as built). The AR page's files are kept by the worker after the
first visit (`CACHE_AR`), and a bump is what makes phones fetch the new copies.

## 5. Push

Push the branch as usual. The site serves `/ar/float-the-board/` (the AR page) and `/ar/float-the-board/card.html`
(the printable card) straight from the repo; `ar/` is listed as a public folder.

## 6. Owner's device test (before telling families)

On a real **older iPhone** and a **low-end Android phone or a Chromebook**:

- [ ] Plain code (print the card from the activity page): plays as a guest, finish says "Played as a guest. Nothing is saved."
- [ ] The grown-up check shows before the phone asks for the camera; "Play without the camera" skips it.
- [ ] I have the card: the board floats over the printed card and over the card shown big on another screen.
- [ ] Android with ARCore: Put it on the table places the board on a tap.
- [ ] See it in your room opens the phone's own AR viewer.
- [ ] Say no to the camera: the page goes to the no-camera activity with one calm line.
- [ ] A child picked on a signed-in computer: the activity page shows "Scan to play as <name>"; playing from that code
      shows "Hi, <name>!", and the report shows Float the Board (Engineering, about N minutes, the three ideas and the quiz),
      and the activity marked done.
- [ ] Make a new code: the old code no longer saves (the finish says "Played as a guest").
- [ ] From a child's code, start the challenge, then switch to another app: the report shows the ideas reached (the
      summary goes by sendBeacon as plain text with the public key in the address; if the function's gateway refuses
      that, nothing breaks, but mid-challenge sessions won't reach the report: tell the builder).
- [ ] On the iPhone, open the page a second time: the K-1 voice still plays.
- [ ] It feels smooth (about 30 frames a second) and the voice plays at 80%.
- [ ] The 5-minute break card shows after 5 minutes of play.

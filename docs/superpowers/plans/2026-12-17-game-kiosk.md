# Game Kiosk Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A restaurant-tablet kiosk at `/kiosk/<code>` (Games + Books tabs, QR codes, email-me buttons) that restaurants embed in an iframe, plus Admin -> Kiosks with the latest embed code, Share this code, an on/off switch and per-restaurant counts.

**Architecture:** A standalone page `kiosk/index.html` (like `tv/index.html`) with its pure logic in `assets/lib/kiosk.js`; a new Edge Function `supabase/functions/kiosk` (hello / event / email / share) modelled on `send-card`; new tables in `supabase/kiosks.sql`; `_headers` opens only `/kiosk/*` and `/books/reader.html` to framing; index.html gains QR-scan logging and the Admin page.

**Tech Stack:** Plain HTML/JS (no build), Supabase (Postgres + Deno Edge Functions, Resend, Turnstile), Cloudflare Pages `_headers`/`_redirects`, vitest (+ @electric-sql/pglite for SQL behaviour).

**Spec:** `docs/superpowers/specs/2026-12-17-game-kiosk-design.md`

## Global Constraints

- Never push, apply SQL to the live DB, or deploy the function without the owner saying "push". Deploy order: site, then `supabase/kiosks.sql`, then `npx supabase functions deploy kiosk --no-verify-jwt`.
- Commit with explicit file lists (`git commit -- <files>`). Never commit `supabase/functions/portal/**`, `supabase/functions/_shared/portal.ts`, the modified report-client-error / send-newsletter / send-scheduled-newsletters / submit-ticket functions, `test/helpers/fakeSupabase.js`, `test/portalFunction.test.js`, `test/portalShared.test.js`, show-poster assets, `Gemini_Generated_Image_*.jpg`.
- Never send email to subscribers or test with real addresses. The owner presses Share's Send, never Claude.
- Kiosk copy: "free family account", never "subscribers", "mailing list", "donate"; no all-caps headings; no emojis.
- Kiosk look: Plus Jakarta Sans, site palette; Play/primary buttons `#1273B0`; large buttons radius <= 14px (never 999px); no shadows on still items; decelerating motion only; touch targets >= 56px; no synthesized sounds.
- Admin page uses the existing admin classes (`admin-page-title`, `admin-card`, `admin-btn`, `admin-chip`, `admin-meta`).
- Kiosk code format: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 40 chars.
- Site origin for every link and QR: `https://www.chikescreativespace.com`.
- Email limits: same `what`+`item` to the same address once a day; 3 a day per address; 150 a day per kiosk; 300 a day all kiosks; share 20 a day. Store only SHA-256 of addresses.
- Idle reset: 120 s without input, then a 10 s "Still here? Tap anywhere" notice, then reset.
- Tests run with `npx vitest run <file>` (never `node --test`).

## Review Focus

- The email field after a send, a close, or an idle reset: it must be empty, with no address saved anywhere on the tablet (Task 5 test `email field never keeps an address`).
- A kiosk code that is unknown, or switched off in Admin: page shows "Games aren't available on this tablet right now", function ignores events and refuses email (Task 2 + Task 5 tests).
- A free game with a `path` that loads relative files (`games/foo.html` -> `foo/sprite.png`): its sealed copy needs `<base href="/games/">` (Task 4 test `withBase`).
- A QR scan landing page reloaded or shared: the scan is counted once and `k`/`from` leave the address bar (Task 6 test).
- Two quick taps on Send: one request in flight (button disabled), and the server's per-address limit stops a second email (Task 2 + Task 5 tests).

---

### Task 1: Tables and counts (`supabase/kiosks.sql`)

**Files:**
- Create: `supabase/kiosks.sql`
- Test: `test/kioskSql.test.js`

**Interfaces:**
- Produces: tables `kiosks (id text pk, data jsonb, created_at, updated_at)` (data: `{ name, code, on, show: "all"|"free", createdAt, sharedLog: [{to, by, at}] }`, id = `kiosk-<code>`), `kiosk_events (id bigserial pk, code text not null, kind text check in ('play','qr','email'), type text, item text, at timestamptz default now())`, `kiosk_email_sends (id bigserial pk, hash text, what text, item text, code text, at timestamptz default now())`; function `kiosk_counts() returns table(code text, kind text, type text, last30 bigint, total bigint)` (security definer, `if not is_active_admin() then raise exception`).

- [ ] **Step 1: Write the failing test** (`test/kioskSql.test.js`): static checks plus a pglite run.
  - RLS: `kiosks` admin select/insert/update/delete via `is_active_admin()`, anon revoked; `kiosk_events` admin select only; `kiosk_email_sends` no grants to anon/authenticated.
  - `kiosk_events.kind` rejects `'view'`.
  - pglite: create a stub `is_active_admin()` returning true, run the file, insert 3 `play` (2 within 30 days, 1 at now()-interval '40 days') and 1 `qr` for `joes-diner`; `select * from kiosk_counts()` gives `play/game last30=2 total=3` and `qr last30=1 total=1`.
  - Pattern to follow: `test/mfaSqlBehavior.test.js` (pglite) and `supabase/card-requests.sql` (RLS shape, realtime publication for `kiosks`).
- [ ] **Step 2:** `npx vitest run test/kioskSql.test.js` -> FAIL (file missing).
- [ ] **Step 3:** Write `supabase/kiosks.sql` (idempotent: `create table if not exists`, `drop policy if exists`, header comment naming the spec and "run after the site push").
- [ ] **Step 4:** `npx vitest run test/kioskSql.test.js` -> PASS.
- [ ] **Step 5:** Commit `supabase/kiosks.sql test/kioskSql.test.js`.

### Task 2: Edge Function `kiosk`

**Files:**
- Create: `supabase/functions/kiosk/index.ts`
- Test: `test/kioskFunction.test.js`

**Interfaces:**
- Consumes: Task 1 tables.
- Produces (exported from index.ts for tests): `kioskEmailHtml(what: "games"|"books"|"game"|"book", items: Item[], brand: Brand, origin: string): string`, `shareEmailHtml(code: string, note: string, brand: Brand, origin: string): string`, `embedCode(code: string): { iframe: string, link: string, listener: string }` (must equal `KioskLib.embedCode` from Task 4 for the same code), `isKioskCode(s: string): boolean`. Request body `{ action, ... }`; responses `{ ok: true, ... }` or `{ ok: false, error: string }`.
  - `hello {code}` -> `{ ok:true, on:boolean, show:"all"|"free" }` (unknown code -> `on:false`; missing show -> "all").
  - `event {code, kind:"play"|"qr", type?:"game"|"book", item?}` -> `{ ok:true }`; unknown/off code or bad kind -> `{ ok:true, skipped:true }` with no insert; > 120/hour per connection hash -> skipped.
  - `email {code, what, item?, email, turnstile}` -> `{ ok:true }`; errors: `"off"`, `"email"`, `"blocked"`, `"turnstile"`, `"limit"`, `"address"` (no postal address in Brand settings). Items for the email are read server-side from `games` / `stories` (published, the same free/members rule as Task 4's `splitItems`), never from the request.
  - `share {code, to, note?}` -> requires a signed-in active admin (`is_active_admin` rpc with the caller's JWT, as send-card's nudge does); `{ ok:true, sharedLog }`; 20/day.

- [ ] **Step 1: Write the failing test.** Mock the Supabase client in the test file with `vi.mock("jsr:@supabase/supabase-js@2", ...)` (a small in-file fake; do not rely on `test/helpers/fakeSupabase.js`), stub `Deno` and `fetch` (Resend + Turnstile) as `test/notify.test.js` does, then import the function. Tests:
  - `hello` for an `on:false` kiosk returns `on:false`; unknown code returns `on:false`.
  - `event` inserts one `kiosk_events` row for an on kiosk; nothing for an off kiosk or `kind:"view"`.
  - `email` happy path: one Resend call to the typed address, one `email` event, one `kiosk_email_sends` row whose `hash` is 64 hex chars and no column anywhere contains the address.
  - `email` second identical request same day -> `{ ok:false, error:"limit" }`, Resend called once in total.
  - `email` with Turnstile failing -> `"turnstile"`; with empty postal address -> `"address"`.
  - `share` without an admin -> 401-style `{ ok:false }`; as admin -> Resend called with `to` and the HTML contains `embedCode("joes-diner").iframe`.
  - `kioskEmailHtml("games", ...)` contains "free family account", the postal address, the footer sentence "We won't email you again unless you join.", `https://www.chikescreativespace.com/play`, and no "subscriber" / "mailing list".
  - `embedCode("joes-diner").iframe` equals `<iframe src="https://www.chikescreativespace.com/kiosk/joes-diner" title="Chike's Creative Space" width="100%" height="100%" style="border:0" allow="fullscreen; autoplay"></iframe>`.
- [ ] **Step 2:** `npx vitest run test/kioskFunction.test.js` -> FAIL.
- [ ] **Step 3:** Implement, copying send-card's CORS, `esc`, `sha256Hex`, `clientIp`, Turnstile check (action `kiosk_email`), blocked-sender check and Brand settings read. Email shell = send-card's card shell (logo header, postal footer). Footer: "You got this email because you asked for it on a Chike's Creative Space tablet. We won't email you again unless you join." Header comment documents deploy command and secrets.
- [ ] **Step 4:** `npx vitest run test/kioskFunction.test.js` -> PASS.
- [ ] **Step 5:** Commit `supabase/functions/kiosk/index.ts test/kioskFunction.test.js`.

### Task 3: Framing, routing, offline worker

**Files:**
- Modify: `_headers`, `_redirects`, `sw.js:211-216`
- Test: `test/headers.test.js` (extend), `test/kioskRouting.test.js`

**Interfaces:**
- Produces: `/kiosk/<code>` serves `kiosk/index.html`; `/kiosk/*` and `/books/reader.html` frameable by any https site.

- [ ] **Step 1: Write the failing tests.**
  - headers: a `/kiosk/*` block and a `/books/reader.html` block, each with `! X-Frame-Options`, `! Content-Security-Policy`, and `Content-Security-Policy: frame-ancestors https:; object-src 'none'; base-uri 'self'`; both blocks come after `/*`. The `/*` block still has `SAMEORIGIN` and `frame-ancestors 'self'`. Update the existing "no wildcard frame-ancestors" test to check only the `/*` block, and assert no `frame-ancestors` anywhere contains `*`.
  - redirects: `/kiosk/*  /kiosk/index.html  200` appears before `/*    /index.html   200`.
  - sw.js: the standalone-pages regex includes `kiosk`.
- [ ] **Step 2:** Run both files -> FAIL.
- [ ] **Step 3:** Edit the three files (comment each block with the owner date and why: the kiosk sits inside a restaurant's app and the reader inside the kiosk; browsers check every frame above).
- [ ] **Step 4:** `npx vitest run test/headers.test.js test/kioskRouting.test.js` -> PASS.
- [ ] **Step 5:** Commit `_headers _redirects sw.js test/headers.test.js test/kioskRouting.test.js`.

### Task 4: Kiosk pure library (`assets/lib/kiosk.js`)

**Files:**
- Create: `assets/lib/kiosk.js` (a classic script that sets `window.KioskLib`; the pure part between `/* BEGIN pure */` and `/* END pure */`, as `assets/lib/business-card.js` does)
- Test: `test/kioskLib.test.js`

**Interfaces:**
- Produces `window.KioskLib` with:
  - `SITE = "https://www.chikescreativespace.com"`
  - `codeFromName(name: string): string` ("Joe's Diner!" -> "joes-diner"; max 40; "" for no letters/numbers)
  - `isCode(s: string): boolean` (Global Constraints regex)
  - `embedCode(code): { iframe, link, listener }` (same strings as Task 2's `embedCode`; `link` = `${SITE}/kiosk/<code>`; `listener` = a 4-line `window.addEventListener("message", ...)` that checks `e.origin === SITE && e.data && e.data.ccsKiosk === "close"` with a `/* close the games window here */` body)
  - `splitItems(games: Row[], stories: Row[], firstIds: string[]): { games: Item[], books: Item[] }` where `Item = { id, title, cover: {src, focus}, players?, free: boolean, kind: "game"|"book", path?, hasFile? }`. Games: published && interactive; free = `kind !== "members" && (path || hasFile)`; drop games whose `note` or `tags` mention a camera (`/camera|webcam/i`). Books: published; free = `kind !== "members" && Array.isArray(pages) && pages.length > 0`; members books kept with `free:false`; non-members without pages dropped. Games sorted by `playOrderFirst(firstIds)` (copy `playOrder` from index.html:14874 exactly); books by `order` number then title.
  - `qrLink(tab: "games"|"books", code, itemId?: string): string` -> `${SITE}/play?k=<code>&from=qr`, `${SITE}/play/<id>?k=..&from=qr`, `${SITE}/stories?k=..&from=qr`, `${SITE}/stories/<id>?k=..&from=qr`
  - `withBase(html: string, path: string): string` inserts `<base href="/<dir of path>/">` right after `<head>` (or at the start if no head); for a stored (`hasFile`) game, `path` is `""` and the base is `/`.
  - `readerUrl(id): string` -> `/books/reader.html?story=<encoded id>&kiosk=1`
  - `idle({ now, last, warnAt:120000, resetAt:130000 }): "active"|"warn"|"reset"`

- `visibleItems(items: Item[], show: "all"|"free"): Item[]` (show "free" keeps only `free:true`)

- [ ] **Step 1: Write the failing test** covering each function with the values above, plus: `splitItems` keeps `story-how-computers-see` (`kind:"members"`, no pages) as `free:false`; drops a draft; puts a `badge:"New"` game first; a members game is `free:false`.
- [ ] **Step 2:** `npx vitest run test/kioskLib.test.js` -> FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** -> PASS, and add an assertion in `test/kioskFunction.test.js` that Task 2's `embedCode("joes-diner")` deep-equals `KioskLib.embedCode("joes-diner")`; run both -> PASS.
- [ ] **Step 5:** Commit `assets/lib/kiosk.js test/kioskLib.test.js test/kioskFunction.test.js`.

### Task 5: The kiosk page (`kiosk/index.html`) and reader kiosk mode

**Files:**
- Create: `kiosk/index.html`
- Modify: `books/reader.html:960-995` (kiosk mode)
- Test: `test/kioskPage.test.js`

**Interfaces:**
- Consumes: `KioskLib` (Task 4), function actions `hello`, `event`, `email` (Task 2), the vendored QR library `/assets/vendor/qrcode-generator/1.4.4/qrcode.js`, Turnstile site key (same constant as index.html `TURNSTILE_SITEKEY`), anon REST for `games`, `stories`, and the `pages` row behind `slotText("templates/game","firstGames")`.
- Produces: messages to the parent `{ ccsKiosk: "close" }`; the reader, when `kiosk=1`, renders no Episode card on its end page.

Page structure (ids the test pins): `#top` (logo, `#tabGames`, `#tabBooks` as `role="tab"`, `#back` hidden unless `window.parent !== window`), `#grid`, `#side` (`#qr`, `#emailAll`), `#sheet` (family-account sheet: cover, "Free with a family account", `#sheetQr`, `#sendOne`), `#mail` (email sheet: `#mailTitle`, `#mailInput`, Turnstile box, `#mailSend`, `#mailNote`), `#stage` (game/reader frame + Close), `#still` ("Still here? Tap anywhere"), `#off` ("Games aren't available on this tablet right now").

- [ ] **Step 1: Write the failing test** (static source checks + `KioskLib` already covered):
  - `#mailInput` has `type="email"`, `autocomplete="off"`, `autocapitalize="off"`, `spellcheck="false"`; no `<form` in the page; the script sets a fresh random `name` each open; `clearMail()` sets `value=""` and is called from send success, close, and `resetKiosk()` (test `email field never keeps an address`).
  - The page never calls `localStorage.setItem`, `sessionStorage`, or `document.cookie =`.
  - The game frame uses `sandbox="allow-scripts allow-popups"` and `srcdoc`; the reader frame uses `sandbox="allow-scripts allow-same-origin"` and `KioskLib.readerUrl`; neither has `allow-top-navigation`.
  - Never reads `portal_game_files`.
  - `#mailSend` is disabled while a request is in flight.
  - `resetKiosk()` closes stage/sheets, clears saves map, selects Games, scrolls to top; idle uses `KioskLib.idle` with 120000/130000.
  - Copy: contains "Back to menu", "Email me these games", "Email me these books", "Send me this game", "Send me this book", "Grown-ups: we'll email you a link. We won't add you to any list.", "Sent! Check your email."; contains none of "subscriber", "mailing list", emoji ranges.
  - Styles: `#1273B0` on primary buttons; no `border-radius:999px` on buttons; no `text-transform:uppercase` on h1-h3.
  - Off screen text "Games aren't available on this tablet right now".
  - Reader: with `kiosk=1` in the URL the more-page builder skips the `Episode` card (assert the guard `KIOSK` around the `vid ?` card).
  - Handles `ccsOpen` from the reader frame: `/play/<id>` and `/stories/<id>` open in the kiosk (free) or the family-account sheet; any other href is ignored.
  - Logs `event` `play` with `type` game/book when a free item opens.
- [ ] **Step 2:** `npx vitest run test/kioskPage.test.js` -> FAIL.
- [ ] **Step 3:** Build the page. Free games: fetch `path` HTML (or `game_files` row for `hasFile`), `KioskLib.withBase`, run in the sealed frame; add the `/tv` save bridge with an in-memory `Map` instead of localStorage. Heartbeat: the kiosk counts `pointerdown`/`keydown` on its own document plus `message` events from the stage frame (`{ ccsActive: true }` is not required; any message from the stage frame counts). Turnstile loads from `https://challenges.cloudflare.com/turnstile/v0/api.js`; if it fails to load, hide `#emailAll`, `#sendOne` and keep the QR codes. Reader: add `const KIOSK = new URLSearchParams(location.search).get('kiosk') === '1';` and skip the video card when set.
- [ ] **Step 4:** `npx vitest run test/kioskPage.test.js test/bookMoreCards.test.js test/headers.test.js` -> PASS.
- [ ] **Step 5:** Commit `kiosk/index.html books/reader.html test/kioskPage.test.js`.

### Task 6: index.html — QR-scan logging and Admin -> Kiosks

**Files:**
- Modify: `index.html` (COLLECTION_TABLE / ADMIN_ONLY_COLLECTIONS ~6885-6917; admin nav ~10864; admin section switch ~29658; data-act handlers ~36217; startup routing for the QR params)
- Test: `test/kioskAdmin.test.js`

**Interfaces:**
- Consumes: `kiosks` table (Task 1, collection key `kiosks`), `kiosk_counts()` rpc, function actions `event` and `share` (Task 2), `KioskLib.codeFromName` / `isCode` / `embedCode` (Task 4, load `assets/lib/kiosk.js` with a `<script defer>`).
- Produces: `adminKiosks(): string`, `logKioskScan(): void` (runs once at boot), data-acts `kiosk-add`, `kiosk-toggle`, `kiosk-copy`, `kiosk-share`, `kiosk-share-yes`.

- [ ] **Step 1: Write the failing test** (static, like `test/businessCard.test.js`, plus `new Function` extraction of `logKioskScan`'s pure helper `kioskScanParams(search: string): { code, rest } | null`):
  - `kiosks` is in `ADMIN_ONLY_COLLECTIONS`; nav has `{ hash:"#/admin/kiosks", label:"Kiosks", icon:"tablet", col:"kiosks" }` right after Card requests; section `"kiosks"` renders `adminKiosks()`.
  - `kioskScanParams("?k=joes-diner&from=qr&x=1")` -> `{ code:"joes-diner", rest:"?x=1" }`; `kioskScanParams("?k=joes-diner")` -> null; bad code -> null. `logKioskScan` calls `history.replaceState` with `rest` and invokes `kiosk` `{ action:"event", code, kind:"qr", item: location.pathname }` once.
  - Admin page text: "Kiosks", "Add a restaurant", "Copy", "Share this code", "Plays", "QR scans", "Emails", "Last 30 days", "All time"; uses `sb.rpc("kiosk_counts")`; the share modal's final button is "Yes, send it" (owner presses it) and calls `sb.functions.invoke("kiosk", { body: { action:"share", ... } })`.
  - Embed box text comes from `KioskLib.embedCode(code)` (no second hard-coded iframe string in index.html).
- [ ] **Step 2:** `npx vitest run test/kioskAdmin.test.js` -> FAIL.
- [ ] **Step 3:** Implement ("Add a restaurant" asks for the name, fills a code from `codeFromName`, lets the owner edit it, refuses a taken or invalid code), following `adminCardRequests` / `confirmCardEmail` / `sendCardEmail` (index.html ~27191-27285) for layout, modal and invoke error handling. New kiosk rows: `db.add("kiosks", { id:"kiosk-"+code, name, code, on:true, sharedLog:[] })`; switch: `db.update("kiosks", id, { on })`; "Show" toggle (data-act `kiosk-show`, labels "All games" / "Free games only"): `db.update("kiosks", id, { show })`. Copy uses `navigator.clipboard.writeText` with a toast "Copied".
- [ ] **Step 4:** `npx vitest run test/kioskAdmin.test.js` -> PASS, then the full suite `npx vitest run` -> no new failures versus before Task 1 (record the baseline failure count first).
- [ ] **Step 5:** Commit `index.html test/kioskAdmin.test.js`.

### Task 7: Look and behaviour check in the browser

**Files:** none new (fixes go to the owning task's files).

- [ ] **Step 1:** `preview_start` `creative-space`; open `http://localhost:4321/kiosk/test-kiosk` in a new tab at 1280x800 and at 800x1280. Before the function is deployed `hello` fails: the page must show the off screen, then (temporarily, in the console only) force `on` to check the grid, tabs, family-account sheet, email sheet (type nothing real; check the field empties on close), idle notice (shorten timers via console), and a free book in the reader. Free games' sealed frames can't load arcade scripts on localhost: note which, test on www after the push.
- [ ] **Step 2:** Admin -> Kiosks on localhost (owner's admin session; never `localStorage.clear()`): page renders, embed box shows, Copy works. Do not add rows to the live DB before the push; do not press Share's Send.
- [ ] **Step 3:** Screenshots of the kiosk home (landscape), a family-account sheet and Admin -> Kiosks for the owner; close the tabs and reset the viewport.
- [ ] **Step 4:** Commit any fixes with their task's files.

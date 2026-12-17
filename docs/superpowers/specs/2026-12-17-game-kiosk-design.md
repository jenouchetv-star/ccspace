# Game kiosk (restaurant tablets) — design

Owner request, 2026-12-17: "I need to create a CCS game widget that would allow me to embed the chikecreativespace
games into a touchscreen kiosk. The widget would allow users to play a game at a restaurant menu tablet. When the user
hits the game button on the tablet, it will launch the CSS game widget. All games will be free and accessible through
the widget. There will be a QR code for the user to scan and get all of the games to their mobile device which would be
the official games page. The widget would also have a "Email me these games" which would send an email about our games
and information about CCS. add the game widget embedd code in the admin portal where I can grab the latest code.
include a share this code feature so that I can email it to the developer who will embedd the widget."

Follow-ups: "show all of the game but if the user taps on the free account game, then show the qr code for them to sign
up for the account with their phone or a send me this game option and they can email the game to themselves. make sure
that their email address doesn't get saved to the form field so that another patron won't see it." Success is measured
by "plays, QR scans, and emails". Approach: "go with the embed box". Then: "the widget should have tabs for books, and
videos as well." Then: "don't include the videos". So: Games and Books tabs.

## Intent

Families are signing up but not visiting (owner, earlier this month). A restaurant tablet puts the games in front of
kids who are already sitting down and waiting, and the QR code and emails carry the family from the table to the real
site and a free family account. The kiosk is a door to the site, not a second site.

## Goals

- A restaurant's developer pastes one embed box (iframe) into their menu app; their own "Games" button opens it.
- Two tabs: Games and Books. Each shows everything published there, in the same order as that site page (Play,
  Books).
  - Free items open on the tablet: games play, books open in the reader (with Read to me).
  - Family-account items (games and books marked `kind: "members"`) show a sheet instead: a QR code to that item's page
    on chikescreativespace.com (where the family can make a free family account), and "Send me this game" / "Send me
    this book" (email a link to it).
- Every tab offers a QR code to that tab's site page and "Email me these games" / "Email me these books".
- Admin -> Kiosks: one entry per restaurant, with a "Show: All games / Free games only" toggle (owner: "make sure to add
a toggle from all games to free games only"; with Free games only that tablet hides family-account games and books), its always-current embed code with Copy, "Share this code" (email the
  code to the restaurant's developer), an on/off switch, and counts of plays, QR scans and emails per restaurant.

## Non-goals

- Counting sign-ups per restaurant (the owner chose plays, scans and emails only).
- Restaurant logos or names shown on the kiosk.
- Any charge or paid tier.
- Videos (owner: "don't include the videos"). No YouTube on the kiosk.
- A ready-made "Games" button script (option B) or a plain link-out (option C) as the main path.

## Anti-goals (a failure even if it works)

- A family-account game or book reaching the kiosk. The kiosk never reads portal_game_files or members-only book content.
- A patron seeing another patron's email address: in the field, in browser autofill, or saved anywhere on the tablet.
- Anyone being signed up for news or a family account by these emails.
- The rest of the site becoming frameable by other websites (only the kiosk page and the book reader are opened).
- Emailing current subscribers. These emails go only to the address typed on the kiosk, or (Share) to the address the
  owner types. Nothing is ever sent to the mailing list.

## Approaches considered

- **A. Embed box (chosen).** `<iframe src="https://www.chikescreativespace.com/kiosk/<code>">`. The restaurant's own
  button opens it; our "Back to menu" posts a message to their app. Only the kiosk page is opened to framing.
- B. Script tag that draws our own button and overlay. Our design lands in their menu; some menu platforms refuse
  outside scripts; needs the same framing opening as A.
- C. Plain link. No header changes, but the tablet leaves the menu app and some locked tablets won't open it.
  Kept only as the fallback line in the shared code.


## How it works

### Kiosk page: `/kiosk/<code>`

- A standalone page, `kiosk/index.html`, like `tv/index.html`: its own small HTML, CSS and script, not the full
  index.html app (no service worker, no sign-in). `_redirects` gets `/kiosk/*  /kiosk/index.html  200` above the
  catch-all.
- Look: the public .com site for kids (Plus Jakarta Sans, the site palette, covers as on the site's cards). Landscape
  tablet first, works in portrait. Touch targets at least 56px. Site rules apply: Play buttons blue #1273B0, large
  buttons rounded rect at most 14px radius, no all-caps headings, no shadows on still items, no emojis, decelerating
  motion, no synthesized sounds, "free family account" wording, never "subscribers" or "mailing list".
- It reads the code from the URL and asks the `kiosk` Edge Function (action `hello`) whether it is on. Unknown or off:
  a calm screen "Games aren't available on this tablet right now" with Back to menu.
- Content comes from the same published data the site reads (anon REST):
  - Games: `games` rows that are published and interactive. Free = `kind` is not `members` and the game has a `path`
    or `hasFile`. Family-account = `kind: "members"`. Games that need a camera are left off the kiosk (the builder
    finds them from the data and lists them for the owner).
  - Books: `stories` rows that are published. Free = `kind` is not `members` and the row has `pages`.
    Family-account = `kind: "members"` (today only How Computers See, whose pages are not in the public data).
  - Each tab uses its site page's order, "New" first as on the Play page. The Top 5 strip, grade picker, search and
    filters are not shown.

Layout:
- Top bar: logo; tabs Games / Books (Games selected when the kiosk opens and after every reset); "Back to menu"
  (shown only when framed; posts `{ ccsKiosk: "close" }` to the parent window).
- The tab's grid of cards: cover, title, and for games the players. Family-account games and books carry the site's
  "Free account" badge.
- A side panel (bottom strip in portrait) for the current tab: "Take it home" QR code to that tab's site page
  (`/play` or `/stories`, with `?k=<code>&from=qr`) and "Email me these games" / "Email me these books".

Opening things:
- **Free game:** full screen inside the kiosk, sealed the way `/tv` runs games (HTML fetched, run in a `srcdoc` iframe
  with `sandbox="allow-scripts allow-popups"` and `<base href="/">`). Games with a `path` are fetched from it; games
  with `hasFile` come from `game_files`. Builder: test every free game sealed in the kiosk on www (the localhost
  sealed frame can't load arcade scripts). A free game that can't run sealed is treated like a family-account game
  and listed for the owner.
- **Free book:** the site's book reader at `/books/reader.html?story=<id>&kiosk=1`, full screen, with Read to me. Its
  frame is `sandbox="allow-scripts allow-same-origin"` (the reader needs its same-site fetches and narration). The new
  `kiosk=1` mode in the reader:
  - The end page's "You may also like" drops its video card. Its book and game cards no longer navigate the top window;
    they post `{ ccsOpen: href }` (the reader already does this for its parent) and the kiosk opens that book or game
    itself, or the family-account sheet.
  - Nothing is saved on the tablet (no place-keeping in localStorage).
  - The kiosk ignores the reader's `ccs-book` and quiz messages: a shared tablet has no child and no progress report.
- **Family-account game or book:** a sheet with the cover, "Free with a family account", a QR code to that item's
  page (`/play/<id>` or `/stories/<id>`, with `?k=<code>&from=qr`), and "Send me this game" / "Send me this book".
- Game saves: the `/tv` save bridge, kept in memory only and wiped at every reset, so one family's progress never
  carries to the next.

### Email forms

- One sheet, four wordings: "Email me these games / books" (the tab) and "Send me this game / book" (one
  family-account item). Copy speaks to the grown-up: "Grown-ups: we'll email you a link. We won't add you to any list."
- The field: `type="email"`, `autocomplete="off"`, a new random `name` each time the sheet opens, no `<form>` submit
  (sent with fetch, so the browser has no form history to save), `autocapitalize="off"`, `spellcheck="false"`. It is
  emptied on send, on close and on reset. Nothing is written to localStorage, sessionStorage or cookies.
- Cloudflare Turnstile (managed, as the business-card page uses; action `kiosk_email`) before sending. Builder: test it
  inside a real cross-site frame. If Turnstile can't load there, the email buttons hide and the QR codes stay.
- After sending: "Sent! Check your email." for 4 seconds, then the sheet closes.

### Idle reset

After 2 minutes with no touch, a "Still here? Tap anywhere" notice shows for 10 seconds; then the kiosk closes any game,
book and sheet, clears fields and in-memory saves, returns to the Games tab and scrolls to the top. Touches
inside a sealed game or the reader count (both post a small heartbeat message on input).

### What gets counted

Every count is per kiosk code.
- **Plays:** a free game opened or a free book opened (action `event`, kind `play`, with `type` game/book and the
  item id).
- **QR scans:** every QR link carries `k=<code>&from=qr`. When index.html loads with both, it logs one `qr` event (with
  the page it landed on) and removes the two params from the address bar.
- **Emails:** logged by the function when one is sent (`email`, with what was sent).

### `kiosk` Edge Function (new, deployed with `--no-verify-jwt`)

Built like `send-card` (same Resend secrets, Turnstile secret, Brand settings postal-address rule, CORS).

- `hello {code}` -> `{ ok, on }`.
- `event {code, kind: "play"|"qr", type?, item?}` -> one row in `kiosk_events`. Unknown or off codes are ignored.
  At most 120 an hour per connection.
- `email {code, what: "games"|"books"|"game"|"book", item?, email, turnstile}` -> sends, logs an `email`
  event. Guards in order: known code that is on, real-looking email, not a blocked sender, Turnstile, then limits:
  the same email to the same address once a day, 3 a day per address in all, 150 a day per kiosk, 300 a day for all
  kiosks together (its own count, separate from send-card's). Refuses while Brand settings has no postal address.
  Stores only a SHA-256 of the address (for the limits), never the address.
- `share {code, to, note?}` -> admin only (signed in, `is_active_admin`). Emails that kiosk's embed code to `to`.
  20 a day. Adds `{ to, by, at }` to the kiosk's `sharedLog` (last 20 kept).

Emails, built server-side in the card email's shell (logo header; footer with postal address and "You got this email
because you asked for it on a Chike's Creative Space tablet. We won't email you again unless you join."):
- **games / books:** a short hello, what CCS is (STEAMM, K-5 games, books read aloud, videos, Creative
  Studio, the free family account with a progress report for each child), a row of 6 covers from that tab, a button to
  that page ("Play the games" / "Read the books") and "Make a free family account".
- **game / book:** that item's cover, title and summary, a button to its page, and that it's free with a family account,
  with the button to make one.
- **share** (to the developer): what the kiosk is, the iframe line, the plain-link fallback, how Back to menu works
  (listen for `message` events where `event.origin === "https://www.chikescreativespace.com"` and
  `event.data.ccsKiosk === "close"`), the recommended size (the tablet's full screen, at least 768 x 600), and the
  owner's optional note.

### Data (new SQL file `supabase/kiosks.sql`)

- `kiosks (id text primary key, data jsonb)`, the site's id/data pattern: `{ name, code, on, createdAt, sharedLog[] }`.
  `code` is a slug from the name (`joes-diner`): unique, lowercase letters, numbers and dashes. RLS: admins read and
  write; the function reads it with the service role.
- `kiosk_events (id bigserial, code text, kind text check (kind in ('play','qr','email')), type text, item text,
  at timestamptz default now())`. RLS: admins read; inserts only through the function.
- `kiosk_email_sends (hash text, what text, code text, at timestamptz default now())` for the limits. Service role only.

### Headers

`_headers` gets two path blocks, for `/kiosk/*` and `/books/reader.html`. Each drops `X-Frame-Options`
(`! X-Frame-Options`) and sets `Content-Security-Policy: frame-ancestors https:; object-src 'none'; base-uri 'self'`.
The reader has to be opened because the kiosk frames it while the kiosk itself sits inside the restaurant's app, and
browsers check every frame above it. It can only show books whose pages are in the public data; family-account
book pages are not. Every other path stays `frame-ancestors 'self'`.
Games stay locked: the kiosk fetches their HTML and runs it sealed, so no game URL is framed by another site.
`test/headers.test.js` is updated to guard all three: kiosk and reader frameable, everything else not.

### Admin -> Kiosks

- A new Admin nav entry "Kiosks" (icon `tablet`), in the same group as Card requests. Admin look (the existing admin
  styles), not the kiosk look.
- List: restaurant name, code, on/off switch; for the last 30 days and all time: plays (games / books), QR
  scans, emails.
- "Add a restaurant": name, then a code suggested from the name, editable before saving.
- Each restaurant's panel:
  - The embed code, built from one template in index.html so it is always the latest: the iframe line
    (`src="https://www.chikescreativespace.com/kiosk/<code>"`, `width="100%" height="100%"`,
    `allow="fullscreen; autoplay"`, `title="Chike's Creative Space"`), the plain-link fallback, and the Back to menu
    listener.
  - Copy button.
  - "Share this code": the developer's email and an optional note, then Send. The owner presses Send, never Claude.
  - Shared log: who it went to and when.

### Deploy order

1. Push the site (kiosk page, headers, redirects, index.html QR logging, Admin -> Kiosks).
2. Apply `supabase/kiosks.sql`.
3. Deploy the `kiosk` function.
Nothing goes live until the owner says "push".

## Calls made in this design (not decided by the owner)

- A standalone kiosk page like `/tv`, not the full site app.
- Free games run sealed like `/tv`; games stay unframeable by other sites. Only the kiosk page and the book reader are
  opened to framing.
- Games that need a camera are left off the kiosk.
- 2-minute idle reset with a 10-second "Still here?" notice; game saves kept in memory only.
- Email limits (once a day per address per email, 3 a day per address, 150 a day per kiosk, 300 a day in all) and only a
  hash of the address stored.
- Plays counted when a game or book opens; Admin splits plays into games and books.
- Kiosks sit in Admin next to Card requests; codes are made from the restaurant's name.

## Left to the builder

- Exact grid sizes, sheet layout, and cover crops on kiosk cards (reuse each item's `cover.focus`).
- Where index.html reads the QR params in its startup routing.
- Whether `event` calls are batched.
- Tests: the function's guards and email builders (like send-card's tests), the headers test, and kiosk-page tests that
  the email field never persists and the idle reset clears everything.

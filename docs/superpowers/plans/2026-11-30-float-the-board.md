# Float the Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A K-5 AR circuit activity: a Pico-style board floats over a card or table (or shows in 3D with no camera); kids tap parts to learn them, light an LED in order, and one summary per session reports to the child named by the QR's link code.

**Architecture:** A pure logic module (`assets/lib/floatBoard.js`) holds the parts, band words, challenge rules, path choice and the summary schema, tested in vitest. A standalone page `/ar/float-the-board/` (like /tv and /join) renders four paths with vendored three.js, MindAR and model-viewer. kid-progress gets two actions (`ar_link`, `ar_summary`) and the database a small table and column, applied only at the owner's push. The site's activity page embeds the page's preview mode and shows the QR.

**Tech Stack:** plain ES modules, three.js 0.160.0, MindAR 1.2.5 (image tracking, three.js build), @google/model-viewer 3.5.0, qrcode-generator 1.4.4, Supabase Edge Function (Deno TS), vitest.

**Spec:** docs/superpowers/specs/2026-11-30-float-the-board-design.md (mockups: docs/mockups/float-the-board/float-the-board-drafts.html, parts 1-12; copy per band in part 7, quiz in part 10).

## Global Constraints

- Owner defaults (2026-11-30, "build it"): host Chike, Corey drops in to cheer; report subject `engineering`; the main button says "Make it float"; "Save a picture" (download to the device only) on; visitors see a "Join free" line about saving progress.
- Never the words "Raspberry Pi" or its logo; say "Pico-style board".
- No CDN or unpkg at run time: libraries live in `assets/vendor/` with their LICENSE files.
- No synthesized sounds (no Web Audio oscillators); the only audio is recorded voice (Kokoro af_heart clips, volume 0.8).
- Copy rules: no em dashes, no emojis, sentence case (all caps only on small pills), never "he"/"she" for a child, "free family account".
- Motion decelerates, never bounces; no flashing; `prefers-reduced-motion` turns off the floating bob and the moving current (a steady lit path instead).
- Taps only (no dragging), large targets (min 48px), keyboard reachable on the no-camera path.
- Camera frames stay in the browser; nothing recorded or uploaded; a saved picture is a local download.
- Link code: 128-bit random, stored as SHA-256 hash, scoped to one child + activity `float-the-board`, write-only, expires 7 days, a new one replaces the old.
- Summary ranges: attempts 0-50, hints 0-20, seconds 0-3600 per concept; concepts exactly `power_ground`, `resistor`, `input_output`; bands `k1`, `g23`, `g45`; paths `card`, `surface`, `view`, `nocam`.
- Never deploy kid-progress, run SQL, or insert DB rows during the build: those are listed in Task 7 for the owner's push.
- Commit with explicit file lists (no `git add -A`, no `git stash`); end messages with "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".

## Review Focus

1. A device with a camera whose permission is denied mid-flow: lands on the no-camera activity with a short note, no error screen (Task 5 test `fallback on camera denied`).
2. A link code that is expired, unknown, or reused after a new one: `ar_summary` records nothing and returns `invalid_code`, and the page shows "Played as a guest" (Task 3 test `expired and replaced codes`).
3. Repeated taps on the same part or the already-connected parts during the challenge: no double counting of attempts, no progress backwards (Task 1 test `repeat taps`).
4. Leaving mid-challenge (tab hidden or closed): one summary at most per session id, sent once with `navigator.sendBeacon` semantics, never twice (Task 1 `summaryOnce`, Task 3 test `duplicate session id`).
5. No grade known (plain QR, no child): the band picker on the start card decides the words; summary isn't sent at all (Task 5 test `plain QR records nothing`).

---

### Task 1: Board logic and summary schema

**Files:**
- Create: `assets/lib/floatBoard.js`
- Test: `test/floatBoard.test.js`

**Interfaces:**
- Produces (named exports):
  - `PARTS`: array of `{ id, label }` for ids `power`, `ground`, `resistor`, `led`, `button`, `strip` (labels "Power pin", "Ground pin", "Resistor", "LED", "Button", "Breadboard strip").
  - `COPY`: `{ k1: {partId: {say, icon}}, g23: {partId: {text}}, g45: {partId: {text, pins}} }`, words copied from mockup part 7.
  - `QUIZ`: `{ k1: {q, choices, answer}, g23: {...}, g45: {...} }` from mockup part 10.
  - `bandFor(grade: number|null) -> "k1"|"g23"|"g45"|null` (0-1 k1, 2-3 g23, 4-6 g45, otherwise null).
  - `ORDER = ["power", "resistor", "led", "ground"]`.
  - `newChallenge(band) -> state` and `tapPart(state, partId) -> { state, event }` where event is one of `"next"`, `"off_order"`, `"hint"` (after 2 off-order taps since the last right tap; the hint names the next part), `"repeat"`, `"built"`.
  - `pressButton(state) -> { state, event: "lit" | "not_built" }` (input_output concept).
  - `whatIf(state, action: "remove"|"replace") -> { state, event: "too_bright" | "safe" }` (only when band is g45; otherwise `event: "skip"`).
  - `conceptResults(state) -> { power_ground, resistor, input_output }` each `{ solved: boolean, own: boolean, attempts, hints, seconds }` (`own` false once a hint was shown for that concept).
  - `buildSummary(state, { band, path, sessionId, quiz: {qid, given, correct} }) -> summary` and `validateSummary(obj) -> { ok: true, value } | { ok: false, reason }` enforcing the Global Constraints ranges; `validateSummary` is the single schema the server ports.

- [ ] **Step 1: Write the failing tests** in `test/floatBoard.test.js`: `bandFor` (0->k1, 3->g23, 5->g45, 6->g45, null->null); right order gives events next,next,next,built; two off-order taps give `"hint"` naming `"led"` when it is next; `repeat taps` (tapping power twice: second is `"repeat"`, attempts unchanged); `pressButton` before built is `"not_built"`, after is `"lit"`; `whatIf` remove/replace on g45 gives too_bright then safe, on k1 gives skip; `conceptResults` marks `own:false` for the concept whose part was hinted; `buildSummary` passes `validateSummary`; `validateSummary` rejects attempts 51, hints 21, seconds 3601, unknown concept id, band "k3", path "vr"; COPY has words for all 6 parts in all 3 bands; no string in COPY/QUIZ contains "Raspberry" or an em dash.
- [ ] **Step 2: Run** `npx vitest run test/floatBoard.test.js` - expected FAIL (module missing).
- [ ] **Step 3: Implement** the module (pure, no DOM; seconds come from the caller's clock via `tapPart(state, partId, nowMs)` optional third argument, default `Date.now()`).
- [ ] **Step 4: Run** the test - expected PASS.
- [ ] **Step 5: Commit** `assets/lib/floatBoard.js test/floatBoard.test.js`.

### Task 2: Path choice and fallback

**Files:**
- Modify: `assets/lib/floatBoard.js`
- Test: `test/floatBoard.test.js`

**Interfaces:**
- Produces: `pathsFor(caps) -> Array<"card"|"surface"|"nocam">` (offer list, in this order, `nocam` always last) and `fallbackFrom(path, reason) -> "card"|"nocam"` where caps is `{ camera: boolean, webxrAR: boolean, webgl: boolean }`; `viewOnlyAvailable(caps) -> boolean` (webgl true).
- Rules: surface only when `webxrAR`; card only when `camera` and `webgl`; `fallbackFrom("surface", any) -> "card"` if camera else `"nocam"`; `fallbackFrom("card", any) -> "nocam"`; no path ever falls back to view-only.

- [ ] **Step 1: Tests**: iPhone-like caps `{camera:true, webxrAR:false, webgl:true}` -> `["card","nocam"]`; Android with ARCore `{camera:true, webxrAR:true, webgl:true}` -> `["card","surface","nocam"]` (mockup part 5 order); no camera -> `["nocam"]`; `fallback on camera denied`: `fallbackFrom("card","denied")` -> `"nocam"`; `fallbackFrom("surface","unsupported")` with camera -> `"card"`.
- [ ] **Step 2: Run** - FAIL. **Step 3: Implement.** **Step 4: Run** - PASS. **Step 5: Commit.**

### Task 3: Server: link codes and session summaries (built, not deployed)

**Files:**
- Create: `supabase/ar-links.sql` (table `ar_links(code_hash text primary key, subscriber_id uuid not null, child_id uuid not null references children(id) on delete cascade, activity text not null, created_at timestamptz default now(), expires_at timestamptz not null)`, RLS on with no policies (service role only), index on `(child_id, activity)`; `alter table child_game_answers add column if not exists seconds integer`; table `ar_sessions(session_id text primary key, child_id uuid, at timestamptz default now())` for once-only summaries).
- Modify: `supabase/functions/kid-progress/index.ts` (this file may be committed)
- Test: `test/floatBoardServer.test.js` (static and fake-db tests; do not modify or commit `test/helpers/fakeSupabase.js`)

**Interfaces:**
- `ar_link` (needs the family session, like other actions): body `{ child, activity: "float-the-board" }` -> `{ ok:true, code, expires }`; deletes older codes for that child+activity, inserts the new hash with `expires_at = now + 7 days`.
- `ar_link_info` (read-only, by code, before the session check): body `{ code }` -> `{ ok:true, first_name, grade }` for a valid unexpired code, else `fail("invalid_code")`; rate limited like `ar_summary`.
- `ar_summary`: body `{ code?, child?, summary }`. With `code`: handled before the session check; look up `sha256(code)`, unexpired, activity matches -> child; else `fail("invalid_code")`. Without `code`: normal session + `ownChild`. Then validate `summary` with the TS port of `validateSummary`; `fail("invalid")` on any problem; once-only by `summary.sessionId` in `ar_sessions` (`fail("duplicate")`); rate limit bucket `ar_summary`, 10 per hour per child. Writes one `child_game_answers` row per concept (game `float-the-board`, qid = concept id, subject `engineering`, level from band, correct = `own`, tries = max(1, attempts), hints, seconds, question/answer from a fixed table of parent lines) plus the quiz row (qid `quiz-<band>`), records the activity done (`child_progress` kind `activity`, item `act-float-the-board`) and adds to the day like `record` does.

- [ ] **Step 1: Tests**: the SQL file creates both tables with RLS and the column; `ar_summary` with an unknown code -> `invalid_code`; `expired and replaced codes` (expired -> invalid_code; after a new `ar_link` the old code -> invalid_code); `duplicate session id` -> duplicate; out-of-range summary -> invalid; a valid summary writes 4 answer rows with subject engineering and the seconds, and one activity record; the parent question lines contain no em dash.
- [ ] **Step 2: Run** `npx vitest run test/floatBoardServer.test.js` - FAIL.
- [ ] **Step 3: Implement** in kid-progress (keep its existing patterns: `fail`, `json`, `ownChild`, `rate_take`, `addToDay`).
- [ ] **Step 4: Run** - PASS; also `npx vitest run test/kidProgressFunction.test.js test/kidProgressSql.test.js` - still PASS.
- [ ] **Step 5: Commit** `supabase/ar-links.sql supabase/functions/kid-progress/index.ts test/floatBoardServer.test.js`. Do not deploy.

### Task 4: Vendored libraries, board model, target, voice

**Files:**
- Create: `assets/vendor/three/0.160.0/` (three.module.min.js, addons used: GLTFLoader, GLTFExporter if needed by the build script, LICENSE), `assets/vendor/mind-ar/1.2.5/` (mindar-image-three.prod.js, LICENSE), `assets/vendor/model-viewer/3.5.0/` (model-viewer.min.js, LICENSE), `assets/vendor/qrcode-generator/1.4.4/` (qrcode.js, LICENSE) - fetched from the npm registry tarballs (owner approved the downloads).
- Create: `scripts/float-board-model.mjs` (builds the low-poly board in three.js and writes `assets/ar/float-the-board/board.glb`, parts named by `PARTS` ids so taps can map meshes to parts); `assets/ar/float-the-board/target.png` (high-contrast card art from mockup part 2) and `target.mind` (compiled with MindAR's compiler in a chrome-devtools page); `assets/ar/float-the-board/voice/<part>.mp3` and `quiz-k1.mp3` from `COPY.k1[*].say` and the K-1 quiz (scratchpad kokoro recorder, af_heart, speed 0.92).
- Test: `test/floatBoardAssets.test.js`

- [ ] **Step 1: Tests**: each vendored file and its LICENSE exist; `board.glb` exists, under 300 KB, and its JSON chunk names nodes `power`, `ground`, `resistor`, `led`, `button`, `strip`; `target.mind` exists; a voice clip exists for each of the 6 parts and the K-1 quiz; no file under `assets/ar/` or the page contains "Raspberry".
- [ ] **Step 2: Run** - FAIL. **Step 3: Fetch, build, record.** **Step 4: Run** - PASS.
- [ ] **Step 5: Commit** the vendor folders, the script, and `assets/ar/float-the-board/`.

### Task 5: The AR page

**Files:**
- Create: `ar/float-the-board/index.html`, `assets/ar/float-the-board/app.js` (imports `assets/lib/floatBoard.js`), `ar/float-the-board/card.html` (the printable card, mockup part 2, with the plain QR made by qrcode-generator).
- Modify: `sw.js` (standalone regex adds `ar\/`; precache the page, app.js, board.glb, target files and vendor files on first visit; bump nothing here: the version bump happens at the push).
- Test: `test/floatBoardPage.test.js`

**Interfaces:**
- Consumes Tasks 1, 2, 4. URL params: `?k=<code>` (child link), `?preview=1` (public preview: tap-to-learn only, no camera, no challenge, no reporting), `?grade=0..6` (optional).
- Behavior per mockup parts 3-11: start card (host Chike, "Hi, <first name>!" from Task 3's `ar_link_info` when a code is present), band picker when no grade, sit-still card, grown-up check before the first `getUserMedia`, path offer from `pathsFor`, card AR (MindAR) with the on-screen target, "Make it bigger" and "Print the card", surface AR (WebXR hit test, place on tap), "See it in your room" (model-viewer, view only), no-camera three.js view (orbit by buttons, not drag), tap-to-learn cards per band (K-1 plays the voice clip), the challenge, What if? (g45), finish (sticker, quiz, Save a picture via canvas download), 5-minute break reminder on every path, summary sent once on finish or `pagehide` after the challenge started, only with a code (or a signed-in session on this device); otherwise "Played as a guest, nothing saved".

- [ ] **Step 1: Tests** (static and module-level): the page loads scripts only from `/assets/vendor/` and `/assets/` (no `https://` script src); `getUserMedia` is only reached after the grown-up check passes (look for the guard function name `afterGrownUpCheck`); sw.js regex matches `/ar/float-the-board`; `plain QR records nothing` (the send function returns early without `k` and without a session); `prefers-reduced-motion` handled; no "Raspberry"; copy has no em dash.
- [ ] **Step 2: Run** - FAIL. **Step 3: Implement.**
- [ ] **Step 4: Run** - PASS; then verify in chrome-devtools (isolated page) at 390x844 and 1280x800: no-camera path end to end (learn, challenge with a hint, button, What if at grade 5, finish), preview mode, card page; console clean; close pages.
- [ ] **Step 5: Commit** the page, app.js, card.html, sw.js, the test.

### Task 6: The activity page and the parent report

**Files:**
- Modify: `index.html` (activity page block for activities with `ar: "float-the-board"`: the preview iframe `/ar/float-the-board/?preview=1`, the QR block in its two states per mockup part 1, "Make it float" on this device, "Print the card"; the child QR calls `kidCall("ar_link", { child, activity: "float-the-board" })` and draws the QR with the vendored qrcode-generator, showing "This code works for 7 days"; device chip uses the existing device label "phones").
- Modify: `assets/lib/progress.js` and the report rendering in `index.html` (an answer row with `seconds` shows "about N minutes" on the activity line, N = round(total seconds / 60), minimum 1).
- Test: `test/floatBoardSite.test.js`

- [ ] **Step 1: Tests**: the activity block renders the preview iframe and both QR states (signed-in child vs visitor/Just me with "Anyone can play. Nothing is saved."); "Make it float" text present; the report helper formats 30 s -> "about 1 minute", 370 s -> "about 6 minutes"; the Join free line only for visitors.
- [ ] **Step 2: Run** - FAIL. **Step 3: Implement.** **Step 4: Run** the test and the full suite `npx vitest run --exclude ".worktrees/**"` (only the 2 known adminRevenue failures allowed). Verify in the preview with an admin-free isolated page (visitor state).
- [ ] **Step 5: Commit** `index.html assets/lib/progress.js test/floatBoardSite.test.js`.

### Task 7: Push-time checklist (do not run during the build)

Write `docs/float-the-board-launch.md` listing, for the owner's push: apply `supabase/ar-links.sql`; deploy kid-progress; insert the activities row `act-float-the-board` (type computer, `ar: "float-the-board"`, device "phones", status published, title "Float the Board", summary from mockup part 1); bump sw.js; owner tests on a real older iPhone and a low-end Android or Chromebook. Commit the doc.

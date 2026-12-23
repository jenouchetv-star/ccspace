# Game controllers, round 1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shared controller add-on, controller-started games from the game page, and full controller play in the 10 arcade games.

**Architecture:** New `games/pad-kit.js` (window.CCSPad) runs one polling loop: pure helpers (dead zone, arrows, nearest button, player slots), a per-frame state feed for games, and a button-highlight navigator for menus. `arcade-kit.js` `keys()` subscribes to CCSPad so all 10 arcade engines get controller input through the keys object they already read; 5 steering engines also read stick strength. index.html loads pad-kit for the game page's Play now / Play with sound buttons and lets game frames use controllers.

**Tech Stack:** Plain browser JS (no build), Gamepad API "standard" mapping, Vitest in Node (`npm test`).

**Spec:** docs/superpowers/specs/2026-12-22-game-controllers-design.md

## Global Constraints

- Mouse, touch and keyboard behave exactly as before; controller input is added, never replaces.
- Standard mapping indexes: 0 bottom (A/Cross/B-on-Switch), 1 right, 2 left, 3 top, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back/Select, 9 Start/Options/+, 12 up, 13 down, 14 left, 15 right; axes 0/1 left stick, 2/3 right stick.
- Dead zone 0.25 (a resting stick does nothing); stick counts as an arrow past 0.4; menu highlight repeats every 0.2 s while held.
- One press is one action (edge-detected); a held arrow may repeat in menus only.
- Highlight: visible only after controller use (`body.ccs-pad`), removed on a real (isTrusted) pointerdown; CCS palette (#F5C33B outline on #1E2226), no animation, no glow.
- Hint text never says "A"/"Cross": "bottom button", "Start".
- No synthesized sounds; no emojis; sentence case.
- Never push or deploy; commit with explicit file lists; do not bump sw.js (that happens at release). block-smash.html and golden-door-dash.html changes need the owner's admin re-upload (say so in the report).
- Do not touch the 12 games that already have controller code.

## Review Focus

1. Controller and keyboard at once: releasing the stick must not release an arrow key the keyboard is still holding (and vice versa). Test in Task 3.
2. Controller unplugged mid-game: every held direction lets go, nothing stays stuck. Test in Task 3.
3. Menu nav and gameplay at once: while an arcade game is running, the menu navigator must do nothing (no clicks on hidden buttons). Test in Task 5.
4. Game page vs. game frame: once the stage is open, the page's navigator is inactive, so one press is not handled twice. Test in Task 6.
5. Second controller: in round 1 games any controller drives the one player (slot rules matter in round 2, but padSlots must already be right). Test in Task 1.

---

### Task 1: pad-kit pure helpers

**Files:**
- Create: `games/pad-kit.js`
- Test: `test/padKit.test.js`

**Interfaces:**
- Produces (between `/* BEGIN pad helpers */` and `/* END pad helpers */`, touching no page globals, so tests run them with `new Function`, like test/gamepad-maze-quest.test.js):
  - `PAD = { DEAD:0.25, ARROW:0.4, REPEAT:0.2 }`, `BTN = { A:0, B:1, X:2, Y:3, LB:4, RB:5, LT:6, RT:7, BACK:8, START:9, UP:12, DOWN:13, LEFT:14, RIGHT:15 }`
  - `padAxis(v: number) -> number` — 0 inside DEAD, else rescaled so just past DEAD is ~0 and 1 stays 1, sign kept.
  - `padVector(gp) -> {x, y}` — left stick (padAxis) plus d-pad (±1), each clamped to [-1, 1].
  - `padArrows(v) -> {l, r, u, d}` booleans past ARROW.
  - `padNearest(boxes, from, dx, dy) -> index | -1` — same rule as maze-quest's padNearest.
  - `padSlots(slots: number[], pads: Gamepad[]) -> number[]` — gamepad indexes in player order; a connected pad with any pressed button that is not in `slots` is appended; disconnected ones are dropped, keeping order.

- [ ] **Step 1: Write the failing tests** in `test/padKit.test.js` (fakePad/press helpers as in test/gamepad-maze-quest.test.js):
  - `padAxis(0.2) === 0`, `padAxis(-0.2) === 0`, `padAxis(1) === 1`, `padAxis(-1) === -1`, `0 < padAxis(0.3) < 0.1`.
  - `padVector` of d-pad 15 is `{x:1, y:0}`; stick [0.9, 0] plus d-pad 15 clamps to x 1; resting stick [0.2,-0.2] is `{x:0,y:0}`.
  - `padArrows({x:0.5,y:-0.5})` holds r and u only; `{x:0.3,y:0}` holds nothing.
  - `padNearest`: three boxes in a row, from 0 going right gives 1; going left gives -1.
  - `padSlots([], [padA(index 0, no buttons), padB(index 1, button 0)])` is `[1]`; then with padA pressing too it is `[1, 0]`; with padB disconnected it is `[0]`.
- [ ] **Step 2:** Run `npx vitest run test/padKit.test.js` — Expected: FAIL (file not found).
- [ ] **Step 3:** Create `games/pad-kit.js` as an IIFE with the helpers block above; expose `window.CCSPad = { PAD, BTN, padAxis, padVector, padArrows, padNearest, padSlots }` for now.
- [ ] **Step 4:** Run the test — Expected: PASS.
- [ ] **Step 5:** Commit `git add games/pad-kit.js test/padKit.test.js` — "Controllers: pad-kit helpers (dead zone, arrows, nearest button, player order)".

### Task 2: pad-kit loop, state feed and menu navigator

**Files:**
- Modify: `games/pad-kit.js`
- Test: `test/padKit.test.js`

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces on `window.CCSPad`:
  - `onFrame(fn: (s: PadState) => void) -> unsubscribe`. Called every animation frame. `PadState = { connected: bool, x, y, rx, ry, lt, rt, down(i) -> bool, hit(i) -> bool, arrows: {l,r,u,d}, slot: number }` for the first-slot pad (any pad if none pressed yet); `connected:false` with all zeros when no pad. Round 2 adds per-slot states; keep the builder `padState(gp, prevButtons) -> PadState` pure inside the helpers block.
  - `nav({ active: () => bool, items: () => Element[], back?: () => void, start?: () => void }) -> unregister`. The first registered navigator whose `active()` is true handles the frame: if no item is focused, the first controller input focuses `items()[0]`; d-pad/stick moves focus with `padNearest` on `getBoundingClientRect()` (repeat every REPEAT s while held, immediate on first push); `hit(A)` clicks the focused item; `hit(B)` calls back; `hit(START)` calls start.
  - Pure `navStep(count, focused, dir, held) ` is not needed; test navigation through `padState` + `padNearest` only.
- Behaviour:
  - Any controller input adds `body.ccs-pad`; a real pointerdown (`e.isTrusted`) removes it.
  - The first controller input on the page dispatches one `new Event("pointerdown")` on window (the sound kits wait for a first press).
  - On `gamepadconnected`, a small note "Controller connected" appears at the bottom center for 2.2 s (fades in and out, no slide), CCS ink #1E2226 background, #FAF4E6 text, Plus Jakarta Sans / inherit, 14px, 999px radius.
  - Injects one `<style id="ccsPadStyle">`: `body.ccs-pad :focus{outline:4px solid #F5C33B;outline-offset:3px}`.
  - Starts its requestAnimationFrame loop only once (guard on `window.CCSPad.__loop`).
- [ ] **Step 1: Write the failing tests:** `padState(pad with button 0 pressed, prev [false])` has `hit(0) === true` and `down(0) === true`; with prev `[true]` `hit(0) === false`; `lt`/`rt` read `buttons[6].value`/`buttons[7].value`; `rx/ry` use `padAxis(axes[2]/axes[3])`; `padState(null)` is `connected:false` with `x === 0` and `arrows` all false. Plus a source test: pad-kit.js contains `"Controller connected"`, `ccsPadStyle`, `e.isTrusted` and `new Event("pointerdown")`.
- [ ] **Step 2:** Run `npx vitest run test/padKit.test.js` — Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `padState` in the helpers block and the loop, `onFrame`, `nav`, note, style and wake outside it.
- [ ] **Step 4:** Run the test — Expected: PASS.
- [ ] **Step 5:** Commit `git add games/pad-kit.js test/padKit.test.js` — "Controllers: pad-kit loop, game state feed and menu highlight".

### Task 3: arcade-kit keys() take controller input

**Files:**
- Modify: `games/ai-game-lab/arcade-kit.js` (`keys(canvas)`, lines 43-68)
- Test: `test/arcadeKitPad.test.js`

**Interfaces:**
- Consumes: `CCSPad.onFrame`, `PadState`.
- Produces: the keys object gains `ax, ay` (left stick + d-pad, -1..1, y down positive), `lt, rt` (0..1). Pure `padInto(k, s, held) -> void` exported on `AGM.kit.padInto`: sets `k.l/r/u/d` from `s.arrows` only for directions the pad holds (`held` remembers which the pad set, so releasing the stick clears only those, never a key the keyboard holds); `s.hit(0)` → `k.pressed.act = true; k.act = true` and release → `k.act = false` if the pad set it; `s.hit(2)` (left button) → `enter` the same way; copies `ax/ay/lt/rt`; `s.connected === false` → let go of everything the pad held and zero `ax/ay/lt/rt`.
- `keys()` subscribes only if `window.CCSPad` exists (AI Game Lab does not load pad-kit, so it is unchanged), only while the canvas is live (same `live()` check), and `dispose()` unsubscribes.
- [ ] **Step 1: Write the failing tests** (load arcade-kit.js with a stub `window`, `addEventListener`, `document` as needed, or extract `padInto` from a `/* BEGIN padInto */ … /* END padInto */` block): pad right sets `k.r`; pad released clears `k.r`; keyboard-held `k.l` survives a pad release (Review Focus 1); bottom-button hit makes `k.take("act")` true once; `connected:false` clears pad-held keys and zeroes `ax` (Review Focus 2).
- [ ] **Step 2:** Run `npx vitest run test/arcadeKitPad.test.js` — Expected: FAIL.
- [ ] **Step 3:** Implement `padInto` and the subscription in `keys()`.
- [ ] **Step 4:** Run the test — Expected: PASS. Run `npx vitest run test/arcadeResume.test.js` — Expected: PASS.
- [ ] **Step 5:** Commit `git add games/ai-game-lab/arcade-kit.js test/arcadeKitPad.test.js` — "Controllers: the arcade kit's keys take a controller".

### Task 4: stick-strength steering and triggers

**Files:**
- Modify: `games/ai-game-lab/games/race.js` (steerIn ~1022, gas/brake ~1023), `flight.js` (~615), `maze.js` (~817), `catch.js` (~721), `dodge.js` (~612)
- Test: `test/arcadeKitPad.test.js`

**Interfaces:**
- Consumes: `keys.ax, keys.ay, keys.lt, keys.rt`.
- Rule in every file: when `Math.abs(keys.ax) > 0` use it in place of the boolean left/right term (same for `ay` and up/down, with each file's sign convention: flight and maze treat up as +, so use `-keys.ay`); otherwise the existing boolean code runs unchanged.
- race.js: `gas = keys.u || keys.rt > 0.3 || (existing touch rule)`; `brake = keys.d || keys.lt > 0.3`; A stays Zoom (act).
- [ ] **Step 1: Write the failing test:** each of the five files contains `keys.ax`; race.js contains `keys.rt` and `keys.lt`.
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Make the five edits.
- [ ] **Step 4:** Run the test and `npx vitest run test/arcadeResume.test.js` — Expected: PASS.
- [ ] **Step 5:** Commit the five engine files and the test — "Controllers: steering games read how far the stick is pushed".

### Task 5: the 10 arcade game pages

**Files:**
- Modify: `games/sky-catch.html`, `games/dodge-storm.html`, `games/bounce-up.html`, `games/ribbon-road.html`, `games/marble-maze.html`, `games/sky-hoops.html`, `games/kart-rally.html`, `games/summit-climb.html`, `supabase/private-games/block-smash.html`, `supabase/private-games/golden-door-dash.html`
- Test: `test/arcadePagesPad.test.js`

**Interfaces:**
- Consumes: `CCSPad.nav`.
- Each page:
  - `<script src="/games/pad-kit.js"></script>` immediately before the arcade-kit script tag.
  - In the page script after the existing listeners (near the Escape/P keydown line), one `CCSPad.nav` (guarded by `window.CCSPad`): `active` = menu visible (`$("game").hidden`) or an open overlay (`.over.on`); `items` = visible enabled buttons in the open overlay, else in `#menu`; `back` = on the pause overlay, `pause(false)`; `start` = same as back. A second guarded `CCSPad.onFrame` that, while the game runs (`!$("game").hidden && !over`), toggles pause on `s.hit(9)`.
  - In the How to play list, a last step: **Game controller** — one sentence built from that page's existing controls text, e.g. Kart Rally: "Steer with the stick, the right trigger drives, the left trigger brakes, the bottom button zooms and Start pauses." Words "bottom button", "Start"; never A/Cross.
- [ ] **Step 1: Write the failing test:** for each page, `/games/pad-kit.js` appears before `arcade-kit.js`; the page contains `CCSPad.nav(` and `s.hit(9)` and a step containing "Game controller"; no page text contains a standalone "A button".
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Edit the 10 pages (they share one template; keep the edit identical apart from the controls sentence).
- [ ] **Step 4:** Run the test plus `npx vitest run test/arcadeResume.test.js` — Expected: PASS.
- [ ] **Step 5:** Commit the 10 pages and the test — "Controllers: the ten arcade games' menus, pause and how-to-play".

### Task 6: index.html — game page start buttons, frames, badge

**Files:**
- Modify: `index.html` (script tags ~6405; game frames ~15260-15296; `CONTROLLER_GAMES` ~7145; `soundStartButtons` area ~15356), `assets/lib/kiosk.js:24`
- Test: `test/gamePagePad.test.js`

**Interfaces:**
- Consumes: `CCSPad.nav`.
- `<script src="games/pad-kit.js" defer></script>` after the email-suggest tag.
- One navigator registered once at start-up (guarded by `window.CCSPad`): `active` = a `.gameposter__starts` is on screen and no `#gamestage-frame` exists; `items` = the buttons in `.gameposter__starts`. After the stage opens from a controller press, focus `#gamestage-frame` (so the game gets the controller).
- If the stage opened from a controller press and sound was chosen, show "Click once to turn on sound" only if testing shows sound stays off; in this task add the text behind a flag `PAD_SOUND_NOTE = false` with the note markup, so turning it on is one line.
- Every game-stage iframe `allow` list gets `gamepad` (src and srcdoc frames at ~15270-15296); kiosk embed iframe `allow="fullscreen; autoplay; gamepad"`.
- `CONTROLLER_GAMES` adds: game-bounce-up, game-dodge-storm, game-kart-rally, game-marble-maze, game-ribbon-road, game-sky-catch, game-sky-hoops, game-summit-climb, game-block-smash, game-golden-door-dash.
- [ ] **Step 1: Write the failing test:** index.html loads `games/pad-kit.js`; every `id="gamestage-frame"` iframe string's allow list contains `gamepad`; kiosk.js iframe contains `gamepad`; `CONTROLLER_GAMES` contains all 22 ids; the navigator's `active` checks `#gamestage-frame` (Review Focus 4).
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Make the edits.
- [ ] **Step 4:** Run the test and `npx vitest run test/deviceLabels.test.js` — Expected: PASS.
- [ ] **Step 5:** Commit `index.html assets/lib/kiosk.js test/gamePagePad.test.js` — "Controllers: start a game from its page with a controller; game frames allow controllers; badge on the arcade games".

### Task 7: check in the preview, full suite, owner checklist

**Files:**
- Create: `docs/marketing/controller-checklist.md` (not committed unless asked; it's for the owner)

- [ ] **Step 1:** `npm test` — Expected: all pass (record counts).
- [ ] **Step 2:** In the preview (localhost:4321, never `localStorage.clear()`), override `navigator.getGamepads` with a fake standard pad and drive: Fruit Drop page start buttons highlight and A starts; Sky Catch menu → Start game, stick moves the catcher, Start pauses, B resumes; Kart Rally steers partially with stick 0.5. Screenshot the highlight.
- [ ] **Step 3:** Write the checklist: plug in, press a button, the game page highlight, each of the 10 games' moves, pause, Play again, unplug mid-game, mouse still works, sound note.
- [ ] **Step 4:** Report to the owner: what works, that block-smash and golden-door need re-upload in admin after push, and the checklist path.

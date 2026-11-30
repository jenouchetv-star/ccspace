# Float the Board: design

Owner brief pasted 2026-11-30 ("Build 'Float the Board', a standalone AR learning activity ... grades K-5"); owner chose
**option B**: its own full page, not the sealed game frame. Status: design, awaiting the owner's approval; mockups next.

## Intent

A short, hands-on electronics lesson that feels like magic: a low-poly "Pico-style" board floats above a printed card
(or the table), and a child taps its parts to learn what they do, then lights an LED by connecting power, resistor,
LED and ground in order. For K to 5, at three reading bands. It teaches the first ideas of circuits (power and ground,
what a resistor is for, input and output) and counts on the progress report.

## Goals

- Four ways in, picked automatically, all reaching the same activity where possible:
  1. **Card AR** (MindAR image tracking + three.js): iPhone and Android, with the printed target card.
  2. **Place on a surface** (WebXR immersive-ar hit test): Android Chrome with ARCore, no card needed.
  3. **View only** (model-viewer, with Scene Viewer / Quick Look AR): when the activity can't run but 3D can.
  4. **No camera** (three.js 3D view, full activity): every device; also the path for kids without a camera (owner rule:
     most kids have no webcam, so this path must be complete and good, not an afterthought).
- Tap a part: hear and read what it does at the child's band.
  - K-1: a big icon and a spoken line (Kokoro af_heart, pre-recorded, voice at 80%); one short sentence on screen.
  - 2-3: a short sentence, Listen button.
  - 4-5: a sentence plus pin names (3V3, GND, GP15), Listen button.
- Challenge: tap power, resistor, LED, ground in order; animated current runs along the strip and the LED lights.
  Kind hints after two off-order taps, then the next part glows. No fail screens.
- Grades 4-5 "What if?": take the resistor out; the LED glows too bright (a steady overbright glow with a warning
  card, no flashing) and the child puts it back.
- Finish: a sticker and one quiz question at the band.
- One summary per session on the progress report.

## Non-goals (v1)

- No "Go real" link to buy or build a real board.
- Not part of Tech Space (it doesn't exist yet); no reference to it.
- No dragging wires (tap-to-connect only), no free-build circuit sandbox.
- No sound effects beyond the voice until the owner picks recorded ones (owner rule: no synthesized sounds).

## Anti-goals

- Never the Raspberry Pi name or logo. Always "Pico-style board".
- No flashing light, no fail screen, no timer pressure.
- Camera frames never leave the device; nothing is recorded or uploaded. A saved picture stays on the device.
- No CDN for the AR libraries: three.js, MindAR and model-viewer are vendored into the repo.

## Placement and pages

- **Activity page** (public, in the site): a Digital Activity "Float the Board" (activities table, type computer,
  device label "Works on phones" since the camera is optional). It shows:
  - a public **3D preview** (three.js) of the board with tap-to-learn on its parts (no challenge, no reporting);
  - the **QR code** to /ar/float-the-board and a **printable card** (the AR target plus the QR) as a print page;
  - for a family account, an "Open in AR" button; for visitors, "Free with a family account" and the Join box.
- **The AR page** `/ar/float-the-board/` (standalone, like /tv and /join; sw.js lets it load directly and caches its
  files) is **open to anyone with the link or QR, no sign-in** (owner, 2026-11-30: "they wouldn't need to sign in. If
  the user has access to the QR then anyone can access it. If the child account or ID is being used then all of it
  would report under that child's name").
  - **Child QR**: on the activity page, a signed-in family with a child picked gets a QR whose link carries a **link
    code** for that child (`/ar/float-the-board/?k=<code>`). Everything played from that link reports under that child.
  - **Plain QR**: on the printable card, and for visitors or "Just me": no code; anyone can play, nothing is saved.
  - The link code (new kid-progress actions `ar_link` to make one, and `ar_summary` to send with one): random, 128 bits,
    stored hashed; scoped to one child and the `float-the-board` activity; **write-only** (it can add this activity's
    summary and nothing else: no reading, no sign-in); expires after **7 days**; making a new one replaces the old;
    rate limited (a few summaries per hour). The page never shows the child's name from the code unless the server
    returns a first name for the start card (proposal: it does, so the child sees "Hi, Kiyah!").
  - On the device that made the QR (signed in, same browser), the page can also report with the normal session.

## Flow on the AR page

1. Start card: what we'll do, the friend who hosts it (proposal: Chike's friend who builds, or Zech; owner's call in the
   mockups), grade band, "Sit or stand still while you use the camera" card.
2. **Grown-up check** before the first camera request (the site's existing tap-the-right-answer check). Choosing "No
   camera" skips it.
3. Path choice, offered by what the device can do:
   - "I have the card" (card AR) when a camera exists;
   - "Put it on the table" (surface AR) when WebXR immersive-ar is supported;
   - "Play without the camera" (always).
   If AR fails to start, it falls back quietly: surface -> card -> view-only (if WebGL works but MindAR can't) -> no-camera.
4. Card AR: shows the large, high-contrast **target image** on screen with **Make it bigger** (for a second screen) and
   **Print the card**.
5. Explore: tap parts to learn (band-appropriate). Then **Challenge**. Then 4-5 **What if?**. Then **Finish**: sticker +
   one quiz question.
6. A **5-minute break reminder** ("Time to rest your eyes and stretch") pauses AR; continue or finish.

## Reporting

- At finish (or when leaving after the challenge started) the page sends **one summary per session**: concept ids
  `power_ground`, `resistor`, `input_output`; attempts, hints and seconds per concept; band; path used; the quiz answer.
- How the concepts are tested:
  - `power_ground`: tapping power first and ground last in the challenge;
  - `resistor`: the resistor before the LED (and, 4-5, putting it back in What if?);
  - `input_output`: after the circuit is built, press the button to turn the LED on (input, then output).
  - A concept is "right on their own" when finished before the hint glow shows the next part; hints and attempts are
    counted. The finish quiz is its own answer row (qid `quiz-<band>`).
  - Each concept row carries a plain question line for parents (e.g. "Connect power to ground through the LED").
- Stored server side as one answer row per concept plus the quiz (game `float-the-board`, subject `engineering`, tries,
  hints, correct, question/answer text), with **a new `seconds` column** (small database change) shown in the parent
  report as "about N minutes" on the activity; finishing also **marks the activity done** (like "We made it!").
- Validation: fixed schema, types and ranges checked on the page and again in kid-progress (concept ids from a fixed
  list, attempts 0-50, hints 0-20, seconds 0-3600, one summary per session id). The server derives the child from the
  link code or the session, never from the page. "Just me", a plain QR and no session record nothing.
- kid-progress and the database change go live at once when deployed, so they ship only with the owner's push.

## Safety and access

- Grown-up check before the camera; "Sit or stand still" card; 5-minute break reminder; no flashing; reduced-motion
  fallback (no floating bob, no current animation: a steady lit path); all controls are taps with large targets;
  keyboard and screen-reader labels on the no-camera path.

## Quality

- Low-poly board as a compressed GLB (target under 300 KB), built by a script so it can be regenerated; shared by all
  four paths.
- Vendored libraries in `assets/vendor/` with their licenses (three.js MIT, MindAR MIT, model-viewer Apache 2.0).
- Service worker caches the page, GLB, target and vendored libraries after the first visit.
- Performance target: 30 fps on a school Chromebook-class phone; tested in emulation here, and **on real devices by
  the owner** (an older iPhone and a low-end Android or Chromebook) before launch.
- Tests: path selection (capabilities -> path), report payload and validation (schema, ranges, no session, "Just me"),
  circuit logic (order, hints, What if), and the summary output.

## Approaches considered

- **A. Inside the sealed game frame**: simplest and like other family-account games, but surface AR and model-viewer
  AR can't run in the sealed frame. Not chosen.
- **B. Its own full page (chosen by the owner)**: all four paths, the family sign-in checked by the page. More to
  secure and test.

## Decided by the owner

- Option B; the brief's flow, activity, reporting, privacy and quality items as written; mockups before building.

- No sign-in on the AR page; the child QR's link code decides whose report it is (see Placement).
- Time is stored and shown to parents; finishing marks the activity done (builder's recommendation, owner didn't object).

## Builder's calls (stated for the owner to check)

- "View only" (model-viewer: see it in your room) is an extra button, not a step in the fallback; a device that can't
  start AR always lands on the full no-camera activity.
- The finish sticker shows on the finish screen only (the My stuff sticker shelf isn't approved yet).

- Host friend and visual style: decided in the mockups.
- Subject on the report: Engineering (circuits); concept ids as in the brief.
- One `game_answer` per concept rather than a new report type, plus an optional `seconds` field.
- The activity page lives under Create > Digital Activities.
- Grade comes from the picked child; without one, a K-1 / 2-3 / 4-5 picker on the start card.

## Left to the builder

- GLB modeling details, MindAR target design and compile settings, WebXR hit-test UX details, exact copy per band
  (reviewed by the owner in the mockups), quiz questions.

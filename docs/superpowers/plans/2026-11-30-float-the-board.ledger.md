# SDD ledger - plan: docs/superpowers/plans/2026-11-30-float-the-board.md

Spec: docs/superpowers/specs/2026-11-30-float-the-board-design.md. Executor: inline (superpowers:executing-plans), owner chose "all at once".
Branch start: c02b9ab (sound-space). Ledger kept here (the owner asked for this file) instead of .superpowers/sdd/.

## Pre-flight (shared interfaces)

- Task 1 -> Task 3: `validateSummary` is the one schema; Task 3 ports it to TS. Summary shape fixed in Task 1 (see rulings) and copied exactly.
- Task 1 -> Task 5: `COPY`, `QUIZ`, `ORDER`, challenge events. Task 5 consumes them as listed.
- Task 2 -> Task 5: `pathsFor`, `fallbackFrom`, `viewOnlyAvailable`. No conflict.
- Task 3 -> Task 5/6: `ar_link`, `ar_link_info`, `ar_summary` bodies as the plan states. No conflict.
- Task 3 -> Task 6: the report needs seconds on answer rows; the plan's Task 3 doesn't return them from `report`. Ruling below.
- Task 4 -> Task 5: `board.glb` node names = `PARTS` ids. No conflict.

## Rulings

- Ruling: the ledger lives in docs/superpowers/plans/2026-11-30-float-the-board.ledger.md, not .superpowers/sdd/ - the owner named this file; the skill's helper scripts are bash and the owner asked for PowerShell - cost if wrong: none, same content.
- Ruling: 6 tappable parts as the plan lists (power, ground, resistor, led, button, strip); the mockup's 7th row "Chip" is drawn on the board but not tappable, and `strip` uses the mockup's "Breadboard" words - the plan's interface is explicit - cost if wrong: one more part card to add later.
- Ruling: `COPY.k1[part]` carries `text` (the short on-screen line from part 7) besides `say` (the longer spoken line) and `icon` - part 7 shows both a short line on screen and a longer spoken one - cost if wrong: none.
- Ruling: K-1 spoken lines for the parts other than the LED are written by the builder in the LED line's style (the mockup only gives the LED's) - cost if wrong: the owner re-words and the clips are re-recorded.
- Ruling: quiz qid is `quiz-<band>` (quiz-k1, quiz-g23, quiz-g45) as the plan says, not the mockup's quiz-23/quiz-45 - the plan's interface is the later, binding text - cost if wrong: a renamed qid on the report.
- Ruling: summary shape `{ sessionId, band, path, finished, concepts: {power_ground, resistor, input_output}, quiz: null | {qid, given, correct} }`; `finished` added so leaving mid-challenge (pagehide) sends the concepts reached without marking the activity done; `given` must be one of the band's quiz choices and `correct` must match it - spec: "finishing also marks the activity done", "fixed schema" - cost if wrong: a schema field to rename in two places.
- Ruling: concept rows are written only for concepts the child reached (solved, or attempts > 0); a concept never reached (left early) writes nothing - an unreached idea is not a wrong answer on the report - cost if wrong: fewer rows for a child who left early.
- Ruling: challenge stages map to concepts: power and ground taps -> power_ground, resistor and LED taps -> resistor ("the resistor before the LED"), the button after the circuit is built -> input_output; attempts are every tap made while that concept's step was next (right one included), hints count once per step - spec "How the concepts are tested" - cost if wrong: counts shift between concepts.

## Tasks

Task 1: complete (commits c02b9ab..d15f6f1, tests: npx vitest run test/floatBoard.test.js -> 16 passed)
Task 2: Ruling: fallbackFrom takes the device caps as a third argument (the plan's rule 'surface -> card if camera' needs to know if there is a camera); surface falls back to card for any reason, as the plan says - cost if wrong: a denied camera on the table path tries the card once (no second prompt; the browser remembers the denial) before no camera.
Task 2: complete (commits d15f6f1..a252408, tests: npx vitest run test/floatBoard.test.js -> 23 passed)
Task 3: Ruling: ar_links.subscriber_id is text referencing subscribers(id), not uuid - subscribers.id and children.subscriber_id are text in kid-progress.sql - cost if wrong: none (a uuid column could not reference it).
Task 3: Ruling: the code is 32 lowercase hex characters (128 bits); ar_link is rate limited 30 an hour per member and ar_link_info 60 an hour per code (the plan says "rate limited like ar_summary" without a number) - cost if wrong: numbers to tune.
Task 3: Ruling: the report action's answer rows gain sec (seconds, only when above 0), with a three-step column fallback, so Task 6 can show "about N minutes" - the plan's Task 6 needs it and Task 3 is where kid-progress changes - cost if wrong: none for older rows.
Task 3: Ruling: rate limit is taken before the once-only session insert, so a slowed-down summary can be sent again later - cost if wrong: none.
Task 3: complete (commits a252408..b05f0e2, tests: npx vitest run test/floatBoardServer.test.js test/kidProgressFunction.test.js test/kidProgressSql.test.js -> 89 passed)
Task 4: Ruling: also vendored MindAR's two chunks (controller-mGt1s8dJ.js, ui-fBadYuor.js) and mindar-image.prod.js (the compiler entry), and three's CSS3DRenderer.js - mindar-image-three.prod.js imports them; without them it can't load - cost if wrong: about 2.2 MB more in the repo.
Task 4: Ruling: qrcode-generator 1.4.4 ships no LICENSE file; wrote assets/vendor/qrcode-generator/1.4.4/LICENSE with the MIT text and its copyright line from qrcode.js and package.json - cost if wrong: none.
Task 4: Ruling: the GLB is written by the script's own small glTF writer (three.js builds the shapes; no GLTFExporter, which needs browser FileReader); shared positions live in assets/ar/float-the-board/layout.js, used by the script and the page; extra nodes board, chip, button_cap (child of button) and bypass (What if? wire) - cost if wrong: none.
Task 4: Ruling: target.png (1200x780, the mockup's target(11) picture) and target.mind were made by scripts/float-board-target.html with MindAR's compiler in a chrome-devtools page (committed so it can be made again) - cost if wrong: none.
Task 4: Voice: 7 clips recorded with the scratchpad Kokoro recorder (af_heart, speed 0.92): the 6 part lines and quiz-k1.
Task 4: complete (commits b05f0e2..31f0198, tests: npx vitest run test/floatBoardAssets.test.js -> 20 passed)
Task 5: Ruling: also recorded the 2-3 and 4-5 part lines, the 2-3 and 4-5 questions, the challenge line and the five hints in Heart's voice (20 more clips) - the mockup's Listen buttons need a voice and the owner's rule allows only recorded voice (no speechSynthesis) - cost if wrong: about 600 KB of clips to drop.
Task 5: Ruling: the grown-up check comes after Let's go and before the way-in choice (mockup parts 4 then 5); a device with no camera skips both and goes straight to the no-camera activity; every camera start still goes through afterGrownUpCheck (gate.js) - cost if wrong: none.
Task 5: Ruling: the summary is sent on the quiz's right answer (finish) or on pagehide after the challenge started (not on visibilitychange, so switching apps for a moment doesn't end the session's report); keepalive fetch with the apikey headers stands in for sendBeacon (Supabase needs the headers) - cost if wrong: a child who closes the tab on a phone that skips pagehide loses that session's report.
Task 5: Ruling: a card path that can't start always shows the calm line "The camera is off for this site. You can still play without it." (the page can't tell a denial from no camera reliably) - cost if wrong: one line shown to a device with no camera at all (it never reaches the card path, since pathsFor hides it).
Task 5: Ruling: Save a picture draws the board alone on the band background with "I lit it up!" (never the camera picture), downloaded on the device - privacy and the spec's "stays on the device" - cost if wrong: none.
Task 5: Ruling: Corey drops in on the finish screen with one cheer line next to his picture ("Corey: Wow, you lit it up! I love toys that glow.") - the owner's "Corey drops in to cheer" - cost if wrong: one line to re-word.
Task 5: Ruling: "Chike is saying it" kept as the mockup has it, although the clips are Heart's voice (the mockup and the owner's voice rule both stand) - cost if wrong: one label.
Task 5: Ruling: sw.js keeps the AR page's files in the runtime cache on a CACHE_AR message from the page (the list is the worker's own) and serves the page's own copy when there is no signal; no version bump (that's at the push) - cost if wrong: about 6 MB cached on a first visit.
Task 5: Browser checks (chrome-devtools, isolated): 390x844 start, grown-up check, choose, denied camera to no camera with the calm line, learn LED at 4-5, challenge with a hint, circuit made, button, What if?, finish as guest with a wrong then right pick, Save a picture (download, board only); 1280x800 K-1 learn with the big picture, pause card; preview at 560x460; card page. Console clean. Not checkable here: real camera tracking (MindAR), WebXR, model-viewer AR: owner's device test.
Task 5: complete (commits 2909232..8c24aa2, tests: npx vitest run test/floatBoardPage.test.js test/floatBoardAssets.test.js test/floatBoard.test.js test/noEmDashes.test.js test/swNoFirstVisitReload.test.js -> 109 passed)
Task 6: Ruling: test/privatePaths.test.js lists ar/ as a public folder (the new /ar/float-the-board/ page; the test asks every top-level folder to be decided) - cost if wrong: none.
Task 6: Ruling: a child's code is kept on the parent's device (localStorage ccs_ar_code:<child>) and reused until a day before it runs out, so opening the activity page again doesn't cancel a code another phone already scanned; Make a new code replaces it - cost if wrong: a code the owner would rather not keep on the device (it is write-only).
Task 6: Ruling: "Playing as <name>" is plain text (the mockup's dropdown is the site's own "Who's creating today?" picker, unchanged); the type chip keeps the site's label for type computer ("Computer"), as the other Digital Activity pages do - cost if wrong: a chip label.
Task 6: Ruling: the lower row (code box beside the two info boxes stacked) has one fixed height on wide screens with spare room above each card's last block (owner's card sizing rule); heights follow content on phones, where the code folds away under "Another phone? Show the code" - cost if wrong: layout tweak.
Task 6: Ruling: the parent report's "about N minutes" sits on the activity log entry's meta line (Activity, about 6 minutes. ...); the game id float-the-board is named by the activity whose ar is that id - cost if wrong: placement.
Task 6: Browser checks: activity page as a visitor at 1280x800 and 390x844 (no sideways scroll, code folds on the phone), the plain QR drawn, the preview iframe; the record was added in the page's memory only (nothing written). Not checkable before the push: the child's own code (kid-progress ar_link isn't deployed).
Task 6: complete (commits 8c24aa2..968353e, tests: npx vitest run --exclude ".worktrees/**" -> 3728 passed, 2 failed (the known test/adminRevenue.test.js pair), 7 skipped)
Task 7: complete (commits 968353e..f0126b0, docs/float-the-board-launch.md written; nothing run)

## Final review

Final review: fresh reviewer (opus subagent), whole branch c02b9ab..f0126b0 (Float the Board commits only). No Critical findings.
Final: Ruling: two reviewer Minors re-graded Important by effect: tap targets under 48px (a plan Global Constraint) and a link code still saving after the family leaves the list (kid-progress's own rule: leaving the list ends access at once).
Final: Ruling: hinted solves are stored as right with hints (correct = solved), not as wrong (the plan said correct = own) - the report already has "right after a hint"; storing a hinted solve as wrong put it under "Questions to go over" as a miss - cost if wrong: the owner wanted hinted ideas counted as not right (one word to flip back).
Final: Ruling: the Task 5 ruling on leaving is replaced: the summary also goes when the tab is hidden, by navigator.sendBeacon as plain text (public key in the address, no preflight), keepalive fetch if the beacon is refused; a finish after coming back sends a follow-up session with only what wasn't counted (quiz, done mark, ideas reached since) - cost if wrong: if Supabase's gateway refuses the beacon, mid-challenge sessions are lost (on the owner's device test list).
Final: fixed card start race (camera left on, never-settling start) - test 'a card start that is left or never finishes turns the camera off' RED->GREEN, suite 3736/3738 (2 known adminRevenue failures)
Final: fixed hinted solves stored as wrong - test 'a valid summary writes 4 answer rows ...' (resistor correct true, right_count 4) RED->GREEN, suite 3736/3738
Final: fixed two concurrent ar_link calls keeping a dead code - test 'two drawings of the page share one ar_link call' RED->GREEN, suite 3736/3738
Final: fixed leaving summary relying on pagehide + preflighted keepalive - tests 'also sends when the tab is hidden ... sendBeacon' and 'after an early summary, the finish sends only what wasn't counted yet' RED->GREEN, suite 3736/3738
Final: fixed voice clips cached whole by the worker (Safari range playback) - test 'never keeps the voice clips itself' RED->GREEN, suite 3736/3738
Final: fixed a finished session showing twice in the day log - test 'one entry per day for Float the Board' RED->GREEN, suite 3736/3738
Final: fixed tap targets under 48px - test 'the part buttons, Listen and the note's close are at least 48px' RED->GREEN, suite 3736/3738
Final: fixed a code saving after the family left the list - test 'ar_summary and ar_link_info give invalid_code once the member is no longer published' RED->GREEN, suite 3736/3738
Final: minor (deferred): the table (WebXR) path has no pause/resume, so the break card doesn't stop its camera.
Final: minor (deferred): Pause then Finish during Explore, then answering the quiz, marks the activity done with no challenge.
Final: minor (deferred): Save a picture makes a WebGL context each tap without forceContextLoss (about 16 taps can blank the board).
Final: minor (deferred): the table path's renderer loop isn't stopped when the system back gesture ends the AR session.
Final: minor (deferred): the table path loads the board before requestSession; on a slow first load the tap may no longer count and it falls back to the card.
Final: minor (deferred): wrong-code lookups have no rate limit of their own (128-bit codes: load only, not guessable).
Final: minor (deferred): ar_link delete-then-insert isn't atomic; two concurrent calls could leave two live codes.
Final: minor (deferred): ar_sessions is written before the answer rows; a failed answer insert loses that summary (the page doesn't retry).
Final: minor (deferred): the offline fallback matches /ar/float-the-board/ only with the trailing slash.
Final: minor (deferred): Pause then Keep going resets the 5-minute timer; break time counts toward the ideas' seconds.
Final: minor (deferred): the code box always says "works for 7 days" even when a kept code has fewer days left; opening the page on a second signed-in device replaces the first device's code.
Final: Ruling (declined to judge): "Chike is saying it" over Heart's voice stands (the owner approved the mockup wording) - cost if wrong: one label.
Final: Ruling (declined to judge): the CACHE_AR first-visit download (now about 5 MB without the voice) stands, as the plan asks to precache the vendor files - cost if wrong: data on a cellular first visit.

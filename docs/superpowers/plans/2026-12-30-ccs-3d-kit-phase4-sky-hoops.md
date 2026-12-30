# CCS 3D kit phase 4: Sky Hoops on the kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sky Hoops gets Ribbon Road's 3D look, the kit's light, shadows, surfaces, water, mist, sky and finish, behind `?look=new`. It is lighter than Ribbon Road and made for school computers: slow machines start on Low, and the game steps down by itself when it lags.

**Architecture:** This follows Kart Rally (phase 3).
- **Old engine:** `games/ai-game-lab/games/flight.js` (three r128) stays untouched. It keeps serving the normal page and the AI Game Lab.
- **New engine:** a copy, `flight-new.js`, runs on the trimmed three.js 0.160. A boot module, `games/kit3d/boot-flight.js`, puts that three.js on `window.THREE` and the kit on `window.CCS_KIT`, then loads the scripts. `sky-hoops.html` loads it only with `?look=new`.
- **Contract:** `flight-new.js` keeps the `AGM.games.flight = { run, snapshot, supports }` contract and adds `look:"new"`.
- **Order:** the first port is pixel-faithful. Each later task upgrades one part and is checked with renders of all six worlds.

**Tech Stack:** three.js 0.160 (the trimmed `three.kit.min.js`, rebuilt with a few more names), classic scripts for the engine, the kit's ES modules, vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-ccs-3d-kit-design.md`
- Section 4: "Sky Hoops on the kit … reusing the six worlds, and keeps its `AGM.games.flight` contract. Sky-heavy, so the clouds, god rays and mist matter most here."
- Owner, 2026-12-30: "use the same 3d game concepts as ribbon road but a bit more lightweight and school computer friendly." The owner approved this outline:
  - a start speed check, with Low on slow machines: no live shadows, no glow finish, pixel ratio 1, fewer trees and shading baked in
  - Medium on normal laptops; High only when picked
  - a governor that steps down when the game lags
  - behind `?look=new` first
  - Misty Valley, the wild course, the throttle and the controller all stay
  - the AI Game Lab's flight games are unchanged

## Global Constraints

- **Gameplay:** no change to how Sky Hoops plays. The course, hoops, gems, clouds, power-ups, throttle, levels, scoring, controller and saves all stay the same.
- **Worlds:** the six worlds stay: Misty Valley, Space, Cotton Sky, Ribbon River, Rainbow Hills, Treehouse.
- **Assets:** no downloaded models or textures; everything new is made in code. No synthesized sound effects.
- **UI:** brand colors only. The only new UI is the pause card's Picture row (Low, Medium, High), copied from Kart Rally.
- **Look:** bright and toy-like, never grey or realistic. Hoops must always stand out clearly.
- **Lighter than Ribbon Road:** Low holds 30 fps on a school-class machine. Draw calls stay at or under 90 on Medium and 60 on Low.
- **Low tier:**
  - pixel ratio capped at 1 (even on high-density screens)
  - no live shadow map, no post pass, no sun-ray sprite
  - half the world dressing
  - shorter view distance (camera far and fog)
- **No added wait:** the start check runs during the existing "Ready?" countdown.
- **Old look untouched:** without `?look=new` the page is byte-for-byte today's game (same scripts, same order). `flight.js` is not edited by this plan.
- **Download size:** `three.kit.min.js` stays under 603,445 bytes. The new look never loads `assets/vendor/three.min.js`.
- **Characters:** kids are never modeled in 3D.
- **Process:**
  - Commits list files explicitly and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never push without the owner's "push"; a release bumps `sw.js` CACHE_VERSION.
  - Python file writes use `newline=""` or bytes. `sky-hoops.html` is CRLF; keep it CRLF.

## Review Focus

1. **The old look must not change.** `/games/sky-hoops.html` without the flag loads r128 and `flight.js` exactly as today. Task 1's test pins the default script list.
2. **The engine arrives late in the new look.** The level strip snapshots and Start game run inside `CCS_FLIGHT_READY.then(...)`. Task 1 tests that the inline start code waits for it.
3. **Tier change mid-flight.** The governor dropping Medium to Low must turn off shadows, the post pass and the sun rays cleanly, with no leak. Repeated calls must be harmless. Task 2 tests `setQuality`'s early return and the shadow-map dispose.
4. **World change on the tour.** Each level re-skins and rebuilds the world. The kit's water, mist and sky pieces must be disposed with the level's bag (`LB`) and re-created per world. Task 5 tests that they are added through `LB.add`.
5. **Snapshots on weak devices.** The start page renders six level pictures. They must keep using `K.snap3D` (one shared offscreen renderer) and never open a WebGL context each. Task 1 checks that `flight-new.js` creates exactly one `WebGLRenderer` (in `run`).

---

### Task 1: Boot path, three names and the faithful port

**Files:**
- Modify: `scripts/build-three.mjs` (add `"DodecahedronGeometry", "AmbientLight", "GridHelper"` to `KIT_THREE_NAMES`). Regenerate `assets/vendor/three/0.160.0/three.kit.min.js`.
- Create: `games/kit3d/boot-flight.js`
- Create: `games/ai-game-lab/games/flight-new.js` (copy of `flight.js`, then the port changes)
- Modify: `games/sky-hoops.html` (script tags at lines 144-147 become the loader; start code wrapped)
- Test: `test/skyHoopsKit.test.js`; `test/kit3dThreeBuild.test.js` (also scans `flight-new.js`)

**Interfaces:**
- **`boot-flight.js`** (ES module):
  - imports `three.kit.min.js` and the kit modules `quality, perf, post, sky, shadows, contact, surface, bake, water, scatter`
  - sets `window.THREE` and `window.CCS_KIT`
  - loads `/games/pad-kit.js`, `/games/ai-game-lab/arcade-kit.js` and `/games/ai-game-lab/games/flight-new.js` in order as classic scripts
  - calls `window.CCS_FLIGHT_DONE()`
- **The page:**
  - sets `window.CCS_FLIGHT_LOOK` (`"new"` only with `?look=new`, else `"old"`)
  - creates `window.CCS_FLIGHT_READY` (a Promise) in both looks
- **`flight-new.js`:** sets `AGM.games.flight = { run, snapshot, supports, look:"new" }`.

- [ ] **Step 1: Write the failing tests** in `test/skyHoopsKit.test.js`:
  - `it("old look loads r128 and flight.js in today's order")`: the default branch writes `/assets/vendor/three.min.js`, `/games/pad-kit.js`, `/games/ai-game-lab/arcade-kit.js` and `/games/ai-game-lab/games/flight.js`, in that order.
  - `it("new look loads only the kit boot")`: the `look=new` branch references `/games/kit3d/boot-flight.js` and never `three.min.js`. The new look is on only when the address or `CCS_FLAGS.look` says `new`.
  - `it("start code waits for the engine")`: the page contains `CCS_FLIGHT_READY.then(`.
  - `it("the port keeps r128's colors and one renderer")`: `flight-new.js` contains `ColorManagement.enabled = false`, `LinearSRGBColorSpace`, `useLegacyLights = true` and `look:"new"`. It matches `new THREE.WebGLRenderer(` exactly once, and the snapshot still calls `K.snap3D(`.
  - In `kit3dThreeBuild.test.js`, add `flight-new.js` to the scanned files.
- [ ] **Step 2:** Run `npx vitest run test/skyHoopsKit.test.js test/kit3dThreeBuild.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Names and build: add the three names, then run `node scripts/build-three.mjs`. The printed size must stay under 603,445.
  - Write `boot-flight.js` modeled on `three-global.js`, without the kart, drivers or people.
  - Copy `flight.js` to `flight-new.js`. At the top: `THREE.ColorManagement.enabled = false`. On the renderer in `run`: `outputColorSpace = THREE.LinearSRGBColorSpace; useLegacyLights = true`.
  - Fix any 0.160 API differences the console shows. Most likely: `GridHelper` materials, and `ShaderMaterial` point sprites needing `gl_PointSize`, which they already have.
  - Page loader in `sky-hoops.html`, modeled on `kart-rally.html:158-167`. The default is old (`nl = f ? f.look === "new" : /[?&]look=new(&|$)/.test(location.search)`).
  - Wrap the page's start code in `CCS_FLIGHT_READY.then(function(){ ... })`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Then run `npx vitest run test/arcadePagesPad.test.js test/arcadeResume.test.js test/gameLoader.test.js test/gamePagePad.test.js test/kartRallyBoot.test.js`. Expected: PASS.
- [ ] **Step 5: Browser check.** Open localhost `/games/sky-hoops.html` and `?look=new`, after clearing the service worker cache.
  - The old look is unchanged, with no console errors.
  - The new look's start page shows all six level pictures, and one level flies.
  - Compare Misty Valley and Space between the looks: the colors and brightness must match.
- [ ] **Step 6:** Commit `scripts/build-three.mjs`, `assets/vendor/three/0.160.0/three.kit.min.js`, `games/kit3d/boot-flight.js`, `games/ai-game-lab/games/flight-new.js`, `games/sky-hoops.html`, `test/skyHoopsKit.test.js` and `test/kit3dThreeBuild.test.js`.

### Task 2: Quality tiers, the school-computer start check and the Picture row

**Files:**
- Modify: `games/ai-game-lab/games/flight-new.js` (the renderer setup in `run` and the frame loop)
- Modify: `games/sky-hoops.html` (the `#pauseOver` card gets the Picture row)
- Test: `test/skyHoopsKit.test.js` (new cases)

**Interfaces:**
- Consumes: `CCS_KIT.quality` (`TIERS`, `qualityGovernor`, `frameMeter`, `pickStartTier`) and `CCS_KIT.perf.mountPerf`.
- **Run object:** gains `setQuality(tier)` (`"low" | "medium" | "high"`) and a `quality` getter. `tierHooks` is a list of `fn(tier)` that later tasks push to.
- **Saved tier:** `localStorage["ccs-hoops-quality"]` = `{ tier, picked }`.
- **School hint:** before measuring, a device with `navigator.deviceMemory <= 4` or `navigator.hardwareConcurrency <= 4` starts on Low. The frame meter can then only keep it Low or raise it to Medium.
- **Low's view distance:** `camera.far` and fog far are scaled by `LOW_VIEW = 0.6`.
- **Low's dressing:** half density, read by the world builders through `W.lite`.
- **Picture row:** buttons `#qLow`, `#qMed` and `#qHigh` with `aria-pressed`, shown only when `CCS_FLIGHT_LOOK === "new"`. The labels and look are copied from Kart Rally's row.

- [ ] **Step 1: Write the failing tests:**
  - `flight-new.js` contains `pickStartTier(`, `qualityGovernor(`, `"ccs-hoops-quality"`, `deviceMemory` and `hardwareConcurrency`.
  - `setQuality`'s body starts with an early return on the same tier, and contains `shadowMap` and `dispose`.
  - `sky-hoops.html` has `id="qLow"`, `id="qMed"` and `id="qHigh"` inside `#pauseOver`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Model it on `race-new.js:995-1035`.
  - The start check runs during the "Ready?" intro.
  - The governor never steps up by itself.
  - `?perf=1` mounts the perf box and exposes `window.SH = { renderer, scene, camera, st, setQuality }`.
  - Low caps the pixel ratio at 1 with `Math.min(1, devicePixelRatio)`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Browser check.** Pause, pick each tier and resume. The picture changes, there are no console errors, and the tier survives a reload.
  - With `?perf=1`, note the draw calls in Misty Valley on Low and on Medium. Expected: ≤ 60 and ≤ 90.
  - If they are over, merge instanced meshes (record the change as a ruling) before moving on.
- [ ] **Step 6:** Commit `flight-new.js`, `sky-hoops.html` and `test/skyHoopsKit.test.js`.

### Task 2b: Detailed shapes (added 2026-12-30, owner: "the details is low quality")

**Files:** `flight-new.js` (a `DK` shape kit; the valley builder; `buildPlane`). **Test:** `test/skyHoopsKit.test.js`.

- **Shapes:** made in code, shaped with smooth noise, colors baked into the vertices, so each kind stays one instanced draw:
  - rock pillars: uneven crags, ledges, darker at the foot, moss at the top edge
  - grassy pillar caps
  - pines: a trunk under four ragged tiers, one instance each
  - mountains: forest, rock and snow peaks
  - a patchy meadow floor
- **Plane:** a smooth body, a cowling ring, a stripe, and rounded bevelled wings and tail.
- [x] Test: the valley uses `DK.pillar/cap/pine/mountain/meadow`, the plane uses `ExtrudeGeometry`, and `flight.js` is untouched.
- [x] Check: Misty Valley at 1280x763 on Medium; draw calls at or under 90.
- The other worlds get the same kit in Tasks 4-5 where they have rocks, trees or hills.

### Task 3: Light, sky and finish per world

**Files:**
- Modify: `flight-new.js` (the lights in `run` and `reskin`, and render through post)
- Test: `test/skyHoopsKit.test.js`

**Interfaces:**
- Consumes: `CCS_KIT.sky` (`bounceDir`, `sunRaysCanvas`, `sunRays`) and `CCS_KIT.post` (`makePost`, `gradeFor`, `bloomFor`).
- **The light:**
  - Each world gets one sun (`DirectionalLight`) and a bounce fill (`bounceDir` of the sun) on top of today's hemisphere light.
  - A per-world grade: Misty Valley warm morning, Space cool, Cotton Sky bright noon, River and Hills day, Treehouse golden.
- **Sun rays:** a sprite on Medium and High, never on Low. It matters most in Cotton Sky and Misty Valley.
- **Post:** on Medium and High, `makePost` with a gentle grade and low bloom (≤ 0.35). Low draws straight to the screen.

- [ ] **Step 1: Write the failing tests:**
  - The source contains `sunRays(`, `bounceDir(` and `makePost(`.
  - A `tierHooks.push` turns the rays and post off for `"low"` (string checks inside the hook body).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep every world brighter than or equal to the old look in the side-by-side check. Hoops keep their emissive glow.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Visual check.** Render all six worlds, old vs new on Medium, plus new on Low. Look at each: brighter or equal, hoops clear, and Low still finished-looking.
- [ ] **Step 6:** Commit `flight-new.js` and `test/skyHoopsKit.test.js`.

### Task 4: Shadows, contact shading and surfaces

**Files:**
- Modify: `flight-new.js` (the world builders for valley, hills, treehouse and river; renderer shadows)
- Test: `test/skyHoopsKit.test.js`

**Interfaces:**
- Consumes: `CCS_KIT.shadows.useSoftShadows`, `CCS_KIT.contact.contactShade`, `CCS_KIT.bake` (`bakeAO`, `aoToColors`) and `CCS_KIT.surface` (`detailFromMap`, `breakTiling`).
- **Shadows (Medium and High):**
  - The sun casts soft shadows on the ground, pillars and trees near the plane. The shadow camera follows the plane over a box of about 160 m.
  - The plane casts a shadow, so kids can read its height above the ground.
- **Every tier:**
  - baked corner shading (vertex colors) on rock pillars, ridges and tree cones
  - a soft dark contact disc under the plane on ground worlds (it is cheap)
- **Surfaces (Medium and High):** a code-made rock height map gives the pillars a normal and roughness. The ground gets `breakTiling` grass detail.

- [ ] **Step 1: Write the failing tests:**
  - The source contains `useSoftShadows(`, `contactShade(`, `aoToColors(` and `detailFromMap(`.
  - A tier hook sets `renderer.shadowMap.enabled = false` for `"low"`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Visual check.** Misty Valley and Rainbow Hills on Medium and Low.
  - The plane's shadow shows on the ground at a low dive.
  - The pillars look like rock, not flat grey.
  - Note the fps on Medium and Low.
- [ ] **Step 6:** Commit.

### Task 5: Water, mist and clouds

**Files:**
- Modify: `flight-new.js` (the valley lake, river water, Cotton Sky clouds, valley and river mist)
- Test: `test/skyHoopsKit.test.js`

**Interfaces:**
- Consumes: `CCS_KIT.water` (`rippleWater`, `makeMist`, `mistCards`, `MIST_TIERS`) and `CCS_KIT.sky` (cloud drift and tint).
- **Water:** the Misty Valley lake and the Ribbon River water use `rippleWater` on every tier. It is one shader and cheap.
- **Mist:** cards in Misty Valley and Ribbon River on Medium and High, with half as many on Low. All are created through `LB.add`, so a level change disposes them.
- **Cotton Sky:** its big clouds drift and take the world's tint.

- [ ] **Step 1: Write the failing tests:**
  - The source contains `rippleWater(` and `makeMist(`.
  - The mist and water geometries and materials are wrapped in `LB.add(` or `W.B.add(`, never a bare `new` (regex on the valley and river builders).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Tour check.** Fly levels 1→2→3 with `?look=new&perf=1`. After each change, `renderer.info.memory.geometries` must not keep growing (within ±10% from level to level).
- [ ] **Step 6:** Commit.

### Task 6: Owner checkpoint

- [ ] Run the full test suite (`npx vitest run --exclude ".worktrees/**"`). Expected: only the 4 known older failures.
- [ ] Make six screenshots on Medium (one per world), and Misty Valley on Low. Send them to the owner with the draw-call and fps numbers for Low and Medium.
- [ ] Ask the owner to try `/games/sky-hoops.html?look=new` on a school-type computer. Push only on "push", bumping `sw.js` CACHE_VERSION. The new look goes on for everyone only when the owner says so.

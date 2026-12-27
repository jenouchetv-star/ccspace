# CCS 3D Kit Phase 3: Kart Rally on the Kit, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kart Rally gets the kit's new look behind `?look=new`: three.js 0.160 (trimmed), detailed clear-coat karts, the quality tiers and Picture row, richer light, shadows, surfaces, world dressing per world, water, sky and finish. Its gameplay and all six worlds stay exactly as they are.

**Architecture:** The old engine (`games/ai-game-lab/games/race.js`, three r128) stays untouched and keeps serving the normal page. A copy, `race-new.js`, runs on a trimmed three.js 0.160 that a small module (`games/kit3d/three-global.js`) puts on `window.THREE`. It is loaded only when `?look=new` is on. `race-new.js` keeps the `AGM.games.race = { run, snapshot, supports }` contract and pulls kit modules in through `window.CCS_KIT`, which the same boot module fills. The first port is pixel-faithful (legacy color and light settings). Each later task then upgrades one part of the look and is checked with renders of all six worlds.

**Tech Stack:** three.js 0.160 (ES module, trimmed with esbuild into a committed file), plain classic scripts for the engine, the kit's ES modules, vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-ccs-3d-kit-design.md` (phase 3: "Kart Rally engine on the kit with the new karts, all six worlds")

## Global Constraints

- No change to how the game plays: steering, races, coins, power-ups, levels, scoring and saves stay the same.
- No new worlds or tracks. The six worlds stay: Space, Cotton Sky, Ribbon River, Rainbow Hills, Treehouse, Pinwheel Fields.
- No downloaded models or textures; everything new is made in code.
- No synthesized sound effects. Brand colors in any UI. No new UI except the pause card's Picture row (Low, Medium, High).
- Kart Rally stays bright and toy-like, never realistic or grey. Kids must always see the road clearly.
- Not a bigger download: the trimmed three build must be smaller than `assets/vendor/three.min.js` (603,445 bytes). The new look loads only the trimmed build, never both three builds.
- No longer wait before you can drive. Low holds 30 fps; draw-call budget at Medium is about 150.
- Low has no live shadow map. Depth of field never while driving.
- Without `?look=new` the page is byte-for-byte today's game (same scripts, same order).
- Kids (Chike and friends) are never modeled in 3D. The kart drivers stay generic helmeted drivers, as today.
- Commits list files explicitly and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push without the owner's "push". `games/_rr-check.html` and `docs/mockups/**` are never committed.

## Review Focus

1. **The old look must not change.** Opening `/games/kart-rally.html` without the flag must load r128 and `race.js` exactly as today. Task 2's test pins the default script list.
2. **The page starts before the engine is ready.** With `?look=new` the engine arrives a moment later (module load). The start page, snapshot and Play must wait for it, not throw. Task 2 adds a ready-promise test.
3. **Tier changes mid-race.** The governor dropping Medium → Low during a race must not leak GPU memory or leave shadows half-on. Task 4 tests that `setQuality` is idempotent and disposes the shadow map.
4. **World crossfade on a tour.** Dressing, water and sky per world must be swapped and disposed when the tour moves to the next world (the old engine crossfades between tracks). Task 8 tests that the world's dressing group is disposed on switch.
5. **Snapshot renders (start-page card) on weak devices.** Snapshots share one offscreen renderer (`AGM.kit` snap renderer). The new look must keep that single context and not open a second WebGL context per snapshot. Task 3 checks the snapshot path still uses the shared renderer.

---

### Task 1: Trimmed three.js build

**Files:**
- Create: `scripts/build-three.mjs`
- Create: `assets/vendor/three/0.160.0/three.kit.min.js` (generated, committed)
- Test: `test/kit3dThreeBuild.test.js`

**Interfaces:**
- Produces: `assets/vendor/three/0.160.0/three.kit.min.js`, an ES module that exports exactly the three.js names listed in `KIT_THREE_NAMES` (exported from `scripts/build-three.mjs`).
- `KIT_THREE_NAMES` must cover every `THREE.X` used by `race.js` and `arcade-kit.js` (today: Mesh, Color, MeshBasicMaterial, Vector3, DoubleSide, AdditiveBlending, Float32BufferAttribute, MeshLambertMaterial, Group, TorusGeometry, BufferGeometry, SphereGeometry, PlaneGeometry, CylinderGeometry, BufferAttribute, RepeatWrapping, PointsMaterial, Points, MeshStandardMaterial, ConeGeometry, CanvasTexture, WebGLRenderer, SpriteMaterial, Sprite, Scene, PerspectiveCamera, OctahedronGeometry, MeshPhongMaterial, IcosahedronGeometry, Fog, CircleGeometry, BackSide, TextureLoader, Shape, Quaternion, Object3D, MixOperation, Matrix4, Matrix3, InstancedMesh, HemisphereLight, ExtrudeGeometry, Euler, DirectionalLight, CubeTexture, ClampToEdgeWrapping, CatmullRomCurve3, BoxGeometry, AddOperation), plus whatever the kit modules this plan uses need (MeshPhysicalMaterial, WebGLRenderTarget, ShaderMaterial, ColorManagement, LinearSRGBColorSpace, SRGBColorSpace, PCFSoftShadowMap, ACESFilmicToneMapping, DataTexture, HalfFloatType, DepthTexture, OrthographicCamera, Vector2, Vector4, Box3, Sphere, Frustum, LOD, MathUtils, Clock, Raycaster, InstancedBufferAttribute, LinearFilter, NearestFilter, RGBAFormat, UnsignedByteType, NoToneMapping, FrontSide, NormalBlending).

- [ ] **Step 1: Write the failing test** `test/kit3dThreeBuild.test.js`:
  - `it("exports every name the race engine uses")`: read `race.js` and `arcade-kit.js`, collect `/THREE\.([A-Z][A-Za-z0-9]*)/g`, and expect each to be in `KIT_THREE_NAMES`.
  - `it("is smaller than the r128 build")`: `statSync("assets/vendor/three/0.160.0/three.kit.min.js").size < 603445`.
  - `it("exports the listed names")`: `await import(".../three.kit.min.js")`, then for each name expect `mod[name]` to be defined.
- [ ] **Step 2:** Run `npx vitest run test/kit3dThreeBuild.test.js`. Expected: FAIL (the file doesn't exist yet).
- [ ] **Step 3: Implement `scripts/build-three.mjs`:**
  - Export `KIT_THREE_NAMES`.
  - When run directly, write an entry `export { ...names } from "<repo>/assets/vendor/three/0.160.0/three.module.min.js"` to a temp file.
  - Bundle it with esbuild `{ bundle: true, format: "esm", minify: true, treeShaking: true }` into `three.kit.min.js`.
  - Print the size.
- [ ] **Step 4:** Run `node scripts/build-three.mjs`, then the test. Expected: PASS, and the printed size is under 603,445. If it isn't under the limit, record that as a ruling, and start Task 2 only after the owner sees the number.
- [ ] **Step 5:** Commit `scripts/build-three.mjs`, `assets/vendor/three/0.160.0/three.kit.min.js` and `test/kit3dThreeBuild.test.js`.

### Task 2: The `?look=new` boot path

**Files:**
- Create: `games/kit3d/three-global.js`
- Modify: `games/kart-rally.html:144-148` (script tags) and its inline start code
- Test: `test/kartRallyBoot.test.js`

**Interfaces:**
- Consumes: `three.kit.min.js` (Task 1) and `readFlags` (`games/kit3d/flags.js`).
- Produces:
  - `games/kit3d/three-global.js` (ES module): imports the trimmed three plus the kit modules used by later tasks, then sets `window.THREE` and `window.CCS_KIT = { post, sky, shadows, contact, surface, bake, foliage, scatter, props, water, quality, perf, kart, kartWorlds }`. Each later task adds its own entry.
  - It then loads `/games/pad-kit.js`, `/games/ai-game-lab/arcade-kit.js` and `/games/ai-game-lab/games/race-new.js` in that order as classic scripts.
  - Finally it resolves `window.CCS_RACE_READY`, a Promise the page creates before any engine script runs.
  - The page creates that Promise in both looks. In the old look it resolves right after the old scripts' `onload`.

- [ ] **Step 1: Write the failing test** `test/kartRallyBoot.test.js`:
  - It reads `kart-rally.html`.
  - `it("old look loads r128 and race.js")`: the default branch lists `/assets/vendor/three.min.js`, `/games/pad-kit.js`, `/games/ai-game-lab/arcade-kit.js` and `/games/ai-game-lab/games/race.js`, in that order.
  - `it("new look loads only the trimmed build")`: the `look=new` branch references `/games/kit3d/three-global.js` and never `three.min.js`.
  - `it("start code waits for the engine")`: the inline start code contains `CCS_RACE_READY.then(`.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Replace the four static script tags with a tiny inline loader. Without the flag it writes the same four tags with `async=false` in the same order. With the flag it adds `<script type="module" src="/games/kit3d/three-global.js">`.
  - Wrap the page's start code in `CCS_RACE_READY.then(() => { ... })`.
  - Copy `race.js` to `games/ai-game-lab/games/race-new.js` unchanged; Task 3 changes the copy.
- [ ] **Step 4:** Run the test. Expected: PASS. Run `npx vitest run test/arcadeKitPad.test.js`. Expected: PASS (it still reads `race.js`).
- [ ] **Step 5: Browser check.**
  - Copy the page to `games/_kr-check.html` and test it on localhost (the copy isn't committed).
  - Without the flag: same as live, with no console errors.
  - With `?look=new`: the start page and a race run. The colors may differ until Task 3.
- [ ] **Step 6:** Commit `games/kit3d/three-global.js`, `games/kart-rally.html`, `games/ai-game-lab/games/race-new.js` and `test/kartRallyBoot.test.js`.

### Task 3: Faithful port to 0.160

**Files:**
- Modify: `games/ai-game-lab/games/race-new.js` (renderer setup near line 911, the snapshot near 1378, and texture creation)
- Test: `test/kartRallyNew.test.js`

**Interfaces:**
- Produces: `race-new.js` sets `AGM.games.race = { run, snapshot, supports:{ startAt:true, big:true }, look:"new" }`. `run(c, canvas, hud, onEnd)` returns the same object as today, with `pause`, `st` and `stop`.

- [ ] **Step 1: Write the failing test** `test/kartRallyNew.test.js` (it reads the source as text, like `arcadeKitPad.test.js`):
  - The contract line contains `look:"new"`.
  - The source contains `ColorManagement.enabled = false`, `LinearSRGBColorSpace` and `useLegacyLights = true`.
  - `snapshot` still calls `K.snap3D(`; it doesn't create its own `WebGLRenderer`.
  - Every `THREE.X` in `race-new.js` is in `KIT_THREE_NAMES`.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - At the top of `race-new.js`: `THREE.ColorManagement.enabled = false`.
  - On each renderer, including `snapRenderer` when `AGM.kit` runs under 0.160: `outputColorSpace = THREE.LinearSRGBColorSpace` and `useLegacyLights = true`. In `arcade-kit.js`, guard both settings with `if ("outputColorSpace" in r)`, so r128 is untouched.
  - Fix any API differences the console shows in a full race.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Visual check.**
  - Render each of the six worlds' start line, old vs `?look=new`, side by side in the browser.
  - Look at each pair: they must match (same colors and brightness).
  - Drive one full race with `?look=new&perf=1` and note the draw calls and fps.
- [ ] **Step 6:** Commit `race-new.js`, `arcade-kit.js` and `test/kartRallyNew.test.js`.

### Task 4: Quality tiers, start check and the Picture row

**Files:**
- Modify: `race-new.js` and `games/kart-rally.html` (the pause card)
- Test: `test/kartRallyNew.test.js` (new cases)

**Interfaces:**
- Consumes: `CCS_KIT.quality` (`TIERS`, `qualityGovernor`, `frameMeter`, `pickStartTier`) and `CCS_KIT.perf.mountPerf`.
- Produces:
  - The run object gains `setQuality(tier)` (`"low" | "medium" | "high"`) and a `quality` getter.
  - The saved tier lives in `localStorage["ccs-kart-quality"]` as `{ tier, picked }`.
  - The pause card gets the Picture row: buttons `#qLow`, `#qMed`, `#qHigh`, with `aria-pressed`, styled like Ribbon Road's `.qlabel` row.

- [ ] **Step 1: Write the failing tests.**
  - The source contains `pickStartTier(`, `qualityGovernor(` and `localStorage.getItem("ccs-kart-quality")`.
  - `kart-rally.html` has `id="qLow"`, `id="qMed"` and `id="qHigh"` inside `#pauseOver`, only in the new look (the row is hidden unless `CCS_RACE_LOOK === "new"`).
  - `setQuality` returns early when the tier is unchanged, and calls `renderer.shadowMap` dispose logic when going to Low (string check for the `dispose` call in its body).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The start check runs during the existing countdown (no extra wait).
  - The governor runs per frame and never rises on its own.
  - `?perf=1` mounts the perf box.
  - `setQuality` sets the pixel ratio from `TIERS` and toggles everything later tasks register through a `tierHooks` list (`tierHooks.push(fn)`; `setQuality` calls each with the new tier).
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Browser check.** Pause, pick each tier, and resume. Expected: the picture changes, there are no console errors, and the chosen tier is still selected after a reload.
- [ ] **Step 6:** Commit the changed files.

### Task 5: The detailed kart (`kit3d/kart.js`)

**Files:**
- Create: `games/kit3d/kart.js`
- Modify: `race-new.js` (`kartKit` and `makeKart` use it), `games/kit3d/three-global.js`
- Test: `test/kit3dKart.test.js`

**Interfaces:**
- Produces `buildKart(THREE, merge, { color, skin, suit, glow, lod, tier })`. It returns:
  - `{ root, body, wheels, steer, flames, bubble, under, materials }`
  - with the same field meanings and positions as `makeKart` today: wheel centers at (±0.98, 0.46, 0.9 / −0.95), flames at z −1.92, and `r` unchanged.
- Also `KART_LOD = { near: 0, far: 1 }` and `kartPaint(THREE, color, { clearcoat })`, which returns a `MeshPhysicalMaterial` with `clearcoat` 1 and `clearcoatRoughness` 0.08 when `clearcoat` is true, else a `MeshStandardMaterial`.
- Kart look, within the spec:
  - a rounded body (lathe/extruded, no boxes for the shell);
  - an open seat with the helmeted driver: body, arms, steering wheel, round head, helmet with a stripe, dark visor;
  - chunky tires with tread (a canvas normal map made in code);
  - clear-coat paint in today's kart colors (`#FF4F6E`, `#3D8BFF`, `#2FD39B`, `#FFC23D`).
- Clear coat goes on the player's kart at Medium and on every kart at High; Low uses `MeshStandardMaterial`.
- Rivals more than 60 m away use the `far` LOD (under 40% of the near triangles).

- [ ] **Step 1: Write the failing test** `test/kit3dKart.test.js`, using the foliage test's three mock:
  - `buildKart` returns 4 wheels and 2 steer groups.
  - The front-left wheel's world position is (0.98, 0.46, 0.9) within 0.01.
  - The far LOD has under 40% of the near triangle count.
  - The near kart has at most 6 draw calls (meshes).
  - `kartPaint(..., { clearcoat:true }).clearcoat === 1`.
  - The same inputs give the same vertex count every time.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3: Implement** `kart.js`, then switch `makeKart` in `race-new.js` to `CCS_KIT.kart.buildKart`. Register a tier hook that swaps paint materials (clear coat by tier) and an LOD swap in the frame loop by distance.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Visual check.** Close-up renders of all four karts (front three-quarter, side, rear) at Low and High. They should be rounded, glossy, read as toys, and the wheels should spin and steer while driving. Fix what looks wrong before going on.
- [ ] **Step 6:** Commit.

### Task 6: Light, color and finish per world

**Files:**
- Modify: `race-new.js`, `games/kit3d/post.js` (add world grades), `games/kit3d/sky.js` (add world bounce colors)
- Test: `test/kit3dPost.test.js` and `test/kit3dSky.test.js` (new cases)

**Interfaces:**
- Produces:
  - `post.js` gains `WORLD_GRADES` (one entry per world key: `space`, `sky`, `river`, `hills`, `treehouse`, `pinwheel`) and `gradeForWorld(key)`, falling back to `GRADES.day`.
  - `sky.js` gains `worldBounce(key)`, which returns `{ color, intensity }`.
- `race-new.js` switches the new look to proper color management: `ColorManagement` on, `SRGBColorSpace` output, `useLegacyLights` false, and every `CanvasTexture` set to `SRGBColorSpace`. Light intensities are rescaled so each world is at least as bright as in Task 3.
- `makePost` (bloom plus grade) runs on Medium and High; Low draws straight to the screen.

- [ ] **Step 1: Write the failing tests.**
  - `gradeForWorld("treehouse")` differs from `GRADES.day`.
  - `gradeForWorld("unknown")` equals `GRADES.day`.
  - Every `WORLD_GRADES` entry keeps saturation ≥ 1 (bright and toy-like, never grey).
  - `worldBounce` returns a color for all six keys.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Visual check.**
  - Render the six worlds, Task 3 vs now, at Medium; then Low.
  - Every world must look at least as bright and colorful, with the road clearly readable.
  - Note the draw calls at Medium; they must stay ≤ 150.
- [ ] **Step 6:** Commit.

### Task 7: Shadows and contact shading

**Files:**
- Modify: `race-new.js`
- Test: `test/kartRallyNew.test.js` (new cases)

**Interfaces:**
- Consumes: `CCS_KIT.shadows.useSoftShadows`, `CCS_KIT.contact.groundContact` and `TIERS[tier].shadowSize`.

**What each tier gets:**
- **Low:** no shadow map. The karts' `under` blob shadow stays, and props get baked contact shading (`groundContact` on their materials).
- **Medium:** one sun shadow box (about 90 m) that follows the player's kart, `shadowSize` 1024, with the karts and big props casting.
- **High:** a wider box (about 160 m) at 2048.
- On every switch the shadow map is disposed and rebuilt through the tier hook.

- [ ] **Step 1: Write the failing tests.**
  - The source sets `renderer.shadowMap.enabled = false` in the Low branch of the tier hook.
  - The sun shadow camera follows the player (a string check for the update in the frame loop).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Visual check.**
  - Karts and props in two worlds at each tier.
  - Medium and High: soft shadows on the road.
  - Low: no shadow map, but things still look grounded.
  - fps on Low must be unchanged from Task 6.
- [ ] **Step 6:** Commit.

### Task 8: Surfaces, corner shading and world dressing

**Files:**
- Create: `games/kit3d/kartWorlds.js`
- Modify: `race-new.js` (`buildWorld` and `dress`), `games/kit3d/three-global.js`
- Test: `test/kit3dKartWorlds.test.js`

**Interfaces:**
- Produces `kartWorlds.js`:
  - `WORLD_SETS`, keyed by world, lists the themed pieces made from rules (no downloads):
    - Space: domes and antennas;
    - Cotton Sky: cloud puffs and balloon posts;
    - Ribbon River: reeds and little docks;
    - Rainbow Hills: rainbow arches and flower clumps;
    - Treehouse: treehouse huts on trunks, plus leafy trees from `foliage.js`;
    - Pinwheel Fields: pinwheels and hay rolls.
  - `planDressing(worldKey, trackSamples, { tier, seed })` returns `[{ kind, x, z, rot, scale }]`:
    - nothing within `OUTER` (12.5) of the road center, so pieces never touch the track;
    - the count by tier comes from `scatter.DENSITY`, with Low under High;
    - the same seed gives the same plan.
  - `buildDressing(THREE, merge, plan, worldKey)` returns `{ group, dispose() }`, using instanced meshes (one draw call per kind).
- Surfaces: `surface.detailFromMap` on the road and ground materials (normals and roughness from their own color maps); `bake.bakeAO` on the walls and the bigger static pieces.

- [ ] **Step 1: Write the failing tests:**
  - every world key has a `WORLD_SETS` entry;
  - no planned piece is within 12.5 of any track sample;
  - Low's count is less than High's;
  - the plan is deterministic for a given seed;
  - `buildDressing` makes at most one mesh per kind;
  - `dispose()` disposes every geometry it made (spy on `dispose`).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** On a tour, the world switch calls the old world's `dispose()` before building the next one.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Visual check.**
  - All six worlds, a wide shot and a driving shot each.
  - The dressing must fit the world, stay off the road, never look grey, and the road must stay clear.
  - Draw calls at Medium must stay ≤ 150.
  - One tour of two tracks with `?perf=1`: memory must be stable after the switch (`renderer.info.memory`).
- [ ] **Step 6:** Commit.

### Task 9: Water, mist, sky and speed

**Files:**
- Modify: `race-new.js`
- Test: `test/kartRallyNew.test.js` (new cases)

**Interfaces:**
- Consumes: `water.rippleWater`, `water.makeMist`/`MIST_TIERS`, `sky.sunRays`/`raysFor`, `cells.cellRegistry`/`groupByCell` and `post.speedBlur` (kept gentle, 0.008 strength as in Ribbon Road).

**What this task adds:**
- **Water:** Ribbon River's river (`riverX`) gets rippling water with drifting mist cards from Medium up; Cotton Sky gets low cloud mist.
- **Sky:** cloud drift on all tiers, and sun rays from Medium up.
- **Speed tools:**
  - dressing and track pieces are grouped into cells along the track, so the camera skips cells it can't see;
  - static pieces are merged per cell and material;
  - Low's draw distance comes from `TIERS`.

- [ ] **Step 1: Write the failing tests.**
  - Mist is created only when `MIST_TIERS[tier] > 0`.
  - The world's static meshes are registered with a `cellRegistry` (a string check for `cellRegistry(`).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Measure.**
  - Full races in Ribbon River and Treehouse at Low, Medium and High, with 4x CPU slowdown on Low.
  - Low must be ≥ 30 fps; Medium ≤ 150 draw calls.
  - Record the before (Task 3) and after numbers in `games/kit3d/README.md` under "Phase 3 results (Kart Rally)".
- [ ] **Step 6:** Commit the changes and the README.

### Task 10: Owner checkpoint

- [ ] **Step 1:** Run `npx vitest run test/kit3d test/kartRally test/arcadeKitPad`. Expected: all pass.
- [ ] **Step 2:** Make a screenshot sheet: the six worlds, old vs new (Medium), plus kart close-ups. Send it to the owner with SendUserFile.
- [ ] **Step 3:** Tell the owner how to try it: `https://www.chikescreativespace.com/games/kart-rally.html?look=new`, once they say "push" (it ships behind the flag, so families keep the old look). Stop here; do not push.

# Ribbon Road (3D) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Ribbon Road with a 3D chase-camera driving game in a real-looking town that teaches kids to read a map and use a GPS through errands, with checkpoint races as the reward.

**Architecture:** One page (`games/ribbon-road.html`) loads ES modules from `games/ribbon-road/js/`. Everything that decides something (the road graph, routing, directions, driving, errands, stars, saves, report messages) lives in pure modules with no DOM and no three.js, so vitest imports them directly. Rendering (three.js 0.160 module build, already vendored at `/assets/vendor/three/0.160.0/three.module.min.js`), HUD (DOM plus 2D canvas) and input sit on top and only read state. The town is data (`data/town.json`), so the slice district and the full town are the same code.

**Tech Stack:** three.js 0.160 (ES module, vendored), plain JS ES modules, vitest 2, games/pad-kit.js (window.CCSPad), Kokoro clips recorded with scripts/record-lines.mjs, Higgsfield (Seedream) for facade and sign images.

**Spec:** docs/superpowers/specs/2026-12-23-ribbon-road-3d-design.md

## Global Constraints

- Replaces the old game completely: same page `games/ribbon-road.html`, same games row `game-ribbon-road`, free to play; the id stays in CONTROLLER_GAMES (index.html line ~7153).
- Grades 2 to 5. Speed in MPH, distances in miles (US). North is the same way in the world everywhere (world -Z is north).
- No damage, no crashes, no police, no people walking in the streets, nothing mean. Touching a car or wall is a soft bump.
- Not a copy of any real game: no copied cars, HUD art, logos, names or look.
- No synthesized sound (no Web Audio beeps; do not use games/game-sound.js). The only sound is the recorded Kokoro voice at 80% volume, silent when the site's sound is off (`window.CCS_SOUND === "on"` or `localStorage["ccs-sound"] === "on"`, the same check as the loader in games/kart-rally.html).
- House UI rules: the logo loading screen block (copy from games/kart-rally.html), Play buttons blue `#1273B0`, pill-rounded buttons, brand colors for HUD accents, no emojis, no all-caps headings, sentence case.
- Controller via games/pad-kit.js: stick steers, RT gas, LT brake/reverse, A handbrake, Y back on the road, Back the map, Start pause. Keyboard: arrows/WASD, Space handbrake, M map, R back on the road, Esc pause. Touch: steer left, gas/brake right, map button.
- Errands: 7 skill steps × 2 errands = 14, plus 3 races. Stars per errand: arrived; no wrong turns; distance within 115% of the shortest route. Hint turns the GPS line back on for that errand and removes one star (best 2). Rerouting after a wrong turn only in steps 1 and 2. Every errand can always be finished. Races unlock by finishing errands, whatever the stars (race 1 after step 2, race 2 after step 4, race 3 after step 6).
- Parent report: each finished errand posts `{ ccsAnswer: {...} }` to `window.parent` in the shape `answerFromMessage` (assets/lib/progress.js) accepts, game `"ribbon-road"`. Progress is kept on the device, keyed per child when `window.CCS_NAME` is set.
- Must run smoothly on a school Chromebook: 30 fps or better at the Low quality setting.
- Never download a car model or any third-party file without the owner's OK (Task 4 asks). Never push; commit with explicit file lists.

## Review Focus

1. A long frame (tab hidden then shown, a slow Chromebook hitch): the car must not tunnel through a wall or fly off a bridge. Pinned by `step clamps a 2 second frame` in Task 3.
2. Driving across a spot where a bridge passes over a road: the car stays on its own level, never snaps up or down. Pinned by `car on the bridge stays on the bridge over the crossing` in Task 3.
3. Driving backwards or making a U-turn on the planned road counts as no wrong turn; turning onto another street does. Pinned by `u-turn on the route is not a wrong turn` in Task 6.
4. The controller is unplugged mid-drive: the car coasts to a stop, nothing is stuck held. Pinned by `unplugged pad releases gas and steer` in Task 4.
5. A slow machine: after 3 seconds under 28 fps the game drops one quality step by itself. Pinned by `quality drops after 3 slow seconds` in Task 11.

---

## File map

| File | Responsibility |
|---|---|
| `games/ribbon-road.html` | Page shell: loader, start page, HUD DOM, overlays, touch pad, module entry |
| `games/ribbon-road/data/town.json` | Streets, intersections, ramps and bridges, landmarks, districts |
| `games/ribbon-road/data/errands.json` | 14 errands and 3 races |
| `games/ribbon-road/js/town.js` | Pure: builds the road graph from town.json; position lookups |
| `games/ribbon-road/js/route.js` | Pure: shortest path, miles, turn list, direction words |
| `games/ribbon-road/js/drive.js` | Pure: car physics on the road graph |
| `games/ribbon-road/js/errands.js` | Pure: errand and race state, wrong turns, stars, unlocks |
| `games/ribbon-road/js/save.js` | Pure: device save and report messages |
| `games/ribbon-road/js/lines.js` | Pure: which voice clips say a direction |
| `games/ribbon-road/js/scene.js` | three.js: town meshes, lighting, sky, time of day, quality |
| `games/ribbon-road/js/cars.js` | three.js: player car, traffic, race cars |
| `games/ribbon-road/js/hud.js` | Minimap, speedometer, markers, errand card, positions, full map |
| `games/ribbon-road/js/input.js` | Keyboard, controller, touch into one `{steer, gas, brake, handbrake, ...}` |
| `games/ribbon-road/js/voice.js` | Plays clip sequences at 80% |
| `games/ribbon-road/js/main.js` | Loop, menus, wiring |
| `games/ribbon-road/README.md` | Controls, how to edit the town and errands, choices made |
| `scripts/ribbon-road-lines.mjs` | Lists every voice clip for record-lines.mjs |
| `assets/games/ribbon-road/` | Textures, facades, signs, voice clips, car model if approved |
| `test/ribbonRoad*.test.js` | Tests per pure module |

---

### Task 1: Clear out the rejected version; town data and road graph

**Files:**
- Delete: `games/ribbon-road/` (the untracked side-view build), `test/ribbonRoad.test.js`
- Create: `games/ribbon-road/data/town.json` (slice district only: Downtown, about 6 streets, one highway ramp and one bridge), `games/ribbon-road/js/town.js`
- Modify: `test/arcadePagesPad.test.js`, `test/arcadeResume.test.js` (drop `games/ribbon-road.html` from PAGES with a comment; the new game does not use arcade-kit)
- Test: `test/ribbonRoadTown.test.js`

**Interfaces:**
- Produces: town.json shape `{ nodes: [{id, x, z, y?}], roads: [{id, name, from, to, pts?: [[x,z],...], level: 0|1, oneWay?: true, kind: "street"|"highway"|"ramp"}], landmarks: [{id, name, node, x, z, district}], districts: [{id, name, color}] }`. Units are meters; -Z is north; `level` 1 is a bridge (height 7 m).
- Produces: `buildGraph(town) -> Graph` where `Graph = { nodes: Map<id,{id,x,z,y}>, edges: Map<id,Edge>, out: Map<nodeId, Edge[]> }` and `Edge = {id, road, name, from, to, pts: [[x,y,z],...], length, level, oneWay, kind}`. Two-way roads give two edges (`<road>:f`, `<road>:b`).
- Produces: `nearestEdge(graph, x, z, level?) -> {edge, t, dist, point:[x,y,z], heading}`, `pointAt(edge, t) -> {x,y,z,heading}`.

- [ ] **Step 1: Write the failing tests** in `test/ribbonRoadTown.test.js`, loading town.json with `fs`:
  - `every road joins two real nodes` — all `from`/`to` exist.
  - `two-way roads give two edges, one-way give one` — count edges = 2×twoWay + oneWay.
  - `a bridge crossing is not a junction` — the bridge road and the road under it share no node, and `out` of the nodes either side never offers the other road.
  - `nearestEdge prefers the asked level` — at the crossing point, `nearestEdge(g, x, z, 1).edge.level === 1` and with level 0 gives the street below.
  - `every landmark sits on a node` and `edge length is the polyline length` (within 0.01 m).
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadTown.test.js` — Expected: FAIL (module not found).
- [ ] **Step 3: Write town.json (slice) and town.js.** Ramps rise linearly from y 0 to 7 between their nodes; node `y` sets height. Edge heading is radians from north, clockwise.
- [ ] **Step 4: Run** the test — Expected: PASS. Also run `npx vitest run test/arcadePagesPad.test.js test/arcadeResume.test.js` — Expected: PASS.
- [ ] **Step 5: Commit** `git add games/ribbon-road/data/town.json games/ribbon-road/js/town.js test/ribbonRoadTown.test.js test/arcadePagesPad.test.js test/arcadeResume.test.js` then `git commit -m "Ribbon Road 3D: town data and road graph"` (with the Co-Authored-By line).

### Task 2: Routing, miles and directions

**Files:** Create `games/ribbon-road/js/route.js`; Test `test/ribbonRoadRoute.test.js`

**Interfaces:**
- Consumes: `Graph`, `Edge` from Task 1.
- Produces: `shortestPath(graph, fromNode, toNode) -> {edges: Edge[], meters}` (Dijkstra; respects oneWay; `null` when unreachable); `toMiles(m) -> number` (m / 1609.34, rounded to 0.1, shown as "0.4 mi"); `turnList(path) -> [{at: nodeId, turn: "left"|"right"|"straight"|"ramp-on"|"ramp-off", onto: streetName, compass: "north"|"east"|"south"|"west"}]` (turn from heading change: > +30° right, < -30° left, else straight; same street name = no entry); `sayTurn(step, words) -> string` with `words` one of `"gps"` ("Turn left on Oak Street"), `"compass"` ("Head east on Oak Street"); `distanceAlong(path, x, z) -> meters left`.

- [ ] **Step 1: Failing tests:** `one-way ramp is not driven backwards`; `route never turns at a bridge crossing` (route between nodes either side of the crossing goes the long way, not through it); `turn list for the sample route` (a hand-picked route in the slice gives the exact list, e.g. `[{turn:"right", onto:"Main Street", compass:"north"}, ...]` — write the expected list from town.json); `sayTurn words` (`"Turn left on Oak Street"`, `"Head east on Oak Street"`); `toMiles(644) === 0.4`.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadRoute.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement route.js.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** route.js and its test.

### Task 3: Driving

**Files:** Create `games/ribbon-road/js/drive.js`; Test `test/ribbonRoadDrive.test.js`

**Interfaces:**
- Consumes: `Graph`, `nearestEdge`, `pointAt` (Task 1).
- Produces: `TUNE = { maxMph: 45, highwayMph: 70, accel: 7, brake: 14, reverseMph: 12, steerRate: 2.4, grip: 0.92, handbrakeGrip: 0.6, curb: 5.5, bump: 0.4 }` (meters, seconds; curb = half road width for streets, 8 for highway); `makeCar(graph, nodeId, heading) -> Car {x,y,z,heading,speed,level,edge,offRoad}`; `step(car, input, graph, dt)` mutating car, where `input = {steer:-1..1, gas:0..1, brake:0..1, handbrake:bool}`; `backOnRoad(car, graph)`; `mph(car) -> number`.
- Rules: internal fixed step 1/120 s; `dt` is clamped to 0.1 s total per call; the car's level follows the edge it is on and only changes at a node where a ramp joins; height comes from the edge, so a bridge car never drops to the street below; going past `curb` from the centerline pushes back softly (speed × (1 - bump)), never stops dead.

- [ ] **Step 1: Failing tests:** `gas reaches 45 mph on a street and 70 on the highway` (simulate 20 s); `step clamps a 2 second frame` (one `step(..., 2)` moves no more than 0.1 s worth); `car on the bridge stays on the bridge over the crossing` (drive along the bridge across the crossing: `level` stays 1 and `y` stays ≥ 6.9); `curb bump slows but never stops` (steer hard into the curb at 30 mph for 1 s: speed > 10 mph and distance from centerline ≤ curb + 0.5); `backOnRoad faces along the road` (car placed 40 m off road: after, `offRoad === false` and heading within 1° of the edge heading).
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadDrive.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement drive.js.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: The slice you can drive (page, scene, car, camera, input)

**Files:** Replace `games/ribbon-road.html`; Create `games/ribbon-road/js/scene.js`, `cars.js`, `input.js`, `main.js`; Create `assets/games/ribbon-road/tex/` (asphalt, sidewalk, lane-line textures drawn to canvas at load is fine; Higgsfield facades come in Task 7); Test `test/ribbonRoadInput.test.js`

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces: `input.js`: `makeInput({pad, keys, touch}) -> {read(): Input, held(name): bool}` where `Input` adds `map, reset, pause` presses to the drive input; `mergeInput(keyboard, pad, touch) -> Input` (pure: largest |steer|, max gas/brake, OR of buttons). `scene.js`: `buildScene(renderer, graph, town, {time: "sunset"|"night", quality: "low"|"medium"|"high"}) -> {scene, update(car, dt), setTime(t), setQuality(q)}`. `cars.js`: `makePlayerCar(scene, choice) -> {mesh, sync(car)}`.
- Look (the point of this task): road ribbons as extruded meshes along edge polylines with an asphalt texture and painted lines (double yellow center, white edges, dashed lanes on the highway); concrete bridge deck with railings and pillars; sidewalks and curbs; buildings as boxes with window texture and emissive windows at night; instanced streetlights with warm point-light sprites (no real lights beyond the sun, a hemisphere light and up to 4 nearby point lights); sky gradient dome with a low sun; fog; `renderer.toneMapping = ACESFilmicToneMapping`; shadows only on High. Chase camera 6 m behind, 2.4 m up, lags with a spring, FOV 62° widening to 72° at top speed, plus thin speed streaks at high speed. Player car: a shaped low-poly coupe built in code (body, cabin glass, wheels, glowing tail lights) until the owner approves a model.

- [ ] **Step 1: Failing tests** in `test/ribbonRoadInput.test.js` for `mergeInput`: `keyboard and pad together take the larger steer`; `unplugged pad releases gas and steer` (pad state `{connected:false}` merged gives gas 0, steer 0 when no key held); `touch gas plus keyboard brake gives both`.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadInput.test.js` — Expected: FAIL.
- [ ] **Step 3: Build input.js, then the page, scene, car and main loop.** The page keeps the loader block and the `#bPlay` blue style from the current page; a start page with one button "Start driving" for now. Clamp `devicePixelRatio` to 1.5 (High), 1.25 (Medium), 1 (Low).
- [ ] **Step 4: Run** the test — Expected: PASS. Then verify in the preview (localhost:4321/games/ribbon-road.html): no console errors; drive the slice by keyboard; cross the bridge and drive under it; take a screenshot at sunset from behind the car.
- [ ] **Step 5: Commit** the page, the four modules, textures and the test.
- [ ] **Step 6: Ask the owner (stop here until answered):** show the screenshot, and ask permission to download (a) one or two CC0 realistic car models (name, source site, size, license for each) and (b) the three.js 0.160 post-processing add-ons (EffectComposer, RenderPass, UnrealBloomPass, OutputPass from the three npm package, about 60 KB) for glow. If either is declined, keep the built-in car and the sprite glow.

### Task 5: HUD (round minimap, GPS line, speedometer, markers, full map)

**Files:** Create `games/ribbon-road/js/hud.js`; Modify `games/ribbon-road.html` (HUD DOM), `main.js`; Test `test/ribbonRoadHud.test.js`

**Interfaces:**
- Consumes: `Graph`, `shortestPath`, `toMiles`, `distanceAlong`.
- Produces: `hud.js`: `makeHud(root, graph, town) -> {draw(state), openMap(), closeMap(), isMapOpen()}`; pure helpers `minimapTransform(car, size, metersAcross) -> (x,z) => [px,py]` (car at center, car heading up, north arrow angle = -heading) and `markerLabel(landmark, meters) -> "Library 0.4 mi"`.
- Look: minimap bottom-left, round, 180 px (140 px on phones), dark glass with the street network, the GPS route in brand blue, a white car arrow, a north arrow on the rim, the district name under it. Speedometer bottom-right: arc dial 0 to 80 with the MPH number large. Destination marker: a pin over the landmark with name and miles, kept on screen edge when off screen. Full map: whole town, every street name, landmark icons drawn in code, the car and the route; opens on M / Back / map button and pauses driving.

- [ ] **Step 1: Failing tests:** `minimap puts the car in the middle facing up` (point 50 m ahead of the car maps straight above center); `north arrow turns with the car` (heading 90° east gives arrow angle -90°); `markerLabel` (`markerLabel({name:"Library"}, 644) === "Library 0.4 mi"`; under 0.1 mi says `"Library, almost there"`).
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadHud.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement hud.js and wire it in main.js.**
- [ ] **Step 4: Run** — Expected: PASS; check in the preview that the minimap rotates with the car and the route line follows the roads (screenshot).
- [ ] **Step 5: Commit.**

### Task 6: Errands, stars and hints

**Files:** Create `games/ribbon-road/js/errands.js`, `games/ribbon-road/data/errands.json`; Modify `main.js`, `hud.js` (errand card, Hint button); Test `test/ribbonRoadErrands.test.js`

**Interfaces:**
- Consumes: `shortestPath`, `turnList`, `sayTurn`, `toMiles` (Task 2); `Car` (Task 3).
- Produces: errands.json entries `{id, step: 1..7, title, say, stops: [landmarkId,...], start: nodeId, time?: "night", help: "line"|"turns"|"map"|"compass"|"landmarks"|"overpass"|"none"}` and races `{id, title, unlockAfterStep, checkpoints: [nodeId,...], laps: 1, rivals: 3..5}`; `startErrand(graph, errand) -> Run`; `tick(run, car, graph) -> events[]` with events `{type:"turn-soon", step}`, `{type:"wrong-turn"}`, `{type:"reroute"}`, `{type:"stop-reached", stop}`, `{type:"done", stars}`; `useHint(run)`; `starsFor(run) -> 1|2|3`; `unlocked(progress, raceId) -> bool`.
- Rules (from the spec): wrong turn = the car enters an edge whose road is not on the current planned path (not counted in step 7, where any road is fine); driving the planned road in either direction is not a wrong turn; reroute only when `step <= 2`; star 2 = no wrong turns (step 7: no hint); star 3 = meters driven ≤ 1.15 × shortest; hint caps at 2 stars and turns on `help: "line"` for this run. Text for each `help` level: line = route drawn; turns = arrows plus `sayTurn(..., "gps")`; map = route only on the full map; compass = `sayTurn(..., "compass")`; landmarks = the errand's `say` text; overpass = map only, the errand crosses a bridge; none = nothing.
- This task puts **one** step-1 errand in the slice; the other 13 are written in Task 7 when their districts exist.

- [ ] **Step 1: Failing tests:** `stars: perfect run gets 3`; `wrong turn costs star 2`; `u-turn on the route is not a wrong turn`; `long way round loses star 3` (driven 1.2 × shortest); `hint caps at 2 even on a perfect run`; `reroute only in steps 1 and 2` (a step-3 run that goes off route emits `wrong-turn` but no `reroute`); `multi-stop errand needs the stops in order`; `race 1 unlocks after step 2 whatever the stars`.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadErrands.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement errands.js, the slice errand, the errand card and Hint button.**
- [ ] **Step 4: Run** — Expected: PASS; play the slice errand to the end in the preview and screenshot the 3-star card.
- [ ] **Step 5: Commit.**
- [ ] **Step 6: Owner checkpoint (stop):** send the owner screenshots (and a short screen recording if possible) of the slice: driving at sunset, the bridge, the minimap with the GPS line, the errand finish. Do not start Task 7 until the owner OKs the look. Record their notes in the ledger and fold them into Task 7.

### Task 7: The whole town and all 14 errands

**Files:** Modify `data/town.json` (4 districts: Downtown, Harbor, Maple Neighborhood, Riverside Park; 12 to 16 named streets; a ribbon highway loop through and around town with at least 2 bridge crossings and their on/off ramps; landmarks: library, school, fire station, park, harbor, grocery store, plus up to 2 more), `data/errands.json` (all 14), `scene.js` (district looks and landmark buildings, street-name signs at every intersection, traffic lights at the main downtown intersections (for looks only, they cycle but nothing enforces them), night mode); Create `assets/games/ribbon-road/facades/*.webp` and `signs/*.webp` (Higgsfield Seedream, see below); Test: extend `test/ribbonRoadTown.test.js` and `test/ribbonRoadErrands.test.js`

**Interfaces:** Consumes everything above; produces no new functions.

- Higgsfield: make about 8 facade images (brick shopfronts, glass office, harbor warehouse, houses, school, library, fire station, grocery) as straight-on, evenly lit, tileable-width building fronts, no people, no text, no logos, at 1K. Generate through higgsfield.ai in the built-in browser (the connector is read-only), Seedream model; never Publish or Share there. Landmark name signs are drawn in code (text on a canvas texture), so no AI lettering. Save as webp ≤ 200 KB each.

- [ ] **Step 1: Failing tests:** `whole town: every node reachable from every other` (strongly connected, respecting one-way); `at least 2 bridge crossings`; `every street has a name and every intersection has a sign entry`; `14 errands, 2 per step` and `every errand stop is reachable and its shortest route is 0.2 to 1.5 mi`; `step 6 errands cross a bridge` (their shortest path uses a level-1 edge).
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadTown.test.js test/ribbonRoadErrands.test.js` — Expected: FAIL.
- [ ] **Step 3: Draw the street layout as an ASCII sketch in the ledger first, then write town.json, errands.json, the district looks and night mode; make the facades.**
- [ ] **Step 4: Run** — Expected: PASS; drive each district in the preview at sunset and at night (screenshots).
- [ ] **Step 5: Commit** with the explicit list, assets included.

### Task 8: Traffic and races

**Files:** Modify `cars.js` (traffic and rivals), `errands.js` (race run), `hud.js` (position list, checkpoint marker), `main.js`; Test `test/ribbonRoadRace.test.js`

**Interfaces:**
- Consumes: `Graph`, `shortestPath`, `pointAt`, race entries from Task 6.
- Produces: `startRace(graph, race, playerCar) -> RaceRun`; `raceTick(run, cars, dt) -> events` with `{type:"checkpoint", n}`, `{type:"finish", place}`; `standings(run) -> [{name, place, isPlayer}]` ordered by checkpoints passed then distance to the next one; `driveAlong(path, s, speed, dt) -> s` for rivals and traffic.
- Traffic: 8 slow cars (25 mph) on random street loops, keep to the right lane, stop behind the player instead of hitting; touching one is a soft bump. Rivals: names from a fixed list of ordinary first names (Maya, Leo, Ava, Sam, Nora), speeds 85% to 100% of the player's top speed so a clean route wins; the GPS line is hidden in race 3.

- [ ] **Step 1: Failing tests:** `standings order by checkpoints then distance`; `rival that skips nothing finishes all checkpoints in order`; `race 3 hides the GPS line`; `player finishing first gets place 1`.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadRace.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS; run race 1 in the preview (screenshot with the position list).
- [ ] **Step 5: Commit.**

### Task 9: Voice

**Files:** Create `games/ribbon-road/js/lines.js`, `games/ribbon-road/js/voice.js`, `scripts/ribbon-road-lines.mjs`; Create `assets/games/ribbon-road/voice/*.mp3`; Test `test/ribbonRoadLines.test.js`

**Interfaces:**
- Consumes: `turnList` steps, errands.json, town.json.
- Produces: `clipsFor(step, words) -> string[]` (clip keys, e.g. `["turn-left", "on", "st-oak-street"]` or `["head", "dir-east", "on", "st-oak-street"]`); `errandClip(errand) -> string` (`"errand-<id>"`); `allLines(town, errands) -> [{key, text}]` (every clip any of the above can ask for). `voice.js`: `makeVoice(base) -> {say(keys), stop()}` playing the clips back to back at volume 0.8, only when sound is on, dropping a sequence that would start while one is still playing except errand lines.
- Recording: `node scripts/ribbon-road-lines.mjs > %TEMP%/rr-lines.json`, then `node scripts/record-lines.mjs %TEMP%/rr-lines.json assets/games/ribbon-road/voice` (Kokoro af_heart, the site's voice).

- [ ] **Step 1: Failing tests:** `every clip a turn can ask for is in allLines` (for every route between every pair of landmarks, every key from `clipsFor` is listed); `street names make one clip each`; `errand lines are listed`.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadLines.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement, then record the clips and check that the file count equals `allLines` length.**
- [ ] **Step 4: Run** — Expected: PASS; in the preview with sound on, an errand speaks its line and each turn (listen check by reading the network panel for the clip requests).
- [ ] **Step 5: Commit** (voice mp3s included).

### Task 10: Saves and the parent report

**Files:** Create `games/ribbon-road/js/save.js`; Modify `main.js`; Test `test/ribbonRoadSave.test.js`

**Interfaces:**
- Consumes: errand results `{errand, stars, wrongTurns, hinted, miles, shortestMiles}`.
- Produces: `saveKey(name) -> "ccs-ribbon-road" | "ccs-ribbon-road:<name>"`; `loadProgress(storage, name) -> {best: {[errandId]: stars}, raced: {[raceId]: place}}`; `recordErrand(progress, result) -> progress` (keeps the best stars); `answerFor(result, grade) -> ccsAnswer` with `game: "ribbon-road"`, `qid: "rr-" + errand.id`, `subject: "math"`, `level` from grade (K/1 → `k1`, 2/3 → `g23`, 4/5 → `g45`, none → `g23`), `correct: stars === 3`, `question: errand.title`, `answer: "Got there in <miles> mi (shortest <shortest> mi)"`, `skill` the step's skill name (`"Following a GPS"`, `"Turn-by-turn directions"`, `"Reading a map"`, `"Compass directions"`, `"Using landmarks"`, `"Overpasses and ramps"`, `"Planning a route"`), `hints: hinted ? 1 : 0`, `tries: 1 + wrongTurns` capped at 50.

- [ ] **Step 1: Failing tests:** `answerFor passes answerFromMessage` (import `answerFromMessage` from `assets/lib/progress.js`; the result is not null and keeps `skill`); `best stars are kept`; `each child gets their own save`; `a broken save loads as empty`.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadSave.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement; post with `window.parent.postMessage({ ccsAnswer }, "*")` only when framed, as games/balloon-pop-math.html does.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 11: Start page, menus, quality, README

**Files:** Modify `games/ribbon-road.html`, `main.js`, `scene.js`; Create `games/ribbon-road/README.md`; Test `test/ribbonRoadQuality.test.js` and the existing `test/gameLoader.test.js`

**Interfaces:**
- Produces: `qualityGovernor({startAt}) -> {frame(dt) -> "low"|"medium"|"high"}` (pure; drops one step after 3 seconds averaging under 28 fps; never raises by itself); the settings card lets the player pick quality and sunset/night.
- Start page: a sunset screenshot of the town behind a card; the errand ladder as 7 steps with stars earned; races with lock state ("Finish step 2 to unlock"); car color pick; Play button "Start driving". Pause: Keep driving, Restart errand, Map, Start page. How-to-play list including the controller line.

- [ ] **Step 1: Failing tests:** `quality drops after 3 slow seconds`; `quality holds at 40 fps`; `quality never goes below low`. Confirm `test/gameLoader.test.js` still passes for the new page.
- [ ] **Step 2: Run** `npx vitest run test/ribbonRoadQuality.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement the governor, start page, menus and README** (controls, how to edit town.json and errands.json, how to record voice, choices made: no sound effects, device saves, subject "math").
- [ ] **Step 4: Run** `npx vitest run test/ribbonRoad*.test.js test/gameLoader.test.js test/arcadePagesPad.test.js test/arcadeResume.test.js` — Expected: PASS. Preview check at 1366×768 and the mobile preset (touch pad shows); controller check with a fake gamepad through `navigator.getGamepads` override; screenshots.
- [ ] **Step 5: Commit**, then report to the owner with screenshots. Release (sw.js bump) only when the owner says "push".

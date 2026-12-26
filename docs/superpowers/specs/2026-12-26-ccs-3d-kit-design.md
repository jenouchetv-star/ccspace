# CCS 3D Kit: a better look for Ribbon Road and Kart Rally, on any computer

Owner request 2026-12-26. Approach A picked by the owner ("A").

## Why

The owner wants Ribbon Road and Kart Rally to look far richer, close to a modern racing game. Their two lists
are below. The hard rule is the owner's own: **"this should look good on any computer"**,
meaning a school Chromebook or a cheap laptop, not only a gaming PC. The owner added the speed list themselves
to keep it from lagging.

**Look list (owner):**
1. signed distance fields
2. procedural noise
3. normal mapping
4. ambient occlusion
5. soft directional shadows
6. high-poly karts with clear coat
7. procedural architecture
8. instanced foliage
9. world dressing
10. flow maps and mist
11. global illumination
12. volumetric clouds
13. god rays
14. a cinematic finish

**Speed list (owner):**
- frustum culling
- occlusion culling
- draw call batching
- level of detail
- light baking
- mesh quantization
- trim sheets
- tree shaking
- procedural generation

## Goals

- Both games look clearly better at every quality level, including Low.
- Low runs smoothly on the weakest computers kids use: at least 30 frames a second on a school Chromebook-class
  machine.
- One shared kit, so a fix or improvement reaches both games and later 3D games start from it.
- Kart Rally keeps its six colorful worlds and its gameplay. It gets the new look and new detailed karts.

## Non-goals

- No change to how either game plays: steering, races, errands, levels, scoring, reports and saves all stay the
  same.
- No new worlds, tracks, town layout or cars beyond the new kart models.
- No downloaded models or textures. Everything new is made in code or drawn by us.
- Other games are not moved onto the kit in this project.

## Anti-goals (a failure even if it "works")

- Any lag on a weak computer that the game didn't have before, or a longer wait before you can drive.
- A slideshow look: effects that blur, wash out or hide the road. Kids must always see the road clearly.
- Kart Rally turning realistic or grey. It stays bright and toy-like, just richer.
- A bigger download that makes loading slower.

## Constraints

- **Site rules:**
  - no synthesized sound effects
  - brand colors in any UI
  - no new UI unless needed
  - motion rules unchanged
- **Engine:** Ribbon Road runs three.js 0.160 as modules from `/assets/vendor/three/0.160.0/`. Kart Rally's
  engine is `games/ai-game-lab/games/race.js` (three r128, global `THREE`, about 140 KB). It is loaded by
  `games/kart-rally.html` and by the AI Game Lab's race games, through `AGM.games.race` (`run`, `snapshot`, the
  config fields). That contract must keep working.
- **Hosting:** the site is static files on Cloudflare, with no build step when it deploys.
- **Ribbon Road is a family-account game** stored in `portal_game_files` (`pg-ribbon-road`). It is re-uploaded
  after every edit to `supabase/private-games/ribbon-road.html`, and only on the owner's "push"/"upload".
  Kart Rally is a free public page.
- **Target device (owner, 2026-12-26):** the weakest computer the owner tests on is a 2024 HP laptop (corrected from 2019). Low must
  hold 30 fps there, and both games get a "before" measurement on it before any change.
- **Testing limit:** I have no real Chromebook. Speed is measured in the browser with CPU and GPU slowdown, plus
  a frame-time counter. The owner checks on real devices at the checkpoints.
- **Ribbon Road's quality governor** (`js/quality.js`): it drops a step below 28 fps, never rises by itself, and
  the pause menu lets the player pick. Kart Rally gets the same governor.

## Approaches

- **A. One shared 3D kit (picked).** Lift Ribbon Road's engine parts into `games/kit3d/`, add the speed tools
  and effects there, move Ribbon Road onto it and measure, then rebuild Kart Rally's engine on it.
  - Gains: one place to fix bugs, one look across both games, and future games start from it.
  - Cost: more work up front.
- **B. Upgrade each game on its own.** Ribbon Road improves sooner, but Kart Rally repeats most of the work and
  the two games drift apart.
- **C. Kart Rally first.** It's the bigger unknown, and Ribbon Road is where speed can be measured today.

## The design

### Quality tiers

Every effect has a version for each tier. Low is the floor that must hold 30 fps on a weak machine.

| Owner item | Low | Medium (start) | High |
|---|---|---|---|
| 1 SDF | Track/terrain shaping and soft-edged decals (puddles, road paint, shadows under props) computed once | same | same |
| 2 Noise | Terrain height, color variety, grass and wear, baked into vertex colors and textures at load | same | adds live detail noise up close |
| 3 Normal maps | Generated tileable normal maps on the road, walls and ground | same | stronger, more layers |
| 4 AO | Baked into vertex colors at load (corners, under eaves, tree bases) | same | adds light screen-space AO |
| 5 Soft shadows | Baked contact shadows only, no live shadow map | One sun shadow that follows the car (cascade-like) | Wider and sharper, two cascades |
| 6 Karts | Detailed kart mesh with a lower-detail version for rivals far away | Clear-coat paint (MeshPhysicalMaterial) on the player's kart | Clear coat on every kart |
| 7 Architecture | Kart Rally: themed buildings per world (treehouse huts, space domes) from rules. Ribbon Road: more variety from its existing generator. | same | same |
| 8 Foliage | Instanced trees, bushes, grass tufts, density by tier | more | most |
| 9 Dressing | Instanced props (fences, signs, rocks, flowers, benches), density by tier | more | most |
| 10 Flow and mist | Water textures moving along flow maps; layered fog cards | adds height fog | adds drifting mist |
| 11 GI | Baked bounce light: sky color from above, ground color from below, light probes per area | same | adds a live sky-light probe that follows time of day |
| 12 Clouds | Painted sky dome with moving noise layers | same, with more layers | True raymarched volumetric clouds, low resolution, upscaled |
| 13 God rays | Off | Soft see-through light-shaft shapes toward the sun | Screen-space radial light rays |
| 14 Finish | Tone mapping, color grade per world, gentle vignette | adds light bloom | adds subtle depth of field in menus and replays only, never while driving |

### Speed tools (all tiers)

- **Frustum culling:** chunk the world into cells so the engine's built-in culling skips whole cells (today
  much of the town is one merged mesh, so nothing gets skipped).
- **Occlusion culling:** a visibility table built once from the cell grid ("from this cell you can see these
  cells"). Ribbon Road uses its street grid and buildings; Kart Rally uses the track. No GPU queries.
- **Draw call batching:** merge static geometry per cell and per material; instance everything repeated.
  Budget at Medium: about 150 draw calls.
- **Level of detail:** 2 to 3 levels for buildings, trees, props and cars. Far trees become flat cards.
- **Light baking:** AO, bounce light and contact shadows baked into vertex colors when the world is built.
- **Mesh quantization:** store positions and normals in smaller number formats where it doesn't show, to cut
  memory on weak GPUs.
- **Trim sheets:** one shared atlas texture per game for walls, roofs, trims and windows, instead of a texture
  per style.
- **Tree shaking:** a local script (`scripts/build-three.mjs`, esbuild) builds a trimmed three.js with only what
  the kit uses. Its output file is committed under `assets/vendor/three/`, so the site still needs no build
  step when it deploys.
- **Procedural generation:** everything new is generated in code at load, keeping the download small. Generation
  must not lengthen the wait to start: spread across frames or done behind the existing loading screen.

### Kit layout (`games/kit3d/`, ES modules)

The engine-free parts are pure so the tests can drive them, the same as Ribbon Road today.

| Module | What it does |
|---|---|
| `quality` | Tier settings and the governor; moved from Ribbon Road |
| `cells` | World chunking, the visibility table, LOD switching |
| `bake` | AO, bounce light, contact shadows into vertex colors |
| `noise` | Value/simplex noise and SDF helpers |
| `textures` | Generated normal maps, trim sheet, flow maps |
| `sky` | Sky dome, cloud layers, volumetric clouds (High) |
| `post` | Tone map and grade, bloom, god rays, vignette, with no post pass at all on Low |
| `scatter` | Instanced foliage and dressing with density by tier |
| `kart` | The detailed kart model and its paint |

### Order of work and owner checkpoints

1. **Kit and speed tools, then Ribbon Road on the kit.** Measure frame times before and after, at each tier,
   with slowdown on. No visible change is expected yet, except it should run faster.
   - **Checkpoint:** owner tries it.
2. **Ribbon Road looks**, cheap to expensive, measuring after each.
   - **Checkpoint:** owner screenshots and a try on their weakest computer.
3. **Kart Rally engine on the kit** with the new karts, all six worlds.
   - **Checkpoint:** owner looks before push.
4. **Sky Hoops on the kit** (owner, 2026-12-26: "yes add Sky Hoops"). Its engine is
   `games/ai-game-lab/games/flight.js` (three r128, also the AI Game Lab's flight games). It moves to the kit the
   same way as Kart Rally, reusing the six worlds, and keeps its `AGM.games.flight` contract. Sky-heavy, so the
   clouds, god rays and mist matter most here. Its pause card gets the same Picture row.
   - **Checkpoint:** behind `?look=new`.

Tree shaking moves before step 3 (see My calls), so Kart Rally never ships heavier than it is today.

Nothing is pushed or uploaded without the owner's "push".

**Checkpoint testing (owner, 2026-12-26: "Yes"):**
- Each checkpoint is pushed live with the new look behind a hidden switch. Families keep the current look.
- The owner adds `?look=new` to a game's address to try the new look on any device. Ribbon Road gets it passed
  through the sealed frame.
- Old and new run side by side until the owner says to turn the new look on for everyone. Then the switch and
  the old path are removed.

## My calls (owner to check)

- **AI Game Lab race games get the new look too,** since they share Kart Rally's engine.
- **Kart Rally moves from three r128 to 0.160.** `race.js` becomes a small classic script that loads the kit as
  a module, so `AGM.games.race` keeps working for the AI Game Lab.
- **Low still has no live shadow map** (as today). The baked shadows make up for it.
- **Depth of field never while driving,** only in menus and replays.
- **Starting tier comes from a quick check.**
  - On a device's first visit, the kit runs a short frame-time check behind the loading screen and starts on the
    tier that device can hold. A weak computer starts on Low, so it never lags while the governor catches up.
  - The tier is remembered on the device and checked again each visit, so one slow moment never leaves a good
    computer stuck on Low.
- **Kart Rally's pause card gets the same Picture row as Ribbon Road** (Low, Medium, High). It's the only new UI.
  AI Game Lab race games use the same remembered tier and the same row.
- **Tree shaking comes before Kart Rally.** The trimmed three.js is built at the end of step 2, so Kart Rally's
  move to 0.160 doesn't make it a bigger download. The AI Game Lab's other 3D games stay on r128. A race game
  loads only the trimmed build, never both.

## Left to the builder

- Exact cell sizes, LOD distances and instance densities. These are tuned by measurement against the budgets
  above.
- How the bake is spread across frames.
- Cloud and god-ray shader details, within the tier limits.
- The kart's exact shape, within: rounded body, open seat with the driver, chunky tires with tread, clear-coat
  paint in the existing kart colors.

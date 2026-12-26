# CCS 3D Kit, Phase 1 (speed tools + Ribbon Road on the kit) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ribbon Road draws the same town faster, through a shared kit (`games/kit3d/`) of speed tools. The new
path runs only behind `?look=new`, with measured frame times before and after.

**Architecture:**
- Pure ES modules in `games/kit3d/`, with no `three` import, so vitest drives them: flags, quality,
  cells/visibility, bake, quantize, atlas.
- Ribbon Road's `scene.js` gets a second build path (`opts.look === "new"`) that uses them. The old path stays
  byte-for-byte as it is today until the owner turns the new look on.
- A `?perf=1` overlay shows fps, draw calls and triangles, so the owner can measure on their own laptop.

**Tech Stack:** three.js 0.160 (ES modules, importmap `"three"`), vitest 2, plain browser JS (no build step).

**Spec:** `docs/superpowers/specs/2026-12-26-ccs-3d-kit-design.md` (owner approved 2026-12-26). This plan is
phase 1 of that spec ("Kit and speed tools, then Ribbon Road on the kit"). Phases 2 and 3 get their own plans
after the owner's checkpoint.

**Speed tools: this phase and later**
- **In this phase:**
  - frustum culling (per-cell meshes)
  - occlusion culling
  - draw call batching (per cell)
  - level of detail as distance-based detail hiding
  - light baking (AO)
  - mesh quantization
  - trim sheets
- **In phase 2:**
  - mesh LOD levels (far tree cards, simpler far buildings), which arrive with the new foliage and buildings
  - tree shaking, at the end of phase 2, per the spec
- **Already in the town:** procedural generation.

## Global Constraints

- **Rollout:**
  - Nothing is pushed or uploaded without the owner's "push".
  - Checkpoints go live behind `?look=new`, and families keep the current look.
  - With no flag, Ribbon Road must behave exactly as today: same scene graph, same draw calls.
- **Expected change:** no visible change is expected in phase 1 ("it should run faster").
- **Content rules:**
  - No downloaded models or textures.
  - No synthesized sound effects.
  - No new UI except the `?perf=1` overlay, which is owner-only and unbranded.
- **Speed targets:**
  - Low must hold at least 30 fps on the owner's 2024 HP laptop.
  - Draw call budget at Medium is about 150.
- **Quality governor:** steps down below 28 fps over 3 s (`SLOW_FPS = 28, WINDOW = 3, SKIP = 0.5`) and never
  steps up by itself.
- **Starting tier:**
  - On each visit, a short frame-time check behind the loading screen picks the tier: Low if the device can't
    hold 30 fps, otherwise Medium.
  - High is reached only by the player's pick.
  - A player-picked tier is always kept.
- **Repo rules:**
  - Branch `sound-space`; commit with explicit file lists.
  - End every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never commit the files listed as "never commit" in memory (portal functions, show-poster, docs/mockups, ...).
- **Ribbon Road page:** `supabase/private-games/ribbon-road.html` is stored in `portal_game_files`
  (`pg-ribbon-road`). Re-upload it only on the owner's go-ahead, and only if that file changed.
- **Testing on localhost:** a localhost sealed frame can't load module scripts. To check the game, use an
  untracked top-level copy, `games/_rr-check.html` (a copy of `supabase/private-games/ribbon-road.html`), at
  `http://localhost:4321/games/_rr-check.html?look=new&perf=1`. Delete it before committing. Never call
  `localStorage.clear()` on localhost:4321.

## Review Focus

1. **On a bridge or overpass** (car `level === 1`, about 7 m up), the cells you can see over low houses must
   still be drawn. Visibility built only at street level would pop buildings in and out. Test in Task 3.
2. **The start page, garage and full-map cameras** sit high above the town. With the camera above
   `OPEN_SKY_Y`, every cell inside the draw distance must be drawn, with no occlusion. Test in Task 3.
3. **Night time:** baked corner shading must not touch window glow (emissive). Lit windows look the same at
   night with and without the new look. Test in Task 4: the AO multiplies base color only. Check by eye in
   Task 7.
4. **No flag on the site URL means exactly the old game.** `withFlags` adds nothing when the address has neither
   `look=new` nor `perf=1`, and a stale flag tag in stored code is stripped. Test in Task 1.
5. **Changing quality mid-game** (pause menu, or the governor stepping down) on the new path changes
   detail distance and shadows on the next frame. It rebuilds no meshes and leaks no GPU memory: renderer
   `info.memory.geometries` is unchanged after Low → High → Low. Check in Task 7.

---

## File structure

| File | Responsibility |
|---|---|
| `games/kit3d/flags.js` | Read `look` / `perf` from `window.CCS_FLAGS` or the address |
| `games/kit3d/quality.js` | Governor (moved from Ribbon Road), tier table, start check |
| `games/kit3d/cells.js` | Cell keys, grouping, occupancy grid, two-height visibility tables, cell registry (show/hide + detail distance) |
| `games/kit3d/bake.js` | Box index, per-vertex AO, AO to vertex colors |
| `games/kit3d/quantize.js` | Int16 positions with offset/scale, Int8 normals |
| `games/kit3d/atlas.js` | Shelf packer for the trim sheet; GLSL snippet for wrapped sampling inside an atlas rect |
| `games/kit3d/perf.js` | The `?perf=1` overlay (DOM; reads `renderer.info`) |
| `games/kit3d/README.md` | What each module does, the flags, how to measure |
| `games/ribbon-road/js/quality.js` | Becomes a re-export of the kit's governor (its tests keep passing) |
| `games/ribbon-road/js/scene.js` | New path when `opts.look === "new"`: per-cell meshes, atlas, AO, quantized, registry |
| `games/ribbon-road/js/main.js` | Flags, start check, registry update per frame, perf overlay |
| `index.html` | `withFlags(html, search)` beside `withSound` for sealed games |

---

### Task 1: Flags reach the game (site + kit)

**Files:**
- Create: `games/kit3d/flags.js`
- Modify: `index.html`: add `withFlags` after `withSound` (about line 15358), and call it where
  `withSound` is applied to `g.srcdoc` (about line 15490).
- Test: `test/kit3dFlags.test.js`

**Interfaces:**
- Produces:
  - `readFlags(win?: {CCS_FLAGS?, location:{search}}) -> { look: "new"|"old", perf: boolean }` (kit)
  - `withFlags(html: string, search: string) -> string` (index.html)
  - The injected tag is exactly `<script>window.CCS_FLAGS={"look":"new","perf":true};</script>`, with only the
    keys that are set.

- [ ] **Step 1: Write the failing tests**

```js
import { readFlags } from "../games/kit3d/flags.js";
// index.html function, read with the same body()/fn() helper pattern as test/progressSite.test.js
it("reads flags from CCS_FLAGS first, then the address", () => {
  expect(readFlags({ CCS_FLAGS: { look: "new" }, location: { search: "" } })).toEqual({ look: "new", perf: false });
  expect(readFlags({ location: { search: "?look=new&perf=1" } })).toEqual({ look: "new", perf: true });
  expect(readFlags({ location: { search: "?look=old" } })).toEqual({ look: "old", perf: false });
  expect(readFlags({ location: { search: "" } })).toEqual({ look: "old", perf: false });
});
it("withFlags adds nothing without flags and strips a stale tag", () => {
  const html = "<!doctype html><html><head><title>x</title></head></html>";
  expect(withFlags(html, "")).toBe(html);
  expect(withFlags(html, "?look=new")).toContain('<head><script>window.CCS_FLAGS={"look":"new"};</script>');
  expect(withFlags(withFlags(html, "?look=new&perf=1"), "")).toBe(html);
});
it("the sealed game gets both settings", () => {
  // the srcdoc line now wraps withSound(...) in withFlags(..., location.search)
  expect(html).toMatch(/srcdoc: withFlags\(withSound\(g\.srcdoc, siteSoundOn\(\)\), location\.search\)/);
});
```

- [ ] **Step 2:** Run `npx vitest run test/kit3dFlags.test.js`. Expected: FAIL (module/function missing).
- [ ] **Step 3: Implement both.**
  - `withFlags` mirrors `withSound`: a global regex
    `/<script>window\.CCS_FLAGS=\{[^<]*\};<\/script>/g` strips any old tag, and the new tag goes right after
    `<head>`.
  - Only `look=new` and `perf=1` are passed on.
- [ ] **Step 4:** Run the test file. Expected: PASS. Then run `npx vitest run test/soundSpaceSite.test.js`.
  Expected: same result as before; its one known unrelated failure, "Art Space opens as before", is unchanged.
- [ ] **Step 5: Commit**

```bash
git add games/kit3d/flags.js index.html test/kit3dFlags.test.js
git commit -m "3D kit: ?look=new and ?perf=1 reach sealed games"
```

---

### Task 2: Quality in the kit, start check, perf overlay

**Files:**
- Create: `games/kit3d/quality.js`, `games/kit3d/perf.js`
- Modify: `games/ribbon-road/js/quality.js` becomes
  `export { qualityGovernor, SLOW_FPS, WINDOW, SKIP } from "/games/kit3d/quality.js";`. Use whatever
  specifier the existing Ribbon Road tests can resolve; if the absolute path fails in vitest, use the relative
  `../../kit3d/quality.js`.
- Modify: `games/ribbon-road/js/main.js`, only when `flags.look === "new"`:
  - the start check, and a save field `qualityPicked`
  - with `flags.perf`, `mountPerf(renderer)` plus `perf.frame(dt)` each frame. The perf overlay works with
    either look, so the owner can measure "before".
- Test: `test/kit3dQuality.test.js`. `test/ribbonRoadQuality.test.js` stays unchanged and must still pass.

**Interfaces:**
- Produces:
  - `qualityGovernor`, `SLOW_FPS`, `WINDOW`, `SKIP`: moved verbatim.
  - `TIERS: { low, medium, high }`, each `{ pixelRatio, shadows, shadowSize, detailDistance, drawDistance }`:

    | | pixelRatio | shadows | shadowSize | detailDistance | drawDistance |
    |---|---|---|---|---|---|
    | low | 1 | false | 0 | 160 | 650 |
    | medium | 1.25 | true | 1024 | 300 | 900 |
    | high | 1.5 | true | 2048 | 480 | 1200 |

    The distances are tuned later by measurement; record any change as a ruling.
  - `frameMeter({ seconds = 1.5, skip = 0.5 }) -> { frame(dt): boolean /* true once done */, get avgFps(): number }`
  - `pickStartTier({ saved, picked, avgFps }) -> "low"|"medium"|"high"`
  - `mountPerf(renderer) -> { frame(dt), remove() }`: a fixed top-left box showing fps (1 s average), draw
    calls, triangles and tier. The tier is set by `perf.tier = q`.

- [ ] **Step 1: Write the failing tests**

```js
it("start tier: a picked tier is kept, else slow devices start Low and others Medium", () => {
  expect(pickStartTier({ saved: "high", picked: true, avgFps: 12 })).toBe("high");
  expect(pickStartTier({ saved: "medium", picked: false, avgFps: 24 })).toBe("low");
  expect(pickStartTier({ saved: "low", picked: false, avgFps: 58 })).toBe("medium");   // re-checked each visit
  expect(pickStartTier({ saved: "high", picked: false, avgFps: 58 })).toBe("medium");  // High only by pick
});
it("the frame meter skips long frames and reports after its window", () => {
  const m = frameMeter({ seconds: 1.5 });
  let done = false; for (let i = 0; i < 10; i++) done = m.frame(2);   // hidden-tab frames are ignored
  expect(done).toBe(false);
  for (let i = 0; i < 45 && !done; i++) done = m.frame(1 / 30);
  expect(done).toBe(true); expect(Math.round(m.avgFps)).toBe(30);
});
it("tiers match the spec", () => {
  expect(TIERS.low).toMatchObject({ pixelRatio: 1, shadows: false });
  expect(TIERS.high.shadowSize).toBe(2048);
});
```

The rule: `picked ? saved : avgFps < 30 ? "low" : "medium"`.

- [ ] **Step 2:** Run `npx vitest run test/kit3dQuality.test.js test/ribbonRoadQuality.test.js`. Expected: the
  kit test FAILS and the Ribbon Road test PASSES.
- [ ] **Step 3: Implement.** In `main.js` (new look only):
  - Start rendering the menu scene at Medium, feed `frameMeter` from the frame loop until it reports, then
    `setQ(pickStartTier(...), false)`.
  - A pause-menu pick saves `{ quality, qualityPicked: true }`.
- [ ] **Step 4:** Run the same command. Expected: both PASS. Then measure "before" in the browser:
  1. Open `http://localhost:4321/games/_rr-check.html?perf=1`, with no `look`, and drive one loop of
     Main Street.
  2. Record fps, draw calls and triangles at Low, Medium and High, with and without DevTools CPU throttle 4x,
     in the ledger as `Baseline:`.
- [ ] **Step 5: Commit**

```bash
git add games/kit3d/quality.js games/kit3d/perf.js games/ribbon-road/js/quality.js games/ribbon-road/js/main.js test/kit3dQuality.test.js
git commit -m "3D kit: quality tiers, start check, ?perf=1 overlay"
```

---

### Task 3: Cells, visibility and the cell registry (frustum + occlusion + LOD distance)

**Files:**
- Create: `games/kit3d/cells.js`
- Test: `test/kit3dCells.test.js`

**Interfaces:**
- Produces:
  - `cellKey(x, z, size) -> "i,j"` with `i = Math.floor(x / size)`.
  - `groupByCell(items, size, posOf) -> Map<string, item[]>`
  - `occupancy(blockers: {x0,z0,x1,z1,h}[], { res = 4, bounds:{x0,z0,x1,z1} }) -> { res, bounds, w, d, h: Float32Array }`
    stores the tallest blocker height per grid square.
  - `buildVisibility(grid, { size, keys: string[], range, eyeY, samples = 3 }) -> Map<string, Set<string>>`
    - Cell A sees B if any of `samples × samples` sight lines, from points in A at `eyeY` to points in B at
      2 m, crosses no grid square taller than the line's height there (a DDA walk).
    - A cell always sees itself and its 8 neighbors.
    - Pairs farther apart than `range` are skipped.
  - `makeVisibility(grid, opts) -> { street, raised }`: `street` uses `eyeY = 1.5` and `raised` uses
    `eyeY = 9`.
  - `OPEN_SKY_Y = 30`
  - `cellRegistry({ size, vis }) -> { add(key, obj, { detail = false, center:[x,z] }), update(cam:{x,y,z}, tier:{detailDistance, drawDistance}), stats() }`
    - `update` sets `obj.visible` for each object.
    - Camera `y > OPEN_SKY_Y`: no occlusion.
    - Camera `y > 4`: `vis.raised`; otherwise `vis.street`.
    - Beyond `drawDistance` (from the object's center): hidden.
    - `detail` objects beyond `detailDistance`: hidden.
    - `stats()` returns `{ shown, hidden }`.

- [ ] **Step 1: Write the failing tests** (a 5×1 strip of 50 m cells with a 12 m wall across cell 2)

```js
const grid = occupancy([{ x0: 120, z0: -100, x1: 125, z1: 100, h: 12 }], { res: 4, bounds: { x0: 0, z0: -50, x1: 250, z1: 50 } });
const keys = ["0,-1","1,-1","2,-1","3,-1","4,-1","0,0","1,0","2,0","3,0","4,0"];
it("a wall hides the cells behind it at street level", () => {
  const v = buildVisibility(grid, { size: 50, keys, range: 1000, eyeY: 1.5 });
  expect(v.get("0,0").has("1,0")).toBe(true);
  expect(v.get("0,0").has("4,0")).toBe(false);
});
it("from a bridge you see over a low wall", () => {
  const low = occupancy([{ x0: 120, z0: -100, x1: 125, z1: 100, h: 6 }], { res: 4, bounds: { x0: 0, z0: -50, x1: 250, z1: 50 } });
  expect(buildVisibility(low, { size: 50, keys, range: 1000, eyeY: 9 }).get("0,0").has("4,0")).toBe(true);
});
it("high cameras skip occlusion; draw and detail distances hide far things", () => {
  const vis = makeVisibility(grid, { size: 50, keys, range: 1000 });
  const reg = cellRegistry({ size: 50, vis });
  const far = { visible: true }, prop = { visible: true };
  reg.add("4,0", far, { center: [225, 25] }); reg.add("1,0", prop, { detail: true, center: [75, 25] });
  reg.update({ x: 10, y: 1.5, z: 10 }, { detailDistance: 300, drawDistance: 900 }); expect(far.visible).toBe(false);
  reg.update({ x: 10, y: 80, z: 10 }, { detailDistance: 300, drawDistance: 900 }); expect(far.visible).toBe(true);
  reg.update({ x: 10, y: 80, z: 10 }, { detailDistance: 20, drawDistance: 900 }); expect(prop.visible).toBe(false);
});
it("builds a 20x20 town table fast enough to do at load", () => {
  // 400 cells of 80 m, 300 random 20x20x25 boxes; expect buildVisibility to finish in < 250 ms
});
```

- [ ] **Step 2:** Run `npx vitest run test/kit3dCells.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** as specified. Use a DDA walk over the occupancy grid. The line's height at each
  square is a linear interpolation from `eyeY` to 2 m.
- [ ] **Step 4:** Run it. Expected: PASS, including the timing test.
- [ ] **Step 5: Commit**

```bash
git add games/kit3d/cells.js test/kit3dCells.test.js
git commit -m "3D kit: cells, two-height visibility, cell registry"
```

---

### Task 4: Baked corner shading (AO) and quantized meshes

**Files:**
- Create: `games/kit3d/bake.js`, `games/kit3d/quantize.js`
- Test: `test/kit3dBake.test.js`, `test/kit3dQuantize.test.js`

**Interfaces:**
- Produces:
  - `indexBoxes(boxes: {x0,y0,z0,x1,y1,z1}[], size = 16) -> index` (spatial hash)
  - `bakeAO(positions: Float32Array, normals: Float32Array, index, { radius = 6, rays = 12, floor = 0.45, ground = true }) -> Float32Array`
    - One value per vertex, in the range `[floor, 1]`.
    - `rays` uses fixed hemisphere directions around the normal.
    - A hit is a box, or the ground `y = 0` when `ground`, within `radius`.
  - `aoToColors(ao: Float32Array, base?: Float32Array) -> Float32Array` returns RGB per vertex,
    `base * ao`, with a white base by default. These colors multiply **base color only**: materials use
    `vertexColors`, so emissive (lit windows) is untouched.
  - `quantizePositions(p: Float32Array) -> { data: Int16Array, offset: [x,y,z], scale: [x,y,z] }`
    - Decoded `p = offset + (data / 32767) * scale`.
    - `offset` is the box center and `scale` the half extent, with a 1e-6 minimum.
  - `quantizeNormals(n: Float32Array) -> Int8Array` (normalized, `n * 127` rounded)

- [ ] **Step 1: Write the failing tests**

```js
it("a vertex at the foot of a wall is darker than one in the open", () => {
  const idx = indexBoxes([{ x0: 0, y0: 0, z0: -10, x1: 1, y1: 10, z1: 10 }]);
  const ao = bakeAO(new Float32Array([-0.2, 0.05, 0,  -30, 0.05, 0]), new Float32Array([0, 1, 0,  0, 1, 0]), idx);
  expect(ao[0]).toBeLessThan(ao[1] - 0.15);
  expect(ao[1]).toBeGreaterThan(0.95);
  expect(Math.min(...ao)).toBeGreaterThanOrEqual(0.45);
});
it("bakes 50k vertices against 500 boxes in under 600 ms", () => { /* timing */ });
it("quantized positions decode within half a step; normals within 1/127", () => {
  const p = new Float32Array([-40, 0, 12.3, 40, 9.5, -12.3, 3.3, 4.4, 5.5]);
  const q = quantizePositions(p);
  for (let i = 0; i < p.length; i++) {
    const back = q.offset[i % 3] + (q.data[i] / 32767) * q.scale[i % 3];
    expect(Math.abs(back - p[i])).toBeLessThanOrEqual(q.scale[i % 3] / 32767 + 1e-6);
  }
  const n = quantizeNormals(new Float32Array([0, 1, 0, 0.6, 0, 0.8]));
  expect(n[1]).toBe(127); expect(Math.abs(n[3] / 127 - 0.6)).toBeLessThanOrEqual(1 / 127);
});
```

- [ ] **Step 2:** Run `npx vitest run test/kit3dBake.test.js test/kit3dQuantize.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** as specified. AO uses slab ray–box tests over the index cells that the ray crosses.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add games/kit3d/bake.js games/kit3d/quantize.js test/kit3dBake.test.js test/kit3dQuantize.test.js
git commit -m "3D kit: baked corner shading and quantized meshes"
```

---

### Task 5: Trim sheet (atlas with wrapped sampling)

Ribbon Road's facades and house siding tile in both directions, so a plain atlas would break their repeat. The
kit packs them into one sheet. A per-vertex `atlasRect` attribute plus a shader patch wraps the UV inside its
rect, using `fract` and `textureGrad` with the unwrapped UV's derivatives, so there are no mip seams. Fewer
materials per cell means fewer draw calls.

**Files:**
- Create: `games/kit3d/atlas.js`
- Test: `test/kit3dAtlas.test.js`

**Interfaces:**
- Produces:
  - `packAtlas(items: {id, w, h}[], maxWidth = 2048, pad = 8) -> { width, height, rects: Map<id, {x, y, w, h}> }`
    - Shelf packing.
    - `height` is a power of two.
    - Each rect is the drawable area, inside `pad` of gutter.
  - `rectUV(rect, width, height) -> [u0, v0, du, dv]`, the value written to the vec4 `atlasRect` attribute.
    `v` counts from the bottom, as in WebGL.
  - `ATLAS_GLSL`: a string defining
    `vec4 atlasSample(sampler2D t, vec2 uv, vec4 r) { vec2 w = r.xy + fract(uv) * r.zw; return textureGrad(t, w, dFdx(uv) * r.zw, dFdy(uv) * r.zw); }`
  - `patchAtlas(material)`, kit-side glue that takes a THREE material:
    - sets `onBeforeCompile` to declare `attribute vec4 atlasRect` and a varying, and add `ATLAS_GLSL`;
    - replaces `texture2D( map, vMapUv )`, `texture2D( emissiveMap, vEmissiveMapUv )` and
      `texture2D( normalMap, vNormalMapUv )` with `atlasSample(...)`;
    - sets `customProgramCacheKey` to `"atlas"`.

- [ ] **Step 1: Write the failing tests**

```js
it("packs without overlaps, inside the sheet, power-of-two height", () => {
  const a = packAtlas([{ id: "brick", w: 512, h: 512 }, { id: "office", w: 512, h: 1024 }, { id: "shop", w: 1024, h: 256 }, { id: "siding", w: 256, h: 256 }]);
  const R = [...a.rects.values()];
  for (const r of R) { expect(r.x + r.w).toBeLessThanOrEqual(a.width); expect(r.y + r.h).toBeLessThanOrEqual(a.height); }
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const A = R[i], B = R[j]; expect(A.x + A.w <= B.x || B.x + B.w <= A.x || A.y + A.h <= B.y || B.y + B.h <= A.y).toBe(true);
  }
  expect(Math.log2(a.height) % 1).toBe(0);
});
it("rectUV flips v and the shader helper wraps with textureGrad", () => {
  expect(rectUV({ x: 0, y: 0, w: 512, h: 512 }, 2048, 2048)).toEqual([0, 0.75, 0.25, 0.25]);
  expect(ATLAS_GLSL).toContain("textureGrad");
  expect(ATLAS_GLSL).toContain("fract(uv)");
});
```

- [ ] **Step 2:** Run `npx vitest run test/kit3dAtlas.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** `patchAtlas` is not unit-tested (it needs THREE). It is checked by eye in Task 7.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add games/kit3d/atlas.js test/kit3dAtlas.test.js
git commit -m "3D kit: trim sheet packing and wrapped atlas sampling"
```

---

### Task 6: Ribbon Road builds its town through the kit (`look: "new"`)

**Files:**
- Modify: `games/ribbon-road/js/scene.js`. `buildScene(renderer, graph, town, opts)` gets `opts.look`. Every
  change is inside `if (NEW)` branches, with `const NEW = opts.look === "new"`.
- Modify: `games/ribbon-road/js/main.js`. Pass `look: flags.look` to `buildScene`. Each frame, before render,
  call `world.cull(camera)`. Pass the tier to `world.setQuality`.
- Test: `test/ribbonRoadKit.test.js` (source-level checks, like the other Ribbon Road page tests)

**Interfaces:**
- Consumes:
  - Task 2: `TIERS`
  - Task 3: `groupByCell`, `occupancy`, `makeVisibility`, `cellRegistry`, `cellKey`
  - Task 4: `indexBoxes`, `bakeAO`, `aoToColors`, `quantizePositions`, `quantizeNormals`
  - Task 5: `packAtlas`, `rectUV`, `patchAtlas`
- Produces: the world object gains `cull(camera)` (a no-op on the old path) and `cellStats()`.
  `setQuality(q)` also applies `TIERS[q].detailDistance` and `drawDistance` on the new path.

What the new path does:
1. `CELL = 80` m.
2. The `add(geos, mat, shadow)` helper groups `geos` by the cell of each geometry's bounding-box center. It then
   merges per cell and makes one mesh per cell per material, registered with the cell registry.
3. Instanced meshes (trees, lamps, pillars, pools) are split into one `InstancedMesh` per cell.
4. Facade, shop and house-siding materials share one trim-sheet material (`packAtlas` over their canvases,
   `atlasRect` per vertex, `patchAtlas`). Lit and dark window planes keep their own materials.
5. **Baking:** blockers are every building's and house's box. `bakeAO` runs on the merged per-cell geometry for
   buildings, houses, roads, sidewalks and ground patches near buildings. The result goes in through
   `aoToColors` (`vertexColors: true`).
6. **Quantizing:** per-cell static meshes get `quantizePositions` and `quantizeNormals`, with `mesh.position` and
   `mesh.scale` taken from offset and scale.
7. **Detail objects** (registered `detail: true`): lamps, awnings, roof gear, signs, trees, chimneys and fences.
8. Visibility is built once after the town, from all building and house footprints with their heights.
9. The sky, hills, the ground plane and water are not cell-registered (always drawn).
10. Traffic, race cars and the player's car are never culled by cells. Three's own frustum culling still
    applies to them.
11. The heavy build (bake plus visibility) runs before the first frame, behind the loading screen.

- [ ] **Step 1: Write the failing tests** (source checks)

```js
const src = readFileSync(new URL("../games/ribbon-road/js/scene.js", import.meta.url), "utf8");
it("the new look builds through the kit and the old path is untouched", () => {
  expect(src).toContain('const NEW = opts.look === "new"');
  for (const name of ["cellRegistry", "makeVisibility", "bakeAO", "quantizePositions", "packAtlas", "patchAtlas"]) expect(src).toContain(name);
  expect(src).toMatch(/cull\(camera\)/);
});
it("main passes the look and culls each frame", () => {
  const main = readFileSync(new URL("../games/ribbon-road/js/main.js", import.meta.url), "utf8");
  expect(main).toMatch(/look: flags\.look/);
  expect(main.indexOf("world.cull(camera)")).toBeLessThan(main.indexOf("renderer.render(world.scene, camera)"));
});
```

- [ ] **Step 2:** Run `npx vitest run test/ribbonRoadKit.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** as described above.
- [ ] **Step 4:** Run `npx vitest run test/ribbonRoad*.test.js test/kit3d*.test.js`. Expected: all PASS.
- [ ] **Step 5: Commit**

```bash
git add games/ribbon-road/js/scene.js games/ribbon-road/js/main.js test/ribbonRoadKit.test.js
git commit -m "Ribbon Road: the new look builds the town through the 3D kit (cells, AO, atlas, quantized)"
```

---

### Task 7: Measure, compare, and check by eye

**Files:**
- Create: `games/kit3d/README.md`
- Modify: `games/ribbon-road/README.md` (one line: the new look, `?look=new`, `?perf=1`)

- [ ] **Step 1: Check by eye.** Use `games/_rr-check.html` (untracked) with and without `?look=new`, at day and
  night, on the street, on a bridge, on the start page and in the full map.
  - Expected: the same town, with buildings never popping in on a bridge, lit windows the same at night, and no
    UV seams on facades.
  - Fix anything that fails before going on.
- [ ] **Step 2: Measure.** Use `?perf=1` at Low, Medium and High, with and without CPU throttle 4x. Drive the same
  Main Street loop as the Task 2 baseline.
  - Record `After:` lines in the ledger: fps, draw calls, triangles and `cellStats()`.
  - Expected: draw calls at Medium ≤ 150 and lower than baseline; fps at least baseline in every row.
- [ ] **Step 3: Check memory.** Go Low → High → Low in the pause menu.
  - Expected: `renderer.info.memory.geometries` and `textures` unchanged, and the detail distance follows the
    tier.
- [ ] **Step 4: Run the full suite.** Run `npx vitest run`. Expected: no new failures against the pre-task run.
  The known soundSpaceSite failure is unchanged.
- [ ] **Step 5:** Write the kit README: modules, flags, how to measure. Delete `games/_rr-check.html`.
- [ ] **Step 6: Commit**

```bash
git add games/kit3d/README.md games/ribbon-road/README.md
git commit -m "3D kit: README and phase 1 measurements"
```

- [ ] **Step 7: STOP, owner checkpoint.**
  - Report the before/after table.
  - Ask for "push". On push:
    1. Bump `sw.js` `CACHE_VERSION`.
    2. Merge `origin/main`, then `git push origin HEAD:main`.
    3. Re-upload `pg-ribbon-road` only if `supabase/private-games/ribbon-road.html` changed.
  - The owner then tries `?look=new&perf=1` on the 2024 HP laptop.

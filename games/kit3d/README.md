# CCS 3D kit

Shared speed and look tools for the CCS 3D games (Ribbon Road now; Kart Rally and Sky Hoops in later phases).
Plain ES modules with no three.js import of their own (three.js parts are passed in), each with tests in
`test/kit3d*.test.js`. Design: `docs/superpowers/specs/2026-12-26-ccs-3d-kit-design.md`.

## Modules

| File | What it does |
|---|---|
| `flags.js` | `readFlags(window)` reads `window.CCS_FLAGS` (the site injects it from `?look=new` / `?perf=1`) or the page's own address. |
| `quality.js` | The tiers (Low / Medium / High: pixel ratio, shadows, shadow size, detail and draw distance), the slow-fps governor, and the start check (`frameMeter`, `pickStartTier`: Low under 30 fps, else Medium; High only when picked). |
| `perf.js` | `mountPerf(renderer)`: the `?perf=1` box (fps, draw calls, triangles, tier). |
| `cells.js` | Square cells, a height grid of the town, and street-level / raised visibility tables; `cellRegistry` shows only the cells the camera can see within the draw distance (small things only within the detail distance). Cameras above 30 m skip occlusion. |
| `quantize.js` | Positions to Int16 and normals to Int8 (mesh position/scale undo the packing). |
| `bake.js` | Corner shading (ambient occlusion) baked into vertex colors. Built, not applied yet (phase 2: it changes the look). |
| `atlas.js` | Trim-sheet packing and wrapped atlas sampling for repeating facade textures. Built, not applied yet (phase 2). |
| `sky.js` | Light and sky: bounce fill from the sunlit ground, sun rays round the sun (one additive card, hidden by what stands in front; none on Low), cloud cover, drift and tint per time of day. |
| `post.js` | The finish (Medium and High): a soft glow round bright lights (strongest at night) and a gentle color grade per time of day, drawn from an off-screen picture of the scene; Low draws straight to the screen. |

## Flags

- `?look=new`: the game builds through the kit. Without it the game is exactly the old one.
- `?perf=1`: the perf box. Both work on the site (the sealed game frame gets them through `withFlags` in `index.html`).

## How to measure

Open the game with `?look=new&perf=1` (and without `look=new` for the old look). In the console, `RR` has
`renderer`, `camera`, `world`. Fixed poses: set the camera, call `world.cull(camera)`, `renderer.render(...)`, read
`renderer.info.render.calls` / `.triangles`. Driving: hold the gas 12 s on the first errand and sample each frame.

## Phase 1 results (Ribbon Road, 2026-12-26, Medium)

| | Old look | New look |
|---|---|---|
| Street pose | 69 calls, 1032k triangles | 82 calls, 357k |
| Long street pose | 200 calls, 1177k | 156 calls, 487k |
| Bridge pose | 58 calls, 1033k | 72 calls, 415k |
| High pose | 192 calls, 1176k | 158 calls, 481k |
| Start page | 177 calls, 1175k | 145 calls |
| Driving, same 12 s | 382-583 calls, 1.45-1.75M | 153-165 calls, 0.93-1.06M |

Memory is unchanged after Low -> High -> Low. Every car is merged by material (same look); traffic past 30 m turns
into one simple mesh plus its lamps.

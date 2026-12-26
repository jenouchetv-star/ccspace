# Ribbon Road

A 3D driving game for family accounts. Kids drive a town and learn to read a map, follow a GPS, use a compass and
plan a route. The page itself is `supabase/private-games/ribbon-road.html`. It is stored in `portal_game_files`
(`pg-ribbon-road`), so re-upload it through admin after every edit to that file. It loads the code, data, cars,
sky and voice from this folder and `assets/games/ribbon-road/`.

## Controls

| | Keyboard | Controller | Touch |
|---|---|---|---|
| Gas / brake (hold to back up) | Up/W, Down/S | Right trigger, left trigger | Gas, Brake |
| Steer | Left/A, Right/D | Left stick | Left, Right |
| Boost (3 s, refills in 6 s) | Shift | Right bumper | Boost |
| Handbrake | Space | Bottom button | |
| Back on the road | R | Top button | |
| Full map | M or click the GPS | Back | tap the GPS |
| Pause | Esc / P | Start | pause button |

Controller copy says "bottom button", never "A button".

## Files

- `data/town.json`: corners (`nodes`), roads (`roads`: from, to, optional bend `pts`, `level` 0 street / 1 bridge,
  `kind` street / highway / ramp, `district`), landmarks (each on a corner) and the two Gas & Charge stations. The
  road graph, routes and miles come from it (`town.js`, `route.js`).
- `data/errands.json`: the 14 errands (7 map skills, 2 each) and the 3 races. `say` is spoken, so re-record after
  editing it (see Voice).
- `js/`: pure modules with tests (`town`, `route`, `drive`, `errands`, `energy`, `race`, `traffic`, `lines`,
  `save`, `quality`, `engine` helpers) and the parts that draw (`scene`, `cars`, `hud`), read input (`input`) and
  wire it together (`main`).

## New look (CCS 3D kit)

Add `?look=new` to the site address to drive the town built through `games/kit3d/` (cells, culling, tree LOD, merged
and far cars), and `?perf=1` for the fps / draw calls / triangles box. Without the flag the game is exactly the old
one. See `games/kit3d/README.md` for the measurements.

## Voice

Every spoken line is a whole recorded sentence (Kokoro `af_heart`, speed 0.92, played at 80% volume), named by the
sentence. After changing street names, errand or race `say` text:

1. `node scripts/ribbon-road-lines.mjs > lines.json` lists every line.
2. Record the missing ones with `scripts/record-lines.mjs lines.json assets/games/ribbon-road/voice`. It skips
   files that already exist, so delete a changed line's mp3 first.

Turns are spoken in every errand and race (the yellow GPS line is always on, owner 2026-12-23).

## Choices made

- No synthesized sound effects. The only sounds are the recorded voice and the engine loop (the owner's pick,
  "Motor Loop" from Pixabay), and there is no city sound. The game is silent when the site's sound is off.
- Saves are kept on the device: the site keeps one small save for the sealed frame. Each car starts with a full
  tank every time the game opens.
- The parent report gets one answer per finished errand: subject math, a map skill, correct only with 3 stars,
  and a level from the child's grade.
- Picture quality drops one step after 3 seconds below 28 fps and never rises by itself. The player can pick a
  quality in the pause menu.
- Gas & Charge: drive in from Main Street, stop under the canopy, and the tank fills.
- The car models are from vinish.dev (CC BY 4.0, restyled), credited on the start page.

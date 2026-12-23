# Ribbon Road (3D): learn to read a map by driving a real-looking town

Owner decisions 2026-12-22 / 2026-12-23. Replaces the current Ribbon Road completely (same name, same page
`games/ribbon-road.html`, same games row `game-ribbon-road`). The side-view revamp built on 2026-12-22 was rejected
("this version is worse than the previous") and is not used.

## Why

The owner wants a driving game with the look and feel of a modern console street racer (reference screenshots: camera
behind the car, lit town, round GPS minimap with a route line, distance markers to places, speedometer) that
**teaches a kid how to read a map and use an in-game GPS**. The name stays Ribbon Road because the roads wind like
ribbons: curves, intersections, overpasses and underpasses. The crossings are the lesson: on a flat map two roads cross,
but you can only turn where they really meet.

## Goals

- A real 3D driving game in the browser: chase camera behind the car, a real-looking town at sunset and at night.
- Map and GPS skills taught step by step through errands, from "follow the GPS line" to "plan the route yourself".
- Checkpoint races against computer cars as the exciting reward.
- Plays well with a game controller, keyboard, or touch.
- Runs smoothly on school Chromebooks.

## Non-goals

- Photoreal console graphics. The target is "clearly 3D and polished", the best a browser allows.
- An open world the size of a city. The town is small and dense, so every street is worth learning.
- Car damage, crashes, police chases, or anything mean.

## Anti-goals (a failure even if it works)

- Looking like a copy of Need for Speed or any real game: no copied cars, HUD art, logos, names or look.
- A race game where kids rush past the map lessons. Races unlock through errands, and races use the map too.
- A toy-block look. The owner chose real-looking surfaces over ready-made low-poly kits.
- Synthesized beeps (house rule): only recorded sounds the owner picks; silent until then.

## Who it's for

Grades 2 to 5 (reading street names and N, S, E, W). Younger kids can still play by following the GPS line.
Free to play, like Ribbon Road today.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Ready-made low-poly kits (Kenney, Quaternius) | Fast, consistent, but a toy-town look, the opposite of the references | Not chosen |
| **B** | **Town built in code with photo-style surfaces** (asphalt, brick, glass, signs made in Higgsfield), real lighting, glow, wet-road shine, motion blur; one or two free realistic car models | Closest to the references in a browser; the most work; the town must stay small for Chromebooks | **Chosen by the owner** |
| C | AI-generated 3D models for every building and car | Uneven quality, heavy files, hard to keep one look | Not chosen |

## What the owner decided

- New Ribbon Road replaces the old one; name kept.
- Setting: a real-looking town (downtown, harbor, neighborhoods, a highway with overpasses). Everyday landmarks:
  library, school, fire station, park, harbor, grocery store, and others.
- Rounds: **errands plus races**.
- Build approach B.
- Higgsfield may be used (Seedream model, per the house rule) for surfaces, building fronts and signs.
- Must work with a game controller.

## The game

### The town
- Small and dense: about 12 to 16 named streets, 6 to 8 landmarks, 4 districts (Downtown, Harbor, Maple Neighborhood,
  Riverside Park), and one ribbon highway that loops around and through the town with at least two overpass /
  underpass crossings and on/off ramps.
- Every street has a name sign at intersections. North is always the same way in the world.
- Sunset by default; night as a choice (and some errands happen at night).

### The car and driving
- Camera behind the car (chase cam), a little lag and widening at speed.
- Arcade handling: easy to steer, no spinning out, soft bumps off walls and curbs, no damage.
- A "back on the road" button puts the car on the nearest road facing the right way.
- Speed in MPH; distances in miles (US).
- 1 to 3 car choices (colors / models), all free.

### Errands (the lessons)
A ladder of errands. Each one teaches one map skill and earns up to 3 stars: you got there, no wrong turns,
and close to the shortest distance.
1. Follow the GPS line to a landmark.
2. Turn-by-turn only: arrows and "turn left on Oak Street", no line.
3. Map only: the route is drawn on the full map; the minimap shows just you.
4. Directions in words with a compass: "go north on Main, turn east at the park".
5. Landmarks: "the store is two blocks past the fire station".
6. Overpasses: the map shows two roads crossing; the kid must find the ramp.
7. Plan it yourself: pick your own route; the star is for the shortest.
Multi-stop errands (pick up at the harbor, deliver to the school) come in the later steps.

### Races (the reward)
- Checkpoint races against 3 to 5 computer cars, unlocked by finishing errand steps.
- The GPS shows the next checkpoint; a position list (1st to 6th) shows everyone, like the third reference image.
- Later races hide the GPS line, so map reading still wins races.

### HUD
- Round minimap bottom-left that turns with the car, a north arrow, and the GPS route line.
- Speedometer bottom-right (MPH).
- Floating markers over destinations with the distance ("Library 0.4 mi").
- Errand card at the top (what to do, stars), race position list on the left in races.
- Full map on M / Back / the map button: every street name, landmark, the car, the route.

### Controls
- Controller: stick steers, right trigger gas, left trigger brake and reverse, A handbrake (drift turn), Y back on the
  road, Back the map, Start pause. Uses games/pad-kit.js like the other games.
- Keyboard: arrows or WASD, Space handbrake, M map, R back on the road, Esc pause.
- Touch: steering on the left, gas and brake on the right, map button.

### House rules that apply
The logo loading screen; blue Play buttons; no emojis; no all-caps headings; brand colors for the HUD accents;
recorded sounds only (silent until the owner picks engine / city sounds); the "Works with controllers" chip stays on
(game id is already in CONTROLLER_GAMES); progress kept on the device for free players and per child for family accounts (see Owner answers).

## Owner answers (2026-12-23, after the builder review)

- **Voice:** yes. Errands and turn directions are spoken with pre-recorded Kokoro lines at 80% volume, built from
  street, landmark and direction clips; the text shows too; silent when sound is off (the voice is a recorded sound,
  not a synthesized one).
- **Parent report:** yes. Each map skill (follow the GPS, turn-by-turn, map only, compass directions, landmarks,
  overpasses, plan a route) shows in the child's progress report, saved per child for family accounts. Free players
  keep progress on the device.

## Calls made for the owner to check (from the builder review)

- **Errand count:** 2 hand-written errands per skill step (14 in all), plus 3 races. Multi-stop errands in steps 5 to 7;
  a few errands at night. No random errand generator.
- **Road rules and traffic:** two-way streets, one-way highway ramps, traffic lights for looks only. A few slow cars
  drive around town; touching one is a soft bump, nothing more. No people walking in the streets.
- **Stuck or wrong turns:** a Hint button turns the GPS line back on for that errand and costs a star. Wrong turns
  reroute only in steps 1 and 2; later the kid must find the way back (that is the lesson). An errand can always be
  finished, with fewer stars. Races unlock by finishing errands, whatever the stars.

## Left to the builder
- The exact street layout and landmark placement (sketch it for the owner first).
- Engine choice inside three.js (already in assets/vendor/three) and how to keep it fast: instancing, baked lighting,
  fog, a quality setting that drops effects on slow machines.
- Which free realistic car models to use (ask the owner before downloading; CC0 or similar license only).
- Computer-car driving for races (following a racing line is enough).
- The errand list text and star thresholds.

## How it gets shown to the owner
A first playable "vertical slice" before the whole town: one district with an overpass, the car, chase camera,
sunset lighting, the minimap with a GPS line, and one errand. The owner judges the look before the rest is built.

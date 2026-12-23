# Game controllers for every game: design

Date: 2026-12-22. Status: draft, awaiting the owner's approval.

## Why

Beta testers asked to play the games with a PC game controller, because that is how they play other games (PS5, Nintendo Switch, Xbox). Console players expect the controller to run the whole game, not only the character: start screen, Play again, pause and menus, without reaching for the mouse.

## Goals

- Every game in scope (list below) can be played start to finish with a controller: start, play, pause if the game has one, Play again, back out of menus.
- Plug and play. No setup screen and no settings. The browser needs one button press before it sees a controller; that is the only step.
- Mouse, touch and keyboard keep working exactly as they do now. A kid can switch between controller and mouse mid-game.
- Works with any controller the browser reports with the "standard" layout: Xbox, PlayStation (PS4/PS5), Switch Pro and generic pads like the Logitech F310 (switch set to X), wired or Bluetooth, in Chrome, Edge and Firefox on a computer.
- Steering games read how far the stick is pushed, so a small push is a small turn.
- One shared add-on, so the same button does the same thing in every game.

## Non-goals

- The rest of the site (the Play page list, header menus, the game bar with TV/Share) stays mouse/touch/keyboard. The controller works on a game's own page (its start buttons, below) and inside the game.
- No button remapping, no controller settings, no vibration.
- Phones and tablets: no special work (most cannot use a USB controller anyway).
- No new sounds (no synthesized sound effects rule).

## Anti-goals (failure even if it "works")

- A game that played fine with mouse, touch or keyboard behaves differently now.
- One press of a button doing two things (for example the 12 games that already support controllers reacting twice).
- A controller left resting on the desk with the stick slightly off-center makes a character drift or menus scroll on their own.

## Scope

**Already work (12):** Bounce & Bank, Cosmic Blast!, Memory Match, Maze Quest, Fruit Drop, Doodle Dash, Chrono Billiards, HexaGone!, Math Runner, Chike's Gravity 4, Solar System Sandbox, Remote Lunar Mission. They keep their own controller code. They get the shared add-on only for on-screen buttons (start, Play again) where their own code does not already cover them; their own gameplay controls win.

**To add (32):**
- Shared arcade engine (arcade-kit.js), 10: Bounce Up, Dodge Storm, Kart Rally, Marble Maze, Ribbon Road, Sky Catch, Sky Hoops, Summit Climb, Block Smash, Golden Door.
- Other free games, 10: Air Hockey, Balloon Pop Math, BrickBuilder 3D, Chess IQ, Drop 2048, Echo Matrix, Pathbuilder, Spelling Detective, 3D Voxel Builder, Word Quest.
- Other family-account games, 12: Bolt's Obstacle Course, Code the Path, Coin Catch, Color Mix Maze, Robo Math Buddy, Melody Flyer, Mental Math Rally, Pic-a-Puzzle, Skip-Count Bounce, Sort the River, Spelling Summit, Star Catcher.

**Left out on purpose:** camera games (Air Harp, Hands-Free Reader, Hands-Free Builder), games where the phone is the controller (Stack 'Em Up! and its player/table pages, the Remote Lunar Mission phone screen), AI Game Lab (typing), lessons and lesson pages (Shapes, Tell Time, Learn, Worksheet) and Write with Yuna (drawing).

## Approaches

1. **One shared add-on only.** Turns the controller into the keyboard keys each game already understands, plus moving a highlight between on-screen buttons. Fast and the same everywhere, but steering is all-or-nothing and games with no keyboard controls still need their own work.
2. **Custom code in each game**, like the existing 12. Best feel, but about 32 separate jobs and controls drift from game to game.
3. **Both (chosen by the owner, 2026-12-22).** The shared add-on handles buttons, menus and simple games. Steering games get stick-strength steering on top.

## How it works (decided)

**Shared add-on.** A new file, `/games/pad-kit.js`, loaded by each game in scope (free and family-account games alike, the way arcade-kit.js is loaded today). It:
- Polls the controller each frame and ignores small stick movements near the center (dead zone) so a resting stick does nothing.
- Sends the keyboard keys the game already listens to: stick and D-pad as arrow keys, bottom button as the game's main action key (Space or Enter, per game), Start as the game's pause key if it has one. Each game says which keys it wants in a few lines of setup; the default is arrows + Space + Enter.
- Button highlight for screens with on-screen buttons (start screen, Play again, answer choices, menus): the D-pad or stick moves a visible highlight between the buttons on screen, the bottom button presses the highlighted one, the right button goes back or closes, where the game has a back or close. The highlight appears only after the controller is used and goes away when the mouse or a touch is used. It uses the CCS palette and is clearly visible.
- Shows the existing small "Controller connected" note once when a controller is first seen.
- Tracks which buttons are held, so one press is one action (no repeats from a held button except arrow movement, which repeats at a steady pace in menus).

**Button names.** Hints never say "A" or "Cross" (they differ by brand). Where text is needed it says "press the bottom button" or shows a small picture of the four buttons with the bottom one lit.

**Steering games.** arcade-kit.js gets a stick-strength value next to its arrow-key state, used by Kart Rally, Marble Maze, Sky Hoops and the other arcade games that steer. Air Hockey moves the paddle by how far the stick is pushed. The 3D builders (BrickBuilder 3D, 3D Voxel Builder) use the right stick to turn the camera.

**Tap-and-point games** (Chess IQ, Word Quest, Pic-a-Puzzle, Drop 2048, Echo Matrix, Pathbuilder, Sort the River and similar): the D-pad moves a highlight over the board's squares, tiles or letters, the bottom button selects. Each game gets its own small hookup to the highlight, since boards differ.

**Game page start buttons (owner, 2026-12-22: "add the game page start buttons to the plan").** On a game's page on the site, the "Play now" and "Play with sound" buttons work with a controller, so a kid holding only a controller can start a game:
- The first controller button press highlights "Play now"; the D-pad or stick moves the highlight between "Play now" and "Play with sound"; the bottom button presses the highlighted one.
- Once the game has started, the game page stops reacting to the controller and the game inside the frame takes over (no button press acts twice).
- Same highlight look as inside the games. Mouse, touch and keyboard work exactly as they do now.
- Sound: browsers count a click, tap or key press as permission to play sound, but many do not count a controller press. If "Play with sound" pressed by controller stays silent in testing, the button shows a short note, "Click once to turn on sound". This affects controller users only.

**Controller badge (built 2026-12-22, not yet live).** Each game page shows a "Works with controllers" chip (gamepad icon) beside "Works on phones" for ids in `CONTROLLER_GAMES` in index.html. Each round adds its games' ids to that list.

**Typing (owner, 2026-12-22: "yes to the number pad").** Balloon Pop Math gets an on-screen number pad the controller can use (D-pad moves, bottom button types, a key to erase and one to submit). Robo Math Buddy's chat and the friend-play room codes (Chess IQ, Pathbuilder, Chrono Billiards) stay keyboard only.

**Two controllers (owner, 2026-12-22: "second controller is player two").** In games with a same-screen two-player mode (Air Hockey, Chike's Gravity 4, Chess IQ and any other), the first controller pressed is player one and the second is player two. In one-player games any controller drives the player. pad-kit tracks each controller separately.

**3D builders (my call, the owner can change it).** BrickBuilder 3D and 3D Voxel Builder: right stick turns the camera, a block cursor moved by the D-pad/left stick places (bottom button) and removes (right button) pieces, shoulder buttons pick the piece or color. Tools that need fine mouse work stay mouse only.

**Testing (my call).** Helpers are tested in Node with a pretend controller, like the existing test/gamepad-*.test.js. After each round goes live, the owner or a beta tester checks it on the live site with a real controller (the Logitech F310), using a short checklist I provide.

**Game frames must allow controllers.** Family-account games run in a sealed frame. The page's game frames get `gamepad` added to their `allow` list so the browser lets the game read the controller; without it the controller can be silently blocked there.

## Constraints

- Owner rules: never push or deploy without "push"; commit with explicit file lists; bump sw.js on release; family-account games must be re-uploaded by the owner through admin after their files change.
- Tests: pure helper functions tested in Node, like the existing test/gamepad-*.test.js; the full test suite stays green.
- Copy: no emojis, sentence case, "free family account" wording.
- Motion: the highlight moves without bounce or sliding glow (decelerating, subtle).

## Left to the builder

- Exact dead-zone size and menu repeat speed.
- Order of work. Suggested rounds: 1) pad-kit.js + frame `allow` + game page start buttons + arcade-kit (10 games); 2) other free games; 3) family-account games; each round shown to the owner before the next.
- How each tap-and-point game exposes its squares or tiles to the highlight.

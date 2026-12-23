// A game's page works with a game controller (owner, 2026-12-22: "add the game page start buttons to the plan"):
// the d-pad moves between Play now and Play with sound and the bottom button starts the game; once the game is open
// the page lets the game have the controller. Game frames let the game read a controller. Games that work with one
// show the "Works with controllers" chip.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const html = read("index.html");

describe("the game page with a controller", () => {
  it("loads the controller add-on", () => {
    expect(html).toContain('<script src="games/pad-kit.js" defer></script>');
  });

  it("moves between the start buttons only while the game is not open", () => {
    const nav = html.split("CCSPad.nav({")[1].split("});")[0];
    expect(nav).toContain(".gameposter__starts");
    expect(nav).toContain("#gamestage-frame");
  });

  it("lets every game frame read a controller", () => {
    const frames = html.match(/<iframe id="gamestage-frame"[\s\S]*?<\/iframe>/g);
    expect(frames.length).toBeGreaterThanOrEqual(3);
    for (const f of frames) expect(f).toMatch(/allow="[^"]*gamepad|gamepad[^"]*"/);
  });

  it("shows the controller chip on the 22 games that work with one", () => {
    const ids = html.split("const CONTROLLER_GAMES = new Set([")[1].split("])")[0];
    for (const id of ["game-bounce-and-bank", "game-ufo", "game-memory", "game-maze", "game-drop-blox", "game-doodle-dash",
      "game-chrono-billiards", "game-hexago", "game-math-runner", "game-gravity-four", "game-spacetime", "game-remote-lunar-salvage",
      "game-bounce-up", "game-dodge-storm", "game-kart-rally", "game-marble-maze", "game-ribbon-road", "game-sky-catch",
      "game-sky-hoops", "game-summit-climb", "game-block-smash", "game-golden-door-dash"]) expect(ids).toContain('"' + id + '"');
    expect(html).toContain("Works with controllers</span>");
  });
});

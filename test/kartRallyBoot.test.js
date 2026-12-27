// CCS 3D kit phase 3: Kart Rally's two looks. Without ?look=new the page loads exactly today's scripts.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync("games/kart-rally.html", "utf8");
const boot = readFileSync("games/kit3d/three-global.js", "utf8");
const loader = page.slice(page.indexOf("CCS_RACE_LOOK"), page.indexOf("CCS_RACE_READY.then("));

describe("Kart Rally boot", () => {
  it("old look loads r128 and race.js, in order", () => {
    const old = ["/assets/vendor/three.min.js", "/games/pad-kit.js", "/games/ai-game-lab/arcade-kit.js", "/games/ai-game-lab/games/race.js"];
    const at = old.map((s) => loader.indexOf(s));
    at.forEach((i, k) => expect(i, old[k]).toBeGreaterThan(-1));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("new look loads only the trimmed build", () => {
    expect(loader).toContain("/games/kit3d/three-global.js");
    expect(boot).toContain("three.kit.min.js");
    expect(boot).not.toContain("three.min.js\"");
    expect(boot).toContain("/games/ai-game-lab/games/race-new.js");
    expect(boot).not.toMatch(/games\/race\.js/);
  });
  it("start code waits for the engine", () => {
    expect(page).toContain("CCS_RACE_READY.then(");
    expect(boot).toContain("CCS_RACE_DONE");
  });
});

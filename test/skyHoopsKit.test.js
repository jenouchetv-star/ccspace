// CCS 3D kit phase 4: Sky Hoops on the kit (docs/superpowers/plans/2026-12-30-ccs-3d-kit-phase4-sky-hoops.md).
// Without ?look=new the page loads exactly today's scripts; with it, the trimmed three.js 0.160 and flight-new.js.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const page = readFileSync("games/sky-hoops.html", "utf8");
const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");
const boot = read("games/kit3d/boot-flight.js");
const eng = read("games/ai-game-lab/games/flight-new.js");
const loader = page.slice(page.indexOf("window.CCS_FLAGS"), page.indexOf("CCS_FLIGHT_READY.then("));

describe("Sky Hoops boot", () => {
  it("old look loads r128 and flight.js in today's order", () => {
    const old = ["/assets/vendor/three.min.js", "/games/pad-kit.js", "/games/ai-game-lab/arcade-kit.js", "/games/ai-game-lab/games/flight.js"];
    const at = old.map((s) => loader.indexOf(s));
    at.forEach((i, k) => expect(i, old[k]).toBeGreaterThan(-1));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("new look loads only the kit boot, and only when asked for", () => {
    expect(loader).toContain("/games/kit3d/boot-flight.js");
    expect(loader).toMatch(/look === "new"/);
    expect(boot).toContain("three.kit.min.js");
    expect(boot).not.toContain("three.min.js\"");
    expect(boot).toContain("/games/ai-game-lab/games/flight-new.js");
    expect(boot).toContain("CCS_FLIGHT_DONE");
  });
  it("start code waits for the engine", () => {
    expect(page).toContain("CCS_FLIGHT_READY.then(");
  });
  it("the port keeps r128's colors and one renderer", () => {
    expect(eng).toContain("ColorManagement.enabled = false");
    expect(eng).toContain("LinearSRGBColorSpace");
    expect(eng).toContain("useLegacyLights = true");
    expect(eng).toContain('look:"new"');
    expect(eng.match(/new THREE\.WebGLRenderer\(/g) || []).toHaveLength(1);
    expect(eng).toContain("K.snap3D(");
  });
});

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
  it("picks a tier for school computers and keeps the player's pick", () => {
    for (const k of ["pickStartTier(", "qualityGovernor(", '"ccs-hoops-quality"', "deviceMemory", "hardwareConcurrency"]) expect(eng, k).toContain(k);
  });
  it("setQuality is harmless when repeated and frees the shadow map on Low", () => {
    const body = eng.slice(eng.indexOf("function setQuality("), eng.indexOf("tierHooks.forEach("));
    expect(body).toMatch(/if \(t === tier\) return;/);
    expect(body).toContain("shadowMap");
    expect(body).toContain("dispose()");
  });
  it("the pause card has the Picture row", () => {
    const pauseCard = page.slice(page.indexOf('id="pauseOver"'), page.indexOf('id="endOver"') > 0 ? page.indexOf('id="endOver"') : undefined);
    for (const id of ['id="qLow"', 'id="qMed"', 'id="qHigh"']) expect(pauseCard, id).toContain(id);
    expect(page).toMatch(/CCS_FLIGHT_LOOK === "new"\) \$\("qrow"\)\.hidden = false/);
  });
  it("Misty Valley and the plane use the detailed shapes, and the old engine is untouched", () => {
    const valley = eng.slice(eng.indexOf("    valley(W){"), eng.indexOf("/* Pinwheel Fields"));
    for (const k of ["DK.pillar(", "DK.cap(", "DK.pine(", "DK.mountain(", "DK.meadow("]) expect(valley, k).toContain(k);
    expect(eng).toContain("ExtrudeGeometry(sh");
    const old = readFileSync("games/ai-game-lab/games/flight.js", "utf8");
    expect(old).not.toContain("DK.pillar(");
    expect(old).not.toContain("ColorManagement");
  });
  it("light, sun rays and the finish per world, off on Low", () => {
    for (const k of ["sunRays(", "sunRaysCanvas(", "bounceDir(", "makePost("]) expect(eng, k).toContain(k);
    const hook = eng.slice(eng.indexOf("onTier((t) => { /* light"), eng.indexOf("/* light */ });") + 15);
    expect(hook.length).toBeGreaterThan(20);
    expect(hook).toContain('t === "low"');
    expect(hook).toContain("rays.set(");
    expect(eng).toContain("post.render(scene, camera, worldLook().time");
  });
  it("the new engine parses", () => {
    expect(() => new Function(eng)).not.toThrow();
  });
  it("the finish keeps r128 colors here and stays the same for Ribbon Road", () => {
    expect(eng).toContain("linear:true");
    const post = readFileSync("games/kit3d/post.js", "utf8");
    expect(post).toContain("{ samples = 0, linear = false } = {}");
    expect(post).toContain("linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace");
    expect(readFileSync("games/ribbon-road/js/main.js", "utf8")).not.toContain("linear:");
  });
});

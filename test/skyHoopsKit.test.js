// CCS 3D kit phase 4: Sky Hoops on the kit (docs/superpowers/plans/2026-12-30-ccs-3d-kit-phase4-sky-hoops.md).
// With ?look=old the page loads exactly the old scripts; otherwise (everyone, owner 2026-12-31) the trimmed three.js 0.160 and flight-new.js.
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
  it("new look loads only the kit boot, and is on for everyone (owner 2026-12-31); ?look=old is the old one", () => {
    expect(loader).toContain("/games/kit3d/boot-flight.js");
    expect(loader).toMatch(/f\.look !== "old" : !\/\[\?&\]look=old/);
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
  it("Misty Valley and Cotton Sky clouds are billowy puff clusters, one draw per layer", () => {
    const valley = eng.slice(eng.indexOf("    valley(W){"), eng.indexOf("/* Pinwheel Fields"));
    const sky = eng.slice(eng.indexOf("    sky(W){"), eng.indexOf("/* Ribbon River"));
    for (const w of [valley, sky]){ expect(w).toContain("W.cloud("); expect(w).toContain("W.clouds("); }
    expect(valley).not.toContain("opacity:.32");
    expect(sky).not.toContain("const layers =");
    expect(eng).toContain("#include <fog_fragment>");
  });
  it("the bounce light comes from below (kit bounceDir is where it comes from)", () => {
    expect(eng).toContain("bounceL.position.set(b[0] * 50, b[1] * 50, b[2] * 50)");
  });
  it("the lights add up to about full brightness, not double (contrast)", () => {
    const looks = eng.slice(eng.indexOf("const LOOKS = {"), eng.indexOf("const KS = KIT.sky"));
    for (const m of looks.matchAll(/hemi:([.\d]+), amb:([.\d]+), sun:"#[0-9A-F]+", sunI:([.\d]+)/g)){
      const sum = +m[1] + +m[2] + +m[3];
      expect(sum).toBeLessThan(1.6);
    }
    expect([...looks.matchAll(/hemi:/g)].length).toBe(7);   // six worlds plus Snowy Peaks
    expect(eng).toContain("lights[0].intensity = L.hemi; lights[2].intensity = L.amb;");
  });
  it("the purple clouds are shaded puff clusters that stay on their hit area", () => {
    const body = eng.slice(eng.indexOf("  function makeClouds("), eng.indexOf("/* ---------- power-up orbs"));
    expect(body).toContain("puffMaterial(B, puffTex(B), 1, 0)");   // drift 0: the picture matches the hit area
    expect(body).toContain("cl.wx = cl.x + (cl.amp ? cl.amp * Math.sin(t * .55 + cl.ph) : 0)");
    expect(body).not.toContain("MeshPhongMaterial");
    expect(eng).toContain("c.x += sin(t * .12 + ph) * s * .25 * drift;");
  });
  it("soft sun shadows on Medium and High, none on Low, following the plane", () => {
    expect(eng).toContain("useSoftShadows(");
    const hook = eng.slice(eng.indexOf("onTier((t) => { /* shadows"), eng.indexOf("/* shadows */ });") + 17);
    expect(hook.length).toBeGreaterThan(20);
    expect(hook).toContain("renderer.shadowMap.enabled = shadowsOn");
    expect(hook).toContain("KQ.TIERS[t].shadows");
    expect(eng).toContain("W.cast = (...ms) => ms.forEach((m) => { m.castShadow = true; });"); expect(eng).toContain("W.cast(pil, cap);");
    expect(eng).toContain("sun.target.position.copy(");
  });
  it("rock pillars get carved rock detail and darker feet", () => {
    const valley = eng.slice(eng.indexOf("    valley(W){"), eng.indexOf("/* Pinwheel Fields"));
    expect(valley).toContain("W.rockNormal(");
    expect(valley).toContain("groundContact(");
  });
  it("lakes and rivers ripple and shine", () => {
    expect(eng).toContain("rippleWater(");
    const valley = eng.slice(eng.indexOf("    valley(W){"), eng.indexOf("/* Pinwheel Fields"));
    const river = eng.slice(eng.indexOf("    river(W){"), eng.indexOf("    hills(W){"));
    for (const w of [valley, river]){ expect(w).toContain("W.water("); expect(w).toMatch(/\.tick\(t\)/); }
    expect(river).toContain('setAttribute("uv"');
  });
  it("the plane is a jet: pointed body, delta wings, twin fins, glowing nozzle; same parts for the game", () => {
    const body = eng.slice(eng.indexOf("  function buildPlane("), eng.indexOf("  function makeGems("));
    expect(body).toContain("new THREE.LatheGeometry(prof");
    expect(body).toContain("twin tail fins");
    expect(body).not.toContain("eyes"); expect(body).not.toContain("smile");
    expect(body).toMatch(/return \{ group:g, prop, shield, bodyM, tips:\[/);
    expect(body).toContain("tail:new THREE.Vector3(");
  });
  it("Hills and Treehouse use the detailed shapes (owner: levels 5 and 6 looked low quality)", () => {
    const hills = eng.slice(eng.indexOf("    hills(W){"), eng.indexOf("    treehouse(W){"));
    const tree = eng.slice(eng.indexOf("    treehouse(W){"), eng.indexOf("    valley(W){"));
    expect(hills).toContain("DK.hill()"); expect(hills).toContain("DK.balloon()"); expect(hills).toContain("DK.meadow(");
    expect(tree).toContain("DK.trunk(P.soft)"); expect(tree).toContain("DK.canopy()"); expect(tree).toContain("W.cast(trunks");
    expect(eng).toContain("new THREE.IcosahedronGeometry(s, 1)");   // leaf clumps stay light: hundreds on screen
  });
  it("arcade HUD on the new look only: score plate, timer ring, combo badge, track jet, speed dial, power chips", () => {
    const hud = eng.slice(eng.indexOf("      function drawHud(){"), eng.indexOf("      function hudTick(){"));
    for (const bit of ["timer ring", "score plate", "course track", "combo badge", "speed dial", "power-ups: chips"]) expect(hud).toContain(bit);
    expect(hud).toContain("x.rotate(Math.PI / 2)");   // the track jet points at the flag
    expect(hud).toContain("const narrow = cw < 640");
    expect(eng).toContain("flex-direction:row-reverse");   // + and - in a row under the dial
    const page = read("games/sky-hoops.html");
    expect(page).toContain('if (nl) document.documentElement.classList.add("look-new")');
    expect(page).toMatch(/\.look-new \.hud \.tags\{ position:absolute; width:1px; height:1px; overflow:hidden;/);   // still read by screen readers
    expect(page).not.toMatch(/^\s*\.hbtn\{[^}]*999px/m);   // the old look keeps its square buttons
  });
  it("Low look for Space and Ribbon River: nebula, glowing banded planets, full stars; patchy grass, leafy trees, bushes, far hills", () => {
    const space = eng.slice(eng.indexOf("    space(W){"), eng.indexOf("    sky(W){"));
    expect(space).toContain("W.tw(900,");                 // the full star sky on every tier
    expect(space).toContain("DK.planet()");
    expect(space).toContain("AdditiveBlending");          // the planet glow and the nebula
    expect(space).toContain("nebula.position.copy(cam.position)");
    const river = eng.slice(eng.indexOf("    river(W){"), eng.indexOf("    hills(W){"));
    for (const bit of ["DK.meadow(", "DK.stem(", "DK.canopy()", "DK.bush()", "DK.hill()"]) expect(river).toContain(bit);
    expect(river).toContain("n = W.dense ? 1 : .6");
  });
  it("the jet is air-show blue with yellow trim and a racing stripe down the top (owner)", () => {
    const jet = eng.slice(eng.indexOf("  function buildPlane(P, B){"), eng.indexOf("const prop = new THREE.Group()"));
    expect(jet).toContain('std("#2F6BD8"');               // a bright royal blue (owner: navy was too dark)
    expect(jet).toContain('std("#F2C230"');               // CCS sun yellow trim
    expect(jet).toContain("Math.PI - .2, .4)");          // the stripe: a slice of the body along the top
    for (const bit of ["yellow wingtips", "yellow tail-plane tips", "the yellow top of the fin"]) expect(jet).toContain(bit);
  });
  it("level 5 in the new look is Snowy Peaks, a real mountain landscape, not Rainbow Hills (owner)", () => {
    expect(eng).toContain('K.THEMES.peaks = { name:"Snowy Peaks"');
    const peaks = eng.slice(eng.indexOf("    peaks(W){"), eng.indexOf("    /* Pinwheel Fields"));
    for (const bit of ["DK.peak(P.soft)", "DK.pine(", "W.water(", "DK.meadow("]) expect(peaks).toContain(bit);
    expect(eng).toContain("peaks:18 }");
    expect(eng).toMatch(/peaks:\{ time:"sunset"/);
    const page = read("games/sky-hoops.html");
    expect(page).toContain('if (window.CCS_FLIGHT_LOOK === "new"){ WORLDS[3] = ["peaks", "Snowy Peaks"];');
    expect(page).toContain('["hills", "Rainbow Hills"]');   // the old look keeps its five original worlds plus Misty Valley
  });
  it("a world change frees the old lights' shadow maps and sun targets (final review: leaked ~40-160 MB per tour)", () => {
    const rs = eng.slice(eng.indexOf("function reskin(n){"), eng.indexOf("const fxApi"));
    expect(rs).toContain("lights.forEach((l) => { scene.remove(l); if (l.target) scene.remove(l.target); if (l.dispose) l.dispose(); });");
  });
});

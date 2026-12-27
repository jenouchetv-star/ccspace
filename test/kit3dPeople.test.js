// CCS 3D kit: the Quaternius drivers, posed once and baked to a plain mesh (Kart Rally's new look).
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { MeshoptDecoder } from "../assets/vendor/three/0.160.0/addons/libs/meshopt_decoder.module.js";
import { parseGLB, bakePose, OUTFITS, driverOutfit, DRIVER_FILES } from "../games/kit3d/people.js";

const file = (n) => { const b = readFileSync(`assets/games/kart-rally/drivers/${n}.glb`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const height = (g) => { g.computeBoundingBox(); return g.boundingBox.max.y - g.boundingBox.min.y; };
const sat = (hex) => { const c = new THREE.Color(hex), hsl = {}; c.getHSL(hsl); return hsl.s; };

describe("3D kit people", () => {
  it("reads a driver file", async () => {
    await MeshoptDecoder.ready;
    const glb = parseGLB(file("Casual_Male"), MeshoptDecoder);
    expect(glb.json.skins).toHaveLength(1);
    expect(glb.json.animations.map((a) => a.name)).toContain("SitDown");
  });
  it("the seated pose is much shorter than standing, with colors on every vertex", async () => {
    await MeshoptDecoder.ready;
    const glb = parseGLB(file("Casual_Male"), MeshoptDecoder);
    const stand = bakePose(THREE, glb, { clip: null, outfit: driverOutfit(0, "#C68642") });
    const sit = bakePose(THREE, glb, { clip: "SitDown", outfit: driverOutfit(0, "#C68642") });
    expect(height(sit)).toBeLessThan(height(stand) * 0.95);   // big-headed toy people: sitting drops them a little
    expect(sit.attributes.color.count).toBe(sit.attributes.position.count);
    expect(sit.attributes.normal).toBeTruthy();
  });
  it("paints the outfit, not the file's dull colors", async () => {
    await MeshoptDecoder.ready;
    const glb = parseGLB(file("Casual2_Female"), MeshoptDecoder);
    const o = driverOutfit(2, "#8D5524");
    const g = bakePose(THREE, glb, { clip: "SitDown", outfit: o });
    const shirt = new THREE.Color(o.shirt), col = g.attributes.color;
    let hits = 0; for (let i = 0; i < col.count; i++) if (Math.abs(col.getX(i) - shirt.r) < 1e-3 && Math.abs(col.getY(i) - shirt.g) < 1e-3 && Math.abs(col.getZ(i) - shirt.b) < 1e-3) hits++;
    expect(hits).toBeGreaterThan(100);
  });
  it("every outfit is colorful: bright shirts and pants that differ", () => {
    expect(OUTFITS.length).toBeGreaterThanOrEqual(6);
    for (const o of OUTFITS) { expect(sat(o.shirt)).toBeGreaterThan(0.5); expect(sat(o.pants)).toBeGreaterThan(0.4); expect(o.shirt).not.toBe(o.pants); }
    expect(DRIVER_FILES).toHaveLength(5);
    expect(DRIVER_FILES).not.toContain("Casual2_Male");   // the mohawk driver is out (owner)
  });
  it("grip: the hands reach forward to the wheel (the body reaches further forward, the seat stays put)", async () => {
    await MeshoptDecoder.ready;
    const glb = parseGLB(file("Casual_Male"), MeshoptDecoder), o = driverOutfit(0, "#C68642");
    const sit = bakePose(THREE, glb, { clip: "SitDown", outfit: o }); sit.computeBoundingBox();
    const b = sit.boundingBox, h = b.max.y - b.min.y;
    const grip = { x: h * 0.12, y: b.min.y + h * 0.55, z: b.max.z + h * 0.05 };
    const held = bakePose(THREE, glb, { clip: "SitDown", outfit: o, grip }); held.computeBoundingBox();
    expect(held.boundingBox.max.z).toBeGreaterThan(b.max.z + h * 0.02);          // the hands are out in front now
    expect(held.boundingBox.min.y).toBeCloseTo(b.min.y, 3);                         // legs and seat did not move
    expect(held.attributes.position.count).toBe(sit.attributes.position.count);
  });
});

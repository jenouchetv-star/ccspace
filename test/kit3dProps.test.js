// CCS 3D kit: world dressing (props built from primitives, colors baked in, standing on the ground).
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { mergeGeometries } from "../assets/vendor/three/0.160.0/addons/utils/BufferGeometryUtils.js";
import { PROPS } from "../games/kit3d/props.js";
import { DENSITY } from "../games/kit3d/scatter.js";

describe("3D kit props", () => {
  for (const [name, make] of Object.entries(PROPS)) {
    it(`${name}: one merged shape with colors and normals, standing on the ground, small`, () => {
      const g = make(THREE, mergeGeometries);
      expect(g).toBeTruthy();
      for (const a of ["position", "normal", "color"]) expect(g.attributes[a]).toBeTruthy();
      g.computeBoundingBox(); const b = g.boundingBox;
      expect(b.min.y).toBeGreaterThan(-0.05); expect(b.min.y).toBeLessThan(0.2);
      expect(b.max.y).toBeLessThan(1.3);
      expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z)).toBeLessThan(2.3);
      expect(g.attributes.position.count / 3).toBeLessThan(2000);   /* cheap enough to draw hundreds */
    });
  }

  it("a bench faces +z: its back is behind the seat", () => {
    const g = PROPS.bench(THREE, mergeGeometries), p = g.attributes.position;
    let backZ = 0, n = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.7) { backZ += p.getZ(i); n++; }
    expect(backZ / n).toBeLessThan(-0.15);
  });

  it("fences are all or nothing by tier; small things thin out on lower tiers", () => {
    expect(DENSITY.whole).toEqual({ low: 1, medium: 1, high: 1 });
    expect(DENSITY.props.low).toBeLessThan(DENSITY.props.high);
  });

  it("Ribbon Road places them on the new look only, with their own random numbers", () => {
    const scene = readFileSync("games/ribbon-road/js/scene.js", "utf8");
    expect(scene).toContain("const dr = rng(173)");
    for (const k of ["bench", "trashCan", "hydrant", "planter", "fencePanel", "flowerClump", "rock"]) expect(scene).toContain(`propAt.${k}.push(`);
    expect(scene).toContain("lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 2.5)");
  });
});

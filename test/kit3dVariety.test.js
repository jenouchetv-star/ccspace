// CCS 3D kit: building variety (per-building shade, shop front offset).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { shade, tint, shiftU } from "../games/kit3d/variety.js";

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

describe("3D kit building variety", () => {
  it("shade stays near 1: brightness in range, warm leans red over blue, neutral when the leans are zero", () => {
    expect(shade(seq(0.5, 0.5, 0.5))).toEqual([0.97, 0.97, 0.97].map((x) => expect.closeTo(x, 5)));
    const warm = shade(seq(1, 1, 0.5));
    expect(warm[0]).toBeGreaterThan(warm[2]);
    for (let k = 0; k < 50; k++) { const r = Math.random; const s = shade(r); for (const c of s) { expect(c).toBeGreaterThan(0.6); expect(c).toBeLessThan(1.4); } }
  });

  it("tint paints every vertex; shiftU slides side faces only", () => {
    const g = tint(THREE, new THREE.BoxGeometry(1, 1, 1), [0.5, 0.6, 0.7]);
    const c = g.attributes.color; expect(c.count).toBe(g.attributes.position.count); expect([c.getX(7), c.getY(7), c.getZ(7)].map((v) => +v.toFixed(2))).toEqual([0.5, 0.6, 0.7]);
    const b = new THREE.BoxGeometry(1, 1, 1), before = b.attributes.uv.array.slice();
    shiftU(b, 0.25);
    const n = b.attributes.normal;
    for (let i = 0; i < n.count; i++) {
      const moved = b.attributes.uv.getX(i) - before[i * 2];
      expect(moved).toBeCloseTo(Math.abs(n.getY(i)) > 0.5 ? 0 : 0.25);
    }
  });

  it("Ribbon Road uses it on the new look only, with its own random numbers", () => {
    const scene = readFileSync("games/ribbon-road/js/scene.js", "utf8");
    expect(scene).toContain('import { shade, tint, shiftU } from "../../kit3d/variety.js";');
    expect(scene).toContain("const vr = rng(131);");
    expect(scene).toMatch(/NEW \? tint\(THREE, g, /);
    expect(scene).toContain("porchGeo");
  });
});

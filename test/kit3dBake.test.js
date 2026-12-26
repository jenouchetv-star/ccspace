// CCS 3D kit: corner shading (ambient occlusion) baked into vertex colors once, when the world is built.
import { describe, it, expect } from "vitest";
import { indexBoxes, bakeAO, aoToColors } from "../games/kit3d/bake.js";

describe("3D kit baked shading", () => {
  it("a vertex at the foot of a wall is darker than one in the open", () => {
    const idx = indexBoxes([{ x0: 0, y0: 0, z0: -10, x1: 1, y1: 10, z1: 10 }]);
    const ao = bakeAO(new Float32Array([-0.2, 0.05, 0, -30, 0.05, 0]), new Float32Array([0, 1, 0, 0, 1, 0]), idx);
    expect(ao[0]).toBeLessThan(ao[1] - 0.15);
    expect(ao[1]).toBeGreaterThan(0.95);
    expect(Math.min(...ao)).toBeGreaterThanOrEqual(0.45);
  });
  it("a wall's foot is darker than its top (the ground shades it)", () => {
    const idx = indexBoxes([]);
    const ao = bakeAO(new Float32Array([0, 0.2, 0, 0, 8, 0]), new Float32Array([1, 0, 0, 1, 0, 0]), idx);
    expect(ao[0]).toBeLessThan(ao[1]);
  });
  it("shades base color only: white by default, or the given colors", () => {
    expect(Array.from(aoToColors(new Float32Array([0.5, 1])))).toEqual([0.5, 0.5, 0.5, 1, 1, 1]);
    const c = aoToColors(new Float32Array([0.5]), new Float32Array([1, 0.5, 0.2]));
    expect(Array.from(c).map((v) => +v.toFixed(3))).toEqual([0.5, 0.25, 0.1]);
  });
  it("bakes 50k vertices against 500 boxes in under 600 ms", () => {
    let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const boxes = []; for (let i = 0; i < 500; i++) { const x = r() * 1000, z = r() * 1000; boxes.push({ x0: x, y0: 0, z0: z, x1: x + 15, y1: 5 + r() * 30, z1: z + 15 }); }
    const n = 50000, p = new Float32Array(n * 3), nm = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = r() * 1000; p[i * 3 + 1] = r() * 3; p[i * 3 + 2] = r() * 1000; nm[i * 3 + 1] = 1; }
    const idx = indexBoxes(boxes), t0 = performance.now();
    bakeAO(p, nm, idx);
    expect(performance.now() - t0).toBeLessThan(600);
  });
});

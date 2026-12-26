// CCS 3D kit: meshes stored in smaller numbers (16-bit positions, 8-bit normals) to save memory on weak GPUs.
import { describe, it, expect } from "vitest";
import { quantizePositions, quantizeNormals } from "../games/kit3d/quantize.js";

describe("3D kit quantized meshes", () => {
  it("quantized positions decode within one step; normals within 1/127", () => {
    const p = new Float32Array([-40, 0, 12.3, 40, 9.5, -12.3, 3.3, 4.4, 5.5]);
    const q = quantizePositions(p);
    expect(q.data).toBeInstanceOf(Int16Array);
    for (let i = 0; i < p.length; i++) {
      const back = q.offset[i % 3] + (q.data[i] / 32767) * q.scale[i % 3];
      expect(Math.abs(back - p[i])).toBeLessThanOrEqual(q.scale[i % 3] / 32767 + 1e-6);
    }
    const n = quantizeNormals(new Float32Array([0, 1, 0, 0.6, 0, 0.8]));
    expect(n).toBeInstanceOf(Int8Array);
    expect(n[1]).toBe(127); expect(Math.abs(n[3] / 127 - 0.6)).toBeLessThanOrEqual(1 / 127);
  });
  it("a flat mesh (no height) still decodes", () => {
    const q = quantizePositions(new Float32Array([0, 0, 0, 10, 0, 10]));
    expect(q.scale[1]).toBeGreaterThan(0);
    expect(q.offset[1] + (q.data[1] / 32767) * q.scale[1]).toBeCloseTo(0, 6);
  });
});

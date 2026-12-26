// CCS 3D kit: scatter (instanced small things near the camera, density by tier).
import { describe, it, expect } from "vitest";
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { makeScatter } from "../games/kit3d/scatter.js";

const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshBasicMaterial();
const row = (n, step) => Array.from({ length: n }, (_, i) => ({ x: i * step, z: 0 }));

describe("3D kit scatter", () => {
  it("draws only the copies near the camera", () => {
    const sc = makeScatter(THREE, geo, mat, row(100, 10), { near: 95 });
    sc.update({ x: 0, y: 2, z: 0 }, "high");
    expect(sc.mesh.count).toBe(10);   /* 0..90 m */
    sc.update({ x: 500, y: 2, z: 0 }, "high");
    expect(sc.mesh.count).toBe(19);   /* 410..590 m */
  });

  it("each tier draws its share, and a lower tier's copies are always among the higher tier's", () => {
    const items = Array.from({ length: 400 }, (_, i) => ({ x: (i % 20) * 2, z: Math.floor(i / 20) * 2 }));
    const sc = makeScatter(THREE, geo, mat, items, { near: 500, density: { low: 0, medium: 0.55, high: 1 } });
    const at = (tier) => { sc.update({ x: 1 + Math.random() * 0, y: 2, z: 0 }, tier); const s = new Set(); const m = new THREE.Matrix4(); for (let i = 0; i < sc.mesh.count; i++) { sc.mesh.getMatrixAt(i, m); s.add(m.elements[12] + "," + m.elements[14]); } return s; };
    const low = at("low"), med = at("medium"), high = at("high");
    expect(low.size).toBe(0);
    expect(med.size).toBeGreaterThan(400 * 0.45); expect(med.size).toBeLessThan(400 * 0.65);
    expect(high.size).toBe(400);
    for (const k of med) expect(high.has(k)).toBe(true);
  });

  it("keeps each copy's color", () => {
    const sc = makeScatter(THREE, geo, mat, [{ x: 0, z: 0, color: new THREE.Color(1, 0, 0) }, { x: 3, z: 0, color: new THREE.Color(0, 1, 0) }], { near: 50 });
    sc.update({ x: 0, y: 2, z: 0 }, "high");
    const c = new THREE.Color(); sc.mesh.getColorAt(1, c);
    expect([c.r, c.g, c.b]).toEqual([0, 1, 0]);
  });

  it("does no work while the camera barely moves", () => {
    const sc = makeScatter(THREE, geo, mat, row(50, 3), { near: 30 });
    sc.update({ x: 0, y: 2, z: 0 }, "high"); const v = sc.mesh.instanceMatrix.version;
    sc.update({ x: 1, y: 2, z: 1 }, "high");
    expect(sc.mesh.instanceMatrix.version).toBe(v);
  });
});

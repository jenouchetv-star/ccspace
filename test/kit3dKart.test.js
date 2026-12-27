// CCS 3D kit: the detailed kart (Kart Rally's new look).
import { describe, it, expect, vi } from "vitest";

vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { buildKart, kartPaint, KART_LOD } from "../games/kit3d/kart.js";

const tris = (obj) => { let n = 0; obj.traverseVisible((o) => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return n; };
const meshes = (obj) => { let n = 0; obj.traverseVisible((o) => { if (o.isMesh) n++; }); return n; };
const spec = { color: "#FF4F6E", skin: "#C68642" };

describe("3D kit kart", () => {
  it("has four wheels, two of them steering, where today's kart has them", () => {
    const k = buildKart(THREE, spec);
    expect(k.wheels).toHaveLength(4);
    expect(k.steer).toHaveLength(2);
    k.root.updateMatrixWorld(true);
    const p = new THREE.Vector3(); k.wheels[0].getWorldPosition(p);
    expect(p.x).toBeCloseTo(0.98, 2); expect(p.y).toBeCloseTo(0.46, 2); expect(p.z).toBeCloseTo(0.9, 2);
  });
  it("the far version is much lighter", () => {
    const k = buildKart(THREE, spec);
    const near = tris(k.root);
    k.setLOD(KART_LOD.far);
    expect(tris(k.root)).toBeLessThan(near * 0.4);
    k.setLOD(KART_LOD.near);
    expect(tris(k.root)).toBe(near);
  });
  it("draws the body in three meshes plus the four wheels", () => {
    expect(meshes(buildKart(THREE, spec).root)).toBeLessThanOrEqual(7);
  });
  it("clear coat paint is physical, plain paint is standard", () => {
    expect(kartPaint(THREE, "#3D8BFF", { clearcoat: true }).clearcoat).toBe(1);
    expect(kartPaint(THREE, "#3D8BFF", { clearcoat: false }).isMeshPhysicalMaterial).toBeFalsy();
    const k = buildKart(THREE, spec);
    k.setPaint(true); expect(k.paintMesh.material.isMeshPhysicalMaterial).toBe(true);
    k.setPaint(false); expect(k.paintMesh.material.isMeshPhysicalMaterial).toBeFalsy();
  });
  it("is the same every time", () => {
    expect(tris(buildKart(THREE, spec).root)).toBe(tris(buildKart(THREE, spec).root));
  });
  it("the enhanced wheel: tread, stripe and spokes; radius 0.46 round the x axle; a light far version", async () => {
    const { wheelGeometry } = await import("../games/kit3d/kart.js");
    const near = wheelGeometry(THREE), far = wheelGeometry(THREE, { radial: 9, detail: false });
    near.computeBoundingBox();
    const b = near.boundingBox;
    expect(b.max.y).toBeGreaterThan(0.46); expect(b.max.y).toBeLessThan(0.5);   // tread blocks stand just proud of the tire
    expect(b.max.x).toBeLessThan(0.26);                                         // no wider than the old wheel plus the cap
    expect(near.attributes.color).toBeTruthy();
    expect(far.attributes.position.count).toBeLessThan(near.attributes.position.count / 4);
  });
});

import { describe, it, expect, vi } from "vitest";
vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "three";
import { findSeat, dressCabin, grainCanvas } from "../games/ribbon-road/js/cabin.js";

const fakeCanvas = (w, h) => ({ width: w, height: h, getContext: () => ({ createImageData: (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }), putImageData() {} }) });
function carWith(screenZ) {
  const root = new THREE.Group();
  const screens = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2).translate(0.3, 0.9, screenZ), new THREE.MeshStandardMaterial({ name: "Screens" }));
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1.5), new THREE.MeshStandardMaterial({ name: "Trim" }));
  const paint = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 2), new THREE.MeshStandardMaterial({ name: "Paint_Red" }));
  root.add(screens, trim, paint); root.position.set(50, 0, 20);
  return { root, screens, trim, paint };
}

describe("Ribbon Road cabin (driver's seat view)", () => {
  it("puts the eye behind the driver's gauges, in the car's own space", () => {
    const { root } = carWith(-0.5);
    const s = findSeat(THREE, root);
    expect(s.eye.x).toBeLessThan(0.1);
    expect(s.eye.z).toBeCloseTo(-0.5, 1);
    expect(s.eye.y).toBeGreaterThan(0.9);
    expect(s.at.x).toBeGreaterThan(10);
  });
  it("falls back to a usual seat spot when there is only a centre screen, and null without screens", () => {
    expect(findSeat(THREE, carWith(-0.2).root).eye.z).toBeCloseTo(-0.4, 2);
    expect(findSeat(THREE, new THREE.Group())).toBeNull();
  });
  it("lights the screens, grains the dashboard, never touches shared or paint materials", () => {
    const { root, screens, trim, paint } = carWith(-0.5);
    const shared = screens.material, paintMat = paint.material;
    const cab = dressCabin(THREE, root, fakeCanvas);
    expect(screens.material).not.toBe(shared);
    expect(shared.emissiveIntensity).toBe(1);
    expect(screens.material.emissiveIntensity).toBeGreaterThan(0.5);
    expect(trim.material.bumpMap).toBeTruthy();
    expect(paint.material).toBe(paintMat);
    cab.setInside(true); expect(trim.material.emissive.r).toBeGreaterThan(0);
    cab.setInside(false); expect(trim.material.emissive.r).toBe(0);
    const again = trim.material; dressCabin(THREE, root, fakeCanvas); expect(trim.material).toBe(again);
  });
  it("draws a grain picture", () => { expect(grainCanvas(fakeCanvas, 8).width).toBe(8); });
});

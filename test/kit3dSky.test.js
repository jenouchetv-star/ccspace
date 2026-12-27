import { describe, it, expect, vi } from "vitest";
vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "three";
import { SKY_TIMES, skyTime, bounceDir, raysFor, sunRays } from "../games/kit3d/sky.js";

describe("kit3d sky", () => {
  it("bounce light comes from below, on the side away from the sun", () => {
    const [x, y, z] = bounceDir([0.7, 0.75, 0.35]);
    expect(y).toBeLessThan(0);
    expect(x).toBeLessThan(0);
    expect(z).toBeLessThan(0);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
  });
  it("no bounce and no rays at night; rays strongest at sunset", () => {
    expect(SKY_TIMES.night.bounce).toBe(0);
    expect(raysFor("night", "high")).toBe(0);
    expect(raysFor("sunset", "medium")).toBeGreaterThan(raysFor("day", "medium"));
  });
  it("no sun rays on Low", () => {
    expect(raysFor("sunset", "low")).toBe(0);
    expect(raysFor("day", "low")).toBe(0);
  });
  it("an unknown time falls back to day", () => {
    expect(skyTime("noon")).toBe(SKY_TIMES.day);
  });
  it("the ray card is additive, hidden at zero, and sits out along the sun direction", () => {
    const canvas = { width: 4, height: 4 };
    const r = sunRays(THREE, { canvas, distance: 100 });
    expect(r.sprite.material.blending).toBe(THREE.AdditiveBlending);
    expect(r.sprite.material.depthWrite).toBe(false);
    r.set(0);
    expect(r.sprite.visible).toBe(false);
    r.set(0.5, "#ffaa66");
    expect(r.sprite.visible).toBe(true);
    r.place({ x: 10, y: 2, z: -5 }, [0, 1, 0]);
    expect(r.sprite.position.toArray()).toEqual([10, 102, -5]);
  });
});

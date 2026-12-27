import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "three";
import { rippleWater, mistCards, makeMist, MIST, MIST_TIERS } from "../games/kit3d/water.js";

describe("kit3d water", () => {
  it("rippleWater swaps the normal map read for two drifting layers and ticks time", () => {
    const m = new THREE.MeshStandardMaterial({ normalMap: new THREE.Texture() });
    rippleWater(m);
    const sh = { uniforms: {}, fragmentShader: "#include <common>\nvec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;", vertexShader: "" };
    m.onBeforeCompile(sh);
    expect(sh.fragmentShader).toContain("ccsWaterTime");
    expect(sh.fragmentShader.match(/texture2D\( normalMap/g).length).toBe(2);
    m.userData.tick(5);
    expect(sh.uniforms.ccsWaterTime.value).toBe(5);
    expect(m.customProgramCacheKey()).toContain("ripple");
  });

  it("mistCards only lands on water and keeps both heights", () => {
    const cards = mistCards([0, 0, 400, 400], (x, z) => x < 200);
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((c) => c.x < 200)).toBe(true);
    expect(cards.every((c) => c.y > 0.5 && c.y < 3.5)).toBe(true);
  });

  it("makeMist draws nothing on Low, only nearby cards otherwise, and follows the time of day", () => {
    const cards = mistCards([0, 0, 2000, 2000], () => true);
    const mist = makeMist(THREE, cards, new THREE.Texture(), { near: 300 });
    mist.setTime("sunset");
    expect(mist.material.opacity).toBe(MIST.sunset);
    mist.update(0, "low", { x: 0, z: 0 });
    expect(mist.mesh.visible).toBe(false);
    mist.update(0, "high", { x: 0, z: 0 });
    expect(mist.mesh.count).toBeGreaterThan(0);
    expect(mist.mesh.count).toBeLessThan(cards.length);
    expect(MIST_TIERS.low).toBe(0);
    expect(MIST.sunset).toBeGreaterThan(MIST.day);
  });

  it("Ribbon Road uses ripples and mist on the new look", () => {
    const src = readFileSync("games/ribbon-road/js/scene.js", "utf8");
    expect(src).toContain("rippleWater(waterMat)");
    expect(src).toContain("mist.update(t, quality, car)");
    expect(src).toContain("mist.setTime(time");
  });
});

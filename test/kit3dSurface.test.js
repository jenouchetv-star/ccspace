// CCS 3D kit: surface detail (bumps and shininess from a surface's own picture, tiling breakup).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { heightToNormal, heightOf, roughnessFrom, breakTiling } from "../games/kit3d/surface.js";

describe("3D kit surface detail", () => {
  it("flat ground points straight out; a rise to the right tilts the normal left; edges wrap so it tiles", () => {
    const flat = heightToNormal(new Float32Array(16).fill(0.5), 4, 4);
    expect([...flat.slice(0, 4)]).toEqual([128, 128, 255, 255]);
    const ramp = new Float32Array(16); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) ramp[y * 4 + x] = x === 2 ? 1 : 0;
    const n = heightToNormal(ramp, 4, 4);
    expect(n[1 * 4]).toBeLessThan(128);          /* x=1, rising toward x=2: normal leans left */
    expect(n[3 * 4]).toBeGreaterThan(128);       /* x=3, falling away from x=2: leans right */
    expect(n[0]).toBe(128);                      /* x=0: neighbours x=3 (wrapped) and x=1 both low */
  });

  it("next to a groove in the row below, the surface leans toward it (down the texture)", () => {
    const h = new Float32Array(16).fill(1); for (let x = 0; x < 4; x++) h[2 * 4 + x] = 0;   /* row 2 is a crack */
    const n = heightToNormal(h, 4, 4);
    expect(n[(1 * 4) * 4 + 1]).toBeLessThan(128);   /* row 1: drops toward row 2 below it */
    expect(n[(3 * 4) * 4 + 1]).toBeGreaterThan(128);   /* row 3: rises away from it */
  });

  it("height is brightness; roughness maps dark to the low value and light to the high one", () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
    expect([...heightOf(px, 2, 1)]).toEqual([0, 1]);
    const r = roughnessFrom(px, 2, 1, 0.4, 0.8);
    expect(r[1]).toBe(Math.round(0.4 * 255)); expect(r[5]).toBe(Math.round(0.8 * 255));
  });

  it("tiling breakup patches the color after the map, keeps earlier patches, own program key", () => {
    const m = new THREE.MeshStandardMaterial(); let earlier = false; m.onBeforeCompile = () => { earlier = true; };
    breakTiling(m);
    const sh = { vertexShader: "", fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(sh);
    expect(earlier).toBe(true);
    expect(sh.fragmentShader).toContain("vMapUv * 0.1300");
    expect(sh.fragmentShader).toContain("diffuseColor.rgb *= 1.0 + 0.380");
    expect(m.customProgramCacheKey().endsWith("|tiling:0.13,0.031:0.38")).toBe(true);
  });

  it("Ribbon Road uses it on the new look only: roads, corner patches, sidewalks, grass", () => {
    const scene = readFileSync("games/ribbon-road/js/scene.js", "utf8");
    expect(scene).toContain('import { detailFromMap, breakTiling } from "../../kit3d/surface.js";');
    expect(scene).toMatch(/if \(NEW\) \{\s*\/\* surface detail/);
    for (const m of ["M.road[k]", "M.plain", "M.plaza", "M.grass"]) expect(scene).toContain(`detailFromMap(THREE, ${m}`);
    expect(scene).toContain("breakTiling(M.grass");
  });
});

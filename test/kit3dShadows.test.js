// CCS 3D kit: softer sun shadows (rotated disk instead of a stepped grid).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { softShadowChunk, SOFT_TAPS, penumbra } from "../games/kit3d/shadows.js";

describe("3D kit soft shadows", () => {
  const orig = THREE.ShaderChunk.shadowmap_pars_fragment;

  it("blur is narrow at contact, grows with distance from the caster, capped at the radius, smaller texels on a smaller map", () => {
    expect(penumbra(0, 6)).toBe(0.75);
    expect(penumbra(5, 6)).toBeCloseTo(3);
    expect(penumbra(40, 6)).toBe(6);
    expect(penumbra(5, 6, { mapSize: 1024 })).toBeCloseTo(1.5);
  });

  it("replaces three's 17-tap PCF grid: an 8-read look for the caster (lit stops there), then a 16-tap disk turned per pixel", () => {
    const out = softShadowChunk(orig, { depthRange: 599 });
    expect(out).toContain("k += 2");
    expect(out).toContain("if ( ccsN > 0.0 )");
    expect(out).toContain("* 599.0000");
    expect(out).toContain("* ccsR, shadowCoord.z )");
    expect(out).not.toBe(orig);
    expect(out).toContain("ccsDisk[ 16 ]");
    expect(out).toContain("gl_FragCoord.xy");
    expect(out).not.toContain("( 1.0 / 17.0 )");
    expect(SOFT_TAPS).toBe(16);
    /* the soft and VSM branches are untouched */
    const soft = (s) => s.slice(s.indexOf("SHADOWMAP_TYPE_PCF_SOFT"));
    expect(soft(out)).toBe(soft(orig));
  });

  it("leaves an unknown chunk as it was", () => {
    expect(softShadowChunk("void main() {}")).toBe("void main() {}");
  });

  it("is used by the new look only, with a blur width per quality tier", () => {
    const main = readFileSync("games/ribbon-road/js/main.js", "utf8"), scene = readFileSync("games/ribbon-road/js/scene.js", "utf8");
    expect(scene).toContain("if (NEW) useSoftShadows(THREE, { depthRange: sun.shadow.camera.far - sun.shadow.camera.near });");
    expect(main).toContain("renderer.shadowMap.type = NEW_LOOK ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;");
    expect(scene).toMatch(/sun\.shadow\.radius = q === "high" \? [\d.]+ : [\d.]+;/);
  });
});

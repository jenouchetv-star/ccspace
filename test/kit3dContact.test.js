// CCS 3D kit: corner shading where walls meet the ground.
import { describe, it, expect } from "vitest";
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { contactShade, groundContact } from "../games/kit3d/contact.js";

describe("3D kit ground-contact shading", () => {
  it("is darkest at the ground, fades smoothly, and is gone above the band", () => {
    expect(contactShade(0)).toBeCloseTo(0.32);
    expect(contactShade(1.4)).toBeGreaterThan(0.8);   /* most of it close to the ground */
    expect(contactShade(2.8)).toBe(1);
    expect(contactShade(10)).toBe(1);
    let prev = 0; for (let y = 0; y <= 2.8; y += 0.2) { const v = contactShade(y); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });

  it("patches a standard material's shaders: base color only, keeps an earlier patch, own program key", () => {
    const m = new THREE.MeshStandardMaterial();
    let earlier = false; m.onBeforeCompile = () => { earlier = true; }; m.customProgramCacheKey = () => "x";
    groundContact(m);
    const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
    m.onBeforeCompile(sh);
    expect(earlier).toBe(true);
    expect(sh.vertexShader).toContain("vGroundY = (modelMatrix * vec4(transformed, 1.0)).y;");
    expect(sh.fragmentShader).toContain("float gc = 1.0 - smoothstep(0.0, 2.80, vGroundY);");
    expect(sh.fragmentShader).toContain("diffuseColor.rgb *= 1.0 - 0.680 * gc * gc;");
    expect(sh.fragmentShader.indexOf("gc * gc;")).toBeLessThan(sh.fragmentShader.indexOf("#include <emissivemap_fragment>"));
    expect(m.customProgramCacheKey()).toBe("x|ground:2.8:0.68");
  });

  it("wraps a material only once, so a second call cannot declare vGroundY twice", () => {
    const m = new THREE.MeshStandardMaterial();
    groundContact(m); groundContact(m);
    const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
    m.onBeforeCompile(sh);
    expect(sh.vertexShader.split("varying float vGroundY;").length - 1).toBe(1);
    expect(sh.fragmentShader.split("varying float vGroundY;").length - 1).toBe(1);
  });
});

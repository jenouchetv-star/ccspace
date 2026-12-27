// CCS 3D kit: corner shading where walls meet the ground. A wall's own color fades darker over its bottom couple of
// metres (measured in the world, so it works on merged and quantized meshes too). Only the base color darkens: lit
// windows still glow at night. It is worked out per pixel by the GPU, so it costs nothing to build and next to
// nothing to draw. Together with the soft strips on the ground beside each wall, the corner reads as one shadow.

/** The darkening at a height above the ground (y in metres): 1 - strength at the ground, 1 at `height` and above;
    most of it close to the ground (it falls off with the square), like a real corner. */
export function contactShade(y, { height = 2.8, strength = 0.68 } = {}) {
  const t = Math.min(1, Math.max(0, y / height)), s = t * t * (3 - 2 * t);
  return 1 - strength * (1 - s) * (1 - s);
}

/**
 * Adds the ground-contact shading to a three.js material (keeps any patch it already has).
 * @param material a MeshStandardMaterial (or any material with the standard map_fragment chunk)
 * @param opts { height = 2.8, strength = 0.68 }
 * @returns the same material
 */
export function groundContact(material, { height = 2.8, strength = 0.68 } = {}) {
  /* once only: wrapping twice would declare vGroundY twice and the shader would fail to compile (walls vanish) */
  if (material.userData.groundContact) return material;
  material.userData.groundContact = true;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (sh, r) => {
    if (before) before.call(material, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vGroundY;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vGroundY = (modelMatrix * vec4(transformed, 1.0)).y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGroundY;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n  float gc = 1.0 - smoothstep(0.0, " + height.toFixed(2) + ", vGroundY);\n  diffuseColor.rgb *= 1.0 - " + strength.toFixed(3) + " * gc * gc;");
  };
  material.customProgramCacheKey = () => (key ? key.call(material) : "") + "|ground:" + height + ":" + strength;
  material.needsUpdate = true;
  return material;
}

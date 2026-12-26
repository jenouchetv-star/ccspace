// CCS 3D kit: surface detail for flat ground (roads, sidewalks, grass), made from each surface's own color picture so
// the bumps line up with what you see: dark cracks, joints and tyre wear sink in, bright paint and grass blades stand
// up. Also a shininess map (worn tyre tracks smoother than fresh asphalt) and a large-scale light/dark patching for
// ground that would otherwise show the same tile repeating. Built once at load; a texture read or two while drawing.

const lum = (d, i) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;

/**
 * A tangent-space normal map (RGBA bytes) from a height field, wrapping at the edges so it tiles.
 * @param height Float32Array w*h, 0..1 (higher = raised)
 * @param strength how steep a full 0..1 step is
 */
export function heightToNormal(height, w, h, strength = 2) {
  const out = new Uint8ClampedArray(w * h * 4), at = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    /* texture rows grow downward; normal-map green points up the texture (+v), so flip the y slope */
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    out[i] = 128 + 127 * (-dx / l); out[i + 1] = 128 + 127 * (-dy / l); out[i + 2] = 128 + 127 * (1 / l); out[i + 3] = 255;
  }
  return out;
}

/** Luminance of a canvas's pixels as a height field (0..1). */
export function heightOf(data, w, h) {
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = lum(data, i * 4);
  return out;
}

/** Roughness bytes (green channel, as three reads it) from luminance: darker = `dark`, lighter = `light`. */
export function roughnessFrom(data, w, h, dark = 0.5, light = 0.85) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = (dark + (light - dark) * lum(data, i * 4)) * 255; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}

/* a texture laid out exactly like the color map (same canvas size, flip, wrap and repeat), not color-managed */
function copyLike(THREE, src, bytes, w, h) {
  const c = src.image.ownerDocument.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").putImageData(new ImageData(bytes, w, h), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.repeat.copy(src.repeat); t.offset.copy(src.offset); t.anisotropy = src.anisotropy;
  return t;
}
const pixels = (map) => { const c = map.image, w = c.width, h = c.height; return { w, h, data: c.getContext("2d").getImageData(0, 0, w, h).data }; };

/**
 * Gives a material bumps (and, with `rough`, a shininess map) drawn from its own color map. Call after the map's
 * repeat is set. Returns the material.
 * @param opts { strength = 2, normalScale = 1, rough: [dark, light] | null }
 */
export function detailFromMap(THREE, material, { strength = 2, normalScale = 1, rough = null } = {}) {
  const map = material.map, { w, h, data } = pixels(map);
  material.normalMap = copyLike(THREE, map, heightToNormal(heightOf(data, w, h), w, h, strength), w, h);
  material.normalScale = new THREE.Vector2(normalScale, normalScale);
  if (rough) { material.roughnessMap = copyLike(THREE, map, roughnessFrom(data, w, h, rough[0], rough[1]), w, h); material.roughness = 1; }
  material.needsUpdate = true;
  return material;
}

/**
 * Breaks up a repeating ground texture with two much larger soft light/dark patterns read from the same map
 * (`scales` are fractions of the map's tile), so a field of grass doesn't show the same 15 m square over and over.
 */
export function breakTiling(material, { scales = [0.13, 0.031], amount = 0.38 } = {}) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (sh, r) => {
    if (before) before.call(material, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
  #ifdef USE_MAP
    float ccsM = dot( texture2D( map, vMapUv * ${scales[0].toFixed(4)} ).rgb, vec3( 0.299, 0.587, 0.114 ) ) + dot( texture2D( map, vMapUv * ${scales[1].toFixed(4)} + 0.37 ).rgb, vec3( 0.299, 0.587, 0.114 ) );
    float ccsA = dot( texture2D( map, vMapUv * ${scales[0].toFixed(4)} + 0.61 ).rgb, vec3( 0.299, 0.587, 0.114 ) ) * 2.0;
    diffuseColor.rgb *= 1.0 + ${amount.toFixed(3)} * clamp( ( ccsM - ccsA ) * 6.0, -1.0, 1.0 );
  #endif`);
  };
  material.customProgramCacheKey = () => (key ? key.call(material) : "") + "|tiling:" + scales.join(",") + ":" + amount;
  material.needsUpdate = true;
  return material;
}

// CCS 3D kit: building variety at no drawing cost. Buildings that share one material (all the brick towers, all the
// cream houses) each get their own shade through vertex colors, and shop fronts start at a different point of the
// storefront picture, so neighbours stop looking like copies. Pure helpers; the game decides which buildings get what.

/**
 * A color multiplier for one building: brightness in `light`, a small warm/cool hue lean and saturation change.
 * @param rand a () => 0..1 random source (its own, so the town layout never moves)
 * @returns [r, g, b] multipliers around 1
 */
export function shade(rand, { light = [0.84, 1.1], warm = 0.06, sat = 0.08 } = {}) {
  const l = light[0] + (light[1] - light[0]) * rand(), w = (rand() * 2 - 1) * warm, s = (rand() * 2 - 1) * sat;
  /* warm leans red up and blue down; saturation spreads the channels away from their mean */
  const base = [1 + w, 1 + w * 0.3, 1 - w];
  const mean = (base[0] + base[1] + base[2]) / 3;
  return base.map((c) => Math.max(0, l * (mean + (c - mean) * (1 + s * 4))));
}

/** Paints every vertex of a geometry one color (adds or overwrites its `color` attribute). Returns the geometry. */
export function tint(THREE, geometry, rgb) {
  const n = geometry.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = rgb[0]; a[i * 3 + 1] = rgb[1]; a[i * 3 + 2] = rgb[2]; }
  geometry.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return geometry;
}

/** Slides a geometry's texture across its sides by `du` tiles (walls only; tops keep theirs). Returns the geometry. */
export function shiftU(geometry, du) {
  const uv = geometry.attributes.uv, nn = geometry.attributes.normal;
  for (let i = 0; i < uv.count; i++) if (Math.abs(nn.getY(i)) <= 0.5) uv.setX(i, uv.getX(i) + du);
  uv.needsUpdate = true;
  return geometry;
}

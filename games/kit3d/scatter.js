// CCS 3D kit: scatter. Many copies of one small thing (a bush, a grass tuft, a bench) drawn as one instanced mesh.
// Only copies near the camera are drawn, and each tier draws a share of them (density), so Low shows fewer and High
// shows all. Every copy has a fixed "keep" number, so raising or lowering the tier adds or removes the same copies
// every time (nothing flickers). three.js is passed in, so this file stays testable.

/* the share of copies each tier draws, per kind of thing */
export const DENSITY = {
  bush: { low: 0.5, medium: 0.8, high: 1 },
  /* street and yard things: benches, cans, planters, flowers, rocks */
  props: { low: 0.35, medium: 0.7, high: 1 },
  /* things that look broken with pieces missing (a fence): all or nothing, by distance only */
  whole: { low: 1, medium: 1, high: 1 },
};

/**
 * @param THREE three.js
 * @param geometry the thing's shape (one copy, at its own origin)
 * @param material its material
 * @param items [{ x, y = 0, z, s = 1, rot = 0, color? (THREE.Color) }]
 * @param opts { near: metres from the camera to draw (default 90), density: { low, medium, high }, shadows = false, seed = 1 }
 * @returns { mesh, update(cam {x,y,z}, tierName), shown }
 */
export function makeScatter(THREE, geometry, material, items, opts = {}) {
  const near = opts.near || 90, density = opts.density || { low: 1, medium: 1, high: 1 };
  let s = (opts.seed || 1) >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const o = new THREE.Object3D(), mats = [], keep = [], cols = [];
  for (const it of items) {
    o.position.set(it.x, it.y || 0, it.z); o.rotation.set(0, it.rot || 0, 0); o.scale.setScalar(it.s || 1); o.updateMatrix();
    mats.push(o.matrix.clone()); keep.push(rand()); cols.push(it.color || null);
  }
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = 0; mesh.frustumCulled = false;   /* the copies move in and out of it, so one kept bounding sphere would be wrong */
  mesh.castShadow = !!opts.shadows; mesh.receiveShadow = true;
  if (cols.some(Boolean)) mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  let last = null, shown = 0;
  const update = (cam, tier) => {
    if (last && last.tier === tier && Math.hypot(cam.x - last.x, cam.z - last.z) < 4 && Math.abs(cam.y - last.y) < 4) return;
    last = { x: cam.x, y: cam.y, z: cam.z, tier };
    const share = density[tier] ?? 1, n2 = near * near;
    let n = 0;
    for (let i = 0; i < mats.length; i++) {
      if (keep[i] >= share) continue;
      const e = mats[i].elements, dx = e[12] - cam.x, dz = e[14] - cam.z;
      if (dx * dx + dz * dz > n2) continue;
      mesh.setMatrixAt(n, mats[i]);
      if (mesh.instanceColor) mesh.setColorAt(n, cols[i] || WHITE(THREE));
      n++;
    }
    mesh.count = n; shown = n;
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  return { mesh, update, get shown() { return shown; } };
}
let white = null;
const WHITE = (THREE) => white || (white = new THREE.Color(1, 1, 1));

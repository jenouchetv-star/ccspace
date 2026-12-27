// Ribbon Road: the inside of the car, for the driver's-seat camera view.
// findSeat: where the driver's eyes are, worked out from the car's own gauges (the "Screens" part on the driver's side),
// so each car model gets its own seat without hand-placed numbers. dressCabin: the gauges and centre screen glow, the
// dashboard gets a soft grain, and setInside(true) turns on a faint cabin light (a glow on the inside parts, not a real
// light, so switching views never makes the game rebuild its shaders). three.js is passed in so this stays testable.

const DRIVER_SIDE = -0.15;   /* model space: +X front, +Y up, the driver on -Z (the left) */

/** Eye and aim point in the car's own space, or null if the model has no Screens part. */
export function findSeat(THREE, root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), v = new THREE.Vector3();
  const side = new THREE.Box3(), cluster = new THREE.Box3();
  root.traverse((o) => {
    if (!o.isMesh || ![].concat(o.material).some((m) => m && m.name === "Screens")) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      if (v.z < DRIVER_SIDE) side.expandByPoint(v);
      if (v.z < -0.3) cluster.expandByPoint(v);
    }
  });
  /* a gauge cluster in front of the driver if there is one; otherwise (one wide centre screen) a usual seat spot beside it */
  const b = cluster.isEmpty() ? side : cluster;
  if (b.isEmpty()) return null;
  const z = cluster.isEmpty() ? -0.4 : (cluster.min.z + cluster.max.z) / 2, y = b.min.y + 0.27;
  return { eye: new THREE.Vector3(b.min.x - 0.8, y, z), at: new THREE.Vector3(b.min.x + 20, y - 2.6, z) };
}

/** A soft leather-like grain for the dashboard's bump map (grey noise, blurred a little). */
export function grainCanvas(makeCanvas, size = 128, seed = 7) {
  const c = makeCanvas(size, size), g = c.getContext("2d"), img = g.createImageData(size, size);
  let s = seed >>> 0; const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const raw = new Float32Array(size * size).map(() => rand());
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) t += raw[((y + dy + size) % size) * size + ((x + dx + size) % size)];
    const k = Math.round(100 + (t / 9) * 80), i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

const INSIDE = ["Skin", "Trim", "Plastic", "Wood"];

/** Dresses a loaded car model's inside. Returns { setInside(on, night) }. */
export function dressCabin(THREE, root, makeCanvas) {
  /* this car's own copies of the inside materials, so the glow never reaches other cars built from the same model */
  const mats = new Map(), copies = new Map();
  const own = (m) => { if (!m || !(m.name === "Screens" || INSIDE.includes(m.name) || /^Seat/.test(m.name))) return m;
    if (m.userData.cabin) { mats.set(m, m.name); return m; }   /* dressed already (the paint changed, not the car) */
    if (!copies.has(m)) { const c = m.clone(); c.userData.cabin = true; copies.set(m, c); mats.set(c, c.name); } return copies.get(m); };
  root.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); });
  let grain = null;
  const inside = [];
  for (const [m, name] of mats) {
    if (name === "Screens") {
      /* the gauges and the map screen light up from inside */
      m.emissive = new THREE.Color("#ffffff"); if (m.map) m.emissiveMap = m.map; m.emissiveIntensity = 0.85; m.needsUpdate = true;
    } else if (name === "Trim" || name === "Skin") {
      if (!grain) { grain = new THREE.CanvasTexture(grainCanvas(makeCanvas)); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(6, 6); }
      m.bumpMap = grain; m.bumpScale = 0.6; m.roughness = Math.max(m.roughness ?? 0.7, 0.7); m.needsUpdate = true;
    }
    if (INSIDE.includes(name) || /^Seat/.test(name)) { if (!m.emissive) m.emissive = new THREE.Color(0, 0, 0); inside.push(m); }
  }
  const warm = new THREE.Color("#221a13");
  return {
    setInside(on, night = false) {
      for (const m of inside) m.emissive.copy(on ? warm : new THREE.Color(0, 0, 0)).multiplyScalar(on ? (night ? 0.7 : 1) : 0);
    },
  };
}

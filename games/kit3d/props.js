// CCS 3D kit: world dressing. Small street and yard things (bench, trash can, fire hydrant, planter, picket fence,
// flower clump, rock), each one merged shape with its colors baked in as vertex colors, so one material draws them all
// and each kind is a single instanced mesh (see scatter.js). Made from three.js primitives; no downloaded models.
// Every shape stands on y = 0 and faces +z (a bench's seat faces +z), one copy at its own origin.

/* a primitive, moved into place and painted one color, ready to merge */
function part(THREE, g, color, [x, y, z] = [0, 0, 0], rotY = 0) {
  g = g.index ? g.toNonIndexed() : g;
  if (g.attributes.uv) g.deleteAttribute("uv");
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}
const boxAt = (THREE, w, h, d, color, x, y0, z) => part(THREE, new THREE.BoxGeometry(w, h, d), color, [x, y0 + h / 2, z]);

/** A park bench: wooden slats on two dark iron frames, 1.8 m long. */
export function bench(THREE, merge) {
  const WOOD = "#8a5a36", IRON = "#2d3136", p = [];
  for (let k = 0; k < 3; k++) p.push(boxAt(THREE, 1.8, 0.05, 0.13, WOOD, 0, 0.45, 0.16 - k * 0.16));       /* seat */
  for (let k = 0; k < 2; k++) { const g = boxAt(THREE, 1.8, 0.12, 0.04, WOOD, 0, 0, 0); g.rotateX(-0.2); g.translate(0, 0.62 + k * 0.17, -0.26 - k * 0.035); p.push(g); }   /* back */
  for (const x of [-0.75, 0.75]) {
    p.push(boxAt(THREE, 0.06, 0.45, 0.06, IRON, x, 0, 0.18), boxAt(THREE, 0.06, 0.95, 0.06, IRON, x, 0, -0.24));
    p.push(boxAt(THREE, 0.06, 0.05, 0.5, IRON, x, 0.42, -0.02));
  }
  return merge(p);
}

/** A street trash can: dark green, with a lid. */
export function trashCan(THREE, merge) {
  return merge([
    part(THREE, new THREE.CylinderGeometry(0.3, 0.27, 0.9, 12), "#2f4a3a", [0, 0.45, 0]),
    part(THREE, new THREE.CylinderGeometry(0.33, 0.33, 0.06, 12), "#23382c", [0, 0.93, 0]),
    part(THREE, new THREE.SphereGeometry(0.2, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), "#23382c", [0, 0.95, 0]),
  ]);
}

/** A fire hydrant: red body, cap and side nozzles, 0.8 m tall. */
export function hydrant(THREE, merge) {
  const RED = "#b3262a", p = [
    part(THREE, new THREE.CylinderGeometry(0.2, 0.22, 0.08, 10), RED, [0, 0.04, 0]),
    part(THREE, new THREE.CylinderGeometry(0.14, 0.15, 0.6, 10), RED, [0, 0.38, 0]),
    part(THREE, new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), RED, [0, 0.68, 0]),
    part(THREE, new THREE.CylinderGeometry(0.035, 0.035, 0.08, 6), "#d8b13a", [0, 0.82, 0]),
  ];
  for (const s of [-1, 1]) { const n = part(THREE, new THREE.CylinderGeometry(0.06, 0.06, 0.14, 8), RED); n.rotateZ(Math.PI / 2); n.translate(s * 0.18, 0.45, 0); p.push(n); }
  return merge(p);
}

/* small colored blooms over a green leafy base, radius r */
function blooms(THREE, r, n, seed, y0) {
  const COLORS = ["#d8344a", "#f2c230", "#e778a8", "#8e5bc8", "#f4f1ea", "#ef8a2f"];
  let s = seed >>> 0; const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = [part(THREE, new THREE.SphereGeometry(r, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), "#3f6b2a", [0, y0, 0])];
  p[0].scale(1, 0.55, 1);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * r * 0.85, h = Math.sqrt(Math.max(0, 1 - (d / r) ** 2)) * r * 0.55;
    p.push(part(THREE, new THREE.IcosahedronGeometry(0.055 + rand() * 0.03, 0), COLORS[(rand() * COLORS.length) | 0], [Math.cos(a) * d, y0 + h + 0.02, Math.sin(a) * d]));
  }
  return p;
}

/** A low clump of mixed flowers, about 0.7 m across. */
export function flowerClump(THREE, merge, seed = 7) { return merge(blooms(THREE, 0.36, 22, seed, 0)); }

/** A concrete sidewalk planter full of flowers. */
export function planter(THREE, merge) {
  return merge([boxAt(THREE, 1.2, 0.5, 0.6, "#a7a39b", 0, 0, 0), boxAt(THREE, 1.1, 0.04, 0.5, "#4a3a2c", 0, 0.48, 0),
    ...blooms(THREE, 0.3, 14, 11, 0.5).map((g) => g.translate(-0.28, 0, 0)), ...blooms(THREE, 0.3, 14, 23, 0.5).map((g) => g.translate(0.28, 0, 0))]);
}

/** A 2 m white picket fence panel (posts at both ends, two rails, pointed pickets). */
export function fencePanel(THREE, merge) {
  const W = "#f1eee6", p = [];
  for (const x of [-1, 1]) p.push(boxAt(THREE, 0.09, 1.05, 0.09, W, x, 0, 0));
  for (const y of [0.25, 0.7]) p.push(boxAt(THREE, 2, 0.07, 0.04, W, 0, y, -0.04));
  for (let x = -0.85; x <= 0.86; x += 0.17) {
    p.push(boxAt(THREE, 0.08, 0.85, 0.025, W, x, 0, 0));
    const tip = part(THREE, new THREE.ConeGeometry(0.057, 0.12, 4), W, [x, 0.91, 0], Math.PI / 4); tip.scale(1, 1, 0.45); p.push(tip);
  }
  return merge(p);
}

/** A rounded grey rock, about 1 m across, lumpy (each seed a different lump), sunk a little into the ground. */
export function rock(THREE, merge, seed = 5) {
  const g = new THREE.IcosahedronGeometry(0.5, 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    /* the lump depends only on where a corner is, so every copy of a shared corner moves alike and the surface stays closed */
    const k = 0.8 + 0.22 * (Math.sin(x * 6.1 + seed) * Math.sin(z * 5.3 + y * 3.1) * 0.5 + 0.5) + 0.08 * Math.sin(x * 17 + z * 13);
    pos.setXYZ(i, x * k * 1.15, Math.max(-0.1, y * k * 0.7), z * k);
    /* smooth shading: each corner's normal points out from the middle (squashed like the rock), not along its facet */
    const nx = x / 1.15, ny = y / 0.7, l = Math.hypot(nx, ny, z) || 1; g.attributes.normal.setXYZ(i, nx / l, ny / l, z / l);
  }
  return merge([part(THREE, g, "#6b6863", [0, 0.17, 0])]);
}

/** Every prop by name, so the game builds the ones it uses. */
export const PROPS = { bench, trashCan, hydrant, flowerClump, planter, fencePanel, rock };

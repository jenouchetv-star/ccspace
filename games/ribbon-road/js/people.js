// Townspeople (owner 2026-12-26): walkers on the sidewalks downtown, by the harbor and in the neighborhood, and the
// party crowd in front of the Event Hall that cheers "Surprise!" when you bring Kiyah to her party.
// People stay on the sidewalks and never step into the street, so the car can never touch one (the game's first
// rule: nothing mean, no crashes). They are simple friendly figures built here in code (no downloaded models), all
// drawn with one shared set of body parts (one draw per part, however many people). The CCS kids are never 3D
// (they stay 2D), so these are townspeople only.
import * as THREE from "three";

export const LANE = 3.9;          /* metres out from the edge of the road: the walkers' line on the sidewalk */
export const END_GAP = 15;        /* walkers turn round this far before a corner, clear of the crosswalks */
export const WALK_DISTRICTS = ["downtown", "harbor", "maple"];
const SKIN = ["#6b4a3a", "#8d5f47", "#b07a5c", "#d29e7e", "#e8bfa0", "#4a3328", "#f0d0b8"];
const SHIRT = ["#1273B0", "#F2B705", "#4FB8F0", "#0c2a4e", "#f4f4f2", "#2f5d50", "#8a8f96", "#b8322a", "#6c8ebf"];
const PANTS = ["#24324a", "#3b5b85", "#2b2b2b", "#6b7280", "#c8b98a", "#0c2a4e"];
const HAIR = ["#141414", "#2a1d14", "#4a3424", "#7a5a3a", "#c9a15b", "#d8d4cc"];
/* open jackets and backpacks (owner reference 2026-12-27: low-poly people in jackets, cargo pants, boots, packs) */
const JACKET = ["#4f6142", "#b8574a", "#24324a", "#3d4148", "#2f5d50", "#6c8ebf", "#8a8f96", "#1273B0"];
const PACK = ["#4f6142", "#2b2b2b", "#3b4452", "#7a6a55", "#24324a"];

/** small seeded random, so the same town always has the same people */
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** a road's centre line as cumulative lengths, for walking along it */
export function pathOf(pts) {
  const P = pts.map((p) => ({ x: p[0], y: p[1] || 0, z: p[2] })), S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  return { P, S, length: S[S.length - 1] };
}
/** the point s metres along a path, its direction, and the point "off" metres to its left (+) or right (-) */
export function along(path, s, off = 0) {
  const { P, S } = path; let i = 1;
  while (i < S.length - 1 && S[i] < s) i++;
  const a = P[i - 1], b = P[i], L = S[i] - S[i - 1] || 1, t = Math.min(1, Math.max(0, (s - S[i - 1]) / L));
  const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L;
  /* left of the direction of travel: (-tz, tx) */
  return { x: a.x + (b.x - a.x) * t - tz * off, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t + tx * off, tx, tz };
}

/** distance from a point to the nearest ground-level road's centre line */
export function roadGap(graph, x, z) {
  let best = Infinity;
  for (const e of graph.edges.values()) {
    if (e.level) continue;
    for (let i = 1; i < e.pts.length; i++) {
      const ax = e.pts[i - 1][0], az = e.pts[i - 1][2], dx = e.pts[i][0] - ax, dz = e.pts[i][2] - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
  }
  return best;
}
/* the longest stretch of one sidewalk that stays clear of every other road (where a road joins at a shallow angle,
   its sidewalk runs out) */
function clearRun(graph, path, off, half) {
  let best = null, start = null;
  for (let s = END_GAP; s <= path.length - END_GAP + 0.01; s += 3) {
    const p = along(path, Math.min(s, path.length - END_GAP), off), ok = roadGap(graph, p.x, p.z) > half + 2;
    if (ok && start === null) start = s;
    if ((!ok || s + 3 > path.length - END_GAP + 0.01) && start !== null) {
      const end = ok ? Math.min(s, path.length - END_GAP) : s - 3;
      if (!best || end - start > best[1] - best[0]) best = [start, end];
      start = null;
    }
  }
  return best && best[1] - best[0] >= 20 ? best : null;
}

/** The streets walkers use: ground-level streets with sidewalks in the busy districts, long enough for a stroll */
export function walkStreets(town, graph, half = 5.5) {
  const out = [];
  for (const rd of town.roads || []) {
    if (rd.kind && rd.kind !== "street") continue;
    if (!WALK_DISTRICTS.includes(rd.district || "downtown")) continue;
    const e = graph.edges.get(rd.id + ":f"); if (!e || e.level) continue;
    const path = pathOf(e.pts); if (path.length < END_GAP * 2 + 20) continue;
    const off = half + LANE, runs = { 1: clearRun(graph, path, off, half), [-1]: clearRun(graph, path, -off, half) };
    if (runs[1] || runs[-1]) out.push({ id: rd.id, path, runs });
  }
  return out;
}

/** n walkers spread over the streets by length: each keeps to one sidewalk of one block and strolls up and down it */
export function placeWalkers(streets, n, half, rand = rng(7)) {
  const total = streets.reduce((t, s) => t + s.path.length, 0), out = [];
  for (let i = 0; i < n && total > 0; i++) {
    let pick = rand() * total, st = streets[0];
    for (const s of streets) { if (pick < s.path.length) { st = s; break; } pick -= s.path.length; }
    let side = rand() < 0.5 ? 1 : -1; if (st.runs && !st.runs[side]) side = -side;
    const [lo, hi] = st.runs ? st.runs[side] : [END_GAP, st.path.length - END_GAP];
    out.push({ street: st, side, off: half + LANE + (rand() - 0.5) * 0.5, s: lo + rand() * (hi - lo), lo, hi,
      dir: rand() < 0.5 ? 1 : -1, speed: 1.1 + rand() * 0.45, phase: rand() * 6.28, pause: 0, look: rand() });
  }
  return out;
}

export const PORCH_Y = 0.6;      /* the Event Hall's porch floor, from scene.js (a 0.6 m slab, 5 m deep, 72% of the hall wide) */
/** spots for the party crowd, facing the street: most stand on the hall's porch, between and behind its columns,
    and a few wait on the sidewalk either side of the porch */
export function crowdSpots(lot, n, rand = rng(21)) {
  const out = [], onPorch = Math.round(n * 0.7), pw = lot.w * 0.72;
  for (let i = 0; i < n; i++) {
    let u, v, y;
    if (i < onPorch) {
      u = (i / Math.max(1, onPorch - 1) - 0.5) * (pw - 3) + (rand() - 0.5) * 0.8;
      v = lot.d / 2 + 1.6 + rand() * 2.2; y = PORCH_Y;
    } else {
      const k = i - onPorch, side = k % 2 ? 1 : -1;
      u = side * (pw / 2 + 1.2 + Math.floor(k / 2) * 1.1 + rand() * 0.4);
      v = lot.d / 2 + 1.4 + rand() * 2; y = 0.15;
    }
    out.push({ x: lot.x + u, y, z: lot.z + lot.front * v, yaw: lot.front > 0 ? 0 : Math.PI, kid: rand() < 0.3, hop: rand() * 6.28 });
  }
  return out;
}

/* ---- the figures ----
   True human proportions (owner 2026-12-26: "add true anatomy"; then "they look odd"): an adult is about seven and a
   half heads tall, hips at about half height. The body is one continuous shape, not balls and sticks: the hips flow
   into the waist, the chest and the slope of the shoulders up to the neck; the arms start inside the shoulder, with a
   rounded deltoid; thighs are full at the top and narrow to the knee; the calf swells below the knee and slims to the
   ankle; forearms taper to the wrist; the head has a jaw, ears, eyes and a nose; shoes have a heel and a toe.
   All heights are metres for an adult standing on the ground (the whole figure is scaled for each person). */
const H = { hip: 0.9, hipX: 0.078, thigh: 0.42, shin: 0.41, shoulder: 1.41, shoulderX: 0.158, upper: 0.29, fore: 0.25, head: 1.615 };
const PARTS = ["thighL", "thighR", "shinL", "shinR", "footL", "footR", "pelvis", "torso",
  "upperL", "upperR", "foreL", "foreR", "handL", "handR", "neck", "head", "eyes", "hair", "hairLong", "jacket", "pack"];
const SHOES = ["#1d1d1f", "#f4f4f2", "#3a3f47", "#0c2a4e", "#8a8f96"];
const lathe = (pts, seg = 10, phi0 = 0, phiLen = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([y, r]) => new THREE.Vector2(Math.max(0, r), y)), seg, phi0, phiLen);
/* a smooth outline through [height, radius] stations, bottom to top, closed at both ends */
function body(stations, steps = 2) {
  const out = [[stations[0][0], 0]];
  for (let i = 0; i < stations.length - 1; i++) {
    const [y0, r0] = stations[i], [y1, r1] = stations[i + 1];
    for (let k = 0; k < steps; k++) { const t = k / steps, e = t * t * (3 - 2 * t); out.push([y0 + (y1 - y0) * t, r0 + (r1 - r0) * e]); }
  }
  const last = stations[stations.length - 1]; out.push(last, [last[0], 0]);
  return out;
}
/* a limb hanging down from its joint: radii given at fractions of its length (0 = the joint), rounded ends */
function limb(len, radii) {
  const st = radii.map(([t, r]) => [-len * t, r]).reverse();
  const r0 = radii[0][1], r1 = radii[radii.length - 1][1], pts = [];
  for (let k = 2; k >= 1; k--) { const a = (Math.PI / 2) * (k / 2); pts.push([-len - r1 * Math.sin(a), r1 * Math.cos(a)]); }
  for (const s of body(st, 1).slice(1, -1)) pts.push(s);
  for (let k = 1; k <= 2; k++) { const a = (Math.PI / 2) * (k / 2); pts.push([r0 * Math.sin(a), r0 * Math.cos(a)]); }
  return lathe([[pts[0][0], 0], ...pts], 8);
}
/* several shapes in one (same attributes), so a whole face is one draw */
function merge(geos) {
  const pos = [], nor = [], uvs = [], idx = []; let base = 0;
  for (const g of geos) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv ? g.attributes.uv.array : new Float32Array((P.length / 3) * 2);
    pos.push(...P); nor.push(...N); uvs.push(...U);
    const I = g.index ? g.index.array : [...Array(P.length / 3).keys()];
    for (const i of I) idx.push(i + base);
    base += P.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(idx); return out;
}
const ball = (rx, ry, rz, x = 0, y = 0, z = 0, w = 8, h = 6) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz).translate(x, y, z);
/* the head as one smooth shape: a rounded skull that narrows through the cheeks into the jaw and chin */
function headShape() {
  const g = new THREE.SphereGeometry(1, 12, 9), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (y < 0) { const t = -y; x *= 1 - 0.3 * t * t; z *= 1 - 0.12 * t * t; y *= 1.12; if (z > 0) z += 0.06 * t * t; }   /* jaw and chin */
    if (z > 0.5 && y > 0.12 && y < 0.42) z += 0.05;                                                                     /* the brow */
    if (z > 0.3 && y > -0.2 && y < 0.1 && Math.abs(x) > 0.45) x *= 1.04;                                                /* cheekbones */
    if (z < 0) z *= 1.05;                                                                                                   /* the back of the skull */
    P.setXYZ(i, x * 0.084, y * 0.106 + 0.008, z * 0.096 - 0.004);
  }
  g.computeVertexNormals(); return g;
}
/* the hair over the top, sides and back of the head; open at the face, the hairline at the forehead */
const hairCap = () => new THREE.SphereGeometry(1, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.092, 0.11, 0.106).rotateX(-0.42).translate(0, 0.02, -0.012);
/* the low-poly look: every corner nudged a touch by a hash of where it is (so shared corners move together and
   nothing cracks), drawn with flat faces */
function facet(g, amt = 0.0035) {
  const P = g.attributes.position, h = (a, b, c, k) => { const n = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + k * 4.581) * 43758.5453; return n - Math.floor(n) - 0.5; };
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.round(x * 4000), b = Math.round(y * 4000), c = Math.round(z * 4000);
    P.setXYZ(i, x + h(a, b, c, 1) * amt * 2, y + h(a, b, c, 2) * amt * 2, z + h(a, b, c, 3) * amt * 2);
  }
  g.computeVertexNormals(); return g;
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/* the torso's outline, shared by the shirt and the open jacket over it */
const TORSO = [[0.97, 0.156], [1.0, 0.152], [1.07, 0.132], [1.16, 0.14], [1.26, 0.158], [1.35, 0.165], [1.41, 0.156], [1.46, 0.128], [1.5, 0.09], [1.525, 0.065]];
/* the shoulders and the trapezius: a lathe is round, so the top of the chest is pulled out sideways into a broad
   shoulder line, then slopes up and in (the traps) to the base of the neck. k scales it for the jacket over the top */
const SHOULDER = [[1.24, 0], [1.3, 0.172], [1.37, 0.19], [1.42, 0.19], [1.455, 0.155], [1.485, 0.115], [1.51, 0.08], [1.53, 0.066]];
function shoulders(g, k = 1) {
  const P = g.attributes.position, maxX = new Map(), key = (y) => Math.round(y * 1000);
  for (let i = 0; i < P.count; i++) { const y = key(P.getY(i)); maxX.set(y, Math.max(maxX.get(y) || 0, Math.abs(P.getX(i)))); }
  const want = (y) => { for (let j = 1; j < SHOULDER.length; j++) { const [y0, w0] = SHOULDER[j - 1], [y1, w1] = SHOULDER[j];
    if (y <= y1) { const t = Math.max(0, (y - y0) / (y1 - y0)); return j === 1 ? null : (w0 + (w1 - w0) * t) * k; } } return SHOULDER[SHOULDER.length - 1][1] * k; };
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), m = maxX.get(key(y)), w = y > SHOULDER[1][0] ? want(y) : y > SHOULDER[0][0] ? null : null;
    let f = 1;
    if (y > SHOULDER[0][0] && y <= SHOULDER[1][0]) { const t = (y - SHOULDER[0][0]) / (SHOULDER[1][0] - SHOULDER[0][0]); f = 1 + t * (SHOULDER[1][1] * k / Math.max(m, 1e-4) - 1); }
    else if (w) f = w / Math.max(m, 1e-4);
    if (m > 1e-4) P.setX(i, P.getX(i) * f);
    if (y > 1.44) P.setZ(i, P.getZ(i) * 0.92);   /* the traps are thinner front to back than the chest */
  }
  g.computeVertexNormals(); return g;
}
function partGeometry(name) {
  const g = shapeOf(name);
  return name === "eyes" ? g : facet(g, name === "head" || name.startsWith("hand") ? 0.0018 : 0.0035);
}
function shapeOf(name) {
  switch (name) {
    /* thigh: full at the top, narrowing to the knee; shin: the calf swells just below the knee, slim at the ankle */
    /* trousers: full at the hip, a straight leg down to the boot */
    case "thighL": case "thighR": return limb(H.thigh, [[0, 0.09], [0.2, 0.084], [0.55, 0.069], [0.85, 0.057], [1, 0.052]]);
    case "shinL": case "shinR": return limb(H.shin, [[0, 0.05], [0.12, 0.053], [0.3, 0.056], [0.6, 0.047], [0.9, 0.043], [1, 0.043]]);
    /* a shoe: rounded toe, lower and wider at the front, a heel under the ankle */
    /* boots: a high collar round the ankle, the toe, a thick sole */
    case "footL": case "footR": return merge([lathe(body([[-0.07, 0.05], [0.0, 0.052], [0.05, 0.05]]), 8), ball(0.048, 0.04, 0.085, 0, -0.05, 0.05), box(0.08, 0.018, 0.17, 0, -0.084, 0.04)]);
    /* hips and seat (in the trousers), then the shirt: waist, ribcage and chest, the shoulders sloping to the neck */
    case "pelvis": return lathe(body([[0.83, 0.05], [0.87, 0.118], [0.93, 0.146], [0.98, 0.148], [1.03, 0.138]])).scale(1, 1, 0.66);
    case "torso": return shoulders(lathe(body(TORSO), 14).scale(1.06, 1, 0.68));
    /* an open jacket: the torso's shape a little larger, open down the front so the shirt shows, a turned-up collar */
    case "jacket": { const gap = 0.42, out = TORSO.filter(([y]) => y <= 1.5).map(([y, r]) => [y - (y < 1 ? 0.04 : 0), r * 1.09 + 0.004]);
      return merge([shoulders(lathe(body(out).slice(1, -1), 14, gap, Math.PI * 2 - gap * 2).scale(1.06, 1, 0.7), 1.09),
        lathe([[1.44, 0.094], [1.47, 0.088], [1.51, 0.078]], 12, gap + 0.25, Math.PI * 2 - (gap + 0.25) * 2).scale(1, 1, 0.9)]); }
    /* a backpack with its two shoulder straps */
    case "pack": return merge([box(0.25, 0.34, 0.12, 0, 1.22, -0.175), box(0.2, 0.12, 0.04, 0, 1.13, -0.245),
      box(0.034, 0.3, 0.02, 0.085, 1.3, 0.122), box(0.034, 0.3, 0.02, -0.085, 1.3, 0.122), box(0.034, 0.02, 0.26, 0.085, 1.465, -0.02), box(0.034, 0.02, 0.26, -0.085, 1.465, -0.02)]);
    /* upper arm: the rounded deltoid at the top, the biceps, narrowing to the elbow; forearm tapers to the wrist */
    case "upperL": case "upperR": return merge([ball(0.056, 0.075, 0.058, 0, -0.035, 0), limb(H.upper, [[0, 0.048], [0.15, 0.05], [0.4, 0.045], [0.7, 0.042], [1, 0.036]])]);
    case "foreL": case "foreR": return limb(H.fore, [[0, 0.036], [0.25, 0.04], [0.6, 0.034], [1, 0.026]]);
    /* hand: a flat palm with the fingers together, the thumb along the front */
    case "handL": case "handR": return merge([ball(0.02, 0.075, 0.038, 0, -0.07, 0, 6, 5), ball(0.011, 0.028, 0.012, 0, -0.05, 0.036, 5, 4)]);
    case "neck": return lathe(body([[1.47, 0.062], [1.52, 0.056], [1.57, 0.054]])).scale(1, 1, 0.92);
    /* the head: the skull, a narrower jaw and chin, ears at the sides, and a nose; centred on H.head */
    case "head": return merge([headShape(),
      ball(0.011, 0.026, 0.017, 0.085, -0.004, -0.01), ball(0.011, 0.026, 0.017, -0.085, -0.004, -0.01), ball(0.008, 0.015, 0.009, 0, -0.016, 0.092, 6, 4)]);
    case "eyes": return merge([ball(0.0058, 0.0062, 0.003, 0.031, 0.01, 0.093, 6, 4), ball(0.0058, 0.0062, 0.003, -0.031, 0.01, 0.093, 6, 4)]);
    /* short hair: over the top and back of the head, the hairline above the forehead; long hair falls to the shoulders */
    case "hair": return hairCap();
    /* long hair tied back in a ponytail */
    case "hairLong": return merge([hairCap(), ball(0.03, 0.03, 0.03, 0, 0.0, -0.11), ball(0.032, 0.085, 0.03, 0, -0.08, -0.12)]);
  }
}
const colorOf = (name, c) => name.startsWith("thigh") || name.startsWith("shin") || name === "pelvis" ? c.pants
  : name.startsWith("foot") ? c.shoes : name === "torso" ? c.shirt : name.startsWith("upper") ? c.jacket || c.shirt
  : name.startsWith("fore") ? (c.sleeves ? c.jacket || c.shirt : c.skin) : name.startsWith("hair") ? c.hair : name === "eyes" ? "#2a2018"
  : name === "jacket" ? c.jacket || c.shirt : name === "pack" ? c.pack : c.skin;

/* ---- what they are made of (owner 2026-12-27, from their notes on skin, cloth and hair). All drawn here in code:
   no downloaded textures. Each person's own colours still come from the per-person tint. ---- */
/* a tiling grey texture drawn on a canvas (near white, so each person's own colour still shows through) */
function texFrom(size, shade, rep) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const v = Math.max(0, Math.min(255, shade(x, y) * 255)), i = (y * size + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function peopleMaterials() {
  const r = rng(77), N = (n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return (x, y) => a[((y + n) % n) * n + ((x + n) % n)]; };
  const n1 = N(128), n2 = N(16), soft = (f, x, y, s) => { const fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    return (f(ix, iy) * (1 - tx) + f(ix + 1, iy) * tx) * (1 - ty) + (f(ix, iy + 1) * (1 - tx) + f(ix + 1, iy + 1) * tx) * ty; };
  /* cloth: a twill (fine diagonal ribs) with a little fleck, like denim and cotton */
  const clothTex = texFrom(128, (x, y) => 0.78 + (((x + y) & 3) < 2 ? 0.13 : 0) + n1(x, y) * 0.09 + soft(n2, x, y, 8) * 0.06 - ((y & 15) === 0 ? 0.1 : 0), [4, 7]);   /* plus a seam line every so often */
  /* skin: soft blotches and fine grain */
  const skinTex = texFrom(128, (x, y) => 0.86 + soft(n2, x, y, 8) * 0.1 + n1(x, y) * 0.05, [2, 2]);
  /* hair: strands, lighter and darker streaks running from the crown down */
  const hairTex = texFrom(128, (x) => 0.62 + soft((a) => n2(a, 0), x, 0, 3) * 0.26 + n1(x, 0) * 0.16, [4, 1]);

  const skin = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.55, sheen: 0.12, sheenRoughness: 0.7, sheenColor: new THREE.Color("#ffd2c0"),
    specularIntensity: 0.5, flatShading: true, map: skinTex });
  /* light passing through thin skin (ears, nose, edges of the face and hands) comes out warm and reddish: a soft rim
     added after the lights, stronger where the surface turns away from us and on the side away from the sun */
  skin.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
      {
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition) * -1.0)), 2.5);
        vec3 scatter = diffuseColor.rgb * vec3(1.0, 0.55, 0.45);
        reflectedLight.indirectDiffuse += scatter * rim * 0.1;
        #if NUM_DIR_LIGHTS > 0
          float back = saturate(dot(-normal, directionalLights[0].direction));
          reflectedLight.directDiffuse += scatter * directionalLights[0].color * back * 0.05;
        #endif
      }`);
  };
  const cloth = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.85, sheen: 1, sheenRoughness: 0.8, sheenColor: new THREE.Color("#d8d8d8"), flatShading: true, map: clothTex });
  /* the open jacket is seen from inside through its front, so both sides are drawn */
  const jacket = cloth.clone(); jacket.side = THREE.DoubleSide;
  /* hair: the highlight stretched along the strands (anisotropy) */
  const hair = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.42, anisotropy: 0.85, anisotropyRotation: Math.PI / 2, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new THREE.Color("#8a7a6a"), flatShading: true, map: hairTex });
  /* shoes: leather with a light polish; eyes: wet and glossy */
  const shoes = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.4, flatShading: true });
  const eyes = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02 });
  return { skin, cloth, jacket, hair, shoes, eyes };
}
const materialOf = (name, M, c) => name === "jacket" ? M.jacket : name === "pack" ? M.cloth : name.startsWith("hair") ? M.hair : name.startsWith("foot") ? M.shoes : name === "eyes" ? M.eyes
  : name === "torso" || name === "pelvis" || name.startsWith("thigh") || name.startsWith("shin") || name.startsWith("upper") ? M.cloth
  : name.startsWith("fore") ? (c && c.sleeves ? M.cloth : M.skin) : M.skin;

/**
 * makePeople({ graph, town, half, lots }) → { group, update(dt, car), setCrowd(on), cheer(), setVisible(on) }
 * lots: the landmark lots from the scene ({ id, x, z, w, d, front }); the crowd stands at "event-hall".
 */
export function makePeople({ graph, town, half = 5.5, lots = [], walkers = 46, crowd = 16 }) {
  const rand = rng(1226);
  const W = placeWalkers(walkStreets(town, graph, half), walkers, half, rand);
  const hall = lots.find((l) => l.id === "event-hall");
  const C = hall ? crowdSpots(hall, crowd, rand) : [];
  const people = [
    ...W.map((w) => ({ kind: "walk", w, kid: rand() < 0.22 })),
    ...C.map((c) => ({ kind: "crowd", c, kid: c.kid })),
  ];
  people.forEach((p) => {
    const pick = (a) => a[(rand() * a.length) | 0];
    p.colors = { skin: pick(SKIN), shirt: pick(SHIRT), pants: pick(PANTS), hair: pick(HAIR), shoes: pick(SHOES), sleeves: rand() < 0.5, pack: pick(PACK) };
    if (rand() < 0.55) { p.colors.jacket = pick(JACKET); p.colors.sleeves = true; }   /* a jacket always has long sleeves */
    p.pack = !p.kid && p.kind === "walk" && rand() < 0.3;
    p.longHair = rand() < 0.35;
    p.build = 0.92 + rand() * 0.18;                                  /* narrower or broader shoulders and hips */
    p.scale = p.kid ? 0.66 + rand() * 0.1 : 0.94 + rand() * 0.12;
    p.headScale = p.kid ? 1.22 : 1;                                   /* children's heads are bigger for their size */
  });
  const n = people.length, group = new THREE.Group(); group.name = "people";
  const MAT = peopleMaterials();
  const meshes = {}, col = new THREE.Color();
  /* forearms are bare on some people and in sleeves on others: two meshes, each shows only its own people */
  const DRAW = PARTS.flatMap((name) => name.startsWith("fore") ? [name, name + "Sleeve"] : [name]);
  for (const name of DRAW) {
    const base = name.replace("Sleeve", ""), sleeve = name.endsWith("Sleeve");
    const m = new THREE.InstancedMesh(partGeometry(base), base.startsWith("fore") ? (sleeve ? MAT.cloth : MAT.skin) : materialOf(base, MAT), n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
    people.forEach((p, i) => m.setColorAt(i, col.set(base.startsWith("fore") ? (sleeve ? p.colors.jacket || p.colors.shirt : p.colors.skin) : colorOf(base, p.colors))));
    meshes[name] = m; group.add(m);
  }
  let crowdOn = false, cheerT = 0, t = 0;
  const M = new THREE.Matrix4(), L = new THREE.Matrix4(), A = new THREE.Matrix4(), B = new THREE.Matrix4(), Cm = new THREE.Matrix4();
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3(), HID = new THREE.Matrix4().makeScale(0, 0, 0);
  /* out = base × (move to x,y,z, turn rx then rz, stretch sx,sy,sz) */
  const join = (out, base, x, y, z, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    out.multiplyMatrices(base, L.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, 0, rz)), SC.set(sx, sy, sz)));
  const put = (name, i, m) => meshes[name].setMatrixAt(i, m);

  /* g: { thigh:[l,r], knee:[l,r], arm:[l,r] (forward/back), out:[l,r] (away from the body), elbow:[l,r], lift, lean } */
  function pose(i, p, x, y, z, yaw, g) {
    M.compose(V.set(x, y + g.lift, z), Q.setFromEuler(E.set(0, yaw, 0)), SC.set(p.scale, p.scale, p.scale));
    const b = p.build;
    for (const [k, sd, sfx] of [[0, 1, "L"], [1, -1, "R"]]) {
      join(A, M, sd * H.hipX * b, H.hip, 0, g.thigh[k]); put("thigh" + sfx, i, A);
      join(B, A, 0, -H.thigh, 0, g.knee[k]); put("shin" + sfx, i, B);
      /* the foot stays about level with the ground */
      join(Cm, B, 0, -H.shin, 0, -(g.thigh[k] + g.knee[k]) * 0.9); put("foot" + sfx, i, Cm);
    }
    join(A, M, 0, 0, 0, 0, 0, b, 1, b); put("pelvis", i, A);
    /* the upper body leans a touch forward when walking, pivoting at the waist */
    join(Cm, M, 0, 1.0, 0, g.lean, 0, b, 1, 1); join(B, Cm, 0, -1.0, 0); put("torso", i, B);
    for (const [k, sd, sfx] of [[0, 1, "L"], [1, -1, "R"]]) {
      join(A, Cm, sd * H.shoulderX * b, H.shoulder - 1.0, 0, g.arm[k], sd * g.out[k]); put("upper" + sfx, i, A);
      join(B, A, 0, -H.upper, 0, g.elbow[k]); put("fore" + sfx + (p.colors.sleeves ? "Sleeve" : ""), i, B); put("fore" + sfx + (p.colors.sleeves ? "" : "Sleeve"), i, HID);
      join(A, B, 0, -H.fore, 0, 0.1); put("hand" + sfx, i, A);
    }
    join(A, Cm, 0, -1.0, 0); put("neck", i, A);
    const hs = p.headScale * 1.1;
    join(A, Cm, 0, H.head - 1.0 + (hs - 1) * 0.1, 0, -g.lean * 0.6, 0, hs, hs, hs);
    put("head", i, A); put("eyes", i, A);
    put("hair", i, p.longHair ? HID : A); put("hairLong", i, p.longHair ? A : HID);
    join(B, Cm, 0, -1.0, 0); put("jacket", i, p.colors.jacket ? B : HID); put("pack", i, p.pack ? B : HID);
  }
  const hide = (i) => { for (const name of DRAW) meshes[name].setMatrixAt(i, HID); };
  const pair = (l, r) => [l, r];

  return {
    group, count: n, walkers: W.length, crowd: C.length, parts: DRAW.length,
    setCrowd(on) { crowdOn = !!on; },
    /* the party crowd jumps and waves for a few seconds */
    cheer() { crowdOn = true; cheerT = 5; },
    setVisible(on) { group.visible = !!on; },
    update(dt, car) {
      if (!group.visible) return;
      t += dt; if (cheerT > 0) cheerT = Math.max(0, cheerT - dt);
      people.forEach((p, i) => {
        if (p.kind === "walk") {
          const w = p.w;
          /* a car coming along the sidewalk: wait, stepped back toward the buildings, until it has gone by */
          const here = along(w.street.path, w.s, w.side * w.off), near = car && Math.hypot(car.x - here.x, car.z - here.z) < 7;
          if (near) w.pause = 1.2;
          if (w.pause > 0) w.pause -= dt;
          else { w.s += w.dir * w.speed * dt; w.phase += w.speed * dt * 3.6 / (p.kid ? 0.8 : 1); }
          if (w.s > w.hi) { w.s = w.hi; w.dir = -1; w.pause = 1 + w.look * 2; }
          if (w.s < w.lo) { w.s = w.lo; w.dir = 1; w.pause = 1 + w.look * 2; }
          const go = w.pause > 0 ? 0 : 1, back = near ? 0.6 : 0, f = w.phase, sn = Math.sin(f), cs = Math.cos(f);
          const a = along(w.street.path, w.s, w.side * (w.off + back));
          /* a walking stride: each thigh swings forward and back; the knee bends as that leg swings through */
          const th = 0.42 * go;
          pose(i, p, a.x, a.y + 0.15, a.z, Math.atan2(a.tx * w.dir, a.tz * w.dir), {
            thigh: pair(-th * sn, th * sn), knee: pair(0.05 + 0.75 * go * Math.max(0, cs), 0.05 + 0.75 * go * Math.max(0, -cs)),
            arm: pair(0.32 * go * sn, -0.32 * go * sn), out: pair(0.03, 0.03), elbow: pair(-0.22 - 0.25 * go * Math.max(0, -sn), -0.22 - 0.25 * go * Math.max(0, sn)),
            lift: 0.022 * go * Math.abs(cs), lean: 0.04 * go,
          });
        } else {
          if (!crowdOn) { hide(i); return; }
          const c = p.c, cheering = cheerT > 0, fade = Math.min(1, cheerT);
          const hop = cheering ? Math.max(0, Math.sin(t * 7 + c.hop)) : 0, wave = Math.sin(t * 9 + c.hop) * 0.35;
          const sway = Math.sin(t * 1.3 + c.hop) * 0.04;
          pose(i, p, c.x, c.y, c.z, c.yaw + sway, cheering ? {
            /* Surprise! arms up and waving, little jumps with a bend in the knees */
            thigh: pair(-0.25 * hop, -0.25 * hop), knee: pair(0.5 * hop, 0.5 * hop),
            arm: pair(Math.PI - 0.2, Math.PI - 0.2), out: pair(0.35 + wave * 0.3, 0.35 - wave * 0.3), elbow: pair(-0.25, -0.25),
            lift: 0.2 * hop * fade, lean: 0,
          } : {
            thigh: pair(0, 0), knee: pair(0.04, 0.04), arm: pair(0.05, 0.05), out: pair(0.035, 0.035), elbow: pair(-0.18, -0.18), lift: 0, lean: 0,
          });
        }
      });
      for (const name of DRAW) meshes[name].instanceMatrix.needsUpdate = true;
    },
  };
}

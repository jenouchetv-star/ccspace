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
const SKIN = ["#8d5524", "#c68642", "#e0ac69", "#f1c27d", "#5c3a21", "#a86b3c", "#ffdbac"];
const SHIRT = ["#1273B0", "#F2B705", "#4FB8F0", "#0c2a4e", "#f4f4f2", "#2f5d50", "#8a8f96", "#b8322a", "#6c8ebf"];
const PANTS = ["#24324a", "#3b5b85", "#2b2b2b", "#6b7280", "#c8b98a", "#0c2a4e"];
const HAIR = ["#141414", "#2a1d14", "#4a3424", "#7a5a3a", "#c9a15b", "#d8d4cc"];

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
   True human proportions (owner 2026-12-26: "add true anatomy"): an adult is about seven and a half heads tall, the
   hips at half height, knees a quarter of the way up, shoulders a little wider than the hips. Thighs, shins, upper
   arms and forearms are tapered and rounded, and bend at the hips, knees, shoulders and elbows as people walk. */
const H = { hip: 0.86, hipX: 0.09, thigh: 0.4, shin: 0.4, shoulder: 1.405, shoulderX: 0.185, upper: 0.29, fore: 0.25, neck: 1.5, head: 1.645 };
const PARTS = ["thighL", "thighR", "shinL", "shinR", "footL", "footR", "pelvis", "torso", "shoulderL", "shoulderR",
  "upperL", "upperR", "foreL", "foreR", "handL", "handR", "neck", "head", "nose", "hair", "hairLong"];
const SHOES = ["#1d1d1f", "#f4f4f2", "#3a3f47", "#0c2a4e"];
const V2 = (r, y) => new THREE.Vector2(r, y);
/* a lathe (a shape turned round its upright axis) from [radius, height] pairs listed bottom to top */
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => V2(Math.max(0, r), y)), seg);
/* a limb hanging down from its joint: rounded at both ends, r0 at the top tapering to r1 at the bottom */
function limb(len, r0, r1) {
  const pts = [];
  for (let k = 4; k >= 0; k--) { const a = (Math.PI / 2) * (k / 4); pts.push([r1 * Math.cos(a), -len - r1 * Math.sin(a)]); }
  for (let k = 0; k <= 4; k++) { const a = (Math.PI / 2) * (k / 4); pts.push([r0 * Math.cos(a), r0 * Math.sin(a)]); }
  return lathe(pts, 12);
}
function partGeometry(name) {
  switch (name) {
    case "thighL": case "thighR": return limb(H.thigh, 0.085, 0.057);
    case "shinL": case "shinR": return limb(H.shin, 0.056, 0.04);
    /* the foot: from the ankle, longer to the front */
    case "footL": case "footR": return new THREE.SphereGeometry(1, 12, 8).scale(0.05, 0.042, 0.125).translate(0, -0.038, 0.055);
    /* hips (in the trousers) and the torso: chest wider than the waist, rounding into the shoulders; flatter front to back */
    case "pelvis": return lathe([[0, 0], [0.09, 0.012], [0.135, 0.06], [0.155, 0.14], [0.147, 0.21], [0.132, 0.24]]).scale(1, 1, 0.72);
    case "torso": return lathe([[0.128, 0], [0.126, 0.1], [0.14, 0.2], [0.163, 0.3], [0.17, 0.37], [0.158, 0.43], [0.11, 0.48], [0.05, 0.505], [0, 0.512]]).scale(1, 1, 0.62);
    case "shoulderL": case "shoulderR": return new THREE.SphereGeometry(0.056, 12, 8);
    case "upperL": case "upperR": return limb(H.upper, 0.05, 0.041);
    case "foreL": case "foreR": return limb(H.fore, 0.04, 0.031);
    case "handL": case "handR": return new THREE.SphereGeometry(1, 10, 8).scale(0.033, 0.085, 0.05).translate(0, -0.075, 0.005);
    case "neck": return new THREE.CylinderGeometry(0.05, 0.057, 0.12, 10);
    case "head": return new THREE.SphereGeometry(1, 18, 14).scale(0.094, 0.118, 0.106);
    case "nose": return new THREE.SphereGeometry(1, 8, 6).scale(0.017, 0.026, 0.022).translate(0, -0.01, 0.1);
    /* short hair: a cap over the top and back of the head; long hair falls behind to the shoulders */
    case "hair": return new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.1, 0.124, 0.114).rotateX(-0.38).translate(0, 0.006, -0.006);
    case "hairLong": return new THREE.SphereGeometry(1, 14, 10).scale(0.098, 0.15, 0.055).translate(0, -0.1, -0.062);
  }
}
const colorOf = (name, c) => name.startsWith("thigh") || name.startsWith("shin") || name === "pelvis" ? c.pants
  : name.startsWith("foot") ? c.shoes : name === "torso" || name.startsWith("shoulder") || name.startsWith("upper") ? c.shirt
  : name.startsWith("fore") ? (c.sleeves ? c.shirt : c.skin) : name.startsWith("hair") ? c.hair : c.skin;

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
    p.colors = { skin: pick(SKIN), shirt: pick(SHIRT), pants: pick(PANTS), hair: pick(HAIR), shoes: pick(SHOES), sleeves: rand() < 0.5 };
    p.longHair = rand() < 0.35;
    p.build = 0.92 + rand() * 0.18;                                  /* narrower or broader shoulders and hips */
    p.scale = p.kid ? 0.66 + rand() * 0.1 : 0.94 + rand() * 0.12;
    p.headScale = p.kid ? 1.22 : 1;                                   /* children's heads are bigger for their size */
  });
  const n = people.length, group = new THREE.Group(); group.name = "people";
  const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.72 });
  const meshes = {}, col = new THREE.Color();
  for (const name of PARTS) {
    const m = new THREE.InstancedMesh(partGeometry(name), mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
    people.forEach((p, i) => m.setColorAt(i, col.set(colorOf(name, p.colors))));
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
      join(Cm, B, 0, -H.shin, 0, -(g.thigh[k] + g.knee[k]) * 0.85); put("foot" + sfx, i, Cm);
    }
    join(A, M, 0, 0.8, 0, 0, 0, b, 1, b); put("pelvis", i, A);
    join(B, M, 0, 0.98, 0, g.lean, 0, b, 1, 1); put("torso", i, B);
    for (const [k, sd, sfx] of [[0, 1, "L"], [1, -1, "R"]]) {
      join(A, M, sd * H.shoulderX * b, H.shoulder, 0); put("shoulder" + sfx, i, A);
      join(A, M, sd * H.shoulderX * b, H.shoulder, 0, g.arm[k], sd * g.out[k]); put("upper" + sfx, i, A);
      join(B, A, 0, -H.upper, 0, g.elbow[k]); put("fore" + sfx, i, B);
      join(Cm, B, 0, -H.fore, 0); put("hand" + sfx, i, Cm);
    }
    join(A, M, 0, H.neck, 0); put("neck", i, A);
    const hs = p.headScale;
    join(A, M, 0, H.head + (hs - 1) * 0.1, 0, 0, 0, hs, hs, hs);
    put("head", i, A); put("nose", i, A); put("hair", i, A); put("hairLong", i, p.longHair ? A : HID);
  }
  const hide = (i) => { for (const name of PARTS) meshes[name].setMatrixAt(i, HID); };
  const pair = (l, r) => [l, r];

  return {
    group, count: n, walkers: W.length, crowd: C.length, parts: PARTS.length,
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
            arm: pair(0.32 * go * sn, -0.32 * go * sn), out: pair(0.06, 0.06), elbow: pair(-0.22 - 0.25 * go * Math.max(0, -sn), -0.22 - 0.25 * go * Math.max(0, sn)),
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
            thigh: pair(0, 0), knee: pair(0.04, 0.04), arm: pair(0.05, 0.05), out: pair(0.07, 0.07), elbow: pair(-0.18, -0.18), lift: 0, lean: 0,
          });
        }
      });
      for (const name of PARTS) meshes[name].instanceMatrix.needsUpdate = true;
    },
  };
}

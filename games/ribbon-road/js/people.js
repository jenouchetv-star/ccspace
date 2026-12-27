// Townspeople (owner 2026-12-26): walkers on the sidewalks downtown and by the harbor, and the
// party crowd in front of the Event Hall that cheers "Surprise!" when you bring Kiyah to her party.
// People stay on the sidewalks and never step into the street, so the car can never touch one (the game's first
// rule: nothing mean, no crashes). Since 2026-12-27 they are Quaternius's free (CC0) townspeople in everyday clothes
// (owner: "replace the walkers with the Quaternius townspeople"; credits in assets/games/PEOPLE-CREDITS.md), walking,
// standing and waving with their own animations; one draw per model, however many people. The CCS kids are never 3D
// (they stay 2D), so these are adult townspeople only.
import * as THREE from "three";
import { MeshoptDecoder } from "/assets/vendor/three/0.160.0/addons/libs/meshopt_decoder.module.js";
import { parseGLB } from "../../kit3d/people.js";
import { skinnedModel, crowdMesh, rowsAt } from "../../kit3d/crowd.js";

export const LANE = 3.9;          /* metres out from the edge of the road: the walkers' line on the sidewalk */
export const END_GAP = 15;        /* walkers turn round this far before a corner, clear of the crosswalks */
/* downtown and the harbor have sidewalks; the neighborhood's lawns run to the curb, so nobody walks there on the grass */
export const WALK_DISTRICTS = ["downtown", "harbor"];
/* natural skin tones, the same family as the Kart Rally drivers */
const SKIN = ["#5C3A21", "#8D5524", "#A0662F", "#C68642", "#D9A07A", "#E0AC69", "#F1C27D"];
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

/* ---- the people ---- */
/* the townspeople files (the Suit man's pistol was taken out when the files were slimmed; no weapons, ever) */
export const TOWN_FILES = ["Man_Casual_2", "Man_Casual_Hoodie", "Man_Farmer", "Man_Suit", "Man_Worker", "Woman_Casual", "Woman_Formal", "Woman_Suit"];
export const CLIPS = [{ name: "Walk", frames: 24, loop: true }, { name: "Idle_Neutral", frames: 8, loop: true }, { name: "Wave", frames: 16, loop: true }];
const TALL = 1.74;   /* metres, before each person's own height */

/** fetches and parses the townspeople; null for any that failed */
export async function loadTownspeople(base = "/assets/games/ribbon-road/people/") {
  await MeshoptDecoder.ready;
  return Promise.all(TOWN_FILES.map(async (n) => {
    try { const r = await fetch(base + n + ".glb"); if (!r.ok) throw new Error(r.status); return parseGLB(await r.arrayBuffer(), MeshoptDecoder); }
    catch (e) { console.warn("townsperson " + n + " did not load", e); return null; }
  }));
}

/**
 * makePeople({ graph, town, half, lots, glbs }) → { group, ready, update(dt, car), setCrowd(on), cheer(), setVisible(on) }
 * lots: the landmark lots from the scene ({ id, x, z, w, d, front }); the crowd stands at "event-hall".
 * glbs: parsed model files (tests); left out, the game fetches them and the people appear once they arrive.
 */
export function makePeople({ graph, town, half = 5.5, lots = [], walkers = 46, crowd = 16, glbs = null }) {
  const rand = rng(1226);
  const W = placeWalkers(walkStreets(town, graph, half), walkers, half, rand);
  const hall = lots.find((l) => l.id === "event-hall");
  const C = hall ? crowdSpots(hall, crowd, rand) : [];
  const people = [...W.map((w) => ({ kind: "walk", w })), ...C.map((c) => ({ kind: "crowd", c }))];
  const pick = (a) => a[(rand() * a.length) | 0];
  people.forEach((p, i) => {
    p.file = (i * 5 + ((rand() * 3) | 0)) % TOWN_FILES.length;   /* spread the eight people round the town */
    p.skin = new THREE.Color(pick(SKIN)); p.hair = new THREE.Color(pick(HAIR));
    p.scale = 0.93 + rand() * 0.13;
    p.idle = rand();
  });
  const n = people.length, group = new THREE.Group(); group.name = "people";
  const api = { group, count: n, walkers: W.length, crowd: C.length, parts: 0, people };
  let models = null, crowdOn = false, cheerT = 0, t = 0;

  function build(files) {
    models = files.map((glb, k) => {
      const mine = people.filter((p) => p.file === k);
      if (!glb || !mine.length) return null;
      const model = skinnedModel(THREE, glb, CLIPS), cm = crowdMesh(THREE, model, mine.length);
      /* walkers first, the party guests last: until party day only the walkers are drawn at all */
      mine.sort((a, b) => (a.kind === "walk" ? 0 : 1) - (b.kind === "walk" ? 0 : 1));
      mine.forEach((p, i) => { p.slot = i; cm.paint(i, p.skin, p.hair); });
      const walking = mine.filter((p) => p.kind === "walk").length;
      cm.mesh.name = "people-" + TOWN_FILES[k];
      group.add(cm.mesh);
      return { model, cm, fit: TALL / model.height, walking, all: mine.length };
    });
    people.forEach((p) => { if (!models[p.file]) p.slot = -1; });
    api.parts = group.children.length;
  }
  api.ready = glbs ? Promise.resolve(build(glbs)) : loadTownspeople().then(build).catch((e) => console.warn("townspeople", e));

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), SC = new THREE.Vector3(), HID = new THREE.Matrix4().makeScale(0, 0, 0);
  function place(p, x, y, z, yaw, clip, phase) {
    const m = models[p.file]; if (!m || p.slot < 0) return;
    const s = p.scale * m.fit;
    M.compose(V.set(x, y - m.model.ground * s, z), Q.setFromAxisAngle(Y, yaw), SC.set(s, s, s));
    const [a, b, u] = rowsAt(m.model, clip, phase);
    m.cm.set(p.slot, M, a, b, u);
  }
  const hide = (p) => { const m = models[p.file]; if (m && p.slot >= 0) m.cm.set(p.slot, HID, 0, 0, 0); };

  /* walkers sharing one sidewalk: when two would meet, one steps aside toward the road (the one walking "up" the street
     for people coming toward each other, the one behind when overtaking), then drifts back to their line */
  const lanes = new Map();
  people.forEach((p) => { if (p.kind !== "walk") return; const k = p.w.street.id + ":" + p.w.side; if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(p.w); p.w.dodge = 0; });
  const DODGE = 0.75;
  function makeRoom(dt) {
    for (const ws of lanes.values()) {
      for (const w of ws) w.want = 0;
      for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
        const a = ws[i], b = ws[j], ds = b.s - a.s;
        if (Math.abs(ds) > 2.6) continue;
        const aMoving = a.pause <= 0, bMoving = b.pause <= 0;
        if (a.dir !== b.dir) {                          /* coming toward each other (or about to pass) */
          (a.dir > 0 ? a : b).want = DODGE;
        } else {                                        /* same way: whoever is behind goes round */
          const behind = (ds > 0) === (a.dir > 0) ? a : b;
          if ((behind === a ? aMoving : bMoving)) behind.want = DODGE;
        }
      }
      for (const w of ws) w.dodge += Math.max(-1.2 * dt, Math.min(1.2 * dt, w.want - w.dodge));
    }
  }

  return Object.assign(api, {
    setCrowd(on) { crowdOn = !!on; },
    /* the party crowd waves for a few seconds: Surprise! */
    cheer() { crowdOn = true; cheerT = 5; },
    setVisible(on) { group.visible = !!on; },
    update(dt, car) {
      t += dt; if (cheerT > 0) cheerT = Math.max(0, cheerT - dt);
      if (!models || !group.visible) return;
      makeRoom(dt);
      people.forEach((p) => {
        if (p.kind === "walk") {
          const w = p.w, m = models[p.file];
          /* a car coming along the sidewalk: wait, stepped back toward the buildings, until it has gone by */
          const here = along(w.street.path, w.s, w.side * w.off), near = car && Math.hypot(car.x - here.x, car.z - here.z) < 7;
          if (near) w.pause = 1.2;
          if (w.pause > 0) w.pause -= dt;
          else {
            w.s += w.dir * w.speed * dt;
            /* the legs keep pace with the ground: one walk cycle per stride, scaled to this person's size */
            const stride = m ? (m.model.stride || 1.4) * m.fit * p.scale : 1.4;
            w.phase += (w.speed * dt) / stride;
          }
          if (w.s > w.hi) { w.s = w.hi; w.dir = -1; w.pause = 1 + w.look * 2; }
          if (w.s < w.lo) { w.s = w.lo; w.dir = 1; w.pause = 1 + w.look * 2; }
          const a = along(w.street.path, w.s, w.side * (w.off - w.dodge + (near ? 0.6 : 0)));
          const still = w.pause > 0;
          place(p, a.x, a.y + 0.15, a.z, Math.atan2(a.tx * w.dir, a.tz * w.dir), still ? "Idle_Neutral" : "Walk", still ? t / 2.1 + p.idle : w.phase);
        } else {
          if (!crowdOn) { hide(p); return; }
          const c = p.c, sway = Math.sin(t * 1.3 + c.hop) * 0.04;
          if (cheerT > 0) place(p, c.x, c.y, c.z, c.yaw + sway, "Wave", t / 2.08 + p.idle * 0.3);
          else place(p, c.x, c.y, c.z, c.yaw + sway, "Idle_Neutral", t / 2.1 + p.idle);
        }
      });
      for (const m of models) if (m) { m.cm.show(crowdOn ? m.all : m.walking); m.cm.commit(); }
    },
  });
}

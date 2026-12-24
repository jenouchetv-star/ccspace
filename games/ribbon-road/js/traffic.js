// Ribbon Road: a few slow cars driving around town. Pure (no DOM, no three.js).
// They keep to the right-hand lane of the streets (never the highway), wander at about 25 mph, turn at corners, and
// stop behind the player or another car instead of hitting. Touching one is a soft bump: pushed apart, slowed once.
import { pointAt } from "./town.js";
import { MPS } from "./drive.js";

export const TRAFFIC_MPS = 25 * MPS;
const LANE = 2.2;        /* meters right of the road's middle */
const LOOK = 20;         /* how far ahead a car watches */
const KEEP = 7;          /* the gap it stops at */
const TURN_MPS = 5.5;    /* speed for turning at a corner */
const BUMP = 3.2;        /* cars closer than this touch */

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const reverseOf = (graph, e) => graph.edges.get(e.road + (e.id.endsWith(":f") ? ":b" : ":f"));

/** The turn signal for a car `remaining` meters from a corner, turning from heading `from` to heading `to`
    (clockwise from north): 1 right, -1 left, 0 none (straight on, or still more than 35 m away). */
export function signalFor(remaining, from, to, near = 35) {
  if (!(remaining <= near)) return 0;
  const d = wrap(to - from);
  return d > 0.5 ? 1 : d < -0.5 ? -1 : 0;
}
/** Whether a blinking signal is lit at time t seconds (on 0.33 s, off 0.33 s). */
export const blinkOn = (t) => (t % (2 / 3)) < 1 / 3;

function pickNext(graph, e, rng) {
  const opts = (graph.out.get(e.to) || []).filter((x) => x.kind === "street");
  const on = opts.filter((x) => x.road !== e.road);
  const list = on.length ? on : opts;
  return list.length ? list[Math.floor(rng() * list.length)] : reverseOf(graph, e) || e;
}

function place(c, graph) {
  const e = graph.edges.get(c.edge), p = pointAt(e, e.length ? c.d / e.length : 0);
  c.x = p.x + Math.cos(p.heading) * LANE; c.y = p.y; c.z = p.z + Math.sin(p.heading) * LANE; c.heading = p.heading;
}

/** n cars on random streets, 30 m or more apart and 60 m or more from the player. */
export function makeTraffic(graph, n, rng = Math.random, player = null) {
  const streets = [...graph.edges.values()].filter((e) => e.kind === "street" && e.length > 40);
  const list = [];
  for (let tries = 0; list.length < n && tries < 800; tries++) {
    const e = streets[Math.floor(rng() * streets.length)];
    const c = { edge: e.id, d: 10 + rng() * (e.length - 20), speed: TRAFFIC_MPS * 0.6, next: null };
    place(c, graph);
    if (player && Math.hypot(c.x - player.x, c.z - player.z) < 60) continue;
    if (list.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 30)) continue;
    c.next = pickNext(graph, e, rng).id;
    list.push(c);
  }
  return list;
}

/** One frame for every traffic car. `player` needs x, y, z. */
export function trafficTick(list, graph, player, dt, rng = Math.random) {
  for (const c of list) {
    const fx = Math.sin(c.heading), fz = -Math.cos(c.heading), rx = Math.cos(c.heading), rz = Math.sin(c.heading);
    let gap = Infinity;
    const watch = (o, isPlayer) => {
      if (!o || Math.abs((o.y || 0) - c.y) > 3) return;
      const dx = o.x - c.x, dz = o.z - c.z, ahead = dx * fx + dz * fz, side = dx * rx + dz * rz;
      if (ahead <= 0 || ahead > LOOK || Math.abs(side) > 2.6) return;
      if (!isPlayer && Math.cos(wrap(o.heading - c.heading)) < 0.3) return;   /* crossing traffic: never wait on each other */
      gap = Math.min(gap, ahead);
    };
    watch(player, true);
    for (const o of list) if (o !== c) watch(o, false);
    const e = graph.edges.get(c.edge), nx = graph.edges.get(c.next);
    let want = gap === Infinity ? TRAFFIC_MPS : Math.max(0, Math.min(TRAFFIC_MPS, (gap - KEEP) * 1.5));
    if (nx && e.length - c.d < 14 && Math.abs(wrap(pointAt(nx, 0.02).heading - pointAt(e, 0.98).heading)) > 0.5) want = Math.min(want, TURN_MPS);
    c.speed = c.speed < want ? Math.min(want, c.speed + 3 * dt) : Math.max(want, c.speed - 16 * dt);
    c.d += c.speed * dt;
    let cur = e;
    while (c.d > cur.length) {
      c.d -= cur.length;
      cur = graph.edges.get(c.next) || pickNext(graph, cur, rng);
      c.edge = cur.id; c.next = pickNext(graph, cur, rng).id;
    }
    place(c, graph);
    const ce = graph.edges.get(c.edge), cn = graph.edges.get(c.next);
    c.signal = cn ? signalFor(ce.length - c.d, pointAt(ce, 0.98).heading, pointAt(cn, 0.02).heading) : 0;
  }
}

/** Pushes the car out of any other car it touches; the first touch slows it a little. Returns true while touching. */
export function softBump(car, others, r = BUMP) {
  let hit = false;
  for (const o of others) {
    if (Math.abs((o.y || 0) - car.y) > 2.5) continue;
    const dx = car.x - o.x, dz = car.z - o.z, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    hit = true;
    if (d > 1e-3) { car.x = o.x + (dx / d) * r; car.z = o.z + (dz / d) * r; }
    else { car.x = o.x - Math.sin(car.heading) * r; car.z = o.z + Math.cos(car.heading) * r; }
  }
  if (hit && !car.bumping) car.speed *= 0.6;
  car.bumping = hit;
  return hit;
}

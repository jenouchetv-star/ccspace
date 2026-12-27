// Ribbon Road: routes on the road graph, miles, and the turn-by-turn steps a GPS (or a grown-up) would say. Pure.
import { pointAt, nearestEdge } from "./town.js";

const METERS_PER_MILE = 1609.34;

/* the GPS picks the quickest way, like a real one: the highway and its ramps (70 mph) cost less per meter than the streets (45) */
const SPEED = { street: 45, highway: 70, ramp: 70 };
const costOf = (e) => e.length * (SPEED.street / (SPEED[e.kind] || SPEED.street));

/** Quickest route between two nodes: { edges, meters }, or null when there is none. One-way roads are only driven forward. */
export function shortestPath(graph, from, to) {
  if (!graph.nodes.has(from) || !graph.nodes.has(to)) return null;
  const dist = new Map([[from, 0]]), prev = new Map(), done = new Set();
  for (;;) {
    let u = null, du = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < du) { u = k; du = d; }
    if (u === null) return null;
    if (u === to) break;
    done.add(u);
    for (const e of graph.out.get(u) || []) {
      const nd = du + costOf(e);
      if (nd < (dist.has(e.to) ? dist.get(e.to) : Infinity) - 1e-9) { dist.set(e.to, nd); prev.set(e.to, e); }
    }
  }
  const edges = [];
  for (let n = to; n !== from; n = prev.get(n).from) edges.unshift(prev.get(n));
  return { edges, meters: edges.reduce((m, e) => m + e.length, 0) };
}

/** Meters to miles, to one decimal. */
export const toMiles = (m) => Math.round((m / METERS_PER_MILE) * 10) / 10;
export const milesText = (m) => toMiles(m) + " mi";

const COMPASS = ["north", "east", "south", "west"];
export function compassOf(heading) {
  const q = Math.round(heading / (Math.PI / 2));
  return COMPASS[((q % 4) + 4) % 4];
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const startHeading = (e) => { const [a, b] = e.pts; return Math.atan2(b[0] - a[0], -(b[2] - a[2])); };
const endHeading = (e) => { const a = e.pts[e.pts.length - 2], b = e.pts[e.pts.length - 1]; return Math.atan2(b[0] - a[0], -(b[2] - a[2])); };
const TURN = Math.PI / 6;   /* more than 30 degrees counts as a turn */

/** The steps of a route: [{at, turn: "start"|"left"|"right"|"straight"|"ramp-on"|"ramp-off", onto, compass, edge}].
    Staying on the same street (same name) is not a step. */
export function turnList(path) {
  const steps = [];
  if (!path || !path.edges.length) return steps;
  const first = path.edges[0];
  steps.push({ at: first.from, turn: first.kind === "ramp" ? "ramp-on" : "start", onto: first.name, compass: compassOf(startHeading(first)), edge: 0 });
  for (let i = 1; i < path.edges.length; i++) {
    const a = path.edges[i - 1], b = path.edges[i];
    if (a.name === b.name) continue;
    let turn;
    if (b.kind === "ramp") turn = a.kind === "highway" ? "ramp-off" : "ramp-on";
    else {
      const d = wrap(startHeading(b) - endHeading(a));
      turn = d > TURN ? "right" : d < -TURN ? "left" : "straight";
    }
    steps.push({ at: b.from, turn, onto: b.name, compass: compassOf(startHeading(b)), edge: i });
  }
  return steps;
}

/** What to say for a step. words "gps": "Turn left on Oak Street"; words "compass": "Head east on Oak Street". */
export function sayTurn(step, words) {
  if (step.turn === "ramp-on" || step.turn === "ramp-off") return "Take the " + step.onto;
  if (step.turn === "start" || words === "compass") return "Head " + step.compass + " on " + step.onto;
  if (step.turn === "straight") return "Keep going straight onto " + step.onto;
  return "Turn " + step.turn + " on " + step.onto;
}

/** Meters left on the route from the point on it closest to (x, z). */
export function distanceAlong(path, x, z) {
  let best = null;
  path.edges.forEach((e, i) => {
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[2] - a[2], len2 = dx * dx + dz * dz || 1;
      const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / len2));
      const d = Math.hypot(x - (a[0] + dx * f), z - (a[2] + dz * f));
      if (!best || d < best.d) best = { d, i, s: e.along[k - 1] + (e.along[k] - e.along[k - 1]) * f };
    }
  });
  if (!best) return 0;
  let left = path.edges[best.i].length - best.s;
  for (let i = best.i + 1; i < path.edges.length; i++) left += path.edges[i].length;
  return left;
}

export { pointAt };

/** The GPS route from where the car is right now, the way it is facing, to a node.
    { edges (the first one cut to start at the car), meters, points [[x,y,z]...], uTurn } or null. */
export function routeFromCar(graph, car, to) {
  const near = nearestEdge(graph, car.x, car.z, car.level, car.y);
  if (!near) return null;
  const e = near.edge;
  const fwd = Math.cos(car.heading - startHeadingAt(e, near.t)) >= 0;
  let cur = e, t = near.t;
  if (!fwd) {
    const rev = graph.edges.get(e.road + (e.id.endsWith(":f") ? ":b" : ":f"));
    if (rev) { cur = rev; t = 1 - near.t; }
  }
  const s0 = t * cur.length;
  const pts = [[car.x, car.y, car.z]];
  for (let k = 0; k < cur.pts.length; k++) if (cur.along[k] > s0 + 0.01) pts.push(cur.pts[k]);
  const head = { ...cur, pts, length: cur.length - s0 };
  const rest = cur.to === to ? { edges: [], meters: 0 } : shortestPath(graph, cur.to, to);
  if (!rest) return null;
  const edges = [head, ...rest.edges];
  const points = edges.flatMap((x, i) => (i ? x.pts.slice(1) : x.pts));
  const uTurn = (!fwd && cur === e) || (rest.edges.length > 0 && rest.edges[0].road === cur.road);
  return { edges, meters: head.length + rest.meters, points, uTurn };
}
function startHeadingAt(e, t) {
  const s = t * e.length;
  let k = 1; while (k < e.pts.length - 1 && e.along[k] < s) k++;
  const a = e.pts[k - 1], b = e.pts[k];
  return Math.atan2(b[0] - a[0], -(b[2] - a[2]));
}

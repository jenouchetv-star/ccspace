// Ribbon Road: checkpoint races, the reward for finishing errands. Pure (no DOM, no three.js), so the tests drive it.
// A race is a start corner and checkpoints (corners) driven through in order; the last one is the finish. Computer cars
// ("rivals") follow the racing line: the shortest way from checkpoint to checkpoint. They slow down for corners and
// are a little slower than the player's top speed, so a clean drive on a good route wins.
import { shortestPath } from "./route.js";
import { pointAt } from "./town.js";
import { TUNE, MPS } from "./drive.js";

export const RIVAL_NAMES = ["Maya", "Leo", "Ava", "Sam", "Nora"];
const GATE = 16;          /* meters from a checkpoint's corner that count as through the gate */
const COUNTDOWN = 3;      /* seconds of 3, 2, 1 before the rivals go */
const CORNER_SLOW = 0.55; /* share of speed the rivals keep through a corner */
/* the grid: [meters along the line, lane] (lane > 0 is right of the line). The player starts at the back, so nothing
   sits between the chase camera and the car, and passing the rivals is the race. */
const GRID = [[0, -1.8], [9, 1.8], [17, -1.8], [25, 1.8], [33, -1.8], [41, 1.8]];

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The racing line: the shortest legs from the start through each checkpoint. { edges: [{edge, s0}], length, cps } */
export function racePath(graph, race) {
  const nodes = [race.start, ...race.checkpoints], edges = [], cps = [];
  let s = 0;
  for (let i = 1; i < nodes.length; i++) {
    const p = shortestPath(graph, nodes[i - 1], nodes[i]);
    if (!p) throw new Error("no route for race " + race.id + " to " + nodes[i]);
    for (const e of p.edges) { edges.push({ edge: e, s0: s }); s += e.length; }
    cps.push(s);
  }
  return { edges, length: s, cps };
}

function pieceAt(path, s) {
  let i = 0;
  while (i < path.edges.length - 1 && path.edges[i + 1].s0 <= s) i++;
  return path.edges[i];
}

/** The point s meters along the line, `lane` meters to its right. Before the start it carries on straight back. */
export function pathPoint(path, s, lane = 0) {
  let p;
  if (s < 0) {
    const e = path.edges[0].edge, a = pointAt(e, 0);
    p = { x: a.x + Math.sin(a.heading) * s, y: a.y, z: a.z - Math.cos(a.heading) * s, heading: a.heading };
  } else {
    const piece = pieceAt(path, Math.min(s, path.length)), e = piece.edge;
    p = pointAt(e, e.length ? (Math.min(s, path.length) - piece.s0) / e.length : 0);
  }
  return { x: p.x + Math.cos(p.heading) * lane, y: p.y, z: p.z + Math.sin(p.heading) * lane, heading: p.heading };
}

/** Moves s along the line by speed for dt seconds, never past the end. */
export function driveAlong(path, s, speed, dt) { return Math.min(path.length, s + Math.max(0, speed) * dt); }

/** Is there a corner in the next 25 meters of the line? */
export function cornerAhead(path, s) {
  const h0 = pathPoint(path, Math.max(0, s)).heading;
  for (const d of [10, 18, 25]) {
    if (s + d > path.length) break;
    if (Math.abs(wrap(pathPoint(path, s + d).heading - h0)) > 0.6) return true;
  }
  return false;
}

const topAt = (path, s) => (s < 0 || pieceAt(path, s).edge.kind === "street" ? TUNE.maxMph : TUNE.highwayMph) * MPS;

/** A new race: the player's car goes to the back of the grid, the rivals line up ahead. */
export function startRace(graph, race, playerCar) {
  const path = racePath(graph, race);
  const checkpoints = race.checkpoints.map((node, i) => {
    const n = graph.nodes.get(node);
    return { node, x: n.x, y: n.y, z: n.z, s: path.cps[i], heading: pathPoint(path, Math.max(0, path.cps[i] - 1)).heading };
  });
  const g0 = pathPoint(path, GRID[0][0], GRID[0][1]);
  Object.assign(playerCar, { x: g0.x, y: g0.y, z: g0.z, heading: g0.heading, speed: 0 });
  const rivals = RIVAL_NAMES.slice(0, race.rivals).map((name, i) => {
    const [s, lane] = GRID[i + 1], p = pathPoint(path, s, lane);
    return { name, s, lane, pace: 0.72 + 0.04 * i, v: 0, next: 0, finished: false, x: p.x, y: p.y, z: p.z, heading: p.heading, speed: 0 };
  });
  return { race, path, checkpoints, rivals, player: { name: "You", next: 0, finished: false, place: 0 }, playerCar,
    order: [], time: 0, countdown: COUNTDOWN, done: false };
}

/** One frame. Returns the player's events: { type: "checkpoint", n } (gates passed so far) and { type: "finish", place }. */
export function raceTick(run, playerCar, dt) {
  const out = [];
  if (run.done) return out;
  if (run.countdown > 0) { run.countdown = Math.max(0, run.countdown - dt); return out; }
  run.time += dt;
  const { path } = run;
  for (const r of run.rivals) {
    if (r.finished) { r.v = Math.max(0, r.v - 8 * dt); r.speed = r.v; continue; }
    const want = topAt(path, r.s) * r.pace * (cornerAhead(path, r.s) ? CORNER_SLOW : 1);
    r.v = r.v < want ? Math.min(want, r.v + 6 * dt) : Math.max(want, r.v - 10 * dt);
    r.s = driveAlong(path, r.s, r.v, dt);
    while (r.next < path.cps.length && r.s >= path.cps[r.next] - 0.01) r.next++;
    if (r.next >= path.cps.length) { r.finished = true; run.order.push(r.name); }
    const p = pathPoint(path, r.s, r.lane);
    r.x = p.x; r.y = p.y; r.z = p.z; r.heading = p.heading; r.speed = r.v;
  }
  const me = run.player, cp = run.checkpoints[me.next];
  if (cp && Math.hypot(playerCar.x - cp.x, playerCar.z - cp.z) < GATE && Math.abs(playerCar.y - cp.y) < 3) {
    me.next++;
    if (me.next >= run.checkpoints.length) {
      me.finished = true; me.place = run.order.length + 1; run.order.push(me.name); run.done = true;
      out.push({ type: "finish", place: me.place });
    } else out.push({ type: "checkpoint", n: me.next });
  }
  return out;
}

/** Everyone in race order: finished first (in the order they finished), then most gates passed, then closest to
    their next gate. [{ name, place, isPlayer }] */
export function standings(run, playerCar) {
  const me = { name: run.player.name, next: run.player.next, finished: run.player.finished, x: playerCar.x, z: playerCar.z, isPlayer: true };
  const all = [...run.rivals.map((r) => ({ name: r.name, next: r.next, finished: r.finished, x: r.x, z: r.z, isPlayer: false })), me];
  const gap = (e) => { const c = run.checkpoints[e.next]; return c ? Math.hypot(e.x - c.x, e.z - c.z) : 0; };
  all.sort((a, b) => {
    if (a.finished || b.finished) {
      if (a.finished && b.finished) return run.order.indexOf(a.name) - run.order.indexOf(b.name);
      return a.finished ? -1 : 1;
    }
    return b.next - a.next || gap(a) - gap(b);
  });
  return all.map((e, i) => ({ name: e.name, place: i + 1, isPlayer: e.isPlayer }));
}

/** Does the GPS draw the yellow line in this race? Race 3 hides it, so reading the map still wins races. */
export const showsLine = (race) => race.help === "line";

/** "1st", "2nd", "3rd", "4th"... */
export const placeText = (n) => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");

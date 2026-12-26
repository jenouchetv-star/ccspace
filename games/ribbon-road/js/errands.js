// Ribbon Road: errands and stars. Pure (no DOM, no three.js), so the tests drive it directly.
// An errand is a trip to one or more places in order. Up to 3 stars: you got there; no wrong turns; you drove no more
// than 115% of the shortest way. A hint turns the yellow GPS line on for that errand and caps it at 2 stars.
// A wrong turn is driving onto a road piece that is not on the planned route (well past the corner, so cutting
// through an intersection never counts). Driving the planned road either way, a U-turn included, is fine.
// In steps 1 and 2 the GPS plans a new route after a wrong turn; later steps leave the finding to the kid.
// Step 7 is "find your own way": any road is fine there, and star 2 means no hint.
import { shortestPath, routeFromCar } from "./route.js";

/* A stop counts when the car touches the goal orb floating over the stop's corner (owner, 2026-12-26): the car's
   outline (4.4 m x 1.9 m, turned with its heading) comes within TOUCH metres of the corner: the orb's 1.4 m radius
   plus a little give. Driving straight through in either lane touches it. Before the orbs it was 16 m from the corner. */
export const TOUCH = 2;
export const CAR_HALF = [2.2, 0.95];   /* half length, half width */
/** How far the car's outline is from a point (0 when the point is under the car). Without a heading: from its middle. */
export function gapToCar(car, px, pz) {
  const dx = px - car.x, dz = pz - car.z;
  if (typeof car.heading !== "number") return Math.max(0, Math.hypot(dx, dz) - CAR_HALF[0]);
  const along = dx * Math.sin(car.heading) - dz * Math.cos(car.heading), side = dx * Math.cos(car.heading) + dz * Math.sin(car.heading);
  return Math.hypot(Math.max(0, Math.abs(along) - CAR_HALF[0]), Math.max(0, Math.abs(side) - CAR_HALF[1]));
}
const PAST_CORNER = 18;  /* meters along a road piece before a wrong turn counts */
const JUMP = 40;         /* a move longer than this is a jump (back on the road, a restart), not driving */

const nodeOfStop = (town, id) => (town.landmarks.find((l) => l.id === id) || {}).node;

/** A new run of an errand from its start corner. */
export function startErrand(graph, town, errand) {
  const nodes = [errand.start, ...errand.stops.map((s) => nodeOfStop(town, s))];
  let shortestMeters = 0;
  const legs = [];
  for (let i = 1; i < nodes.length; i++) {
    const p = shortestPath(graph, nodes[i - 1], nodes[i]);
    if (!p) throw new Error("no route for errand " + errand.id + " to " + nodes[i]);
    shortestMeters += p.meters; legs.push(p);
  }
  const start = graph.nodes.get(errand.start);
  return {
    errand, step: errand.step, help: errand.help, hinted: false,
    stopIndex: 0, stopNodes: nodes.slice(1),
    plan: new Set(legs.flatMap((l) => l.edges.map((e) => e.road))),
    wrongTurns: 0, offRoad: null, meters: 0, shortestMeters,
    last: { x: start.x, y: start.y, z: start.z }, done: false,
  };
}

/** One frame of driving. Returns what happened: turn-soon is left to the GPS; this says wrong-turn, reroute,
    stop-reached and done. `car` needs x, y, z and the road piece it is on (edge id and t, as drive.js keeps them). */
export function tick(run, car, graph) {
  const out = [];
  if (run.done) return out;
  const moved = Math.hypot(car.x - run.last.x, car.y - run.last.y, car.z - run.last.z);
  if (moved < JUMP) run.meters += moved;
  run.last = { x: car.x, y: car.y, z: car.z };

  const e = graph.edges.get(car.edge);
  if (e && run.step !== 7) {
    const along = (car.t || 0) * e.length, inside = Math.min(PAST_CORNER, e.length * 0.3);
    const deep = along > inside && e.length - along > inside;
    if (!run.plan.has(e.road) && deep && run.offRoad !== e.road) {
      run.offRoad = e.road; run.wrongTurns++;
      out.push({ type: "wrong-turn" });
      if (run.step <= 2) {
        const r = routeFromCar(graph, car, run.stopNodes[run.stopIndex]);
        if (r) {
          for (const x of r.edges) run.plan.add(x.road);
          for (let i = run.stopIndex + 1; i < run.stopNodes.length; i++) {
            const p = shortestPath(graph, run.stopNodes[i - 1], run.stopNodes[i]);
            if (p) for (const x of p.edges) run.plan.add(x.road);
          }
          out.push({ type: "reroute" });
        }
      }
    } else if (run.plan.has(e.road)) run.offRoad = null;
  }

  const n = graph.nodes.get(run.stopNodes[run.stopIndex]);
  if (n && gapToCar(car, n.x, n.z) < TOUCH && Math.abs(car.y - n.y) < 3) {
    out.push({ type: "stop-reached", stop: run.errand.stops[run.stopIndex] });
    run.stopIndex++;
    if (run.stopIndex >= run.stopNodes.length) {
      run.done = true; run.stars = starsFor(run);
      out.push({ type: "done", stars: run.stars });
    }
  }
  return out;
}

/** A stop for fuel on the way: the roads to the station and on to the next stop join the plan (so they are never
    wrong turns), and the extra distance is allowed for the short-way star. Returns the extra meters. */
export function planFuelStop(run, graph, fromNode, stationNode) {
  const to = run.stopNodes[run.stopIndex];
  const a = shortestPath(graph, fromNode, stationNode), b = shortestPath(graph, stationNode, to), direct = shortestPath(graph, fromNode, to);
  for (const p of [a, b]) if (p) for (const e of p.edges) run.plan.add(e.road);
  const extra = Math.max(0, (a ? a.meters : 0) + (b ? b.meters : 0) - (direct ? direct.meters : 0));
  run.allowance = (run.allowance || 0) + extra;
  return extra;
}

/** The hint: the yellow line comes on for this errand, and it can earn 2 stars at most. */
export function useHint(run) { run.hinted = true; run.help = "line"; }

/** 1 to 3 stars for a run (counted at the end). */
export function starsFor(run) {
  const clean = run.step === 7 ? !run.hinted : run.wrongTurns === 0;
  const short = run.meters <= run.shortestMeters * 1.15 + (run.allowance || 0);
  const s = 1 + (clean ? 1 : 0) + (short ? 1 : 0);
  return run.hinted ? Math.min(2, s) : s;
}

/** Progress kept on the device: { best: { errandId: stars } }. Keeps the best; returns a new object. */
export function recordStars(progress, id, stars) {
  const best = { ...((progress && progress.best) || {}) };
  best[id] = Math.max(best[id] || 0, stars);
  return { ...(progress || {}), best };
}
export const totalStars = (progress) => Object.values((progress && progress.best) || {}).reduce((a, b) => a + b, 0);

/** A race opens once every errand up to its step is finished, whatever the stars. */
export function unlocked(progress, race, errands) {
  const best = (progress && progress.best) || {};
  return errands.filter((e) => e.step <= race.unlockAfterStep).every((e) => best[e.id] > 0);
}

/** The next errand to play: the first one not finished yet, else the first one with fewer than 3 stars, else the first. */
export function nextErrand(progress, errands) {
  const best = (progress && progress.best) || {};
  return errands.find((e) => !best[e.id]) || errands.find((e) => best[e.id] < 3) || errands[0];
}

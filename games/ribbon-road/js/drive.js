// Ribbon Road: the car. Arcade handling on the road graph: easy steering, no spin-outs, soft bumps off the curb,
// no damage. Pure (no DOM, no three.js). Meters and seconds; speed in m/s (negative is reverse).
// The car always stays on a road: past the curb it is pushed back. Its level (0 street, 1 bridge) follows the road it
// is on and only changes on a ramp, so a car on the bridge never drops to the street below and the other way round.
import { nearestEdge, extraHalf } from "./town.js";

export const MPS = 0.44704;   /* 1 mph in m/s */
export const TUNE = { maxMph: 45, highwayMph: 70, accel: 7, brake: 14, reverseMph: 12, steerRate: 2.4, grip: 0.92,
  handbrakeGrip: 0.6, curb: 4.5, highwayCurb: 7, rampCurb: 3.2, bump: 0.4 };
/* boost (Shift, right bumper, the Boost button): a higher top speed and quicker pick-up for up to `lasts` seconds,
   then it fills again over `refill` seconds while not used */
export const BOOST = { top: 1.3, accel: 1.7, lasts: 3, refill: 6 };
/* curb = how far the car's middle may go from the road's middle: the road's half width less half the car (about 1 m) */
const H = 1 / 120;      /* physics step */
const MAX_DT = 0.1;     /* a long frame (hidden tab, slow machine) is cut to this */

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const curbOf = (e) => (e.kind === "highway" ? TUNE.highwayCurb : e.kind === "ramp" ? TUNE.rampCurb : TUNE.curb);
const topOf = (e) => (e.kind === "street" ? TUNE.maxMph : TUNE.highwayMph) * MPS;

export function makeCar(graph, nodeId, heading) {
  const n = graph.nodes.get(nodeId);
  const car = { x: n.x, y: n.y, z: n.z, heading, speed: 0, boostLeft: 1, level: n.y > 3.5 ? 1 : 0, edge: null, t: 0, offRoad: false, touching: false };
  settle(car, graph);
  return car;
}

export const mph = (car) => Math.abs(car.speed) / MPS;

/* puts the car on its road: height, level, the curb push. Returns the road point it is on. */
/* the Gas & Charge driveways (graph.lots, from the scene): { drive, islands, edge, t, y }. Off the road but inside a
   driveway the car is free (no curb push); it stays inside the driveway, and bumps softly off the pump islands. */
const CAR_R = 1.1;
const inside = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
function inLot(car, graph, curb, n) {
  if (!graph.lots) return null;
  /* a lot opens onto a road at its own level (the Hilltop Diner's is up on the hill road) */
  let lot = graph.lots.find((L) => (L.level || 0) === car.level && inside(L.drive, car.x, car.z));
  if (!lot && car.lot) {
    /* it was in a driveway and tried to leave it somewhere other than the street: keep it in */
    const L = car.lot, nx = Math.min(L.drive.x1, Math.max(L.drive.x0, car.x)), nz = Math.min(L.drive.z1, Math.max(L.drive.z0, car.z));
    const back = nearestEdge(graph, nx, nz, 0);
    if (!back || back.dist > curb) { car.x = nx; car.z = nz; lot = L; bump(car); }
  }
  return lot;
}
function bump(car) { if (!car.touching) car.speed *= 1 - TUNE.bump; car.touching = true; }
function settle(car, graph) {
  const n = nearestEdge(graph, car.x, car.z, car.level, car.y);
  if (!n) return null;
  const e = n.edge;
  car.edge = e.id; car.t = n.t; car.y = n.point[1];
  car.level = e.kind === "ramp" ? (n.point[1] > 3.5 ? 1 : 0) : e.level;
  const curb = curbOf(e) + extraHalf(e, n.t * e.length);   /* wider where a ramp flares out to meet the highway */
  const lot = n.dist > curb - 0.01 ? inLot(car, graph, curb, n) : null;
  car.lot = lot;
  if (lot) {
    /* in the driveway: it counts as on the street it opens onto; pump islands push it out */
    car.edge = lot.edge; car.t = lot.t; car.y = Math.max(car.y, lot.y);
    let hit = false;
    for (const r of lot.islands) {
      const x0 = r.x0 - CAR_R, x1 = r.x1 + CAR_R, z0 = r.z0 - CAR_R, z1 = r.z1 + CAR_R;
      if (car.x <= x0 || car.x >= x1 || car.z <= z0 || car.z >= z1) continue;
      const pen = [car.x - x0, x1 - car.x, car.z - z0, z1 - car.z], k = pen.indexOf(Math.min(...pen));
      if (k === 0) car.x = x0; else if (k === 1) car.x = x1; else if (k === 2) car.z = z0; else car.z = z1;
      hit = true;
    }
    if (hit) bump(car); else if (n.dist > curb) car.touching = false;
    car.offRoad = false;
    return n;
  }
  if (n.dist > curb) {
    const k = curb / n.dist;
    car.x = n.point[0] + (car.x - n.point[0]) * k;
    car.z = n.point[2] + (car.z - n.point[2]) * k;
    if (!car.touching) car.speed *= 1 - TUNE.bump;   /* a soft bump the moment it touches */
    car.touching = true;
    /* slide along the curb: turn a little toward the road's direction */
    let h = n.heading;
    if (Math.abs(wrap(h - car.heading)) > Math.PI / 2) h = wrap(h + Math.PI);
    car.heading = wrap(car.heading + wrap(h - car.heading) * 0.08);
    car.speed *= 1 - 0.5 * H;
  } else car.touching = false;
  car.offRoad = false;
  return n;
}

/** Moves the car by dt seconds. input = { steer: -1..1, gas: 0..1, brake: 0..1, handbrake: bool }. */
export function step(car, input, graph, dt) {
  let left = Math.min(Math.max(0, dt || 0), MAX_DT);
  const steer = Math.max(-1, Math.min(1, input.steer || 0)), gas = Math.max(0, Math.min(1, input.gas || 0)), brake = Math.max(0, Math.min(1, input.brake || 0));
  while (left > 1e-9) {
    const h = Math.min(H, left); left -= h;
    const e = graph.edges.get(car.edge);
    if (car.boostLeft === undefined) car.boostLeft = 1;
    const boosting = !!input.boost && gas > 0 && car.boostLeft > 0 && car.speed >= -0.5;
    if (boosting) car.boostLeft = Math.max(0, car.boostLeft - h / BOOST.lasts);
    else if (!input.boost) car.boostLeft = Math.min(1, car.boostLeft + h / BOOST.refill);
    car.boosting = boosting;
    const top = (e ? topOf(e) : TUNE.maxMph * MPS) * (boosting ? BOOST.top : 1);
    if (gas > 0 && car.speed >= -0.5) car.speed = Math.min(top, car.speed + TUNE.accel * gas * (boosting ? BOOST.accel : 1) * h);
    /* gas while rolling backward works as a brake first (it used to do nothing, so the car kept rolling back; owner 2026-12-24) */
    else if (gas > 0) car.speed = Math.min(0, car.speed + TUNE.brake * gas * h);
    if (brake > 0) {
      if (car.speed > 0.5) car.speed = Math.max(0, car.speed - TUNE.brake * brake * h);
      else car.speed = Math.max(-TUNE.reverseMph * MPS, car.speed - TUNE.accel * 0.6 * brake * h);
    }
    if (!gas && !brake) car.speed *= 1 - 0.4 * h;
    if (car.speed > top) car.speed = Math.max(top, car.speed - TUNE.brake * h);   /* coming off the highway */
    if (input.handbrake) car.speed *= 1 - 0.8 * h;
    const s = Math.abs(car.speed), grip = input.handbrake ? 1.6 : 1;
    car.heading = wrap(car.heading + TUNE.steerRate * steer * Math.min(1, s / 6) * Math.sign(car.speed) * grip / (1 + s / 40) * h);
    car.x += Math.sin(car.heading) * car.speed * h;
    car.z -= Math.cos(car.heading) * car.speed * h;
    settle(car, graph);
  }
}

/** "Back on the road": onto the closest road, facing along it, stopped. */
export function backOnRoad(car, graph) {
  const n = nearestEdge(graph, car.x, car.z, car.level, car.y) || nearestEdge(graph, car.x, car.z);
  if (!n) return;
  car.x = n.point[0]; car.y = n.point[1]; car.z = n.point[2];
  let h = n.heading;
  if (Math.abs(wrap(h - car.heading)) > Math.PI / 2) h = wrap(h + Math.PI);
  car.heading = h; car.speed = 0; car.touching = false;
  settle(car, graph);
}

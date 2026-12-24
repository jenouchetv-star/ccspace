// Ribbon Road: fuel and battery. Pure (no DOM, no three.js), so the tests drive it directly.
// Every car has one tank (a battery in the Electric Fastback). It goes down as you drive and lasts about 3 to 4
// errands. Under a quarter it is low: the game says to plan a stop at Gas & Charge. Stop at a station to fill up;
// a battery charges slower than a tank fills. Empty never strands a kid: the car crawls at EMPTY_MPH.
import { shortestPath } from "./route.js";

export const RANGE = 4800;       /* meters on a full tank, about 3 miles */
export const LOW = 0.25;         /* under a quarter is low */
export const EMPTY_MPH = 10;     /* the crawl when it runs out */
export const STATION_NEAR = 18;  /* meters from the station's corner that count as at the pumps */
const RATE = { fuel: 0.25, battery: 0.12 };   /* how much of a tank per second at the station */

export const kindOf = (carId) => (carId === "fastback" ? "battery" : "fuel");

/** A tank for a car, from a saved level (0 to 1); anything else starts full. */
export function makeTank(carId, saved) {
  const ok = typeof saved === "number" && saved >= 0 && saved <= 1;
  return { kind: kindOf(carId), level: ok ? saved : 1 };
}
export function drain(tank, meters) { tank.level = Math.max(0, tank.level - Math.max(0, meters) / RANGE); return tank; }
export function fill(tank, seconds) { tank.level = Math.min(1, tank.level + RATE[tank.kind] * Math.max(0, seconds)); return tank; }
export const isLow = (tank) => tank.level < LOW;
export const isEmpty = (tank) => tank.level <= 0;

/** What the gauge says: a battery in percent; fuel in F, 3/4, 1/2, 1/4, E (to the nearest quarter, E only when empty). */
export function gaugeText(tank) {
  if (tank.kind === "battery") return Math.round(tank.level * 100) + "%";
  if (tank.level >= 0.95) return "F";
  if (tank.level <= 0) return "E";
  return ["1/4", "1/4", "1/2", "3/4", "3/4"][Math.max(0, Math.min(4, Math.round(tank.level * 4)))];
}

/** The closest Gas & Charge by road from a corner: { node, name, meters } or null. */
export function nearestStation(graph, town, fromNode) {
  let best = null;
  for (const s of town.stations || []) {
    const p = fromNode === s.node ? { meters: 0 } : shortestPath(graph, fromNode, s.node);
    if (p && (!best || p.meters < best.meters)) best = { node: s.node, name: s.name, meters: p.meters };
  }
  return best;
}

/* Gas & Charge you drive into (owner, 2026-12-23): a driveway from the street up to the shop, under a canopy with four
   pump islands (two fuel pumps, two chargers) and three lanes between them. Stop under the canopy to fill up.
   lot = the station's lot { x, z, w, d, sz } (sz = which side of the street it sits on, +1 or -1); node = its corner;
   street = the half width of the street. Returns rectangles { x0, x1, z0, z1 } in world meters. */
export const ISLANDS = [-9.75, -3.25, 3.25, 9.75];   /* pump island centers, across the lot */
export function stationLayout(lot, node, street = 5.5) {
  const sz = lot.sz, cz = lot.z - 2 * sz, shopFront = lot.z + 4 * sz;
  const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
  const rect = (x0, x1, za, zb) => { const [z0, z1] = span(za, zb); return { x0, x1, z0, z1 }; };
  return {
    canopyZ: cz, shopFront,
    canopy: rect(lot.x - lot.w / 2, lot.x + lot.w / 2, cz - 6, cz + 6),
    /* where the car's middle may go: from the street's middle to just short of the shop */
    drive: rect(lot.x - lot.w / 2 + 1.2, lot.x + lot.w / 2 - 1.2, node.z, shopFront - 1.5 * sz),
    /* the paved driveway across the sidewalk */
    apron: rect(lot.x - lot.w / 2, lot.x + lot.w / 2, node.z + sz * street, lot.z - sz * (lot.d / 2)),
    islands: ISLANDS.map((u, i) => ({ ...rect(lot.x + u - 0.8, lot.x + u + 0.8, cz - 1.8, cz + 1.8), x: lot.x + u, z: cz, kind: i < 2 ? "fuel" : "charge" })),
  };
}
/** Is (x, z) inside rectangle r? */
export const inRect = (r, x, z, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

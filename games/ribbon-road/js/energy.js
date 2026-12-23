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

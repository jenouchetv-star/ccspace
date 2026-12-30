import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph, nearestEdge } from "../games/ribbon-road/js/town.js";
import { TUNE, BOOST, makeCar, step, backOnRoad, mph } from "../games/ribbon-road/js/drive.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const g = buildGraph(town);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const GAS = { steer: 0, gas: 1, brake: 0, handbrake: false };

/* keeps the car pointed along whatever road it is on (the test's own driver) */
function autopilot(car) {
  const n = nearestEdge(g, car.x, car.z, car.level, car.y);
  let h = n.heading;
  if (Math.abs(wrap(h - car.heading)) > Math.PI / 2) h = wrap(h + Math.PI);
  const ahead = { x: n.point[0] + Math.sin(h) * 25, z: n.point[2] - Math.cos(h) * 25 };
  const want = Math.atan2(ahead.x - car.x, -(ahead.z - car.z));
  return Math.max(-1, Math.min(1, wrap(want - car.heading) * 3));
}

describe("Ribbon Road driving", () => {
  /* owner 2026-12-30: "users aren't able to drive on the pond lane and park loop bridge. They are driving into an invisible wall."
     The River Bridge's first stretch rises from the street corner where Pond Lane and Park Loop meet; it must take the car up. */
  it("drives from the Pond Lane / Park Loop corner up onto the River Bridge and across, and back down", () => {
    for (const [from, heading, past] of [["loop-e", Math.PI / 2, (c) => c.x > 1000], ["far-1", -Math.PI / 2, (c) => c.x < 860]]) {
      const c = makeCar(g, from, heading);
      let top = 0;
      for (let i = 0; i < 900 && !past(c); i++) { step(c, { ...GAS, steer: autopilot(c) }, g, 1 / 60); top = Math.max(top, c.y); }
      expect(past(c)).toBe(true);
      expect(top).toBeGreaterThan(5.5);
    }
  });

  it("gas reaches 45 mph on a street and 70 on the highway", () => {
    const c = makeCar(g, "main-1st", Math.PI / 2);
    let top = 0;
    for (let i = 0; i < 300; i++) { step(c, { ...GAS, steer: autopilot(c) }, g, 1 / 60); top = Math.max(top, mph(c)); }
    expect(top).toBeGreaterThan(44.9);
    expect(top).toBeLessThan(45.01);
    const h = makeCar(g, "hw-s", 0);
    top = 0;
    for (let i = 0; i < 420; i++) { step(h, { ...GAS, steer: autopilot(h) }, g, 1 / 60); top = Math.max(top, mph(h)); }
    expect(top).toBeGreaterThan(69.9);
    expect(top).toBeLessThan(70.01);
  });

  it("step clamps a 2 second frame", () => {
    const c = makeCar(g, "main-1st", Math.PI / 2);
    c.speed = 20;
    const x0 = c.x, z0 = c.z;
    step(c, GAS, g, 2);
    expect(Math.hypot(c.x - x0, c.z - z0)).toBeLessThan(2.2);
  });

  it("car on the bridge stays on the bridge over the crossing", () => {
    const c = makeCar(g, "hw-s", 0);
    let minY = Infinity, crossed = 0, lastZ = c.z;
    for (let i = 0; i < 900; i++) {
      step(c, { ...GAS, steer: autopilot(c) }, g, 1 / 60);
      expect(c.level).toBe(1);
      minY = Math.min(minY, c.y);
      if ((lastZ > 200 && c.z <= 200) || (lastZ > 0 && c.z <= 0)) crossed++;
      lastZ = c.z;
    }
    expect(crossed).toBe(2);   /* over Elm Street, then over Main Street */
    expect(minY).toBeGreaterThanOrEqual(6.9);
  });

  it("the street under the bridge stays on the street", () => {
    const c = makeCar(g, "main-2nd", Math.PI / 2);
    for (let i = 0; i < 480; i++) { step(c, { ...GAS, steer: autopilot(c) }, g, 1 / 60); expect(c.level).toBe(0); expect(c.y).toBeLessThan(0.1); }
    expect(c.x).toBeGreaterThan(300);
  });

  it("curb bump slows but never stops", () => {
    const c = makeCar(g, "main-1st", Math.PI / 2);
    c.x = 100; c.speed = 30 * 0.44704;
    for (let i = 0; i < 60; i++) step(c, { steer: 1, gas: 0.5, brake: 0, handbrake: false }, g, 1 / 60);
    expect(mph(c)).toBeGreaterThan(10);
    expect(nearestEdge(g, c.x, c.z, 0).dist).toBeLessThanOrEqual(TUNE.curb + 0.5);
  });

  it("the ramp takes the car up to the highway and level follows", () => {
    const c = makeCar(g, "ramp-n-entry", Math.atan2(60, -50));   /* along the North Entrance, toward the highway */
    c.x = 235; c.z = -407.5; c.y = 1;
    for (let i = 0; i < 700; i++) step(c, { ...GAS, gas: 0.6, steer: autopilot(c) }, g, 1 / 60);
    expect(c.level).toBe(1);
    expect(c.y).toBeGreaterThan(6.9);
  });

  it("backOnRoad faces along the road", () => {
    const c = makeCar(g, "main-1st", 0.3);
    c.x = 100; c.z = 40; c.offRoad = true; c.speed = 9;
    backOnRoad(c, g);
    const n = nearestEdge(g, c.x, c.z, c.level, c.y);
    expect(c.offRoad).toBe(false);
    expect(n.dist).toBeLessThan(0.01);
    const d = Math.min(Math.abs(wrap(c.heading - n.heading)), Math.abs(wrap(c.heading - n.heading - Math.PI)));
    expect(d).toBeLessThan(Math.PI / 180);
    expect(c.speed).toBe(0);
  });

  it("reverse is slow", () => {
    const c = makeCar(g, "main-2nd", Math.PI / 2);
    for (let i = 0; i < 300; i++) step(c, { steer: 0, gas: 0, brake: 1, handbrake: false }, g, 1 / 60);
    expect(c.speed).toBeLessThan(0);
    expect(mph(c)).toBeLessThanOrEqual(TUNE.reverseMph + 0.01);
  });

  it("gas while rolling backward stops the car and then drives forward (owner 2026-12-24)", () => {
    const c = makeCar(g, "main-2nd", Math.PI / 2);
    for (let i = 0; i < 300; i++) step(c, { steer: 0, gas: 0, brake: 1, handbrake: false }, g, 1 / 60);
    expect(c.speed).toBeLessThan(-0.5);
    for (let i = 0; i < 60; i++) step(c, GAS, g, 1 / 60);   /* one second of gas */
    expect(c.speed).toBeGreaterThan(0);
  });

  it("the whole car stays inside the barriers on a ramp and the highway", () => {
    for (const [node, kind] of [["ramp-n-entry", "ramp"], ["hw-s", "highway"]]) {
      const c = makeCar(g, node, 0);
      const e0 = g.edges.get(c.edge);
      c.heading = Math.atan2(e0.pts[1][0] - e0.pts[0][0], -(e0.pts[1][2] - e0.pts[0][2]));
      let worst = 0;
      for (let i = 0; i < 300; i++) {
        step(c, { steer: 1, gas: 1 }, g, 1 / 60);
        const n = nearestEdge(g, c.x, c.z, c.level, c.y);
        if (n.edge.kind === kind) worst = Math.max(worst, n.dist);
      }
      const half = { ramp: 4.2, highway: 8 }[kind];
      expect(worst).toBeLessThanOrEqual(half - 0.9);
    }
  });
});

describe("boost", () => {
  const run = (car, input, secs) => { for (let i = 0; i < secs * 60; i++) step(car, input, g, 1 / 60); };
  it("boost goes past the street top speed, then runs out", () => {
    const plain = makeCar(g, "main-1st", Math.PI / 2), fast = makeCar(g, "main-1st", Math.PI / 2);
    run(plain, { gas: 1 }, 2.5); run(fast, { gas: 1, boost: true }, 2.5);
    expect(mph(fast)).toBeGreaterThan(mph(plain) + 3);
    expect(fast.boostLeft).toBeLessThan(0.3);
    run(fast, { gas: 1, boost: true }, 2);
    expect(fast.boostLeft).toBe(0);
    expect(mph(fast)).toBeLessThanOrEqual(TUNE.maxMph * BOOST.top + 0.01);
  });
  it("the boost fills up again when not used", () => {
    const car = makeCar(g, "main-1st", Math.PI / 2);
    car.boostLeft = 0;
    run(car, {}, BOOST.refill + 0.1);
    expect(car.boostLeft).toBe(1);
  });
});

import { stationLayout } from "../games/ribbon-road/js/energy.js";
describe("driving into Gas & Charge", () => {
  /* a station on the south side of Main Street, east of main-w (Main Street runs east from x -200 at z 0) */
  const lot = { x: -155, z: 22.5, w: 26, d: 22, sz: 1 }, node = { x: -200, z: 0 };
  const L = stationLayout(lot, { x: -200, z: 0 }, 5.5);
  const front = nearestEdge(g, lot.x, 0, 0);
  const gl = { ...g, edges: g.edges, nodes: g.nodes, lots: [{ id: "t", station: {}, drive: L.drive, canopy: L.canopy, islands: L.islands, y: 0.15, edge: front.edge.id, t: front.t }] };
  /* heading Math.PI = south (+z) */
  const carAt = (x, z, heading) => { const c = makeCar(g, "main-1st", heading); c.x = x; c.z = z; c.y = 0; c.level = 0; c.speed = 0; return c; };
  it("drives off the street down a lane and under the canopy", () => {
    const c = carAt(lot.x, 0, Math.PI);
    for (let i = 0; i < 90; i++) step(c, { ...GAS, gas: 0.4 }, gl, 1 / 60);
    for (let i = 0; i < 240 && c.z < L.canopyZ; i++) step(c, { ...GAS, gas: 0.3 }, gl, 1 / 60);
    expect(c.z).toBeGreaterThan(L.canopy.z0);
    expect(c.lot).toBeTruthy();
    expect(c.edge).toBe(front.edge.id);
  });
  it("cannot drive through the shop or through a pump island", () => {
    const c = carAt(lot.x, 2, Math.PI);
    for (let i = 0; i < 600; i++) step(c, GAS, gl, 1 / 60);
    expect(c.z).toBeLessThanOrEqual(L.drive.z1 + 1e-6);
    const d = carAt(L.islands[1].x, 3, Math.PI);
    for (let i = 0; i < 600; i++) step(d, { ...GAS, gas: 0.5 }, gl, 1 / 60);
    expect(d.z).toBeLessThanOrEqual(L.islands[1].z0 - 1.1 + 1e-6);
  });
  it("without the driveway the curb keeps it on the street", () => {
    const c = carAt(lot.x, 0, Math.PI);
    for (let i = 0; i < 300; i++) step(c, { ...GAS, gas: 0.4 }, g, 1 / 60);
    expect(c.z).toBeLessThan(5);
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph } from "../games/ribbon-road/js/town.js";
import { shortestPath } from "../games/ribbon-road/js/route.js";
import { startErrand, planFuelStop, starsFor } from "../games/ribbon-road/js/errands.js";
import { RANGE, LOW, kindOf, makeTank, drain, fill, isLow, isEmpty, nearestStation, gaugeText } from "../games/ribbon-road/js/energy.js";

const town = JSON.parse(readFileSync("games/ribbon-road/data/town.json", "utf8"));
const errands = JSON.parse(readFileSync("games/ribbon-road/data/errands.json", "utf8")).errands;
const graph = buildGraph(town);

describe("Ribbon Road fuel and battery", () => {
  it("the Electric Fastback runs on a battery, the other cars on fuel", () => {
    expect(kindOf("fastback")).toBe("battery");
    for (const id of ["coupe", "hatch", "suv"]) expect(kindOf(id)).toBe("fuel");
  });
  it("a full tank lasts about 3 to 4 errands", () => {
    const avg = errands.reduce((a, e) => a + startErrand(graph, town, e).shortestMeters, 0) / errands.length;
    expect(RANGE / avg).toBeGreaterThanOrEqual(3);
    expect(RANGE / avg).toBeLessThanOrEqual(5);
  });
  it("drains with distance, never below empty; a saved level is kept, a bad one starts full", () => {
    const t = makeTank("coupe", 0.5);
    expect(t.level).toBe(0.5);
    drain(t, RANGE * 0.2); expect(t.level).toBeCloseTo(0.3, 5);
    drain(t, RANGE * 5); expect(t.level).toBe(0); expect(isEmpty(t)).toBe(true);
    expect(makeTank("coupe", "x").level).toBe(1);
    expect(makeTank("coupe", 7).level).toBe(1);
  });
  it("low under a quarter", () => {
    const t = makeTank("coupe", LOW + 0.01); expect(isLow(t)).toBe(false);
    drain(t, RANGE * 0.02); expect(isLow(t)).toBe(true);
  });
  it("fills over time; a battery charges slower than a fuel tank fills", () => {
    const f = makeTank("coupe", 0), b = makeTank("fastback", 0);
    fill(f, 1); fill(b, 1);
    expect(f.level).toBeGreaterThan(b.level);
    expect(b.level).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) { fill(f, 0.5); fill(b, 0.5); }
    expect(f.level).toBe(1); expect(b.level).toBe(1);
  });
  it("gauge words: percent for a battery, a fraction of a tank for fuel", () => {
    expect(gaugeText(makeTank("fastback", 0.62))).toBe("62%");
    expect(gaugeText(makeTank("coupe", 1))).toBe("F");
    expect(gaugeText(makeTank("coupe", 0))).toBe("E");
    expect(gaugeText(makeTank("coupe", 0.5))).toBe("1/2");
  });
  it("Gas & Charge stations sit on road corners, and every corner can reach one in under a mile", () => {
    expect(town.stations.length).toBeGreaterThanOrEqual(2);
    for (const s of town.stations) expect(graph.nodes.get(s.node), s.id).toBeTruthy();
    for (const [id, n] of graph.nodes) {
      if (n.y > 1) continue;
      const best = nearestStation(graph, town, id);
      expect(best, id).toBeTruthy();
      expect(best.meters, id).toBeLessThan(1609);
    }
  });
  it("a fuel stop on an errand adds its roads to the plan and does not cost the short-way star", () => {
    const e = errands.find((x) => x.id === "s3-park"), run = startErrand(graph, town, e);
    const st = nearestStation(graph, town, e.start);
    const extra = planFuelStop(run, graph, e.start, st.node);
    expect(extra).toBeGreaterThanOrEqual(0);
    const via = shortestPath(graph, e.start, st.node), back = shortestPath(graph, st.node, run.stopNodes[0]);
    for (const x of [...via.edges, ...back.edges]) expect(run.plan.has(x.road)).toBe(true);
    run.meters = via.meters + back.meters;
    expect(starsFor(run)).toBe(3);
  });
});

import { stationLayout, inRect } from "../games/ribbon-road/js/energy.js";

describe("Gas & Charge you drive into", () => {
  const lot = { x: -175.5, z: 22.5, w: 26, d: 22, sz: 1 }, node = { x: -200, z: 0 };
  const L = stationLayout(lot, node, 5.5);
  it("lays out a driveway from the street to the shop, a canopy and four islands with lanes between", () => {
    expect(L.drive.z0).toBe(0);                       /* starts in the middle of the street */
    expect(L.drive.z1).toBeCloseTo(lot.z + 4 - 1.5);  /* stops short of the shop */
    expect(L.islands.map((i) => i.kind)).toEqual(["fuel", "fuel", "charge", "charge"]);
    expect(inRect(L.canopy, lot.x, L.canopyZ)).toBe(true);
    const gaps = L.islands.slice(1).map((r, i) => r.x0 - L.islands[i].x1);
    for (const gap of gaps) expect(gap).toBeGreaterThan(4.5);   /* room for a car in each lane */
  });
  it("mirrors to the other side of the street", () => {
    const M = stationLayout({ ...lot, z: -22.5, sz: -1 }, node, 5.5);
    expect(M.drive.z1).toBe(0);
    expect(M.canopyZ).toBeCloseTo(-20.5);
  });
});

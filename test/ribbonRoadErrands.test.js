// Ribbon Road errands: wrong turns, stars, hints, reroutes, stops in order, races unlocking (plan Task 6).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph, nearestEdge } from "../games/ribbon-road/js/town.js";
import { shortestPath } from "../games/ribbon-road/js/route.js";
import { startErrand, tick, useHint, starsFor, unlocked, totalStars, recordStars } from "../games/ribbon-road/js/errands.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const graph = buildGraph(town);
const nodeOf = (lm) => town.landmarks.find((l) => l.id === lm).node;

/* a car that follows a list of points, its road found the way the game finds it */
function driveAlong(run, pts, step = 4) {
  const events = [];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / step));
    for (let k = 1; k <= n; k++) {
      const x = a[0] + (b[0] - a[0]) * (k / n), y = a[1] + (b[1] - a[1]) * (k / n), z = a[2] + (b[2] - a[2]) * (k / n);
      const near = nearestEdge(graph, x, z, y > 3.5 ? 1 : 0, y);
      events.push(...tick(run, { x, y, z, edge: near.edge.id, t: near.t }, graph));
    }
  }
  return events;
}
const pathPts = (from, to) => shortestPath(graph, from, to).edges.flatMap((e, i) => (i ? e.pts.slice(1) : e.pts));

const ONE = { id: "t1", step: 1, title: "Library books", say: "Take the books back to the Library.", stops: ["library"], start: "main-1st", help: "line" };

describe("errands", () => {
  it("stars: perfect run gets 3", () => {
    const run = startErrand(graph, town, ONE);
    const ev = driveAlong(run, pathPts(ONE.start, nodeOf("library")));
    expect(ev.some((e) => e.type === "done")).toBe(true);
    expect(starsFor(run)).toBe(3);
  });

  it("wrong turn costs star 2", () => {
    const run = startErrand(graph, town, { ...ONE, step: 3, help: "turns" });
    /* go the wrong way first: down Main Street to 3rd, then to the library */
    const away = pathPts("main-1st", "main-3rd"), back = pathPts("main-3rd", nodeOf("library"));
    const ev = driveAlong(run, [...away, ...back.slice(1)]);
    expect(ev.some((e) => e.type === "wrong-turn")).toBe(true);
    expect(ev.some((e) => e.type === "done")).toBe(true);
    expect(run.wrongTurns).toBeGreaterThan(0);
    expect(starsFor(run)).toBe(1);
  });

  it("u-turn on the route is not a wrong turn", () => {
    const run = startErrand(graph, town, ONE);
    const p = pathPts(ONE.start, nodeOf("library"));
    /* drive a little way, turn round, come back to the start, then drive it again */
    const bit = p.slice(0, 4);
    driveAlong(run, [...bit, ...bit.slice().reverse(), ...p.slice(1)]);
    expect(run.wrongTurns).toBe(0);
  });

  it("long way round loses star 3", () => {
    const run = startErrand(graph, town, ONE);
    run.meters = run.shortestMeters * 0.3;   /* as if it had already driven 30% extra (arriving counts 16 m before the corner) */
    driveAlong(run, pathPts(ONE.start, nodeOf("library")));
    expect(run.meters).toBeGreaterThan(run.shortestMeters * 1.15);
    expect(starsFor(run)).toBe(2);
  });

  it("hint caps at 2 even on a perfect run", () => {
    const run = startErrand(graph, town, { ...ONE, step: 4, help: "map" });
    useHint(run);
    expect(run.hinted).toBe(true);
    expect(run.help).toBe("line");
    driveAlong(run, pathPts(ONE.start, nodeOf("library")));
    expect(starsFor(run)).toBe(2);
  });

  it("reroute only in steps 1 and 2", () => {
    const away = pathPts("main-1st", "main-3rd");
    const r1 = startErrand(graph, town, ONE);
    const e1 = driveAlong(r1, away);
    expect(e1.some((e) => e.type === "wrong-turn")).toBe(true);
    expect(e1.some((e) => e.type === "reroute")).toBe(true);
    const r3 = startErrand(graph, town, { ...ONE, step: 3, help: "turns" });
    const e3 = driveAlong(r3, away);
    expect(e3.some((e) => e.type === "wrong-turn")).toBe(true);
    expect(e3.some((e) => e.type === "reroute")).toBe(false);
  });

  it("step 7 counts no wrong turns: any road is fine", () => {
    const run = startErrand(graph, town, { ...ONE, step: 7, help: "none" });
    driveAlong(run, [...pathPts("main-1st", "main-3rd"), ...pathPts("main-3rd", nodeOf("library")).slice(1)]);
    expect(run.wrongTurns).toBe(0);
  });

  it("multi-stop errand needs the stops in order", () => {
    const two = { ...ONE, id: "t2", stops: ["grocery", "library"] };
    const run = startErrand(graph, town, two);
    /* straight to the library first: not done, the grocery comes first */
    const ev1 = driveAlong(run, pathPts(two.start, nodeOf("library")));
    expect(ev1.some((e) => e.type === "done")).toBe(false);
    expect(ev1.some((e) => e.type === "stop-reached")).toBe(false);
    const ev2 = driveAlong(run, [...pathPts(nodeOf("library"), nodeOf("grocery")), ...pathPts(nodeOf("grocery"), nodeOf("library")).slice(1)]);
    const kinds = ev2.filter((e) => e.type === "stop-reached" || e.type === "done").map((e) => e.type + ":" + (e.stop || ""));
    expect(kinds).toEqual(["stop-reached:grocery", "stop-reached:library", "done:"]);
  });

  it("race 1 unlocks after step 2 whatever the stars", () => {
    const race = { id: "race-1", unlockAfterStep: 2 };
    const errands = [{ id: "a", step: 1 }, { id: "b", step: 1 }, { id: "c", step: 2 }, { id: "d", step: 2 }];
    expect(unlocked({ best: { a: 3, b: 1, c: 1 } }, race, errands)).toBe(false);
    expect(unlocked({ best: { a: 1, b: 1, c: 1, d: 1 } }, race, errands)).toBe(true);
  });

  it("best stars are kept per errand and add up", () => {
    let p = recordStars({}, "a", 2);
    p = recordStars(p, "a", 1);
    p = recordStars(p, "b", 3);
    expect(p.best).toEqual({ a: 2, b: 3 });
    expect(totalStars(p)).toBe(5);
  });

  it("the slice errand in errands.json can be finished", () => {
    const data = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/errands.json", import.meta.url), "utf8"));
    expect(data.errands.length).toBeGreaterThan(0);
    for (const e of data.errands) {
      expect(graph.nodes.has(e.start)).toBe(true);
      for (const s of e.stops) expect(town.landmarks.some((l) => l.id === s)).toBe(true);
      const run = startErrand(graph, town, e);
      expect(run.shortestMeters).toBeGreaterThan(0.2 * 1609.34);   /* plan: 0.2 to 1.5 mi */
      expect(run.shortestMeters).toBeLessThan(1.5 * 1609.34);
    }
  });
});

describe("all the errands (plan Task 7)", () => {
  const data = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/errands.json", import.meta.url), "utf8"));
  it("2 or 3 errands per step (scenic lookouts in steps 5 and 6), each with its step's help", () => {
    expect(data.errands.length).toBe(16);
    const HELP = { 1: "line", 2: "turns", 3: "map", 4: "compass", 5: "landmarks", 6: "overpass", 7: "none" };
    for (let st = 1; st <= 7; st++) {
      const list = data.errands.filter((e) => e.step === st);
      expect(list.length, "step " + st).toBeGreaterThanOrEqual(2); expect(list.length, "step " + st).toBeLessThanOrEqual(3);
      for (const e of list) expect(e.help).toBe(HELP[st]);
    }
    expect(new Set(data.errands.map((e) => e.id)).size).toBe(16);
  });
  it("every errand stop is reachable and its shortest route is 0.2 to 1.5 mi", () => {
    for (const e of data.errands) {
      const run = startErrand(graph, town, e);
      expect(run.shortestMeters, e.id).toBeGreaterThan(0.2 * 1609.34);
      expect(run.shortestMeters, e.id).toBeLessThan(1.5 * 1609.34);
    }
  });
  it("step 7 errands each take Ribbon Highway on one leg (owner 2026-12-26: use the bridge in the missions)", () => {
    for (const e of data.errands.filter((x) => x.step === 7)) {
      let at = e.start, over = false;
      for (const s of e.stops) { const p = shortestPath(graph, at, nodeOf(s)); over = over || p.edges.some((x) => x.level === 1); at = nodeOf(s); }
      expect(over, e.id).toBe(true);
    }
  });
  it("step 6 errands cross a bridge", () => {
    for (const e of data.errands.filter((x) => x.step === 6)) {
      const p = shortestPath(graph, e.start, nodeOf(e.stops[0]));
      expect(p.edges.some((x) => x.level === 1), e.id).toBe(true);
    }
  });
  it("multi-stop errands in steps 5 to 7, and a few at night", () => {
    for (const e of data.errands) if (e.stops.length > 1) expect(e.step).toBeGreaterThanOrEqual(5);
    expect(data.errands.filter((e) => e.stops.length > 1).length).toBeGreaterThanOrEqual(3);
    const night = data.errands.filter((e) => e.time === "night").length;
    expect(night).toBeGreaterThanOrEqual(2); expect(night).toBeLessThanOrEqual(4);
  });
});

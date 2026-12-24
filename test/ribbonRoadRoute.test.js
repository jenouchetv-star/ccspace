import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph } from "../games/ribbon-road/js/town.js";
import { shortestPath, toMiles, milesText, turnList, sayTurn, distanceAlong } from "../games/ribbon-road/js/route.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const g = buildGraph(town);

describe("Ribbon Road routes", () => {
  it("one-way ramp is not driven backwards", () => {
    const back = shortestPath(g, "hw-n", "ramp-n-entry");
    expect(back.edges.map((e) => e.road)).toEqual(["north-exit", "ridge-road"]);
    const on = shortestPath(g, "ramp-n-entry", "hw-n");
    expect(on.edges.map((e) => e.road)).toEqual(["north-entry"]);
  });

  it("route never turns at a bridge crossing", () => {
    const ids = [...g.nodes.keys()];
    for (const a of ids) for (const b of ids) {
      if (a === b) continue;
      const p = shortestPath(g, a, b);
      expect(p, a + " to " + b).toBeTruthy();
      for (let i = 1; i < p.edges.length; i++) {
        const x = p.edges[i - 1], y = p.edges[i];
        expect(x.to).toBe(y.from);
        const pair = [x.kind, y.kind].sort().join("+");
        expect(pair).not.toBe("highway+street");
      }
    }
  });

  it("turn list for the sample route", () => {
    const p = shortestPath(g, "ramp-n-exit", "oak-1st");
    expect(p.edges.map((e) => e.road)).toEqual(["ridge-road", "park-lane", "oak-a"]);
    expect(turnList(p).map(({ turn, onto, compass }) => ({ turn, onto, compass }))).toEqual([
      { turn: "start", onto: "Ridge Road", compass: "west" },
      { turn: "left", onto: "Park Lane", compass: "south" },
      { turn: "right", onto: "Chike Acre Road", compass: "west" },
    ]);
  });

  it("the same street is one step", () => {
    const p = shortestPath(g, "main-1st", "main-3rd");
    expect(turnList(p).map((s) => s.turn)).toEqual(["start"]);
  });

  it("ramps say take the ramp", () => {
    const p = shortestPath(g, "ramp-n-entry", "hw-s");
    const steps = turnList(p);
    expect(steps[0]).toMatchObject({ turn: "ramp-on", onto: "North Entrance" });
    expect(sayTurn(steps[0], "gps")).toBe("Take the North Entrance");
  });

  it("sayTurn words", () => {
    const step = { turn: "left", onto: "Oak Street", compass: "east" };
    expect(sayTurn(step, "gps")).toBe("Turn left on Oak Street");
    expect(sayTurn(step, "compass")).toBe("Head east on Oak Street");
    expect(sayTurn({ turn: "start", onto: "Main Street", compass: "north" }, "gps")).toBe("Head north on Main Street");
    expect(sayTurn({ turn: "straight", onto: "Elm Street", compass: "west" }, "gps")).toBe("Keep going straight onto Elm Street");
  });

  it("miles", () => {
    expect(toMiles(644)).toBe(0.4);
    expect(milesText(644)).toBe("0.4 mi");
    expect(toMiles(0)).toBe(0);
  });

  it("distance left along the route", () => {
    const p = shortestPath(g, "main-1st", "main-3rd");
    expect(distanceAlong(p, 100, 2)).toBeCloseTo(300, 0);
    expect(distanceAlong(p, 400, 0)).toBeCloseTo(0, 0);
  });

  it("no route to a missing node", () => {
    expect(shortestPath(g, "main-1st", "nowhere")).toBe(null);
  });
});

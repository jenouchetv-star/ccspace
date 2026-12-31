// Ribbon Road voice lines (plan Task 9): every turn any route can ask for has a recorded clip, errand and race lines.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { buildGraph } from "../games/ribbon-road/js/town.js";
import { shortestPath, turnList, routeFromCar } from "../games/ribbon-road/js/route.js";
import { makeCar } from "../games/ribbon-road/js/drive.js";
import { clipsFor, errandClip, raceClip, arriveClip, allLines, voiceWords, LINES } from "../games/ribbon-road/js/lines.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const data = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/errands.json", import.meta.url), "utf8"));
const graph = buildGraph(town);
const all = allLines(town, data.errands, data.races, graph);
const keys = new Set(all.map((l) => l.key));

describe("voice lines", () => {
  it("every clip a turn can ask for is in allLines", () => {
    const ids = [...graph.nodes.keys()];
    let n = 0;
    for (const a of ids) for (const b of ids) {
      if (a === b) continue;
      const p = shortestPath(graph, a, b); if (!p) continue;
      for (const st of turnList(p)) for (const w of ["gps", "compass"]) for (const k of clipsFor(st, w)) { expect(keys, k).toContain(k); n++; }
    }
    expect(n).toBeGreaterThan(1000);
  });
  it("routes from a car facing either way along any road are covered", () => {
    for (const e of graph.edges.values()) {
      if (e.pts.length < 2) continue;
      const mid = e.pts[Math.floor(e.pts.length / 2)];
      for (const turnBack of [0, Math.PI]) {
        const car = makeCar(graph, e.from, 0);
        Object.assign(car, { x: mid[0], y: mid[1], z: mid[2], level: e.level, heading: Math.atan2(e.pts[1][0] - e.pts[0][0], -(e.pts[1][2] - e.pts[0][2])) + turnBack });
        const r = routeFromCar(graph, car, "main-1st");
        if (!r) continue;
        for (const st of turnList({ edges: r.edges.filter((x) => x.pts.length > 1) })) for (const w of ["gps", "compass"]) for (const k of clipsFor(st, w)) expect(keys, k).toContain(k);
      }
    }
  });
  it("a whole direction is one clip, said the way the screen says it", () => {
    const st = { turn: "left", onto: "Chike Acre Road", compass: "east" };
    expect(clipsFor(st, "gps")).toEqual(["turn-left-on-chike-acre-road"]);
    expect(clipsFor(st, "compass")).toEqual(["head-east-on-chike-acre-road"]);
    expect(all.find((l) => l.key === "turn-left-on-chike-acre-road").text).toBe("Turn left on Chike Acre Road.");
  });
  it("street names make one clip each", () => {
    const names = [...new Set([...graph.edges.values()].map((e) => e.name))];
    for (const name of names) expect(all.some((l) => l.text.includes(name)), name).toBe(true);
    expect(new Set(all.map((l) => l.key)).size).toBe(all.length);   /* no key twice */
  });
  it("errand lines are listed", () => {
    for (const e of data.errands) {
      const l = all.find((x) => x.key === errandClip(e));
      expect(l && l.text).toBe(e.say);
    }
    for (const r of data.races) expect(keys).not.toContain(raceClip(r));   /* the voice is only the GPS and the errands (owner 2026-12-31) */
    for (const lm of town.landmarks) expect(keys).toContain(arriveClip(lm.id));
    for (const k of Object.keys(LINES)) expect(keys).toContain(k);
  });
  it("only the GPS steps and races with the line speak turns", () => {
    expect(voiceWords("line")).toBe("gps"); expect(voiceWords("turns")).toBe("gps"); expect(voiceWords("compass")).toBe("compass");
    for (const h of ["map", "landmarks", "overpass", "none"]) expect(voiceWords(h)).toBe(null);
  });
  it("races say nothing but GPS turns (owner 2026-12-31)", () => {
    for (const k of ["go", "last-gate", "race-win", "race-done"]) expect(Object.keys(LINES)).not.toContain(k);
    const main = readFileSync(new URL("../games/ribbon-road/js/main.js", import.meta.url), "utf8");
    expect(main).not.toMatch(/voice\.say\(\[(raceClip|"go"|"last-gate"|ev\.place)/);
  });
  it("every line is recorded", () => {
    const missing = all.filter((l) => !existsSync(new URL("../assets/games/ribbon-road/voice/" + l.key + ".mp3", import.meta.url)));
    expect(missing.map((l) => l.key)).toEqual([]);
  });
});

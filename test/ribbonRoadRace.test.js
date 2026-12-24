// Ribbon Road races and traffic (plan Task 8): checkpoints in order, standings, places, the GPS line in race 3,
// slow town traffic that stops behind the player, soft bumps.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph } from "../games/ribbon-road/js/town.js";
import { makeCar } from "../games/ribbon-road/js/drive.js";
import { startRace, raceTick, standings, driveAlong, pathPoint, showsLine, cornerAhead, RIVAL_NAMES } from "../games/ribbon-road/js/race.js";
import { makeTraffic, trafficTick, softBump, TRAFFIC_MPS } from "../games/ribbon-road/js/traffic.js";
import { unlocked } from "../games/ribbon-road/js/errands.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const data = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/errands.json", import.meta.url), "utf8"));
const graph = buildGraph(town);
const RACES = data.races;
const carAt = (node) => makeCar(graph, node, 0);
const put = (car, node) => { const n = graph.nodes.get(node); car.x = n.x; car.y = n.y; car.z = n.z; };

describe("race data", () => {
  it("has 3 races that open after steps 2, 4 and 6", () => {
    expect(RACES.map((r) => r.unlockAfterStep)).toEqual([2, 4, 6]);
    for (const r of RACES) {
      expect(r.rivals).toBeGreaterThanOrEqual(3); expect(r.rivals).toBeLessThanOrEqual(5);
      expect(graph.nodes.has(r.start)).toBe(true);
      for (const c of r.checkpoints) expect(graph.nodes.has(c)).toBe(true);
    }
  });
  it("race 1 opens when the step 1 and 2 errands are done, whatever the stars", () => {
    const best = Object.fromEntries(data.errands.filter((e) => e.step <= 2).map((e) => [e.id, 1]));
    expect(unlocked({ best }, RACES[0], data.errands)).toBe(true);
    expect(unlocked({ best }, RACES[1], data.errands)).toBe(false);
  });
});

describe("the racing line", () => {
  it("runs from the start through every checkpoint in order", () => {
    const run = startRace(graph, RACES[0], carAt(RACES[0].start));
    expect(run.checkpoints.map((c) => c.node)).toEqual(RACES[0].checkpoints);
    const s = run.checkpoints.map((c) => c.s);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]);
    expect(s[s.length - 1]).toBeCloseTo(run.path.length, 3);
  });
  it("driveAlong moves by speed times time and stops at the end", () => {
    const run = startRace(graph, RACES[0], carAt(RACES[0].start));
    expect(driveAlong(run.path, 10, 20, 0.5)).toBeCloseTo(20, 6);
    expect(driveAlong(run.path, run.path.length - 1, 30, 1)).toBe(run.path.length);
  });
  it("a lane is to the right of the way the line goes", () => {
    const run = startRace(graph, RACES[0], carAt(RACES[0].start));
    const mid = pathPoint(run.path, 30, 0), right = pathPoint(run.path, 30, 2);
    const fx = Math.sin(mid.heading), fz = -Math.cos(mid.heading);
    /* right of forward: cross product y component negative in this frame (x east, z south) */
    const rx = right.x - mid.x, rz = right.z - mid.z;
    expect(Math.hypot(rx, rz)).toBeCloseTo(2, 3);
    expect(fx * rz - fz * rx).toBeGreaterThan(0);
  });
});

describe("standings", () => {
  it("standings order by checkpoints then distance", () => {
    const run = startRace(graph, RACES[0], carAt(RACES[0].start));
    const [a, b, c] = run.rivals;
    a.next = 2; b.next = 1; c.next = 2;
    const cp2 = run.checkpoints[2];
    a.x = cp2.x + 80; a.z = cp2.z; c.x = cp2.x + 20; c.z = cp2.z;   /* c is closer to its next checkpoint than a */
    run.player.next = 0;
    const order = standings(run, run.playerCar).map((r) => r.name);
    expect(order).toEqual([c.name, a.name, b.name, "You"]);
    expect(standings(run, run.playerCar).map((r) => r.place)).toEqual([1, 2, 3, 4]);
  });
  it("rivals have ordinary first names", () => {
    const run = startRace(graph, RACES[2], carAt(RACES[2].start));
    expect(run.rivals.length).toBe(RACES[2].rivals);
    for (const r of run.rivals) expect(RIVAL_NAMES).toContain(r.name);
  });
});

describe("racing", () => {
  it("rival that skips nothing finishes all checkpoints in order", () => {
    const player = carAt(RACES[0].start);
    const run = startRace(graph, RACES[0], player);
    run.countdown = 0;
    const seen = [];
    for (let i = 0; i < 20 * 60 * 3 && !run.rivals[0].finished; i++) {
      const before = run.rivals[0].next;
      raceTick(run, player, 1 / 20);
      if (run.rivals[0].next !== before) seen.push(run.rivals[0].next);
    }
    expect(run.rivals[0].finished).toBe(true);
    expect(seen).toEqual(RACES[0].checkpoints.map((_, i) => i + 1));
  });
  it("rivals wait for the countdown", () => {
    const player = carAt(RACES[0].start);
    const run = startRace(graph, RACES[0], player);
    const s0 = run.rivals.map((r) => r.s);
    raceTick(run, player, 0.5);
    expect(run.rivals.map((r) => r.s)).toEqual(s0);
    expect(run.countdown).toBeGreaterThan(0);
  });
  it("player finishing first gets place 1", () => {
    const player = carAt(RACES[0].start);
    const run = startRace(graph, RACES[0], player);
    run.countdown = 0;
    const events = [];
    for (const node of RACES[0].checkpoints) { put(player, node); events.push(...raceTick(run, player, 1 / 60)); }
    expect(events.filter((e) => e.type === "checkpoint").map((e) => e.n)).toEqual(RACES[0].checkpoints.slice(0, -1).map((_, i) => i + 1));
    expect(events.find((e) => e.type === "finish")).toEqual({ type: "finish", place: 1 });
    expect(run.done).toBe(true);
  });
  it("a checkpoint out of order does not count", () => {
    const player = carAt(RACES[1].start);
    const run = startRace(graph, RACES[1], player);
    run.countdown = 0;
    put(player, RACES[1].checkpoints[1]);
    expect(raceTick(run, player, 1 / 60)).toEqual([]);
    expect(run.player.next).toBe(0);
  });
  it("finishing after two rivals is third place", () => {
    const player = carAt(RACES[0].start);
    const run = startRace(graph, RACES[0], player);
    run.countdown = 0;
    run.rivals[0].finished = true; run.rivals[1].finished = true; run.order.push(run.rivals[0].name, run.rivals[1].name);
    let fin = null;
    for (const node of RACES[0].checkpoints) { put(player, node); fin = raceTick(run, player, 1 / 60).find((e) => e.type === "finish") || fin; }
    expect(fin.place).toBe(3);
  });
  it("a clean fast drive can beat every rival", () => {
    const player = carAt(RACES[0].start);
    const run = startRace(graph, RACES[0], player);
    run.countdown = 0;
    /* a player going 40 mph along the line, slowing to 20 mph near corners like the rivals do */
    let s = 0, place = null;
    for (let i = 0; i < 20 * 600 && !place; i++) {
      s = driveAlong(run.path, s, 40 * 0.44704 * (cornerAhead(run.path, s) ? 0.55 : 1), 1 / 20);
      const p = pathPoint(run.path, s, 0); player.x = p.x; player.y = p.y; player.z = p.z;
      const f = raceTick(run, player, 1 / 20).find((e) => e.type === "finish");
      if (f) place = f.place;
    }
    expect(place).toBe(1);
  });
  it("race 3 hides the GPS line", () => {
    expect(showsLine(RACES[2], false)).toBe(false);
    expect(showsLine(RACES[2], true)).toBe(false);
    expect(showsLine(RACES[0], false)).toBe(true);
  });
});

describe("town traffic", () => {
  const rng = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  it("puts slow cars on streets only, apart from each other and from the player", () => {
    const player = carAt("main-1st");
    const list = makeTraffic(graph, 8, rng, player);
    expect(list.length).toBe(8);
    for (const c of list) {
      expect(graph.edges.get(c.edge).kind).toBe("street");
      expect(Math.hypot(c.x - player.x, c.z - player.z)).toBeGreaterThan(60);
    }
  });
  it("drives about 25 mph and keeps to the streets", () => {
    const player = carAt("main-1st");
    const list = makeTraffic(graph, 8, rng, player);
    player.x = 9999; player.z = 9999;
    for (let i = 0; i < 20 * 30; i++) trafficTick(list, graph, player, 1 / 20, rng);
    for (const c of list) {
      expect(graph.edges.get(c.edge).kind).toBe("street");
      expect(c.speed).toBeLessThanOrEqual(TRAFFIC_MPS + 1e-6);
    }
    expect(Math.max(...list.map((c) => c.speed))).toBeGreaterThan(TRAFFIC_MPS * 0.9);
  });
  it("stops behind the player instead of hitting", () => {
    const player = carAt("main-1st");
    const list = makeTraffic(graph, 1, rng, player);
    const c = list[0];
    for (let i = 0; i < 40; i++) trafficTick(list, graph, { x: 9999, y: 0, z: 9999 }, 1 / 20, rng);
    /* park the player 12 m ahead in its lane */
    const ahead = { x: c.x + Math.sin(c.heading) * 12, y: c.y, z: c.z - Math.cos(c.heading) * 12 };
    for (let i = 0; i < 20 * 3; i++) trafficTick(list, graph, ahead, 1 / 20, rng);
    expect(c.speed).toBeLessThan(0.3);
    expect(Math.hypot(ahead.x - c.x, ahead.z - c.z)).toBeGreaterThan(4);
  });
  it("touching a car is a soft bump: pushed apart and slowed once", () => {
    const player = carAt("main-1st"); player.speed = 15;
    const other = { x: player.x + 1, y: player.y, z: player.z };
    softBump(player, [other]);
    expect(Math.hypot(player.x - other.x, player.z - other.z)).toBeGreaterThanOrEqual(3.2 - 1e-6);
    expect(player.speed).toBeCloseTo(9, 6);
    other.x = player.x + 1; other.z = player.z;
    softBump(player, [other]);
    expect(player.speed).toBeCloseTo(9, 6);   /* still touching: no second slow-down */
  });
});

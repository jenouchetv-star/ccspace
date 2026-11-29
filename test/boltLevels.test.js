// Bolt's Obstacle Course: every level must be a real challenge (owner, 2026-11-30). The validator
// (scripts/bolt-solver.mjs) runs each route through the real rules and searches every way to finish; this test fails
// the build if a level is unsolvable, can be finished with 1 or 2 abilities, has fewer than 2 routes with different
// costs, has no tempting wrong solution, has no limit forcing a choice, or repeats another level's layout or pattern.
import { describe, it, expect } from "vitest";
import { LEVELS, validate, runBlocks, batteryUsed, solve } from "../scripts/bolt-solver.mjs";

const cost = (lv, blocks) => { const r = runBlocks(lv, blocks); return { won: r.state === "won", blocks: blocks.length, battery: batteryUsed(lv, r), r }; };
const threeStars = (lv, c) => c.won && c.blocks <= lv.stars.maxBlocks && c.battery <= lv.stars.maxBattery;

describe("every level passes the validator", () => {
  for (const lv of LEVELS) {
    it(lv.id + " \"" + lv.title + "\"", () => { expect(validate(lv, LEVELS)).toEqual([]); });
  }
});

describe("routes, stars and the Expert challenge", () => {
  for (const lv of LEVELS) {
    it(lv.id + ": the smart route earns 3 stars and Expert; the other route finishes with fewer stars", () => {
      const smart = cost(lv, lv.routes[0].blocks), other = cost(lv, lv.routes[1].blocks);
      expect(smart.won && other.won).toBe(true);
      expect(threeStars(lv, smart)).toBe(true);
      expect(threeStars(lv, other)).toBe(false);
      expect(smart.blocks <= lv.expert.maxBlocks && smart.battery <= lv.expert.maxBattery).toBe(true);
      expect(lv.expert.maxBlocks).toBeLessThanOrEqual(lv.stars.maxBlocks);
      expect(lv.sampleProgram.main.map(({ id, ...b }) => b)).toEqual(lv.routes[0].blocks);   // hint 3 plays the smart route
    });
    it(lv.id + ": the tempting wrong solution fails with a friendly message on the block that broke", () => {
      const r = runBlocks(lv, lv.trap.blocks);
      expect(r.state).not.toBe("won");
      expect(r.error && r.error.blockId).toMatch(/^b\d+$/);
      expect(r.error.message).toMatch(/^[A-Z].*[.!?]$/);
      expect(r.error.message).not.toMatch(/—/);   // no em dashes in copy
      expect(lv.trap.why.length).toBeGreaterThan(10);
    });
  }
});

describe("difficulty", () => {
  it("early levels: 3 or 4 abilities, 7 to 15 blocks, a limited battery", () => {
    for (const lv of LEVELS) {
      const best = solve(lv);
      expect(new Set(lv.routes[0].blocks.map((b) => b.type)).size, lv.id).toBeGreaterThanOrEqual(3);
      expect(best.blocks.length, lv.id).toBeGreaterThanOrEqual(7);
      expect(best.blocks.length, lv.id).toBeLessThanOrEqual(15);
      expect(lv.start.battery, lv.id).toBeLessThan(10);
    }
  });
  it("hints: 1 names the idea, 2 is a partial example (never the whole answer); 3 plays the solution", () => {
    for (const lv of LEVELS) {
      expect(lv.hints.length, lv.id).toBe(2);
      expect(lv.hints[1], lv.id).toMatch(/^Start like this: /);
      expect(lv.hints[1].split(",").length, lv.id).toBeLessThan(lv.sampleProgram.main.length);
    }
  });
});

describe("the validator catches a weak level", () => {
  const weak = { id: "weak", world: "sunny-meadow", grid: { width: 14, height: 8 }, start: { x: 1, y: 6, facing: "right", mode: "legs" },
    goal: { x: 5, y: 6 }, obstacles: [], pickups: [], allowedBlocks: ["walk", "jump", "fly"], maxSlots: 15, stars: { maxBlocks: 4, maxBattery: 0 },
    routes: [{ blocks: [{ type: "walk", dir: "right" }] }] };
  it("flags a walk-only finish, too few routes, no trap, no limit and no Expert challenge", () => {
    const p = validate(weak, [weak]).join("\n");
    expect(p).toMatch(/at least 2 routes/);
    expect(p).toMatch(/only walk/);
    expect(p).toMatch(/trap/);
    expect(p).toMatch(/no battery or block limit/);
    expect(p).toMatch(/expert/);
  });
  it("flags a copy of another level", () => {
    const copy = Object.assign({}, LEVELS[0], { id: "copy" });
    expect(validate(copy, [LEVELS[0], copy]).join("\n")).toMatch(/same layout as w1-l1/);
  });
});

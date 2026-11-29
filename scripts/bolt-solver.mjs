// Bolt's Obstacle Course level solver and validator (owner, 2026-11-30: "Add a level validator that runs each sample
// solution through the interpreter and fails the build if a level is unsolvable, can be finished with a trivial
// solution, has fewer than two valid routes, or repeats another level's layout").
//
// The solver searches every state Bolt can reach (breadth first, so the first win is the fewest blocks) with the real
// rules (assets/lib/boltCourse.js), using only the blocks a level offers, or any smaller set of them.
//   node scripts/bolt-solver.mjs            prints a report for every level
//   node scripts/bolt-solver.mjs w1-l3      prints one level
import { readFileSync } from "node:fs";

const root = {};
new Function("window", readFileSync(new URL("../assets/lib/boltCourse.js", import.meta.url), "utf8"))(root);
export const B = root.BoltCourse;
export const LEVELS = JSON.parse(readFileSync(new URL("../assets/games/bolt-course/levels.json", import.meta.url), "utf8")).levels;

/** The ability a block belongs to (Wheels and Legs are one ability: the mode switch). */
export const abilityOf = (b) => b.type;
/** Every block a level's palette can make (Fly up 1 to 5 are five choices of one block). */
export function choices(level, only) {
  const out = [];
  for (const t of level.allowedBlocks) {
    if (only && !only.includes(t)) continue;
    if (t === "fly") for (let f = 1; f <= 5; f++) out.push({ type: "fly", feet: f });
    else if (t === "mode") { out.push({ type: "mode", mode: "wheels" }); out.push({ type: "mode", mode: "legs" }); }
    else if (t === "ladder") out.push({ type: "ladder", dir: "up" });
    else out.push({ type: t, dir: "right" });
  }
  return out;
}
const keyOf = (w) => [w.x, w.y, w.mode, w.battery, w.facing, w.state, w.pickups.map((p) => (p.taken ? 1 : 0)).join("")].join("|");

/** Fewest-block solution using only `only` (or all the level's blocks), within maxBlocks. Returns { blocks } or null. */
export function solve(level, opts = {}) {
  const max = opts.maxBlocks || level.maxSlots || 15, moves = choices(level, opts.only);
  const start = new B.World(level), seen = new Set([keyOf(start)]);
  let frontier = [{ w: start, prog: [] }];
  for (let depth = 0; depth < max; depth++) {
    const next = [];
    for (const { w, prog } of frontier) for (const m of moves) {
      const c = w.clone(), r = B.perform(Object.assign({ id: "s" }, m), c);
      if (!r.ok) continue;
      const p = prog.concat([m]);
      if (c.atGoal() && (opts.maxBattery == null || (level.start.battery ?? 10) - c.battery <= opts.maxBattery)) return { blocks: p, battery: c.battery };
      const k = keyOf(c); if (seen.has(k)) continue; seen.add(k);
      next.push({ w: c, prog: p });
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return null;
}
/** Run a program (array of blocks) through the interpreter. */
export function runBlocks(level, blocks) {
  return B.runAll(level, { main: blocks.map((b, i) => Object.assign({ id: "b" + i }, b)), myBlocks: {} });
}
export const batteryUsed = (level, r) => (level.start.battery ?? 10) - r.world.battery;
/** A level's layout, for spotting duplicates. */
export const layoutKey = (l) => JSON.stringify([l.world, l.start.x, l.start.y, l.goal, [...l.obstacles].map((o) => JSON.stringify(o)).sort()]);
/** A route's pattern: the order of abilities, with repeats squeezed (walk walk jump -> walk jump). */
export const patternOf = (blocks) => blocks.map((b) => b.type === "mode" ? "mode:" + b.mode : b.type).filter((t, i, a) => t !== a[i - 1]).join(">");

/** Check one level against the owner's bar. Returns a list of problems (empty = passes). */
export function validate(level, all) {
  const problems = [];
  const routes = level.routes || [];
  if (routes.length < 2) problems.push("needs at least 2 routes");
  const costs = [];
  for (const [i, route] of routes.entries()) {
    const r = runBlocks(level, route.blocks);
    if (r.state !== "won") problems.push("route " + (i + 1) + " doesn't win: " + (r.error ? r.error.message : "stops short"));
    if (route.blocks.length > level.maxSlots) problems.push("route " + (i + 1) + " uses more than " + level.maxSlots + " blocks");
    costs.push(route.blocks.length + "/" + batteryUsed(level, r));
    const kinds = new Set(route.blocks.map(abilityOf));
    if (kinds.size < 3) problems.push("route " + (i + 1) + " uses only " + kinds.size + " abilities");
  }
  if (new Set(costs).size < routes.length) problems.push("routes cost the same (blocks/battery): " + costs.join(", "));
  /* no trivial solution: no win with any 1 or 2 of the abilities */
  const kinds = [...new Set(level.allowedBlocks)];
  for (let a = 0; a < kinds.length; a++) for (let b = a; b < kinds.length; b++) {
    const only = [...new Set([kinds[a], kinds[b]])], s = solve(level, { only });
    if (s) problems.push("can be finished with only " + only.join(" + ") + " (" + s.blocks.length + " blocks)");
  }
  /* the tempting wrong solution must really fail */
  /* routes and the trap use only this level's blocks (a trap with a block the level doesn't offer isn't tempting) */
  for (const [name, blocks] of [...routes.map((r, i) => ["route " + (i + 1), r.blocks]), ["the trap", level.trap ? level.trap.blocks : []]])
    for (const b of blocks) if (!level.allowedBlocks.includes(b.type)) problems.push(name + " uses " + b.type + ", which this level doesn't offer");
  if (!level.trap) problems.push("needs a tempting wrong solution (trap)");
  else if (runBlocks(level, level.trap.blocks).state === "won") problems.push("the trap wins");
  /* a limit that forces a choice: a battery below full, or few spare blocks */
  const best = solve(level);
  if (!best) problems.push("unsolvable within " + level.maxSlots + " blocks");
  else {
    if ((level.start.battery ?? 10) >= 10 && level.maxSlots > best.blocks.length + 4) problems.push("no battery or block limit forces a choice");
    if (level.stars.maxBlocks < best.blocks.length) problems.push("3 stars need fewer blocks (" + level.stars.maxBlocks + ") than the best solution (" + best.blocks.length + ")");
  }
  /* the expert challenge is possible */
  if (!level.expert) problems.push("needs an expert challenge");
  else if (!solve(level, { maxBlocks: level.expert.maxBlocks, maxBattery: level.expert.maxBattery })) problems.push("the expert challenge can't be done");
  /* unique layout and solution pattern */
  for (const o of all || []) if (o !== level) {
    if (layoutKey(o) === layoutKey(level)) problems.push("same layout as " + o.id);
    if (o.routes && routes.length && patternOf(o.routes[0].blocks) === patternOf(routes[0].blocks)) problems.push("same solution pattern as " + o.id);
  }
  return problems;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("scripts/bolt-solver.mjs")) {
  const only = process.argv[2];
  for (const l of LEVELS) {
    if (only && l.id !== only) continue;
    const best = solve(l);
    console.log(l.id, l.title, "| best", best ? best.blocks.length + " blocks, " + patternOf(best.blocks) + ", battery left " + best.battery : "UNSOLVABLE");
    for (const p of validate(l, LEVELS)) console.log("   -", p);
  }
}

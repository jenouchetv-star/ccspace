// Bolt's Obstacle Course, the game file (supabase/private-games/bolt-course.html): its copies of the rules and levels
// stay in step with the tested sources, every narrator line has its recorded clip, and the report gets an honest
// Technology answer for each finished run.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { build, logicCopy } from "../scripts/bolt-course-build.mjs";
import { LINES, lineKey, GAME } from "../scripts/bolt-course-lines.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const html = read("supabase/private-games/bolt-course.html");
const root = {};
new Function("window", logicCopy())(root);
const B = root.BoltCourse;

describe("the game file", () => {
  it("carries fresh copies of boltCourse.js and levels.json (run node scripts/bolt-course-build.mjs)", () => {
    expect(build(html)).toBe(html);
  });
  it("opens Level 1 first and loads its art and voice from the site", () => {
    expect(GAME.LEVELS[0].id).toBe("w1-l1");
    expect(GAME.OPEN[0]).toBe("w1-l1");
    expect(html).toContain('"/assets/games/bolt-course/art/"');
    expect(html).toContain('"/assets/games/bolt-course/voice/"');
  });
  it("every art file the manifest names is there", () => {
    const man = JSON.parse(read("assets/games/bolt-course/art/manifest.json"));
    const files = [man.worlds["sunny-meadow"].backdrop, ...Object.values(man.worlds["sunny-meadow"].pieces).map((p) => p.file),
      ...Object.values(man.fx).map((f) => f.file), ...Object.values(man.bolt).map((m) => m.file)];
    for (const f of files) expect(existsSync(new URL("../assets/games/bolt-course/art/" + f, import.meta.url)), f).toBe(true);
    for (const move of ["idle", "walk", "jump", "oops", "win"]) expect(man.bolt[move], move).toBeTruthy();
  });
});

describe("the narrator", () => {
  it("has a recorded clip for every line", () => {
    for (const text of LINES) expect(existsSync(new URL("../assets/games/bolt-course/voice/" + lineKey(text) + ".mp3", import.meta.url)), text).toBe(true);
  });
  it("knows every kid-friendly message the rules can give", () => {
    const src = logicCopy(), said = new Set(GAME.LOGIC_LINES);
    const calls = [...src.matchAll(/fail\("\w+",\s*([^\n]*?)\)(?:;|\))/g)].map((m) => m[1]);
    const literals = calls.flatMap((c) => [...c.matchAll(/"([^"]+)"/g)].map((m) => m[1])).filter((m) => / /.test(m));   /* messages, not mode names like "wheels" */
    for (const m of literals) expect(said.has(m), m).toBe(true);
    for (const m of [...src.matchAll(/KidFriendlyError\("\w+", null, "([^"]+)"\)/g)].map((x) => x[1])) expect(said.has(m), m).toBe(true);
    const l2 = GAME.LEVELS.find((l) => l.id === "w1-l2");
    for (const allowed of [["walk"], ["walk", "jump"], ["walk", "propeller"], ["walk", "jump", "propeller"]]) {
      const r = B.runAll(Object.assign({}, l2, { allowedBlocks: allowed }), { main: ["a", "b", "c"].map((id) => ({ id, type: "walk", dir: "right" })), myBlocks: {} });
      expect(said.has(r.error.message), r.error.message).toBe(true);
    }
  });
  it("uses no em dashes or emojis in anything it says", () => {
    for (const t of LINES) { expect(t).not.toMatch(/—/); expect(t).not.toMatch(/\p{Extended_Pictographic}/u); }
  });
});

describe("Level 1: Hello, Bolt!", () => {
  const l1 = GAME.LEVELS[0];
  const run = (n) => B.runAll(l1, { main: Array.from({ length: n }, (_, i) => ({ id: "b" + i, type: "walk", dir: "right" })), myBlocks: {} });
  it("five Walk blocks reach the flag for 3 stars", () => {
    const r = run(5);
    expect(r.state).toBe("won");
    expect(GAME.starsFor(l1, 5, r.world)).toBe(3);
  });
  it("too few or too many steps miss the flag, and nothing ends the game", () => {
    expect(run(4).state).toBe("failed");
    expect(run(4).error).toBe(null);
    expect(run(6).state).toBe("failed");
    expect(run(6).world.x).toBeGreaterThan(l1.goal.x);
  });
  it("the report gets a Technology answer, with what the child tried when it missed", () => {
    const won = GAME.answerFor(l1, ["walk", "walk", "walk", "walk", "walk"], true, "k1");
    expect(won).toMatchObject({ game: "bolt-course", qid: "bc-w1-l1", subject: "technology", level: "k1", correct: true, skill: "Putting steps in order" });
    expect(won.given).toBeUndefined();
    const missed = GAME.answerFor(l1, ["walk", "walk"], false, "g23");
    expect(missed).toMatchObject({ correct: false, level: "g23", given: "Walk right, Walk right" });
    expect(GAME.answerFor(l1, [], false, "k1").given).toBe("No blocks");
  });
});

describe("Level 2: Hop the Crate", () => {
  const l2 = GAME.LEVELS.find((l) => l.id === "w1-l2");
  const prog = (types) => ({ main: types.map((type, i) => ({ id: "b" + i, type, dir: "right" })), myBlocks: {} });
  it("is open, right after Level 1, and teaches Jump", () => {
    expect(GAME.OPEN.slice(0, 2)).toEqual(["w1-l1", "w1-l2"]);
    expect(GAME.LEVELS[1]).toBe(l2);
    expect(l2.newAbility).toBe("jump");
    expect(GAME.BLOCKS.jump).toBeTruthy();
    expect(GAME.tryLine("jump")).toBe("Try it! Tap Jump, and watch Bolt.");
  });
  it("walk, walk, jump onto the crate, then walk off it and on to the flag: 3 stars", () => {
    const r = B.runAll(l2, prog(["walk", "walk", "jump", "walk", "walk", "walk"]));
    expect(r.state).toBe("won");
    expect(r.actions[2].at).toMatchObject({ x: 4, y: 4 });   // on top of the crate
    expect(r.actions[3].at).toMatchObject({ x: 5, y: 6 });   // walked off it and dropped (the game bounces this landing)
    expect(GAME.starsFor(l2, 6, r.world)).toBe(3);
  });
  it("walking into the crate says to jump, and never mentions flying", () => {
    const r = B.runAll(l2, prog(["walk", "walk", "walk"]));
    expect(r.error.message).toBe("Something's in my way! Can I jump over it?");
  });
  it("extra blocks still finish, with 2 stars", () => {
    const r = B.runAll(l2, prog(["walk", "walk", "jump", "walk", "walk", "walk"]));
    expect(GAME.starsFor(l2, 7, r.world)).toBe(2);
  });
  it("the report calls it choosing the right move", () => {
    expect(GAME.answerFor(l2, ["walk"], false, "k1")).toMatchObject({ qid: "bc-w1-l2", subject: "technology", skill: "Choosing the right move", given: "Walk right" });
  });
});

describe("Level 3: Up, Up and Away!", () => {
  const l3 = GAME.LEVELS.find((l) => l.id === "w1-l3");
  const prog = (items) => ({ main: items.map((it, i) => Object.assign({ id: "b" + i, dir: "right" }, typeof it === "string" ? { type: it } : it)), myBlocks: {} });
  const W = "walk", fly = (feet) => ({ type: "fly", feet });
  it("is open, teaches Fly up (the propeller), and Fly up is a Power block with a number", () => {
    expect(GAME.OPEN).toContain("w1-l3");
    expect(GAME.LEVELS[2]).toBe(l3);
    expect(GAME.blockOf(l3.newAbility)).toBe("fly");
    expect(GAME.BLOCKS.fly).toMatchObject({ label: "Fly up", cat: "power", feet: true });
    expect(GAME.tryLine(l3.newAbility)).toBe("Try it! Tap Fly up, and watch Bolt.");
  });
  it("walk to the wall picking up the battery, Fly up 4, walk across the top and drop down to the flag: 3 stars", () => {
    const r = B.runAll(l3, prog([W, W, W, W, fly(4), W, W, W, W]));
    expect(r.state).toBe("won");
    expect(r.actions[4].at).toMatchObject({ x: 5, y: 2, battery: 6 });   // 4 feet up uses 4 battery
    expect(r.actions[5].at).toMatchObject({ x: 6, y: 2 });               // on top of the 4 foot wall
    expect(r.actions[6].at).toMatchObject({ x: 7, y: 6 });               // walked off and dropped
    expect(GAME.starsFor(l3, 9, r.world)).toBe(3);
  });
  it("flying too low bumps the wall; Fly up 2 is like a jump that isn't high enough", () => {
    expect(B.runAll(l3, prog([W, W, W, W, fly(2), W])).error.message).toBe("Something's in my way! Can I fly over it?");
  });
  it("a program that ends up in the air comes back down (no win, no crash)", () => {
    const r = B.runAll(l3, prog([W, fly(3)]));
    expect(r.state).toBe("failed");
    expect(r.error).toBe(null);
    expect(r.world.y).toBe(6);
  });
  it("the report says how high Bolt flew", () => {
    const a = GAME.answerFor(l3, [{ type: "walk" }, { type: "fly", feet: 2 }], false, "k1");
    expect(a.given).toBe("Walk right, Fly up 2");
    expect(a.answer).toBe("Walk right, Walk right, Walk right, Walk right, Fly up 4, Walk right, Walk right, Walk right, Walk right");
  });
});

describe("Level 4: Mind the Gap", () => {
  const l4 = GAME.LEVELS.find((l) => l.id === "w1-l4");
  const prog = (types) => ({ main: types.map((type, i) => ({ id: "b" + i, type, dir: "right" })), myBlocks: {} });
  it("is open, teaches Rocket burst, a Power block", () => {
    expect(GAME.OPEN).toContain("w1-l4");
    expect(GAME.LEVELS[3]).toBe(l4);
    expect(GAME.blockOf(l4.newAbility)).toBe("rocket");
    expect(GAME.BLOCKS.rocket).toMatchObject({ label: "Rocket burst", cat: "power" });
    expect(GAME.tryLine(l4.newAbility)).toBe("Try it! Tap Rocket burst, and watch Bolt.");
  });
  it("walk to the edge, rocket over the gap, walk on to the flag: 3 stars, 1 battery used", () => {
    const r = B.runAll(l4, prog(["walk", "walk", "walk", "rocket", "walk", "walk", "walk"]));
    expect(r.state).toBe("won");
    expect(r.actions[3].at).toMatchObject({ x: 5, y: 6, air: true, battery: 9 });   // over the gap, still in the air
    expect(r.actions[4].at).toMatchObject({ x: 6, y: 6 });                           // walked on to the far side
    expect(GAME.starsFor(l4, 7, r.world)).toBe(3);
  });
  it("walking into the gap: Bolt falls, and the message only suggests the rocket", () => {
    const r = B.runAll(l4, prog(["walk", "walk", "walk", "walk"]));
    expect(r.error.reason).toBe("fell");
    expect(r.error.message).toBe("Whoops, I fell! Try a rocket burst over the gap.");
    expect(GAME.LOGIC_LINES).toContain(r.error.message);
  });
  it("stopping in the air over the gap is a fall too (no crash)", () => {
    const r = B.runAll(l4, prog(["walk", "walk", "walk", "rocket"]));
    expect(r.actions.every((a) => a.ok)).toBe(true);
    expect(r.error.reason).toBe("fell");
  });
});

describe("Level 5: Roll Up the Ramp", () => {
  const l5 = GAME.LEVELS.find((l) => l.id === "w1-l5");
  const prog = (items) => ({ main: items.map((it, i) => Object.assign({ id: "b" + i, dir: "right" }, typeof it === "string" ? { type: it } : it)), myBlocks: {} });
  const W = "walk", wheels = { type: "mode", mode: "wheels" };
  it("is open in Crate Canyon and teaches Wheels; the palette shows Wheels and Legs for the mode block", () => {
    expect(GAME.OPEN).toContain("w1-l5");
    expect(l5.world).toBe("crate-canyon");
    expect(GAME.paletteKeys(l5)).toEqual(["walk", "wheels", "legs"]);
    expect(GAME.itemOf("wheels")).toEqual({ type: "mode", mode: "wheels" });
    expect(GAME.keyOf({ type: "mode", mode: "legs" })).toBe("legs");
    expect(GAME.tryLine(l5.newAbility)).toBe("Try it! Tap Wheels, and watch Bolt.");
  });
  it("Wheels on, then 8 walks: up the ramp one tile per walk and on to the flag, 3 stars", () => {
    const r = B.runAll(l5, prog([wheels, W, W, W, W, W, W, W, W]));
    expect(r.state).toBe("won");
    expect(r.actions.slice(3, 6).map((a) => [a.at.x, a.at.y])).toEqual([[4, 5], [5, 4], [6, 3]]);
    expect(GAME.starsFor(l5, 9, r.world)).toBe(3);
  });
  it("legs can't climb the ramp (owner: \"only roll up ramps\"): Bolt slips back and suggests Wheels", () => {
    const r = B.runAll(l5, prog(Array(8).fill(W)));
    expect(r.state).toBe("failed");
    expect(r.error.reason).toBe("ramp_legs");
    expect(r.error.message).toBe("My legs can't climb a ramp. Can I roll up it with Wheels?");
    expect(GAME.LOGIC_LINES).toContain(r.error.message);
    expect(r.actions[2].ok).toBe(false);   // the third walk is the one that meets the ramp
  });
  it("the level says so too", () => {
    expect(l5.intro.text).toBe("Bolt can't walk up a ramp. Put on Wheels, and Bolt rolls up it one tile for each Walk block.");
    expect(l5.hints[0]).toBe("Legs can't climb a ramp. Wheels can.");
  });
  it("the report says Wheels on", () => {
    expect(GAME.answerFor(l5, [{ type: "mode", mode: "wheels" }, { type: "walk" }], false, "k1").given).toBe("Wheels on, Walk right");
  });
});

describe("Level 6: Step by Step", () => {
  const l6 = GAME.LEVELS.find((l) => l.id === "w1-l6");
  const prog = (types) => ({ main: types.map((type, i) => ({ id: "b" + i, type, dir: "right" })), myBlocks: {} });
  it("is open in Gear Garage and teaches Climb stairs, a Move block", () => {
    expect(GAME.OPEN).toContain("w1-l6");
    expect(l6.world).toBe("gear-garage");
    expect(GAME.BLOCKS.stairs).toMatchObject({ label: "Climb stairs", cat: "move" });
    expect(GAME.tryLine(l6.newAbility)).toBe("Try it! Tap Climb stairs, and watch Bolt.");
  });
  it("walk twice, climb 3 stairs, walk across to the flag: 3 stars", () => {
    const r = B.runAll(l6, prog(["walk", "walk", "stairs", "stairs", "stairs", "walk", "walk", "walk"]));
    expect(r.state).toBe("won");
    expect(r.actions.slice(2, 5).map((a) => [a.at.x, a.at.y])).toEqual([[5, 5], [6, 4], [7, 3]]);
    expect(GAME.starsFor(l6, 8, r.world)).toBe(3);
  });
  it("walking into the stairs says to use Climb stairs; climbing with no stairs ahead says so", () => {
    expect(B.runAll(l6, prog(["walk", "walk", "walk"])).error.message).toBe("Stairs! Use the Climb stairs block.");
    expect(B.runAll(l6, prog(["stairs"])).error.message).toBe("There are no stairs here.");
  });
});

describe("Level 7: Ladder to the Shelf", () => {
  const l7 = GAME.LEVELS.find((l) => l.id === "w1-l7");
  const prog = (types) => ({ main: types.map((type, i) => ({ id: "b" + i, type, dir: type === "ladder" ? "up" : "right" })), myBlocks: {} });
  it("is open, the last Phase 1 level, and teaches Climb ladder, a Move block", () => {
    expect(GAME.OPEN.slice(0, 7)).toEqual(["w1-l1", "w1-l2", "w1-l3", "w1-l4", "w1-l5", "w1-l6", "w1-l7"]);
    expect(GAME.BLOCKS.ladder).toMatchObject({ label: "Climb ladder", cat: "move" });
    expect(GAME.tryLine(l7.newAbility)).toBe("Try it! Tap Climb ladder, and watch Bolt.");
  });
  it("walk 3, climb the ladder all the way up in one block, walk along the shelf: 3 stars", () => {
    const r = B.runAll(l7, prog(["walk", "walk", "walk", "ladder", "walk", "walk", "walk", "walk"]));
    expect(r.state).toBe("won");
    expect(r.actions[3].at).toMatchObject({ x: 6, y: 2 });   // at the top of the 4 ft ladder
    expect(GAME.starsFor(l7, 8, r.world)).toBe(3);
  });
  it("the game's own program items (dir right) climb up too", () => {
    const r = B.runAll(l7, { main: ["walk", "walk", "walk", "ladder"].map((type, i) => ({ id: "b" + i, type, dir: "right" })), myBlocks: {} });
    expect(r.actions[3].at).toMatchObject({ x: 6, y: 2 });
  });
  it("walking past the ladder into the shelf suggests the ladder; climbing with no ladder near says so", () => {
    expect(B.runAll(l7, prog(["walk", "walk", "walk", "walk", "walk"])).error.message).toBe("Something's in my way! Can I climb a ladder?");
    expect(B.runAll(l7, prog(["ladder"])).error.message).toBe("There's no ladder here.");
  });
});

describe("Level 8: Too Tall to Jump (Phase 2: choose the right move)", () => {
  const l8 = GAME.LEVELS.find((l) => l.id === "w2-l8");
  const prog = (items) => ({ main: items.map((it, i) => Object.assign({ id: "b" + i, dir: "right" }, typeof it === "string" ? { type: it } : it)), myBlocks: {} });
  const W = "walk", J = "jump", fly = (feet) => ({ type: "fly", feet });
  it("is open in Switch Factory with Walk, Jump and Fly up, and no new move", () => {
    expect(GAME.OPEN).toContain("w2-l8");
    expect(l8.world).toBe("switch-factory");
    expect(l8.newAbility).toBe(null);
    expect(GAME.paletteKeys(l8)).toEqual(["walk", "jump", "fly"]);
  });
  it("jump the crate, then Fly up 3 at the wall: 10 blocks, 3 stars, 3 battery used", () => {
    const r = B.runAll(l8, prog([W, J, W, W, W, fly(3), W, W, W, W]));
    expect(r.state).toBe("won");
    expect(r.world.battery).toBe(7);
    expect(GAME.starsFor(l8, 10, r.world)).toBe(3);
  });
  it("jumping at the 3 foot wall falls short, with Bolt's own reason", () => {
    expect(B.runAll(l8, prog([W, J, W, W, W, J])).error.message).toBe("My jump only goes 2 feet. What else can I try?");
  });
  it("flying over the crate works too, it just uses more battery", () => {
    const r = B.runAll(l8, prog([W, fly(2), W, W, W, W, fly(3), W, W, W, W]));
    expect(r.state).toBe("won");
    expect(r.world.battery).toBe(5);
  });
});

describe("Level 9: Roll, Then Climb (wheels for the ramp, legs for the stairs)", () => {
  const l9 = GAME.LEVELS.find((l) => l.id === "w2-l9");
  const prog = (items) => ({ main: items.map((it, i) => Object.assign({ id: "b" + i, dir: "right" }, typeof it === "string" ? { type: it } : it)), myBlocks: {} });
  const W = "walk", S = "stairs", wheels = { type: "mode", mode: "wheels" }, legs = { type: "mode", mode: "legs" };
  it("is open in Helper Hill with Walk, Wheels, Legs and Climb stairs", () => {
    expect(GAME.OPEN).toContain("w2-l9");
    expect(l9.world).toBe("helper-hill");
    expect(GAME.paletteKeys(l9)).toEqual(["walk", "wheels", "legs", "stairs"]);
  });
  it("Wheels on, roll up the ramp to the stairs, Legs on, climb 2, walk to the flag: 11 blocks, 3 stars", () => {
    const r = B.runAll(l9, prog([wheels, W, W, W, W, W, legs, S, S, W, W]));
    expect(r.state).toBe("won");
    expect(GAME.starsFor(l9, 11, r.world)).toBe(3);
  });
  it("on legs the ramp stops Bolt; on wheels the stairs do", () => {
    expect(B.runAll(l9, prog([W, W])).error.reason).toBe("ramp_legs");
    expect(B.runAll(l9, prog([wheels, W, W, W, W, W, W])).error.message).toBe("Wheels can't climb stairs. Switch to legs!");
    expect(B.runAll(l9, prog([wheels, W, W, W, W, W, S])).error.message).toBe("Wheels can't climb stairs. Switch to legs!");
  });
});

describe("every open level's world has what its course needs (a missing piece once blanked Gear Garage and Helper Hill)", () => {
  const man = JSON.parse(read("assets/games/bolt-course/art/manifest.json"));
  for (const id of GAME.OPEN) {
    const lv = GAME.LEVELS.find((l) => l.id === id);
    it(id + " in " + lv.world, () => {
      const P = man.worlds[lv.world].pieces, kinds = new Set(lv.obstacles.map((o) => o.type));
      expect(P["tile-grass"] || P["tile-top"], "a ground tile").toBeTruthy();
      const plateau = !!(P["tile-top"] && P["tile-fill"]);
      if (kinds.has("wall")) expect(plateau || !!P["wall-tall"], "walls").toBe(true);
      if (kinds.has("stairs")) expect(plateau || !!P["stairs"], "stairs").toBe(true);
      if (kinds.has("ladder")) expect(!!P["ladder"], "a ladder").toBe(true);
      if (kinds.has("ramp")) expect(!!(P["tile-fill"] || P["tile-dirt"]), "ramp fill").toBe(true);
    });
  }
  it("the drawing code looks pieces up safely (no direct P[name].file)", () => {
    expect(html).not.toMatch(/P\["[a-z-]+"\]\.file/);
  });
});

describe("Level 10: The Big Gap (two rocket bursts, or a jump plus one)", () => {
  const l10 = GAME.LEVELS.find((l) => l.id === "w2-l10");
  const prog = (types) => ({ main: types.map((type, i) => ({ id: "b" + i, type, dir: "right" })), myBlocks: {} });
  const W = "walk", J = "jump", R = "rocket";
  it("is open in Crate Canyon with Walk, Jump and Rocket burst, over a 2 foot gap", () => {
    expect(GAME.OPEN).toContain("w2-l10");
    expect(l10.world).toBe("crate-canyon");
    expect(GAME.paletteKeys(l10)).toEqual(["walk", "jump", "rocket"]);
    expect(l10.obstacles).toEqual([{ type: "gap", x: 5, width: 2 }]);
  });
  it("two rocket bursts cross it: 8 blocks, 3 stars, 2 battery", () => {
    const r = B.runAll(l10, prog([W, W, W, R, R, W, W, W]));
    expect(r.state).toBe("won"); expect(r.world.battery).toBe(8);
    expect(GAME.starsFor(l10, 8, r.world)).toBe(3);
  });
  it("a jump plus one burst crosses it too, with 1 battery", () => {
    const r = B.runAll(l10, prog([W, W, W, J, R, W, W, W]));
    expect(r.state).toBe("won"); expect(r.world.battery).toBe(9);
  });
  it("one burst, or a jump alone, isn't enough: Bolt falls and the hint fits the level", () => {
    for (const p of [[W, W, W, R, W], [W, W, W, J, W]]) {
      const r = B.runAll(l10, prog(p));
      expect(r.error.reason).toBe("fell");
      expect(r.error.message).toBe("Whoops, I fell! Try a jump or a rocket burst over the gap.");
    }
  });
});

describe("Level 11: Save Your Battery (ladder or propeller, with only 4 battery)", () => {
  const l11 = GAME.LEVELS.find((l) => l.id === "w2-l11");
  const prog = (items) => ({ main: items.map((it, i) => Object.assign({ id: "b" + i, dir: "right" }, typeof it === "string" ? { type: it } : it)), myBlocks: {} });
  const W = "walk", L = "ladder", fly = (feet) => ({ type: "fly", feet });
  it("is open in Helper Hill with Walk, Fly up and Climb ladder, starting on 4 battery", () => {
    expect(GAME.OPEN).toContain("w2-l11");
    expect(l11.start.battery).toBe(4);
    expect(GAME.paletteKeys(l11)).toEqual(["walk", "fly", "ladder"]);
  });
  it("fly up 2 onto the low ledge, then climb the ladder for free: 9 blocks, 3 stars, 2 battery left", () => {
    const r = B.runAll(l11, prog([W, fly(2), W, W, L, W, W, W, W]));
    expect(r.state).toBe("won");
    expect(r.world.battery).toBe(2);
    expect(GAME.starsFor(l11, 9, r.world)).toBe(3);
  });
  it("flying up the high ledge too runs out of battery", () => {
    expect(B.runAll(l11, prog([W, fly(2), W, W, fly(3)])).error.message).toBe("My battery is too low!");
  });
});

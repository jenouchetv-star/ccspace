// Bolt's Obstacle Course physics (owner, 2026-11-30: "Bolt sometimes lands in mid-air ... treat this as a
// physics-correctness problem"). Every move is simulated at a fixed 60 Hz with a box colliding with the tiles; these
// tests pin the landings, prove Bolt never stops in mid-air, and that drawing at any frame rate shows the same thing.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const root = {};
new Function("window", readFileSync(new URL("../assets/lib/boltCourse.js", import.meta.url), "utf8"))(root);
const B = root.BoltCourse;
const LEVELS = JSON.parse(readFileSync(new URL("../assets/games/bolt-course/levels.json", import.meta.url), "utf8")).levels;
const ALL = ["walk", "jump", "fly", "rocket", "mode", "stairs", "ladder"];
const course = (obstacles, extra) => Object.assign({ grid: { width: 14, height: 8 }, start: { x: 2, y: 6, facing: "right", mode: "legs" }, goal: { x: 12, y: 6 }, obstacles, pickups: [], allowedBlocks: ALL }, extra || {});
const prog = (blocks) => ({ main: blocks.map((b, i) => Object.assign({ id: "b" + i, dir: "right" }, typeof b === "string" ? { type: b } : b)), myBlocks: {} });
const end = (lv, blocks) => { const r = B.runAll(lv, prog(blocks)); return { x: r.world.x, y: r.world.y, reason: r.error && r.error.reason, r }; };

/* the checks every move must pass: it ends standing on something (or on a ladder's top), and no sample of its path
   is Bolt sitting still in the air (outside the propeller and the ladder) */
export function midAirProblems(level, r) {
  const out = [];
  const w = new B.World(level);
  for (const a of r.actions) {
    if (!["grounded", "ladder"].includes(a.at.state)) out.push(a.id + " ended in state " + a.at.state);
    const probe = Object.assign(new B.World(level), { x: a.at.x, y: a.at.y });
    if (!probe.atRest()) out.push((level.id || "course") + " " + a.id + " ended at " + a.at.x + "," + a.at.y + " with nothing under Bolt");
    for (let i = 1; i < a.path.length; i++) {
      const p = a.path[i], q = a.path[i - 1];
      const still = Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;
      if (still && !B.onSurface(w, p) && !B.PHYSICS.AIRBORNE_OK.includes(p.ph) && p.ph !== "pit")
        out.push((level.id || "course") + " " + a.id + " stopped in mid-air at " + p.x.toFixed(2) + "," + p.y.toFixed(2) + " (" + p.ph + ")");
    }
  }
  return out;
}

describe("jumps land on the first solid top on the way down", () => {
  it("on flat ground: 2 tiles ahead, rising just over 2 ft", () => {
    const e = end(course([]), ["jump"]);
    expect([e.x, e.y]).toEqual([4, 6]);
    const top = Math.min(...e.r.actions[0].path.map((p) => p.y));
    expect(7 - top).toBeGreaterThan(2); expect(7 - top).toBeLessThan(2.3);
  });
  it("onto a 1 ft or 2 ft step right ahead", () => {
    expect(end(course([{ type: "crate", x: 3, y: 6, heightFt: 1 }]), ["jump"])).toMatchObject({ x: 3, y: 5 });
    expect(end(course([{ type: "crate", x: 3, y: 6, heightFt: 2 }]), ["jump"])).toMatchObject({ x: 3, y: 4 });
  });
  it("into a 3 ft wall: bonks and drops back where it started", () => {
    expect(end(course([{ type: "wall", x: 3, y: 6, heightFt: 3 }]), ["jump"])).toMatchObject({ x: 2, y: 6, reason: "jump_too_short" });
  });
  it("short of a 2 ft crate 2 tiles away: bonks its side and lands in front of it", () => {
    expect(end(course([{ type: "crate", x: 4, y: 6, heightFt: 2 }]), ["jump"])).toMatchObject({ x: 3, y: 6 });
  });
  it("under a low ceiling: bonks his head", () => {
    expect(end(course([{ type: "wall", x: 3, y: 4, heightFt: 1 }, { type: "wall", x: 4, y: 4, heightFt: 1 }]), ["jump"]).reason).toBe("ceiling");
  });
  it("off a ledge: down to the ground below", () => {
    expect(end(course([{ type: "wall", x: 2, y: 6, heightFt: 2 }], { start: { x: 2, y: 4, facing: "right", mode: "legs" } }), ["jump"])).toMatchObject({ x: 4, y: 6 });
  });
  it("across a 1 ft gap, but not a 2 ft gap (he pops back where he stood)", () => {
    expect(end(course([{ type: "gap", x: 3, width: 1 }]), ["jump"])).toMatchObject({ x: 4, y: 6 });
    expect(end(course([{ type: "gap", x: 3, width: 2 }]), ["jump"])).toMatchObject({ x: 2, y: 6, reason: "fell" });
  });
  it("starts with a small crouch, and lands with feet exactly on the top (no floating, no sinking)", () => {
    const a = end(course([{ type: "crate", x: 3, y: 6, heightFt: 2 }]), ["jump"]).r.actions[0];
    expect(a.path.slice(1, 6).every((p) => p.ph === "crouch")).toBe(true);
    const landed = a.path[a.events.find((e) => e.kind === "land").tick];
    expect(landed.y).toBe(5);
    expect(a.path[a.path.length - 1]).toMatchObject({ x: 3.5, y: 5 });
  });
});

describe("propeller, rocket, walking, stairs and ladder land correctly", () => {
  const wall4 = course([{ type: "wall", x: 3, y: 6, heightFt: 4 }]);
  it("Fly up reaches a ledge as high as it flew, or comes back down", () => {
    expect(end(wall4, [{ type: "fly", feet: 4 }])).toMatchObject({ x: 3, y: 2 });
    expect(end(wall4, [{ type: "fly", feet: 5 }])).toMatchObject({ x: 3, y: 2 });   // drifts over and settles onto the top
    expect(end(wall4, [{ type: "fly", feet: 3 }])).toMatchObject({ x: 2, y: 6 });   // not high enough: back down
    expect(end(course([]), [{ type: "fly", feet: 3 }])).toMatchObject({ x: 2, y: 6 });
  });
  it("a rocket burst stops on the next tile, crosses a 1 ft gap, and falls into a 2 ft gap", () => {
    expect(end(course([]), ["rocket"])).toMatchObject({ x: 3, y: 6 });
    expect(end(course([{ type: "gap", x: 3, width: 1 }]), ["rocket"])).toMatchObject({ x: 4, y: 6 });
    expect(end(course([{ type: "gap", x: 3, width: 2 }]), ["rocket"])).toMatchObject({ x: 2, y: 6, reason: "fell" });
  });
  it("walking off an edge falls to what's below; into a wall he bumps and stays", () => {
    expect(end(course([{ type: "wall", x: 2, y: 6, heightFt: 2 }], { start: { x: 2, y: 4, facing: "right", mode: "legs" } }), ["walk"])).toMatchObject({ x: 3, y: 6 });
    expect(end(course([{ type: "wall", x: 3, y: 6, heightFt: 1 }]), ["walk"])).toMatchObject({ x: 2, y: 6, reason: "blocked" });
  });
  it("stairs step up one at a time; a ladder ends standing on its top", () => {
    const st = course([{ type: "stairs", x: 3, y: 6, steps: 2, dir: "right" }]);
    expect(end(st, ["stairs", "stairs"])).toMatchObject({ x: 4, y: 4 });
    const ld = end(course([{ type: "ladder", x: 3, y: 6, heightFt: 3 }, { type: "wall", x: 4, y: 6, heightFt: 3 }]), ["ladder", "walk"]);
    expect(ld).toMatchObject({ x: 4, y: 3 });
    expect(ld.r.actions[0].at.state).toBe("ladder");
  });
});

describe("Bolt is never stationary in mid-air", () => {
  it("in every level's own sample program", () => {
    for (const lv of LEVELS) expect(midAirProblems(lv, B.runAll(lv, lv.sampleProgram)), lv.id).toEqual([]);
  });
  it("in 1,000 random programs across every level (zero cases)", () => {
    let seed = 20261130;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const problems = []; let actions = 0;
    for (let run = 0; run < 1000; run++) {
      const lv = LEVELS[run % LEVELS.length];
      const blocks = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => {
        const t = pick(ALL);
        return t === "fly" ? { type: t, feet: 1 + Math.floor(rnd() * 5) } : t === "mode" ? { type: t, mode: pick(["wheels", "legs"]) } : { type: t, dir: t === "ladder" ? "up" : "right" };
      });
      const r = B.runAll(lv, prog(blocks));
      actions += r.actions.length;
      problems.push(...midAirProblems(lv, r));
    }
    expect(actions).toBeGreaterThan(1500);   // programs stop at their first failing block (harder levels stop sooner)
    expect(problems).toEqual([]);
  });
});

/* Owner, 2026-11-30 (Level 5): "bolt is still running into thin air". Every sample of a move where Bolt is on his
   feet or wheels (standing, walking, bumping, skidding, landing, crouching, switching mode) must have him on something:
   a tile top, a ladder's top or a ramp's slope. Off a ledge he is falling (an arc), never still walking. */
const GROUND_PHASES = ["stand", "walk", "bump", "skid", "land", "crouch", "mode"];
export function thinAirProblems(level, r) {
  const w = new B.World(level), out = [];
  for (const a of r.actions) for (const p of a.path) if (GROUND_PHASES.includes(p.ph) && !B.onSurface(w, p)) {
    out.push((level.id || "course") + " " + a.id + " (" + a.type + ") " + p.ph + " on thin air at " + p.x.toFixed(2) + "," + p.y.toFixed(2));
    break;
  }
  return out;
}

describe("Bolt never walks on thin air", () => {
  const ledge = course([{ type: "wall", x: 2, y: 6, heightFt: 2 }], { start: { x: 2, y: 4, facing: "right", mode: "legs" } });
  it("walking off a ledge: he starts falling as his box leaves the edge, keeps his forward speed, and lands below", () => {
    const e = end(ledge, ["walk"]), path = e.r.actions[0].path;
    expect([e.x, e.y]).toEqual([3, 6]);
    const off = path.findIndex((p) => p.x - B.PHYSICS.HW > 3 + 1e-6);   // the first sample with his whole box past the edge
    expect(off).toBeGreaterThan(0);
    expect(path.slice(off).every((p) => p.ph !== "walk")).toBe(true);
    expect(path[off + 3].y).toBeGreaterThan(path[off].y);                  // already dropping
    expect(Math.max(...path.map((p) => p.x))).toBeLessThanOrEqual(3.5 + 1e-9);
    expect(thinAirProblems(ledge, e.r)).toEqual([]);
  });
  it("on wheels too, and walking into a pit still pops him back", () => {
    const wh = end(ledge, [{ type: "mode", mode: "wheels" }, "walk"]);
    expect([wh.x, wh.y]).toEqual([3, 6]);
    expect(thinAirProblems(ledge, wh.r)).toEqual([]);
    const pit = course([{ type: "gap", x: 3, width: 2 }]), p = end(pit, ["walk"]);
    expect(p).toMatchObject({ x: 2, y: 6, reason: "fell" });
    expect(thinAirProblems(pit, p.r)).toEqual([]);
  });
  it("rolling up a ramp is on the ramp (the debug overlay says grounded)", () => {
    const lv = course([{ type: "ramp", x: 3, y: 6, length: 3, dir: "right" }]);
    const e = end(lv, [{ type: "mode", mode: "wheels" }, "walk", "walk", "walk"]);
    expect([e.x, e.y]).toEqual([5, 3]);
    expect(thinAirProblems(lv, e.r)).toEqual([]);
  });
  it("Level 5 with the owner's program (Walk, Wheels x3, Walk x4, Rocket burst, Walk x2): off the shelf into the gap, down to the canyon floor", () => {
    const l5 = LEVELS.find((l) => l.id === "w1-l5");
    const blocks = ["walk", ...Array(3).fill({ type: "mode", mode: "wheels" }), "walk", "walk", "walk", "walk", "rocket", "walk", "walk"];
    const e = end(l5, blocks);
    expect(e.r.actions.map((a) => a.at.x + "," + a.at.y)).toEqual(["2,6", "2,6", "2,6", "2,6", "3,5", "4,4", "5,3", "6,3", "7,3", "8,3", "9,6"]);
    expect(e.r.state).toBe("failed");
    expect(thinAirProblems(l5, e.r)).toEqual([]);
  });
  it("in every level's sample, routes and trap", () => {
    for (const lv of LEVELS) for (const blocks of [lv.sampleProgram.main, ...lv.routes.map((r) => r.blocks), lv.trap.blocks])
      expect(thinAirProblems(lv, B.runAll(lv, prog(blocks.map(({ id, ...b }) => b)))), lv.id).toEqual([]);
  });
  it("in 1,000 random programs across every level (zero cases)", () => {
    let seed = 20261130;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const problems = [];
    for (let run = 0; run < 1000; run++) {
      const lv = LEVELS[run % LEVELS.length];
      const blocks = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => {
        const t = pick(ALL);
        return t === "fly" ? { type: t, feet: 1 + Math.floor(rnd() * 5) } : t === "mode" ? { type: t, mode: pick(["wheels", "legs"]) } : { type: t, dir: t === "ladder" ? "up" : "right" };
      });
      problems.push(...thinAirProblems(lv, B.runAll(lv, prog(blocks))));
    }
    expect(problems).toEqual([]);
  });
});

describe("the physics doesn't depend on the frame rate", () => {
  const lv = course([{ type: "crate", x: 3, y: 6, heightFt: 2 }]);
  it("runs the same every time", () => {
    const a = B.runAll(lv, prog(["jump", "walk"])), b = B.runAll(lv, prog(["jump", "walk"]));
    expect(a.actions.map((x) => x.path)).toEqual(b.actions.map((x) => x.path));
  });
  it("drawn at 30, 60 or 144 frames a second: the same arc, the same landing", () => {
    const path = B.runAll(lv, prog(["jump"])).actions[0].path, secs = path.length / B.PHYSICS.HZ;
    const ends = [30, 60, 144].map((fps) => {
      let last = null, top = Infinity;
      for (let f = 0; f <= Math.ceil(secs * fps); f++) { last = B.sampleAt(path, f / fps); top = Math.min(top, last.y); }
      return { x: last.x, y: last.y, top: Math.round(top * 100) / 100 };
    });
    expect(ends[0]).toMatchObject({ x: 3.5, y: 5 });
    expect(ends[1]).toEqual(ends[0]); expect(ends[2]).toEqual(ends[0]);
  });
});

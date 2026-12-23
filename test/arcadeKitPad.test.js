// The ten arcade games read a game controller through the keys object they already use (arcade-kit.js keys()),
// and the steering games read how far the stick is pushed (owner, 2026-12-22: controllers for every game; a small
// push is a small turn). padInto sits between BEGIN/END padInto markers and touches nothing on the page.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const kit = read("games/ai-game-lab/arcade-kit.js");
const block = kit.split("/* BEGIN padInto */")[1].split("/* END padInto */")[0];
const padInto = new Function(block + "; return padInto;")();

const keysObj = () => {
  const k = { l: false, r: false, u: false, d: false, act: false, enter: false, ax: 0, ay: 0, lt: 0, rt: 0, pressed: {} };
  k.take = (m) => { const v = !!k.pressed[m]; k.pressed[m] = false; return v; };
  return k;
};
const state = (over = {}) => {
  const buttons = over.buttons || [];
  const prev = over.prev || [];
  return { connected: true, x: 0, y: 0, lt: 0, rt: 0, arrows: { l: false, r: false, u: false, d: false },
    down: (i) => !!buttons[i], hit: (i) => !!buttons[i] && !prev[i], buttons, ...over };
};

describe("arcade keys take a controller", () => {
  it("holds and lets go of the directions the controller holds", () => {
    const k = keysObj(), held = {};
    padInto(k, state({ x: 1, arrows: { l: false, r: true, u: false, d: false } }), held);
    expect(k.r).toBe(true);
    expect(k.ax).toBe(1);
    padInto(k, state(), held);
    expect(k.r).toBe(false);
    expect(k.ax).toBe(0);
  });

  it("never lets go of a key the keyboard is holding", () => {
    const k = keysObj(), held = {};
    k.l = true;   /* the keyboard holds left */
    padInto(k, state({ arrows: { l: true, r: false, u: false, d: false } }), held);
    padInto(k, state(), held);
    expect(k.l).toBe(true);
  });

  it("turns the bottom button into one press of the action key", () => {
    const k = keysObj(), held = {};
    padInto(k, state({ buttons: [true] }), held);
    expect(k.take("act")).toBe(true);
    expect(k.take("act")).toBe(false);
    expect(k.act).toBe(true);
    padInto(k, state({ buttons: [false], prev: [true] }), held);
    expect(k.act).toBe(false);
  });

  it("lets go of everything when the controller is unplugged", () => {
    const k = keysObj(), held = {};
    padInto(k, state({ x: -1, rt: 1, arrows: { l: true, r: false, u: false, d: false }, buttons: [true] }), held);
    padInto(k, { connected: false, x: 0, y: 0, lt: 0, rt: 0, arrows: { l: false, r: false, u: false, d: false }, down: () => false, hit: () => false, buttons: [] }, held);
    expect(k.l).toBe(false);
    expect(k.act).toBe(false);
    expect(k.ax).toBe(0);
    expect(k.rt).toBe(0);
  });

  it("only listens when the game page loaded the controller add-on", () => {
    expect(kit).toMatch(/window\.CCSPad\s*&&\s*window\.CCSPad\.onFrame/);
  });
});

describe("steering games read how far the stick is pushed", () => {
  it("each steering engine uses the stick strength, and Kart Rally uses the triggers", () => {
    for (const t of ["race", "flight", "maze", "catch", "dodge"]) expect(read("games/ai-game-lab/games/" + t + ".js"), t).toContain("keys.ax");
    const race = read("games/ai-game-lab/games/race.js");
    expect(race).toContain("keys.rt");
    expect(race).toContain("keys.lt");
  });
});

// Review finding (2026-12-22): A on Start game / Keep playing also jumped, zoomed or dashed in the game the same frame.
describe("a press that worked a menu never reaches the game", () => {
  const gateBlock = kit.split("/* BEGIN padGate */")[1].split("/* END padGate */")[0];
  const padGate = new Function(gateBlock + "; return padGate;")();

  it("waits until everything held at the start (or during a menu) is let go", () => {
    const g = { wait: true };
    expect(padGate(g, state({ buttons: [true] }))).toBe(false);   /* A still down from pressing Start game */
    expect(padGate(g, state({ arrows: { l: false, r: false, u: false, d: true } }))).toBe(false);
    expect(padGate(g, state())).toBe(true);                       /* all let go: the game has the controller */
    expect(padGate(g, state({ buttons: [true] }))).toBe(true);    /* a fresh A press counts */
  });

  it("starts waiting again while a menu (pause card) is working the controller", () => {
    const g = { wait: false };
    expect(padGate(g, state({ menu: true }))).toBe(false);
    expect(padGate(g, state({ buttons: [true] }))).toBe(false);   /* A on Keep playing, still held */
    expect(padGate(g, state())).toBe(true);
  });

  it("lets go of the game's keys while it waits, and is open when no controller is plugged in", () => {
    expect(padGate({ wait: true }, { connected: false })).toBe(true);
  });

  it("is wired into keys(), and pad-kit marks the frames a menu used", () => {
    expect(kit).toMatch(/padGate\(gate, s\)/);
    expect(read("games/pad-kit.js")).toMatch(/s\.menu = true/);
  });
});

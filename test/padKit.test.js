// The shared game-controller add-on (games/pad-kit.js; owner, 2026-12-22: beta testers asked to play with a PC
// controller). Its helpers sit between BEGIN/END pad helpers markers and touch nothing on the page, so they run here.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../games/pad-kit.js", import.meta.url), "utf8");
const block = src.split("/* BEGIN pad helpers */")[1].split("/* END pad helpers */")[0];
const H = new Function(block + "; return { PAD, BTN, padAxis, padVector, padArrows, padNearest, padSlots, padState };")();

const fakePad = (over = {}) => ({
  connected: true, index: 0, axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...over
});
const press = (gp, ...ids) => { for (const i of ids) gp.buttons[i] = { pressed: true, value: 1 }; return gp; };
const held = (a) => Object.keys(a).filter(k => a[k]).sort();

describe("pad-kit helpers", () => {
  it("ignores a resting stick and keeps full pushes full", () => {
    expect(H.padAxis(0.2)).toBe(0);
    expect(H.padAxis(-0.2)).toBe(0);
    expect(H.padAxis(1)).toBe(1);
    expect(H.padAxis(-1)).toBe(-1);
    const just = H.padAxis(0.3);
    expect(just).toBeGreaterThan(0);
    expect(just).toBeLessThan(0.1);
  });

  it("joins the stick and the d-pad into one direction", () => {
    expect(H.padVector(press(fakePad(), 15))).toEqual({ x: 1, y: 0 });
    expect(H.padVector(press(fakePad({ axes: [0.9, 0, 0, 0] }), 15))).toEqual({ x: 1, y: 0 });
    expect(H.padVector(fakePad({ axes: [0.2, -0.2, 0, 0] }))).toEqual({ x: 0, y: 0 });
  });

  it("holds arrows only past the push line", () => {
    expect(held(H.padArrows({ x: 0.5, y: -0.5 }))).toEqual(["r", "u"]);
    expect(held(H.padArrows({ x: 0.3, y: 0 }))).toEqual([]);
  });

  it("moves to the nearest button in a direction", () => {
    const boxes = [0, 1, 2].map(i => ({ left: i * 100, top: 0, width: 80, height: 40 }));
    expect(H.padNearest(boxes, 0, 1, 0)).toBe(1);
    expect(H.padNearest(boxes, 0, -1, 0)).toBe(-1);
  });

  it("numbers players by who pressed first", () => {
    const a = fakePad({ index: 0 }), b = press(fakePad({ index: 1 }), 0);
    let slots = H.padSlots([], [a, b]);
    expect(slots).toEqual([1]);
    press(a, 0);
    slots = H.padSlots(slots, [a, b]);
    expect(slots).toEqual([1, 0]);
    expect(H.padSlots(slots, [a, { ...b, connected: false }])).toEqual([0]);
  });
});

describe("pad-kit state for games", () => {
  it("reports a new press once", () => {
    const gp = press(fakePad(), 0);
    const s = H.padState(gp, [false]);
    expect(s.hit(0)).toBe(true);
    expect(s.down(0)).toBe(true);
    expect(H.padState(gp, [true]).hit(0)).toBe(false);
  });

  it("reads the triggers and the right stick", () => {
    const gp = fakePad({ axes: [0, 0, 1, -1] });
    gp.buttons[6] = { pressed: true, value: 0.5 };
    gp.buttons[7] = { pressed: true, value: 0.9 };
    const s = H.padState(gp, []);
    expect(s.lt).toBe(0.5);
    expect(s.rt).toBe(0.9);
    expect(s.rx).toBe(1);
    expect(s.ry).toBe(-1);
  });

  it("is all still with no controller", () => {
    const s = H.padState(null, []);
    expect(s.connected).toBe(false);
    expect(s.x).toBe(0);
    expect(held(s.arrows)).toEqual([]);
    expect(s.hit(0)).toBe(false);
  });

  it("says Controller connected, shows the highlight only for the controller and wakes the sound kits", () => {
    expect(src).toContain('"Controller connected"');
    expect(src).toContain("ccsPadStyle");
    expect(src).toContain("e.isTrusted");
    expect(src).toContain('new Event("pointerdown")');
  });
});

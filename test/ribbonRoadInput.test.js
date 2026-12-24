import { describe, it, expect } from "vitest";
import { mergeInput, padInput, keyInput, NONE } from "../games/ribbon-road/js/input.js";

const pad = (o) => ({ connected: true, x: 0, y: 0, lt: 0, rt: 0, down: () => false, hit: () => false, ...o });

describe("Ribbon Road controls", () => {
  it("keyboard and pad together take the larger steer", () => {
    const k = keyInput(new Set(["ArrowLeft"]), new Set());
    const p = padInput(pad({ x: 0.4, rt: 0.5 }));
    const m = mergeInput(k, p, NONE);
    expect(m.steer).toBe(-1);
    expect(m.gas).toBe(0.5);
  });

  it("unplugged pad releases gas and steer", () => {
    const p = padInput({ connected: false, x: 1, rt: 1, down: () => true, hit: () => true });
    expect(p).toEqual(NONE);
    const m = mergeInput(keyInput(new Set(), new Set()), p, NONE);
    expect(m.gas).toBe(0);
    expect(m.steer).toBe(0);
    expect(m.handbrake).toBe(false);
  });

  it("touch gas plus keyboard brake gives both", () => {
    const m = mergeInput(keyInput(new Set(["KeyS"]), new Set()), NONE, { ...NONE, gas: 1 });
    expect(m.gas).toBe(1);
    expect(m.brake).toBe(1);
  });

  it("pad buttons: A handbrake, Y back on the road, Back map, Start pause", () => {
    const held = new Set([0]), pressed = new Set([3, 8, 9]);
    const p = padInput(pad({ down: (i) => held.has(i), hit: (i) => pressed.has(i) }));
    expect(p).toMatchObject({ handbrake: true, reset: true, map: true, pause: true });
  });

  it("keys: WASD drive, Space handbrake, M map, R reset, Escape pause", () => {
    const k = keyInput(new Set(["KeyW", "KeyD", "Space"]), new Set(["KeyM", "KeyR", "Escape"]));
    expect(k).toMatchObject({ gas: 1, steer: 1, handbrake: true, map: true, reset: true, pause: true });
  });
});

describe("boost keys", () => {
  it("Shift, the right bumper and nothing else boost", () => {
    expect(keyInput(new Set(["ShiftLeft"]), new Set()).boost).toBe(true);
    expect(keyInput(new Set(["ControlLeft", "KeyW"]), new Set()).boost).toBe(false);
    const pad = { connected: true, x: 0, rt: 0, lt: 0, down: (b) => b === 5, hit: () => false };
    expect(padInput(pad).boost).toBe(true);
    expect(mergeInput(NONE, { ...NONE, boost: true }).boost).toBe(true);
    expect(NONE.boost).toBe(false);
  });
});

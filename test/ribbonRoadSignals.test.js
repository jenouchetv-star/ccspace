import { describe, it, expect } from "vitest";
import { signalFor, blinkOn } from "../games/ribbon-road/js/traffic.js";

describe("Ribbon Road turn signals", () => {
  it("signals right for a turn to the right (clockwise) when close to the corner", () => {
    expect(signalFor(20, 0, Math.PI / 2)).toBe(1);
  });
  it("signals left for a turn to the left", () => {
    expect(signalFor(20, 0, -Math.PI / 2)).toBe(-1);
  });
  it("no signal going straight, or while still far from the corner", () => {
    expect(signalFor(20, 0, 0.1)).toBe(0);
    expect(signalFor(80, 0, Math.PI / 2)).toBe(0);
  });
  it("wraps the angle (north-west to north-east is a right turn)", () => {
    expect(signalFor(10, -Math.PI / 4 + 2 * Math.PI, Math.PI / 4)).toBe(1);
  });
  it("blinks about 1.5 times a second", () => {
    expect(blinkOn(0)).toBe(true);
    expect(blinkOn(0.4)).toBe(false);
    expect(blinkOn(0.7)).toBe(true);
  });
});

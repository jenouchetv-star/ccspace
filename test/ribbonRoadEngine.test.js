import { describe, it, expect } from "vitest";
import { enginePitch, engineGain } from "../games/ribbon-road/js/engine.js";
import { TUNE, MPS } from "../games/ribbon-road/js/drive.js";

describe("Ribbon Road engine sound", () => {
  it("idles low and rises with speed, never past the cap", () => {
    expect(enginePitch(0)).toBeCloseTo(0.75);
    expect(enginePitch(TUNE.maxMph * MPS)).toBeCloseTo(1.45);
    expect(enginePitch(-5)).toBe(enginePitch(5));
    expect(enginePitch(500)).toBe(1.9);
  });
  it("is quiet at idle, a bit louder at speed and while boosting, and silent when off", () => {
    expect(engineGain(0, false, true)).toBeCloseTo(0.22);
    expect(engineGain(TUNE.maxMph * MPS, false, true)).toBeCloseTo(0.35);
    expect(engineGain(TUNE.maxMph * MPS, true, true)).toBeCloseTo(0.4);
    expect(engineGain(20, true, false)).toBe(0);
  });
});

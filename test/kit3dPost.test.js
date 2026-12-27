import { describe, it, expect } from "vitest";
import { GRADES, BLOOM, gradeFor, bloomFor, postTier } from "../games/kit3d/post.js";

describe("kit3d post (the finish)", () => {
  it("no post pass on Low; one blur round on Medium, two on High", () => {
    expect(postTier("low")).toBeNull();
    expect(postTier("medium").blurs).toBe(1);
    expect(postTier("high").blurs).toBe(2);
  });
  it("the glow is strongest at night and faintest by day, and lights a lower threshold at night", () => {
    expect(BLOOM.night.strength).toBeGreaterThan(BLOOM.sunset.strength);
    expect(BLOOM.sunset.strength).toBeGreaterThan(BLOOM.day.strength);
    expect(BLOOM.night.threshold).toBeLessThan(BLOOM.day.threshold);
  });
  it("grades stay gentle: saturation and contrast within 10%, tints within 7%", () => {
    for (const g of Object.values(GRADES)) {
      expect(Math.abs(g.sat - 1)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs(g.contrast - 1)).toBeLessThanOrEqual(0.1 + 1e-9);
      for (const t of g.tint) expect(Math.abs(t - 1)).toBeLessThanOrEqual(0.07 + 1e-9);
    }
  });
  it("sunset is warm and night is cool", () => {
    expect(GRADES.sunset.tint[0]).toBeGreaterThan(GRADES.sunset.tint[2]);
    expect(GRADES.night.tint[2]).toBeGreaterThan(GRADES.night.tint[0]);
  });
  it("an unknown time falls back to day", () => {
    expect(gradeFor("dawn")).toBe(GRADES.day);
    expect(bloomFor("dawn")).toBe(BLOOM.day);
  });
});

import { speedBlur } from "../games/kit3d/post.js";
describe("kit3d post speed blur", () => {
  it("is off at town speeds, grows with speed and tops out", () => {
    expect(speedBlur(0)).toBe(0);
    expect(speedBlur(10)).toBe(0);
    expect(speedBlur(20)).toBeGreaterThan(0);
    expect(speedBlur(30)).toBeGreaterThan(speedBlur(20));
    expect(speedBlur(60)).toBe(1);
    expect(speedBlur(-30)).toBe(speedBlur(30));
  });
});

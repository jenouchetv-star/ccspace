// CCS 3D kit: picture quality tiers, the start check that picks a device's first tier, and the governor.
import { describe, it, expect } from "vitest";
import { TIERS, frameMeter, pickStartTier, qualityGovernor, SLOW_FPS } from "../games/kit3d/quality.js";

describe("3D kit quality", () => {
  it("start tier: a picked tier is kept, else slow devices start Low and others Medium", () => {
    expect(pickStartTier({ saved: "high", picked: true, avgFps: 12 })).toBe("high");
    expect(pickStartTier({ saved: "medium", picked: false, avgFps: 24 })).toBe("low");
    expect(pickStartTier({ saved: "low", picked: false, avgFps: 58 })).toBe("medium");   // re-checked each visit
    expect(pickStartTier({ saved: "high", picked: false, avgFps: 58 })).toBe("medium");  // High only by pick
  });
  it("the frame meter skips long frames and reports after its window", () => {
    const m = frameMeter({ seconds: 1.5 });
    let done = false; for (let i = 0; i < 10; i++) done = m.frame(2);   // hidden-tab frames are ignored
    expect(done).toBe(false);
    for (let i = 0; i < 46 && !done; i++) done = m.frame(1 / 30);
    expect(done).toBe(true); expect(Math.round(m.avgFps)).toBe(30);
  });
  it("tiers match the spec", () => {
    expect(TIERS.low).toMatchObject({ pixelRatio: 1, shadows: false });
    expect(TIERS.medium).toMatchObject({ pixelRatio: 1.25, shadows: true, shadowSize: 1024 });
    expect(TIERS.high.shadowSize).toBe(2048);
    for (const k of ["low", "medium", "high"]) expect(TIERS[k].detailDistance).toBeLessThan(TIERS[k].drawDistance);
  });
  it("keeps the governor's rules", () => {
    expect(SLOW_FPS).toBe(28);
    expect(qualityGovernor({ startAt: "high" }).quality).toBe("high");
  });
});

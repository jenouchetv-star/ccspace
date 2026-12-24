import { describe, it, expect } from "vitest";
import { qualityGovernor } from "../games/ribbon-road/js/quality.js";

const run = (g, fps, secs) => { let q; for (let t = 0; t < secs; t += 1 / fps) q = g.frame(1 / fps); return q; };
describe("Ribbon Road quality", () => {
  it("quality drops after 3 slow seconds", () => {
    const g = qualityGovernor({ startAt: "high" });
    expect(run(g, 20, 2.5)).toBe("high");
    expect(run(g, 20, 1)).toBe("medium");
  });
  it("quality holds at 40 fps", () => {
    const g = qualityGovernor({ startAt: "high" });
    expect(run(g, 40, 20)).toBe("high");
  });
  it("quality never goes below low, and never rises by itself", () => {
    const g = qualityGovernor({ startAt: "medium" });
    expect(run(g, 10, 30)).toBe("low");
    expect(run(g, 60, 30)).toBe("low");
  });
  it("a long pause (a hidden tab) is not counted as slow", () => {
    const g = qualityGovernor({ startAt: "high" });
    for (let i = 0; i < 10; i++) g.frame(1.5);
    expect(run(g, 60, 1)).toBe("high");
  });
});

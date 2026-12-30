import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { loadSS } from "./helpers/soundSpace.js";

// The timing check (owner 2026-12-30: "the beats are not being recorded in the correct measure. It's a bit off",
// one square late with the computer keys and Count-in). Keyboards, speakers and headphones add time the browser
// doesn't report, so a kid taps along with 8 clicks once and Sound Space remembers how late taps arrive here.
const M = () => loadSS("model.js").model;
const html = readFileSync(new URL("../assets/apps/sound-space.html", import.meta.url), "utf8");
const clicks = Array.from({ length: 8 }, (_, k) => 10 + k * (60 / 90));

describe("Sound Space timing check", () => {
  it("measures how late taps arrive, less the delay the browser already reports", () => {
    const taps = clicks.map((c, k) => c + 0.15 + (k % 2 ? 0.02 : -0.02));
    const r = M().timingLag(taps, clicks, 0.05, 0.3);
    expect(r.ok).toBe(true);
    expect(r.n).toBe(8);
    expect(r.lag).toBeCloseTo(0.1, 3);
  });

  it("uses the middle tap, so one stray tap doesn't throw it off", () => {
    const taps = clicks.map((c) => c + 0.12);
    taps[3] = clicks[3] + 0.29;
    taps[5] = clicks[5] - 0.25;
    expect(M().timingLag(taps, clicks, 0, 0.3).lag).toBeCloseTo(0.12, 3);
  });

  it("needs 5 taps near clicks, and keeps the result between 0 and 0.3 seconds", () => {
    const m = M();
    expect(m.timingLag([clicks[0] + 0.1, clicks[1] + 0.1], clicks, 0, 0.3)).toEqual({ ok: false, lag: 0, n: 2 });
    expect(m.timingLag(clicks.map((c) => c - 0.05), clicks, 0.04, 0.3).lag).toBe(0);
    expect(m.timingLag(clicks.map((c) => c + 0.29), clicks, 0, 0.3).lag).toBeCloseTo(0.29, 3);
    // halfway between two clicks is near neither
    expect(m.timingLag(clicks.map((c) => c + 0.333), clicks, 0, 0.3).ok).toBe(false);
  });

  it("a tap that arrives 0.12 s late on this device lands on the square played once the lag is known", () => {
    const m = M();
    const start = 10, sq = 60 / 100 / 4;   // 100 bpm on sixteenths: a square is 0.15 s
    const press = start + 4 * sq + 0.05 + 0.12;   // heard 0.05 s after it played, plus 0.12 the browser can't see
    expect(m.recordedStep(press, start, 100, 16, 0.05, 4)).toBe(5);          // before: one square late
    expect(m.recordedStep(press, start, 100, 16, 0.05 + 0.12, 4)).toBe(4);   // after the check: on the square
  });

  it("the page has a Timing button by Count-in, keeps the result per device, and adds it to every recorded press", () => {
    expect(html).toMatch(/id="ss-countin"[^\n]*Count-in<\/button>\s*<button type="button" class="toggle toggle--plain" id="ss-timing" data-act="timing"/);
    expect(html).toContain('const TIMING_KEY = "ccs-ss-timing";');
    expect(html).toContain("return clamp((l || 0) + timingLag(), 0, 0.8);");
    expect(html).toContain('if (act === "timing") return openTiming();');
    expect(html).toContain("M.timingLag(taps, clicks.slice(4), rep, 0.3)");
    // the clicks are Sound Space's own count-in tick, and no sound file or new sound is added
    expect(html).toContain("nodes.push(E.makeClick(ctx, liveBus, when, k % 4 === 0));");
    // keys pressed during the check never play notes or start the song
    expect(html).toMatch(/const dialogOpen = \(\) => [^\n]*!\$\("#timing"\)\.hidden/);
  });
});

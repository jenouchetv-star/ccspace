import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* main.js runs the page (three.js, DOM), so the frame loop is checked from its source */
const main = readFileSync(new URL("../games/ribbon-road/js/main.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../supabase/private-games/ribbon-road.html", import.meta.url), "utf8");
const frame = main.slice(main.indexOf("function frame(now)"), main.indexOf('} else if (mode === "garage")'));

describe("Ribbon Road: the full map pauses the game (owner 2026-12-24)", () => {
  it("while the map is open nothing moves: car, traffic, race, errand clock and fuel all wait", () => {
    const sim = frame.slice(frame.indexOf("if (!fullMap) {"));
    expect(frame).toContain("if (!fullMap) {");
    for (const call of ["step(car", "trafficTick(", "raceFrame(", "tick(run", "fuelTick("]) expect(sim, call).toContain(call);
    /* and none of them runs before that check */
    const before = frame.slice(0, frame.indexOf("if (!fullMap) {"));
    for (const call of ["step(car", "trafficTick(", "raceFrame(", "tick(run", "fuelTick("]) expect(before, call).not.toContain(call);
  });
  it("the engine sound idles and the map shows it is paused", () => {
    expect(main).toMatch(/engine\.update\([^)]*mode === "drive" && !fullMap\)/);
    expect(page).toContain('id="mapPaused"');
  });
});

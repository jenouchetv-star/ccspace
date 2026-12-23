import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* Color Mix Maze: tilt the phone to roll the marble (owner, 2026-12-15: "could we use the gyroscope … yes build it").
   Optional, phones and tablets only; taps and the arrow pad stay the normal way to play. */
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const game = read("supabase/private-games/color-mix-maze.html");
const site = read("index.html");

describe("Color Mix Maze: tilt to roll", () => {
  it("is a switch that starts hidden and only shows on touch devices that can tilt", () => {
    expect(game).toContain('<button class="icon-btn hide" id="tiltBtn" aria-pressed="false" aria-label="Tilt to roll">');
    expect(game).toContain('const TILT_OK = TOUCH && typeof DeviceOrientationEvent !== "undefined";');
    expect(game).toContain('if (TILT_OK){\n    tiltBtn.classList.remove("hide");');
  });
  it("asks an iPhone for motion on a tap, and says so plainly when it can't tilt", () => {
    expect(game).toContain("await DeviceOrientationEvent.requestPermission()");
    expect(game).toContain("Use the arrows instead.");
    expect(game).toContain("if (tilt.on && !tilt.have) tiltOff(");
  });
  it("counts the way the phone is held as flat at every level start and after a pause", () => {
    expect(game).toContain("tilt.zero = true;   // the way the phone is held now counts as flat");
    expect(game).toContain("else { tilt.zero = true; canvas.focus({ preventScroll:true }); }");
  });
  it("rolls a little slower at the top when tilting", () => {
    expect(game).toContain("* (tilt.on && !ptr.on ? .85 : 1)");
  });
  it("is remembered on the device", () => {
    expect(game).toContain('store.set("tilt", true)');
    expect(game).toContain('store.get("tilt") === true');
  });
  it("the site's sealed game frames let a game read the phone's tilt", () => {
    expect(site).toContain('sandbox="allow-scripts allow-popups allow-forms" allow="fullscreen; camera; clipboard-write; autoplay; accelerometer; gyroscope; gamepad"');
    expect(site).not.toMatch(/srcdoc="[^>]*allow-same-origin/);
  });
});

// Drop 2048 touch targets (2026-12-31): a gem cell never shrinks under 28px; a window too small for that
// scrolls the play area (never the page) with a soft bottom fade while there is more.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../games/drop-2048.html", import.meta.url), "utf8");
const layout = page.split("function layout(){")[1].split("\n}")[0];

describe("Drop 2048 cell size", () => {
  it("never goes under 28px", () => {
    expect(page).toContain("const MIN_CELL = 28;");
    expect(layout).toContain("cell = Math.max(MIN_CELL, fit);");
  });

  it("scrolls inside the play area when the board does not fit, with a fade on the side that has more", () => {
    expect(layout).toContain('$("play").classList.toggle("scrolls", fit < MIN_CELL);');
    expect(page).toMatch(/\.play\.scrolls\{ overflow:auto;/);
    expect(page).toMatch(/\.play\.scrolls\.fade-b\{[^}]*mask-image:linear-gradient\(to bottom/);
    expect(page).toContain('$("play").addEventListener("scroll", playFade, { passive:true });');
  });

  it("keeps its earlier accessibility work: the live region and labelled next gem", () => {
    expect(page).toContain('<p id="sr" class="sr" aria-live="polite"></p>');
    expect(page).toContain('role="img" aria-label="Next gem: 2"');
  });
});

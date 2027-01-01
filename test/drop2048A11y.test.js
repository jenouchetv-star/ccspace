// Drop 2048 accessibility (owner 2026-12-31, from the accessibility review): readable gem numbers, a board a screen
// reader can describe, spoken results, real modal dialogs and a page heading.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const game = readFileSync(new URL("../games/drop-2048.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const pure = game.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const D = new Function(pure + "; return { COLORS, textOn, contrast, colLabel, emptyGrid };")();

describe("Drop 2048 accessibility", () => {
  it("every gem number meets 4.5:1 against its gem colour", () => {
    for (const [v, c] of Object.entries(D.COLORS)) expect(D.contrast(D.textOn(c), c), "gem " + v).toBeGreaterThanOrEqual(4.5);
  });
  it("light gems get dark numbers, dark gems keep white", () => {
    expect(D.textOn("#FFB703")).not.toBe("#FFFFFF");
    expect(D.textOn("#8338EC")).toBe("#FFFFFF");
  });
  it("each column says what is in it, top gem first", () => {
    const g = D.emptyGrid(5);
    expect(D.colLabel(g, 2, 5)).toBe("Column 3, empty. Drop here.");
    g[4][2] = { v: 4 }; g[3][2] = { v: 8 };
    expect(D.colLabel(g, 2, 5)).toBe("Column 3: 8, then 4. 3 spaces left.");
    for (let r = 0; r < 5; r++) g[r][1] = { v: 2 };
    expect(D.colLabel(g, 1, 5)).toBe("Column 2: 2, then 2, then 2, then 2, then 2. Full.");
  });
  it("the gem layer is hidden from screen readers and results are announced", () => {
    expect(game).toMatch(/<div class="layer" id="labs" aria-hidden="true">/);
    expect(game).toMatch(/id="sr" class="sr" aria-live="polite"/);
    expect(game).toContain("announce(");
  });
  it("dialogs are modal and the game behind them is inert", () => {
    expect((game.match(/role="dialog" aria-modal="true"/g) || []).length).toBe(3);
    expect(game).toContain("function syncModal(");
  });
  it("the game name is the page heading", () => {
    expect(game).toMatch(/<h1 class="name arc">Drop 2048<\/h1>/);
  });
});

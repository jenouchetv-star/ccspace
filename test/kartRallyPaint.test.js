// Kart Rally: the player picks their kart's paint on the start page (owner 2026-12-27).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("games/kart-rally.html", "utf8");
describe("Kart Rally kart paint", () => {
  it("the start page offers paints, remembers the pick and passes it to the game", () => {
    expect(html).toContain('id="kpaint"');
    expect(html).toContain('"ccs-kart-paint"');
    expect(html).toMatch(/chosen:\{\}, kartColor \}/);
  });
  for (const f of ["race", "race-new"]) it(`${f}.js paints the player's kart and keeps the rivals different`, () => {
    const js = readFileSync(`games/ai-game-lab/games/${f}.js`, "utf8");
    expect(js).toContain("paintTeam(c.kartColor);");
    expect(js).toContain("paintTeam(c && c.kartColor);");
    expect(js).toMatch(/same \? PLAYER_BASE : RIVAL_BASE\[i\]\.color/);
  });
});

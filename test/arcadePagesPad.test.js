// The ten arcade games play start to finish with a game controller (owner, 2026-12-22): the start page, pause and
// end cards move with the d-pad or stick and the bottom button presses; Start pauses and unpauses; How to play says
// how, in words that fit every brand of controller ("bottom button", never "A" or "Cross").
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const PAGES = ["games/sky-catch.html", "games/dodge-storm.html", "games/bounce-up.html", /* Ribbon Road left arcade-kit for its own 3D build (2026-12-23) */
  "supabase/private-games/block-smash.html", "games/marble-maze.html", "supabase/private-games/golden-door-dash.html",
  "games/sky-hoops.html", "games/kart-rally.html", "games/summit-climb.html"];

describe("arcade game pages with a controller", () => {
  for (const p of PAGES){
    it(p, () => {
      const s = read(p);
      const kit = s.indexOf('<script src="/games/pad-kit.js"></script>');
      expect(kit, "loads pad-kit").toBeGreaterThan(0);
      expect(kit, "before the arcade kit").toBeLessThan(s.indexOf('<script src="/games/ai-game-lab/arcade-kit.js"></script>'));
      expect(s).toContain("CCSPad.nav(");
      expect(s).toContain("s.hit(9)");
      /* the menu highlight only works while no game is running (the start page or a card is showing) */
      expect(s).toContain('active: () => !!openOver() || $("game").hidden');
      expect(s).toMatch(/<b>Game controller<\/b><span class="stx">[^<]*bottom button|<b>Game controller<\/b><span class="stx">[^<]*Start pauses/);
      expect(s).not.toMatch(/\bA button\b|\bCross button\b/);
    });
  }
});

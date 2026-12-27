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
      /* a page may write its scripts with document.write (Kart Rally picks the old or the new look), where they read <\/script> */
      const at = (src) => { const i = s.indexOf(`<script src="${src}"></script>`); return i > 0 ? i : s.indexOf(`<script src="${src}"><\\/script>`); };
      const kit = at("/games/pad-kit.js");
      expect(kit, "loads pad-kit").toBeGreaterThan(0);
      expect(kit, "before the arcade kit").toBeLessThan(at("/games/ai-game-lab/arcade-kit.js"));
      expect(s).toContain("CCSPad.nav(");
      expect(s).toContain("s.hit(9)");
      /* the menu highlight only works while no game is running (the start page or a card is showing) */
      expect(s).toContain('active: () => !!openOver() || $("game").hidden');
      expect(s).toMatch(/<b>Game controller<\/b><span class="stx">[^<]*bottom button|<b>Game controller<\/b><span class="stx">[^<]*Start pauses/);
      expect(s).not.toMatch(/\bA button\b|\bCross button\b/);
    });
  }
});

// The ten arcade games carry on from the level a lost game ended on, never back to Level 1 (owner, 2026-12-16:
// "when a player messes up in the new games, do not start them from the beginning, or back to level one, make sure
// they resume where they left off"). Each game reports the level (0-based) to its page; the page starts there.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const PAGES = ["games/sky-catch.html", "games/dodge-storm.html", "games/bounce-up.html", "games/ribbon-road.html",
  "supabase/private-games/block-smash.html", "games/marble-maze.html", "supabase/private-games/golden-door-dash.html",
  "games/sky-hoops.html", "games/kart-rally.html", "games/summit-climb.html"];
const LEVEL_AT_END = {
  bounce: "level:G.li }", catch: "level:st.level - 1 }", climb: "level:st.li }", dodge: "level:L - 1 }",
  flight: "level:st.level - 1 }", knock: "level:st.level - 1,", maze: "level:st.level }", path: "level:G.level - 1,",
  race: "level:st.level,", runner: "level:G.li }",
};

describe("arcade games resume after a loss", () => {
  it("every game says which level it ended on", () => {
    for (const [type, bit] of Object.entries(LEVEL_AT_END)) expect(read("games/ai-game-lab/games/" + type + ".js"), type).toContain(bit);
  });
  it("every page carries on from that level and offers Level 1 only as a choice", () => {
    for (const p of PAGES) {
      const h = read(p);
      expect(h, p).toContain('const c = config(); c.startAt = from;');
      expect(h, p).toContain('"Keep going from Level " + (lv + 1)');
      expect(h, p).toContain('$("bAgain").addEventListener("click", () => start(resumeAt));');
      expect(h, p).toContain('"Continue at Level " + (resumeAt + 1)');
      expect(h, p).toContain('id="bFresh">Start from Level 1 instead</button>');
      expect(h, p).toContain("const lv = won ? 0 :");
    }
  });
});

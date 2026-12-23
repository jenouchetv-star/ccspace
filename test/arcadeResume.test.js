// The ten arcade games carry on from the level a lost game ended on, never back to Level 1 (owner, 2026-12-16:
// "when a player messes up in the new games, do not start them from the beginning, or back to level one, make sure
// they resume where they left off"). Each game reports the level (0-based) to its page; the page starts there.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const PAGES = ["games/sky-catch.html", "games/dodge-storm.html", "games/bounce-up.html", /* Ribbon Road left arcade-kit for its own 3D build (2026-12-23) */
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
  it("a family-account arcade game keeps its level through the site's save, since its sealed frame has no storage", () => {
    for (const p of ["supabase/private-games/block-smash.html", "supabase/private-games/golden-door-dash.html"]) {
      const h = read(p);
      expect(h, p).toContain('parent.postMessage({ ccsSave:"set", game:SAVE_NAME, data:{ at:n } }, "*")');
      expect(h, p).toContain('parent.postMessage({ ccsSave:"get", game:SAVE_NAME }, "*")');
    }
  });
});

// The eight K-5 learning games have no lose screen, but they forgot the world and level when closed and Play always
// began at Level 1 (owner, 2026-12-16: "yes, do the K-5 games too"). Now Play carries on from the level reached in that
// world, per grade, and the save goes through the site's ccsSave hand-off (index.html) as well as this device's storage.
const K5 = ["color-mix-maze", "skip-count-bounce", "spelling-summit", "mental-math-rally", "sort-the-river", "code-the-path",
  "melody-flyer", "coin-catch"];
describe("K-5 learning games carry on from the level reached", () => {
  it("Play starts at the saved level, with Level 1 only as a choice", () => {
    for (const n of K5) {
      const h = read("supabase/private-games/" + n + ".html");
      expect(h, n).toMatch(/\$\("#playBtn"\)\.addEventListener\("click", \(\) => \{ [^\n]*const at = atOf\(G\.world\); resumeStars\(at\); startLevel\(at\); \}\);/);
      expect(h, n).not.toMatch(/\$\("#playBtn"\)\.addEventListener\("click", \(\) => \{ [^\n]*startLevel\(0\); \}\);/);
      expect(h, n).toContain('"Continue at Level " + (at + 1)');
      expect(h, n).toContain('id="freshBtn">Start from Level 1 instead</button>');
      expect(h, n).toMatch(/function startLevel\(l(, fresh)?\)\{\n    keepAt\(G\.world, l\);/);
      expect(h, n).toContain("if (G.level < 2) keepAt(G.world, G.level + 1); else { keepAt(G.world, 0, Math.min(2, G.world + 1)); }");
    }
  });
  it("the save goes through the site's hand-off, named for the game, and never before the old save came back", () => {
    for (const n of K5) {
      const h = read("supabase/private-games/" + n + ".html");
      expect(h, n).toContain('const SAVE_NAME = "' + n + '", SAVE = {};');
      expect(h, n).toContain('if (!saveReady){ saveWant = true; return; }');
      expect(h, n).toContain('parent.postMessage({ ccsSave:"get", game:SAVE_NAME }, "*")');
      expect(h, n).toMatch(/set\(k, v\)\{ SAVE\[k\] = v; try \{ localStorage\.setItem\("[a-z]+-" \+ k, JSON\.stringify\(v\)\); \} catch\(e\)\{\} saveUp\(\); \}/);
      expect(/^[a-z0-9][a-z0-9-]{0,39}$/.test(n), n).toBe(true);   // index.html's gameSaveKey accepts it
    }
  });
});

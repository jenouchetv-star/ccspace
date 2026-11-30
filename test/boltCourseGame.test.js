// Bolt's Obstacle Course, the game file (supabase/private-games/bolt-course.html): its copies of the rules and levels
// stay in step with the tested sources, every narrator line has its recorded clip, and the report gets an honest
// Technology answer for each finished run.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { build, logicCopy } from "../scripts/bolt-course-build.mjs";
import { LINES, lineKey, GAME } from "../scripts/bolt-course-lines.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const html = read("supabase/private-games/bolt-course.html");
const root = {};
new Function("window", logicCopy())(root);
const B = root.BoltCourse;

describe("the game file", () => {
  it("carries fresh copies of boltCourse.js and levels.json (run node scripts/bolt-course-build.mjs)", () => {
    expect(build(html)).toBe(html);
  });
  it("opens Level 1 first and loads its art from the site", () => {
    expect(GAME.LEVELS[0].id).toBe("w1-l1");
    expect(GAME.OPEN[0]).toBe("w1-l1");
    expect(html).toContain('"/assets/games/bolt-course/art/"');
  });
  it("Bolt doesn't speak (owner, 2026-11-30: \"I don't want bolt to speak\"): no voice clips, words in the bubble only", () => {
    expect(html).not.toMatch(/function speak|bolt-course\/voice\//);
  });
  it("opens on the movie-poster landing screen: How to play, sound, Start Game (owner, 2026-11-30)", () => {
    for (const id of ['id="landing"', 'id="howBtn"', 'id="startBtn"', 'id="landSound"', 'id="howVeil"']) expect(html).toContain(id);
    expect(html).toContain("showLanding();");
    for (const f of ["cover/poster.webp", "cover/loop.mp4"]) expect(existsSync(new URL("../assets/games/bolt-course/art/" + f, import.meta.url)), f).toBe(true);
    expect(html).toMatch(/prefers-reduced-motion: reduce\)"\)\.matches\)\{\s*if \(!v\.src\)/);   // no looping clip for reduced motion
  });
  it("plays the owner's background music in every world (owner, 2026-11-30: \"use this song for now\"), from the site's sound kit", () => {
    const tracks = JSON.parse(read("assets/games/bolt-course/music/sources.json"));
    expect(html).toContain('const MUSIC_DEFAULT = "time-lapse";');
    expect(tracks["time-lapse"].page).toBe("https://pixabay.com/music/ambient-time-lapse-618598/");
    expect(existsSync(new URL("../assets/games/bolt-course/music/time-lapse.mp3", import.meta.url))).toBe(true);
    expect(html).toContain("CCSSound.samples({ [name]: { src: \"/assets/games/bolt-course/music/\" + file + \".mp3\", loop: true, music: true");
  });
  it("after climbing to the flag's height and falling below it, Bolt names the ways over the gap (owner, 2026-11-30)", () => {
    expect(html).toContain('fellGap: "I fell into the gap! Try a Jump or Rocket burst right at the edge."');
    expect(html).toContain("bolt.x > level.goal.x ? SAY.past : fellBelowGoal() || SAY.short");
    expect(html).toMatch(/function fellBelowGoal\(\)\{[\s\S]*?end\.y <= level\.goal\.y[\s\S]*?a\.at\.y <= level\.goal\.y/);
  });
  it("every art file the manifest names is there", () => {
    const man = JSON.parse(read("assets/games/bolt-course/art/manifest.json"));
    const files = [man.worlds["sunny-meadow"].backdrop, ...Object.values(man.worlds["sunny-meadow"].pieces).map((p) => p.file),
      ...Object.values(man.fx).map((f) => f.file), ...Object.values(man.bolt).map((m) => m.file)];
    for (const f of files) expect(existsSync(new URL("../assets/games/bolt-course/art/" + f, import.meta.url)), f).toBe(true);
    for (const move of ["idle", "walk", "jump", "oops", "win"]) expect(man.bolt[move], move).toBeTruthy();
  });
});

describe("Bolt's speech bubble", () => {
  it("knows every kid-friendly message the rules can give", () => {
    const src = logicCopy(), said = new Set(GAME.LOGIC_LINES);
    const calls = [...src.matchAll(/fail\("\w+",\s*([^\n]*?)\)(?:;|\))/g)].map((m) => m[1]);
    const literals = calls.flatMap((c) => [...c.matchAll(/"([^"]+)"/g)].map((m) => m[1])).filter((m) => / /.test(m));   /* messages, not mode names like "wheels" */
    for (const m of literals) expect(said.has(m), m).toBe(true);
    for (const m of [...src.matchAll(/KidFriendlyError\("\w+", null, "([^"]+)"\)/g)].map((x) => x[1])) expect(said.has(m), m).toBe(true);
    const l2 = JSON.parse(read("test/fixtures/bolt-rule-courses.json")).levels.find((l) => l.id === "w1-l2");   // a crate 3 tiles ahead
    for (const allowed of [["walk"], ["walk", "jump"], ["walk", "propeller"], ["walk", "jump", "propeller"]]) {
      const r = B.runAll(Object.assign({}, l2, { allowedBlocks: allowed }), { main: ["a", "b", "c"].map((id) => ({ id, type: "walk", dir: "right" })), myBlocks: {} });
      expect(said.has(r.error.message), r.error.message).toBe(true);
    }
  });
  it("uses no em dashes or emojis in anything it says", () => {
    for (const t of LINES) { expect(t).not.toMatch(/—/); expect(t).not.toMatch(/\p{Extended_Pictographic}/u); }
  });
});

describe("every level in the game (owner revision 2026-11-30)", () => {
  const prog = (blocks) => ({ main: blocks.map((b, i) => Object.assign({ id: "b" + i }, b)), myBlocks: {} });
  const types = (blocks) => blocks.map((b) => (b.type === "mode" ? { type: "mode", mode: b.mode } : b.feet ? { type: b.type, feet: b.feet } : { type: b.type }));
  it("all 11 levels are open, and the game opens straight on Level 1 (no intro, no Try it)", () => {
    expect(GAME.OPEN).toEqual(GAME.LEVELS.map((l) => l.id));
    expect(html).not.toMatch(/id="introVeil"|id="tryBar"|function showIntro|function demoMove/);
  });
  for (const lv of GAME.LEVELS) {
    describe(lv.id + " " + lv.title, () => {
      const smart = B.runAll(lv, prog(lv.routes[0].blocks)), other = B.runAll(lv, prog(lv.routes[1].blocks)), trap = B.runAll(lv, prog(lv.trap.blocks));
      it("the smart route: 3 stars and Expert; the other route: fewer stars, no Expert", () => {
        expect(smart.state).toBe("won"); expect(other.state).toBe("won");
        expect(GAME.starsFor(lv, lv.routes[0].blocks.length, smart.world)).toBe(3);
        expect(GAME.isExpert(lv, lv.routes[0].blocks.length, smart.world)).toBe(true);
        expect(GAME.starsFor(lv, lv.routes[1].blocks.length, other.world)).toBeLessThan(3);
        expect(GAME.isExpert(lv, lv.routes[1].blocks.length, other.world)).toBe(false);
      });
      it("too many blocks still finish, with a star less", () => {
        expect(GAME.starsFor(lv, lv.stars.maxBlocks + 1, smart.world)).toBe(2);
      });
      it("the trap fails, and the message names the block that broke", () => {
        expect(trap.state).not.toBe("won");
        const items = types(lv.trap.blocks), line = GAME.failLine(items, trap.error);
        const n = Number(trap.error.blockId.slice(1));
        expect(line.startsWith("Block " + (n + 1) + ", ")).toBe(true);
        expect(line.endsWith(trap.error.message)).toBe(true);
        expect(GAME.LOGIC_LINES).toContain(trap.error.message);   // a message the game knows
      });
      it("the report gets a Technology answer, with what the child tried when it missed", () => {
        const won = GAME.answerFor(lv, types(lv.routes[0].blocks), true, "k1");
        expect(won).toMatchObject({ game: "bolt-course", qid: "bc-" + lv.id, subject: "technology", level: "k1", correct: true, skill: "Choosing the right move" });
        expect(won.given).toBeUndefined();
        expect(GAME.answerFor(lv, [{ type: "walk" }], false, "g23")).toMatchObject({ correct: false, given: "Walk right" });
        expect(GAME.answerFor(lv, [], false, "k1").given).toBe("No blocks");
      });
    });
  }
});

describe("every open level's world has what its course needs (a missing piece once blanked Gear Garage and Helper Hill)", () => {
  const man = JSON.parse(read("assets/games/bolt-course/art/manifest.json"));
  for (const id of GAME.OPEN) {
    const lv = GAME.LEVELS.find((l) => l.id === id);
    it(id + " in " + lv.world, () => {
      const P = man.worlds[lv.world].pieces, kinds = new Set(lv.obstacles.map((o) => o.type));
      expect(P["tile-grass"] || P["tile-top"], "a ground tile").toBeTruthy();
      const plateau = !!(P["tile-top"] && P["tile-fill"]);
      if (kinds.has("wall")) expect(plateau || !!P["wall-tall"], "walls").toBe(true);
      if (kinds.has("stairs")) expect(plateau || !!P["stairs"], "stairs").toBe(true);
      if (kinds.has("ladder")) expect(!!P["ladder"], "a ladder").toBe(true);
      if (kinds.has("ramp")) expect(!!(P["tile-fill"] || P["tile-dirt"]), "ramp fill").toBe(true);
    });
  }
  it("the drawing code looks pieces up safely (no direct P[name].file)", () => {
    expect(html).not.toMatch(/P\["[a-z-]+"\]\.file/);
  });
});

describe("owner's look rules for the game (2026-11-30)", () => {
  it("no curve radius bigger than 12px (the site's shared loader keeps its own thin bar)", () => {
    const own = html.split("\n").filter((l) => !/ccsLoad|ccsl-/.test(l)).join("\n");
    for (const m of own.matchAll(/border-radius:\s*([^;}]+)/g)) {
      const v = m[1].trim();
      expect(v.endsWith("px") && parseFloat(v) <= 12, "border-radius: " + v).toBe(true);
    }
  });
  it("a flag on a high goal is never cut off: the course keeps room above it (owner: \"the flag is being covered\")", () => {
    expect(html).toContain("const head = level ? Math.max(0, 0.95 - level.goal.y) : 0;");
    expect(html).toMatch(/cv\.height \/ \(g\.height \+ head\)/);
    for (const lv of GAME.LEVELS) expect(lv.goal.y, lv.id).toBeGreaterThanOrEqual(0);   // a goal above the top row would need more room
  });
  it("the flag's pole stays put: every frame is lined up on the pole", () => {
    const man = JSON.parse(read("assets/games/bolt-course/art/manifest.json"));
    expect(man.fx.flag.poleX).toHaveLength(man.fx.flag.frames);
    expect(html).toContain("fl.poleX[fi]");
  });
});

/* level 5 test (owner, 2026-11-30: "test bolt's level 5 and fix the bugs"): on a phone held sideways (about 844 x 390) a
   level with more than 10 slots wrapped its program into 3 rows over the course, and Play and Step went off screen */
describe("phones held sideways", () => {
  const short = (html.match(/@media \(max-height: ?520px\)\{([\s\S]*?)\n\}/) || [])[1] || "";
  it("have their own compact layout", () => {
    expect(short, "a max-height:520px block").not.toBe("");
  });
  it("keep the program on one row that swipes sideways, even on levels with many slots", () => {
    expect(short).toMatch(/\.slots, \.slots\.wrap\{[^}]*flex-wrap:nowrap[^}]*overflow-x:auto/);
  });
  it("keep Play and the other controls on screen beside the program", () => {
    expect(short).toMatch(/\.ctl\{[^}]*height:\s*4\dpx/);
    expect(short).toMatch(/\.speed\{\s*display:none/);
  });
});

/* owner, 2026-11-30: "yes add the wheels message" (Chike tapped Wheels 3 to 5 times in a row; each extra one did nothing
   but took a slot) */
describe("a Wheels or Legs block that changes nothing", () => {
  const level = GAME.LEVELS.find((l) => l.id === "w1-l5");
  const prog = (keys) => ({ main: keys.map((k, i) => Object.assign({ id: "b" + i }, k === "wh" ? { type: "mode", mode: "wheels" } : k === "lg" ? { type: "mode", mode: "legs" } : { type: "walk", dir: "right" })) });
  it("is marked in the run, and still never fails the program", () => {
    const r = B.runAll(level, prog(["w", "wh", "wh", "lg", "lg"]));
    expect(r.actions.map((a) => a.same || false)).toEqual([false, false, true, false, true]);
    expect(r.actions.every((a) => a.ok)).toBe(true);
  });
  it("makes Bolt say so, and the line has its words in the game", () => {
    expect(html).toContain('wheelsAlready: "My wheels are already on!"');
    expect(html).toContain('legsAlready: "My legs are already out!"');
    expect(html).toMatch(/if \(a\.same\)\{ say\(a\.at\.mode === "wheels" \? SAY\.wheelsAlready : SAY\.legsAlready\)/);
  });
});

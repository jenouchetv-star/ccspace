// Grade adjust: the site hands the picked child's grade to games (index.html's progressPickedGrade and
// openGameStage), and every game reads it with the same one-line snippet (assets/lib/childGrade.snippet.js).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { recordTarget, childGradeFrom, withChildGrade, withChildName, activityFitsGrade, difficultyDistance, findAgeForGrade, gradeLabel } from "../assets/lib/progress.js";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const SNIPPET_LINE = 'const CCS_CHILD_GRADE = (() => { try { const raw = window.CCS_GRADE ?? new URLSearchParams(location.search).get("grade"); const n = typeof raw === "number" ? raw : /^[0-6]$/.test(String(raw)) ? Number(raw) : NaN; return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null; } catch (_e) { return null; } })();';
const snippet = readFileSync(new URL("../assets/lib/childGrade.snippet.js", import.meta.url), "utf8");

/** The games that start at the picked child's grade. Tasks 4 to 7 add each game file here. */
const GAME_FILES = ["games/balloon-pop-math.html", "games/spelling-detective.html", "games/chrono-billiards.html", "games/echo-matrix.html", "games/word-quest.html", "games/maze-quest.html",
  "supabase/private-games/math-robot.html", "supabase/private-games/number-dash.html", "supabase/private-games/remote-lunar-salvage.html",
  "supabase/private-games/solar-system-sandbox.html"];

/** The text of one top-level function in index.html (plain or async), from its name to the closing brace at the start of a line. */
function fn(name) {
  let start = index.indexOf("async function " + name + "(");
  if (start < 0) start = index.indexOf("function " + name + "(");
  if (start < 0) return "";
  const end = index.indexOf("\n}\n", start);
  return index.slice(start, end + 2);
}

describe("progressPickedGrade", () => {
  const make = ({ session = "s", playing = "", children = null } = {}) =>
    new Function("ProgressState", "recordTarget", "portalSavedSession", "progressPlaying", "childGradeFrom",
      fn("progressPickedGrade") + "; return progressPickedGrade;")(
      { children }, recordTarget, () => session, () => playing, childGradeFrom);
  const kids = [{ id: "k1", name: "Ada", grade: 3 }, { id: "k2", name: "Bo", grade: 0 }, { id: "k3", name: "Cy", grade: 9 }];

  it("is the picked child's grade", () => {
    expect(make({ playing: "k1", children: kids })()).toBe(3);
    expect(make({ playing: "k2", children: kids })()).toBe(0);
  });

  it("is null for visitors, the grown-up, no pick, children not loaded yet, or a bad grade", () => {
    expect(make({ session: "", playing: "k1", children: kids })()).toBeNull();
    expect(make({ playing: "grownup", children: kids })()).toBeNull();
    expect(make({ playing: "", children: kids })()).toBeNull();
    expect(make({ playing: "gone", children: kids })()).toBeNull();
    expect(make({ playing: "k1", children: null })()).toBeNull();
    expect(make({ playing: "k1", children: [] })()).toBeNull();
    expect(make({ playing: "k3", children: kids })()).toBeNull();
  });

  it("is synchronous: it never loads the children", () => {
    expect(fn("progressPickedGrade")).not.toMatch(/async|await|progressKids|progressLoadChildren|portalCall/);
  });
});

describe("openGameStage", () => {
  const games = { "game-a": { id: "game-a", title: "A", path: "games/a.html" }, "game-p": { id: "game-p", title: "P", hasFile: true } };
  const HTML = "<!doctype html><html><head><script>start()</script></head><body></body></html>";
  async function opened(record, grade, name = "", locked = false) {
    let staged = null;
    const modal = { innerHTML: "" };
    const open = new Function(
      "db", "loadGameHtml", "toast", "$", "gameStage", "rootAssetPaths", "document", "drawIcons",
      "siteGrade", "withChildGrade", "closeGameStage", "progressPickedName", "withChildName",
      "gameStageLoadingTimer", "gameStageLoaded", "GAMESTAGE_LOAD_T0", "gameStageCoverFit", "withLoaderHandoff", "gameStageHandoff", "gradeLocked", "withSound", "siteSoundOn", "paintStageSound", "withFlags", "location",
      fn("openGameStage") + "; return openGameStage;",
    )(
      { find: (_t, id) => games[id] || null }, async () => HTML, () => {},
      (sel) => (sel === "#modal-root" ? modal : sel === ".gamestage" ? {} : null), (g) => { staged = g; return ""; }, () => {},
      { body: { classList: { add() {} } } }, () => {}, () => grade, withChildGrade, () => {}, () => name, withChildName,
      () => {}, () => {}, 0, () => {}, (h) => h, () => {}, () => locked, (h) => h, () => false, () => {}, (h) => h, { search: "" },
    );
    await open(record);
    return staged;
  }

  it("adds the grade only for a picked child", async () => {
    // no picked child: everything as today
    expect((await opened("game-a", null)).path).toBe("games/a.html");
    expect((await opened("game-p", null)).srcdoc).toBe(HTML);
    expect((await opened({ id: "portal", title: "X", hasFile: true, srcdoc: HTML }, null)).srcdoc).toBe(HTML);
    // a picked child in 3rd grade
    expect((await opened("game-a", 3)).path).toBe("games/a.html?grade=3");
    expect((await opened({ id: "portal", title: "X", path: "games/b.html?x=1" }, 3)).path).toBe("games/b.html?x=1&grade=3");
    expect((await opened("game-p", 3)).srcdoc.startsWith("<!doctype html><html><head><script>window.CCS_GRADE=3;</script><script>start()")).toBe(true);
    const priv = await opened({ id: "portal", title: "X", hasFile: true, srcdoc: HTML }, 0);
    expect(priv.srcdoc).toBe(HTML.replace("<head>", "<head><script>window.CCS_GRADE=0;</script>"));
  });

  it("gives a private game the picked child's name, and never puts a name in an address (owner, 2026-11-24)", async () => {
    const p = await opened("game-p", 3, "Maya");
    expect(p.srcdoc).toContain('<script>window.CCS_NAME="Maya";</script>');
    expect(p.srcdoc).toContain("<script>window.CCS_GRADE=3;</script>");
    expect(p.srcdoc.indexOf("CCS_NAME")).toBeLessThan(p.srcdoc.indexOf("start()"));
    expect((await opened("game-a", 3, "Maya")).path).toBe("games/a.html?grade=3");
    expect((await opened({ id: "book-x", title: "B", path: "books/reader.html?story=book-x" }, 3, "Maya")).path).not.toContain("Maya");
    expect((await opened({ id: "studio-art", title: "Art", bare: true, hasFile: true, srcdoc: HTML }, 3, "Maya")).srcdoc).toBe(HTML);
    expect((await opened("game-p", null, "")).srcdoc).toBe(HTML);
  });

  it("tells a game the grade is the signed-in child's own, never a book, a studio app or an unlocked grade (owner, 2026-12-16)", async () => {
    expect((await opened("game-a", 2, "", true)).path).toBe("games/a.html?grade=2&gradeLock=1");
    expect((await opened({ id: "portal", title: "X", path: "/games/b.html?x=1#top" }, 4, "", true)).path).toBe("/games/b.html?x=1&grade=4&gradeLock=1#top");
    expect((await opened("game-a", 2, "", false)).path).toBe("games/a.html?grade=2");
    const priv = await opened("game-p", 2, "", true);
    expect(priv.srcdoc).toBe(HTML.replace("<head>", "<head><script>window.CCS_GRADE=2;window.CCS_GRADE_LOCK=true;</script>"));
    expect((await opened("game-p", 2, "", false)).srcdoc).not.toContain("CCS_GRADE_LOCK");
    // a book has no grade picker: the grade, never the lock
    expect((await opened({ id: "book-x", title: "B", path: "books/reader.html?story=book-x" }, 2, "", true)).path).toBe("books/reader.html?story=book-x&grade=2");
    const studio = { id: "studio-art", title: "Art", bare: true, hasFile: true, srcdoc: HTML };
    expect((await opened(studio, 2, "", true)).srcdoc).toBe(HTML);
    // no grade: nothing at all, even if the lock were asked for
    expect((await opened("game-a", null, "", true)).path).toBe("games/a.html");
  });

  it("adds it to a book, for its questions at the end (owner, 2026-11-23), but never to a studio app or anything outside games/ and books/", async () => {
    const book = { id: "book-x", title: "B", path: "books/reader.html?story=book-x&read=1" };
    expect((await opened(book, 3)).path).toBe("books/reader.html?story=book-x&read=1&grade=3");
    const studio = { id: "studio-art", title: "Art", bare: true, path: "assets/apps/art-space.html" };
    expect((await opened(studio, 3)).path).toBe(studio.path);
    const lesson = { id: "x", title: "L", path: "assets/lessons/example.html" };
    expect((await opened(lesson, 3)).path).toBe(lesson.path);
    const outside = { id: "portal", title: "O", path: "https://example.org/games/x.html" };
    expect((await opened(outside, 3)).path).toBe(outside.path);
  });
});

describe("Start over", () => {
  it("keeps the grade: a private game's sealed code, with the grade script, is set again as it is", () => {
    const src = index.replace(/\r\n/g, "\n");
    const at = src.indexOf('  "game-reload": () => {');
    const handler = src.slice(src.indexOf("() =>", at), src.indexOf("\n  },\n", at) + 4);
    const srcdoc = withChildGrade("<!doctype html><html><head><script>start()</script></head><body></body></html>", 2);
    const attrs = new Map([["srcdoc", srcdoc]]);
    const sets = [];
    const frame = {
      src: "", hasAttribute: (n) => attrs.has(n), getAttribute: (n) => attrs.get(n),
      setAttribute: (n, v) => { sets.push([n, v]); attrs.set(n, v); },
      contentWindow: { location: { reload: () => sets.push(["reload"]) } },
    };
    const reload = new Function("$", "return (" + handler + ");")((sel) => (sel === "#gamestage-frame" ? frame : null));
    reload();
    expect(sets).toEqual([["srcdoc", srcdoc]]);
    expect(attrs.get("srcdoc")).toContain("<script>window.CCS_GRADE=2;</script>");
  });
});

describe("the child-grade snippet", () => {
  it("the snippet file is the one every game uses", () => {
    expect(snippet.replace(/\r\n/g, "\n")).toBe(SNIPPET_LINE + "\n");   // a Windows checkout may end the line with CRLF
    expect(snippet).not.toMatch(/—/);
    for (const file of GAME_FILES) {
      const src = readFileSync(new URL("../" + file, import.meta.url), "utf8");
      expect(src.includes(SNIPPET_LINE), file).toBe(true);
    }
  });

  it("reads the grade the site passes, and ignores anything else", () => {
    const run = (win, search) => new Function("window", "location", snippet + "; return CCS_CHILD_GRADE;")(win, { search });
    expect(run({ CCS_GRADE: 3 }, "")).toBe(3);
    expect(run({ CCS_GRADE: 0 }, "?grade=5")).toBe(0);
    expect(run({}, "?grade=5")).toBe(5);
    expect(run({}, "?x=1&grade=0")).toBe(0);
    for (const bad of ["", "?grade=", "?grade=7", "?grade=2.5", "?grade=abc", "?grade=-1", "?grade=03"]) {
      expect(run({}, bad), bad).toBeNull();
    }
    expect(run({ CCS_GRADE: 7 }, "")).toBeNull();
    expect(run({ CCS_GRADE: 2.5 }, "")).toBeNull();
    // a page with no way to read its address still starts
    expect(new Function("window", snippet + "; return CCS_CHILD_GRADE;")({})).toBeNull();
  });
});

describe("activities fit the child's age first", () => {
  const act = (id, ageMin, ageMax, difficulty, title) => ({ id, title: title || id, ageMin, ageMax, difficulty });
  const order = new Function("activityFitsGrade", "difficultyDistance", fn("gradeOrderActivities") + "; return gradeOrderActivities;")(activityFitsGrade, difficultyDistance);
  const tagFor = (g) => new Function("progressPickedGrade", "activityFitsGrade", "gradeLabel", "E", "ic", fn("gradeTagHTML") + "; return gradeTagHTML;")(
    () => g, activityFitsGrade, gradeLabel, (x) => String(x), () => "<svg></svg>");

  it("fitting activities come first for a picked child", () => {
    const list = [act("hard", 6, 10, "challenge"), act("fit", 6, 10, "medium"), act("easy", 6, 10, "easy"), act("old", 11, 14, "medium"), act("fit2", 7, 9, "medium")];
    // 2nd grade: ages 7-8, medium. Fitting first (given order), then the rest nearest in difficulty, ties in the given order.
    expect(order(list, 2).map((a) => a.id)).toEqual(["fit", "fit2", "old", "hard", "easy"]);
  });

  it("an activity without ages is not tagged", () => {
    const tag = tagFor(2);
    expect(tag({ id: "x", difficulty: "medium" })).toBe("");
    expect(tag({ id: "x", ageMin: 6, ageMax: 9 })).toBe("");
    expect(tag(act("x", 6, 9, "medium"))).toContain("Good for 2nd grade");
    expect(tagFor(0)(act("x", 4, 6, "easy"))).toContain("Good for Kindergarten");
    expect(tag(act("x", 6, 9, "medium"))).toContain("chip--sun");
  });

  it("no pick: same order and no tag", () => {
    const list = [act("b", 6, 10, "challenge"), act("a", 6, 10, "medium")];
    expect(order(list, null)).toBe(list);
    expect(tagFor(null)(act("x", 6, 9, "medium"))).toBe("");
    // the Create list sorts before paging, only through the one helper
    expect(fn("viewCreate")).toMatch(/gradeOrderActivities\(list, progressPickedGrade\(\)\)/);
    expect(fn("activityCard")).toMatch(/gradeTagHTML\(a\)/);
  });

  it("the finder age is filled in", () => {
    const make = (g, finder, auto = false) => {
      const AppState = { finder, finderAgeAuto: auto };
      new Function("AppState", "progressPickedGrade", "findAgeForGrade", fn("finderFillAge") + "; finderFillAge();")(AppState, () => g, findAgeForGrade);
      return AppState;
    };
    expect(make(0, { age: "" }).finder.age).toBe("3-5");
    expect(make(2, { age: "" }).finder.age).toBe("6-8");
    expect(make(5, { age: "" }).finder.age).toBe("9-12");
    expect(make(2, { age: "3-5" }).finder.age).toBe("3-5");
    expect(make(null, { age: "" }).finder.age).toBe("");
    expect(make(2, { age: "" }, true).finder.age).toBe("");
    expect(index).toMatch(/"find-clear": \(\) => \{[\s\S]*?finderAgeAuto = false/);
  });
});

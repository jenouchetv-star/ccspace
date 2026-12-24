// A signed-in child already has a grade, so nobody asks for it again (owner, 2026-12-16: "when child is signed in, no
// need to show the grade picker"). The site hides its grade pill and tells games the grade is the child's own
// (?gradeLock=1, or window.CCS_GRADE_LOCK in a private game's sealed code); every game with a grade picker hides it then.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { gradeLockFrom, siteGradeFrom, withChildGrade, gradeLabel, gradeShortLabel, GRADE_LABELS } from "../assets/lib/progress.js";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const html = read("index.html");
/** One top-level function of index.html, from "function name(" to the next top-level function. */
const fn = (name) => {
  const at = html.indexOf("function " + name + "(");
  return html.slice(at, html.indexOf("\nfunction ", at + 1)).replace(/\nasync$/, "");
};
const LOCK_LINE = 'const CCS_GRADE_LOCKED = CCS_CHILD_GRADE !== null && (() => { try { return window.CCS_GRADE_LOCK === true || new URLSearchParams(location.search).get("gradeLock") === "1"; } catch (_e) { return false; } })();';
const CHILD_LINE = read("assets/lib/childGrade.snippet.js").trim();

describe("when the grade is the signed-in child's", () => {
  it("a child is picked and the grade games open at is theirs", () => {
    expect(gradeLockFrom(null, 2)).toBe(true);
    expect(gradeLockFrom(null, 0)).toBe(true);
    expect(gradeLockFrom(null, 6)).toBe(true);           // a 6th grader plays 5th, still their own
    expect(gradeLockFrom(3, 3)).toBe(true);              // the device's pick is the child's grade anyway
  });

  it("never without a picked child, or when this device picked another grade or Any grade", () => {
    expect(gradeLockFrom(null, null)).toBe(false);
    expect(gradeLockFrom(2, null)).toBe(false);
    expect(gradeLockFrom("any", null)).toBe(false);
    expect(gradeLockFrom(4, 2)).toBe(false);
    expect(gradeLockFrom("any", 2)).toBe(false);
    expect(gradeLockFrom(null, 9)).toBe(false);
    // the rule is siteGradeFrom's: locked exactly when the site grade is the child's
    for (const pick of [null, "any", 0, 2, 5]) for (const child of [null, 0, 2, 5]) {
      expect(gradeLockFrom(pick, child)).toBe(child !== null && siteGradeFrom(pick, child) === child);
    }
  });

  it("a private game's sealed code gets window.CCS_GRADE_LOCK with the grade, once, before its own scripts", () => {
    const game = "<!doctype html><html><head><script>start()</script></head><body></body></html>";
    const locked = withChildGrade(game, 2, true);
    expect(locked).toBe(game.replace("<head>", "<head><script>window.CCS_GRADE=2;window.CCS_GRADE_LOCK=true;</script>"));
    expect(withChildGrade(locked, 2, true)).toBe(locked);
    // opened again without the lock (or at another grade): the old tag goes, never two
    const unlocked = withChildGrade(locked, 3);
    expect(unlocked).toBe(game.replace("<head>", "<head><script>window.CCS_GRADE=3;</script>"));
    expect(withChildGrade(unlocked, 3, true).match(/CCS_GRADE=/g)).toHaveLength(1);
    // only a real true locks it, and never without a grade
    expect(withChildGrade(game, 2, "yes")).not.toContain("CCS_GRADE_LOCK");
    expect(withChildGrade(game, null, true)).toBe(game);
  });
});

describe("the site's grade pill", () => {
  const pill = (locked, grade = 2) => new Function("siteGrade", "GRADE_LABELS", "gradeLabel", "gradeShortLabel", "ic", "E", "gradeLocked",
    fn("gradePickHTML") + "; return gradePickHTML();")(() => grade, GRADE_LABELS, gradeLabel, gradeShortLabel, () => "<svg></svg>", String, () => locked);

  it("is hidden while a signed-in child's grade is in use, and shows as today otherwise", () => {
    expect(pill(true)).toMatch(/^<label class="gradepick" hidden>/);
    expect(pill(false)).toMatch(/^<label class="gradepick">/);
    expect(pill(false, null)).toContain('<option value="any" selected>Any grade</option>');
    expect(html).toContain(".gradepick[hidden]{ display:none; }");   // the pill's own display would otherwise show it
  });

  it("comes back, or steps aside, in place when a child is picked or unpicked", () => {
    expect(fn("gradePickPaint")).toContain("pick.hidden = gradeLocked();");
    expect(fn("gradeLocked")).toContain("gradeLockFrom(gradePickStored(), progressPickedGrade())");
  });

  it("games are told only when the grade is the child's, and books never (they have no picker)", () => {
    const open = fn("openGameStage");
    expect(open).toContain("const lock = gradeLocked();");
    expect(open).toContain("withChildGrade(g.srcdoc, grade, lock)");
    expect(open).toContain('lock && /^\\/?games\\//.test(base) ? "&gradeLock=1" : ""');
  });
});

describe("the games' lock snippet", () => {
  const snippet = read("assets/lib/gradeLock.snippet.js");
  const run = (win, search) => new Function("window", "location", CHILD_LINE + "\n" + snippet + "; return CCS_GRADE_LOCKED;")(win, { search });

  it("is one line, the one every game uses", () => {
    expect(snippet.replace(/\r\n/g, "\n")).toBe(LOCK_LINE + "\n");
  });

  it("is on only with a real grade and the site's lock", () => {
    expect(run({ CCS_GRADE: 2, CCS_GRADE_LOCK: true }, "")).toBe(true);
    expect(run({}, "?grade=2&gradeLock=1")).toBe(true);
    expect(run({}, "?lesson=x&grade=0&gradeLock=1")).toBe(true);
    expect(run({ CCS_GRADE: 2 }, "")).toBe(false);
    expect(run({}, "?grade=2")).toBe(false);
    expect(run({}, "?gradeLock=1")).toBe(false);                   // no grade: the picker stays
    expect(run({ CCS_GRADE_LOCK: true }, "")).toBe(false);
    expect(run({ CCS_GRADE: 9, CCS_GRADE_LOCK: true }, "")).toBe(false);
    expect(run({ CCS_GRADE: 2, CCS_GRADE_LOCK: "true" }, "")).toBe(false);
    expect(run({}, "?grade=2&gradeLock=0")).toBe(false);
  });
});

/* Every game that reads the grade: what it hides when the grade is the signed-in child's. */
const PICKERS = {
  "games/balloon-pop-math.html": ['if (CCS_GRADE_LOCKED){ $("gradeBtn").style.display = "none"; $("regrade").style.display = "none"; }'],
  "games/chrono-billiards.html": ["if (CCS_GRADE_LOCKED) show = false;", "if (CCS_GRADE_LOCKED){ fixed.hidden = false; return; }"],
  "games/echo-matrix.html": ["if (CCS_GRADE_LOCKED) show = false;", "if (CCS_GRADE_LOCKED){ fixed.hidden = false; return; }"],
  "games/word-quest.html": ["if (CCS_GRADE_LOCKED) show = false;", "if (CCS_GRADE_LOCKED){ fixed.hidden = false; return; }"],
  "games/maze-quest.html": ["if (CCS_GRADE_LOCKED) show = false;", "if (CCS_GRADE_LOCKED) { fixed.hidden = false; return; }"],
  "games/spelling-detective.html": ["if (CCS_GRADE_LOCKED) gradeButton.style.display = 'none';",
    "if (!CCS_GRADE_LOCKED) { try { localStorage.setItem(GRADE_KEY, g.id); } catch (e) {} }"],
  "games/lesson-player.html": ['document.querySelector(".pickh").hidden = CCS_GRADE_LOCKED; $("grades").hidden = CCS_GRADE_LOCKED; $("who").hidden = CCS_GRADE_LOCKED;',
    "chip.hidden = CCS_GRADE_LOCKED;", 'if (CCS_GRADE_LOCKED) $("bGrade").parentElement.hidden = true;'],
  "supabase/private-games/number-dash.html": ['$("grade-chip").hidden = true;', 'document.querySelector(".grade-fixed__change").hidden = true;',
    'for (const id of ["pause-levels", "over-levels"]){ $(id).hidden = true; $(id).previousElementSibling.hidden = true; }',
    ".levels[hidden], .step[hidden], .grade-chip[hidden], .grade-fixed__change[hidden] { display:none; }"],
  "supabase/private-games/remote-lunar-salvage.html": ['if (CCS_GRADE_LOCKED) document.body.classList.add("grade-locked");',
    "body.grade-locked #bChangeGrade, body.grade-locked #gradeRow2, body.grade-locked #gradeQ2{display:none !important}"],
  "supabase/private-games/solar-system-sandbox.html": ["gradeLock: CCS_GRADE_LOCKED,", "(env.gradeLock ? '' : '<button class=\"tlink\" data-act=\"change\">Change</button>')"],
};
/* the K-5 learning games: the whole "Your grade" section of the title card */
for (const k5 of ["code-the-path", "coin-catch", "color-mix-maze", "melody-flyer", "mental-math-rally", "skip-count-bounce", "sort-the-river", "spelling-summit"]) {
  PICKERS["supabase/private-games/" + k5 + ".html"] = ['$("#gradePicks").closest(".sec").hidden = CCS_GRADE_LOCKED;'];
}
/* these never show grade buttons once a grade is passed at all (owner, 2026-12-01), so a lock changes nothing */
const ALREADY_HIDDEN = ["games/tell-time.html", "games/write-with-yuna.html"];
/* these read the grade but have no grade picker to hide */
const READ_ONLY = ["supabase/private-games/math-robot.html", "supabase/private-games/bolt-course.html", "books/reader.html", "supabase/private-games/ribbon-road.html"];

describe("every game with a grade picker hides it when locked", () => {
  it("each one reads the lock with the shared line and hides its picker", () => {
    for (const [file, bits] of Object.entries(PICKERS)) {
      const src = read(file);
      expect(src.includes(LOCK_LINE), file + ": the lock line").toBe(true);
      expect(src.indexOf(LOCK_LINE), file + ": after the grade line").toBeGreaterThan(src.indexOf(CHILD_LINE));
      for (const bit of bits) expect(src.includes(bit), file + ": " + bit).toBe(true);
    }
  });

  it("Star Catcher (its own older grade line) hides the grade set and its words", () => {
    const src = read("supabase/private-games/star-catcher.html");
    expect(src).toContain('try { return window.CCS_GRADE_LOCK === true || new URLSearchParams(location.search).get("gradeLock") === "1"; } catch (_e) { return false; }');
    expect(src).toContain("var GRADE_LOCKED = START_GRADE != null && (function(){");
    expect(src).toContain('$("gradeSet").hidden = GRADE_LOCKED;');
    expect(src).toContain('<fieldset class="field-set" id="gradeSet"><legend>Your grade</legend>');
    expect(src).toContain('"Pick a subject to start." : "Pick your grade and a subject to start."');
  });

  it("the games that never show a picker with a grade, and the ones that only read it", () => {
    for (const file of ALREADY_HIDDEN) {
      const src = read(file);
      expect(src, file).toContain("const CHILD_PICKED = CCS_CHILD_GRADE !== null;");
      expect(src, file).toContain('$("grades").hidden = CHILD_PICKED;');
    }
    for (const file of READ_ONLY) expect(read(file), file).not.toMatch(/data-act="change"|id="grades"|Pick your grade/);
  });

  it("every game the site tags with the grade is one of these", () => {
    const list = html.split("const GRADE_GAMES = [")[1].split("];")[0].match(/"[^"]+"/g).map((s) => s.slice(1, -1));
    const FILE_OF = { "math-runner": "number-dash", "how-to-build-your-own-math-robot": "math-robot" };
    const known = Object.keys(PICKERS).concat(ALREADY_HIDDEN, READ_ONLY, ["supabase/private-games/star-catcher.html"]);
    for (const slug of list) {
      const name = FILE_OF[slug] || slug;
      expect(known.some((f) => f.endsWith("/" + name + ".html")), slug).toBe(true);
    }
  });
});

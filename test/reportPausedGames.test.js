import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* Bolt's Obstacle Course is left out of the parent report until its bugs are fixed (owner, 2026-11-30: "don't report
   anything from this game until all of the bugs are fixed"): its answers and days are dropped when a report loads, and
   new answers from it are not sent. */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grab = (start) => { const i = html.indexOf(start); expect(i, start).toBeGreaterThan(-1); return html.slice(i, html.indexOf("\n}\n", i) + 2); };

const src = html.match(/const REPORT_PAUSED_GAMES = [^\n]+\n/)[0]
  + html.match(/const reportPausedId = [^\n]+\n/)[0]
  + grab("function reportWithoutPausedGames(r){");
const { reportWithoutPausedGames, reportPausedId } = new Function(src + "; return { reportWithoutPausedGames, reportPausedId };")();

describe("paused games stay out of the parent report", () => {
  it("Bolt's Obstacle Course is paused, by any of its names", () => {
    for (const id of ["bolt-course", "game-bolt-course", "pg-bolt-course"]) expect(reportPausedId(id), id).toBe(true);
    for (const id of ["solar-system-sandbox", "float-the-board", "bolt-courses", ""]) expect(reportPausedId(id), id).toBe(false);
  });
  it("drops its answers, days and missed questions, and keeps everything else", () => {
    const r = reportWithoutPausedGames({
      ok: true,
      // the server's short fields (kid-progress answerRows): g is the game
      answerRows: [{ g: "bolt-course", q: "bc-5", s: "technology", c: false }, { g: "solar-system-sandbox", q: "t1", s: "science", c: true }],
      days: [{ item_id: "bolt-course", kind: "game" }, { item_id: "game-bolt-course", kind: "game" }, { item_id: "float-the-board", kind: "game" }],
      answers: { bySubject: {}, missed: [{ game: "bolt-course" }, { game: "pop-quiz" }] },
      progress: { a: 1 },
    });
    expect(r.answerRows.map(x => x.g)).toEqual(["solar-system-sandbox"]);
    expect(r.days.map(x => x.item_id)).toEqual(["float-the-board"]);
    expect(r.answers.missed.map(x => x.game)).toEqual(["pop-quiz"]);
    expect(r.progress).toEqual({ a: 1 });
  });
  it("filters on the field the server really sends (kid-progress answerRows names the game g)", () => {
    const server = readFileSync(new URL("../supabase/functions/kid-progress/index.ts", import.meta.url), "utf8");
    expect(server).toContain("{ g: r.game, q: r.qid, s: r.subject");
    expect(server).toMatch(/missed: misses\.slice\(0, REPORT_MISSED\)\.map\(\(m\) => \(\{ game: m\.game/);
    expect(html).toContain('r.answerRows = keep(r.answerRows, "g");');
  });
  it("a report with nothing to filter still loads", () => {
    expect(reportWithoutPausedGames({ ok: true })).toEqual({ ok: true });
  });
  it("is applied when a report loads, and new answers from the game are not sent", () => {
    expect(html).toContain("Object.assign(reportWithoutPausedGames(r), { loadedAt: Date.now() })");
    expect(grab("async function progressGameAnswer(ev){")).toContain('(typeof reportPausedId === "function" && reportPausedId(a.game))) return;');
  });
});

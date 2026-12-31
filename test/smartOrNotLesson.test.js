// Smart or Not? (games/smart-or-not.html, 2026-12-30): a five-part Technology lesson on the shared lesson shell, hosted by
// Chike. It teaches before it asks, its sorting machine (Sorta) can be trained for every Part 2 question and each Part 3
// mistake has exactly one wrong placement and a fix that works, every line Chike says is listed (and recorded), it sends
// the parent report levels it accepts, and its pictures, badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/smart-or-not.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, IT, TRAIN, OOPS, T, truth, sortAll, sortOne, trainResult, fixWorks, oopsWrong, PARTS, GEN, BANDS });", ctx);
  return ctx;
}

describe("Smart or Not?", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Chike as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Smart or Not? | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Can It or Can't It?", "Train It", "Oops, Sorta!", "Check It, Keep It Safe", "Your Own Sorter"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/chike-explain.webp");
    expect(page).toContain('<span class="tag">Technology</span>');
    expect(page).not.toMatch(/poses\/web\/(kiyah|mateo|zech|yuna)-/);
    expect(page).not.toMatch(/>\s*Play\s*</);
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toMatch(/function miss\(given, pics, text\)\{ answer\(false, given\); await reteach\(pics, text\);/);
  });

  it("can train Sorta for every Part 2 question with the examples given", () => {
    const m = model();
    for (const band of m.BANDS) m.TRAIN[band].forEach((t, k) => {
      const all = m.T(t.pool.filter((x) => m.truth(x) === "yes"), t.pool.filter((x) => m.truth(x) === "no"));
      expect(m.trainResult(band, t, all).ok, `${band} ${k}`).toBe(true);
    });
  });

  it("puts exactly one item in the wrong bin in every Part 3 question, and the first fix works while the others don't", () => {
    const m = model();
    for (const band of m.BANDS) m.OOPS[band].forEach((q, k) => {
      expect(m.oopsWrong(q).length, `${band} ${k}`).toBe(1);
      expect(q.fixes.map((f) => m.fixWorks(q, f)), `${band} ${k}`).toEqual(q.fixes.map((_f, i) => i === 0));
    });
  });

  it("matches the worked examples Chike shows", () => {
    const m = model();
    const bin = (yes, no, id) => m.sortOne(m.T(yes, no), id).bin;
    /* K-1: a round button goes to Wheels until a button is shown in Not wheels */
    expect(bin(["wheel-blue", "wheel-yellow"], ["spring-small", "spring-long", "battery"], "button")).toBe("yes");
    expect(bin(["wheel-blue", "wheel-yellow"], ["spring-small", "spring-long", "battery", "button"], "button")).toBe("no");
    /* 4-5: green maples only send a red maple to Oak; one red maple fixes it */
    expect(bin(["maple-green-big", "maple-green-small"], ["oak-green-big", "oak-red-big"], "maple-red-big")).toBe("no");
    expect(bin(["maple-green-big", "maple-green-small", "maple-red-small"], ["oak-green-big", "oak-red-big"], "maple-red-big")).toBe("yes");
  });

  it("makes five questions for every part and band", () => {
    const m = model();
    for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      for (const q of qs) expect(typeof q.type).toBe("string");
    }
  });

  it("lists every line Chike says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(200);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/smart-or-not-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-smart-or-not", subject: "technology"');
    const msg = { ccsAnswer: { game: "lesson-smart-or-not", subject: "technology", hints: 0, qid: "sn-train-train-0", level: "g23", correct: true,
      question: "Train Sorta", answer: "right", given: "trained", tries: 0, skill: "train" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and the child's sorters on this device, and sorters are never scored", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-smart-or-not-badges";');
    expect(page).toContain('const SORTER_KEY = "ccs-smart-or-not-sorters";');
    expect(page).toContain("const okSorter = (x) =>");
    const m = model();
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/smart-or-not/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its painted pictures, worksheet art, banner and worksheet", () => {
    const m = model();
    for (const f of ["sorta", "bin-blue", "bin-yellow", "padlock", "house", "heart", "calculator", "stopwatch", "window-rain", "clipboard", "field-guide", "magnifier", "scale", "camera"])
      expect(existsSync(new URL(`assets/learning/smart-or-not/${f}.webp`, root)), f).toBe(true);
    for (const [id, it] of Object.entries(m.IT)) expect(existsSync(new URL(`assets/learning/smart-or-not/${it.pic}.webp`, root)), id).toBe(true);
    for (const f of ["sorta", "bins", "wheel", "spring", "button", "apple", "banana", "carrot", "maple", "oak", "magnifier", "padlock"])
      expect(existsSync(new URL(`assets/worksheets/art/sn-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/smart-or-not.webp");
    const ws = read("worksheets/smart-or-not.html");
    expect(ws.includes("\r\n")).toBe(false);
    expect(ws).toContain('mount({ slug: "smart-or-not", title: "Smart or Not?", subject: "technology", friend: "chike", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });
});

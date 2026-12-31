// Zech's Paper Bridge (games/paper-bridge.html, 2026-12-30): a five-part Engineering lesson on the shared lesson shell.
// It teaches before it asks, its bridge model and every goal add up, every line Zech says is listed (and recorded), it
// sends the parent report levels it accepts, and its pictures, badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/paper-bridge.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, holds, Br, GOALS, solutions, meetsGoal, PARTS, GEN, BANDS, LINE, STORY });", ctx);
  return ctx;
}

describe("Zech's Paper Bridge", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Zech as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Zech's Paper Bridge | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Fold It Strong", "Span and Load", "Fair Test", "Make It Stronger", "Your Own Bridge"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/zech-explain.webp");
    expect(page).toContain('<span class="tag">Engineering</span>');
    expect(page).not.toMatch(/Mateo|Kiyah's voice|fan test|book test/);
    expect(page).not.toMatch(/>\s*Play\s*</);
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toContain("function miss(given, hint){ answer(false, given); hostPic(\"explain\"); say(hint); }");
  });

  it("holds as many pennies as the bridge model says", () => {
    const m = model();
    expect([..."flat beam tube triangle accordion".split(" ")].map((s) => m.holds(m.Br(s, 6)))).toEqual([1, 8, 12, 16, 20]);
    expect(m.holds(m.Br("tube", 8))).toBe(9);
    expect(m.holds(m.Br("tube", 4))).toBe(18);
    expect(m.holds(m.Br("beam", 8, 1, true))).toBe(12);   /* a middle support: two 4 inch spans */
    expect(m.holds(m.Br("accordion", 8, 2))).toBe(30);    /* two layers: twice as many */
    expect(m.holds(m.Br("flat", 8))).toBe(0);
  });

  it("can meet every Part 4 goal with the band's tools, and no goal is met by a flat sheet", () => {
    const m = model();
    for (const band of m.BANDS) for (const g of m.GOALS[band]){
      const sols = m.solutions(g, band);
      expect(sols.length, `${band} ${JSON.stringify(g)}`).toBeGreaterThan(0);
      expect(sols.some((b) => b.shape === "flat")).toBe(false);
    }
  });

  it("makes five questions for every part and band", () => {
    const m = model();
    for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      for (const q of qs) expect(typeof q.type).toBe("string");
    }
  });

  it("lists every line Zech says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(200);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    /* every quoted say(...) / line(...) in the page is in the list */
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/paper-bridge-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-paper-bridge", subject: "engineering"');
    const msg = { ccsAnswer: { game: "lesson-paper-bridge", subject: "engineering", hints: 0, qid: "pb-fold-holds-0", level: "g23", correct: true,
      question: "Which bridge will hold more pennies?", answer: "right", given: "accordion", tries: 0, skill: "holds" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and the bridge notebook on this device, and the notebook is never scored", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-paper-bridge-badges";');
    expect(page).toContain('const NOTE_KEY = "ccs-paper-bridge-notebook";');
    expect(page).toContain("const okNote = (x) =>");
    const m = model();
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/paper-bridge/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its pictures, worksheet art, card, banner and worksheet", () => {
    for (const f of ["sheet", "fold-accordion", "fold-tube", "fold-triangle", "fold-beam", "penny", "box", "br-pier", "br-beam", "br-triangle", "fix-fold", "fix-shorter", "fix-layer", "fix-support"])
      expect(existsSync(new URL(`assets/learning/paper-bridge/${f}.webp`, root)), f).toBe(true);
    for (const f of ["sheet", "accordion", "tube", "triangle", "beam", "penny", "box", "tape", "bridge-flat", "bridge-accordion", "bridge-support", "pencil"])
      expect(existsSync(new URL(`assets/worksheets/art/pb-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/zechs-paper-bridge.webp");
    const ws = read("worksheets/zechs-paper-bridge.html");
    expect(ws).toContain('mount({ slug: "zechs-paper-bridge", title: "Zech\'s Paper Bridge", subject: "engineering", friend: "zech", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });
});

// Earthquake-Proof City (games/earthquake-proof-city.html, 2026-12-31): a five-part Engineering lesson on the shared lesson
// shell, hosted by Corey. A toy-block city on a shake table: whether a building stays up comes from one steadiness score.
// It teaches before it asks, its model and every question add up, a compare-the-change question changes only what it says,
// bricks are drawn staggered, every line Corey says is listed (and recorded), and its pictures and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/earthquake-proof-city.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, S, F, score, upTo, staysAt, weakSpot, diffs, cityScores, PARTS, GEN, BANDS });", ctx);
  return ctx;
}
const ROUNDS = 40;
const sameExcept = (a, b, keys) => {
  const strip = (x) => { const o = JSON.parse(JSON.stringify(x)); for (const k of keys) delete o[k]; return JSON.stringify(o); };
  return strip(a) === strip(b);
};

describe("Earthquake-Proof City", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Corey as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Earthquake-Proof City | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Shapes That Stay", "Shake Test", "Lock It Together", "Strengthen the City", "Your Own City"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/corey-explain.webp");
    expect(existsSync(new URL("assets/characters/poses/web/corey-think.webp", root))).toBe(true);
    expect(page).toContain('<span class="tag">Engineering</span>');
    expect(page).not.toMatch(/Ramp Racers|ramp-racers|Zech|Kiyah says|Kiyah:/);
    expect(page).toContain('const NAME = "Corey"');
    expect(page).not.toMatch(/>\s*Play\s*</);
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
  });

  it("scores steadiness the way Corey explains it", () => {
    const m = model();
    expect(m.score(m.S([1, 1, 1, 1, 1]))).toBeLessThan(m.score(m.S([3, 2, 1])));         /* tall and skinny rocks the most */
    expect(m.score(m.S([3, 3, 3, 3], { bricks: true }))).toBe(m.score(m.S([3, 3, 3, 3])) + 1);   /* one change, one level */
    expect(m.score(m.S([2, 2, 2], { heavy: 0 }))).toBeGreaterThan(m.score(m.S([2, 2, 2], { heavy: 2 })));   /* heavy toy low */
    expect(m.score(m.S([2, 2, 2, 2], { pads: true }))).toBe(m.score(m.S([2, 2, 2, 2])) + 1);
    expect(m.score(m.F(2, { braced: [true, true] }))).toBeGreaterThan(m.score(m.F(2)));
    for (const b of [m.S([1, 1, 1]), m.S([4, 3, 2, 1]), m.F(3)]) for (let L = 1; L <= 5; L++) expect(m.staysAt(b, L)).toBe(m.upTo(b) >= L);
  });

  it("asks five questions a part, and a compare-the-change question changes only what it says", () => {
    const m = model();
    for (let k = 0; k < ROUNDS; k++) for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      for (const q of qs){
        const tag = `${band} part ${p + 1} ${JSON.stringify(q)}`;
        if (q.type === "chart"){
          const d = m.diffs(q.bs[0], q.bs[1]);
          expect(d.length, tag).toBe(1);
          expect(sameExcept(q.bs[0], q.bs[1], [d[0] === "heavy" ? "heavy" : d[0]]), tag).toBe(true);
        }
        if (q.type === "unfair"){
          /* bricks plus one more change, and that change is Height: the widths and everything else match */
          expect([...m.diffs(q.bs[0], q.bs[1])].sort(), tag).toEqual(["bricks", "height"]);
          expect(q.bs[0].rows.every((w) => w === q.bs[1].rows[0]) && q.bs[1].rows.every((w) => w === q.bs[0].rows[0]), tag).toBe(true);
          expect(sameExcept(q.bs[0], q.bs[1], ["rows", "bricks"]), tag).toBe(true);
          expect(m.upTo(q.bs[1]) - m.upTo(q.bs[0]), tag).toBe(2);   /* "bricks helped by 2 levels" */
        }
        if (q.type === "change") expect(m.diffs(q.a, q.b), tag).toContain(q.what);
      }
    }
  });

  it("draws bricks staggered: every other row steps by half a block, with half blocks at the ends", () => {
    expect(page).toContain("const rowShifted = (b, r) => b.shift ? !!b.shift[r] : (b.bricks && r % 2 === 1);");
    expect(page).toContain('put(left, u / 2, -1);');
    expect(page).toContain('put(left + w * u - u / 2, u / 2, 1);');
    expect(page).toContain('for (let jx = left + (shifted ? u / 2 : u); jx < left + w * u - 1; jx += u)');
    expect(page).toContain("a split breaks along the lined-up seam nearest the middle");
  });

  it("lists every line Corey says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(150);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/earthquake-proof-city-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-earthquake-proof-city", subject: "engineering"');
    const msg = { ccsAnswer: { game: "lesson-earthquake-proof-city", subject: "engineering", hints: 0, qid: "eq-shake-test-chart-1", level: "g45", correct: true,
      question: "Shake them, then fill in my chart.", answer: "right", given: "1", tries: 0, skill: "chart" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and My cities on this device", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-earthquake-proof-city-badges";');
    expect(page).toContain('const CITY_KEY = "ccs-earthquake-proof-city-cities";');
    const m = model();
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/earthquake-proof-city/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its pictures, worksheet art, banner and worksheet", () => {
    for (const f of ["block-yellow", "block-cyan", "block-green", "block-blue", "block-orange", "roof", "post", "floor", "brace", "pad", "shake-table", "toy-elephant", "toy-tank", "block-pile", "backdrop", "dial"])
      expect(existsSync(new URL(`assets/learning/earthquake-proof-city/${f}.webp`, root)), f).toBe(true);
    for (const f of ["shake-table", "tall", "pyramid", "stacked", "bricks", "frame", "frame-braced", "pads"])
      expect(existsSync(new URL(`assets/worksheets/art/eq-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/earthquake-proof-city.webp");
    const ws = read("worksheets/earthquake-proof-city.html");
    expect(ws).toContain('slug: "earthquake-proof-city", title: "Earthquake-Proof City", subject: "engineering", friend: "corey"');
  });

  /* friction reducers (owner 2026-12-31) */
  it("lets every piece be dragged or tapped: rows of blocks, X braces, the elephant, story cards and sliding rows", () => {
    const script = page.slice(page.indexOf("/* PAGE START"));
    const fn = script.slice(script.indexOf("function draggable("), script.indexOf("/* while a piece is picked"));
    for (const ev of ["pointerdown", "pointermove", "pointerup", "pointercancel", "setPointerCapture"]) expect(fn).toContain(ev);
    expect(fn).toContain('piece.addEventListener("click"');            /* the tap fallback: tap the piece, then tap a spot */
    expect(fn).toContain('piece.addEventListener("keydown"');          /* Enter or Space picks it up */
    expect(script).toContain('if (e.key === "Escape")');
    expect(script).toMatch(/const kf = \(e\) => \{ if \(e\.key === "Enter" \|\| e\.key === " "\) fn\(e\); \};/);   /* every spot can be tapped or chosen with Enter */
    expect((script.match(/draggable\(/g) || []).length).toBeGreaterThanOrEqual(7);
    expect(script).toContain("slideRow(tapRect(");                       /* a row still slides with a plain tap */
    expect(script).toContain('if (e.key === "ArrowRight" && !get())');
  });

  it("sets touch-action:none only on the draggable pieces", () => {
    const rules = [...page.matchAll(/([^{}]+)\{[^{}]*touch-action\s*:\s*none[^{}]*\}/g)].map((m) => m[1].split(/\*\/|\n/).pop().trim());
    expect(rules).toEqual([".drag"]);
  });

  it("removes at once with a 5-second Undo bar, never a confirm box", () => {
    expect(page).not.toMatch(/window\.confirm|confirm\(/);
    expect(page).toContain("bar._t = setTimeout(() => bar.remove(), 5000);");
    for (const t of ['undoBar("Top row taken off"', 'undoBar("Building cleared"', "undoBar(`Building ${i + 1} removed`", "undoBar(`${gone.name || \"My city\"} removed`"]) expect(page).toContain(t);
  });

  it("writes the resume key as you go and clears it when the lesson is finished; the city draft comes back", () => {
    expect(page).toContain('const RESUME_KEY = "ccs-earthquake-proof-city-resume";');
    expect(page).toContain("run++; R = null; hostPic(\"explain\"); hideUndo(); keepResume(p);");
    expect(page).toContain("keepResume(R.p, R.i + 1);");
    expect(page).toContain("if (PARTS.every((x) => earned.has(x.badge))){ dropResume(); dropDraft(); }");
    expect(page).toContain("Continue where you left off:");
    expect(page).toContain('const DRAFT_KEY = "ccs-earthquake-proof-city-draft";');
    expect(page).toContain("const dr = loadDraft();");
  });

  it("shows one save status line (Saving, Saved, or Couldn't save with Try again)", () => {
    expect(page).toContain('stEl.textContent = "Saving…";');
    expect(page).toContain('stEl.textContent = "Saved";');
    expect(page).toContain("Couldn't save. <button");
  });
});

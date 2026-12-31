// Ramp Racers (games/ramp-racers.html, 2026-12-30): a five-part Engineering lesson on the shared lesson shell, hosted by
// Corey. It teaches before it asks, its rolling model and every target add up, every line Corey says is listed (and
// recorded), it sends the parent report levels it accepts, and its pictures, badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/ramp-racers.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, stopAt, Course, pushIn, isFair, diffs, reachable, fewestBooks, mixedCourse, MIXED, PARTS, GEN, BANDS, MAXB, CUBE, PPI });", ctx);
  return ctx;
}
const ROUNDS = 40;

describe("Ramp Racers", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Corey as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Ramp Racers | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Push and Pull", "Ramp Power", "Rough and Smooth", "Fair Race, Right Spot", "Your Own Ramp Course"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/corey-explain.webp");
    expect(page).toContain('<span class="tag">Engineering</span>');
    expect(page).not.toMatch(/Zech|Mateo|Kiyah's voice|penn(y|ies)/);
    expect(page).not.toMatch(/>\s*Play\s*</);
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toContain("function miss(given, hint){ answer(false, given); hostPic(\"explain\"); say(hint); }");
  });

  it("rolls as far as the rolling model says", () => {
    const m = model();
    expect(["floor", "foil", "rug"].map((s) => m.stopAt(m.Course(1, "yellow", s)))).toEqual([6, 8, 2]);
    expect(m.stopAt(m.Course(3, "yellow", "floor"))).toBe(18);           /* 6 inches a book */
    expect(m.stopAt(m.Course(3, "truck", "floor"))).toBe(20);            /* the heavy truck: a little farther */
    expect(m.stopAt(m.Course(1, "yellow", "rug", [{ s: "floor", len: 3 }]))).toBe(4);   /* Part 3's worked example */
    expect(m.stopAt(m.Course(2, "yellow", "rug", [{ s: "floor", len: 6 }]))).toBe(8);
    expect([1, 2, 3].map((s) => m.pushIn(s, "yellow"))).toEqual([4, 8, 12]);
    expect([1, 2, 3].map((s) => m.pushIn(s, "truck"))).toEqual([2, 4, 6]);
    expect(m.isFair(m.Course(1), m.Course(2), "books")).toBe(true);
    expect(m.isFair(m.Course(1), m.Course(2, "truck"), "books")).toBe(false);
  });

  it("can reach every target it asks for, with the controls that question gives", () => {
    const m = model();
    for (let k = 0; k < ROUNDS; k++) for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      for (const q of qs){
        const tag = `${band} part ${p + 1} ${JSON.stringify(q)}`;
        if (q.type === "meter") expect(Array.from({ length: q.max }, (_, i) => m.pushIn(i + 1, q.car)), tag).toContain(q.n * m.CUBE);
        if (q.type === "padpush") expect(q.n, tag).toBeLessThanOrEqual(5);
        if (q.type === "height" || q.type === "setfor") expect(q.books, tag).toBeLessThanOrEqual(m.MAXB[band]);
        if (q.type === "lay") expect(m.reachable(m.stopAt(m.Course(q.books, "yellow", q.s)), q.books, ["yellow"], ["rug", "floor", "foil"]).filter((c) => c.books === q.books).length, tag).toBe(1);
        if (q.type === "reach") expect(m.reachable(q.n * m.CUBE, m.MAXB[band], ["yellow"], ["rug", "floor", "foil"]).length, tag).toBeGreaterThan(0);
        if (q.type === "mixed") expect([1, 2, 3, 4, 5, 6].some((b) => m.stopAt(m.mixedCourse(q, b)) === q.g), tag).toBe(true);
        if (q.type === "fewest") expect(m.fewestBooks(q.g, 6), tag).toBeGreaterThan(0);
        if (q.type === "park"){ expect(m.reachable(q.g, 3, ["yellow"], ["rug", "floor", "foil"]).length, tag).toBeGreaterThan(0); expect(m.stopAt(m.Course(q.start)), tag).not.toBe(q.g); }
        if (q.type === "tune") expect(m.reachable(q.n * m.CUBE, 4, ["yellow", "truck"], ["rug", "floor", "foil"]).length, tag).toBeGreaterThan(0);
        if (q.type === "challenge") expect(m.reachable(q.g, 5, ["yellow", "truck"], ["rug", "floor", "foil"]).length, tag).toBeGreaterThan(0);
        if (q.type === "fair"){ expect(m.diffs(q.a, q.b), tag).toContain(q.what); expect(m.diffs(q.a, q.b).length, tag).toBe(2); }
      }
    }
  });

  it("keeps every car on the floor it can see (the longest roll fits the lane)", () => {
    const m = model();
    for (const band of m.BANDS){
      const far = m.stopAt(m.Course(m.MAXB[band], "truck", "foil"));
      expect(300 + far * m.PPI[band], band).toBeLessThanOrEqual(600); // the ramp foot is at x 300 on the 600-wide stage
    }
  });

  it("lists every line Corey says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(300);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/ramp-racers-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-ramp-racers", subject: "engineering"');
    const msg = { ccsAnswer: { game: "lesson-ramp-racers", subject: "engineering", hints: 0, qid: "rr-ramp-setfor-3", level: "g45", correct: true,
      question: "Set the ramp so the car rolls 24 inches.", answer: "right", given: "4", tries: 0, skill: "setfor" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and My courses on this device, and the courses are never scored", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-ramp-racers-badges";');
    expect(page).toContain('const COURSE_KEY = "ccs-ramp-racers-courses";');
    expect(page).toContain("const okCourse = (x) =>");
    const m = model();
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/ramp-racers/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its pictures, worksheet art, banner and worksheet", () => {
    for (const f of ["ramp-blue", "ramp-yellow", "book-blue", "book-green", "car-yellow", "car-cyan", "truck-orange", "garage", "cube-blue", "cube-yellow", "rug", "floor", "foil", "zoom-rug", "zoom-floor", "flag", "tunnel", "cone", "blueprint", "hero-ramp", "hero-surfaces", "hero-twin"])
      expect(existsSync(new URL(`assets/learning/ramp-racers/${f}.webp`, root)), f).toBe(true);
    for (const f of ["ramp-low", "ramp-high", "car", "truck", "garage", "ruler", "rug", "tile", "foil", "twin", "push", "pull"])
      expect(existsSync(new URL(`assets/worksheets/art/rr-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/ramp-racers.webp");
    const ws = read("worksheets/ramp-racers.html");
    expect(ws).toContain('mount({ slug: "ramp-racers", title: "Ramp Racers", subject: "engineering", friend: "corey", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });
});

// Loop Lane (games/loop-lane.html, 2026-12-30): a five-part Technology lesson on loops, hosted by Corey, on the shared
// lesson shell. It teaches before it asks, every question has an answer the loop model accepts (and every Fix the Loop
// program starts out buggy), every line Corey says is listed and recorded, it sends the parent report levels it accepts,
// and its pictures, badges and worksheet are in place. The index.html LESSONS entry is checked by the lessons page tests.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/loop-lane.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, STEPS, shorterOptions, oddPlaces, BANDS, LOOPIT, COUNT, FIX, PARTS, GEN, Lp, flat, cardCount, longWay, sameList, check, countGoal, fixGoal, predictAnswer, bestCards });", ctx);
  return ctx;
}

describe("Loop Lane", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Corey as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Loop Lane | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Too Many Steps", "Loop It", "How Many Times?", "Fix the Loop", "Your Own Show"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/corey-explain.webp");
    expect(page).toContain('<span class="tag">Technology</span>');
    expect(page).toContain("/assets/learning/banners/loop-lane.webp");
    expect(page).not.toMatch(/poses\/web\/(kylah|mateo|chike|zech|stacey|yuna|averi)-/);
    expect(page).not.toMatch(/>\s*Play\s*</);
  });

  it("Part 1 is about programs, not color patterns (Pattern Parade teaches those)", () => {
    const m = model();
    expect(page).not.toMatch(/comes next/i);
    expect(m.PARTS[0].name).toBe("Too Many Steps");
    for (const b of m.BANDS){
      const qs = m.GEN[0](b);
      expect(qs.length).toBe(5);
      for (const q of qs){
        const tag = `${b} ${JSON.stringify(q)}`;
        expect(["times", "group", "odd", "shorter"], tag).toContain(q.type);
        expect(q.ride, tag).not.toBe("arch");                       /* action steps, never bulb colors */
        const long = m.longWay(q.chunk, q.reps, q.pre || [], q.post || []);
        if (q.type === "odd"){ const o = m.oddPlaces(q); expect(o.length, tag).toBeGreaterThan(0); for (const i of o) expect(q.chunk, tag).not.toContain(long[i]); }
        if (q.type === "times" || q.type === "group") expect(q.reps, tag).toBeGreaterThanOrEqual(2);
        if (q.type === "shorter"){
          const opts = m.shorterOptions(q), right = opts.find((o) => o.id === "right");
          expect(m.sameList(m.flat(right.prog), long), tag).toBe(true);
          expect(Math.min(...opts.map((o) => m.cardCount(o.prog))), tag).toBeLessThanOrEqual(m.cardCount(right.prog));
          for (const o of opts.filter((x) => x.id === "bad")) expect(m.sameList(m.flat(o.prog), long), tag).toBe(false);
          expect(opts.filter((o) => o.id === "bad").length, tag).toBe(b === "K-1" ? 0 : 1);
        }
      }
    }
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain('if (taught.has(p + ":" + band)) newRound(p); else teach(p);');
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toContain("setTimeout(() => { if (alive(my)) reteach(p, my); }, hint ? 2600 : 0);");
  });

  it("has an answer for every question, and every bug to fix is a real bug", () => {
    const m = model();
    for (const b of m.BANDS){
      for (const q of m.LOOPIT[b]){
        const best = [...(q.pre || []), m.Lp(q.reps, q.chunk), ...(q.post || [])];
        expect(m.sameList(m.flat(best), m.longWay(q.chunk, q.reps, q.pre, q.post)), JSON.stringify(q)).toBe(true);
        expect(m.cardCount(best)).toBe(m.bestCards(q));
      }
      for (const q of m.COUNT[b]){
        if (q.type === "predict"){ expect(m.predictAnswer(q)).toBeGreaterThan(0); continue; }
        const works = [];
        for (let n = 1; n <= 12; n++) if (m.check(q.ride, [m.Lp(n, q.chunk)], m.countGoal(q)).ok) works.push(n);
        expect(works.length, `${b} ${JSON.stringify(q)}`).toBe(1);
      }
      for (const q of m.FIX[b]) expect(m.check(q.ride, q.prog, m.fixGoal(q)).ok, `${b} ${JSON.stringify(q)}`).toBe(false);
    }
    /* the Ferris wheel bugs, fixed: music once first, every car loaded, the bell once last */
    const q = m.FIX["4-5"][1];
    expect(m.check(q.ride, ["music", m.Lp(6, ["load", "turn"]), "bell"], m.fixGoal(q)).ok).toBe(true);
    for (let p = 0; p < 4; p++) for (const b of m.BANDS) expect(m.GEN[p](b).length).toBe(5);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-loop-lane", subject: "technology"');
    const msg = { ccsAnswer: { game: "lesson-loop-lane", subject: "technology", hints: 0, qid: "ll-loop-loopit-0", level: "g23", correct: true,
      question: "Make the same show with one repeat block.", answer: "right", given: "[]", tries: 1, skill: "loopit" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps five badges on this device, with a picture for each", () => {
    const m = model();
    expect(page).toContain('const BADGE_KEY = "ccs-loop-lane-badges";');
    expect(page).toContain('const SHOW_KEY = "ccs-loop-lane-shows";');
    expect(m.PARTS[0].bname).toBe("Step Saver");
    expect(m.PARTS.map((p) => p.badge)).toEqual(["repeat-spotter", "loop-maker", "loop-counter", "loop-debugger", "show-runner"]);
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/loop-lane/badge-${p.badge}.webp`, root))).toBe(true);
  });

  it("uses painted pictures for the rides and has a worksheet", () => {
    for (const f of ["arch", "stage", "dino-green", "wheel-ring", "wheel-car", "music-box", "bell", "spotlight", "ticket"]) expect(existsSync(new URL(`assets/learning/loop-lane/${f}.webp`, root)), f).toBe(true);
    const ws = read("worksheets/loop-lane.html");
    expect(ws).toContain('mount({ slug: "loop-lane", title: "Loop Lane", subject: "technology", friend: "corey", sheets: SHEETS });');
    for (const f of ["arch", "car", "dino", "wheel", "ticket"]) expect(existsSync(new URL(`assets/worksheets/art/ll-${f}.png`, root)), f).toBe(true);
  });

  it("has a recorded clip for every line Corey says", () => {
    const out = execFileSync(process.execPath, ["scripts/loop-lane-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const lines = JSON.parse(out);
    expect(lines.length).toBeGreaterThan(50);
    expect(lines.length).toBe(model().allLines().length);
    const missing = lines.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });
});

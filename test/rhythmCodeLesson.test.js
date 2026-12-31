// Rhythm Code (games/rhythm-code.html, owner 2026-12-30): Stacey's reading-and-writing-rhythm lesson. It teaches before it
// asks, plays only recorded Sound Space drum samples, speaks every line in Kokoro clips, sends the parent report levels it
// accepts, and keeps each part's badge.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const page = read("games/rhythm-code.html");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));
const top = main.slice(0, main.indexOf("/* PAGE START"));
/** the page's script above PAGE START, run without a page */
function load(){
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(top + "\nglobalThis.__api = { allLines, PARTS, KINDS, GEN, makeQ, qText, beatsOf, NOTE, BANDS, gradeTaps, onsets };", ctx);
  return ctx.__api;
}

describe("Rhythm Code", () => {
  it("is a whole page with LF line endings, a landing and five parts", () => {
    expect(page.includes("\r")).toBe(false);
    expect(page).toContain("<title>Rhythm Code | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const nm of ["Long and Short", "Read the Code", "Four Beats a Measure", "Crack the Code", "Write Your Rhythm Code"]) expect(page).toContain(`<span class="nm">${nm}</span>`);
    expect(page).toContain("/assets/learning/banners/rhythm-code.webp");
    expect(page).toContain('class="land__sound"');
  });

  it("loads allLines and every line is short, plain and has no emoji", () => {
    const { allLines } = load();
    const lines = allLines();
    expect(lines.length).toBeGreaterThan(120);
    for (const l of lines){
      expect(l).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(l).not.toMatch(/\b(STEM|subscriber|donate|donation)\b/);
    }
  });

  it("uses real note names, never rhythm syllables (owner 2026-12-30)", () => {
    const syl = /\b(ta|ti-ti|too-oo|ti-ka|ti-ka-ti-ka)\b/i;
    const { allLines, NOTE } = load();
    for (const l of allLines()) expect(l).not.toMatch(syl);
    for (const n of Object.values(NOTE)){ expect(n.say).not.toMatch(syl); expect(n.name).not.toMatch(syl); }
    expect(page.replace(/<script[\s\S]*?<\/script>/g, "")).not.toMatch(syl);
    expect(read("worksheets/rhythm-code.html")).not.toMatch(syl);
  });

  it("teaches before it asks: a round starts only after that part's lesson in that band", () => {
    expect(page).toContain('if (taught.has(p + ":" + band)) newRound(p); else teach(p);');
    expect(page).toContain('["Now you try", () => { taught.add(p + ":" + band); newRound(p); }, true, "go"]');
  });

  it("asks five questions a round, each with a question line and a renderer", () => {
    const { GEN, qText, BANDS } = load();
    const kinds = new Set();
    for (let p = 0; p < 4; p++) for (const b of BANDS) for (let k = 0; k < 20; k++){
      const qs = GEN[p](b);
      expect(qs).toHaveLength(5);
      for (const q of qs){ expect(typeof qText(q)).toBe("string"); expect(qText(q).length).toBeGreaterThan(5); kinds.add(q.type); }
    }
    for (const t of kinds) expect(page).toMatch(new RegExp(`\\b${t}: \\w+Q\\b`));
  });

  it("makes questions that can be answered", () => {
    const { makeQ, beatsOf, NOTE } = load();
    for (let k = 0; k < 200; k++){
      for (const b of ["K-1", "2-3", "4-5"]){
        const ctx = {};
        for (let i = 0; i < 3; i++){
          const f = makeQ("fill", b, ctx); const left = f.per - beatsOf(f.pre);
          expect(left).toBeGreaterThan(0); expect([...f.set].some((c) => NOTE[c].b <= left)).toBe(true);
        }
        const r = makeQ("read", b); expect(beatsOf(r.r) % 4).toBe(0);
        const w = makeQ("which", b); expect(w.opts[0]).not.toBe(w.opts[1]);
        if (b === "K-1") continue;
        const fx = makeQ("fix", b); expect(beatsOf(fx.good)).toBe(fx.per); expect(beatsOf(fx.bad)).not.toBe(fx.per);
        const br = makeQ("bar", b); expect(beatsOf(br.r)).toBe(br.n * br.per);
        const ch = makeQ("change", b); expect(ch.alt).not.toBe(ch.r); expect(beatsOf(ch.alt)).toBe(beatsOf(ch.r));
      }
      const bd = makeQ("build", "2-3"); expect(beatsOf(bd.r) % 4).toBe(0);
      const ec = makeQ("echo", "K-1"); expect(beatsOf(ec.r)).toBe(4);
    }
  });

  it("grades taps against the code's sounds", () => {
    const { gradeTaps, onsets } = load();
    const want = onsets("qeqr").map((o) => o.beat * 600);
    expect(want.length).toBe(4);
    expect(gradeTaps(want.map((t) => t + 20), want, 160).hits).toBe(4);
    expect(gradeTaps([], want, 160).hits).toBe(0);
    expect(gradeTaps([2400, 2600, 2800, 3000], want, 160).hits).toBe(0);
  });

  it("plays only recorded Sound Space drum samples", () => {
    expect(page).not.toMatch(/createOscillator|OscillatorNode|createPeriodicWave/);
    expect(page).toContain("/assets/apps/sound-space/samples/${p}.wav");
    for (const p of ["cajon/0", "hand-drums/7", "marching-drums/1", "marching-drums/3", "classic-kit/6", "classic-kit/7", "classic-kit/2", "latin-percussion/0", "tambourines-and-shakers/7"]){
      expect(page).toContain(`"${p}"`);
      expect(existsSync(new URL(`../assets/apps/sound-space/samples/${p}.wav`, import.meta.url))).toBe(true);
    }
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-rhythm-code", subject: "music"');
    const msg = { ccsAnswer: { game: "lesson-rhythm-code", subject: "music", hints: 0, qid: "rc-fill-0", level: "g23", correct: true,
      question: "Fill the measure.", answer: "h", given: "h", tries: 0, skill: "fill" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps five badges and every picture the page uses", () => {
    const { PARTS } = load();
    expect(page).toContain('const BADGE_KEY = "ccs-rhythm-code-badges";');
    expect(PARTS.map((p) => p.badge)).toEqual(["note-stretcher", "code-reader", "measure-builder", "code-cracker", "rhythm-coder"]);
    const pics = new Set([...page.matchAll(/(?:img\([^,]+, |ART \+ |\$\{ART\})"?([a-z-]+)(?:\.webp|")/g)].map((m) => m[1]));
    for (const p of PARTS) pics.add("badge-" + p.badge);
    for (const p of ["bucket", "bucket-stack", "snare", "drum-kit", "sleigh-bells", "flashlight", "window-night", "tablet", "video-camera", "code-box", "card"]) pics.add(p);
    const missing = [...pics].filter((p) => !existsSync(new URL(`../assets/learning/rhythm-code/${p}.webp`, import.meta.url)));
    expect(missing).toEqual([]);
  });

  it("has a recorded clip for every line Stacey says", () => {
    const out = execFileSync(process.execPath, ["scripts/rhythm-lines.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const lines = JSON.parse(out);
    expect(lines.length).toBeGreaterThan(120);
    const missing = lines.filter((l) => !existsSync(new URL("../assets/learning/voice/" + l.key + ".mp3", import.meta.url)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("has a worksheet for every grade", () => {
    const ws = read("worksheets/rhythm-code.html");
    expect(ws.includes("\r")).toBe(false);
    expect(ws).toContain('mount({ slug: "rhythm-code", title: "Rhythm Code", subject: "music", friend: "stacey"');
    for (const n of ["bucket", "bucket-stack", "flashlight", "window", "snare", "sticks", "video-camera", "drum-kit"]) expect(existsSync(new URL(`../assets/worksheets/art/rc-${n}.png`, import.meta.url))).toBe(true);
  });
});

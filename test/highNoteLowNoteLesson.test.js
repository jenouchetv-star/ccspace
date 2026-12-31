// High Note, Low Note (games/high-note-low-note.html, owner 2026-12-30): Stacey's pitch lesson. It teaches before it asks,
// plays only recorded Sound Space notes (pitched the way Sound Space's engine does it), speaks every line in Kokoro clips,
// sends the parent report levels it accepts, and keeps each part's badge.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const page = read("games/high-note-low-note.html");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));
const top = main.slice(0, main.indexOf("/* PAGE START"));
/** the page's script above PAGE START, run without a page */
function load(){
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(top + "\nglobalThis.__api = { allLines, PARTS, KINDS, GEN, makeQ, qText, dirsOf, leapsOf, BARS, posMidi, BANDS };", ctx);
  return ctx.__api;
}

describe("High Note, Low Note", () => {
  it("is a whole page with LF line endings, a landing and five parts", () => {
    expect(page.includes("\r")).toBe(false);
    expect(page).toContain('<title>High Note, Low Note | Chike\'s Creative Space</title>');
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const nm of ["High or Low", "Up, Down or Same", "Steps and Leaps", "Melody Maps", "Write Your Own Tune"]) expect(page).toContain(`<span class="nm">${nm}</span>`);
    expect(page).toContain("/assets/learning/banners/high-note-low-note.webp");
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
    const { makeQ, dirsOf, leapsOf } = load();
    for (let k = 0; k < 200; k++){
      const way = makeQ("way", "2-3"); expect(new Set(dirsOf(way.notes)).size).toBe(1); expect(dirsOf(way.notes)[0]).toBe(way.way);
      const sm = makeQ("smooth", "4-5"); expect(leapsOf(sm.notes)).toBe(2); expect(sm.notes.every((b) => b >= 0 && b <= 7)).toBe(true);
      const tt = makeQ("turn", "4-5"); const ds = dirsOf(tt.notes); expect(ds[tt.at - 1]).not.toBe(ds[tt.at]);
      const mp = makeQ("map", "2-3"); expect(new Set(mp.opts.map((o) => dirsOf(o).join())).size).toBe(mp.opts.length);
      const wr = makeQ("write", "4-5"); expect(wr.from).toBeGreaterThanOrEqual(0); expect(wr.from).toBeLessThanOrEqual(8);
      const sl = makeQ("sl", "K-1"); expect(Math.abs(sl.a - sl.b) >= 2).toBe(sl.leap); expect(sl.b).toBeGreaterThanOrEqual(0); expect(sl.b).toBeLessThanOrEqual(7);
      const rd = makeQ("read", "4-5"); expect(rd.notes.every((p) => p >= 0 && p <= 5)).toBe(true);
    }
  });

  it("plays only recorded Sound Space samples, pitched by playbackRate like Sound Space's engine", () => {
    expect(page).not.toMatch(/createOscillator|OscillatorNode|createPeriodicWave/);
    expect(page).toContain("/assets/apps/sound-space/samples/${dir}/${m}.wav");
    expect(page).toContain("s.playbackRate.value = Math.pow(2, (midi - near) / 12);");
    expect(read("assets/apps/sound-space/engine.js")).toContain("rate = Math.pow(2, (ev.pitch - nearest) / 12);");
    for (const [dir, notes] of [["marimba", [45, 55, 65, 76, 86, 96]], ["piccolo", [74, 81, 88, 94, 101, 108]], ["tuba", [28, 34, 40, 46, 52, 58]], ["hand-chimes", [72, 79, 86, 94, 101, 108]],
      ["tubular-bells", [60, 66, 71, 77]], ["kalimba", [60, 66, 72, 79, 85, 91]], ["flute", [60, 67, 74, 82, 89, 96]]])
      for (const n of notes) expect(existsSync(new URL(`../assets/apps/sound-space/samples/${dir}/${n}.wav`, import.meta.url))).toBe(true);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-high-note-low-note", subject: "music"');
    const msg = { ccsAnswer: { game: "lesson-high-note-low-note", subject: "music", hints: 0, qid: "hl-high-which-0", level: "g23", correct: true,
      question: "Which one is higher?", answer: "right", given: "2", tries: 0, skill: "which" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps five badges and every picture the page uses", () => {
    const { PARTS } = load();
    expect(page).toContain('const BADGE_KEY = "ccs-high-note-low-note-badges";');
    expect(PARTS.map((p) => p.badge)).toEqual(["sharp-ears", "kite-flyer", "step-and-leap", "melody-map", "melody-maker"]);
    const pics = new Set([...page.matchAll(/(?:img\([^,]+, |ART \+ |\$\{ART\})"?([a-z-]+)(?:\.webp|")/g)].map((m) => m[1]));
    for (const p of PARTS) pics.add("badge-" + p.badge);
    for (const p of ["marimba", "piccolo", "tuba", "chime-small", "bell-big", "bird", "whale", "kite", "leaf", "sailboat", "stairs", "frog", "songbook", "mallets", "music-stand", "headphones"]) pics.add(p);
    const missing = [...pics].filter((p) => !existsSync(new URL(`../assets/learning/high-note-low-note/${p}.webp`, import.meta.url)));
    expect(missing).toEqual([]);
  });

  it("has a recorded clip for every line Stacey says", () => {
    const out = execFileSync(process.execPath, ["scripts/highlow-lines.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const lines = JSON.parse(out);
    expect(lines.length).toBeGreaterThan(120);
    const missing = lines.filter((l) => !existsSync(new URL("../assets/learning/voice/" + l.key + ".mp3", import.meta.url)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("has a worksheet for every grade", () => {
    const ws = read("worksheets/high-note-low-note.html");
    expect(ws).toContain('mount({ slug: "high-note-low-note", title: "High Note, Low Note", subject: "music", friend: "stacey"');
    for (const n of ["marimba", "bird", "whale", "kite", "leaf", "sailboat", "stairs", "frog"]) expect(existsSync(new URL(`../assets/worksheets/art/hl-${n}.png`, import.meta.url))).toBe(true);
  });
});

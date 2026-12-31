// Water Cycle Workshop (games/water-cycle-workshop.html, 2026-12-31): a five-part Science lesson on the shared lesson shell,
// hosted by Chike. It teaches before it asks, its water model and every target add up, every line Chike says is listed (and
// recorded), it sends the parent report levels it accepts, and its pictures, badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/water-cycle-workshop.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, stateAt, lakeAfter, hoursToLose, townWater, weatherOf, gaugeIn, FREEZE, LAKE0, LOSS, JOIN, COLD, COUNTS, PARTS, GEN, BANDS });", ctx);
  return ctx;
}
const ROUNDS = 40;

describe("Water Cycle Workshop", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Chike as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Water Cycle Workshop | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Freeze and Melt", "Up Into the Air", "Drops on the Lid", "Make It Rain", "Your Own Rain Box"]) expect(page).toContain(n);
    expect(page).toContain("/assets/characters/poses/web/chike-explain.webp");
    expect(page).toContain('<span class="tag">Science</span>');
    expect(page).not.toMatch(/Corey|ramp-racers|Zech|Mateo/);
    expect(page).not.toMatch(/>\s*Play\s*</);
    expect(page).not.toMatch(/AudioContext|createOscillator/);
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toContain("function miss(given, hint){ answer(false, given); hostPic(\"explain\"); say(hint); }");
  });

  it("freezes, evaporates and counts water the way the model says", () => {
    const m = model();
    expect([0, 20, 31, 33, 50, 70].map(m.stateAt)).toEqual(["ice", "ice", "ice", "water", "water", "water"]);
    expect(m.FREEZE).toBe(32);
    expect(m.lakeAfter(3, "on")).toBe(240);       /* 300 mL, 20 an hour with the lamp on */
    expect(m.lakeAfter(4, "off")).toBe(280);      /* 5 an hour with it off: slower, never zero */
    expect(m.hoursToLose(60, "on")).toBe(3);
    expect(m.townWater(300, 250, 30)).toBe(20);   /* a closed box: lake + lid + town = start */
    expect(m.JOIN).toBe(3);                       /* 3 small drops make 1 heavy drop */
    expect(m.weatherOf({ lamp: true, packs: true, sky: "warm" })).toBe("rain");
    expect(m.weatherOf({ lamp: true, packs: true, sky: "freezing" })).toBe("snow");
    expect(m.weatherOf({ lamp: false, packs: true })).toBe("none");
    expect(m.weatherOf({ lamp: true, packs: false })).toBe("none");
    expect(m.gaugeIn(true, 2)).toBe(2);
    expect(m.gaugeIn(false, 3)).toBe(0);
  });

  it("can reach every target it asks for, with the controls that question gives", () => {
    const m = model();
    for (let k = 0; k < ROUNDS; k++) for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      for (const q of qs){
        const tag = `${band} part ${p + 1} ${JSON.stringify(q)}`;
        expect(JSON.stringify(q), tag).not.toMatch(/null|undefined/);
        if (q.type === "read") expect(q.f, tag).not.toBe(m.FREEZE);
        if (q.type === "set") expect(m.stateAt(q.start), tag).not.toBe(q.want);
        if (q.type === "chart" && q.kind === "after"){ const v = m.lakeAfter(q.h, q.lamp); expect(v, tag).toBeGreaterThanOrEqual(150); expect(Number.isInteger(v), tag).toBe(true); }
        if (q.type === "chart" && q.kind === "hours"){ const h = m.hoursToLose(q.ml, "on"); expect(Number.isInteger(h) && h <= 6, tag).toBe(true); }
        if (q.type === "chart" && q.kind === "setlamp") expect(["on", "off"].filter((l) => m.lakeAfter(2, l) === q.ml).length, tag).toBe(1);
        if (q.type === "cold") expect(m.COLD[q.c], tag).toBeTruthy();
        if (q.type === "count"){ expect(q.lake + q.lid + q.town, tag).toBe(m.LAKE0); expect(m.townWater(m.LAKE0, q.lake, q.lid), tag).toBe(q.town); }
        if (q.type === "gauge") expect(q.a + q.b, tag).toBeLessThanOrEqual(6);
        if (q.type === "gaugeset") expect([0, 1, 2, 3].map((n) => m.gaugeIn(true, n)), tag).toContain(q.n);
      }
    }
  });

  it("lists every line Chike says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(200);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/water-cycle-workshop-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-water-cycle-workshop", subject: "science"');
    const msg = { ccsAnswer: { game: "lesson-water-cycle-workshop", subject: "science", hints: 0, qid: "wc-rain-count-town", level: "g45", correct: true,
      question: "The box started with 300 milliliters. The lake has 250 and the lid holds 30. How much fell on the town?", answer: "20", given: "20", tries: 0, skill: "count" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and My rain boxes on this device, and the boxes are never scored", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-water-cycle-badges";');
    expect(page).toContain('const BOX_KEY = "ccs-water-cycle-boxes";');
    expect(page).toContain("const okBox = (x) =>");
    const m = model();
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/water-cycle-workshop/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its pictures, worksheet art, banner and worksheet", () => {
    for (const f of ["backdrop", "rain-box", "lake-water", "lake-ice", "mountain", "house-blue", "house-yellow", "tree", "ice-pack", "lamp-off", "lamp-on", "ice-tray", "freezer",
      "drop", "cloud-white", "cloud-gray", "snowflake", "ice-cube", "puddle", "glass-cold", "mug-warm", "soup", "thermometer", "glass-empty", "water-fill", "flag", "star-mold", "star-ice",
      "hero-pond", "hero-lamp", "hero-lid", "hero-rain"])
      expect(existsSync(new URL(`assets/learning/water-cycle-workshop/${f}.webp`, root)), f).toBe(true);
    for (const f of ["ice", "puddle", "glass", "soup", "cloud", "drop", "snow", "sun", "box", "thermo", "flag", "gauge"])
      expect(existsSync(new URL(`assets/worksheets/art/wc-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/water-cycle-workshop.webp");
    const ws = read("worksheets/water-cycle-workshop.html");
    expect(ws).toContain('mount({ slug: "water-cycle-workshop", title: "Water Cycle Workshop", subject: "science", friend: "chike", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });

  describe("friction reducers (FRICTION.md, owner 2026-12-31)", () => {
    it("drags things to places, ice packs to the lid and words to the box, always with a tap fallback", () => {
      expect(page).toContain("function draggable(src, o){");
      expect(page).toContain("const SNAP = 40;");
      expect(page).toContain("src.setPointerCapture(e.pointerId)");
      expect(page).toContain('if (k === "Escape"){');
      expect(page).toMatch(/ArrowRight[\s\S]{0,80}step\(1\)/);
      /* a drop counts as a tap on the place, so the old tap-a-place still works the same */
      expect(page).toContain('const tapOn = (h) => h.dispatchEvent(new MouseEvent("click", { bubbles: true }));');
      expect(page.match(/dragPiece\(p, \{ spots: \(\) => hits, off: \(\) => busy \|\| q\.done, drop: \(k\) => tapOn\(hits\[k\]\) \}\);/g).length).toBe(3);
      expect(page).toContain('const packTray = (c) => trayBtn(c, `<img src="${ART}ice-pack.webp" alt="">`, "An ice pack: drag it onto the lid"');
      expect(page).toContain("trayBtn(c, `<span class=\"trayw\">${q.tag}</span>`");
      expect(page).toContain('r.addEventListener("click", fn); r.addEventListener("keydown"');
      expect(page).toContain("if (performance.now() - quiet < 400){ e.stopImmediatePropagation(); e.preventDefault(); }");
    });

    it("sets touch-action only on draggables, so the page still scrolls", () => {
      const rules = [...page.matchAll(/([^{}\n]+)\{[^}]*touch-action:\s*none/g)].map((m) => m[1].trim());
      expect(rules).toEqual([".drag"]);
      expect(page).not.toMatch(/style\.touchAction/);
    });

    it("undoes Start over and Remove instead of asking 'are you sure?'", () => {
      expect(page).toContain('undoBar("Rain Box cleared", () => {');
      expect(page).toContain('undoBar("Rain box removed", () => {');
      expect(page).toContain("undoT = setTimeout(hideUndo, 5000);");
      expect(page).not.toMatch(/confirm\(/);
    });

    it("writes the resume key, offers Continue or Start over, and clears it when the lesson is finished", () => {
      expect(page).toContain('const RESUME_KEY = "ccs-water-cycle-resume";');
      expect(page).toMatch(/function mountPart\(p\)\{\n[^\n]*keepResume\(\);/);
      expect(page).toContain("if (id === PARTS[PARTS.length - 1].badge || earned.size === PARTS.length) clearResume();");
      expect(page).toContain('<button id="bContinue" class="rgo" type="button">Continue</button><button id="bOver" class="rover" type="button">Start over</button>');
      expect(page).toContain('$("bOver").addEventListener("click", () => { clearResume();');
    });

    it("keeps the Rain Box as a draft, starts it with the town and one ice pack, and shows one save status", () => {
      expect(page).toContain('const DRAFT_KEY = "ccs-water-cycle-draft";');
      expect(page).toContain('return { lamp: "off", packs: [false, true, false], sky: "warm", band, made: "none", pieces: { yellow: true, blue: true, tree: true, mountain: true, flag: false } };');
      expect(page).toContain('<span class="savest" aria-live="polite"></span>');
      for (const t of ['status("Saving…")', 'status("Saved")', `status("Couldn't save. Try again"`]) expect(page).toContain(t);
    });

    it("draws the water inside the glass: clipped to its tapered inner walls, a soft fill, a surface and a highlight", () => {
      expect(page).toContain("const GLASS_IN = { top: .07, bot: .865, l0: .05, r0: .805, l1: .118, r1: .728 };");
      expect(page).toContain('el("stop", { offset: "0", "stop-color": "#9FD3F0" }, lg); el("stop", { offset: "1", "stop-color": "#6BB8E3" }, lg);');
      expect(page).toContain('const wg = el("g", { "clip-path": `url(#${id})` }, g);');
      expect(page).not.toContain('img(wg, "water-fill"');
    });
  });
});

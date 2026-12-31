// Instrument Match-Up (games/instrument-match-up.html): Stacey's instrument families lesson. It teaches before it asks,
// plays only recorded Sound Space samples (pitched the way Sound Space's engine does it), routes the homemade straw flute
// and can drums through one swappable map, speaks every line in Kokoro clips, sends the parent report levels it accepts,
// and keeps each part's badge.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const has = (p) => existsSync(new URL("../" + p, import.meta.url));
const page = read("games/instrument-match-up.html");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));
const top = main.slice(0, main.indexOf("/* PAGE START"));
/** the page's script above PAGE START, run without a page */
function load(){
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(top + "\nglobalThis.__api = { allLines, PARTS, KINDS, GEN, makeQ, qText, BANDS, INST, INSTR, HOMEMADE, FAMS, picOf, HARP, HOME_KIT };", ctx);
  return ctx.__api;
}
const SAMPLES = "assets/apps/sound-space/samples/";

describe("Instrument Match-Up", () => {
  it("is a whole page with LF line endings, a landing with the speaker note, and five parts", () => {
    expect(page.includes("\r")).toBe(false);
    expect(page).toContain("<title>Instrument Match-Up | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    expect(page).toContain("This lesson uses sound. Check that your speakers or headphones work, then turn on the sound button at the top right.");
    for (const nm of ["Pluck It: Strings", "Blow It: Air", "Tap It: Percussion", "Instrument Match-Up", "Your Own Band"]) expect(page).toContain(`<span class="nm">${nm}</span>`);
    expect(page).toContain("/assets/learning/banners/instrument-match-up.webp");
    expect(has("assets/learning/banners/instrument-match-up.webp")).toBe(true);
    expect(has("assets/learning/cards/instrument-match-up.webp")).toBe(true);
  });

  it("loads allLines and every line is plain, uses real note names, and has no emoji", () => {
    const { allLines } = load();
    const lines = allLines();
    expect(lines.length).toBeGreaterThan(120);
    for (const l of lines){
      expect(l).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(l).not.toMatch(/\b(STEM|subscriber|donate|donation)\b/);
      expect(l).not.toMatch(/\b(ta|ti-ti|too-oo)\b/i);
      expect(l).not.toMatch(/rubber band|box guitar/i);
    }
  });

  it("teaches before it asks: a round starts only after that part's lesson in that band", () => {
    expect(page).toContain('if (taught.has(p + ":" + band)) newRound(p); else teach(p);');
    expect(page).toContain('["Now you try", () => { taught.add(p + ":" + band); keepResume(); newRound(p); }, true, "go"]');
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
    const { makeQ, INSTR, FAMS } = load();
    const fams = FAMS.map((f) => f.id);
    for (let k = 0; k < 200; k++){
      const up = makeQ("stringUp", "K-1", 0); expect(up.from).toBeLessThan(12);
      const dn = makeQ("stringDown", "K-1", 0); expect(dn.from).toBeGreaterThan(0);
      const cu = makeQ("cutUp", "K-1", 0); expect(cu.from).toBeLessThan(18);
      const cd = makeQ("cutDown", "K-1", 0); expect(cd.from).toBeGreaterThan(1);
      const cm = makeQ("cutMatch", "2-3", 0); expect(cm.target).toBeGreaterThan(0); expect(cm.target).toBeLessThanOrEqual(18);
      const fc = makeQ("findCan", "K-1", 0); expect(fc.opts).toContain(fc.right);
      const fm = makeQ("family", "K-1", k % 5); expect(INSTR[fm.id]).toBeTruthy(); expect(fams).toContain(INSTR[fm.id].fam);
    }
  });

  it("plays only recorded Sound Space samples, pitched by playbackRate like Sound Space's engine", () => {
    expect(page).not.toMatch(/createOscillator|OscillatorNode|createPeriodicWave/);
    expect(page).toContain("/assets/apps/sound-space/samples/${INST[s.inst][0]}/${m}.wav");
    expect(page).toContain("src.playbackRate.value = Math.pow(2, (midi - near) / 12);");
    expect(read("assets/apps/sound-space/engine.js")).toContain("rate = Math.pow(2, (ev.pitch - nearest) / 12);");
    const { INST, INSTR } = load();
    for (const [dir, notes] of Object.values(INST)) for (const n of notes) expect(has(`${SAMPLES}${dir}/${n}.wav`), `${dir}/${n}`).toBe(true);
    for (const I of Object.values(INSTR)){
      if (I.hit) expect(has(`${SAMPLES}${I.hit}.wav`), I.hit).toBe(true);
      if (I.s) expect(INST[I.s[0]], I.s[0]).toBeTruthy();
    }
    for (const hit of ["gongs-and-cymbals/0", "gongs-and-cymbals/2", "woodblocks-and-claps/0", "woodblocks-and-claps/1"]) expect(has(`${SAMPLES}${hit}.wav`)).toBe(true);
  });

  it("routes the homemade straw flute and can drums through one swappable map of recorded stand-ins", () => {
    const { HOMEMADE, INST } = load();
    expect(INST[HOMEMADE.straw.inst]).toBeTruthy();
    expect(INST[HOMEMADE.skin.inst]).toBeTruthy();
    for (const hit of Object.values(HOMEMADE.cans)) expect(has(`${SAMPLES}${hit}.wav`), hit).toBe(true);
    expect(page).toContain("const strawS = (step) => ({ inst: HOMEMADE.straw.inst, n: strawMidi(step) });");
    expect(page).toContain("const canS = (size) => ({ hit: HOMEMADE.cans[size] });");
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain(`qid: a.qid.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40)`);
    expect(page).toContain('game: "lesson-instrument-match-up", subject: "music"');
    const msg = { ccsAnswer: { game: "lesson-instrument-match-up", subject: "music", hints: 0, qid: "im-strings-stringup-0", level: "g23", correct: true,
      question: "Slide your finger so your note is higher than mine.", answer: "right", given: "5", tries: 0, skill: "stringUp" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps five badges, saves bands on this device, and has every picture the page uses", () => {
    const { PARTS, INSTR, picOf, HOME_KIT } = load();
    expect(page).toContain('const BADGE_KEY = "ccs-instrument-match-up-badges";');
    expect(page).toContain('const BANDS_KEY = "ccs-instrument-match-up-bands";');
    expect(PARTS.map((p) => p.badge)).toEqual(["string-tuner", "pipe-maker", "drum-builder", "family-finder", "band-leader"]);
    const pics = new Set([...page.matchAll(/img\([^,]+, "([a-z-]+)"/g)].map((m) => m[1]));
    for (const p of PARTS) pics.add("badge-" + p.badge);
    for (const id of Object.keys(INSTR)) pics.add(picOf(id));
    for (const kit of Object.values(HOME_KIT)) for (const [p] of kit.items) pics.add(p);
    for (const p of ["backdrop", "band-rug", "can-small", "can-mid", "can-big", "straw-long", "scissors", "string-thin", "string-thick", "bow", "pegs", "mallets"]) pics.add(p);
    const missing = [...pics].filter((p) => !has(`assets/learning/instrument-match-up/${p}.webp`));
    expect(missing).toEqual([]);
  });

  it("has a recorded clip for every line Stacey says", () => {
    const out = execFileSync(process.execPath, ["scripts/instrument-match-up-lines.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const lines = JSON.parse(out);
    expect(lines.length).toBeGreaterThan(120);
    const missing = lines.filter((l) => !has("assets/learning/voice/" + l.key + ".mp3"));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("shows a drawn speaker on the sound card, never the hand-and-ear picture, and the card replays the sound", () => {
    expect(page).not.toMatch(/listen\.webp|img\([^)]*"listen"/);
    expect(page).toContain('"aria-label": "Play the sound again"');
    expect(page).toContain('stroke: "#1273B0"');
    expect(page).toContain("if (REDUCED) return;");
    expect(page).toContain('d.innerHTML = SPEAKER_SVG;');
  });

  describe("friction reducers (FRICTION.md, owner 2026-12-31)", () => {
    it("drags sounds to instruments, cans into order and cards to families, always with a tap fallback and the keyboard", () => {
      /* one kit for all of them: pointer drag with capture, snap within 40 px, slide back, keyboard pick-up */
      expect(page).toContain("function draggable(src, o){");
      expect(page).toContain("const SNAP = 40;");
      expect(page).toContain("src.setPointerCapture(e.pointerId)");
      expect(page).toContain('if (k === "Escape"){');
      expect(page).toMatch(/ArrowRight[\s\S]{0,80}step\(1\)/);
      /* slotQ (sounds to instruments, cans into order): drag from a chip, and the old tap-a-chip, tap-a-spot still works */
      expect(page).toContain("draggable(b, { spots: spotEls, off: () => q.done || busy, pick: () => sound(items[i].s), drop: (k) => place(i, k) });");
      expect(page).toContain('b.addEventListener("click", () => { if (q.done || busy) return; sound(items[i].s); sel = sel === i ? -1 : i; paint(); });');
      expect(page).toContain('c.addEventListener("click", put);');
      /* families: drag the card, or tap a family home */
      expect(page).toContain("draggable(card, { spots: () => hs.map((h) => h.fr)");
      expect(page).toContain('h.hit.addEventListener("click", () => choose(k));');
      /* a drag is never also a tap */
      expect(page).toContain("if (performance.now() - quiet < 400){ e.stopImmediatePropagation(); e.preventDefault(); }");
    });

    it("sets touch-action only on draggables, so the page still scrolls", () => {
      const rules = [...page.matchAll(/([^{}\n]+)\{[^}]*touch-action:\s*none/g)].map((m) => m[1].trim());
      expect(rules).toEqual([".drag"]);
      expect(page).not.toMatch(/style\.touchAction/);
    });

    it("undoes Clear and Delete instead of asking 'are you sure?'", () => {
      expect(page).toContain('undoBar("Band cleared", () => {');
      expect(page).toContain("removed`, () => {");
      expect(page).toContain("undoT = setTimeout(hideUndo, 5000);");
      expect(page).not.toMatch(/confirm\(|Delete it\?/);
    });

    it("writes the resume key, offers Continue or Start over, and clears it when the lesson is finished", () => {
      expect(page).toContain('const RESUME_KEY = "ccs-instrument-match-up-resume";');
      expect(page).toMatch(/function mountPart\(p\)\{\n[^\n]*keepResume\(\);/);
      expect(page).toContain("if (id === PARTS[PARTS.length - 1].badge || earned.size === PARTS.length) clearResume();");
      expect(page).toContain('<button id="bContinue" class="rgo" type="button">Continue</button><button id="bOver" class="rover" type="button">Start over</button>');
      expect(page).toContain('$("bOver").addEventListener("click", () => { clearResume();');
    });

    it("keeps the band draft, starts with one drum beat, and shows one save status", () => {
      expect(page).toContain('const DRAFT_KEY = "ccs-instrument-match-up-draft";');
      expect(page).toContain('rows: ["00000000", "00000000", "10001000"]');
      expect(page).toContain('<span class="savest" aria-live="polite"></span>');
      for (const t of ['status("Saving…")', 'status("Saved")', `status("Couldn't save. Try again"`]) expect(page).toContain(t);
    });
  });

  it("has a worksheet for every grade", () => {
    const ws = read("worksheets/instrument-match-up.html");
    expect(ws).toContain('mount({ slug: "instrument-match-up", title: "Instrument Match-Up", subject: "music", friend: "stacey"');
    for (const n of ["violin", "double-bass", "harp", "straws", "can-small", "can-big", "trumpet", "timpani", "bongos", "maracas", "flute", "pan-flute"]) expect(has(`assets/worksheets/art/im-${n}.png`)).toBe(true);
    expect(ws).not.toMatch(/rubber band|box guitar|\bta\b|ti-ti/i);
  });
});

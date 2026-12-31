// Feathered Friends Field Lab (games/feathered-friends.html, 2026-12-31): a five-part Science lesson on the shared lesson
// shell, hosted by Zech. It teaches before it asks, Zech's bird model gives the answers he shows (the cone wins seeds, the
// straw wins nectar, the strainer bill wins duckweed, the heron wades deepest, his morning count adds to 24), every claim
// question has one right row, every home has a bird that fits it, every line Zech says is listed (and recorded), it sends
// the parent report levels it accepts, and its pictures, badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/feathered-friends.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, BIRDS, BEAKS, FEET, HOMES, COATS, TRIALS, best, LEGS, canWade, COUNT, countAll, countBeak, CLAIMS, designCheck, HOME_IDS, BEAK_IDS, FEET_IDS, COAT_IDS, PARTS, GEN, BANDS, ASPECT });", ctx);
  return ctx;
}

describe("Feathered Friends Field Lab", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Zech as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Feathered Friends Field Lab | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Beak Tools", "Feet That Fit", "Feathers at Work", "Field Journal", "Fold Your Own Bird"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/zech-explain.webp");
    expect(page).toContain('<span class="tag">Science</span>');
    expect(page).not.toMatch(/poses\/web\/(kiyah|mateo|chike|yuna)-/);
    expect(page).not.toMatch(/>\s*Play\s*</);
    expect(page).toContain("/assets/learning/feathered-friends/backdrop.webp");
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toMatch(/async function miss\(given, pics, text\)\{ answer\(false, given\); await reteach\(pics, text\);/);
  });

  it("gives the answers Zech shows from his trials, legs and morning count", () => {
    const m = model();
    expect(m.best("seeds")).toBe("cone");
    expect(m.best("nectar")).toBe("straw");
    expect(m.best("duckweed")).toBe("strainer");
    expect(m.TRIALS.seeds.cone - m.TRIALS.seeds.tweezers).toBe(5);
    expect(m.canWade("heron", 12)).toBe(true);
    expect(m.canWade("heron", 18)).toBe(false);
    expect(m.canWade("mallard", 4)).toBe(false);
    expect(m.countAll()).toBe(24);
    expect(m.countBeak("tweezers")).toBe(m.COUNT.chickadee + m.COUNT.robin);
    for (const [id, b] of Object.entries(m.BIRDS)){
      if (b.beak !== null) expect(m.BEAKS[b.beak], id).toBeTruthy();   /* the snowy owl's hooked beak isn't one of the paper beaks */
      expect(m.FEET[b.feet], id).toBeTruthy();
      expect(m.HOMES[b.home], id).toBeTruthy();
    }
  });

  it("has one right row in every claim question (the first option) about a real bird", () => {
    const m = model();
    for (const [id, c] of Object.entries(m.CLAIMS)){
      expect(m.BIRDS[c.bird], id).toBeTruthy();
      for (const k of ["trait", "job", "ev"]){ expect(c[k].length, id + k).toBe(3); expect(new Set(c[k]).size).toBe(3); }
    }
  });

  it("has a bird that fits every home, so a design can always pass", () => {
    const m = model();
    for (const home of m.HOME_IDS){
      let ok = false;
      for (const beak of m.BEAK_IDS) for (const feet of m.FEET_IDS) for (const coat of m.COAT_IDS){
        const r = m.designCheck({ home, beak, feet, coat }); if (r.beak && r.feet && r.coat) ok = true;
      }
      expect(ok, home).toBe(true);
    }
  });

  it("makes five questions for every part and band", () => {
    const m = model();
    for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length, `${band} ${p}`).toBe(5);
      for (const q of qs) expect(typeof q.type).toBe("string");
    }
  });

  it("lists every line Zech says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(200);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/feathered-friends-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-feathered-friends", subject: "science"');
    const msg = { ccsAnswer: { game: "lesson-feathered-friends", subject: "science", hints: 0, qid: "fb-beaks-copy-0", level: "g23", correct: true,
      question: "Copy the beak", answer: "cone beak", given: "cone beak", tries: 0, skill: "beaks" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and the child's birds on this device, and birds are never scored", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-feathered-friends-badges";');
    expect(page).toContain('const BIRD_KEY = "ccs-feathered-friends-birds";');
    expect(page).toContain("const okBird = (x) =>");
    const m = model();
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/feathered-friends/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its painted pictures, worksheet art, banner and worksheet", () => {
    const m = model();
    for (const id of Object.keys(m.BIRDS)) expect(existsSync(new URL(`assets/learning/feathered-friends/${id}.webp`, root)), id).toBe(true);
    for (const n of Object.keys(m.ASPECT)) expect(existsSync(new URL(`assets/learning/feathered-friends/${n}.webp`, root)), n).toBe(true);
    for (const n of m.HOME_IDS) expect(existsSync(new URL(`assets/learning/feathered-friends/home-${n}.webp`, root)), n).toBe(true);
    for (const f of ["cardinal", "hummingbird", "mallard", "heron", "beak-cone", "beak-straw", "beak-pouch", "beak-spear", "foot-perch", "foot-webbed", "feather", "body"])
      expect(existsSync(new URL(`assets/worksheets/art/fb-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/feathered-friends-field-lab.webp");
    expect(existsSync(new URL("assets/learning/cards/feathered-friends-field-lab.webp", root))).toBe(true);
    const ws = read("worksheets/feathered-friends-field-lab.html");
    expect(ws.includes("\r\n")).toBe(false);
    expect(ws).toContain('mount({ slug: "feathered-friends-field-lab", title: "Feathered Friends Field Lab", subject: "science", friend: "zech", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });

  describe("friction reducers (FRICTION.md, owner 2026-12-31)", () => {
    it("drags beaks to the food, foods to the bird, feet to the home and birds to journal pages, with tap kept", () => {
      expect(page).toContain("function draggable(src, o){");
      expect(page).toContain("const SNAP = 40;");
      expect(page).toContain("src.setPointerCapture(e.pointerId)");
      /* a drop presses the same button a tap presses, then Test */
      expect(page).toContain("drop: () => { b.click(); if (go && !go.disabled) go.click(); } }));");
      expect(page.match(/spotRect\(B\.S, B\.fb, "The food"\); dragPicks\(c, "beak"/g).length).toBe(2);
      expect(page).toContain('dragPicks(c, "food", () => spot, c.querySelector(\'[data-k="go"]\'));');
      expect(page).toContain('const spot = spotRect(S, card, HOMES[q.home].name); dragPicks(c, "feet", () => spot, go);');
      expect(page).toContain('drop: (k) => { sel = b.dataset.b; put(pages[k]); }');
      expect(page).toContain("spots: () => [S.svg], drop: () => { b.click(); }");
      /* taps still work: the old click handlers are all still there, and only the browser's own click after a drag is dropped */
      expect(page).toContain('choose(c, "feet", (f) => { sel = f; go.disabled = false; });');
      expect(page).toContain("if (e.isTrusted && performance.now() - quiet < 400){ e.stopImmediatePropagation(); e.preventDefault(); }");
    });

    it("sets touch-action only on draggables, so the page still scrolls", () => {
      const rules = [...page.matchAll(/([^{}\n]+)\{[^}]*touch-action:\s*none/g)].map((m) => m[1].trim());
      expect(rules).toEqual([".drag"]);
      expect(page).not.toMatch(/style\.touchAction/);
    });

    it("undoes Start over, Delete and taking a bird off a page instead of asking 'are you sure?'", () => {
      expect(page).toContain('undoBar("Bird cleared", () => { make = was; keepDraft(); mountBuild(); });');
      expect(page).toContain('undoBar("Bird removed", () => {');
      expect(page).toContain("undoBar(`The ${BIRDS[id].name} is off the page`");
      expect(page).toContain("undoT = setTimeout(hideUndo, 5000);");
      expect(page).not.toMatch(/confirm\(/);
    });

    it("writes the resume key, offers Continue or Start over, and clears it when the lesson is finished", () => {
      expect(page).toContain('const RESUME_KEY = "ccs-feathered-friends-resume";');
      expect(page).toMatch(/function mountPart\(p\)\{\n[^\n]*keepResume\(\);/);
      expect(page).toContain("if (id === PARTS[PARTS.length - 1].badge || earned.size === PARTS.length) clearResume();");
      expect(page).toContain('<button id="bContinue" class="rgo" type="button">Continue</button><button id="bOver" class="rover" type="button">Start over</button>');
      expect(page).toContain('$("bOver").addEventListener("click", () => { clearResume();');
    });

    it("keeps the bird being folded as a draft, starts from Zech's coast bird, and shows one save status", () => {
      expect(page).toContain('const DRAFT_KEY = "ccs-feathered-friends-draft";');
      expect(page).toContain('const STARTER = () => ({ home: "coast", coat: "sleek", beak: "pouch", feet: "webbed" });');
      expect(page).toContain("let make = readDraft(), teachMake = true;");
      expect(page).toContain('<span class="savest" aria-live="polite"></span>');
      for (const t of ['status("Saving…")', 'status("Saved")', `status("Couldn't save. Try again"`]) expect(page).toContain(t);
    });
  });
});

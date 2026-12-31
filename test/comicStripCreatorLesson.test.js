// Comic Strip Creator (games/comic-strip-creator.html, 2026-12-31): a five-part Art lesson on the shared lesson shell,
// hosted by Kiyah. It teaches before it asks, every question it builds can be answered with the pieces it gives, every
// line Kiyah says is listed (and recorded), it sends the parent report levels it accepts, and its painted pictures,
// badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/comic-strip-creator.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, pacingOk, builtOk, sizesOk, trailOk, wordCount, beat, PARTS, GEN, BANDS, SPR, FACES, FX, SCENES, BEAT, STORIES, BUILDS, BUILD6, EVENTS, MOVERS, JOB, JOB_SHOT, JOB_BEAT, BUBBLE, CAPTION, TRIMS });", ctx);
  return ctx;
}
const ROUNDS = 40;
const ART = (f) => existsSync(new URL(`assets/learning/comic-strip-creator/${f}.webp`, root));

describe("Comic Strip Creator", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Kiyah as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Comic Strip Creator | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Beginning, Problem, End", "Close-up or Wide", "Speech and Thought", "Action and Sound", "Your Own Comic"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/kylah-explain.webp");
    expect(page).toContain('<span class="tag">Art</span>');
    expect(page).not.toMatch(/Corey|Zech|Mateo|Stacey|ramp-racers/);
    expect(page).not.toMatch(/>\s*Play\s*</);
    expect(page).not.toMatch(/AudioContext|createOscillator/);   /* no made-up sound effects */
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toContain('base("Watch me first");');
    expect(page).toContain("function miss(given, hint, rt, hi){ answer(false, given); hostPic(\"explain\"); say(hint); if (rt) reteach(rt, hi); }");
  });

  it("checks stories the way the lesson teaches them", () => {
    const m = model();
    expect(m.pacingOk(["B", "P", "P", "P", "E", "E"])).toBe(true);
    expect(m.pacingOk(["B", "B", "B", "B", "P", "E"])).toBe(false);   /* the 4-5 worked example: rushed */
    expect(m.pacingOk(["B", "E", "P", "P", "P", "E"])).toBe(false);
    expect(m.sizesOk([0, 1, 2])).toBe(true);
    expect(m.sizesOk([1, 1, 2])).toBe(false);
    expect(m.trailOk(180, 0)).toBe(true);     /* moving right: the lines are on the left */
    expect(m.trailOk(90, 270)).toBe(true);    /* flying up: the lines are below */
    expect(m.trailOk(0, 0)).toBe(false);
    for (const s of Object.values(m.STORIES)) for (const k of ["b3", "b4", "b6"]) if (s[k]) {
      const tags = s[k].map((id) => m.BEAT[id].tag);
      expect(tags[0], s.name).toBe("B");
      expect(tags.at(-1), s.name).toBe("E");
      expect(tags.indexOf("P"), s.name).toBeGreaterThan(0);
    }
  });

  it("builds five answerable questions every round, with the pieces it gives", () => {
    const m = model();
    for (let k = 0; k < ROUNDS; k++) for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      for (const q of qs){
        const tag = `${band} part ${p + 1} ${JSON.stringify(q)}`;
        if (q.type === "build" || q.type === "build6"){
          const kept = (q.keep || []).map((s) => ({ s }));
          expect(m.builtOk(kept.concat(q.tray.map((s) => ({ s }))), q.need), tag).toBe(true);
          expect(m.builtOk(kept, q.need), tag).toBe(false);
        }
        if (q.type === "shot" || q.type === "fixShot"){ expect(m.JOB_SHOT[q.job], tag).toBeTruthy(); expect(m.JOB_BEAT[q.job], tag).toBeTruthy(); if (q.type === "fixShot") expect(q.start, tag).not.toBe(m.JOB_SHOT[q.job]); }
        if (q.type === "trim"){ const [long, short] = q.lines; expect(m.wordCount(m.BUBBLE[long]), tag).toBeGreaterThan(8); expect(m.wordCount(m.BUBBLE[short]), tag).toBeLessThanOrEqual(8); }
        if (q.type === "sound" || q.type === "match" || q.type === "cover"){ const e = m.EVENTS[q.ev]; expect(e, tag).toBeTruthy(); for (const s of e.shapes) expect(m.FX[s], tag).toBeTruthy(); if (q.type === "match") expect(e.words, tag).toContain(e.word); }
        if (q.type === "lines" || q.type === "dir"){ const mv = m.MOVERS[q.mover]; expect(mv, tag).toBeTruthy(); const spots = q.type === "lines" ? [0, 90, 180, 270] : [0, 45, 90, 135, 180, 225, 270, 315]; expect(spots.filter((a) => m.trailOk(a, mv.dir)).length, tag).toBe(1); }
      }
    }
  });

  it("draws only pieces that exist: every sprite, face, sound shape and scene is a painted picture", () => {
    const m = model();
    for (const s of Object.keys(m.SPR)) expect(ART(s), s).toBe(true);
    for (const f of Object.keys(m.FACES)) expect(ART(f), f).toBe(true);
    for (const k of Object.keys(m.FX)) expect(ART("fx-" + k), k).toBe(true);
    for (const sc of Object.keys(m.SCENES)) expect(ART("scene-" + sc), sc).toBe(true);
    expect(ART("backdrop")).toBe(true);
    for (const [id, b] of Object.entries(m.BEAT)){
      expect(m.SCENES[b.sc], id).toBeTruthy();
      for (const it of b.it) expect(m.SPR[it.s], `${id} ${it.s}`).toBeTruthy();
      for (const f of b.fx || []) expect(m.FX[f.k], `${id} ${f.k}`).toBeTruthy();
    }
  });

  it("lists every line Kiyah says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(150);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/comic-strip-creator-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-comic-strip-creator", subject: "art"');
    const msg = { ccsAnswer: { game: "lesson-comic-strip-creator", subject: "art", hints: 0, qid: "cs-panels-build-0", level: "k1", correct: true,
      question: "Build the missing panel.", answer: "right", given: "ball pip-sad", tries: 0, skill: "build" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and My comics on this device, checks stored comics, and never scores them", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-comic-strip-creator-badges";');
    expect(page).toContain('const COMIC_KEY = "ccs-comic-strip-creator-comics";');
    expect(page).toContain("const okComic = (c) =>");
    const m = model();
    for (const p of m.PARTS) expect(ART(`badge-${p.badge}`), p.badge).toBe(true);
  });

  it("has its worksheet art, card, banner and worksheet", () => {
    for (const f of ["pip", "pip-run", "pip-face", "tock", "tock-face", "hat", "ball", "umbrella", "speech", "thought", "burst", "panels"])
      expect(existsSync(new URL(`assets/worksheets/art/cs-${f}.png`, root)), f).toBe(true);
    expect(page).toContain("/assets/learning/banners/comic-strip-creator.webp");
    expect(existsSync(new URL("assets/learning/banners/comic-strip-creator.webp", root))).toBe(true);
    expect(existsSync(new URL("assets/learning/cards/comic-strip-creator.webp", root))).toBe(true);
    const ws = read("worksheets/comic-strip-creator.html");
    expect(ws.includes("\r\n")).toBe(false);
    expect(ws).toContain('mount({ slug: "comic-strip-creator", title: "Comic Strip Creator", subject: "art", friend: "kiyah", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });
  /* owner, 2026-12-31: "apply any relevant friction reducers" (drag and tap, Undo, Continue, one save status) */
  it("every drag also works with a tap and with the keyboard", () => {
    const fn = page.slice(page.indexOf("function grab(node, o){"), page.indexOf("function pickUp(node, o){"));
    expect(fn).toContain('addEventListener("pointerdown"');
    expect(fn).toContain("if (!cancel && o.tap){ node._tapped = true; o.tap(); }");   /* a tap without a drag */
    expect(fn).toContain("pickUp(node, o);");                                         /* Enter or Space picks it up */
    expect(fn).toContain('g.classList.add("ghost--home")');                           /* a miss slides home */
    expect(page).toContain("const SNAP = 40;");
    expect(page).toMatch(/if \(e\.key === "Escape"\)\{ e\.preventDefault\(\); cancelHold\(\); return; \}/);
    expect(page).toContain("const h = held; cancelHold(); h.o.drop(d, e.clientX, e.clientY, false);");   /* tap-tap */
    /* every grab gives a tap (or is a button that already does its job when pressed) */
    const calls = [...page.matchAll(/\bgrab\((\w+), ([^\n]*)/g)].filter((m) => !m[0].startsWith("grab(node, o)"));
    expect(calls.length).toBeGreaterThan(5);
    for (const m of calls) expect(m[2]).toMatch(/\btap\b|key: false|^o\)|^so\)/);
    for (const k of ["piecesTo", "orderQuestion", "orderBubbles", "sortQuestion", "linesQuestion", "stripQuestion"]){
      const body = page.slice(page.indexOf(`function ${k}(`), page.indexOf("\n}\n", page.indexOf(`function ${k}(`)));
      expect(body, k).toMatch(/grab\(/);
    }
  });

  it("removing something made has Undo, never a confirm", () => {
    expect(page).not.toMatch(/window\.confirm|confirm\(/);
    expect(page).toContain("function undoBar(label, restore){");
    expect(page).toContain("undoBar(`${what} removed`");
    expect(page).toMatch(/undoBar\(`\$\{cut\} panel\$\{cut > 1 \? "s" : ""\} removed`/);
    expect(page).toContain('undoBar("Comic removed"');
    expect(page).toContain('undoBar("Comic cleared"');
    expect(page).toContain("bar._t = setTimeout(() => { bar.hidden = true; }, 5000);");
  });

  it("remembers where the child left off and clears it when the lesson is finished", () => {
    expect(page).toContain('const RESUME_KEY = "ccs-comic-strip-creator-resume", DRAFT_KEY = "ccs-comic-strip-creator-draft";');
    expect(page).toContain("localStorage.setItem(RESUME_KEY, JSON.stringify({ part: curPart, band, taught: [...taught] }))");
    expect(page).toMatch(/keepResume\(\);\n  if \(taught\.has\(p \+ ":" \+ band\)\) newRound\(p\); else teach\(p\);/);
    expect(page).toContain("localStorage.removeItem(RESUME_KEY); localStorage.removeItem(DRAFT_KEY);");
    expect(page).toMatch(/celebrate\(P5\.badge[^\n]*\n    clearResume\(\);/);
    expect(page).toContain("Continue where you left off: <b>Part ${r.part + 1}, ${PARTS[r.part].name}</b>");
    expect(page).toContain('<button type="button" class="resume__go">Continue</button><button type="button" class="resume__new">Start over</button>');
    expect(page).toMatch(/const redraw = \(i\) => \{[^\n]*keepDraft\(\);[^\n]*\};/);   /* the comic in progress is a draft */
    expect(page).toContain('panels[0].it = [{ s: "pip-stand", x: 140, y: GROUND }]; panels[0].tag = "B";');   /* a starting point */
    expect(page).toContain('st.textContent = state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "";');
    expect(page).toContain("Couldn't save. <button type=\"button\" class=\"savest__retry\">Try again</button>");
  });

  it("sets touch-action only on things that are dragged", () => {
    expect(page.match(/touch-action/g)).toBeNull();   /* no stylesheet rule turns off scrolling */
    const sets = [...page.matchAll(/^.*touchAction = .*$/gm)].map((m) => m[0].trim());
    expect(sets).toHaveLength(4);
    expect(sets[0]).toContain('node.style.touchAction = node.closest(".trow--scroll") ? "pan-x" : "none";');   /* grab() */
    for (const line of sets.slice(1)) expect(line).toMatch(/^Pn\.svg\.style\.touchAction = "none";/);   /* panels you drag inside */
  });

  it("a picked picture has its own Flip and Remove icon toolbar, kept in drafts and My comics", () => {
    /* the toolbar rides on the picked thing, not in the tray */
    expect(page).not.toContain("pickacts");
    expect(page).toContain('tools.className = "edtools"; tools.hidden = true;');
    expect(page).toContain('class="edt" data-k="flip" aria-label="Flip" title="Flip" aria-keyshortcuts="F"');
    expect(page).toContain('class="edt" data-k="del" aria-label="Remove" title="Remove"');
    expect(page).toMatch(/\.edt\{[^}]*width:44px; height:44px;[^}]*border:2px solid var\(--ink\); border-radius:50%; background:#fff;/);
    /* above-right, below-right, right side, left side: the spot covering least of bubbles, pictures and badges */
    expect(page).toContain("const tries = [[r.r - W, r.t - H - gap], [r.r - W, r.b + gap], [r.r + gap, r.t], [r.l - W - gap, r.t]].map(fit);");
    expect(page).toContain('cpg.querySelectorAll(".bub, image.it, .pnum, .ptag")');
    expect(page).toContain('<path d="m3 7 5 5-5 5V7"/><path d="m21 7-5 5 5 5V7"/>');   /* the flip icon */
    expect(page).toMatch(/const redraw = \(i\) => \{[^\n]*placeTools\(\); \};/);   /* follows a drag */
    /* flip mirrors around the item's own middle, and flipping again puts it back */
    expect(page).toContain("if (it.f) t.push(`translate(${2 * it.x} 0) scale(-1 1)`);");
    expect(page).toContain("if (it.f) delete it.f; else it.f = 1;");
    /* keys: F flips, Delete/Backspace removes, Escape lets go; never while typing */
    expect(page).toContain('if ((e.key === "f" || e.key === "F") && !e.repeat){ e.preventDefault(); edTools.flip(); }');
    expect(page).toContain('else if (e.key === "Delete" || e.key === "Backspace"){ e.preventDefault(); edTools.remove(); }');
    expect(page).toContain('else if (e.key === "Escape"){ e.preventDefault(); edTools.unpick(); }');
    expect(page).toContain("if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;");
    /* a tap elsewhere lets go */
    expect(page).toContain('if (edLive() && !e.target.closest(".cpage--edit .pnl svg, .edtools, .undo")) edTools.unpick();');
    /* the flip is saved (drafts, My comics, Continue all go through cleanPanel) and Undo keeps the whole panel */
    expect(page).toContain("...(x.f ? { f: 1 } : {})");
    expect(page).toContain("const p = picked.p, pn = x.panels[p], before = JSON.stringify(pn)");
  });

  it("bubble tails touch the top of the speaker's picture, never the face", () => {
    expect(page).toContain("function tailAt(pn, i, v, close, bx){");
    expect(page).toContain("const [px, py] = v.P(hx + side * b.h * .1, b.y + b.h * .02);");   /* touching the top of the picture */
    expect(page).toContain("[d - 3.5, 3.5]].forEach(");   /* thought dots end at the same point */
    expect(page).toContain("const b = itemBox(it), hx = b.x + b.w * (flip > 0 ? (s.hx ?? .5) : 1 - (s.hx ?? .5));");   /* flipped: the other side */
    expect(page).toContain("(b.kidAim ? headAt(pn, b.to, v, close) : tailAt(pn, b.to, v, close, b.x))");
    expect(page).toContain('aim: [205, 150], kidAim: 1 };');   /* the who-is-talking question: the kid points the tail */
    /* every friend picture says where its head is and which way it looks */
    for (const m of page.matchAll(/^  "(pip|tock)-[a-z]+": \{[^\n]*$/gm)) expect(m[0]).toMatch(/who: "\w+", hx: [.\d]+, m: -?[01],/);
  });

  it("Your Own Comic tabs have icons, Characters replaces Friends, new bubbles keep clear of the badge", () => {
    expect(page).toContain('["friends", "Characters"]');
    expect(page).not.toMatch(/"Friends"/);
    expect(page).toContain('aria-pressed="${k === tab}">${TAB_ICON[k]}<span>${n}</span></button>');
    for (const k of ["place", "friends", "things", "bubbles", "sounds", "camera", "tag"]) expect(page).toMatch(new RegExp(`\\n  ${k}: '<`));
    expect(page).toContain('<svg class="tabi" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">');
    expect(page).toMatch(/\.tabi\{[^}]*stroke:currentColor; stroke-width:2;/);
    expect(page).toMatch(/\.tabb\{ display:inline-flex; align-items:center; gap:8px;/);
    expect(page).toContain("Adding a character sets it back to wide.");
    expect(page).toContain("const BADGE_CLEAR = 100;");
    expect(page).toContain("    else clearBadge(b);");
  });
});

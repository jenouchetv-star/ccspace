// Area and Perimeter Designer (games/area-and-perimeter-designer.html, 2026-12-31): a five-part Math lesson on the shared
// lesson shell, hosted by Mateo. It teaches before it asks, its tile model (area = tiles, perimeter = outside edges, an
// L's walls) and every answer add up, every line Mateo says is listed (and recorded), it sends the parent report levels
// it accepts, and its pictures, badges and worksheet are in place.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { answerFromMessage } from "../assets/lib/progress.js";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const raw = read("games/area-and-perimeter-designer.html");
const page = raw.replace(/\r\n/g, "\n");
const main = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));

/* the page's own script up to PAGE START, run without a page */
function model(){
  const body = main.slice(0, main.indexOf("/* PAGE START"));
  const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
  const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 }, matchMedia: () => ({ matches: true }),
    document: stub(), window: {}, location: { origin: "", search: "" }, localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
  vm.createContext(ctx);
  vm.runInContext(body + "\nObject.assign(globalThis, { allLines, cellsOf, area, perim, walls, isRect, dims, meets, GRID, GEN, PARTS, BANDS, QTEXT, HINT });", ctx);
  return ctx;
}
const ROUNDS = 40;
const lens = (m, sp) => m.walls(m.cellsOf(sp)).map((w) => w.len);
const sizeOf = (m, sp) => m.area(m.cellsOf(sp));
const fenceOf = (m, sp) => m.perim(m.cellsOf(sp));

describe("Area and Perimeter Designer", () => {
  it("is one LF page on the lesson shell with a landing, a five-part stepper and Mateo as host", () => {
    expect(raw.includes("\r\n")).toBe(false);
    expect(page).toContain("<title>Area and Perimeter Designer | Chike's Creative Space</title>");
    expect(page).toContain('<button id="bStart" type="button">Start lesson</button>');
    for (const n of ["Measure the Side", "Cover the Space", "Fence It In", "Plan the Space", "Design Your Own Space"]) expect(page).toContain(`<span class="nm">${n}</span>`);
    expect(page).toContain("/assets/characters/poses/web/mateo-explain.webp");
    expect(page).toContain('<span class="tag">Math</span>');
    expect(page).toContain("/assets/learning/banners/area-and-perimeter-designer.webp");
    expect(page).not.toMatch(/Corey|Zech|Kiyah's voice/);
    expect(page).not.toMatch(/>\s*Play\s*</);
  });

  it("teaches each part before its questions, and a miss replays a piece of the lesson", () => {
    expect(page).toContain("if (taught.has(p + \":\" + band)) newRound(p); else teach(p);");
    expect(page).toContain("const TEACH = [");
    expect(page).toContain('["Show me again", () => teach(p)]');
    expect(page).toContain("function miss(given, hint, help){ answer(false, given); hostPic(\"explain\"); say(HINT[hint] || hint); if (help) help(); }");
  });

  it("measures tiles the way the lesson teaches: area is tiles, perimeter is outside edges, an L has six walls", () => {
    const m = model();
    expect([sizeOf(m, { s: "R", w: 4, h: 3 }), fenceOf(m, { s: "R", w: 4, h: 3 })]).toEqual([12, 14]);
    expect(lens(m, { s: "R", w: 7, h: 6 })).toEqual([7, 6, 7, 6]);                     /* top, right, bottom, left */
    expect(lens(m, { s: "L", B: 9, Lh: 6, T: 5, R: 3 })).toEqual([5, 3, 4, 3, 9, 6]);  /* top, inside up, inside floor, right, bottom, left */
    expect([sizeOf(m, { s: "L", B: 9, Lh: 6, T: 5, R: 3 }), fenceOf(m, { s: "L", B: 9, Lh: 6, T: 5, R: 3 })]).toEqual([42, 30]);
    expect([sizeOf(m, { s: "L", B: 10, Lh: 8, T: 6, R: 3 }), fenceOf(m, { s: "L", B: 10, Lh: 8, T: 6, R: 3 })]).toEqual([60, 36]);
    /* the worksheet's L: bottom 11, left 7, top 6, lower right 3 */
    const ws = { s: "L", B: 11, Lh: 7, T: 6, R: 3 };
    expect(lens(m, ws)).toEqual([6, 4, 5, 3, 11, 7]);
    expect([sizeOf(m, ws), fenceOf(m, ws)]).toEqual([57, 36]);
    expect(m.isRect(m.cellsOf({ s: "C", list: [[0, 0], [0, 1], [1, 1]] }))).toBe(false);
  });

  it("gives an answer that the tiles prove, for every question in every band", () => {
    const m = model();
    for (let k = 0; k < ROUNDS; k++) for (const band of m.BANDS) for (let p = 0; p < 4; p++){
      const qs = m.GEN[p](band);
      expect(qs.length).toBe(5);
      const [cols, rows] = m.GRID[band];
      for (const q of qs){
        const tag = `${band} part ${p + 1} ${JSON.stringify(q)}`;
        if (q.q) expect(m.QTEXT[q.q] || q.text, tag).toBeTruthy();
        if (q.hint) expect(m.HINT[q.hint], tag).toBeTruthy();
        if (q.type === "lay") expect(q.ans, tag).toBe(q.len);
        if (q.type === "longer") expect(q.ans, tag).toBe(q.a > q.b ? 0 : 1);
        if (q.type === "cover") expect(q.ans, tag).toBe(sizeOf(m, q.shape));
        if (q.type === "fence") expect(q.ans, tag).toBe(fenceOf(m, q.shape));
        if (q.type === "compare"){
          const v = q.opts.map((o) => (q.what === "area" ? sizeOf(m, o) : fenceOf(m, o)));
          expect(v[0], tag).not.toBe(v[1]);
          expect(q.ans, tag).toBe(v[0] > v[1] ? 0 : 1);
        }
        if (q.type === "pad"){
          const f = q.fig[0], L = lens(m, f), i = f.labels.indexOf("?");
          f.labels.forEach((t, j) => { if (/^\d+$/.test(t)) expect(Number(t), tag).toBe(L[j]); });
          if (i >= 0) expect(q.ans, tag).toBe(L[i]);
          else if (q.q === "diff") expect(q.ans, tag).toBe(sizeOf(m, q.fig[0]) - sizeOf(m, q.fig[1]));
          else if (["roomFence", "artFence", "gardenFence", "addSides"].includes(q.q)) expect(q.ans, tag).toBe(fenceOf(m, f));
          else expect(q.ans, tag).toBe(sizeOf(m, f));
        }
        if (q.type === "build" || q.type === "table"){
          const fits = [];
          for (let w = 1; w <= cols; w++) for (let h = 1; h <= rows; h++) if (m.meets(q.rule, w, h)) fits.push([w, h]);
          expect(fits.length, tag).toBeGreaterThanOrEqual(q.need || 1);
          if (q.q === "p24a32") expect(fits.map(([w, h]) => Math.max(w, h) + "x" + Math.min(w, h)).every((s) => s === "8x4"), tag).toBe(true);
          if (q.need) expect(new Set(fits.map(([w, h]) => Math.max(w, h) + "x" + Math.min(w, h))).size, tag).toBeGreaterThanOrEqual(q.need);
        }
        if (q.type === "choose"){
          const v = q.opts.map((o) => (q.hint === "most" ? sizeOf(m, o) : fenceOf(m, o)));
          const best = q.hint === "most" ? Math.max(...v) : Math.min(...v);
          expect(v.filter((x) => x === best).length, tag).toBe(1);
          expect(v[q.ans], tag).toBe(best);
          if (q.hint === "most") expect(new Set(q.opts.map((o) => fenceOf(m, o))).size, tag).toBe(1);   /* same fence, different space */
          else expect(new Set(q.opts.map((o) => sizeOf(m, o))).size, tag).toBe(1);                      /* same space, different fence */
          if (q.then) expect(q.thenAns, tag).toBe(fenceOf(m, q.opts[q.ans]));
        }
        if (q.type === "move"){ expect(q.ans, tag).toBe(sizeOf(m, q.from)); expect(sizeOf(m, q.to), tag).toBe(sizeOf(m, q.from)); }
        if (q.type === "same"){ const a = sizeOf(m, q.from), b = sizeOf(m, q.to); expect(q.ans, tag).toBe(a === b ? 0 : b > a ? 1 : 2); }
      }
    }
  });

  it("lists every line Mateo says, each with a recorded clip", () => {
    const m = model();
    const lines = [...m.allLines()];
    expect(lines.length).toBeGreaterThan(150);
    for (const t of lines) expect(t).not.toMatch(/undefined|NaN|\[object/);
    const said = new Set(lines);
    for (const mm of page.matchAll(/(?:say|line)\("([^"]+)"/g)) expect(said.has(mm[1]), mm[1]).toBe(true);
    const out = execFileSync(process.execPath, ["scripts/area-and-perimeter-designer-lines.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const listed = JSON.parse(out);
    expect(listed.length).toBe(lines.length);
    const missing = listed.filter((l) => !existsSync(new URL("assets/learning/voice/" + l.key + ".mp3", root)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain('game: "lesson-area-and-perimeter-designer", subject: "math"');
    const msg = { ccsAnswer: { game: "lesson-area-and-perimeter-designer", subject: "math", hints: 0, qid: "ap-fence-pad-3", level: "g45", correct: true,
      question: "How many feet of fence go around the art room?", answer: "30", given: "30", tries: 0, skill: "pad" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps badges and My plans on this device, and the plans are never scored", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-area-and-perimeter-designer-badges";');
    expect(page).toContain('const PLAN_KEY = "ccs-area-and-perimeter-designer-plans";');
    expect(page).toContain("const okPlan = (x) =>");
    const m = model();
    expect(m.PARTS.length).toBe(5);
    for (const p of m.PARTS) expect(existsSync(new URL(`assets/learning/area-and-perimeter-designer/badge-${p.badge}.webp`, root)), p.badge).toBe(true);
  });

  it("has its pictures, worksheet art, banner and worksheet", () => {
    for (const f of ["backdrop", "clay-roller", "cutter", "ladybug", "plan-board", "stick-cyan", "stick-yellow", "stick-cup",
      "tile-floor", "tile-flower", "tile-grass", "tile-sand", "tile-splash", "tile-stone",
      "prop-beanbag", "prop-bench", "prop-bookshelf", "prop-bucket", "prop-bush", "prop-easel", "prop-gate", "prop-pot", "prop-slide", "prop-swing", "prop-table", "prop-tree",
      "hero-clubhouse", "hero-cover", "hero-fence", "hero-garden", "hero-plan", "hero-playground", "hero-side"])
      expect(existsSync(new URL(`assets/learning/area-and-perimeter-designer/${f}.webp`, root)), f).toBe(true);
    for (const f of ["tile", "row", "rect", "l", "stick", "fenced", "ladybug", "tree", "bench", "swing", "slide", "pot"])
      expect(existsSync(new URL(`assets/worksheets/art/ap-${f}.png`, root)), f).toBe(true);
    expect(existsSync(new URL("assets/learning/cards/area-and-perimeter-designer.webp", root))).toBe(true);
    expect(existsSync(new URL("assets/learning/banners/area-and-perimeter-designer.webp", root))).toBe(true);
    const ws = read("worksheets/area-and-perimeter-designer.html");
    expect(ws.includes("\r\n")).toBe(false);
    expect(ws).toContain('mount({ slug: "area-and-perimeter-designer", title: "Area and Perimeter Designer", subject: "math", friend: "mateo", sheets: SHEETS });');
    expect(ws.match(/\(k\) => k\.page\(1/g).length).toBe(6);
  });

  describe("friction reducers (FRICTION.md, owner 2026-12-31)", () => {
    it("drags tiles and sticks onto the board, always with a tap fallback and the keyboard", () => {
      expect(page).toContain("function draggable(src, o){");
      expect(page).toContain("const SNAP = 40;");
      expect(page).toContain("src.setPointerCapture(e.pointerId)");
      expect(page).toContain('if (k === "Escape"){');
      expect(page).toMatch(/ArrowRight[\s\S]{0,80}step\(1\)/);
      /* the tray on the side card: drag a tile or a stick, or tap it and then tap a square or an edge as before */
      expect(page).toContain('tray(c, "tile-grass", "A grass tile: drag it to the next dashed square", "Drag a tile, or tap a square"');
      expect(page).toContain('tray(c, `tile-${q.shape.tile}`, "A tile: drag it onto an empty square"');
      expect(page).toContain('tray(c, "stick-cyan", "A craft stick: drag it onto an outside edge", "Drag a stick, or tap an edge"');
      expect(page).toContain('b.addEventListener("click", () => { if (o.off && o.off()) return; sel = !sel; glow(); });');
      expect(page).toContain("B.onEdge = lay;");
      /* move: drag a tile out of the old row; design: drag a tile, a thing, the fence or the eraser onto a square */
      expect(page).toContain("pile.forEach((g) => draggable(g, { keys: false, spots: () => sp, can: free");
      expect(page).toContain('c.querySelectorAll(".fb").forEach((b) => draggable(b, { keys: false, spots: () => spots,');
      expect(page).toContain('c.querySelectorAll(".fb").forEach((b) => b.addEventListener("click", () => { tool = { k: b.dataset.k, v: b.dataset.v }; paintTools(); say(tipFor[tool.k]); }));');
      expect(page).toContain("if (performance.now() - quiet < 400){ e.stopImmediatePropagation(); e.preventDefault(); }");
    });

    it("sets touch-action only on draggables, so the page still scrolls", () => {
      const rules = [...page.matchAll(/([^{}\n]+)\{[^}]*touch-action:\s*none/g)].map((m) => m[1].trim());
      expect(rules).toEqual([".drag"]);
      expect(page).not.toMatch(/style\.touchAction/);
      expect(page).toContain('class: "hall" + (o.drag ? " drag" : "")');
    });

    it("undoes Clear, Erase and Delete instead of asking 'are you sure?'", () => {
      expect(page).toContain('undoBar("Design cleared", () => {');
      expect(page).toContain('undoBar("Plan removed", () => {');
      expect(page).toContain('undoTo("Tiles removed", before);');
      expect(page).toContain('undoTo("Fence removed", before);');
      expect(page).toContain("undoT = setTimeout(hideUndo, 5000);");
      expect(page).not.toMatch(/confirm\(/);
    });

    it("writes the resume key, offers Continue or Start over, and clears it when the lesson is finished", () => {
      expect(page).toContain('const RESUME_KEY = "ccs-area-and-perimeter-designer-resume";');
      expect(page).toMatch(/function mountPart\(p\)\{\n[^\n]*keepResume\(\);/);
      expect(page).toContain("if (id === PARTS[PARTS.length - 1].badge || earned.size === PARTS.length) clearResume();");
      expect(page).toContain('<button id="bContinue" class="rgo" type="button">Continue</button><button id="bOver" class="rover" type="button">Start over</button>');
      expect(page).toContain('$("bOver").addEventListener("click", () => { clearResume();');
    });

    it("keeps the design as a draft, starts it with a small patch, and shows one save status", () => {
      expect(page).toContain('const DRAFT_KEY = "ccs-area-and-perimeter-designer-draft";');
      expect(page).toContain("const freshDraft = (space = \"garden\", blank = false) => ({ band, space, tiles: blank ? [] : starter(space), props: [], fences: [] });");
      expect(page).toContain('<span class="savest" aria-live="polite"></span>');
      for (const t of ['status("Saving…")', 'status("Saved")', `status("Couldn't save. Try again"`]) expect(page).toContain(t);
    });
  });
});

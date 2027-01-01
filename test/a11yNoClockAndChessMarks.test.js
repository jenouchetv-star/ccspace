// Accessibility pass (2026-12-31).
// 1. Chess IQ: the board hints never differ by color alone (a blue dot for a move, a green ring for a capture, a red X
//    under a piece in danger), the keyboard square shows whenever the board has focus, the spoken square names danger,
//    and the points trays read as text.
// 2. The timed arcade games (Sky Hoops, Kart Rally, Summit Climb) get a "No clock" pill beside Speed, kept per device;
//    the engines take it as c.noClock (the AI Game Lab never sets it, so the Lab plays as before). The game canvas says
//    what it is, and a level's result goes to a polite, visually hidden status line (once per level, never per frame).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Chess IQ hint marks have their own shapes", () => {
  const page = read("games/chess-iq.html");
  it("draws a blue dot for a move, a green ring for a capture and a red X for danger", () => {
    expect(page).toContain("move: new T.MeshBasicMaterial({ color:0x1273B0");
    expect(page).toContain("take: new T.MeshBasicMaterial({ color:0x8BD346 })");
    expect(page).toContain("danger:new T.MeshBasicMaterial({ color:0xE8463C })");
    expect(page).toContain("if (m.cap){ const r = flat(ringGeo, markMat.take, m.to, 0.1);");
    expect(page).toContain("else markLayer.add(flat(dotGeo, markMat.move, m.to, 0.09));");
    // the X: two crossed bars, a quarter turn apart
    expect(page).toContain("const barGeo = new T.BoxGeometry(");
    expect(page).toContain("for (const a of [Math.PI / 4, -Math.PI / 4]){ const b = flat(barGeo, markMat.danger, sq, 0.1);");
    // danger is no longer a ring like the capture ring
    expect(page).not.toContain("flat(ringGeo, markMat.danger");
    expect(page).not.toContain("(orange ring)");
    expect(page).toContain("can be taken (red X).");
    expect(page).toContain('"squares (blue dots)"');
    expect(page).toContain('"pieces (green rings)"');
    expect(page).not.toContain("(red rings)");
  });
  it("shows the yellow keyboard square whenever the board has focus, also when a script puts it there", () => {
    expect(page).toContain("function cursorShown(){ return !!st.pos && (st.keyboard || document.activeElement === canvas); }");
    expect(page).toContain("if (cursorShown()){");
    expect(page).toContain('canvas.addEventListener("focus", () => { if (st.pos){ st.keyboard = true; drawMarks(); } });');
    expect(page).not.toMatch(/let tabbed\b/);
  });
  it("says danger (and moves and captures) in the spoken square", () => {
    expect(page).toContain("say(squareWords(st.cursor));");
    expect(page).toContain('if (shownDanger().includes(sq)) t += ", danger: it can be taken";');
    expect(page).toContain('t += m.cap ? ", you can capture here" : ", you can move here";');
  });
  it("lets the points trays read as text instead of an aria-label on a plain box", () => {
    const tag = page.match(/<div class="pill" id="trays"[^>]*>/)[0];
    expect(tag).not.toContain("aria-label");
    expect(page).toContain('<span class="sr">Points (pawn 1, knight 3, bishop 3, rook 5, queen 9):</span>');
  });
});

const PAGES = {
  "sky-hoops": { engines: ["flight.js", "flight-new.js"], label: "Sky Hoops game:" },
  "kart-rally": { engines: ["race.js", "race-new.js"], label: "Kart Rally game:" },
  "summit-climb": { engines: ["climb.js"], label: "Summit Climb game:" },
};

describe("the No clock pill on the timed arcade games", () => {
  for (const [name, { label }] of Object.entries(PAGES)) {
    const page = read("games/" + name + ".html");
    it(name + ": sits beside the Speed pills, toggles, and is kept per device", () => {
      const row = page.split('id="speeds"')[1].split('id="bPlay"')[0];
      expect(row).toContain('<button type="button" class="sbtn" id="bNoClock" aria-pressed="false">No clock</button>');
      expect(page).toContain('noClock = localStorage.getItem("ccs-arcade-noclock") === "1";');
      expect(page).toContain('localStorage.setItem("ccs-arcade-noclock", noClock ? "1" : "0");');
      expect(page).toContain('$("bNoClock").setAttribute("aria-pressed", String(noClock));');
      expect(page).toContain('speed, noClock, effects:[]');   // handed to the engine in the game's settings
    });
    it(name + ": the canvas says what the game is, and a level's result is announced politely", () => {
      expect(page).toMatch(new RegExp('<canvas id="cv" role="img" aria-label="' + label + '[^"]+"></canvas>'));
      expect(page).toContain('<p class="sr-only" id="liveMsg" role="status" aria-live="polite"></p>');
      expect(page).toContain('root:$("box"), say }');
      expect(page).toContain('say($("endH").textContent + " " + $("endP").textContent);');
      expect(page).toMatch(/\.sr-only\{[^}]*clip:rect\(0 0 0 0\)/);
    });
  }
});

describe("the engines honor c.noClock and announce each level once", () => {
  const G = "games/ai-game-lab/games/";
  it("Sky Hoops: no countdown, no running out of time, no time bonus, no clock ring", () => {
    for (const f of PAGES["sky-hoops"].engines) {
      const js = read(G + f);
      expect(js).toContain("const NOCLOCK = !!c.noClock;");
      expect(js).toContain("if (!NOCLOCK) st.time -= dt;");
      expect(js).toContain("else if (!NOCLOCK && st.time <= 0) lose();");
      expect(js).toContain("bonus = (NOCLOCK ? 0 : Math.ceil(st.time) * 2 * st.level) + stars * 25;");
      expect(js).toContain("if (!NOCLOCK) st.time = Math.max(0, st.time - 3);");
      expect(js).toContain('b = NOCLOCK ? "No clock" : K.clock(st.time);');
      expect(js).toContain('K.say(hud, "Level " + st.level + " done. "');
    }
    const nu = read(G + "flight-new.js");
    expect(nu).toContain('low = !NOCLOCK && st.state === "fly" && st.time < 8;');
    expect(nu).toMatch(/if \(!NOCLOCK\)\{\n\s+x\.fillStyle = "rgba\(9,16,40,\.9\)"/);   // the timer ring is skipped
  });
  it("Kart Rally: no time limit and no race clock with No clock; the place is announced", () => {
    for (const f of PAGES["kart-rally"].engines) {
      const js = read(G + f);
      expect(js).toContain("limit = c.seconds && !c.noClock ? clamp(+c.seconds, 15, 900) : 0, noClock = !!c.noClock;");
      expect(js).toContain('(noClock ? "" : " · " + clk)');
      expect(js).toContain('K.say(hud, "Track " + (st.level + 1) + " done. " + ord(place) + " place, "');
    }
  });
  it("Summit Climb: no time limit and no time-based star with No clock; each wall is announced", () => {
    const js = read(G + "climb.js");
    expect(js).toContain("limit = c.seconds && !c.noClock ? c.seconds * tall : 0, noClock = !!c.noClock;");
    expect(js).toContain("const slow = !noClock && st.clock - st.levelStart");
    expect(js).toContain('(noClock ? "No clock" : limit ?');
    expect(js).toContain('K.say(hud, "Wall " + (st.li + 1) + " done. "');
  });
  it("the kit's say() only speaks when the page gives a status line, and never throws", () => {
    const kit = read("games/ai-game-lab/arcade-kit.js");
    const line = kit.match(/ {2}function say\(hud, text\)\{.*\}\n/)[0];
    const say = new Function(line + "; return say;")();
    const heard = [];
    say({ say: (t) => heard.push(t) }, "Level 1 done.");
    say({}, "nobody listens");                  // the AI Game Lab gives no say(): nothing happens
    say(null, "no hud");
    say({ say: () => { throw new Error("x"); } }, "still fine");
    expect(heard).toEqual(["Level 1 done."]);
    expect(kit).toContain("banner, countdown, best, hudSet, say, clock,");
  });
});

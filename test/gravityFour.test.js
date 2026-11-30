import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

/* Chike's Gravity 4 is a members-only game: its source is kept in supabase/private-games (never deployed as a file)
   and served by the portal Edge Function after a session check. */
const html = readFileSync(new URL("../supabase/private-games/chikes-gravity-four.html", import.meta.url), "utf8");

const logic = html.slice(html.indexOf("/*LOGIC-START*/"), html.indexOf("/*LOGIC-END*/"));
const L = new Function(logic + "; return { COLS, ROWS, P1, P2, newBoard, rowFor, openCols, findWin, isFull, aiMove, winningCol };")();

/* a board built from column drops: [col, player] */
function play(drops){
  const b = L.newBoard();
  for (const [c, p] of drops){ const r = L.rowFor(b, c); expect(r).toBeGreaterThanOrEqual(0); b[r][c] = p; }
  return b;
}
/* mulberry32: a small seeded random generator, so the results are repeatable */
const seeded = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

describe("the rules", () => {
  it("drops a chip to the lowest empty row of its column", () => {
    const b = L.newBoard();
    expect(L.rowFor(b, 2)).toBe(0);
    b[0][2] = 1; b[1][2] = 2;
    expect(L.rowFor(b, 2)).toBe(2);
    for (let r = 0; r < L.ROWS; r++) b[r][2] = 1;
    expect(L.rowFor(b, 2)).toBe(-1);
    expect(L.openCols(b)).toEqual([0, 1, 3, 4, 5, 6]);
  });

  it("finds four in a row across, up and down, and on both slants", () => {
    expect(L.findWin(play([[0, 1], [1, 1], [2, 1], [3, 1]])).cells).toEqual([[0, 0], [0, 1], [0, 2], [0, 3]]);
    expect(L.findWin(play([[6, 2], [6, 2], [6, 2], [6, 2]])).p).toBe(2);
    /* rising slant: 1 at (0,0) (1,1) (2,2) (3,3) */
    const up = play([[0, 1], [1, 2], [1, 1], [2, 2], [2, 2], [2, 1], [3, 2], [3, 2], [3, 2], [3, 1]]);
    expect(L.findWin(up).cells).toEqual([[0, 0], [1, 1], [2, 2], [3, 3]]);
    /* falling slant: 2 at (0,6)... mirrored */
    const down = play([[6, 2], [5, 1], [5, 2], [4, 1], [4, 1], [4, 2], [3, 1], [3, 1], [3, 1], [3, 2]]);
    expect(L.findWin(down).p).toBe(2);
    expect(L.findWin(play([[0, 1], [1, 1], [2, 1], [3, 2]]))).toBeNull();
    expect(L.findWin(L.newBoard())).toBeNull();
  });

  it("calls a full board with no winner a tie", () => {
    const b = L.newBoard();
    /* a known drawn pattern: columns in blocks of rows that never line up four */
    const pat = ["112211", "221122", "112211", "221122", "112211", "221122", "112211"];
    for (let c = 0; c < 7; c++) for (let r = 0; r < 6; r++) b[r][c] = Number(pat[c][r]);
    expect(L.findWin(b)).toBeNull();
    expect(L.isFull(b)).toBe(true);
  });
});

describe("Chike, the computer player", () => {
  it("smart Chike always takes a win; easy Chike usually does, but not always", () => {
    const b = play([[0, 2], [1, 2], [2, 2], [0, 1], [1, 1], [2, 1]]);   /* 2 can win at column 3 */
    for (let s = 1; s < 30; s++) expect(L.aiMove(b, 2, "smart", seeded(s))).toBe(3);
    const took = Array.from({ length: 200 }, (_, s) => L.aiMove(b, 2, "easy", seeded(s + 1))).filter((c) => c === 3).length;
    expect(took).toBeGreaterThan(100);
    expect(took).toBeLessThan(190);
  });

  it("smart Chike always blocks a win", () => {
    const b = play([[0, 1], [1, 1], [2, 1], [0, 2], [1, 2]]);           /* 1 threatens column 3 */
    for (let s = 1; s < 30; s++) expect(L.aiMove(b, 2, "smart", seeded(s))).toBe(3);
  });

  it("easy Chike blocks only some of the time, so a child's four in a row often gets through", () => {
    const b = play([[0, 1], [1, 1], [2, 1], [0, 2], [1, 2]]);
    const picks = Array.from({ length: 200 }, (_, s) => L.aiMove(b, 2, "easy", seeded(s + 1)));
    const blocked = picks.filter((c) => c === 3).length;
    expect(blocked).toBeGreaterThan(30);
    expect(blocked).toBeLessThan(110);
  });

  it("easy Chike loses most games to a simple player who just takes wins and blocks", () => {
    /* the kind of play a young child manages: win if you can, block if you must, otherwise play near the middle */
    const kid = (b, rnd) => {
      const w = L.winningCol(b, 1); if (w >= 0) return w;
      const k = L.winningCol(b, 2); if (k >= 0) return k;
      const cols = L.openCols(b).sort((x, y) => Math.abs(x - 3) - Math.abs(y - 3));
      return cols[Math.floor(rnd() * Math.min(3, cols.length))];
    };
    let kidWins = 0, chikeWins = 0;
    for (let g = 0; g < 60; g++){
      const b = L.newBoard(), rnd = seeded(g + 101);
      let turn = g % 2 === 0 ? 1 : 2;
      for (let i = 0; i < 42; i++){
        const col = turn === 1 ? kid(b, rnd) : L.aiMove(b, 2, "easy", rnd);
        b[L.rowFor(b, col)][col] = turn;
        const w = L.findWin(b);
        if (w){ if (w.p === 1) kidWins++; else chikeWins++; break; }
        turn = turn === 1 ? 2 : 1;
      }
    }
    expect(kidWins).toBeGreaterThan(chikeWins * 2);
  });

  it("only ever picks a column that is open, and does not change the board", () => {
    const b = play([[3, 1], [3, 2], [3, 1], [3, 2], [3, 1], [3, 2], [0, 1], [1, 2]]);
    const before = JSON.stringify(b);
    for (const level of ["easy", "smart"]) for (let s = 1; s < 20; s++){
      const c = L.aiMove(b, 2, level, seeded(s));
      expect(L.openCols(b)).toContain(c);
    }
    expect(JSON.stringify(b)).toBe(before);
    expect(L.aiMove(play(Array.from({ length: 7 }, (_, c) => Array.from({ length: 6 }, (_, r) => [c, ((c + r) % 4 < 2) ? 1 : 2])).flat()), 2, "smart", Math.random)).toBe(-1);
  });

  it("smart Chike beats easy Chike over a set of games", () => {
    let smart = 0, easy = 0;
    for (let g = 0; g < 10; g++){
      const b = L.newBoard(), rnd = seeded(g + 11);
      let turn = g % 2 === 0 ? 1 : 2;
      for (let i = 0; i < 42; i++){
        const col = L.aiMove(b, turn, turn === 1 ? "smart" : "easy", rnd);
        b[L.rowFor(b, col)][col] = turn;
        const w = L.findWin(b);
        if (w){ if (w.p === 1) smart++; else easy++; break; }
        turn = turn === 1 ? 2 : 1;
      }
    }
    expect(smart).toBeGreaterThan(easy);
  });
});

describe("the game page", () => {
  it("is on the site's brand: ink outlines, hard shadows, the brand colours and typeface", () => {
    for (const token of ["--ink:#1E2226", "--paper:#FAF4E6", "--sun:#F5B921", "--cyan:#17B3CE", "--plum:#7A4A86", "border:3px solid var(--ink)", "--hard:4px 4px 0 #1E2226", "Plus Jakarta Sans"])
      expect(html).toContain(token);
  });

  it("brings nothing in from outside except fonts, a pinned copy of three.js (with the site's own as a fallback) and its live-play client", () => {
    expect(html).not.toMatch(/tailwind|font-awesome|firebase|gstatic\.com\/firebasejs|cdnjs\.cloudflare|jsdelivr/i);
    expect(html).not.toMatch(/<script[^>]+\bsrc=/);                     /* every library is loaded by loadLibs() */
    expect(html).toContain("https://unpkg.com/three@0.128.0/build/three.min.js");
    expect(html).toContain("https://unpkg.com/three@0.128.0/examples/js/controls/OrbitControls.js");
    expect(html).toContain('"/assets/vendor/three.min.js"');
    expect(html).toContain("@supabase/supabase-js@2.112.4");
    for (const f of ["../assets/vendor/three.min.js", "../assets/vendor/three-orbit-controls.js"]) expect(existsSync(new URL(f, import.meta.url))).toBe(true);
  });

  it("calls the computer player Chike, with his waving picture on the button, and never \"the robot\"", () => {
    const seed = readFileSync(new URL("../supabase/portal-gravity-four.sql", import.meta.url), "utf8");
    for (const text of [html, seed]) expect(text).not.toMatch(/robot(?!s)/i);          /* the meta robots tag is the only use of the word */
    const button = html.slice(html.indexOf('id="mAi"'), html.indexOf("</button>", html.indexOf('id="mAi"')));
    expect(button).toContain("<b>Play against Chike</b>");
    expect(button).toContain('src="/assets/characters/chike-wave.webp"');              /* the animated wave... */
    expect(button).toContain('<source media="(prefers-reduced-motion: reduce)" srcset="data:image/webp;base64,');   /* ...holds still for people who ask for less motion */
    expect(button).toContain('alt=""');                                                /* decorative: the words beside it say it all */
    for (const name of ["Chike is thinking.", "Chike wins!", "Chike · Sunny", 'id="n2">Chike<']) expect(html).toContain(name);
    expect(existsSync(new URL("../assets/characters/chike-wave.webp", import.meta.url))).toBe(true);
    /* the pill above the title: purple with white words, and says who it is for */
    expect(html).toContain('<span class="chip">Free with a family account</span>');
    expect(html).toMatch(/\.chip\{[^}]*background:var\(--plum\);color:#fff;/);
    expect(html).not.toContain("Members only");
    /* the Chike button is the site's blue with white words */
    expect(html).toContain("#mAi{background:var(--blue);color:#fff}");
    expect(html).toContain("#mAi span{color:#fff}");
  });

  it("draws a green line through the four winning chips and shows the result above the board", () => {
    /* the line: green, outlined in ink, drawn over the board, cleared with the board, and only on a win */
    expect(html).toContain("--green:#2FB551");
    const line = html.slice(html.indexOf("function drawWinLine("), html.indexOf("function glow("));
    expect(line).toContain("color: 0x2FB551");
    expect(line).toContain("side: THREE.BackSide");
    expect(line).toContain("depthTest: false");
    expect(line).toContain("if (REDUCED) return;");                                    /* no draw-in animation for people who ask for less motion */
    expect(html.slice(html.indexOf("function glow("), html.indexOf("function clearBoardMeshes("))).toContain("drawWinLine(cells);");
    expect(html.slice(html.indexOf("function clearBoardMeshes("), html.indexOf("let clock;"))).toContain("scene.remove(winLine)");
    expect(html).toContain("if (win) glow(win.cells, win.p);");                         /* a tie has no line */
    /* the result: in the top bar, not a full-screen sheet over the board */
    const bar = html.slice(html.indexOf('<header class="hud"'), html.indexOf("</header>"));
    expect(bar).toContain('id="mWin"');
    for (const id of ['id="tWin"', 'id="winSub"', 'id="wAgain"', 'id="wMenu"']) expect(bar).toContain(id);
    expect(html).not.toMatch(/<div class="scrim" id="mWin"/);
    expect(html).not.toContain('showModal("mWin"');
    expect(html).toContain('"You win!"');
    expect(html).toContain('"Chike wins!"');
  });

  it("is called Gravity 4 everywhere, with the 4 in italics where the name is a heading", () => {
    const seed = readFileSync(new URL("../supabase/portal-gravity-four.sql", import.meta.url), "utf8");
    const site = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    for (const text of [html, seed, site]) expect(text).not.toMatch(/gravity four/i);
    expect(html).toContain("<title>Chike's Gravity 4</title>");
    expect(html).toContain("<b>Chike&rsquo;s Gravity <em>4</em></b>");
    expect(html).toContain('<h2 id="tMenu">Chike&rsquo;s Gravity <em>4</em></h2>');
    expect(seed).toContain('"title":"Gravity 4"');
  });

  it("italicises the 4 wherever the name is shown as a title or button label on the site", () => {
    const site = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const grab = (name) => { const i = site.indexOf("function " + name + "("); return site.slice(i, site.indexOf("\n}\n", i) + 3); };
    const nameHTML = new Function(grab("E") + grab("nameHTML") + "; return nameHTML;")();
    expect(nameHTML("Gravity 4")).toBe("Gravity <em>4</em>");
    expect(nameHTML("Play Gravity 4")).toBe("Play Gravity <em>4</em>");
    expect(nameHTML("Chike's Gravity 4 <b>")).toBe("Chike&#39;s Gravity <em>4</em> &lt;b&gt;");   /* still escaped */
    expect(nameHTML("Doodle Dash")).toBe("Doodle Dash");
    expect(nameHTML(undefined)).toBe("");
    /* used for the entry heading and card, the Play button, the player's title bar and the share dialog */
    for (const line of ["nameHTML(e.title) + '</h1>'", "nameHTML(e.title) + '</h3>'", "play(nameHTML(label))", "nameHTML(label) + '</button>'",
      "'<span>' + nameHTML(g.title) + '</span></span>'", "nameHTML(title) + '</p>'"]) expect(site).toContain(line);
  });

  it("does not use another company's game name, in the game or in the portal entry that goes with it", () => {
    const seed = readFileSync(new URL("../supabase/portal-gravity-four.sql", import.meta.url), "utf8");
    const name = /connect[ -]?(four|4)\b/i;
    expect(html).not.toMatch(name);
    expect(seed).not.toMatch(name);
  });

  it("works inside the player's sealed frame: no alert, no popups of its own, no clipboard shim", () => {
    expect(html).not.toMatch(/\balert\s*\(|\bconfirm\s*\(|\bprompt\s*\(|execCommand/);
    expect(html).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
  });

  it("can be played without a mouse and announces what happens", () => {
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('"ArrowLeft"');
    expect(html).toContain('id="bDrop"');
    expect(html).toContain("prefers-reduced-motion");
    expect(html).toContain('name="robots"');
  });

  it("only trusts well-formed messages from the other player", () => {
    expect(html).toContain("Number.isInteger(col) || col < 0 || col >= COLS");
    expect(html).toContain("m.i === NET.id");
    expect(html).toContain('"g4-room-"');
    expect(html).toContain('msgTooBig(m) || typeof m.i !== "string" || !/^[0-9a-f]{16}$/.test(m.i)');
  });

  it("uses an 8-character match code from crypto, closes a waiting code after 3 hours, and ignores long messages (SEC-14)", () => {
    const block = html.slice(html.indexOf("/* BEGIN room-safety"), html.indexOf("/* END room-safety */"));
    const typed = html.slice(html.indexOf("function typedRoomCode("), html.indexOf("\n}\n", html.indexOf("function typedRoomCode(")) + 3);
    const R = new Function(block + typed + "; return { makeRoomCode, readRoomCode, formatRoomCode, roomClosed, msgTooBig, typedRoomCode, ROOM_MAX_MS, ROOM_MSG_MAX };")();
    for (let k = 0; k < 50; k++) expect(R.makeRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(R.readRoomCode("abcd 2345")).toBe("ABCD2345");
    expect(R.readRoomCode("123456")).toBe(null);
    expect(R.typedRoomCode("abc-d23 4 5 6")).toBe("ABCD 2345");
    expect(R.roomClosed(1, 1 + R.ROOM_MAX_MS)).toBe(true);
    expect(R.roomClosed(1, R.ROOM_MAX_MS)).toBe(false);
    /* the biggest real message: the whole board as moves */
    const state = { t: "state", round: 999, moves: Array(42).fill(6), scores: [99, 99], i: "0123456789abcdef" };
    expect(R.msgTooBig(state)).toBe(false);
    expect(R.msgTooBig({ t: "move", col: 1, n: 1, pad: "x".repeat(R.ROOM_MSG_MAX) })).toBe(true);
    /* the screens */
    expect(html).toMatch(/<input class="field" id="oCode" type="text" inputmode="text" autocapitalize="characters"[^>]*maxlength="9" placeholder="ABCD 2345">/);
    expect(html).toContain("const code = makeRoomCode();");
    expect(html).toContain('$("codeShow").textContent = formatRoomCode(code);');
    expect(html).toContain("const code = readRoomCode($(\"oCode\").value);");
    expect(html).toContain('late ? { t: "closed", to: m.i }');
    expect(html).toContain("That room is closed now. Ask your friend to make a new room.");
    expect(html).not.toMatch(/6-digit|6 digits/);
  });
});

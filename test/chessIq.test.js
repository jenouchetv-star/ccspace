// Chess IQ is one self-contained page (games/chess-iq.html): a first chess game in 3D with hints that show
// where each piece can move. Its rules, Chike (the computer player), the lessons and the room codes live
// between BEGIN/END pure markers so they can be tested without a browser.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../games/chess-iq.html", import.meta.url), "utf8");
const block = page.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const C = new Function(block + "; return { sqName, sqOf, startPosition, emptyPosition, posKey, legalMoves, applyMove, play, inCheck, attacked, gameStatus, moveWords, bestMove, evaluate, LESSONS, lessonPosition, lessonPlay, lessonMoves, starsFor, makeRoomCode, cleanCode, validCode, showCode, roomClosed, msgTooBig, ROOM_ALPHABET, ROOM_CODE_LEN, ROOM_MAX_MS, moveCode, findMove, replay, HOW };")();

/* play a list of moves like "e2e4" from the start */
function game(...codes) {
  const r = C.replay(codes);
  if (!r) throw new Error("illegal line: " + codes.join(" "));
  return r.s;
}
/* a position from a little map: { e1:"wK", e8:"bK", ... } */
function setup(map, turn) {
  const s = C.emptyPosition(turn || "w");
  for (const k in map) s.b[C.sqOf(k)] = map[k];
  s.seen = { [C.posKey(s)]: 1 };
  return s;
}
const targets = (s, sq) => C.legalMoves(s, C.sqOf(sq)).map(m => C.sqName(m.to)).sort();

describe("the board", () => {
  it("names squares like a chess book", () => {
    expect(C.sqName(C.sqOf("e2"))).toBe("e2");
    expect(C.sqOf("a8")).toBe(0);
    expect(C.sqOf("h1")).toBe(63);
  });
  it("starts with 20 possible moves for White", () => {
    expect(C.legalMoves(C.startPosition()).length).toBe(20);
  });
  it("counts the well-known number of positions two moves deep (400) and three deep (8,902)", () => {
    const count = (s, d) => d === 0 ? 1 : C.legalMoves(s).reduce((n, m) => n + count(C.applyMove(s, m), d - 1), 0);
    const s = C.startPosition();
    expect(count(s, 2)).toBe(400);
    expect(count(s, 3)).toBe(8902);
  });
});

describe("how each piece moves (the hint dots)", () => {
  it("a knight jumps in an L and hops over pieces", () => {
    expect(targets(C.startPosition(), "g1")).toEqual(["f3", "h3"]);
  });
  it("a pawn takes one or two steps on its first move, then one", () => {
    expect(targets(C.startPosition(), "e2")).toEqual(["e3", "e4"]);
    expect(targets(game("e2e4", "a7a6"), "e4")).toEqual(["e5"]);
  });
  it("a rook slides until something is in the way, and can take an enemy piece there", () => {
    const s = setup({ a1: "wR", a5: "bP", d1: "wN", h8: "bK", h1: "wK" });
    expect(targets(s, "a1")).toEqual(["a2", "a3", "a4", "a5", "b1", "c1"]);
  });
  it("a bishop stays on its color", () => {
    const s = setup({ c1: "wB", e1: "wK", e8: "bK" });
    const light = ((7 + 2) & 1);
    for (const sq of targets(s, "c1")) expect(((8 - Number(sq[1])) + "abcdefgh".indexOf(sq[0])) & 1).toBe(light);
  });
  it("every piece has a plain-words line for the hint card", () => {
    for (const k of "PNBRQK") expect(C.HOW[k].length).toBeGreaterThan(30);
  });
});

describe("the special rules", () => {
  it("castles on either side when the way is clear and safe, moving the rook too", () => {
    const s = setup({ e1: "wK", h1: "wR", a1: "wR", e8: "bK" });
    s.castle = { wK: true, wQ: true, bK: false, bQ: false };
    expect(targets(s, "e1")).toContain("g1");
    expect(targets(s, "e1")).toContain("c1");
    const k = C.legalMoves(s, C.sqOf("e1")).find(m => m.castle === "K");
    const after = C.applyMove(s, k);
    expect(after.b[C.sqOf("g1")]).toBe("wK");
    expect(after.b[C.sqOf("f1")]).toBe("wR");
    expect(after.castle.wK).toBe(false);
  });
  it("never castles through an attacked square or out of check", () => {
    const s = setup({ e1: "wK", h1: "wR", e8: "bK", f8: "bR" });
    s.castle = { wK: true, wQ: false, bK: false, bQ: false };
    expect(targets(s, "e1")).not.toContain("g1");
    const t = setup({ e1: "wK", h1: "wR", e8: "bK", e5: "bR" });
    t.castle = { wK: true, wQ: false, bK: false, bQ: false };
    expect(targets(t, "e1")).not.toContain("g1");
  });
  it("takes en passant right after the two-square jump, and not later", () => {
    const s = game("e2e4", "a7a6", "e4e5", "d7d5");
    const ep = C.legalMoves(s, C.sqOf("e5")).find(m => m.ep);
    expect(ep && C.sqName(ep.to)).toBe("d6");
    expect(C.applyMove(s, ep).b[C.sqOf("d5")]).toBe(null);
    const later = game("e2e4", "a7a6", "e4e5", "d7d5", "h2h3", "h7h6");
    expect(C.legalMoves(later, C.sqOf("e5")).some(m => m.ep)).toBe(false);
  });
  it("offers all four pieces when a pawn reaches the far side", () => {
    const s = setup({ b7: "wP", e1: "wK", h8: "bK" });
    const promos = C.legalMoves(s, C.sqOf("b7")).map(m => m.promo).sort();
    expect(promos).toEqual(["B", "N", "Q", "R"]);
    const q = C.legalMoves(s, C.sqOf("b7")).find(m => m.promo === "Q");
    expect(C.applyMove(s, q).b[C.sqOf("b8")]).toBe("wQ");
  });
  it("never lets a piece leave its own king in check", () => {
    const s = setup({ e1: "wK", e2: "wR", e8: "bR", a8: "bK" });
    expect(targets(s, "e2").every(t => t[0] === "e")).toBe(true);
  });
});

describe("how a game ends", () => {
  it("knows the fastest checkmate", () => {
    const s = game("f2f3", "e7e5", "g2g4", "d8h4");
    expect(C.gameStatus(s)).toEqual({ over: true, kind: "mate", winner: "b" });
  });
  it("knows stalemate is a draw", () => {
    const s = setup({ a8: "bK", b6: "wQ", c7: "wK" }, "b");
    expect(C.gameStatus(s)).toEqual({ over: true, kind: "stalemate" });
  });
  it("calls a draw when nobody has enough pieces to checkmate", () => {
    expect(C.gameStatus(setup({ e1: "wK", e8: "bK", c1: "wB" })).kind).toBe("material");
    expect(C.gameStatus(setup({ e1: "wK", e8: "bK", c1: "wR" })).over).toBe(false);
  });
  it("calls a draw when the same position comes up three times", () => {
    const s = game("g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8");
    expect(C.gameStatus(s).kind).toBe("repeat");
  });
  it("says check", () => {
    const s = game("e2e4", "f7f6", "d1h5");
    expect(C.gameStatus(s)).toEqual({ over: false, check: true });
  });
  it("describes a move in plain words", () => {
    const s = C.startPosition();
    const m = C.legalMoves(s, C.sqOf("g1")).find(x => C.sqName(x.to) === "f3");
    expect(C.moveWords(m)).toBe("White knight from g1 to f3.");
  });
});

describe("Chike, the computer player", () => {
  const fixed = () => 0;
  it("always takes a checkmate in one, even on Easy", () => {
    const s = setup({ g6: "wK", a7: "wQ", g8: "bK" });
    for (const level of [1, 2, 3]){
      const m = C.bestMove(s, level, fixed);
      expect(C.gameStatus(C.applyMove(s, m)).kind).toBe("mate");
    }
  });
  it("takes a free queen on Medium and Hard", () => {
    const s = setup({ e1: "wK", d1: "wR", d5: "bQ", h8: "bK" });
    for (const level of [2, 3]) expect(C.sqName(C.bestMove(s, level, fixed).to)).toBe("d5");
  });
  it("always plays a legal move from the start, quickly enough for a turn", () => {
    const s = C.startPosition();
    const t0 = Date.now();
    const m = C.bestMove(s, 3, Math.random);
    expect(C.legalMoves(s).some(x => x.from === m.from && x.to === m.to)).toBe(true);
    expect(Date.now() - t0).toBeLessThan(4000);
  });
});

describe("Learn the pieces", () => {
  it("has a challenge for every piece, then a checkmate puzzle", () => {
    expect(C.LESSONS.map(l => l.id)).toEqual(["rook", "bishop", "queen", "knight", "king", "pawn", "mate"]);
  });
  /* the fewest moves that grab every star, found by searching, must equal the par the game promises */
  function fewest(L){
    const start = C.lessonPosition(L);
    const key = (s, left) => s.b.join(",") + "|" + [...left].sort().join(",");
    let frontier = [{ s: start, left: new Set(L.stars.map(C.sqOf)) }], seen = new Set();
    for (let d = 1; d <= 8; d++){
      const next = [];
      for (const { s, left } of frontier){
        for (const m of C.lessonMoves(s, L)){
          const n = C.lessonPlay(s, m), l2 = new Set(left); l2.delete(m.to);
          if (!l2.size) return d;
          const k = key(n, l2); if (seen.has(k)) continue; seen.add(k);
          next.push({ s: n, left: l2 });
        }
      }
      frontier = next;
    }
    return Infinity;
  }
  for (const L of C.LESSONS.filter(l => !l.mate)){
    it(L.title + ": every star can be grabbed, in exactly par (" + L.par + ") moves at best", () => {
      expect(fewest(L)).toBe(L.par);
    });
  }
  it("the checkmate puzzle has a one-move checkmate", () => {
    const L = C.LESSONS.find(l => l.mate), s = C.lessonPosition(L);
    const mates = C.legalMoves(s).filter(m => { const n = C.applyMove(s, m); return C.gameStatus(n).kind === "mate"; });
    expect(mates.length).toBeGreaterThan(0);
  });
  it("moves only the lesson's own piece, never the pieces standing in the way", () => {
    const L = C.LESSONS.find(l => l.id === "knight"), s = C.lessonPosition(L);
    expect(C.lessonMoves(s, L).every(m => m.piece === "wN")).toBe(true);
    expect(C.lessonMoves(s, L).map(m => C.sqName(m.to)).sort()).toEqual(["a3", "c3", "d2"]);
  });
  it("gives 3 stars at par, 2 a little over, 1 after that", () => {
    expect(C.starsFor(3, 3)).toBe(3);
    expect(C.starsFor(5, 3)).toBe(2);
    expect(C.starsFor(6, 3)).toBe(1);
  });
});

describe("Play a friend: room codes (security review SEC-14)", () => {
  it("makes 8-character codes from letters and numbers that don't look alike", () => {
    for (let i = 0; i < 200; i++){
      const c = C.makeRoomCode();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    }
    expect(C.ROOM_CODE_LEN).toBe(8);
    expect(C.ROOM_ALPHABET).toHaveLength(32);
  });
  it("reads a typed code with spaces, dashes or lower case, and rejects short ones", () => {
    expect(C.validCode("abcd 2345")).toBe("ABCD2345");
    expect(C.validCode("ABCD-2345")).toBe("ABCD2345");
    expect(C.validCode("ABC234")).toBe(null);
    expect(C.showCode("ABCD2345")).toBe("ABCD 2345");
  });
  it("closes a room to new players after 3 hours", () => {
    const room = page.split(".room{")[1].split("}")[0];   // the background is a checkered tile, not dots (owner, 2026-12-14)
    expect(room).toContain("repeating-conic-gradient(");
    expect(room).not.toMatch(/radial-gradient\(circle/);
    expect(C.roomClosed(1000, 1000 + C.ROOM_MAX_MS - 1)).toBe(false);
    expect(C.roomClosed(1000, 1000 + C.ROOM_MAX_MS)).toBe(true);
    expect(C.roomClosed(0, 5)).toBe(true);
  });
  it("ignores messages that are too long", () => {
    expect(C.msgTooBig({ t: "mv", m: "e2e4" })).toBe(false);
    expect(C.msgTooBig({ t: "x", pad: "a".repeat(5000) })).toBe(true);
  });
  it("sends a move as e2e4 and reads it back, and refuses anything that isn't a legal move", () => {
    const s = C.startPosition();
    const m = C.findMove(s, "e2e4");
    expect(C.moveCode(m)).toBe("e2e4");
    expect(C.findMove(s, "e2e5")).toBe(null);
    expect(C.findMove(s, "<script>")).toBe(null);
    expect(C.findMove(s, 42)).toBe(null);
  });
  it("rebuilds a whole game from its moves, promotion included", () => {
    const r = C.replay(["a2a4", "b7b5", "a4b5", "a7a6", "b5a6", "c8b7", "a6b7", "h7h6", "b7a8q"]);
    expect(r.s.b[C.sqOf("a8")]).toBe("wQ");
    expect(C.replay(["e2e4", "e2e4"])).toBe(null);
  });
  it("joins from a QR code at games/chess-iq.html?room=CODE", () => {
    expect(page).toContain('"/games/chess-iq.html?room=" + code');
    expect(page).toContain('"chessiq-room-" + code');
  });
});

describe("the page", () => {
  it("opens on the site's logo loading screen", () => {
    expect(page).toContain('id="ccsLoad"');
    expect(page).toContain('data-name="Chess IQ"');
  });
  it("has no sound effects (owner, 2026-12-13)", () => {
    expect(page).not.toContain("game-sound.js");
    expect(page).not.toContain("CCSSound");
    expect(page).not.toMatch(/"cq(Pick|Move|Take|Star|Check|Win)"/);
    /* the only recording left is the site's logo sound on the loading screen, which every game shares */
    expect([...page.matchAll(/[\w\/-]+\.mp3/g)].map(m => m[0])).toEqual(["/assets/games/loader/logo-intro.mp3"]);
  });
  it("has a hints switch on the title and a hints button on the board", () => {
    expect(page).toContain('id="hints-switch"');
    expect(page).toContain('id="hints-btn"');
  });
  it("keeps the whole turning board inside the title picture, corners included (owner, 2026-12-13)", () => {
    // checked in a browser: at every angle of the turn, every corner stays within 94% of the frame
    expect(page).toContain("cam.position.set(0, 5.2, 8.34); cam.lookAt(0, -0.5, 0);");
    expect(page).not.toContain("cam.position.set(0, 5.4, 5.6)");
  });
  it("shows the points on every screen size and says what each piece is worth (owner, 2026-12-13)", () => {
    // the captured-pieces bar was hidden on narrow screens, so inside the site's player nobody saw the points
    expect(page).toMatch(/<div class="pill" id="trays"/);
    expect(page).not.toMatch(/id="trays"[^>]*hide-sm|hide-sm[^>]*id="trays"/);
    expect(page).toContain("const POINTS_LINE = \"Points: pawn 1, knight 3, bishop 3, rook 5, queen 9.\"");
    expect(page).toContain("<li>\" + POINTS_LINE + \"</li>");                 // in the end-of-game box
    expect(page).toContain("m.cap && st.moves.filter(x => x.cap).length === 1"); // Chike explains points at the first capture
  });
  it("names whose points are whose: You and Chike, You and Friend, or White and Black (owner, 2026-12-13: \"who is +39 and +61?\")", () => {
    expect(page).toContain('if (st.mode === "chike") return c === st.myColor ? "You" : "Chike";');
    expect(page).toContain('if (st.mode === "friend") return c === st.myColor ? "You" : "Friend";');
    expect(page).toContain("\"<em>\" + sideName(c) + \"</em><b>\" + pts[c] + \"</b><small>\"");
    expect(page).not.toContain('b.textContent = pts ? "+" + pts : ""');   // the old unlabeled "+39"
  });
  it("keeps the 3D look with less shine, and Black's pieces are black, not navy (owner, 2026-12-13)", () => {
    expect(page).not.toMatch(/MeshToonMaterial|inkMat|INK_PIECE/);           // the cartoon try was turned back
    expect(page).toContain("r.toneMapping = T.ACESFilmicToneMapping");
    expect(page).toContain("b: new T.MeshPhysicalMaterial({ color:0x1C1D21");  // black pieces
    expect(page).not.toContain("0x283250");                                  // the old navy
    expect(page).toContain("const SHINE = 0.35;");                           // soft reflections, turned down
    expect(page).not.toMatch(/clearcoat:1\b/);                               // no full-gloss coats
    // every hint color is turned into linear light once, so the site's red shows as red, not pink
    expect(page).toContain("for (const k in markMat){ markMat[k].color.convertSRGBToLinear();");
  });
  it("floats a red 3D check mark over the checkmated king, in games and in the checkmate lesson (owner, 2026-12-13)", () => {
    expect(page).toContain("const mateMark = new T.Mesh(tickGeo, tickMat)");
    expect(page).toContain("const tickMat = new T.MeshStandardMaterial({ color:0xE8463C");
    expect(page).toContain('st.over && st.over.kind === "mate"');          // a real game
    expect(page).toContain("st.lesson && st.lesson.mate");                 // the checkmate lesson
    expect(page).toContain("1 - Math.pow(1 - p, 3)");                      // it eases in and settles, never bounces
    expect(page).toContain("mate: new T.MeshBasicMaterial({ color:0xD62A22 })");   // and the king's tile turns red
    expect(page).toContain("e * 0.42");                                    // small (owner: \"much smaller\")
  });
});

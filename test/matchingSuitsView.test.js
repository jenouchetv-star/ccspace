// Stack 'Em Up!: the table on a player's phone (owner, 2026-11-30: "When I hit join the table ... I need to see the table
// on my mobile device", "can the game look the same as the main game table for those who scanned the QR code?").
// The phone shows games/matching-suits-view.html, built from the table screen with VIEW on and the room code left out.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildView, TABLE, VIEW_FILE } from "../scripts/matching-suits-view-build.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const table = read(TABLE), view = read(VIEW_FILE), player = read("games/matching-suits-player.html");

describe("the phone's copy of the table", () => {
  it("is fresh (run node scripts/matching-suits-view-build.mjs after changing the table)", () => {
    expect(buildView(table)).toBe(view);
  });
  it("is the table itself with VIEW on, so it looks and moves the same", () => {
    expect(view).toContain("<script>window.STACK_VIEW = true;</script>");
    expect(view).toContain("const VIEW = window.STACK_VIEW === true;");
    for (const fn of ["function paintSeats", "function paintTray", "async function act", "function reveal", "async function doShuffle", "function viewGot", "function viewSync"]) expect(view, fn).toContain(fn);
  });
  it("can't open a room or start a game: the room code and the lobby buttons are left out", () => {
    expect((table.match(/\/\*HOST-ONLY-START\*\//g) || []).length).toBe((table.match(/\/\*HOST-ONLY-END\*\//g) || []).length);
    for (const s of ["function makeRoom", "function openRoom", "function showQR", "function joinUrl", '$("bStart").onclick', '$("bBot").onclick', '$("bHere").onclick', '$("bAgain").onclick', '$("bNewRoom").onclick', "HOST-ONLY-START"])
      expect(view.includes(s), s).toBe(false);
  });
  it("computer players only move on the table screen; on a phone their moves come from the log", () => {
    expect(table).toContain("if (!VIEW) G.seats.forEach((s, i) => { if (s.bot) setTimeout(");
    expect(table).toContain("if (st.players[i].bot && !VIEW) setTimeout(");
  });
});

describe("the table screen tells the phones every move", () => {
  it("logs each move with only what lands face up", () => {
    for (const k of ['k: "start"', 'k: "reveal"', 'k: "redeal"', 'k: "drop"', 'k: "shuffle"']) expect(table, k).toContain("logMove({ " + k);
    expect(table).toContain("logMove({ k: \"drop\", i, rank, cards: ev.cards });");   // the dropped cards, never the card drawn
    expect(table).not.toMatch(/logMove\([^)]*drew/);
  });
  it("each phone's sealed update carries the log and a summary of the table", () => {
    expect(table).toContain('winner: G.phase === "over" ? st.players[st.winner].name : "", log: G.log, pub: tableNow() };');
    expect(table).toMatch(/function tableNow\(\)\{[\s\S]*stacks:[\s\S]*seats:/);
  });
  it("a phone that falls behind jumps to the table as it is now", () => {
    expect(table).toContain("if (VQ.pending + fresh.length > 2){ viewSync(pub, mine); return; }");
  });
});

describe("the phone page", () => {
  it("shows the table after joining and passes moves on to the table, sealed", () => {
    expect(player).toContain('<iframe id="tableView" title="The table" hidden></iframe>');
    expect(player).toContain('TV.frame.src = "matching-suits-view.html"');
    expect(player).toContain("ev.origin !== location.origin || !TV.frame.contentWindow || ev.source !== TV.frame.contentWindow");
    expect(player).toContain('if (m.t === "drop" && isRank(m.rank)) send({ t: "drop", rank: m.rank });');
    expect(player).toContain('send({ t: "reveal", card: isCard(m.card) ? m.card : null });');
  });
  it("keeps the simple card view one tap away (Cards only, Show the table)", () => {
    expect(table).toContain('b.textContent = "Cards only"');
    expect(player).toContain('<button class="link" id="bTable" type="button" hidden>Show the table</button>');
  });
});

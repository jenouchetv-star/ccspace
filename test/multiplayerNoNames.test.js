// Players never type their own name in a room-code / phone-controller game (owner, 2026-12-31: "Player 1, Player 2,
// etc."). The big screen numbers the seats in join order and a phone shows "You are Player 2". No typed name is sent.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const table = read("supabase/private-games/matching-suits.html");
const view = read("games/matching-suits-view.html");
const player = read("games/matching-suits-player.html");
const pure = table.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const { playerName } = new Function(pure + "; return { playerName };")();

describe("Stack 'Em Up!: no typed names", () => {
  it("the phone page has no name box and never sends or keeps a name", () => {
    expect(player).not.toMatch(/<input[^>]*id="name"/);
    expect(player).not.toContain("Your name");
    expect(player).not.toMatch(/send\(\{[^}]*\bname\b/);
    expect(player).toContain('await send({ t: rejoin ? "hi" : "join" });');
    expect(player).toContain('store("ms-name", null);');   // a name kept by the old page is forgotten
    expect(player).not.toContain('load("ms-name")');
  });
  it("the phone says which player you are", () => {
    expect(player).toContain('$("who").textContent = "You are " + v.name;');
    expect(player).toContain('"You\'re in! You are <b>" + esc(v.name) + "</b>.');
  });
  it("the table numbers seats in join order and ignores any name a device sends", () => {
    expect([0, 1, 2, 3].map(playerName)).toEqual(["Player 1", "Player 2", "Player 3", "Player 4"]);
    const move = table.split("function onMove(pk, p){")[1].split("\n}\n")[0];
    expect(move).toContain("delete p.name;");
    expect(move).toContain('name: playerName(free)');
    expect(move).not.toMatch(/playerName\(p\.name/);
  });
  it("Play on this screen sits down in one tap, with no name box", () => {
    for (const f of [table, view]){
      expect(f).not.toContain('id="hereName"');
      expect(f).not.toContain('id="hereForm"');
      expect(f).not.toContain("Type your name");
    }
    expect(table).toContain('$("bHere").onclick = sitHere;');
  });
  it("when the computer players leave for a new round, people are renumbered in seat order", () => {
    expect(table).toContain("G.seats.forEach((s, k) => { s.name = playerName(k); });");
  });
});

describe("Writing Skills: the child's name never goes to the phone", () => {
  const yuna = read("games/write-with-yuna.html");
  const tell = yuna.split("async function tellPad(){")[1].split("\n}\n")[0];
  it("a name item sends blank lines only: no guide, arrows, numbers or start dot", () => {
    expect(tell).toContain('if (playing && it.kind === "name"){');
    expect(tell).toContain("view.guide = []; view.arrows = []; view.nums = []; view.start = null;");
    expect(tell.indexOf('it.kind === "name"')).toBeLessThan(tell.indexOf("view.guide = G.lay.strokes"));
  });
  it("the phone still accepts a view with an empty guide", () => {
    const pad = read("games/write-with-yuna-pad.html");
    const src = pad.split("/* BEGIN pure */")[1] ? pad.split("/* BEGIN pure */")[1].split("/* END pure */")[0] : null;
    expect(src).not.toBeNull();
    const { cleanView } = new Function(src + "; return { cleanView };")();
    const v = cleanView({ seq: 3, phase: "trace", title: "Your name", vb: [0, -34, 600, 204], guide: [], arrows: [], nums: [], start: null });
    expect(v).not.toBeNull();
    expect(v.guide).toEqual([]);
    expect(v.title).toBe("Your name");
  });
});

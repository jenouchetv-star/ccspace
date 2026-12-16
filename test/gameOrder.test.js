// The Play page lists every New game first (the newest at the very top), then the rest by an
// "order" number (lowest first), then A to Z. A game can also carry a short note, shown on its card
// and its page (Solar System Sandbox is best on a desktop or tablet).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = html.split("function playOrder(")[1].split("\nfunction ")[0];
const playOrder = new Function("return function playOrder(" + src)();
const firstSrc = html.split("function playOrderFirst(")[1].split("\nfunction ")[0];
const playOrderFirst = new Function("playOrder", "return function playOrderFirst(" + firstSrc)(playOrder);

describe("Play page game order and notes", () => {
  it("is the sort the Play page and the home games shelf use, with the First in the list games ahead", () => {
    const fn = html.split("function viewPlay(sub){")[1].split("function gamePlate")[0];
    expect(fn).toContain(".sort(playOrderFirst(playFirstIds()))");
    expect(html).toContain("const shelf = onlineGames().slice().sort(playOrderFirst(playFirstIds()));");
  });

  it("puts the First in the list games at the very front, in that order, then the usual order (owner, 2026-12-16)", () => {
    const games = [
      { id: "game-a", title: "A", order: 0 },
      { id: "game-new", title: "Newest", badge: "New", createdAt: "2026-12-15" },
      { id: "game-kart-rally", title: "Kart Rally", badge: "New", createdAt: "2026-12-01" },
      { id: "game-chess-iq", title: "Chess IQ" },
      { id: "game-b", title: "B", order: 1 },
    ];
    const sorted = games.slice().sort(playOrderFirst(["game-kart-rally", "game-chess-iq", "game-missing"])).map((g) => g.title);
    expect(sorted).toEqual(["Kart Rally", "Chess IQ", "Newest", "A", "B"]);
    expect(games.slice().sort(playOrderFirst([])).map((g) => g.title)).toEqual(games.slice().sort(playOrder).map((g) => g.title));
  });

  it("puts every New game at the top, newest first, then the rest by order number, then A to Z", () => {
    const games = [
      { title: "Air Hockey Arcade" },
      { title: "UFO", order: 9 },
      { title: "Hands-Free Builder", order: 0 },
      { title: "Doodle Dash", order: 1, badge: "New", createdAt: "2026-10-17T18:00:00.000Z" },
      { title: "Word Quest", order: 0, badge: "New", createdAt: "2026-11-07T23:10:00.000Z" },
      { title: "Pathbuilder", order: 0, badge: "New", createdAt: "2026-10-28T06:00:00.000Z" },
      { title: "Bounce & Bank", order: 2 },
      { title: "Zebra Zoom" },
      { title: "Echo Matrix", order: 0, badge: "New", createdAt: "2026-11-08T02:15:00.000Z" },
      { title: "Chrono Billiards", order: 0, badge: "New", createdAt: "2026-11-08T03:18:00.000Z" },
    ];
    const sorted = games.slice().sort(playOrder).map((g) => g.title);
    expect(sorted).toEqual(["Chrono Billiards", "Echo Matrix", "Word Quest", "Pathbuilder", "Doodle Dash", "Hands-Free Builder", "Bounce & Bank", "UFO", "Air Hockey Arcade", "Zebra Zoom"]);
  });

  it("treats any other badge as an ordinary game", () => {
    const sorted = [{ title: "B", badge: "Popular", order: 3 }, { title: "A", order: 1 }].sort(playOrder).map((g) => g.title);
    expect(sorted).toEqual(["A", "B"]);
  });

  it("shows a game's note on its card and on its page, and Solar System Sandbox carries one", () => {
    expect(html).toContain('game__note">');
    expect(html).toContain('<div class="callout callout--info game__callout" role="note">');
    expect(html).toContain('slug:"spacetime-sandbox-simulator", note:"Best viewed on desktop or tablet."');
  });
});

// The game kiosk's pure logic (assets/lib/kiosk.js; owner, 2026-12-17): codes, the embed code, which games and books
// show and in what order, QR links, the sealed game's base address, the reader link and the idle reset.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

const lib = readFileSync(new URL("../assets/lib/kiosk.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const K = (() => {
  const s = lib.slice(lib.indexOf("/* BEGIN pure */"), lib.indexOf("/* END pure */"));
  return new Function(s + "\nreturn { SITE, codeFromName, isCode, embedCode, splitItems, visibleItems, qrLink, withBase, readerUrl, idle, BEAT };")();
})();
let fn;
beforeAll(async () => {
  globalThis.Deno = { env: { get: () => "" }, serve: () => {} };
  fn = await import("../supabase/functions/kiosk/index.ts");
});

describe("codes and the embed code", () => {
  it("makes a code from a restaurant's name", () => {
    expect(K.codeFromName("Joe's Diner!")).toBe("joes-diner");
    expect(K.codeFromName("  Café   Olé  ")).toBe("cafe-ole");
    expect(K.codeFromName("!!!")).toBe("");
    expect(K.codeFromName("a".repeat(60)).length).toBe(40);
    expect(K.isCode(K.codeFromName("x ".repeat(30)))).toBe(true);
  });
  it("checks a code", () => {
    expect(K.isCode("joes-diner")).toBe(true);
    for (const bad of ["Joes", "joes--diner", "-joes", "joes-", "", "a".repeat(41), "joes diner"]) expect(K.isCode(bad)).toBe(false);
  });
  it("gives the developer exactly what the share email gives them", () => {
    expect(K.SITE).toBe("https://www.chikescreativespace.com");
    expect(K.embedCode("joes-diner")).toEqual(fn.embedCode("joes-diner"));
  });
});

describe("which games and books show, in the site's order", () => {
  const games = [
    { id: "game-maze-quest", title: "Maze Quest", status: "published", interactive: true, kind: "embed", path: "games/maze-quest.html", order: 2, cover: { src: "a.jpg", focus: "50% 25%" }, players: "1" },
    { id: "game-word-quest", title: "Word Quest", status: "published", interactive: true, kind: "embed", path: "games/word-quest.html", order: 1, cover: { src: "b.jpg" } },
    { id: "game-new", title: "New One", status: "published", interactive: true, kind: "embed", hasFile: true, badge: "New", createdAt: "2026-12-10", cover: { src: "c.jpg" } },
    { id: "game-golden-door-dash", title: "Golden Door", status: "published", interactive: true, kind: "members", badge: "New", createdAt: "2026-12-01", cover: { src: "d.jpg" } },
    { id: "game-air-harp", title: "Air Harp", status: "published", interactive: true, kind: "embed", path: "games/air-harp.html", note: "Needs a camera", cover: { src: "e.jpg" } },
    { id: "game-draft", title: "Draft", status: "draft", interactive: true, kind: "embed", path: "games/x.html" },
    { id: "game-paper", title: "Paper", status: "published", interactive: false, kind: "offline" },
    { id: "game-nofile", title: "No File", status: "published", interactive: true, kind: "embed" },
  ];
  const stories = [
    { id: "story-b", title: "B Book", status: "published", order: 2, pages: [{}], card: { src: "b.webp" } },
    { id: "story-a", title: "A Book", status: "published", order: 1, pages: [{}], card: { src: "a.webp" } },
    { id: "story-how-computers-see", title: "How Computers See", status: "published", kind: "members", order: 3, image: { src: "h.webp", alt: "A boy" } },
    { id: "story-text-only", title: "Text Only", status: "published", order: 4 },
    { id: "story-draft", title: "Draft", status: "draft", pages: [{}] },
  ];
  const out = K.splitItems(games, stories, ["game-word-quest"]);
  it("lists games: pinned first, then New (newest first), then by order; family-account games marked", () => {
    expect(out.games.map((g) => g.id)).toEqual(["game-word-quest", "game-new", "game-golden-door-dash", "game-maze-quest"]);
    expect(out.games.find((g) => g.id === "game-golden-door-dash").free).toBe(false);
    expect(out.games.find((g) => g.id === "game-maze-quest")).toEqual({ id: "game-maze-quest", title: "Maze Quest", cover: { src: "a.jpg", focus: "50% 25%" },
      players: "1", free: true, kind: "game", path: "games/maze-quest.html", hasFile: false });
  });
  it("lists books by order; a family-account book stays (locked), a book with no pages and a draft go", () => {
    expect(out.books.map((b) => [b.id, b.free])).toEqual([["story-a", true], ["story-b", true], ["story-how-computers-see", false]]);
    expect(out.books[0].cover).toEqual({ src: "a.webp" });
    expect(out.books[2].cover).toEqual({ src: "h.webp", alt: "A boy" });   // a book with only an image (the Books page uses it too)
  });
  it("shows only free things when the restaurant picks Free games only", () => {
    expect(K.visibleItems(out.games, "free").map((g) => g.id)).toEqual(["game-word-quest", "game-new", "game-maze-quest"]);
    expect(K.visibleItems(out.books, "free").every((b) => b.free)).toBe(true);
    expect(K.visibleItems(out.games, "all").length).toBe(4);
  });
});

describe("links", () => {
  it("points each QR code at the site, with the kiosk's code", () => {
    expect(K.qrLink("games", "joes-diner")).toBe("https://www.chikescreativespace.com/play?k=joes-diner&from=qr");
    expect(K.qrLink("games", "joes-diner", "game-golden-door-dash")).toBe("https://www.chikescreativespace.com/play/game-golden-door-dash?k=joes-diner&from=qr");
    expect(K.qrLink("books", "joes-diner")).toBe("https://www.chikescreativespace.com/stories?k=joes-diner&from=qr");
    expect(K.qrLink("books", "joes-diner", "story-how-computers-see")).toBe("https://www.chikescreativespace.com/stories/story-how-computers-see?k=joes-diner&from=qr");
  });
  it("opens a book in the reader's kiosk mode", () => {
    // /books/reader, not reader.html: Pages redirects .html away, and the redirect target is what gets framed (review finding 1)
    expect(K.readerUrl("story-question-mark")).toBe("/books/reader?story=story-question-mark&kiosk=1");
    expect(K.readerUrl("a b")).toBe("/books/reader?story=a%20b&kiosk=1");
  });
  it("gives a sealed game the folder its own files live in", () => {
    const B = K.BEAT;   // the heartbeat goes in right after the base (review finding 2)
    expect(K.withBase("<html><head><title>x</title></head></html>", "games/maze-quest.html")).toBe('<html><head><base href="/games/">' + B + '<title>x</title></head></html>');
    expect(K.withBase('<!doctype html><HEAD lang="en"><b>', "games/ai/run.html")).toBe('<!doctype html><HEAD lang="en"><base href="/games/ai/">' + B + '<b>');
    expect(K.withBase("<p>no head</p>", "")).toBe('<base href="/">' + B + '<p>no head</p>');
  });
  it("tells the kiosk about every touch inside a sealed game, at most once a second, so playing never looks idle", () => {
    expect(K.BEAT).toMatch(/^<script>[\s\S]*<\/script>$/);
    for (const w of ['"pointerdown"', '"keydown"', '"touchstart"', "ccsKioskBeat", "parent.postMessage", "1000"]) expect(K.BEAT).toContain(w);
  });
});

describe("the idle reset", () => {
  // owner, 2026-12-17: no "Still here?" notice, and 5 minutes instead of 2
  it("is active for 5 minutes with no touch, then resets, with no warning in between", () => {
    expect(K.idle({ now: 299999, last: 0 })).toBe("active");
    expect(K.idle({ now: 300000, last: 0 })).toBe("reset");
    expect(K.idle({ now: 399999, last: 100000 })).toBe("active");
    expect(K.idle({ now: 120000, last: 0 })).toBe("active");
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* "You may also like:" at the end of a book (owner, 2026-11-30: "these buttons doesn't seem to work"): the book's frame is
   sandboxed without top navigation, so a card asks the site to open its page. */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const reader = readFileSync(new URL("../books/reader.html", import.meta.url), "utf8");

describe("book 'You may also like' cards", () => {
  it("the reader asks the site to open a card, and a card tap never turns the page", () => {
    expect(reader).toContain("window.parent.postMessage({ ccsOpen: a.getAttribute('href') }, '*');");
    expect(reader).toContain("e.target.closest('.mp__card')) return;");
  });
  it("the site opens only book, episode and game addresses, only from the game stage frame", () => {
    const i = html.indexOf('typeof d.ccsOpen !== "string"');
    expect(i).toBeGreaterThan(-1);
    const block = html.slice(i, html.indexOf("});", i));
    expect(block).toContain("ev.source !== stage.contentWindow");
    const re = /\^\\\/\(stories\|watch\|play\)\\\/\[\\w-\]\+\$/;
    expect(block).toMatch(re);
    const ok = new RegExp("^\\/(stories|watch|play)\\/[\\w-]+$");
    for (const p of ["/stories/story-kiyah-missing-green", "/watch/vide-mv4dzipw-5", "/play/game-matching-suits"]) expect(ok.test(p), p).toBe(true);
    for (const p of ["//evil.example/play/x", "/admin", "/play/x?y=1", "javascript:alert(1)", "https://x.com/play/a"]) expect(ok.test(p), p).toBe(false);
    expect(block).toContain('closeGameStage();');
  });
  /* owner, 2026-11-30: "why do these pages exists? we should remove them" (a book's own info page) */
  it("a book's address shows the Books page with the book open, never a page of its own", () => {
    const i = html.indexOf("function viewStory(id){");
    const view = html.slice(i, html.indexOf("\n}\n", i));
    expect(view).toContain("if (findBook(s.id)){");
    expect(view).toContain('ACTIONS["open-book"]');
    expect(view).toContain("return viewStories();");
    expect(view.indexOf("return viewStories();")).toBeLessThan(view.indexOf('data-act="share"'));
  });
  it("closing the book by hand leaves the Books page address, so it doesn't open again", () => {
    expect(html).toContain('"close-game": () => { if (closeGameStage()) leaveBookAddress(); },');
    expect(html).toContain('if (ev.key === "Escape" && closeGameStage()){ leaveBookAddress(); return; }');
    expect(html).toContain('history.replaceState(history.state, "", SITE_BASE + "stories")');
  });
  it("the book frame still has no top navigation", () => {
    expect(html).not.toMatch(/id="gamestage-frame"[^>]*allow-top-navigation/);
  });
});

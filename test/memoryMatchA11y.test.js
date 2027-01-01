// Memory Match accessibility pass (2026-12-31): one polite status announcer for discrete events (never the timer),
// the game name as the page's h1, and blue Play buttons.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../games/memory-match.html", import.meta.url), "utf8");

describe("status announcer", () => {
  it("is one visually hidden polite status region", () => {
    expect((page.match(/role="status"/g) || []).length).toBe(2);   // the loader's own, plus the game's
    expect(page).toContain('<p class="sr-only" id="mm-status" role="status" aria-live="polite" aria-atomic="true"></p>');
    expect(page).toMatch(/\.sr-only \{[^}]*clip: rect\(0 0 0 0\);/);
  });

  it("announces pair found, not a match and the win, once each", () => {
    expect(page).toContain("announce('Pair found. ' + matchedPairs + ' of ' + totalPairs + ' pairs.');");
    expect(page).toContain("announce('Not a match. The cards turn back over.');");
    expect(page).toContain("announce('You matched them all! All ' + totalPairs + ' pairs found.');");
  });

  it("never reads the running timer", () => {
    const tick = page.split("const updateTimerDisplay = () => {")[1].split("};")[0];
    expect(tick).not.toContain("announce(");
    expect(page).not.toMatch(/id="timer-display"[^>]*aria-live/);
    expect(page).not.toMatch(/announce\([^)]*timerDisplay/);
  });
});

describe("headings and buttons", () => {
  it("has the game name as the page's only h1, styled like the modal headings", () => {
    expect((page.match(/<h1[\s>]/g) || []).length).toBe(1);
    expect(page).toContain('<h1 id="start-title">Memory Match</h1>');
    expect(page).toMatch(/\.modal-content h1,\s*\.modal-content h2 \{/);
  });

  it("makes Start game and Play again the site blue", () => {
    expect(page).toContain("#start-game-btn,#replay-btn,#play-again-btn{background:#1273B0 !important;color:#FFF6EE !important}");
  });
});

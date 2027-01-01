// Word Quest accessibility pass (2026-12-31): a polite status announcer (word found, round done, time up; never the clock),
// a combo badge screen readers read, reduced motion for pop and shake, the site-blue Play button, and letters that never
// shrink under 28px (the board scrolls inside its own box with a soft fade instead).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../games/word-quest.html", import.meta.url), "utf8");
const reduceBlock = page.split("@media (prefers-reduced-motion:reduce){")[1].split(/\r?\n\}/)[0];

describe("status announcer", () => {
  it("is one visually hidden polite status region", () => {
    expect(page).toContain('<p class="sr-only" id="wq-status" role="status" aria-live="polite" aria-atomic="true"></p>');
    expect(page).toMatch(/\.sr-only\{[^}]*clip:rect\(0 0 0 0\)/);
  });

  it("says a found word, a secret word, all found and time up", () => {
    expect(page).toContain('announce("Found " + m.word);');
    expect(page).toContain('announce("Found secret word " + m.word);');
    expect(page).toContain('announce("All words found! " + (st.mode === "arcade" ? "Round " + st.round + " done." : "Board clear."));');
    expect(page).toContain('announce("Time\'s up!");');
  });

  it("never reads the clock", () => {
    const clock = page.split("function paintClock(")[1].split("\n  }")[0];
    expect(clock).not.toContain("announce(");
    const frame = page.split("function frame(now){")[1].split("\n  }")[0];
    expect(frame).not.toContain("announce(");
  });
});

describe("combo badge", () => {
  it("has a role so its label is read, and the label follows the number", () => {
    expect(page).toContain('<span class="badge combo" id="combo" role="img" aria-label="Combo x1">');
    expect(page).toContain('el.setAttribute("aria-label", "Combo " + txt);');
  });
});

describe("reduced motion", () => {
  it("stops the letter pop, the wrong-pick shake and the combo bump", () => {
    expect(reduceBlock).toContain(".letters span.got,.marks .sel-bad,.combo.hot{animation:none}");
  });
});

describe("Play button", () => {
  it("is the site blue #1273B0 with white text", () => {
    const cta = page.split(".wq .cta{")[1].split("}")[0];
    expect(cta).toContain("background:#1273B0 !important;color:#fff");
    expect(cta).not.toContain("var(--blue)");
  });
});

describe("touch targets", () => {
  it("never make a letter smaller than 28px", () => {
    expect(page).toContain("const MIN_CELL = 28;");
    expect(page).toContain("const cell = Math.max(MIN_CELL, Math.min(78, fit));");
    expect(page).not.toContain("Math.max(16, Math.min(78");
  });

  it("scroll a board that does not fit inside its box, with a fade on the side that has more", () => {
    expect(page).toContain('wrap.classList.toggle("scrolls", fit < MIN_CELL);');
    expect(page).toMatch(/\.board-wrap\.scrolls\{overflow:auto;/);
    expect(page).toContain('wrap.style.maskImage = mask;');
    expect(page).toContain('const mask = l || r || t || b ? band("right", l, r) + "," + band("bottom", t, b) : "";');
    expect(page).toContain('$("board-wrap").addEventListener("scroll", edgeFade, { passive:true });');
  });
});

// Echo Matrix accessibility pass (2026-12-31): flash safety (never more than 3 flashes a second, soft fades),
// a Slow lights pill (on by default for K and 1st, remembered per device), presses count on release,
// no synthesized pad tones, reduced-motion coverage and a streak that screen readers read.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../games/echo-matrix.html", import.meta.url), "utf8");
const block = page.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const R = new Function(block + "; return { GRADES, GRADE_ORDER, MODES, tempoFor, slowLightsDefault, MIN_TEMPO, SLOW_TEMPO };")();
const css = page.split("<style>")[1].split("</style>")[0];
const reduceBlock = css.split("@media (prefers-reduced-motion:reduce){")[1].split(/\r?\n\}/)[0];

describe("flash safety", () => {
  it("never lights faster than 3 flashes a second, in any grade, mode or round", () => {
    expect(R.MIN_TEMPO).toBeGreaterThanOrEqual(334);
    for (const g of R.GRADE_ORDER)
      for (const m of Object.keys(R.MODES))
        for (const round of [1, 5, 20, 200])
          for (const slow of [false, true]) expect(R.tempoFor(g, m, round, slow)).toBeGreaterThanOrEqual(334);
  });

  it("fades the pad light on and off instead of a hard switch", () => {
    const pad = css.split(".pad{")[1].split("}")[0];
    expect(pad).toMatch(/background-color \.12s ease-out/);
    expect(pad).toMatch(/filter \.12s ease-out/);
  });
});

describe("Slow lights", () => {
  it("has no speed-up between rounds and a slower base, Rush included", () => {
    for (const g of R.GRADE_ORDER)
      for (const m of Object.keys(R.MODES)) {
        const t1 = R.tempoFor(g, m, 1, true);
        expect(t1).toBeGreaterThanOrEqual(700);
        expect(R.tempoFor(g, m, 30, true)).toBe(t1);
        expect(t1).toBeGreaterThanOrEqual(R.tempoFor(g, m, 1, false));
      }
    expect(R.SLOW_TEMPO).toBeGreaterThanOrEqual(700);
  });

  it("is on by default for K and 1st, off for older grades, and a saved choice wins", () => {
    expect(R.GRADE_ORDER.map((g) => R.slowLightsDefault(g, null))).toEqual([true, true, false, false, false, false]);
    expect(R.slowLightsDefault("K", false)).toBe(false);
    expect(R.slowLightsDefault("5", true)).toBe(true);
  });

  it("is a pill beside the ways to play, a toggle button remembered on this device", () => {
    expect(page).toMatch(/<button type="button" class="slow-pill" id="slow-lights" aria-pressed="false">/);
    expect(page.indexOf('id="slow-lights"')).toBeGreaterThan(page.indexOf('data-mode="rush"'));
    expect(page.indexOf('id="slow-lights"')).toBeLessThan(page.indexOf('id="play"'));
    expect(page).toContain('store.get("echomatrix-slow", null)');
    expect(page).toContain('store.set("echomatrix-slow", !slowOn())');
    expect(page).toContain("tempoFor(st.grade, st.mode, st.round, slowOn())");
  });
});

describe("pads", () => {
  it("count a press when the finger lifts (click), never on pointerdown", () => {
    const build = page.split("function buildPads(){")[1].split(/\r?\n {2}\}/)[0];
    expect(build).toContain('b.addEventListener("click", () => tap(i));');
    expect(build).not.toMatch(/pointerdown[^\n]*tap\(/);
  });

  it("make no synthesized sound anywhere in the game", () => {
    expect(page).not.toMatch(/createOscillator|AudioContext|webkitAudioContext/);
    expect(page).not.toContain("noteFor");
  });
});

describe("reduced motion and screen readers", () => {
  it("stops the miss shake, the lit scale, the heart drop and the streak bump", () => {
    expect(reduceBlock).toMatch(/\.pad\.miss,\.pad\.lit,\.hearts svg\.drop,\.streak\.hot,\.matrix\.shake\{animation:none\}/);
    expect(reduceBlock).toMatch(/\.pad\.lit,\.pad\.lit svg\{transform:none\}/);
  });

  it("reads the streak (it has a role, so its label is announced)", () => {
    expect(page).toContain('<span class="badge streak" id="streak" role="img" aria-label="Streak x1">x1</span>');
    expect(page).toContain('$("streak").setAttribute("aria-label", "Streak x" + st.combo);');
  });

  it("keeps emojis out", () => {
    expect(page).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../supabase/private-games/ribbon-road.html", import.meta.url), "utf8");
const pause = page.slice(page.indexOf('<div class="over" id="pauseOver">'), page.indexOf('<div class="over" id="pauseOver">') + 6000).split(/<div class="over" id="(?!pauseOver)/)[0];

describe("Ribbon Road pause menu (owner 2026-12-24: icons, spacing, buttons you can tell apart)", () => {
  it("every action and every quality choice has an icon", () => {
    for (const id of ["bResume", "bRestart", "bPauseMap", "bMenu"]) {
      const btn = pause.match(new RegExp('<button[^>]*id="' + id + '"[\\s\\S]*?</button>'));
      expect(btn, id).toBeTruthy();
      expect(btn[0], id).toContain("<svg");
    }
    const q = [...pause.matchAll(/<button[^>]*class="[^"]*\bq\b[^"]*"[\s\S]*?<\/button>/g)].map((m) => m[0]);
    expect(q.length).toBe(3);
    for (const b of q) expect(b).toContain("<svg");
  });
  it("Keep driving is the big blue button; the others are tiles; quality is a separate switch", () => {
    expect(pause).toMatch(/class="[^"]*\bpm-go\b[^"]*"[^>]*id="bResume"/);
    for (const id of ["bRestart", "bPauseMap", "bMenu"]) expect(pause).toMatch(new RegExp('class="[^"]*\\bpm-tile\\b[^"]*"[^>]*id="' + id + '"'));
    expect(pause).toMatch(/class="[^"]*\bqrow\b[^"]*\bpm-seg\b/);
  });
});

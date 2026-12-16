// A game cover can carry a focus point ("50% 10%"): the Play page's wide cards and the game posters
// crop a 4:3 cover, and the focus keeps the kid's face in view (owner, 2026-12-15: "the image is
// cropped out and you can't see the character").
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = html.split("function coverFocus(")[1].split("\nfunction ")[0];
const coverFocus = new Function("return function coverFocus(" + src)();

const K5 = ["melody-flyer", "code-the-path", "sort-the-river", "spelling-summit",
  "mental-math-rally", "coin-catch", "color-mix-maze", "skip-count-bounce"];

describe("cover focus point", () => {
  it("turns a plain percentage pair into an object-position style", () => {
    expect(coverFocus({ src: "a.jpg", focus: "50% 10%" })).toBe(' style="object-position:50% 10%"');
  });

  it("adds nothing when there is no focus, or the focus is not two plain percentages", () => {
    expect(coverFocus({ src: "a.jpg" })).toBe("");
    expect(coverFocus(null)).toBe("");
    expect(coverFocus({ focus: "top" })).toBe("");
    expect(coverFocus({ focus: '50% 0%" onerror="x' })).toBe("");
  });

  it("is used by the Play page card, the posters, the game photo, the Online Games Top 5 and the portal card", () => {
    expect(html.match(/coverFocus\(g\.cover\)/g).length).toBe(7);
    expect(html).toContain("coverFocus(e.cover)");
  });

  it("is set on all 8 K-5 learning game rows (games and portal)", () => {
    for (const n of K5){
      const sql = readFileSync(new URL("../supabase/" + n + ".sql", import.meta.url), "utf8");
      const hits = sql.match(new RegExp('"cover":\\{"src":"assets/games/' + n + '\\.jpg","alt":"[^"]*","focus":"\\d{1,3}% \\d{1,3}%"\\}', "g")) || [];
      expect(hits.length, n).toBe(2);
    }
  });
});

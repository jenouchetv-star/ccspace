// Every private (family-account) game plays with a game controller (owner, 2026-12-23: "add controller support to
// all 17"). Each page loads the shared kit (games/pad-kit.js) before its own code, moves through its buttons with
// CCSPad.nav, guards for a page where the kit did not load, and names the controller in words that fit every brand.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const GAMES = ["color-mix-maze", "code-the-path", "sort-the-river", "skip-count-bounce",
  "spelling-summit", "mental-math-rally", "math-robot", "pic-pop-puzzle", "coin-catch",
  "star-catcher", "melody-flyer", "bolt-course", "matching-suits",
  "ai-game-lab", "air-harp", "gesture-lab", "hands-free-builder"];

describe("private games with a controller", () => {
  for (const g of GAMES){
    it(g, () => {
      const s = read("supabase/private-games/" + g + ".html");
      const kit = s.indexOf('<script src="/games/pad-kit.js"></script>');
      expect(kit, "loads pad-kit").toBeGreaterThan(0);
      expect(s, "menus and buttons move with the controller").toContain("CCSPad.nav(");
      expect(s, "works when the kit is missing").toMatch(/if \(window\.CCSPad\)|window\.CCSPad &&/);
      expect(s, "brand-neutral words").not.toMatch(/\bA button\b|\bCross button\b|\bX button\b/);
    });
  }
});

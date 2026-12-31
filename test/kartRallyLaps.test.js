// Kart Rally races are 3 laps each (owner 2026-12-31); AI Game Lab race games keep their own default.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../games/kart-rally.html", import.meta.url), "utf8");

describe("Kart Rally laps", () => {
  it("every race is 3 laps", () => {
    expect(page).toMatch(/const TYPE = "race"/);
    expect(page).toMatch(/const UNIT_DEF = \{[^}]*\brace:3\b/);
  });
});

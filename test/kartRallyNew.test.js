// CCS 3D kit phase 3: Kart Rally's new engine (race-new.js on three.js 0.160).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { KIT_THREE_NAMES } from "../scripts/build-three.mjs";

const src = readFileSync("games/ai-game-lab/games/race-new.js", "utf8");
const snap = src.slice(src.indexOf("function snapshot("), src.indexOf("AGM.games.race ="));

describe("Kart Rally new engine: faithful port", () => {
  it("keeps the race contract and says it is the new look", () => {
    expect(src).toMatch(/AGM\.games\.race = \{ run, snapshot, supports:\{ startAt:true, big:true \}, look:"new" \}/);
  });
  it("uses r128's color and light rules so the first port looks the same", () => {
    expect(src).toContain("ColorManagement.enabled = false");
    expect(src).toContain("LinearSRGBColorSpace");
    expect(src).toContain("useLegacyLights = true");
  });
  it("snapshots still use the one shared offscreen renderer", () => {
    expect(snap).toContain("K.snap3D(");
    expect(snap).not.toContain("WebGLRenderer");
  });
  it("uses only names the trimmed build exports", () => {
    for (const m of src.matchAll(/THREE\.([A-Z][A-Za-z0-9]*)/g)) expect(KIT_THREE_NAMES, m[1]).toContain(m[1]);
  });
});

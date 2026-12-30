// CCS 3D kit phase 3: the trimmed three.js build that Kart Rally's new look loads.
import { describe, it, expect } from "vitest";
import { readFileSync, statSync, existsSync } from "node:fs";
import { KIT_THREE_NAMES } from "../scripts/build-three.mjs";

const OUT = "assets/vendor/three/0.160.0/three.kit.min.js";
const used = (file) => [...new Set([...readFileSync(file, "utf8").matchAll(/THREE\.([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1]))];

describe("trimmed three.js build", () => {
  it("exports every name the race engine uses", () => {
    for (const f of ["games/ai-game-lab/games/race.js", "games/ai-game-lab/arcade-kit.js", "games/ai-game-lab/games/flight-new.js"]) {
      for (const n of used(f)) expect(KIT_THREE_NAMES, f + " uses " + n).toContain(n);
    }
  });
  it("is smaller than the r128 build", () => {
    expect(existsSync(OUT)).toBe(true);
    expect(statSync(OUT).size).toBeLessThan(603445);
  });
  it("exports the listed names", async () => {
    const mod = await import("../" + OUT);
    for (const n of KIT_THREE_NAMES) expect(mod[n], n).toBeDefined();
  });
});

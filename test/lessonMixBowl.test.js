// Kiyah's Color Kitchen "Frost it" rounds: the child mixes the frosting color in a bowl (owner 2026-12-20:
// "replace the gem grab concept with something far more interactive"). Every task can be made, wrong mixes get a
// tip, and every tip the bowl can say is a recorded clip.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const player = readFileSync(new URL("../games/lesson-player.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const voice = player.split("/* BEGIN voice-pure */")[1].split("/* END voice-pure */")[0];
const mix = player.split("/* BEGIN mix-pure */")[1].split("/* END mix-pure */")[0];
const M = new Function("esc", voice + mix + "; return { checkMix, mixTipLines, mixRGB, MIX_TIP, lineKey };")(String);
const L = JSON.parse(readFileSync(new URL("../assets/learning/lessons/kiyahs-color-kitchen.json", import.meta.url), "utf8"));
const bowl = (o) => Object.assign({ red: 0, yellow: 0, blue: 0, white: 0, black: 0 }, o);

/* a bowl a child could make for each task, in grade order */
const GOOD = {
  0: [{ red: 2, yellow: 2 }, { yellow: 2, blue: 2 }, { red: 2, blue: 2 }, { red: 1, white: 3 }],
  1: [{ red: 1, blue: 1, white: 3 }, { blue: 2, black: 1 }, { yellow: 1, blue: 1, white: 3 }, { red: 2, black: 1 }],
  2: [{ red: 1, yellow: 2 }, { blue: 2, yellow: 1 }, { blue: 1, white: 3 }, { red: 1, yellow: 1 }],
  3: [{ red: 2, yellow: 1 }, { blue: 2, yellow: 1 }, { red: 1 }, { yellow: 1 }],
  4: [{ red: 1, white: 2 }, { red: 2, black: 1 }, { red: 3, yellow: 1 }, { red: 2, yellow: 2, blue: 1 }],
  5: [{ blue: 2, black: 2 }, { yellow: 1, blue: 1, white: 8 }, { red: 2 }, { yellow: 3, red: 1 }]
};

describe("Frost it: the mixing bowl round", () => {
  const rounds = Object.entries(L.grades).map(([g, set]) => [g, set.rounds.find(r => r.type === "mix")]);
  it("every grade has one Frost it round of 4 tasks, in place of Gem grab", () => {
    for (const [g, rd] of rounds){
      expect(rd, "grade " + g).toBeTruthy();
      expect(rd.title).toBe("Frost it");
      expect(rd.items).toHaveLength(4);
      expect(L.grades[g].rounds.some(r => r.type === "pop")).toBe(false);
    }
  });
  it("each task is made by a sensible bowl", () => {
    for (const [g, rd] of rounds) rd.items.forEach((it, i) => expect(M.checkMix(it.goal, bowl(GOOD[g][i])), "grade " + g + " task " + (i + 1)).toEqual({ ok: true }));
  });
  it("an empty bowl, a plain-white bowl or a brown bowl never passes", () => {
    for (const [, rd] of rounds) for (const it of rd.items){
      expect(M.checkMix(it.goal, bowl({}))).toEqual({ tip: M.MIX_TIP.empty });
      expect(M.checkMix(it.goal, bowl({ white: 4 })).ok).toBeFalsy();
      if (it.goal.kind !== "contrast") expect(M.checkMix(it.goal, bowl({ red: 2, yellow: 2, blue: 2 })).ok).toBeFalsy();
    }
  });
  it("every tip the bowl says is a recorded clip", () => {
    const said = new Set(M.mixTipLines());
    const tries = [{ red: 1 }, { yellow: 1 }, { blue: 1 }, { red: 3, yellow: 1 }, { red: 1, yellow: 3 }, { blue: 3, yellow: 1 }, { red: 1, white: 1 },
      { red: 1, black: 1 }, { red: 1, yellow: 1, white: 1 }, { red: 1, yellow: 1, black: 1 }, { red: 1, blue: 1 }, { yellow: 1, blue: 1, black: 1 }, { white: 2 }, { black: 2 }];
    for (const [, rd] of rounds) for (const it of rd.items) for (const t of tries){
      const r = M.checkMix(it.goal, bowl(t));
      if (r.ok) continue;
      expect(said.has(r.tip) || r.tip === it.goal.extra, r.tip).toBe(true);
      expect(existsSync(new URL("../assets/learning/voice/" + M.lineKey(r.tip) + ".mp3", import.meta.url)), r.tip).toBe(true);
    }
  });
  it("white frosting makes a tint, black a shade, red and yellow orange", () => {
    const [r, g, b] = M.mixRGB(bowl({ red: 1, yellow: 1 }));
    expect(r).toBe(255); expect(g).toBeGreaterThan(100); expect(g).toBeLessThan(160); expect(b).toBeLessThan(20);
    expect(M.mixRGB(bowl({ red: 1, white: 3 }))[1]).toBeGreaterThan(M.mixRGB(bowl({ red: 1 }))[1]);
    expect(M.mixRGB(bowl({ red: 1, black: 1 }))[0]).toBeLessThan(200);
    expect(M.mixRGB(bowl({}))).toEqual([255, 255, 255]);
  });
});

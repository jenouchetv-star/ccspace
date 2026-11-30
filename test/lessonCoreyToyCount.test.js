// Learning: Corey's Toy Count, the first lesson for the lesson player (games/lesson-player.html). Every grade, K to 5,
// gets its own 20 to 40 questions in 4 rounds (one of them the Pop it AR round), a skill for the report, and a
// worksheet; every answer is one of its choices. Draft: docs/mockups/learning/learning-drafts.html (parts 2, 4 to 7).
import { describe, it, expect } from "vitest";
import fs from "node:fs";

const L = JSON.parse(fs.readFileSync(new URL("../assets/learning/lessons/corey-toy-count.json", import.meta.url), "utf8"));
const GRADES = ["0", "1", "2", "3", "4", "5"];
const typeOf = (round, item) => item.type || round.type;

describe("Corey's Toy Count lesson", () => {
  it("names itself for the player", () => {
    expect(L.id).toBe("corey-toy-count");
    expect(L.id).toMatch(/^[a-z0-9-]{1,60}$/);
    expect(typeof L.title).toBe("string");
    expect(L.subject).toBe("math");
  });

  it("has 6 grades, K to 5th", () => {
    expect(Object.keys(L.grades).sort()).toEqual(GRADES);
  });

  for (const g of GRADES) {
    describe("grade " + g, () => {
      const set = L.grades[g];

      it("has a skill and a worksheet", () => {
        expect(typeof set.skill).toBe("string");
        expect(set.skill.length).toBeGreaterThan(0);
        expect(Array.isArray(set.worksheet && set.worksheet.parts)).toBe(true);
        expect(set.worksheet.parts.length).toBeGreaterThan(0);
        for (const p of set.worksheet.parts) {
          expect(["count", "circle", "write", "trace", "draw", "lines"]).toContain(p.kind);
          expect(typeof p.title).toBe("string");
        }
      });

      it("has 4 rounds, one of them a pop round", () => {
        expect(set.rounds).toHaveLength(4);
        expect(set.rounds.filter((r) => r.type === "pop")).toHaveLength(1);
        for (const r of set.rounds) expect(["choice", "count", "order", "pop", "hunt"]).toContain(r.type);
      });

      it("has 20 to 40 items", () => {
        const n = set.rounds.reduce((a, r) => a + r.items.length, 0);
        expect(n).toBeGreaterThanOrEqual(20);
        expect(n).toBeLessThanOrEqual(40);
      });

      it("gives every choice, count and pop item unique choices with its answer among them", () => {
        for (const r of set.rounds) {
          for (const it of r.items) {
            const t = typeOf(r, it);
            if (!["choice", "count", "pop"].includes(t)) continue;
            expect(typeof it.q).toBe("string");
            expect(Array.isArray(it.choices)).toBe(true);
            expect(new Set(it.choices).size, it.q).toBe(it.choices.length);
            expect(it.choices, it.q).toContain(it.answer);
          }
        }
      });

      it("gives every order item the same tiles as its answer", () => {
        for (const r of set.rounds) {
          for (const it of r.items) {
            if (typeOf(r, it) !== "order") continue;
            expect([...it.tiles].sort()).toEqual([...it.answer].sort());
            expect(new Set(it.tiles).size).toBe(it.tiles.length);
          }
        }
      });
    });
  }
});

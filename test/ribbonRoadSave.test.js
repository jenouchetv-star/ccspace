import { describe, it, expect } from "vitest";
import { readSave, bestStars, recordBest, gradeFrom, levelFor, answerFor, SKILLS } from "../games/ribbon-road/js/save.js";
import { answerFromMessage } from "../assets/lib/progress.js";

const errand = { id: "s4-museum", step: 4, title: "Dinosaur day" };
describe("Ribbon Road saves and the parent report", () => {
  it("answerFor passes answerFromMessage and keeps the skill", () => {
    const a = answerFor({ errand, stars: 3, wrongTurns: 0, meters: 1300, shortestMeters: 1200 }, 4);
    const got = answerFromMessage({ ccsAnswer: a });
    expect(got).not.toBeNull();
    expect(got.skill).toBe("Compass directions");
    expect(got).toMatchObject({ game: "ribbon-road", qid: "rr-s4-museum", subject: "math", level: "g45", correct: true, tries: 1, hints: 0 });
    expect(got.answer).toBe("Got there in 0.8 mi (shortest 0.7 mi), 3 of 3 stars");
  });
  it("is correct only with 3 stars, and counts wrong turns as tries (at most 50)", () => {
    const a = answerFor({ errand, stars: 2, wrongTurns: 80 }, null);
    expect(a.correct).toBe(false); expect(a.tries).toBe(50); expect(a.level).toBe("g23");
    expect(answerFromMessage({ ccsAnswer: a })).not.toBeNull();
  });
  it("levels follow the grade", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(levelFor)).toEqual(["k1", "k1", "g23", "g23", "g45", "g45", "g45"]);
    expect(gradeFrom("3")).toBe(3); expect(gradeFrom(7)).toBe(null); expect(gradeFrom(undefined)).toBe(null);
  });
  it("every step has a skill name", () => { for (let s = 1; s <= 7; s++) expect(SKILLS[s]).toBeTruthy(); });
  it("best stars are kept", () => {
    const b = {};
    recordBest(b, "x", 2); recordBest(b, "x", 1); expect(b.x).toBe(2);
    recordBest(b, "x", 3); expect(b.x).toBe(3);
  });
  it("a broken save loads as empty", () => {
    expect(readSave("{oops")).toEqual({}); expect(readSave("[1]")).toEqual({}); expect(readSave(null)).toEqual({});
    expect(bestStars({ progress: { best: { a: 3, b: 9, c: "x" } } })).toEqual({ a: 3 });
  });
});

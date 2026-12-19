// Shapes with Kiyah (games/shapes.html, owner 2026-12-18): it teaches before it asks, speaks every line in Kokoro clips,
// names shapes with the right "a" or "an", sends the parent report levels it accepts, and keeps each part's badge.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { answerFromMessage } from "../assets/lib/progress.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const page = read("games/shapes.html");

describe("Shapes with Kiyah", () => {
  it("is a ready Math lesson with its own page and cover", () => {
    const index = read("index.html");
    expect(index).toContain('{ id:"shapes", title:"Shapes with Kiyah", friend:"kiyah", subject:"math", icon:"shapes", path:"games/shapes.html"');
    expect(index).toMatch(/const LESSONS_READY = \[[^\]]*"shapes"/);
    expect(existsSync(new URL("../assets/learning/cards/shapes.webp", import.meta.url))).toBe(true);
  });

  it("teaches each new kind of question before asking it (context/lessons.md)", () => {
    expect(page).toContain("if (!taught3.has(q.type)) return teach3(q.type);");
    expect(page).toContain("if (!taught4) return teach4();");
  });

  it("never says 'a oval' or 'a octagon'", () => {
    expect(page).not.toMatch(/\b[aA] \$\{(lower\(|[\w.]+\.name\.toLowerCase\(\))/);
    expect(page).toContain('const aN = (s) => (/^[aeiou]/i.test(s.name) ? "an " : "a ") + s.name.toLowerCase();');
  });

  it("sends answers the parent report takes (levels k1, g23, g45)", () => {
    expect(page).toContain('const LEVEL = { "K-1": "k1", "2-3": "g23", "4-5": "g45" };');
    expect(page).toContain("level: LEVEL[a.level] || \"k1\"");
    const msg = { ccsAnswer: { game: "lesson-shapes", subject: "math", hints: 0, qid: "sh-sides-square", level: "k1", correct: true,
      question: "How many sides does it have?", answer: "4", why: "A square has 4 sides.", given: "4", tries: 1, skill: "sides" } };
    expect(answerFromMessage(msg)).not.toBeNull();
  });

  it("keeps the badges on this device and earns Parts 1, 2 and 5 by exploring", () => {
    expect(page).toContain('const BADGE_KEY = "ccs-shapes-badges";');
    for (const id of ["flat-shape-finder", "solid-shape-explorer", "sketch-artist"]) expect(page).toContain(`goalStep("${id}"`);
    for (const id of ["side-counter", "match-master"]) expect(page).toContain(`celebrate("${id}", R.score)`);
  });

  it("has a recorded clip for every line Kiyah says", () => {
    const out = execFileSync(process.execPath, ["scripts/shapes-lines.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const lines = JSON.parse(out);
    expect(lines.length).toBeGreaterThan(400);
    const missing = lines.filter((l) => !existsSync(new URL("../assets/learning/voice/" + l.key + ".mp3", import.meta.url)));
    expect(missing.map((l) => l.text)).toEqual([]);
  });
});

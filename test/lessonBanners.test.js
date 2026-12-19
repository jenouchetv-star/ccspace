// Lesson landing pages: each lesson shows a painted banner (owner, 2026-12-19: "elevate the landing pages
// to all of the lessons using higgsfield"), and the colors stay on the CCS brand palette (no brown).
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const html = readFileSync("games/lesson-player.html", "utf8");
const banners = JSON.parse(html.match(/const BANNERS = (\{[\s\S]*?\});/)[1]);

describe("lesson banners", () => {
  it("lists a banner for every lesson the player runs", () => {
    const lessons = readdirSync("assets/learning/lessons").filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
    for (const id of lessons) expect(banners[id], id).toBeTruthy();
  });

  it("has the picture for every listed banner", () => {
    for (const id of Object.keys(banners)) expect(existsSync(`assets/learning/banners/${id}.webp`), id).toBe(true);
  });

  it("uses CCS brand colors for every subject (no brown)", () => {
    const colors = JSON.parse(html.match(/const SUBJECT_COLOR = (\{[^}]*\});/)[1].replace(/(\w+):/g, '"$1":'));
    const brand = ["#6C3E8C", "#3A7A37", "#1273B0", "#BC3229", "#9C2287", "#0C6B64", "#C4661A", "#0A5280", "#235E85"];
    for (const [subj, c] of Object.entries(colors)) expect(brand, subj).toContain(c);
  });
});

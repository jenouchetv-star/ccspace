// A child is a single-word nickname (owner 2026-12-31: "call it child's nickname ... only a single word or name is allowed").
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const site = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const fnSrc = readFileSync(new URL("../supabase/functions/kid-progress/index.ts", import.meta.url), "utf8");

describe("child's nickname", () => {
  it("the box is labeled Child's nickname and hints one word", () => {
    expect(site).toContain('placeholder="Child’s nickname (one word)" aria-label="Child’s nickname, one word"');
  });
  it("spaces can't be typed into it", () => {
    expect(site).toContain('contains("pr-field--name") && /\\s/.test(el.value)');
    expect(site).toContain('el.value = el.value.replace(/\\s+/g, "");');
  });
  it("the page and the server take one word: letters, with ' or - only inside", () => {
    const re = /\^\\p\{L\}\+\(\?:\['-\]\\p\{L\}\+\)\*\$/;
    expect(site).toMatch(re);
    expect(fnSrc).toMatch(re);
  });
});

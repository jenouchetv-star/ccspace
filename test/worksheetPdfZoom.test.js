// The worksheet PDF is drawn in an 816px-wide copy of the page; the phone rule (max-width 860px) shrank it to 45% and
// piled the text on top of itself (owner 2026-12-31). The PDF copy must always draw at full size.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../worksheets/kit.css", import.meta.url), "utf8");
const js = readFileSync(new URL("../worksheets/kit.js", import.meta.url), "utf8");

describe("worksheet PDF", () => {
  it("draws at full size even though the PDF copy is phone-width", () => {
    expect(js).toContain('document.body.classList.add("pdfing")');
    expect(js).toContain("windowWidth: 816");
    expect(css).toContain("@media (max-width: 860px){ #sheets{ zoom:.45; } }");
    expect(css).toContain("body.pdfing #sheets{ zoom:1 !important; }");
    expect(css.indexOf("body.pdfing #sheets{ zoom:1")).toBeGreaterThan(css.indexOf("zoom:.45"));
  });
});

// The header row never overlaps (owner 2026-12-31: "overlapping"): navFit() slims the links, then shows For Grown-Ups as
// its icon only, and slides the For Grown-Ups menu so it never opens past the left edge of the window.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => { const i = index.indexOf("function " + name + "("); return index.slice(i, index.indexOf("\n}\n", i)); };

describe("header fit", () => {
  it("measures the For Grown-Ups link against the buttons and tightens in two steps", () => {
    const f = fn("navFit");
    expect(f).toContain('.nav__item--grown');
    expect(f).toContain('.nav__actions');
    expect(f).toContain('b.classList.add("nav-tight")');
    expect(f).toContain('b.classList.add("nav-tighter")');
    expect(f).toContain("window.innerWidth <= 1080");
  });
  it("keeps the For Grown-Ups menu inside the window", () => {
    const f = fn("navFit");
    expect(f).toContain('.nav__item--grown .nav__menu');
    expect(f).toMatch(/if \(left < 16\) menu\.style\.right = /);
  });
  it("has the tight styles, hiding only the label visually", () => {
    expect(index).toContain("body.nav-tight:not(.qu-panel-open) .nav__drawer-list .nav__link:not(.nav__link--drawer-only){ padding-left:6px; padding-right:6px; }");
    expect(index).toMatch(/body\.nav-tighter:not\(\.qu-panel-open\) \.nav__item--grown \.nav__label\{ position:absolute; width:1px; height:1px; overflow:hidden; clip:rect\(0 0 0 0\)/);
  });
  it("refits on resize, load, font load and when the header is redrawn", () => {
    expect(index).toContain('window.addEventListener("resize", navFit)');
    expect(index).toContain('document.fonts.ready.then(navFit)');
    expect(index).toMatch(/new MutationObserver\([\s\S]{0,160}navFit\(\)/);
  });
  it("names For Grown-Ups in a tooltip for when only its icon shows", () => {
    expect(index).toContain(`(grown ? ' aria-haspopup="true" aria-expanded="false" title="' + E(l.label) + '"' : "")`);
  });
});

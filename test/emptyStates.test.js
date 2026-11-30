// Draft J (owner, 2026-11-29: "approve J"): empty, error and "not found" screens that point somewhere, each with its
// own Higgsfield picture (no character in it) and one clear next step.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("empty, error and not-found screens", () => {
  it("each picture exists, and none of them is Chike", () => {
    for (const p of ["no-matches", "something-broke", "not-found", "coming-soon"]) {
      expect(existsSync(new URL("../assets/empty/" + p + ".webp", import.meta.url))).toBe(true);
    }
    expect(fn("emptyStateHTML")).toContain('src="assets/empty/\' + o.pic + \'.webp"');
    expect(fn("emptyStateHTML")).not.toContain("chike");
  });
  it("a page that isn't there: That page wandered off, Find a game", () => {
    const nf = fn("notFound");
    expect(nf).toContain('pic:"not-found", title:"That page wandered off"');
    expect(nf).toContain('href="#/play">\' + ic("gamepad-2") + \' Find a game</a>');
  });
  it("a page that broke: tripped over its shoelaces, Home; the technical message only for an admin", () => {
    const r = html.split("function render(){")[1].split("\n}\n")[0];
    expect(r).toContain('pic:"something-broke", title:"Oops, this page tripped over its shoelaces"');
    expect(r).toContain("(isAdmin || portalIsAdmin() ? ");
    expect(r).not.toContain("Something in that view failed to draw");
  });
  it("an empty games list offers Surprise me; Create and Books offer to start the filter again", () => {
    expect(fn("noMatchesHTML")).toContain('data-act="surprise-game"');
    expect(html).toContain('noMatchesHTML("gf-clear", !offline)');
    expect(html).toContain('noMatchesHTML("cf-clear", false)');
    expect(html).toContain('noMatchesHTML("sf-clear", false)');
    expect(html).toContain('"surprise-game": () => {');
  });
  it("no dead Printable guide button: a visitor can ask to hear when it's ready", () => {
    expect(html).not.toContain('aria-label="Printable guide coming soon"');
    expect(html).toContain("Printable guide: tell me when it’s ready</button>");
  });
});

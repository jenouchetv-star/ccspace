import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* Games join a friend's room with a <form> (type the 8-character code, press Join). A sandboxed frame without
   allow-forms drops the submit silently, so Join did nothing inside the site's game player while it worked when
   the game page was opened by itself (owner, 2026-12-13: "locally it works but online is where we notice the issue"). */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("game frames let a game's join form work", () => {
  const gameFrames = html.split("\n").filter(l => /sandbox="allow-scripts/.test(l) && !/allow="fullscreen"><\/iframe>/.test(l));
  it("finds the site player, the sealed box and the Family Portal game frames", () => {
    expect(gameFrames.length).toBeGreaterThanOrEqual(6);
  });
  it("gives every one of them allow-forms", () => {
    for (const l of gameFrames) expect(l).toContain("allow-forms");
  });
  it("still never gives a sealed box this site's storage", () => {
    for (const l of gameFrames.filter(l => /srcdoc/.test(l))) expect(l).not.toContain("allow-same-origin");
  });
});

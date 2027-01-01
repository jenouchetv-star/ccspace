import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* The standalone pages are real pages: the site's link router must let the browser load them (owner, 2026-11-30: "the
   make it float button took me here", the not-found page, because the router drew /ar/float-the-board/ as a site page). */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

describe("standalone pages load as real pages", () => {
  const rule = html.match(/!\/\^\\\/\(([^)]+)\)\(\\\/\|\$\)\/\.test\(link\.pathname\.slice\(SITE_BASE\.length - 1\)\)/);
  it("the link router skips /tv, /play/controller and /ar (/join is the app's Create account page since 2027-01-01)", () => {
    expect(rule, "router rule").toBeTruthy();
    for (const p of ["tv", "play\\/controller", "ar"]) expect(rule[1].split("|")).toContain(p);
    expect(rule[1].split("|")).not.toContain("join");
  });
  it("matches the paths the service worker treats as standalone", () => {
    const re = new RegExp("^\\/(" + rule[1] + ")(\\/|$)");
    for (const p of ["/ar/float-the-board/", "/ar/float-the-board/card", "/tv", "/play/controller"]) expect(re.test(p), p).toBe(true);
    for (const p of ["/activity/act-float-the-board", "/play/online", "/art", "/join"]) expect(re.test(p), p).toBe(false);
    expect(sw).toMatch(/ar/);
  });
});

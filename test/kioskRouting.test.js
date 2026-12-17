// The game kiosk's address (owner, 2026-12-17): /kiosk/<code> is its own page (kiosk/index.html), never the app shell.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("kiosk routing", () => {
  it("serves kiosk/index.html for every /kiosk/<code>, ahead of the app's catch-all", () => {
    const lines = read("_redirects").split("\n").map((l) => l.trim().split(/\s+/).join(" "));
    // "/kiosk/", not "/kiosk/index.html": Cloudflare Pages redirects .html addresses, so a rewrite to one falls through
    // to the catch-all and the kiosk showed "That page wandered off" (found live 2026-12-17)
    expect(lines).not.toContain("/kiosk/* /kiosk/index.html 200");
    const kiosk = lines.indexOf("/kiosk/* /kiosk/ 200");
    expect(kiosk).toBeGreaterThanOrEqual(0);
    expect(kiosk).toBeLessThan(lines.indexOf("/* /index.html 200"));
  });
  it("is left alone by the offline worker, like /tv", () => {
    expect(read("sw.js")).toMatch(/\/\^\\\/\(tv\|join\|play\\\/controller\|ar\|kiosk\)\(\\\/\|\$\)\//);
  });
});

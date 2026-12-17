// The site plays its games and reads its picture books inside an <iframe> on
// its own origin. A response header of X-Frame-Options: DENY blocks that (the
// browser says "refused to connect"), which is exactly what broke every game
// on the launched site. SAMEORIGIN allows our own pages to frame our own
// games while still refusing every other website. This pins that.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const headers = readFileSync(new URL("../_headers", import.meta.url), "utf8");
const code = headers.split(/\r?\n/).filter((l) => !l.trim().startsWith("#")).join("\n");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("_headers framing policy", () => {
  it("applies to every path and uses SAMEORIGIN, never DENY", () => {
    expect(code).toMatch(/^\/\*\s*$/m);
    expect(code).toMatch(/^\s*X-Frame-Options:\s*SAMEORIGIN\s*$/m);
    expect(code).not.toMatch(/X-Frame-Options:\s*DENY/i);
  });

  it("does not allow other sites to frame this one (no wildcard frame-ancestors, no ALLOW-FROM)", () => {
    expect(code).not.toMatch(/frame-ancestors[^;\n]*\*/i);
    expect(code).not.toMatch(/ALLOW-FROM/i);
  });

  it("enforces the safe parts of the content security policy, and keeps the rest report-only (AF6)", () => {
    expect(code).toMatch(/^\s*Content-Security-Policy:\s*frame-ancestors 'self'; object-src 'none'; base-uri 'self'\s*$/m);
    expect(code).toMatch(/^\s*Content-Security-Policy-Report-Only:/m);
    expect(code).toMatch(/^\s*Permissions-Policy:\s*geolocation=\(\), payment=\(\)/m);
    expect(code).not.toMatch(/Permissions-Policy:[^\n]*(camera|microphone|midi)=\(\)/);   // the camera games, Sound Space and its music keyboard need these
    expect(code).toMatch(/^\s*Cross-Origin-Opener-Policy:\s*same-origin-allow-popups\s*$/m);
  });

  it("the app really does frame its own games in a same-origin iframe (the reason DENY is wrong)", () => {
    expect(html).toMatch(/<iframe id="gamestage-frame" src="' \+ E\(g\.path\)/);
  });
});

/* The game kiosk (owner, 2026-12-17): a restaurant's menu app shows /kiosk/<code> in an iframe, and the kiosk shows the
   book reader in a frame of its own. Browsers check every frame above a page, so exactly these two paths may be framed
   by any https site; everything else stays this-site-only. */
describe("_headers: the kiosk and the book reader may be framed by other sites, nothing else", () => {
  const block = (path) => {
    const lines = code.split("\n");
    const i = lines.findIndex((l) => l.trim() === path);
    if (i < 0) return null;
    const out = [];
    for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) out.push(lines[j].trim());
    return out;
  };
  /* /books/reader is the address the kiosk opens: Cloudflare Pages redirects /books/reader.html to it (308), and the
     page it lands on is the one that must allow framing (review finding 1, checked live with curl) */
  for (const path of ["/kiosk/*", "/books/reader", "/books/reader.html"]) {
    it(path + " drops the this-site-only rules and allows any https site", () => {
      const b = block(path);
      expect(b).not.toBeNull();
      expect(b).toContain("! X-Frame-Options");
      expect(b).toContain("! Content-Security-Policy");
      expect(b).toContain("Content-Security-Policy: frame-ancestors https:; object-src 'none'; base-uri 'self'");
      expect(code.indexOf("\n" + path)).toBeGreaterThan(code.indexOf("/*"));
    });
  }
  it("keeps every other path this-site-only, and nothing anywhere allows *", () => {
    const all = block("/*");
    expect(all).toContain("X-Frame-Options: SAMEORIGIN");
    expect(all).toContain("Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    expect(code).not.toMatch(/frame-ancestors[^;\n]*\*/i);
    const opened = code.split("\n").filter((l) => /^\S/.test(l)).filter((l) => (block(l.trim()) || []).some((x) => /frame-ancestors https:/.test(x)));
    expect(opened.map((l) => l.trim())).toEqual(["/kiosk/*", "/books/reader", "/books/reader.html"]);
  });
});

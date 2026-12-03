// The admins' business cards (owner, 2026-12-03): one 3D card each for Jeno and LeeAndria, opened full screen from the
// admin bar, tall or wide with the phone; the QR code on the back opens /card/<slug>, where a visitor asks for the card
// by email (send-card). Only the site's own address is ever on a card or in the email, never a personal one.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const index = read("index.html");
const lib = read("assets/lib/business-card.js");
const fnSrc = read("supabase/functions/send-card/index.ts");
const sql = read("supabase/card-requests.sql");

/* the module's pure part, run without three.js or a canvas */
const pure = (() => {
  const s = lib.slice(lib.indexOf("/* BEGIN pure */"), lib.indexOf("/* END pure */")).replace(/export /g, "");
  return new Function(s + "\nreturn { CARD_PEOPLE, CARD_EMAIL, CARD_ROWS, cardUrl, isWide, easeInOut };")();
})();

describe("the card itself", () => {
  it("has one card for each admin, with the formal names", () => {
    expect(Object.keys(pure.CARD_PEOPLE)).toEqual(["jeno", "leeandria"]);
    expect(pure.CARD_PEOPLE.jeno.formal).toBe("Mr. Jeno Uche");
    expect(pure.CARD_PEOPLE.leeandria.formal).toBe("Mrs. LeeAndria Anusiem");
  });
  it("shows only the site's own email, site, Instagram and YouTube", () => {
    expect(pure.CARD_EMAIL).toBe("info@chikescreativespace.com");
    expect(pure.CARD_ROWS.map(r => r[0])).toEqual(["mail", "web", "ig", "yt"]);
  });
  it("points the QR code at the person's card page", () => {
    expect(pure.cardUrl("jeno")).toBe("https://www.chikescreativespace.com/card/jeno");
  });
  it("turns wide only when the box is clearly wider than tall", () => {
    expect(pure.isWide(844, 390)).toBe(true);
    expect(pure.isWide(390, 844)).toBe(false);
    expect(pure.isWide(500, 480)).toBe(false);
  });
  it("flips with an ease-in, ease-out curve", () => {
    expect(pure.easeInOut(0)).toBe(0);
    expect(pure.easeInOut(1)).toBe(1);
    expect(pure.easeInOut(0.5)).toBeCloseTo(0.5);
    expect(pure.easeInOut(0.1)).toBeLessThan(0.1);
    expect(pure.easeInOut(0.9)).toBeGreaterThan(0.9);
  });
  it("uses the group shot and gives the GPU back when the page moves on", () => {
    expect(lib).toContain("join-crew.webp");
    expect(lib).toContain("if (el.isConnected) placed = true; else if (placed){ destroy(); return; }");
  });
  it("puts a site-blue glow behind the card that tilts with it but doesn't flip", () => {
    expect(lib).toContain('g.shadowColor = "rgba(38,146,226,1)"');
    expect(lib).toContain("glow.rotation.set(tilt.x, tilt.y, 0);");
    expect(index).toMatch(/\.bcard-screen\{[^}]*radial-gradient\(closest-side, rgba\(30,140,210/);
  });
});

describe("send-card", () => {
  it("knows the same people and signs off with the card owner's formal name", () => {
    expect(fnSrc).toContain('formal: "Mr. Jeno Uche"');
    expect(fnSrc).toContain('formal: "Mrs. LeeAndria Anusiem"');
    expect(fnSrc).toContain("Best Regards,<br><b>${esc(p.formal)}</b>");
  });
  it("keeps names out of the hello", () => {
    const hello = fnSrc.slice(fnSrc.indexOf("Thanks for scanning my card!"), fnSrc.indexOf("Best Regards,"));
    expect(hello).not.toMatch(/Jeno|LeeAndria|p\.first|p\.name/);
  });
  it("checks Turnstile, limits sends, and needs the postal address", () => {
    expect(fnSrc).toContain('const ACTION = "card_request";');
    expect(fnSrc).toContain('["card_ip", ipKey, 5, 3600], ["card_email_day", emailKey, 2, 86400], ["card_all_day", "all", 300, 86400]');
    expect(fnSrc).toContain('error: "not_ready" }, 503');
    expect(fnSrc).toContain("blocked_senders");
  });
  it("sends the card picture that is in the repo", () => {
    expect(fnSrc).toContain("/assets/email/card/${esc(slug)}.png");
    for (const s of ["jeno", "leeandria"]) expect(existsSync(new URL("../assets/email/card/" + s + ".png", import.meta.url))).toBe(true);
  });
});

describe("the site", () => {
  it("has a bare, unindexed /card/<slug> page", () => {
    expect(index).toContain('if (seg[0] === "card") return { name:"card", params:{ id: seg[1] || "" }, query:query };');
    expect(index).toMatch(/case "card":\s+return viewCardPage\(p\.id\);/);
    expect(index).toContain("/^\\/(admin|newsletter|family|card)(\\/|$|\\?)/");
    expect(index).toContain('const bare = AppState.route.name === "card";');
  });
  it("gives the Card button only to the two admins, and keeps card requests admin-only", () => {
    expect(index).toContain('"c24cdf8b-fdb2-4831-870f-8435a6198998":"jeno"');
    expect(index).toContain('"23d44ed4-ccbf-4f00-8604-3022af084a26":"leeandria"');
    expect(index).toContain("(myCardSlug() ? '<button");
    expect(index).toMatch(/const ADMIN_ONLY_COLLECTIONS = \[[^\]]*"cardRequests"\]/);
  });
  it("keeps the send button blue and fixed to the bottom", () => {
    expect(index).toMatch(/\.cardpage__cta\{ position:sticky; bottom:0;/);
    expect(index).toMatch(/\.cardpage__send\{[^}]*background:#1273B0;/);
  });
});

describe("privacy", () => {
  it("never puts a personal email address on a card or in the email", () => {
    for (const src of [lib, fnSrc]) expect(src).not.toMatch(/@(gmail|yahoo|hotmail|outlook|icloud)\./i);
  });
  it("lets only an active admin read or delete card requests", () => {
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on card_requests from public, anon;");
    expect(sql).toContain('for select to authenticated using (is_active_admin())');
    expect(sql).toContain('for delete to authenticated using (is_active_admin())');
    expect(sql).not.toMatch(/for (insert|update)/);
  });
});

// The business cards (owner, 2026-12-03; public at /bizcards on 2026-12-05): one 3D card each for Jeno, LeeAndria, Kel and
// Danielle, tall or wide with the phone. The admins open theirs from the admin bar; the QR code on the back opens
// /bizcards/<slug>, where the card's back has links and a visitor can have it emailed (send-card). /bizcards on its own
// is the launchpad. Only the site's own address is ever on a card or in the email, never a personal one.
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
  return new Function(s + "\nreturn { CARD_PEOPLE, CARD_EMAIL, CARD_ROWS, CARD_LINKS, cardUrl, linkAt, isWide, easeInOut, stillMix };")();
})();

describe("the card itself", () => {
  it("has the four cards, with the names as the owner wrote them (no \"Mrs.\" for LeeAndria)", () => {
    expect(Object.keys(pure.CARD_PEOPLE)).toEqual(["jeno", "leeandria", "kel", "danielle"]);
    expect(pure.CARD_PEOPLE.jeno.formal).toBe("Mr. Jeno Uche");
    expect(pure.CARD_PEOPLE.leeandria.formal).toBe("LeeAndria Anusiem");
    expect(pure.CARD_PEOPLE.kel.formal).toBe("Kel Anusiem");
    expect(pure.CARD_PEOPLE.danielle.formal).toBe("Danielle Anusiem");
    expect(lib + index + fnSrc).not.toMatch(/formal: ?"Mrs\./);
  });
  it("has the links on the back of a scanned card, Save with an email icon", () => {
    expect(pure.CARD_LINKS.map(l => l[0])).toEqual(["site", "games", "instagram", "share", "save"]);
    expect(pure.CARD_LINKS.find(l => l[0] === "save")).toEqual(["save", "mail", "Save this business card"]);
    const hits = [{ id:"site", x:0, y:0, w:10, h:10 }, { id:"save", x:0, y:20, w:10, h:10 }];
    expect(pure.linkAt(hits, 5, 25)).toBe("save");
    expect(pure.linkAt(hits, 5, 15)).toBe("");
  });
  it("shows only the site's own email, site, Instagram and YouTube", () => {
    expect(pure.CARD_EMAIL).toBe("info@chikescreativespace.com");
    expect(pure.CARD_ROWS.map(r => r[0])).toEqual(["mail", "web", "ig", "yt"]);
  });
  it("points the QR code at the person's card page", () => {
    expect(pure.cardUrl("jeno")).toBe("https://www.chikescreativespace.com/bizcards/jeno");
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
  it("moves the kids: the looping clip is painted into the group shot's box, only on the card pages", () => {
    expect(existsSync(new URL("../assets/bizcards/crew-loop.mp4", import.meta.url))).toBe(true);
    expect(index).toContain('video: "/assets/bizcards/crew-loop.mp4"');
    expect(lib).toContain("photoFrame(shown[5], vid, kind, theme");
    expect(lib).toContain('vid.muted = true;');
  });
  it("starts and ends the clip on the still group shot, so the loop has no jump", () => {
    expect(pure.stillMix(0, 8)).toBe(1);
    expect(pure.stillMix(8, 8)).toBe(1);
    expect(pure.stillMix(4, 8)).toBe(0);
    expect(pure.stillMix(0.2, 8)).toBeGreaterThan(0);
    expect(pure.stillMix(0.2, 8)).toBeLessThan(1);
    expect(pure.stillMix(7.8, 8)).toBeGreaterThan(0);
    expect(pure.stillMix(3, 0)).toBe(1);   /* length not known yet: keep the still */
  });
  it("lets a video asked for in pieces (Safari) go straight to the network", () => {
    const sw = read("sw.js");
    expect(sw.indexOf('if (request.headers.has("range")) return;')).toBeGreaterThan(0);
    expect(sw.indexOf('if (request.headers.has("range")) return;')).toBeLessThan(sw.indexOf("if (sameOrigin && isStaticAsset(url)) {"));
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
    expect(fnSrc).toContain('formal: "LeeAndria Anusiem"');
    expect(fnSrc).toContain('kel: {');
    expect(fnSrc).toContain('danielle: {');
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
  it("puts a blue View card button under the card picture, back to /bizcards/<slug>", () => {
    expect(fnSrc).toContain("const cardLink = `${origin}/bizcards/${slug}`;");
    const pic = fnSrc.indexOf("/assets/email/card/${esc(slug)}.png"), btn = fnSrc.indexOf(">View card</a>");
    expect(pic).toBeGreaterThan(0);
    expect(btn).toBeGreaterThan(pic);
    expect(fnSrc.slice(pic, btn)).toContain("background:#1273B0;");
  });
  it("says in the card email that one reminder may follow, and marks new requests as nudgeable", () => {
    expect(fnSrc).toContain("We may send you one reminder about the free family account, and nothing more unless you join our news.");
    expect(fnSrc).not.toContain("We won't email you again unless you join our news.");
    expect(fnSrc).toContain("ip: ipKey, nudgeOk: true }");
  });
  it("nudges and re-sends the confirm email only for an active admin, never to someone on the list, and nudges once", () => {
    const admin = fnSrc.slice(fnSrc.indexOf("async function adminAction"), fnSrc.indexOf("Deno.serve("));
    expect(fnSrc).toContain('if (body.action === "nudge" || body.action === "reconfirm") return await adminAction(req, body);');
    expect(admin.indexOf('caller.rpc("is_active_admin")')).toBeGreaterThan(0);
    expect(admin.indexOf('caller.rpc("is_active_admin")')).toBeLessThan(admin.indexOf("SUPABASE_SERVICE_ROLE_KEY"));
    expect(admin).toContain('mine.some((s) => s.data?.status === "published")');
    expect(admin).toContain("if (req0.nudgeOk !== true)");
    expect(admin).toContain('.is("data->>nudgedAt", null)');
    expect(admin).toContain("if (!res.ok) {\n      await db.from(\"card_requests\").update({ data: req0 })");
    expect(admin).toContain('purpose: "subscribe"');
  });
  it("sends the nudge wording the owner approved, with the Join page button", () => {
    expect(fnSrc).toContain("Hi, thanks for saving ${esc(p.first)}'s card!");
    expect(fnSrc).toContain("44 custom-built games with an educational twist");
    expect(fnSrc).toContain('bigButton(`${origin}/join`, "Make my free family account")');
    expect(fnSrc).toContain("We'll only send this note once.");
  });
  it("shows the right button for each person on Admin -> Card requests", () => {
    expect(index).toContain('if (subs.some(s => s.status === "published")) return "joined";');
    expect(index).toContain('return r.nudgeOk ? "nudge" : "early";');
    expect(index).toContain('data-act="card-nudge"');
    expect(index).toContain('data-act="card-reconfirm"');
    expect(index).toContain('sb.functions.invoke("send-card", { body: { action: kind, id: id } })');
  });
  it("sends the card picture that is in the repo", () => {
    expect(fnSrc).toContain("/assets/email/card/${esc(slug)}.png");
    for (const s of ["jeno", "leeandria", "kel", "danielle"]) expect(existsSync(new URL("../assets/email/card/" + s + ".png", import.meta.url))).toBe(true);
  });
});

describe("the site", () => {
  it("has bare, unindexed /bizcards pages (old /card links still open)", () => {
    expect(index).toContain('if (seg[0] === "bizcards" || seg[0] === "card") return { name:"card", params:{ id: seg[1] || "" }, query:query };');
    expect(index).toMatch(/case "card":\s+return viewCardPage\(p\.id\);/);
    expect(index).toContain("/^\\/(admin|newsletter|family|card|bizcards|preview|signin|join)(\\/|$|\\?)/");
    expect(index).toContain('const bare = AppState.route.name === "card" || AppState.route.name === "auth";');
  });
  it("opens the card page with the games' logo loader, outside #app so the 30-second redraw can't restart it", () => {
    expect(index).toContain('new Audio("/assets/games/loader/logo-intro.mp3")');
    expect(index).toContain("+ bizLoaderHTML(p.formal)");
    expect(index).toMatch(/render\(\)[\s\S]*bizLayerSync\(\);/);
    expect(index).toContain("document.body.appendChild(wrap.firstChild);");
  });
  it("opens the website, games and Instagram in a new tab, and Save opens the email form", () => {
    expect(index).toContain('if (id === "site") return void window.open(location.origin + "/", "_blank", "noopener");');
    expect(index).toContain('if (id === "games") return void window.open(location.origin + "/play", "_blank", "noopener");');
    expect(index).toContain('if (id === "instagram") return void window.open(BRAND.instagram, "_blank", "noopener");');
    expect(index).toContain('if (id === "save") return bizSheetOpen();');
  });
  it("keeps Save this business card open on phones: the click after the tap can't close it at once", () => {
    expect(lib).toContain('el.addEventListener("touchend", e => { if (e.cancelable) e.preventDefault(); }, { passive:false });');
    expect(index).toContain("sh.dataset.openedAt = String(Date.now());");
    expect(index).toContain('if (Date.now() - Number(sh.dataset.openedAt || 0) < 500) return;');
  });
  it("has a light mode button beside flip, remembered on the device and chosen on the launchpad", () => {
    expect(index).toContain('data-act="bizcard-theme" id="bizpage-theme"');
    expect(index).toContain('localStorage.getItem("ccs-bizcard-theme") === "light"');
    expect(index).toContain('"bizpick-theme": (el) => bizPickTheme(el.getAttribute("data-theme")),');
    expect(index).toContain("onLink: bizCardLink, theme: bizTheme(),");
  });
  it("makes the launchpad name buttons, one example card, and the Dark / Light choice", () => {
    expect(index).toContain('id="bizpick-example"');
    expect(index).toContain('role="radiogroup" aria-labelledby="bizpick-look"');
    expect(index).toContain("Object.keys(CARD_NAMES).map(s => '<a class=\"bizpick__name\" href=\"#/bizcards/' + s + '\">");
  });
  it("gives the Card button only to the two admins, and keeps card requests admin-only", () => {
    expect(index).toContain('"c24cdf8b-fdb2-4831-870f-8435a6198998":"jeno"');
    expect(index).toContain('"23d44ed4-ccbf-4f00-8604-3022af084a26":"leeandria"');
    expect(index).toContain("(myCardSlug() ? '<button");
  });
  it("opens the new card page (/bizcards/<slug>) from the admin Card button, in a new tab", () => {
    expect(index).toContain('"open-card": () => { const s = myCardSlug(); if (s) window.open(location.origin + "/bizcards/" + s, "_blank", "noopener"); },');
    expect(index).not.toContain('"open-card": () => openCardScreen(myCardSlug()),');
    expect(index).toMatch(/const ADMIN_ONLY_COLLECTIONS = \[[^\]]*"cardRequests"\]/);
  });
  it("only says the news confirm email went out when the portal says it did", () => {
    const at = index.indexOf('if (act === "card-submit"){'), end = index.indexOf('if (act === "newsletter-submit"){');
    const submit = index.slice(at, end);
    expect(submit).toContain('const joined = news ? await portalCall("request", { email: email, consent: true, join: true, newsletter: true, code: false, source: "card", next: "/newsletter", turnstileToken: await joinTurnstile(form) }).catch(() => null) : null;');
    expect(submit).toContain("joined && joined.ok ?");
    expect(submit).not.toContain('(news ? " We’ve also sent a separate email to confirm your news sign-up." : "")');
  });
  it("keeps the send button blue, in a sheet that slides up without bouncing", () => {
    expect(index).toMatch(/\.cardpage__send\{[^}]*background:#1273B0;/);
    expect(index).toMatch(/\.bizsheet__panel\{[^}]*transition:transform \.36s cubic-bezier\(\.2,\.7,\.2,1\)/);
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

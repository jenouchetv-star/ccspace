// The site's side of the Subscriber’s Portal: the rules in assets/lib/portal.js, and how
// index.html wires the portal in (routes, the gate, the admin screens, sharing).
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  PORTAL_LAYOUTS, portalEntryUrl, portalReadQuery, portalVideoEmbed, portalSafeUrl, portalParseGallery, portalFormatGallery,
  portalSlug, portalLinkUrl, portalBookPath, portalValidate, portalGateMessage, portalErrorState, portalEmailOk, PORTAL_CATEGORIES,
  portalSections, portalStepsFor, promptExtras,
} from "../assets/lib/portal.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const body = (name) => html.split("function " + name + "(")[1].split("\nfunction ")[0];

describe("a members-only game in the page", () => {
  it("plays from the code that came with the entry, in a sealed frame, never from a file address", () => {
    const game = body("portalGameHTML");
    const priv = game.slice(game.indexOf("if (e.privateGameId)"), game.indexOf("if (!path)"));
    expect(priv).toContain('data-act="portal-play-private"');
    expect(priv).toContain('srcdoc="');
    expect(priv).toContain('sandbox="allow-scripts allow-popups allow-forms"');
    expect(priv).not.toContain("allow-same-origin");
    expect(priv).not.toMatch(/ src="/);
  });

  it("opens in the player with the entry's page as its share address, and admins read the code from the locked table", () => {
    const act = html.split('"portal-play-private": async (el) => {')[1].split("\n  },")[0];
    expect(act).toContain("srcdoc: html");
    expect(act).toContain('sharePath: "/newsletter/"');
    expect(act).toContain("loadPortalGameHtml(e.privateGameId)");
    expect(html).toContain('from("portal_game_files")');
  });

  it("starts a sealed game over without loading the whole site into its frame", () => {
    const reload = html.split('"game-reload": () => {')[1].split("\n  },")[0];
    expect(reload).toContain('frame.hasAttribute("srcdoc")');
    expect(reload.indexOf('hasAttribute("srcdoc")')).toBeLessThan(reload.indexOf("location.reload()"));
  });

  it("lets an admin paste a game's code in the entry editor, which goes to the locked table and never into the entry", () => {
    const fields = html.split("portalEntries: [")[1].split("\n  ],")[0];
    expect(fields).toContain('key:"privateGameCode", label:"Members-only game code", type:"textarea"');
    expect(fields).toContain('layouts:["game"]');
    const apply = html.split("async function portalApplyPrivateGame(c){")[1].split("\nfunction openPortalEditor")[0];
    expect(apply).toContain("delete c.privateGameCode");
    expect(apply).toContain('sb.from("portal_game_files").upsert(');
    expect(apply).toContain("CopilotLib.extractHtml(code)");
    expect(apply).toContain("a.blocked");
    expect(apply).not.toContain('from("game_files")');                  /* never the public games table */
    const save = html.split('if (act === "save-record"){')[1].split("\n    return;\n  }")[0];
    expect(save.indexOf("portalApplyPrivateGame(candidate)")).toBeGreaterThan(-1);
    expect(save.indexOf("portalApplyPrivateGame(candidate)")).toBeLessThan(save.indexOf("canSetStatus(col, candidate, wanted)"));
  });

  it("accepts pasted game code as a game, before it is saved", () => {
    const base = { title: "T", description: "d", category: "New games", publishedAt: "2026-10-01", layout: "game" };
    expect(portalValidate({ ...base, privateGameCode: "<html>...</html>" }, []).filter((v) => v.level === "error")).toEqual([]);
  });

  it("shows an animated cover, with a still picture for people who have reduced motion switched on", () => {
    const cover = body("portalCoverImg");
    expect(cover).toContain("<picture>");
    expect(cover).toContain('media="(prefers-reduced-motion: reduce)"');
    expect(cover).toContain("portalSafeUrl(e.coverStill)");                  /* the still is a site file or https address only */
    expect(cover).toContain("E(e.cover.src)");
    expect(body("portalGameHTML")).toContain("portalCoverImg(e)");
    expect(body("portalEntryHTML")).toContain("portalCoverImg(e)");
    for (const f of ["gravity-four-loop.gif", "gravity-four-loop-thumb.gif", "gravity-four.webp"]) expect(existsSync(new URL("../assets/games/" + f, import.meta.url))).toBe(true);
    /* the archive card looks for "<name>-thumb.<ext>" next to the cover: that file is the light, still version */
    expect(readFileSync(new URL("../assets/games/gravity-four-loop-thumb.gif", import.meta.url)).length).toBeLessThan(120000);
  });

  it("shows a game entry's cover picture above its Play button, but not when the game is on the page", () => {
    const game = body("portalGameHTML");
    expect(game).toContain("const cover = (e.cover && e.cover.src)");
    expect(game.split("return hero(").length - 1).toBe(3);                /* private game, site game and file launches */
    expect(game).toContain('<div class="pposter">');
    expect(game).toContain('<div class="pposter__cta">');
    expect(game).toContain('<div class="prow prow--hero">');              /* no cover: the buttons are a row of their own */
    const embed = game.slice(game.indexOf('e.gameMode === "embed"'));
    expect(embed.slice(0, embed.indexOf("return"))).not.toContain("cover");
  });

  it("counts a private game as a valid game entry", () => {
    const base = { title: "T", description: "d", category: "New games", publishedAt: "2026-10-01", layout: "game" };
    expect(portalValidate({ ...base }, []).some((v) => v.field === "gamePath")).toBe(true);
    expect(portalValidate({ ...base, privateGameId: "g1" }, []).filter((v) => v.level === "error")).toEqual([]);
  });
});

describe("links an entry can embed or offer", () => {
  it("turns YouTube and Vimeo links into embeds, and refuses every other site", () => {
    expect(portalVideoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    expect(portalVideoEmbed("https://youtu.be/dQw4w9WgXcQ?t=4")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    expect(portalVideoEmbed("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    expect(portalVideoEmbed("dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    expect(portalVideoEmbed("https://vimeo.com/123456789")).toBe("https://player.vimeo.com/video/123456789");
    for (const bad of ["", "https://evil.example/watch?v=dQw4w9WgXcQ", "http://youtu.be/dQw4w9WgXcQ", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "https://vimeo.com/abc", null]) {
      expect(portalVideoEmbed(bad)).toBeNull();
    }
  });

  it("only accepts https links or files on this site for downloads and games", () => {
    expect(portalSafeUrl("https://example.com/book.pdf")).toBe("https://example.com/book.pdf");
    expect(portalSafeUrl("games/new-game.html")).toBe("games/new-game.html");
    expect(portalSafeUrl("assets/ebooks/a-b_c.pdf")).toBe("assets/ebooks/a-b_c.pdf");
    expect(portalSafeUrl("books/reader.html?story=my-book")).toBe("books/reader.html?story=my-book");
    expect(portalBookPath({ bookId: "story-question-mark" })).toBe("books/reader.html?story=story-question-mark");
    expect(portalBookPath({ bookId: "x", bookPath: "books/reader.html?story=y" })).toBe("books/reader.html?story=y");
    expect(portalBookPath({ bookId: "../etc" })).toBe("");
    expect(portalBookPath({})).toBe("");
    for (const bad of ["", "javascript:alert(1)", "data:text/html,hi", "http://example.com/x", "//evil.example/x", "../secret", "games/../../x", "https://a b.test", "ftp://x.test/y", "https://x.test/\"onload=\""]) {
      expect(portalSafeUrl(bad)).toBe("");
    }
  });

  it("reads and writes the one-photo-per-line gallery format", () => {
    const lines = ["a.jpg | Chike painting | Day one", "b.jpg | A rocket", "c.jpg", "  ", " | no picture"];
    expect(portalParseGallery(lines)).toEqual([
      { src: "a.jpg", alt: "Chike painting", caption: "Day one" },
      { src: "b.jpg", alt: "A rocket", caption: "" },
      { src: "c.jpg", alt: "", caption: "" },
    ]);
    expect(portalParseGallery("x.jpg | y\nz.jpg")).toHaveLength(2);
    expect(portalFormatGallery(portalParseGallery(lines))).toEqual(["a.jpg | Chike painting | Day one", "b.jpg | A rocket", "c.jpg"]);
    expect(portalParseGallery(undefined)).toEqual([]);
  });

  it("makes tidy page addresses", () => {
    expect(portalSlug("Spring Update: Big News & Games!")).toBe("spring-update-big-news-and-games");
    expect(portalSlug("   ")).toBe("");
    expect(portalSlug("x".repeat(90)).length).toBe(60);
  });
});

describe("sharing and one-time links", () => {
  it("shares the plain page address, never a private key", () => {
    expect(portalEntryUrl("https://www.example.test/", { slug: "spring-update" })).toBe("https://www.example.test/newsletter/spring-update");
    expect(portalEntryUrl("https://www.example.test", { id: "abc" })).toBe("https://www.example.test/newsletter/abc");
    expect(portalEntryUrl("https://www.example.test", { slug: "a" })).not.toMatch(/[?&](k|v)=/);
  });

  it("notices the verification link and the newsletter key in the address", () => {
    expect(portalReadQuery({ v: "tok" })).toEqual({ verify: "tok", key: "", hasSecret: true });
    expect(portalReadQuery({ k: "key.sig" })).toEqual({ verify: "", key: "key.sig", hasSecret: true });
    expect(portalReadQuery({})).toEqual({ verify: "", key: "", hasSecret: false });
    expect(portalReadQuery(undefined).hasSecret).toBe(false);
  });
});

describe("what an entry needs before it can be published", () => {
  const base = { title: "T", description: "D", category: "Stories", publishedAt: "2026-10-01", cover: { src: "a.jpg", alt: "alt" }, layout: "article", body: "<p>Hi</p>" };
  const errors = (e, others) => portalValidate(e, others).filter((v) => v.level === "error").map((v) => v.field);

  it("accepts a complete entry in each of the seven layouts", () => {
    expect(PORTAL_LAYOUTS.map((l) => l.id)).toEqual(["article", "video", "game", "ebook", "gallery", "activity", "lesson"]);
    expect(errors({ ...base, layout: "activity" })).toEqual([]);
    expect(errors({ ...base, layout: "lesson", body: "", steps: ["Open Gemini with a grown-up"] })).toEqual([]);
    expect(errors({ ...base, layout: "activity", body: "" })).toEqual(["body"]);
    expect(errors({ ...base, layout: "lesson", body: "" })).toEqual(["body"]);
    expect(errors(base)).toEqual([]);
    expect(errors({ ...base, layout: "video", body: "", videoUrl: "https://youtu.be/dQw4w9WgXcQ" })).toEqual([]);
    expect(errors({ ...base, layout: "game", body: "", gamePath: "games/new.html" })).toEqual([]);
    expect(errors({ ...base, layout: "ebook", body: "", bookId: "story-question-mark" })).toEqual([]);
    expect(errors({ ...base, layout: "ebook", body: "", bookPath: "books/reader.html?story=my-new-book" })).toEqual([]);
    expect(errors({ ...base, layout: "gallery", body: "", gallery: ["a.jpg | alt"] })).toEqual([]);
  });

  it("asks for the basics: title, description, category, a real date", () => {
    expect(errors({ layout: "article", body: "x" })).toEqual(["title", "description", "category", "publishedAt"]);
    expect(errors({ ...base, publishedAt: "soon" })).toEqual(["publishedAt"]);
  });

  it("asks for alt text with a cover, and warns when there is no cover", () => {
    expect(errors({ ...base, cover: { src: "a.jpg", alt: "" } })).toEqual(["cover.alt"]);
    expect(portalValidate({ ...base, cover: { src: "", alt: "" } }).filter((v) => v.level === "warn").map((v) => v.field)).toContain("cover.src");
  });

  it("asks for what each layout shows", () => {
    expect(errors({ ...base, layout: "article", body: " " })).toEqual(["body"]);
    expect(errors({ ...base, layout: "video", videoUrl: "" })).toEqual(["videoUrl"]);
    expect(errors({ ...base, layout: "video", videoUrl: "https://example.com/v.mp4" })).toEqual(["videoUrl"]);
    expect(errors({ ...base, layout: "game", gamePath: "" })).toEqual(["gamePath"]);
    expect(errors({ ...base, layout: "game", gamePath: "javascript:alert(1)" })).toEqual(["gamePath"]);
    expect(errors({ ...base, layout: "ebook" })).toEqual(["bookId"]);
    expect(errors({ ...base, layout: "ebook", bookPath: "javascript:alert(1)" })).toEqual(["bookId"]);
    expect(errors({ ...base, layout: "gallery", gallery: [] })).toEqual(["gallery"]);
  });

  it("accepts an extra button only with a label, a link, and a safe link", () => {
    expect(portalLinkUrl("https://example.com/x")).toBe("https://example.com/x");
    expect(portalLinkUrl("/play")).toBe("/play");
    expect(portalLinkUrl("mailto:hi@example.com")).toBe("mailto:hi@example.com");
    for (const bad of ["", "//evil.example", "javascript:alert(1)", "http://example.com", "play", "data:text/html,x", "https://a b.test"]) expect(portalLinkUrl(bad)).toBe("");
    expect(errors({ ...base, buttonLabel: "More games" })).toEqual(["buttonUrl"]);
    expect(errors({ ...base, buttonLabel: "More", buttonUrl: "javascript:alert(1)" })).toEqual(["buttonUrl"]);
    expect(errors({ ...base, buttonLabel: "More games", buttonUrl: "/play" })).toEqual([]);
  });

  it("keeps page addresses unique and well formed", () => {
    expect(errors({ ...base, id: "1", slug: "taken" }, [{ id: "2", slug: "taken" }])).toEqual(["slug"]);
    expect(errors({ ...base, id: "1", slug: "mine" }, [{ id: "1", slug: "mine" }, { id: "2", slug: "other" }])).toEqual([]);
    expect(errors({ ...base, slug: "Bad Slug!" })).toEqual(["slug"]);
  });

  it("an entry cannot use the slug progress or children", () => {
    expect(errors({ ...base, slug: "progress" })).toEqual(["slug"]);
    expect(errors({ ...base, slug: "children" })).toEqual(["slug"]);
    expect(errors({ ...base, slug: "progress-update" })).toEqual([]);
    expect(portalValidate({ ...base, slug: "progress" }).find((v) => v.field === "slug").message).toContain("already used by the site");
  });
});

describe("what the gate says", () => {
  const states = ["loading", "verifying", "sent", "consent_sent", "needs_consent", "invalid_email", "consent_required", "expired", "used", "invalid", "not_subscribed", "rate_limited", "send_failed", "ended", "error"];

  it("has plain words for every situation: loading, success, bad email, expired link and errors", () => {
    for (const s of states) {
      const m = portalGateMessage(s, "me@example.test");
      expect(m.title.length).toBeGreaterThan(3);
      expect(m.text.length).toBeGreaterThan(10);
    }
    expect(portalGateMessage("sent", "me@example.test").text).toContain("me@example.test");
    expect(portalGateMessage("expired").text).toMatch(/30 minutes/);
  });

  it("announces problems assertively and progress politely", () => {
    for (const s of ["invalid_email", "expired", "used", "invalid", "not_subscribed", "rate_limited", "send_failed", "error", "consent_required"]) expect(portalGateMessage(s).tone).toBe("assertive");
    for (const s of ["loading", "verifying", "sent", "consent_sent", "needs_consent", "ended"]) expect(portalGateMessage(s).tone).toBe("polite");
  });

  it("maps server answers to those states, and anything unexpected to a general error", () => {
    for (const code of ["invalid_email", "expired", "used", "invalid", "not_subscribed", "rate_limited", "send_failed"]) expect(portalErrorState(code)).toBe(code);
    for (const code of ["server_error", "no_session", "", undefined, "<script>"]) expect(portalErrorState(code)).toBe("error");
  });

  it("checks an email before sending it", () => {
    expect(portalEmailOk(" me@example.test ")).toBe(true);
    for (const bad of ["", "me", "me@", "me@example", "me @example.test", "a@b@c.test"]) expect(portalEmailOk(bad)).toBe(false);
  });
});

describe("how the site wires the portal in", () => {
  it("has the archive at /newsletter and each entry at /newsletter/<address>", () => {
    expect(html).toContain('newsletter:"newsletter" };');
    expect(html).toContain('case "newsletter":        return viewNewsletter();');
    expect(html).toContain('case "newsletter-detail": return viewNewsletterEntry(p.id);');
  });

  it("checks the visitor before anything else, and shows only placeholder shapes until they are verified", () => {
    const index = body("viewNewsletter");
    expect(index.indexOf("portalKick()")).toBeGreaterThan(-1);
    expect(index).toContain("return portalDecoy();");
    // the real entries are only reachable inside the admin or ready branches
    expect(index.indexOf("return portalDecoy();")).toBeLessThan(index.indexOf("portalCard"));
    const decoy = body("portalDecoy");
    expect(decoy).not.toMatch(/E\(|PortalState|db\.list/);
    expect(decoy).toContain('aria-hidden="true"');
    const entry = body("viewNewsletterEntry");
    expect(entry.indexOf("return portalDecoy();")).toBeLessThan(entry.indexOf("PortalState.detail[slug]"));
  });

  it("never puts entries in the page for an unverified visitor: the list and entries come only from the portal function", () => {
    expect(html).toContain('portalCall("list", { session: P.session })');
    expect(html).toContain('portalCall("entry", { session: P.session, slug: slug })');
    expect(html).not.toMatch(/sb\.from\("portal_entries"\)/);
    expect(html).toContain('portalEntries: "portal_entries"');
  });

  it("builds the gate as a dialog that cannot be dismissed, with a way back to the public site", () => {
    const gate = body("portalGateHTML");
    expect(gate).toContain('role="dialog" aria-modal="true"');
    expect(gate).toContain("Create a free family account");
    expect(gate).toContain("Back to the public website");
    expect(gate).toContain('type="email"');
    expect(gate).toContain('for="pg-email"');
    expect(gate).toContain('autocomplete="email"');
    expect(gate).not.toMatch(/close-modal|sheet-close|data-act="portal-close"/);
    const keys = body("portalGateKeys");
    expect(keys).toContain('ev.key === "Escape"');
    expect(keys).toContain("preventDefault()");
    const sync = body("portalSync");
    expect(sync).toContain("app.inert = true");
    expect(sync).toContain("preventScroll");
    expect(html).toContain("backdrop-filter:blur(26px)");
  });

  it("offers Try again when the members' corner cannot be reached, without losing a saved session", () => {
    expect(body("portalGateHTML")).toContain('data-act="portal-retry"');
    expect(html).toContain('"portal-retry": () => { PortalState.phase = "idle"; PortalState.gate.state = "idle"; rerender(); },');
    expect(body("portalBoot")).toContain('return portalSetGate({ state: "error", step: "email" });');
  });

  it("asks a newcomer for explicit consent to the account, and for the newsletter as a separate choice", () => {
    const gate = body("portalGateHTML");
    expect(gate).toContain('name="consent"');
    expect(gate).not.toContain("I agree to receive occasional emails");
    // compliance review 2026-12-31: two choices, the newsletter one never ticked for them
    expect(gate).toContain('<input type="checkbox" name="newsletter"\' + (g.newsletter ? " checked" : "") + \'>');
    expect(gate).toContain("Also email me the newsletter. Optional, and you can stop any time.");
    expect(body("portalRequest")).toContain("newsletter: consent && !!g.newsletter");
    expect(body("portalSubmit")).toContain('g.step === "consent" && !consent');
    expect(body("portalSubmit")).toContain("consent_required");
  });

  it("keeps a verified session in the browser and tidies the address after using a one-time link", () => {
    expect(html).toContain('const PORTAL_SESSION_KEY = "ccs_portal_session";');
    expect(body("portalScrub")).toContain('history.replaceState({}, "", location.pathname)');
    const boot = body("portalBoot");
    expect(boot.indexOf('portalCall("verify"')).toBeLessThan(boot.indexOf('portalCall("session"'));
    // a newsletter's key is scrubbed from the address too, and never turned into a session
    expect(boot).toContain("portalScrub();");
    expect(boot).not.toContain('portalCall("exchange"');
    expect(html).not.toContain('portalCall("exchange"');
  });

  it("opens only the page a newsletter link points to, to read, and asks for the code anywhere else", () => {
    const open = body("portalOpenByKey");
    expect(open).toContain('portalCall("entry_by_key", { key: key, slug: slug })');
    expect(open).not.toMatch(/portalSaveSession|portalUnlock/);       // reading from a link never signs in
    expect(body("portalKeyedHere")).toContain('r.name === "newsletter-detail"');
    expect(body("portalSync")).toContain("!portalKeyedHere()");
    const entry = body("viewNewsletterEntry");
    expect(entry).toContain("portalEntryHTML(fromEmail, [], portalKeyedBar())");   // no other entries listed beside it
    expect(body("viewNewsletter")).toContain('PortalState.phase === "keyed"){ portalLeaveKeyed(); return portalDecoy(); }');
    expect(body("portalKeyedBar").split("\n}")[0]).not.toMatch(/PortalState|email/i);   // shows nobody's address
    expect(body("portalRememberKey")).toContain("sessionStorage");                     // this tab only, not saved for good
  });

  it("lets signed-in admins straight in, with a bar to manage entries", () => {
    expect(body("portalIsAdmin")).toContain("isAuthed() && isActiveAdmin()");
    expect(body("viewNewsletter")).toContain("const admin = portalIsAdmin();");
    expect(body("portalAdminBar")).toContain("#/admin/portalEntries");
    expect(body("portalSync")).toContain("!portalIsAdmin()");
  });

  it("shows a Word to know card below How to play, only when it has both the word and its meaning", () => {
    const card = body("portalWordHTML");
    expect(card).toContain("if (!word || !meaning) return");
    for (const f of ["vocabWord", "vocabSay", "vocabMeaning", "vocabExample"]) expect(card).toContain(f);
    expect(card).toContain('ic("book-open")');                              /* the book icon */
    expect(card).toContain('data-act="portal-say-word"');                  /* the Hear it button */
    const say = html.split('"portal-say-word": (el) => {')[1].split("\n  },")[0];
    /* Heart's voice (Kokoro, owner, 2026-11-16): the site's own recording of the word; nothing is sent anywhere */
    expect(say).toContain('new Audio("/assets/words/" + slug + ".mp3")');
    /* a word with no recording yet falls back to a voice that lives on the device */
    expect(say).toContain("new SpeechSynthesisUtterance(word)");
    expect(say).toContain("x.localService");
    expect(say).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon/);
    expect(html).toContain(".panel.pword{ margin:0 0 22px; padding:14px 18px 16px; background:#E3F3DC; }");   /* small and green */
    expect(card).toContain("E(word)");                                      /* text, never markup */
    expect(card).toContain("E(meaning)");
    const base = { title: "T", description: "d", category: "Updates", publishedAt: "2026-10-01", layout: "article", body: "x" };
    expect(portalValidate({ ...base, vocabWord: "gravity" }, []).some((v) => v.field === "vocabMeaning" && v.level === "error")).toBe(true);
    expect(portalValidate({ ...base, vocabWord: "gravity", vocabMeaning: "A pull." }, []).filter((v) => v.level === "error")).toEqual([]);
  });

  it("has a yellow Play button, and a How to play box under it when the entry has steps", () => {
    const game = body("portalGameHTML");
    expect(game).not.toContain("btn--cyan");
    expect(game.split("btn btn--sun btn--sm").length - 1).toBe(3);
    expect(game).toContain("Share with your friends</button>");
    expect(game).toContain("btn btn--paper btn--sm");                      /* the Share beside it, same size */
    expect(game).not.toContain("btn--lg");
    const how = body("portalHowToHTML");
    expect(how).toContain('if (!box) return ""');
    expect(portalStepsFor({ layout: "game", howToPlay: [] })).toBe(null);
    expect(portalStepsFor({ layout: "game", howToPlay: ["Go"] }).title).toBe("How to play");
    expect(how).toContain('class="panel panel--flat"');                     /* the same panel as a game's Play page */
    expect(how).toContain('<ol class="steps">');
    expect(how).toContain("E(x)");                                          /* steps are shown as text, never as markup */
    const page = body("portalEntryHTML");
    expect(page).toContain("media + portalHowToHTML(e) + portalWordHTML(e) + text");   /* the steps straight under the Play button, then the word card */
    expect(html.split("portalEntries: [")[1].split("\n  ],")[0]).toContain('key:"howToPlay"');
  });

  it("shows a game entry's cover in the same 16:9 shape as the picture on a game's Play page", () => {
    expect(body("portalGameHTML")).toContain("pmedia pmedia--cover pmedia--wide");
    expect(html).toContain(".pmedia--wide{ aspect-ratio:16/9; }");
    expect(html).toContain(".gameposter{\n  position:relative; overflow:hidden;\n  border:var(--line); border-radius:var(--r-lg);\n  aspect-ratio:16/9;");   // no drop shadow on a still picture (owner, 2026-11-28)
    expect(html).toContain(".pprompt__note{ margin:14px 0 0; font-size:.95rem; font-weight:800;");
  });

  it("offers a copy-ready prompt box on any entry that has one, and nothing when it does not", () => {
    const box = body("portalPromptHTML");
    expect(box).toContain('if (!text) return ""');
    expect(box).toContain('data-act="portal-copy-prompt"');
    expect(box.split('data-act="portal-copy-prompt"').length - 1).toBe(1);   /* one Copy button... */
    expect(box.indexOf("pprompt__copy")).toBeLessThan(box.indexOf('id="pprompt-text"'));   /* ...in the corner of the box it copies from */
    /* ...with Open Gemini right beside it, in the same corner group, and nowhere else */
    const actions = box.slice(box.indexOf('class="pprompt__actions'), box.indexOf('id="pprompt-text"'));
    expect(actions).toContain('href="https://gemini.google.com/app"');
    expect(actions.indexOf("Copy prompt")).toBeLessThan(actions.indexOf("Open Gemini"));
    expect(box.split('Open Gemini</a>').length - 1).toBe(1);
    expect(html).toContain(".pprompt__box .pprompt__text{ padding-top:60px; }");
    expect(html).toContain(".pprompt__actions .btn{ min-height:32px; padding:5px 12px; font-size:.8rem; gap:6px; }");   /* small, so all four fit */
    expect(html).toContain(".pprompt__text{ background:#1E2226; color:#F5F1E6; border:3px dashed #8B96A3;");   /* light words on a dark box */   /* the words start below the corner buttons, never under them */
    expect(html).toContain("  .pprompt__box .pprompt__text{ padding-top:16px; }");   /* on a phone the buttons sit above the box */
    expect(box).toContain('href="https://gemini.google.com/app"');
    expect(box).toContain('rel="noopener noreferrer"');
    /* the grown-up message comes first, on every prompt box, before the steps */
    expect(box).toContain("Ask a grown-up first!");
    expect(box).toContain("not affiliated with, endorsed by, or sponsored by Google Gemini, Anthropic’s Claude, OpenAI’s ChatGPT or any other AI platform");
    // Gemini, Claude or ChatGPT, everywhere in the box: the heading, the grown-up note, the steps, a button each, and the file note
    expect(box).toContain('E(e.aiPromptTitle || "Make your own with AI")');   // the heading says AI; the box below names Gemini, Claude and ChatGPT
    expect(box).toContain("Then use Gemini, Claude or ChatGPT together, on the grown-up’s account.");
    /* the grown-up note points parents to our guide on when and how kids should use AI */
    expect(box).toContain('<a href="#/article/art-kids-ai-guide">Read our guide for parents on kids and AI</a>');
    expect(html).toContain(".pprompt__ask a{");
    expect(box).toContain("Open <b>Gemini</b>, <b>Claude</b> or <b>ChatGPT</b> and paste the words in the box.");
    expect(box).toContain('href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">\' + ic("external-link") + \' Open Claude</a>');
    expect(box).toContain('href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">\' + ic("external-link") + \' Open ChatGPT</a>');
    expect(box.indexOf("Open Gemini</a>")).toBeLessThan(box.indexOf("Open Claude</a>"));
    expect(box.indexOf("Open Claude</a>")).toBeLessThan(box.indexOf("Open ChatGPT</a>"));
    expect(box).toContain("If Gemini, Claude or ChatGPT gives you a file, a grown-up can help you save it");
    expect(box).toContain("any website that can collect information");
    expect(box).toContain('role="note"');
    expect(box.indexOf("pprompt__ask")).toBeLessThan(box.indexOf("pprompt__steps"));
    expect(box.indexOf("pprompt__ask")).toBeLessThan(box.indexOf("aiPromptTip"));
    expect(box).toContain("E(text)");                                       /* shown as text, never as markup */
    for (const icon of ["copy", "clipboard-paste", "sparkles"]) expect(box).toContain('ic("' + icon + '"');   /* the three picture steps */
    expect(box.split('class="pstep ').length - 1).toBe(3);
    expect(box).toContain("<ol class=\"pprompt__steps\">");                  /* still a real numbered list for screen readers */
    expect(box).toContain("E(String(e.aiPromptTip).trim())");               /* the creator tip too */
    expect(body("portalEntryHTML")).toContain("portalPromptHTML(e)");
    const copy = html.split('"portal-copy-prompt": async (el) => {')[1].split("\n  },")[0];
    expect(copy).toContain("navigator.clipboard.writeText(words)");
    expect(copy).toContain("Ctrl+C");                                       /* the fallback when the clipboard is blocked */
    expect(portalValidate({ title: "T", description: "d", category: "AI for kids", publishedAt: "2026-10-01", layout: "article", body: "x", aiPrompt: "a".repeat(1300) }, []).some((v) => v.field === "aiPrompt" && v.level === "warn")).toBe(true);
  });

  it("has one Share button on an entry: at the bottom, or next to Play on a game", () => {
    const page = body("portalEntryHTML");
    expect((page.match(/data-act="share"/g) || []).length).toBe(1);
    expect(body("portalActionsRow")).toContain('(e.layout === "game" ? "" : shareBtn)');   /* no second one at the bottom of a game */
    const game = body("portalGameHTML");
    expect(game).toContain('data-act="share"');
    expect(game).toContain("portalEntryUrl(location.origin, e)");           /* the plain address, never a private link */
    expect(game.split("btn + share").length - 1).toBe(2);                   /* beside Play, on the picture or in a row */
    expect(game.split("share + '</div>").length - 1).toBe(4);               /* poster, row, and the two on-the-page games */
    expect(game).toContain("hero(g ?");                                      /* even when the site game can't be found */
  });

  it("knows the archive also holds creative tips and AI lessons for kids", () => {
    expect(PORTAL_CATEGORIES).toEqual(expect.arrayContaining(["Creative tips", "AI for kids"]));
  });

  it("shares every entry by its plain address, in a button on the page", () => {
    const page = body("portalEntryHTML");
    expect(page).toContain('data-act="share"');
    expect(page).toContain("portalEntryUrl(location.origin, e)");
    expect(page).not.toMatch(/[?&]k=|\?v=/);
    expect((page.match(/data-act="share"/g) || []).length).toBeGreaterThanOrEqual(1);
  });

  it("has a layout for each content type", () => {
    const page = body("portalEntryHTML");
    for (const fn of ["portalVideoHTML", "portalGameHTML", "portalEbookHTML", "portalGalleryHTML"]) expect(page).toContain(fn + "(e)");
    expect(body("portalGameHTML")).toContain('data-act="portal-play"');
    expect(body("portalGameHTML")).toContain('sandbox="allow-scripts allow-same-origin allow-popups allow-forms"');
    // ebooks here are interactive picture books, free to read in the site's own reader - not downloads
    expect(body("portalEbookHTML")).toContain("Open the book");
    expect(body("portalEbookHTML")).toContain('data-act="portal-play"');
    expect(body("portalEbookHTML")).not.toMatch(/download|Buy it|price/i);
    expect(html).not.toContain('accept:".pdf,.epub"');
    expect(body("portalGalleryHTML")).toContain('data-act="portal-photo"');
  });

  it("is in the admin portal: a manager, an Open the portal door, Publish / Unpublish and a layout switch", () => {
    expect(html).toContain('{ hash:"#/admin/portalEntries",  label:"Portal content"');
    expect(html).toContain('{ hash:"#/family",               label:"Open the portal"');
    expect(html).toContain('"collections","mediaAssets","portalEntries"];');
    expect(html).toContain('data-act="portal-toggle"');
    expect(html).toContain('" Unpublish" : " Publish"');
    expect(html).toContain('type:"layoutpick"');
    expect(html).toContain('portalEntries: r => "#/newsletter/" + (r.slug || r.id)');
    expect(html).toContain('"portalEntries","cardRequests"];\nconst BACKED_COLLECTIONS');
  });

  it("has a simple editor: pick what you are sharing, fill in only what that needs, then Save draft or Publish", () => {
    const editor = body("openPortalEditor");
    expect(body("openEditor")).toContain('if (col === "portalEntries") return openPortalEditor(id);');
    expect(editor).toContain("More options");
    expect(editor).toContain('data-act="portal-save" data-status="draft"');
    expect(editor).toContain('data-act="portal-save" data-status="published"');
    expect(editor).toContain("Unpublish");
    expect(editor).not.toContain("Workflow status");
    const fields = html.split("  portalEntries: [")[1].split("  ],")[0];
    expect(fields.indexOf('key:"layout"')).toBeLessThan(fields.indexOf('key:"title"'));
    // the address, date and category are tucked away, not in the way
    for (const k of ["category", "publishedAt", "slug"]) {
      const line = fields.split("\n").find((l) => l.includes('key:"' + k + '"'));
      expect(line).toContain("more:true");
    }
    expect(html).toContain('"portal-pick-layout": (el) => {');
  });

  it("lists photos as rows with a picture and a description, not a pipe-separated box", () => {
    expect(body("portalPhotoRow")).toContain("Say what is in this photo");
    expect(html).toContain('type:"photos"');
    expect(html).toContain('data-act="portal-photos-add"');
  });

  it("keeps the portal's content, its emails and its subscribers together in one Newsletter section", () => {
    const nav = html.split("const ADMIN_NAV = [")[1].split("\n];")[0];
    const group = nav.split('{ heading:"Newsletter"')[1].split("{ heading:")[0];
    for (const label of ["Portal content", "Emails", "Subscribers", "Open the portal"]) expect(group).toContain('label:"' + label + '"');
    expect(nav.split('{ heading:"Operations"')[1].split("{ heading:")[0]).not.toMatch(/Newsletters|Subscribers|portalEntries/);
    // the three screens share one bar of links
    const tabs = body("newsletterTabs");
    for (const hash of ["#/admin/portalEntries", "#/admin/send-newsletter", "#/admin/subscribers", "#/family"]) expect(tabs).toContain(hash);
    expect(html).toContain('body = newsletterTabs(section) + body;');
  });

  it("writes the portal content and its email in one form, and prepares the email when the entry is published", () => {
    const editor = body("openPortalEditor");
    expect(editor).toContain("The email that goes with it");
    expect(editor).toContain('fields.find(f => f.key === "email.on")');
    expect(editor).toContain("Nothing is sent until you say so.");
    const prep = body("portalPrepareEmail");
    expect(prep).toContain('?k=__ACCESS_KEY__');
    expect(prep).toContain('status: "draft"');           // a draft to review, never a send
    expect(prep).not.toContain('invoke("send-newsletter"');
    expect(prep).toContain('prior.status !== "draft"');  // a sent email is never rewritten
    expect(html).toContain('saved.status === "published" && await portalPrepareEmail(saved)');
    expect(html).toContain('{ id:"portal", label:"New in the Family Portal"');
    // blank email boxes fall back to the entry itself
    expect(prep).toContain("entry.title");
    expect(prep).toContain("entry.description");
  });

  it("lets an entry carry an extra button and choose whether its text comes first", () => {
    expect(body("portalExtraButton")).toContain("portalLinkUrl(e.buttonUrl)");
    expect(body("portalEntryHTML")).toContain('e.textFirst === "before" ? text + media + portalHowToHTML(e) + portalWordHTML(e) : media + portalHowToHTML(e) + portalWordHTML(e) + text');
  });
  it("puts the extra button, Share this and All entries in one row, with a gap above it", () => {
    expect(body("portalActionsRow")).toContain('\'<div class="prow pactions no-print">\' + portalExtraButton(e)');
    expect(body("portalExtraButton")).not.toContain("<div");
    /* the cover layout and the plain one (both move Share under an AI lesson's example) */
    expect(body("portalEntryHTML")).toContain('portalActionsRow(e, ex ? "" : shareBtn)');
    expect(body("portalEntryHTML")).toContain('portalActionsRow(e, example ? "" : shareBtn)');
    expect(body("portalEntryHTML")).not.toContain("+ portalExtraButton(e)");
    expect(html).toContain(".pactions{ margin-top:30px; }");
    expect(html).toContain(".pbody{ font-size:1.08rem; line-height:1.7; margin-top:8px; margin-bottom:26px; }");   // a gap under the text, before the steps box
  });

  it("puts each subscriber's private key in newsletters", () => {
    expect(body("emailShell")).toContain("/newsletter?k=__ACCESS_KEY__");
    expect(html).toContain('data-act="nl-portal-link"');
    expect(html).toContain('"?k=__ACCESS_KEY__"');
  });

  it("is kept out of search engines, while the public site may be listed", () => {
    expect(html).toContain('<meta name="robots" content="index, follow">');
    const fn = body("updateRobotsMeta");
    expect(fn).toContain('/^\\/(admin|newsletter|family|card|bizcards|preview)(\\/|$|\\?)/.test(path) ? "noindex, nofollow" : "index, follow"');
    expect(html).toMatch(/updateCanonicalLink\(\);\r?\n\s+updateRobotsMeta\(\);/);   /* on every page change */
    const robots = readFileSync(new URL("../robots.txt", import.meta.url), "utf8");
    expect(robots).toContain("Disallow: /admin");
    expect(robots).not.toMatch(/Disallow: \/\s*$/m);                  /* nothing blocks the whole site */
    expect(robots).not.toContain("Disallow: /newsletter");           /* a crawler must load it to read its noindex */
  });
});

describe("what the portal calls its readers", () => {
  it("labels the sign-in screen 'Free account', not 'Members only'", () => {
    expect(html).not.toContain("Members only");
    expect(body("portalGateHTML")).toContain(`'<span class="chip chip--members pgate__badge">' + ic("lock") + ' Free account</span>'`);
    /* the archive has no "Subscribers only" label above its heading any more (owner, 2026-11-25) */
    expect(html).not.toContain("portalEyebrow");
    expect(body("viewNewsletter")).not.toContain('class="eyebrow"');
  });
});

describe("the new games band on the home page", () => {
  const promo = body("newGamesPromoHTML");
  const home = body("viewHome");

  it("announces the eight games, sends people to play them, and invites them to join for the exclusive game", () => {
    expect(promo).toContain("<h2 id=\"g4-title\">' + quEditable(\"home-arcade-heading\", homeId, E(heading)) + '</h2>");
    expect(promo).toContain('"arcadeHeading", "23 games, one big arcade!"');                 /* the wording until it's changed; the number is counted */
    expect(promo).toContain("Every game has a learning twist for kids from Kindergarten to 5th grade.");
    expect(promo).toContain('href="#/play"');
    expect(promo).toContain("Play the new games");
    expect(promo).toContain('data-act="open-mailing-list" data-next="/newsletter/arcade-makeover"');   /* the same sign-up as the nav and footer */
    expect(promo).toContain("Join for exclusive games");
    expect(promo).toContain("A family account opens Chike’s Gravity 4 and more games.");
    expect(promo).toContain(`copyPara("home-arcade-note", homeId, note, { cls:"tiny mute g4promo__fine" })`);                      /* Quick Update can change the small print */
    expect(html).not.toContain("function gravityFourPromoHTML(");
  });

  it("keeps its two buttons big and equal", () => {
    const actions = promo.slice(promo.indexOf("g4promo__actions"), promo.indexOf("g4promo__fine"));
    expect(actions).not.toContain("btn--lg");
    expect(actions.split("btn--sm").length - 1).toBe(2);
    expect(html).toContain(".g4promo__actions{ display:flex; flex-wrap:nowrap;");   /* one row, even on a phone */
    expect(html).toContain("height:56px; min-height:56px;");                          /* the same height */
  });

  it("shows the moving reel of the games, and holds still for people who ask for less motion", () => {
    expect(promo).toContain('srcset="assets/newsletter/arcade-update/reel-still.jpg"');
    expect(promo).toContain("assets/newsletter/arcade-update/reel.gif");
    expect(promo).toContain('loading="lazy"');
    for (const f of ["../assets/newsletter/arcade-update/reel.gif", "../assets/newsletter/arcade-update/reel-still.jpg"]) expect(existsSync(new URL(f, import.meta.url))).toBe(true);
  });

  it("is a homepage module the admin can switch off, sitting right under the promise strip", () => {
    /* the spot now shows the newest books with Read to me (owner, 2026-11-29); the arcade band is kept, unused */
    expect(home).toContain('if (on("gravityfour")) html += newBooksPromoHTML();');
    expect(home.indexOf('on("strip")')).toBeLessThan(home.indexOf('on("gravityfour")'));
    expect(home.indexOf('on("gravityfour")')).toBeLessThan(home.indexOf('on("videos")'));
    const seed = body("seedHomepage");
    expect(seed).toContain('M("gravityfour","gravityfour","New games band"');
    expect(seed.indexOf('M("promise"')).toBeLessThan(seed.indexOf('M("gravityfour"'));
    expect(seed.indexOf('M("gravityfour"')).toBeLessThan(seed.indexOf('M("episodes"'));
  });
});

describe("the bar at the top of the portal pages", () => {
  it("says who is signed in, with no Sign out button", () => {
    const bar = body("portalMemberBar");
    expect(bar).toContain("Signed in");
    expect(bar).not.toContain("Sign out");
    expect(bar).not.toContain("portal-signout");
    expect(bar).not.toContain("<button");
  });
});

describe("the portal's own sign-in box uses the 6-digit code", () => {
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  it("asks for a code, then shows a box to type it in, and checks it with the portal", () => {
    const req = page.split("async function portalRequest(")[1].split("\n}\n")[0];
    expect(req).toContain("code: true");
    expect(req).toContain('step: "code"');
    const verify = page.split("async function portalVerifyCode(")[1].split("\n}\n")[0];
    expect(verify).toContain('portalCall("verify_code", { email: g.email, code: code })');
    expect(verify).toContain("portalUnlock(r,");
    const gate = page.split("function portalGateHTML(){")[1].split("\nfunction ")[0];
    expect(gate).toContain('data-act="portal-code"');
    expect(gate).toContain('autocomplete="one-time-code"');
    expect(gate).toContain("Already have an account?</b> Enter your email to sign in.");
  });
  it("says what went wrong with a code in plain words", () => {
    for (const s of ["wrong_code", "too_many_tries", "code_expired"]) {
      expect(portalErrorState(s)).toBe(s);
      expect(portalGateMessage(s).tone).toBe("assertive");
    }
    expect(portalGateMessage("sent", "a@b.co").text).toContain("6-digit code");
  });
});

describe("the style and footer at the end of every copied prompt", () => {
  const url = "https://www.chikescreativespace.com/newsletter/how-to-build-your-own-spaceship-game";
  it("asks for the site's look and a footer that links back and shares this lesson", () => {
    const x = promptExtras("Make me a game.", url);
    expect(x).toContain("Chike’s Creative Space style (for the page, menus and buttons; the play area can have its own colors):");
    expect(x).toContain("#FAF4E6");
    expect(x).toContain("Plus Jakarta Sans");
    expect(x).toContain("blue (#1273B0)");
    expect(x).toContain("Footer (always at the bottom, small):");
    expect(x).toContain("“Learn more at www.chikescreativespace.com” with a blue button that opens https://www.chikescreativespace.com in a new tab.");
    expect(x).toContain("“Share this lesson” button that opens the share menu, or copies this link if it can’t: " + url);
    expect(promptExtras("Chike's Creative Space style: already here", url)).toBe("");   // never twice
  });
  it("is folded under one line anyone can open, and Copy prompt always copies it, with the live site's address", () => {
    const box = body("portalPromptHTML");
    expect(box).toContain("const extras = promptExtras(text, portalEntryUrl(SITE_ORIGIN, e));");
    expect(box).toContain("<span class=\"pprompt__main\">' + E(text) + '</span>'");
    expect(box).toContain("'<details class=\"pprompt__more\"><summary>' + ic(\"plus\") + ' Copy prompt also adds our style and a footer that links back to this lesson. <u class=\"pprompt__show\">Show it</u><u class=\"pprompt__hide\">Hide it</u></summary>'");
    expect(box).toContain("'<span class=\"pprompt__extra\">' + E(extras) + '</span></details>'");
    const copy = html.split('"portal-copy-prompt": async (el) => {')[1].split("\n  },")[0];
    // the prompt and the folded style and footer, open or not, but never the "Show it" line
    expect(copy).toContain('const words = (main ? main.textContent : box.textContent).trim() + (extra ? "\\n\\n" + extra.textContent.trim() : "");');
    expect(copy).toContain("if (more) more.open = true;");   // a select-and-copy fallback takes the footer too
    expect(html).toContain(".pprompt__more[open] .pprompt__hide{ display:inline; }");
  });
});

describe("an AI lesson's example of what its prompt makes", () => {
  it("is kept members-only like a portal game, and can be added to a lesson in the editor", () => {
    expect(html).toContain('{ key:"privateGameCode", label:"Members-only game code", type:"textarea", wide:true, layouts:["game", "lesson"]');
    expect(body("portalApplyPrivateGame")).toContain('if (c.layout !== "game" && c.layout !== "lesson") return true;');
  });
  it("sits at the very top of the lesson in a sealed frame, with a full-screen icon in its corner, and an admin's view reads its code", () => {
    const ex = body("portalExampleHTML");
    expect(ex).toContain('if (e.layout !== "lesson" || !e.privateGameId) return "";');
    expect(ex).toContain('sandbox="allow-scripts allow-popups allow-forms"');
    expect(ex).toContain('<div class="pexample__corner"><span class="pexample__hint" aria-hidden="true">Best viewed in full screen</span>');
    expect(ex).toContain('<button type="button" class="pexample__full" data-act="portal-play-private" data-title="\' + E(e.title) + \'" aria-label="Open the example full screen (best viewed in full screen)" title="Full screen">\' + ic("maximize-2") + \'</button></div></div>\'');
    expect(html).toContain(".pexample__corner{ position:absolute; right:12px; bottom:12px;");
    expect(html).toContain(".pmedia--example{ position:relative; aspect-ratio:4/3; margin-bottom:10px; background:linear-gradient(");
    expect(ex).toContain("What this prompt can make");
    expect(body("portalFillExamples")).toContain("PORTAL_EXAMPLE_HTML[id] = (await loadPortalGameHtml(id)) || \"\";");
    const page = body("portalEntryHTML");
    expect(page).toContain("(ex ? ex + '<div class=\"prow pshare no-print\">' + shareBtn + '</div>' : \"\")");
    expect(page).toContain("(storyLike ? (example ? example + shareTop : media) + portalWordHTML(e) + text");
  });
  it("never redraws a lesson's example in the background, which would start it over", () => {
    /* the 30-second sync and realtime updates skip their redraw while hasPlayingEmbed() is true */
    expect(html).toContain('function hasPlayingEmbed(){ return !!document.querySelector(".embed iframe, .pexample iframe"); }');
    expect(html).toContain("realDb.hydrate().then(() => { if (!hasPlayingEmbed() && !isEditingForm()) rerender(); })");
  });
  it("folds a long prompt to 720px with a fade and a Show all button", () => {
    const box = body("portalPromptHTML");
    expect(box).toContain('data-act="portal-prompt-all" aria-controls="pprompt-text" aria-expanded="false" hidden>');
    expect(box).toContain("setTimeout(portalClipPrompt, 0);");
    expect(html).toContain("const PROMPT_CLIP = 720;");
    expect(body("portalClipPrompt")).toContain("const long = box.scrollHeight > PROMPT_CLIP + 60;");
    expect(html).toContain(".pprompt__text.is-clipped{ max-height:720px; overflow:hidden; position:relative; }");
    expect(html).toContain("background:linear-gradient(rgba(30,34,38,0), #1E2226 78%); }");
    /* printing shows the whole prompt */
    expect(html).toContain("@media print{ .pprompt__text.is-clipped{ max-height:none; }");
  });
  it("lets a lesson's example bring its own full-screen button, and trusts only its own frames", () => {
    expect(html).toContain('if (!d || typeof d !== "object" || typeof d.ccsExample !== "string") return;');
    expect(html).toContain('if (stage && ev.source === stage.contentWindow){');
    expect(html).toContain('if (d.ccsExample === "fullscreen") closeGameStage();');
    expect(html).toContain('const frame = Array.from(document.querySelectorAll(".pexample iframe")).find(f => f.contentWindow === ev.source);');
    expect(html).toContain('if (d.ccsExample === "has-fullscreen") (corner.closest(".pexample__corner") || corner).style.display = "none";');
    expect(html).toContain('if (d.ccsExample === "fullscreen") ACTIONS["portal-play-private"](corner);');
    /* the player tells a sealed frame it's full screen, so the example can offer "Exit full screen" */
    expect(html).toContain('try { frame.contentWindow.postMessage({ ccsStaged: true }, "*"); } catch(_e){}');
  });
  it("gives a game or story with an AI prompt an AI Lesson badge too", () => {
    expect(body("portalEntryHTML")).toContain("(e.layout !== \"lesson\" && String(e.aiPrompt || \"\").trim() ? '<span class=\"chip chip--ink\">' + ic(PORTAL_LAYOUT_ICON.lesson) + ' AI Lesson</span>' : \"\")");
  });
});

describe("right-click in the Subscriber's Portal", () => {
  it("is blocked on the archive and on every entry, but not in boxes people type in", () => {
    const h = html.split('document.addEventListener("contextmenu", (ev) => {')[1].split("\n});")[0];
    expect(h).toContain('if (r !== "newsletter" && r !== "newsletter-detail") return;');
    expect(h).toContain("ev.target.closest('input, textarea, select, [contenteditable=\"true\"]')");
    expect(h).toContain("ev.preventDefault();");
  });
});

describe("Activity and AI Lesson entries", () => {
  it("are tiles of their own, with their own icon and category", () => {
    const tile = (id) => PORTAL_LAYOUTS.find((l) => l.id === id);
    expect(tile("activity")).toMatchObject({ label: "Activity", icon: "scissors", category: "Activities" });
    expect(tile("lesson")).toMatchObject({ label: "AI Lesson", icon: "bot", category: "AI lessons" });
    expect(PORTAL_CATEGORIES).toEqual(expect.arrayContaining(["Activities", "AI lessons"]));
    expect(html).toContain('activity: "scissors", lesson: "bot" };');
  });
  it("show their steps in a numbered box with a heading that fits", () => {
    expect(portalStepsFor({ layout: "activity", steps: ["Fold", " ", "Draw"] })).toEqual({ title: "What to do", steps: ["Fold", "Draw"] });
    expect(portalStepsFor({ layout: "lesson", steps: "Open Gemini\nPaste the prompt" })).toEqual({ title: "Check what AI made", steps: ["Open Gemini", "Paste the prompt"] });
    expect(portalStepsFor({ layout: "game", howToPlay: ["Drop a chip"] })).toEqual({ title: "How to play", steps: ["Drop a chip"] });
    expect(portalStepsFor({ layout: "article", steps: ["x"], howToPlay: ["y"] })).toBe(null);
    expect(html).toContain('{ key:"steps", label:"Steps (one step per line)", type:"lines", wide:true, layouts:["activity", "lesson"]');
  });
  it("open like a story: the word card, the text, then the steps", () => {
    const page = body("portalEntryHTML");
    expect(page).toContain('const storyLike = e.layout === "article" || e.layout === "activity" || e.layout === "lesson";');
    expect(page).toContain("portalWordHTML(e) + text + portalStepsAndPrompt(e) + portalActionsRow(e, ex ? \"\" : shareBtn)");
    expect(page).toContain("(storyLike ? (example ? example + shareTop : media) + portalWordHTML(e) + text + portalStepsAndPrompt(e)");
  });
  it("puts an AI lesson's Check what AI made after Make your own with AI, and an activity's What to do before it", () => {
    const order = new Function("portalPromptHTML", "portalHowToHTML",
      "function portalStepsAndPrompt(" + body("portalStepsAndPrompt") + "\nreturn portalStepsAndPrompt;")(() => "[prompt]", () => "[steps]");
    expect(order({ layout: "lesson" })).toBe("[prompt][steps]");
    expect(order({ layout: "activity" })).toBe("[steps][prompt]");
    expect(order({ layout: "article" })).toBe("[steps][prompt]");
  });
  it("puts Share right under an AI lesson's example, not at the bottom", () => {
    const page = body("portalEntryHTML");
    expect(page).toContain('const example = storyLike ? portalExampleHTML(e) : "";');
    expect(page).toContain("const shareTop = example ? '<div class=\"prow pshare no-print\">' + shareBtn + '</div>' : \"\";");
    expect(page).toContain('+ portalActionsRow(e, example ? "" : shareBtn)');
    /* a lesson with a cover too: no Share up beside the title when it has an example */
    expect(page).toContain("+ (ex ? \"\" : '<div class=\"row no-print\" style=\"margin-top:22px\">' + shareBtn + '</div>') + '</div>'");
  });
});

describe("the footer for a subscriber signed in on this device", () => {
  it("swaps the Join box for a way to unsubscribe", () => {
    const foot = body("footer");
    expect(foot).toContain("(portalIsSubscriber()");
    expect(foot).toContain('data-act="portal-unsubscribe"');
    expect(foot).toContain("Want to stop newsletter emails? Enter your email. Your account stays.");
    expect(foot).not.toContain('data-act="portal-signout"');                 /* Sign out is in the top bar */
  });
  it("has no Join buttons in the top bar, only the way back into the portal, with Sign out right after it", () => {
    const nav = html.split("function navBar(")[1].split("\nfunction ")[0];
    expect(nav).toMatch(/> Family Portal<\/span><\/a>'[\s\S]{0,300}?\+ '<button class="btn btn--sm btn--paper" type="button" data-act="portal-signout"/);
    expect(html).toContain('"portal-signout": () => {');
    // icon only at every width (owner, 2026-11-24), named by its label and hover tip
    expect(nav).toContain(`aria-label="Sign out of the Family Portal" title="Sign out">' + ic("log-out") + '</button>'`);
    expect(nav).toContain(`(portalIsSubscriber() ? "" : '<button class="btn btn--icon btn--cyan nav__only-xs" type="button" data-act="open-mailing-list"`);
    expect(nav).toContain(`(portalIsSubscriber() ? "" : '<button class="btn btn--sm btn--cyan nav__hide-sm" type="button" data-act="open-mailing-list"`);
    expect(nav).toContain(`: '<button class="btn btn--sm btn--cyan" type="button" data-act="open-mailing-list">' + ic("mail") + ' Join free</button>'`);
    expect(nav).toContain('(portalIsSubscriber() ? "" : navSignInHTML(" nav__signin"))');     /* Sign in goes too */
  });
  it("leaves out Already joined? Sign in", () => {
    expect(body("signInLinkHTML")).toContain('if (portalIsSubscriber()) return "";');
  });
  it("only ever stops the signed-in family's emails, and keeps them signed in", () => {
    expect(html).toContain('portalCall("unsubscribe", { session: PortalState.session || portalSavedSession(), email: email })');
    const fn = readFileSync(new URL("../supabase/functions/portal/index.ts", import.meta.url), "utf8");
    const un = fn.split('if (action === "unsubscribe") {')[1].split("\n    }\n")[0];
    expect(un).toContain("const who = await sessionSubscriber(body.session);");
    expect(un).toContain('if (normalizeEmail(body.email) !== normalizeEmail(who.email)) return fail("wrong_email");');
    expect(un).toContain('db.rpc("unsubscribe_newsletter", { target_id: who.id })');
    expect(un).not.toContain("portal_sessions");   // stopping emails keeps the account (compliance review 2026-12-31)
  });
});

describe("long posts as cards", () => {
  it("puts each big heading and what follows it in its own card, with the opening text above", () => {
    const out = portalSections("<p>Intro</p><h2>One</h2><p>a</p><h2>Two</h2><ul><li>b</li></ul>");
    expect(out).toBe('<p>Intro</p><div class="psecs"><section class="panel psec"><h2>One</h2><p>a</p></section>'
      + '<section class="panel psec"><h2>Two</h2><ul><li>b</li></ul></section></div>');
  });
  it("puts a short post in one card, without its empty lines", () => {
    expect(portalSections("<p>Hi</p><h2>Only one</h2><p>x</p>")).toBe('<section class="panel psec"><p>Hi</p><h2>Only one</h2><p>x</p></section>');
    expect(portalSections("<p></p><h3>News</h3><br>Hello&nbsp;<p></p><p>More</p>")).toBe('<section class="panel psec"><h3>News</h3>Hello&nbsp;<p>More</p></section>');
    expect(portalSections("")).toBe("");
    expect(portalSections("<p></p><p>&nbsp;</p>")).toBe("");
  });
  it("is used on the cleaned text of every entry page", () => {
    expect(body("portalEntryHTML")).toContain("portalSections(sanitizeHTML(e.body))");
  });
});

describe("the email that goes with an entry", () => {
  it("makes **two stars** around a name bold, after the words are made safe", () => {
    const f = body("portalEmailParagraphs");
    expect(f).toContain('"<strong>$1</strong>"');
    expect(f).toContain(String.raw`/\*\*([^*\n]+?)\*\*/g`);
    expect(f.indexOf("E(p)")).toBeLessThan(f.indexOf("<strong>"));
  });
});

describe("an email that links to a portal post that subscribers cannot see yet", () => {
  const make = (entries) => new Function("db", "portalDate",
    "return function nlPortalProblem(" + body("nlPortalProblem"))({ list: () => entries }, (d) => d);
  const url = "https://www.chikescreativespace.com/newsletter/arcade-makeover?k=__ACCESS_KEY__";
  it("is held back while the post is a draft, or does not exist", () => {
    expect(make([{ id: "p1", slug: "arcade-makeover", title: "Arcade", status: "draft", publishedAt: "2026-10-30" }])(url).text).toContain("still a draft");
    expect(make([])(url).text).toContain("does not exist");
  });
  it("is fine once the post is published, and for buttons that go anywhere else", () => {
    expect(make([{ id: "p1", slug: "arcade-makeover", title: "Arcade", status: "published", publishedAt: "2026-10-30" }])(url, Date.parse("2026-10-31T00:00:00Z"))).toBe(null);
    expect(make([])("https://www.chikescreativespace.com/#/play")).toBe(null);
    // the progress report is a page of the portal, not a post (the progress newsletter's button, owner 2026-11-24)
    expect(make([])("https://www.chikescreativespace.com/newsletter/progress")).toBe(null);
  });
  it("is held back when the post only appears after the send", () => {
    const f = make([{ id: "p1", slug: "arcade-makeover", title: "Arcade", status: "published", publishedAt: "2026-11-05" }]);
    expect(f(url, Date.parse("2026-11-01T00:00:00Z")).text).toContain("only appears");
  });
  it("blocks Send and Schedule, warns on Send test, and shows on the compose screen", () => {
    const send = body("nlSendNow");
    expect(send.indexOf("nlPortalProblem(f.ctaUrl)")).toBeGreaterThan(-1);
    expect(send.indexOf("nlPortalProblem(f.ctaUrl)")).toBeLessThan(send.indexOf("confirmSendNewsletter("));
    expect(body("nlSchedule")).toContain("nlPortalProblem(f.ctaUrl, new Date(iso).getTime())");
    expect(body("nlSendTest")).toContain('toast("Sending the test. Note: "');
    expect(body("adminNewsletterCompose")).toContain("const portalProblem = nlPortalProblem(nc.ctaUrl);");
  });
});

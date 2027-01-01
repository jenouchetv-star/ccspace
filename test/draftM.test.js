// Draft M (owner, 2026-11-29: "build M"): the behind-the-scenes batch. Left out on purpose, by the motion rules: the
// phone header sliding away on scroll, and new card lifts (cards already lift on hover only, never on touch).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("draft M", () => {
  it("says the new page's name to a screen reader and starts the next Tab at the page heading", () => {
    expect(fn("routeAnnounce")).toContain('live.setAttribute("aria-live", "polite")');
    expect(html).toContain('routeAnnounce((h1 && h1.textContent.replace(/\\s+/g, " ").trim())');
    expect(html).toContain("const target = h1 || area;");
  });
  it("presses a button down 3px", () => {
    expect(html).toContain(".btn:active{ transform:translate(3px,3px);");
  });
  it("plays the loading cascade on the first 8 cards only", () => {
    expect(html).toContain("picks.slice(0, 8).forEach((el, i) => {");
  });
  it("writes a Join form's problem under its field, and shows Sending then a check mark", () => {
    const join = html.split('if (act === "newsletter-submit"){')[1].split('if (act === "portal-unsubscribe"){')[0];
    expect(join).toContain('joinFieldError(form, "That does not look like an email address.", emailBox)');
    expect(join).not.toMatch(/toast\("That does not look like an email address/);
    expect(join).toContain("Sending…");
    expect(join).toContain('ic("check") + " Sent"');
    expect(fn("joinFieldError")).toContain('el.setAttribute("role", "alert")');
    expect(html.match(/data-act="newsletter-submit"[^>]*novalidate/g).length).toBeGreaterThanOrEqual(4);   // footer, Articles box, the two pages
  });
  it("keeps a message at least 6 seconds, with a close button, read out, and no bounce", () => {
    const t = fn("toast");
    expect(t).toContain("Math.max(6000");
    expect(t).toContain('class="toast__x" aria-label="Close message"');
    expect(t).toContain('el.setAttribute("role", kind === "bad" ? "alert" : "status")');
    expect(html).toContain("animation:toast-in .26s cubic-bezier(.16,.84,.3,1) both;");
  });
  it("shows Loading and the game's name until it arrives, and Back to games after 5 seconds", () => {
    expect(fn("gameStage")).toContain("'<p><small>Loading</small><b>' + nameHTML(g.title) + '</b></p>'");
    /* one loading screen, not two (owner, 2026-12-15): the cover looks like the games' own loader and hands over to it */
    expect(html).toContain("background:radial-gradient(ellipse at 50% 42%,#1f3f86 0,#0f1d45 52%,#081028 100%); transition:opacity .2s");
    expect(fn("withLoaderHandoff")).toContain("#ccsLoad .ccsl-lg,#ccsLoad .ccsl-gn{animation:none!important;opacity:1!important;transform:none!important}");
    expect(fn("openGameStage")).toContain("if (frame && !g.bare) gameStageHandoff(frame, g);");
    expect(fn("gameStageLoadingTimer")).toContain("5000 - (Date.now() - GAMESTAGE_LOAD_T0)");
    expect(html).toContain(".gamestage__back[hidden]{ display:none; }");
  });
  it("makes Read to me the main book button for Kindergarten and 1st grade", () => {
    const b = fn("bookOpenButtons");
    expect(b).toContain("early = g !== null && g <= 1");
    expect(b).toContain("return early ? toMe(true) + read(false) : read(true) + toMe(false);");
  });
});

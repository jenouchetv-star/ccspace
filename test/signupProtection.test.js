// AF2-AF4 (owner: "complete AF2-10", 2026-11-29): the page side of the sign-up protection.
// AF2 a bot check on everything that creates an account; AF3 the same words whether or not an email has an account;
// AF4 an emailed link only acts after a tap on the page.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { portalGateMessage, portalErrorState } from "../assets/lib/portal.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const between = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i + a.length)); };

describe("AF2: the bot check on joining", () => {
  it("has one helper that runs Cloudflare's check for the join action, out of sight unless a tap is needed", () => {
    const fn = between("function joinTurnstile(host){", "\n}\n");
    expect(fn).toContain('action: "join"');
    expect(fn).toContain('appearance: "interaction-only"');
    expect(fn).toContain("window.turnstile.remove");          // a fresh check each time: a token works once
  });
  it("sends a token from the Join forms, but not from Welcome back (signing in creates nothing)", () => {
    const send = between('if (act === "newsletter-submit"){', 'if (act === "portal-unsubscribe"){');
    expect(send).toContain('const turnstileToken = member ? "" : await joinTurnstile(form);');
    expect(send).toContain("turnstileToken: turnstileToken");
  });
  it("sends a token from the Family Portal's join step, before the gate redraws", () => {
    const req = between("async function portalRequest(email, consent, form){", "\n}\n");
    expect(req.indexOf("await joinTurnstile(host)")).toBeLessThan(req.indexOf("portalSetGate({ busy: true })"));
    expect(req).toContain("turnstileToken: turnstileToken");
  });
  it("explains a failed check in plain words", () => {
    expect(html).toContain("bot_check: \"We could not check that you’re a person just now.");
    expect(portalErrorState("bot_check")).toBe("bot_check");
    expect(portalGateMessage("bot_check").tone).toBe("assertive");
  });
});

describe("AF3: the same answer whether or not an email has an account", () => {
  it("says 'if that email has a family account' after a sign-in", () => {
    expect(portalGateMessage("sent", "a@b.co").text).toContain("If a@b.co has a family account, we sent it a 6-digit code.");
    expect(portalGateMessage("sent").text).toContain("If that email has a family account");
    const code = between("function newsletterCodeHTML(email, game, go, member, next){", "\n}\n");
    expect(code).toContain("has a family account, we sent it a 6-digit code.");
  });
  it("shows the way to make an account instead of saying there isn't one", () => {
    const gate = between("function portalGateHTML(){", "\n}\n");
    expect(gate).toContain('data-act="portal-want-join">Create a free family account</button>');
    expect(html).toContain('"portal-want-join": () => portalSetGate({ state: "idle", step: "consent"');
    const code = between("function newsletterCodeHTML(email, game, go, member, next){", "\n}\n");
    expect(code).toContain("No code after a few minutes?");
  });
});

describe("AF4: an emailed link acts only after a tap", () => {
  it("does not verify the link when the page opens; it keeps it in memory and asks for one last tap", () => {
    const boot = between("if (q.verify){", "\n  }\n");
    expect(boot).not.toContain('portalCall("verify"');
    expect(boot).toContain("P.pendingVerify = q.verify;");
    expect(boot).toContain("portalScrub();");
    expect(boot).toContain('step: "confirm"');
  });
  it("verifies only from the Confirm button, then forgets the link", () => {
    const gate = between("function portalGateHTML(){", "\n}\n");
    expect(gate).toContain("One last tap");
    expect(gate).toContain('data-act="portal-confirm-link"');
    const act = between('"portal-confirm-link": async () => {', "\n  },");
    expect(act).toContain('portalCall("verify", { token: P.pendingVerify })');
    expect(act).toContain('P.pendingVerify = ""');
  });
});

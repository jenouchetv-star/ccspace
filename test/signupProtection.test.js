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
  it("sends a token when a code is sent again from the Create account page", () => {
    const again = between('"auth-resend": async () => {', "\n  },\n");
    expect(again).toContain("turnstileToken: await joinTurnstile(form)");
    expect(html).not.toContain("async function portalRequest(");           // the portal's own join step is gone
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
    const view = between("function viewAuth(mode){", "\n}\n");
    expect(view).toContain("has a family account, we just sent it a 6-digit code.");
  });
  it("shows the way to make an account instead of saying there isn't one", () => {
    const view = between("function viewAuth(mode){", "\n}\n");
    expect(view).toContain("No code after a few minutes? That email may not have an account yet.");
    expect(view).toContain('href="\' + E(authHref("join", next, name, what)) + \'">Create a free family account</a>');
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

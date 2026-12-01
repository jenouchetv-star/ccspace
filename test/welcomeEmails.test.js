import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

/* The Welcome emails admin screen (owner, 2026-11-30: "yes build the admin screen and put the treehouse back";
   mockup docs/mockups/admin-welcome-emails-draft.html, wording docs/welcome-series.md draft 3). */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = html.slice(html.indexOf("const WELCOME_EMAILS = ["), html.indexOf("/** One welcome email as it stands"));
const WELCOME_EMAILS = new Function(src + "; return WELCOME_EMAILS;")();

describe("the five welcome emails", () => {
  it("follow the owner's outline: welcome, add your child, progress, Chike and friends, tell a friend", () => {
    expect(WELCOME_EMAILS.map((e) => e.n)).toEqual([1, 2, 3, 4, 5]);
    expect(WELCOME_EMAILS.map((e) => e.day)).toEqual([0, 2, 7, 10, 14]);
    expect(WELCOME_EMAILS.map((e) => e.subject)).toEqual([
      "Welcome! Here's what your free account opens", "Add your child in one minute", "Here's what your child has been learning",
      "The treehouse where the ideas start", "Know a family who'd love this?"]);
  });
  it("put the treehouse back (the series opens on it)", () => {
    expect(WELCOME_EMAILS[3].body).toContain("**Chike** works from a treehouse Creative Lab in the backyard");
  });
  it("each has its picture, a button and the [button] spot, in the house style", () => {
    for (const e of WELCOME_EMAILS) {
      expect(existsSync(new URL("../" + e.picture, import.meta.url)), e.picture).toBe(true);
      expect(e.button.length).toBeGreaterThan(3);
      expect(e.body).toContain("[button]");
      const all = [e.subject, e.pre, e.button, e.body].join(" ");
      expect(all, "no em dashes").not.toMatch(/—/);
      expect(all, "free family account wording").not.toMatch(/subscribers only|mailing list|Subscriber's Portal|\bmembers?\b|donat/i);
      expect(all, "never he or she for the child").not.toMatch(/\byour child\b[^.]*\b(he|she)\b/i);
    }
    expect(WELCOME_EMAILS[4].link).toBe("https://www.chikescreativespace.com/join?ref=welcome");
  });
});

describe("the admin screen", () => {
  it("sits in the Newsletter group and its tabs, between Emails and Subscribers", () => {
    expect(html).toMatch(/\{ hash:"#\/admin\/send-newsletter",label:"Emails",\s+icon:"send" \},\n\s+\{ hash:"#\/admin\/welcome-emails", label:"Welcome emails",\s+icon:"mail-plus" \},/);
    expect(html).toContain('tab("#/admin/welcome-emails", "welcome-emails", "Welcome emails", "mail-plus")');
    expect(html).toContain('else if (section === "welcome-emails") body = adminWelcomeEmails();');
  });
  it("can't send: the switch is disabled until sending is built", () => {
    const i = html.indexOf("function adminWelcomeEmails(){");
    const view = html.slice(i, html.indexOf("\nfunction adminNewsletterList(){", i));
    expect(view).toContain('<input type="checkbox" disabled>');
    expect(view).not.toMatch(/sb\.functions\.invoke|send-newsletter/);
  });
  it("keeps an edited email as a welcome record the scheduled sender never picks up, and out of the Emails list", () => {
    expect(html).toContain('const patch = { kind: "welcome", status: "welcome", step: n,');
    expect(html).toContain('db.list("newsletters").filter(n => n.kind !== "welcome")');
    const sched = readFileSync(new URL("../supabase/functions/send-scheduled-newsletters/index.ts", import.meta.url), "utf8");
    expect(sched).toContain('.filter("data->>status", "eq", "scheduled")');
  });
});

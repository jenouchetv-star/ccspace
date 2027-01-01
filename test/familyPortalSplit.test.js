// The Family Portal as three pages with tabs (owner, 2027-01-01, draft docs/mockups/family-portal-split):
// My Child's Progress (/family), New for Families (/family/new) and Account (/family/account); the grown-up's
// initial in the top bar opens Account.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const lib = readFileSync(new URL("../assets/lib/portal.js", import.meta.url), "utf8");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("three pages, one set of tabs", () => {
  it("has /family/new and /family/account routes, kept free of entry slugs", () => {
    expect(html).toContain('if (seg[0] === "newsletter" && seg.length === 2 && (seg[1] === "new" || seg[1] === "account" || seg[1] === "children")) return { name:"family-" + seg[1], params:{}, query:query };');
    expect(html).toContain('case "family-new":        return viewNewsletter("new");');
    expect(html).toContain('case "family-account":    return viewNewsletter("account");');
    expect(lib).toContain('export const PORTAL_TAKEN_SLUGS = ["progress", "children", "new", "account"];');
    expect(fn("portalOnRoute")).toContain('n === "family-new" || n === "family-account"');
  });
  it("draws the tabs in the banner, the current one marked", () => {
    const t = fn("portalTabsHTML");
    expect(t).toContain('<nav class="ptabs" aria-label="Family Portal">');
    expect(t).toContain('aria-current="page"');
    for (const w of ["My Child’s Progress", "New for Families", "My Account"]) expect(t).toContain(w);
    for (const h of ['"#/family"', '"#/family/new"', '"#/family/account"']) expect(t).toContain(h);
  });
  it("puts each part on its own page", () => {
    const v = fn("viewNewsletter");
    expect(v).toContain("portalHeadHTML(tab, admin)");
    expect(fn("portalHeadHTML")).toContain("portalTabsHTML(tab)");
    expect(v).toContain('if (tab !== "new"){');
    expect(v).toContain('tab === "account"');
    expect(v).toContain("portalKidsHTML()");
    expect(v).toContain("portalAccountHTML()");
  });
});

describe("the grown-up's initial", () => {
  it("takes one letter from the email (there is no name), else a person icon", () => {
    const src = "function portalInitial(" + fn("portalInitial") + "\n}";
    const portalInitial = new Function(src + "; return portalInitial;")();
    expect(portalInitial("mrjeno@gmail.com")).toBe("M");
    expect(portalInitial("  zoe@x.co")).toBe("Z");
    expect(portalInitial("9lives@x.co")).toBe("9");
    expect(portalInitial("")).toBe("");
    expect(portalInitial("@x.co")).toBe("");
  });
  it("sits in the top bar in place of the sign-out arrow, and opens a menu: the three pages and Sign out", () => {
    const m = fn("navAccountHTML");
    expect(m).toContain('data-act="navacct-toggle" aria-haspopup="menu" aria-expanded="false" aria-controls="navacct-menu"');
    for (const w of ['"#/family", "sprout", "My Child’s Progress"', '"#/family/new", "sparkles", "New for Families"', '"#/family/account", "user-round", "My Account"']) expect(m).toContain(w);
    expect(m).toContain('data-act="portal-signout">\' + ic("log-out") + \' Sign out</button>');
    expect(html).toContain("+ navAccountHTML() : \"\")");
    expect(fn("navAccountOpen")).toContain("menu.hidden = !open;");
    expect(html).toContain('if (ev.key === "Escape"){ ev.preventDefault(); navAccountOpen(false, true); return; }');
    expect(html).not.toContain('data-act="portal-signout" aria-label="Sign out of the Family Portal" title="Sign out">');
  });
  it("Account has the grown-up's card with Sign out", () => {
    const a = fn("portalAccountHTML");
    expect(a).toContain("paccount__me");
    expect(a).toContain('data-act="portal-signout"');
  });
});

describe("after a sign-in", () => {
  it("goes back to the page the visitor came from before the server's default", () => {
    const ok = html.split('if (act === "newsletter-code"){')[1].split("\n  }\n")[0];
    expect(ok).toContain('navigate("#" + (authSafeNext(form.elements["next"] ? form.elements["next"].value : "") || authSafeNext(r.next) || "/family"));');
  });
});

describe("My Account's newsletter switch and the password line", () => {
  it("turns newsletter emails on or off with a switch, named by its heading", () => {
    const a = fn("portalAccountHTML");
    expect(a).toContain('class="pswitch" role="switch" aria-checked="\' + on + \'" aria-labelledby="acct-news-title" data-act="account-newsletter"');
    expect(a).not.toContain("Stop newsletter emails");
    expect(html).toContain('.pswitch[aria-checked="true"] .pswitch__knob{ transform:translateX(22px); }');
  });
  it("says there is no password to change", () => {
    expect(fn("portalAccountHTML")).toContain("There’s no password to change. Each time you sign in, we email you a 6-digit code.");
  });
});

describe("Your children, its own page (owner, 2027-01-01)", () => {
  it("lives at /family/children, behind the same sign-in and grown-up check", () => {
    expect(html).toContain('(seg[1] === "new" || seg[1] === "account" || seg[1] === "children")');
    expect(html).toContain('case "family-children":   return viewProgress("children");');
    expect(fn("portalOnRoute")).toContain('n === "family-children"');
    expect(fn("progressOnRoute")).toContain('"family-children"');
  });
  it("the report page no longer carries the children list; it links to the page", () => {
    const r = fn("progressReportOrEmpty");
    expect(r).toContain('if (mode === "children") return progressChildrenHTML();');
    expect(r).not.toContain("progressReportHTML() + progressChildrenHTML()");
    expect(r).toContain('href="#/family/children"');
  });
  it("every Add or change children link, and the Who's creating pencil, open it", () => {
    expect(html).not.toContain('<a href="#/newsletter/progress">Add or change children</a>');
    expect(html).toContain('<a href="#/family/children">Add or change children</a>');
    expect(html).toContain('navigate("/family/children");\n      progressShowEditForm();');
    expect(fn("portalAccountHTML")).toContain('<a href="#/family/children">');
  });
});

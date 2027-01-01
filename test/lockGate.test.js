// Compliance review 2026-12-31 (owner: "fix it"): a child who taps a locked game is asked to get a grown-up. The
// child never sees a sign-up form there; "I'm the grown-up" opens the Join box, whose grown-up check is the year
// the grown-up was born (replacing the times-table question most 2nd to 5th graders could answer). The year is
// checked in the browser, never sent, and an under-18 answer keeps the form closed for the rest of the page load.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];
const loadFn = (name, extra = "") => new Function(extra + "function " + name + "(" + fn(name) + "\n}\nreturn " + name + ";")();

describe("a locked game", () => {
  it("the poster says a grown-up can unlock it, with no Join or Sign in on it", () => {
    const poster = fn("membersPoster").split("const act = what === \"activity\"")[1];
    expect(poster).toContain('data-act="lock-open"');
    expect(poster).toContain("' A grown-up can unlock this</button>'");
    expect(poster).not.toContain("Join free to play");
  });
  it("asks the child to get a grown-up: no quiz and no form on the card", () => {
    const m = fn("lockModalHTML");
    expect(m).toContain("Ask a grown-up to unlock this ' + thing + '</h2>");
    expect(m).toContain('data-act="lock-grownup"');
    expect(m).toContain("Find another game</a>");
    expect(m).not.toContain("grownUpQuestion");
    expect(m).not.toContain("<form");
    expect(m).not.toContain("<input");
  });
  it("I'm the grown-up opens the Create account page for this game, with Sign in on it", () => {
    const go = html.split('"lock-grownup": () => {')[1].split("\n  },\n")[0];
    expect(go).toContain('const S = LockState, next = "/newsletter/" + encodeURIComponent(S.slug);');
    expect(go).toContain('navigate(authHref("join", next, S.game, S.what));');
    expect(fn("viewAuth")).toContain("Already have an account?");
  });
});

describe("the grown-up part of every sign-up form", () => {
  it("asks the year you were born, the tick box, and links to how we handle a child's information", () => {
    const a = fn("adultCheckHTML");
    expect(a).toContain("adultYearPickerHTML(id)");
    expect(fn("adultYearPickerHTML")).toContain('<input type="hidden" name="birthYear"');
    expect(a).toContain('name="adult" required');
    expect(a).toContain('href="#/privacy"');
    expect(a).toContain("Read how we handle your child");
  });
  it("sends the year with a new account, not with a sign-in (kept for the grown-up check since 2027-01-01)", () => {
    const send = html.split('if (act === "newsletter-submit"){')[1].split("\n  }\n")[0];
    const member = send.split("? { email: email, code: true")[1].split(": { email: email, consent: true")[0];
    expect(member).not.toMatch(/birthYear/);
    expect(send).toContain('birthYear: form.elements["birthYear"]');
  });
  const year = new Date().getFullYear();
  const form = (y, ticked = true) => ({ elements: { birthYear: { value: String(y) }, adult: { checked: ticked } } });
  it("lets a grown-up through, and asks for a real year", () => {
    const check = loadFn("adultCheckProblem", "let JOIN_UNDER_18 = false;\nfunction adultYearProblem(" + fn("adultYearProblem") + "\n}\n");
    expect(check(form(year - 35))).toBe("");
    expect(check(form("88")).msg).toMatch(/year you were born/);
    expect(check(form(year + 1)).msg).toMatch(/year you were born/);
    expect(check(form(year - 35, false)).msg).toMatch(/parent, guardian or educator/);
  });
  it("sends someone under 18 to a grown-up, and stays closed if they try an older year", () => {
    const check = loadFn("adultCheckProblem", "let JOIN_UNDER_18 = false;\nfunction adultYearProblem(" + fn("adultYearProblem") + "\n}\n");
    expect(check(form(year - 10)).msg).toBe("Ask a grown-up to do this part.");
    expect(check(form(year - 40)).msg).toBe("Ask a grown-up to do this part.");
  });
});

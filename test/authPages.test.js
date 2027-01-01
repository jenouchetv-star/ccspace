// Sign in and Create account pages (owner approved 2027-01-01, docs/superpowers/specs/2027-01-01-signin-join-pages-design.md):
// /signin and /join replace the Join / Welcome back pop-ups and the Family Portal's sign-in gate. They look like the admin
// sign-in over the blurred treehouse studio, and the sign-in page never says whether an email has an account (AF3).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];
const fnSrc = (name) => "function " + name + "(" + fn(name) + "\n}\n";
const loadFn = (name, extra = "") => new Function(extra + fnSrc(name) + "return " + name + ";")();

describe("the addresses", () => {
  it("parses /signin and /join as the auth route", () => {
    const route = fn("parseRoute");
    expect(route).toContain('if (seg[0] === "signin" || seg[0] === "join") return { name:"auth", params:{ mode: seg[0] }, query:query };');
  });
  it("keeps only a safe next", () => {
    const safe = loadFn("authSafeNext");
    expect(safe("/newsletter/gravity-four")).toBe("/newsletter/gravity-four");
    expect(safe("/family")).toBe("/family");
    expect(safe("/studio/art")).toBe("/studio/art");
    expect(safe("https://evil.example")).toBe("");
    expect(safe("/admin")).toBe("");
    expect(safe("//evil.example")).toBe("");
    expect(safe(undefined)).toBe("");
  });
  it("builds the page address with only safe, non-empty parts", () => {
    const href = loadFn("authHref", fnSrc("authSafeNext"));
    expect(href("signin")).toBe("#/signin");
    expect(href("join", "/newsletter/ribbon-road", "Ribbon Road", "game")).toBe("#/join?next=%2Fnewsletter%2Fribbon-road&for=Ribbon%20Road&what=game");
    expect(href("join", "/admin", "X")).toBe("#/join?for=X");
  });
  it("draws the pages bare and keeps them out of search", () => {
    const r = fn("render");
    expect(r).toContain('const bare = AppState.route.name === "card" || AppState.route.name === "auth";');
    expect(html).toContain("/^\\/(admin|newsletter|family|card|bizcards|preview|signin|join)(\\/|$|\\?)/");
  });
});

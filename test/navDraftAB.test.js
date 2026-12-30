// The site's navigation after the owner's UX review (2026-11-29): draft A (the phone bar and its tiled More sheet) and
// draft B (the desktop header with the kids' sections first and a For Grown-Ups tray that keeps every current page).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("draft A: the phone's bottom bar and More sheet", () => {
  it("the bar is Home, Games, Create, Books, More", () => {
    const labels = [...fn("bottomNav").matchAll(/label:"([^"]+)"/g)].map((m) => m[1]);
    expect(labels).toEqual(["Home", "Games", "Create", "Books"]);
    expect(fn("bottomNav")).toContain("<span>More</span>");
  });
  it("More opens a sheet of tiles above the bar, two even rows of three, without the bar's own sections", () => {
    expect(html).toContain('.nav__links .nav__link[data-sec="create"], .nav__links .nav__link[data-sec="stories"], .nav__links .nav__link[data-sec="play"]{ display:none; }');
    expect(html).not.toContain('.nav__links .nav__link[data-sec="watch"]{ grid-column:1 / -1;');   // owner: "make the tiles balanced"
    expect(html).toContain(".nav__links .nav__drawer-cta .btn, .nav__links .nav__drawer-cta .nav__drawer-signin{ flex:1 1 0; max-width:none; }");
    // the tiles match the Home page's tiles: cream card, ink outline (owner: match the branding)
    expect(html).toContain("border:var(--line); border-radius:var(--r-lg); background:var(--paper-card);");
    // shorter tiles, and the picture is plain: no colored square, outline or shadow, a little room under it (owner, 2026-11-29)
    expect(html).toContain("grid-column:span 2; margin:0; min-height:78px; padding:10px 6px 9px;");
    expect(html).toContain(".nav__links .nav__link-icon{ width:24px; height:24px; padding:0; border:0; border-radius:0; background:none;\n    color:var(--ink); box-shadow:none; transform:none; margin-bottom:4px; }");
    expect(html).not.toContain('.nav__links .nav__link[data-sec="watch"]{ --tile:');
    // the buttons under the tiles: no line above them, room below them (owner, 2026-11-29)
    expect(html).toContain(".nav__links .nav__drawer-cta{ grid-column:1 / -1; margin-top:6px; margin-bottom:12px; padding-top:0; border-top:0; }");
  });
  it("a tap on the dimmed page, or Escape, only closes the sheet", () => {
    expect(html).toContain('if (ev.target.closest && ev.target.closest("#nav-links, .bottom-nav")) return;');
    expect(html).toContain('if (ev.key === "Escape" && AppState.navOpen && PHONE_SHEET.matches){');
  });
});

describe("draft B: the desktop header", () => {
  it("the kids' sections come first, then For Grown-Ups", () => {
    /* Learning joins between Create and Chike & Friends (learning drafts, approved 2026-11-30) */
    expect(fn("navBar")).toContain('const ORDER = ["play", "stories", "watch", "create", "studio", "lessons", "characters", "grown-ups", "about", "shop"];');
  });
  it("the For Grown-Ups tray keeps every current page: the grown-ups' pages, the About pages and Shop", () => {
    const nav = fn("navBar");
    expect(nav).toContain('GROWNUP_NAV.filter(i => TOUCH.indexOf(i.sub) < 0 && !(adminSeesAll() && i.sub === "members")).map(trayLink)');
    expect(nav).toContain('ABOUT_NAV.filter(i => TOUCH.indexOf(i.sub) < 0).map(trayLink)');
    expect(nav).toContain('<p class="nav__tray-h">Get in touch</p>');   // Contact Us and Business Inquiries (owner)
    expect(nav).toContain('const TOUCH = ["contact", "business"];');
    expect(nav).toContain("shop.hash");
    expect(nav).not.toMatch(/Schools and libraries/);   // not ready yet (owner)
  });
  it("About and Shop stay as their own items on tablets and phones, and only leave the desktop row", () => {
    expect(html).toContain("body:not(.qu-panel-open) .nav__drawer-list .nav__link--drawer-only{ display:none; }");
    expect(html).not.toMatch(/@media \(max-width:1080px\)[^}]*nav__link--drawer-only/);
  });
});

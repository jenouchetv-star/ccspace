// The Family Portal as three pages with tabs (owner, 2027-01-01, draft docs/mockups/family-portal-split):
// My Child's Progress (/family), Exclusive content (/family/new) and Account (/family/account); the grown-up's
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
    for (const w of ["My Child’s Progress", "Exclusive content", "My Account"]) expect(t).toContain(w);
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
    for (const w of ['"#/family", "sprout", "My Child’s Progress"', '"#/family/new", "sparkles", "Exclusive content"', '"#/family/account", "user-round", "My Account"']) expect(m).toContain(w);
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
  it("the report's Add or change children link, and the Who's creating pencil, open it", () => {
    expect(html).not.toContain('<a href="#/newsletter/progress">Add or change children</a>');
    expect(html).toContain(`<a href="#/family/children">' + ic("users-round") + ' Add or change children</a>`);
    expect(html).toContain('navigate("/family/children");\n      progressShowEditForm();');
    expect(fn("portalAccountHTML")).toContain('<a href="#/family/children">');
  });
});

describe("Add a child and Edit, in a pop-up on My Child's Progress (owner, 2027-01-01)", () => {
  const kids = fn("portalKidsHTML");
  it("Add a child (was Add or change children) opens the pop-up, and hides at 3 children", () => {
    expect(kids).not.toContain("Add or change children");
    expect(kids).toContain('S.children.length < PROGRESS_MAX_CHILDREN ? \'<button type="button" class="linkbtn pkids__add" data-act="progress-modal" data-id="">');
    expect(kids).toContain("' Add a child</button>'");
  });
  it("each child card has a pencil that opens Edit <name>", () => {
    expect(kids).toContain('class="pkid__edit" data-act="progress-modal" data-id="\' + E(c.id) + \'" aria-label="Edit \' + name + \'"');
    expect(html).toContain('"progress-modal": (el) => progressModalOpen(el.getAttribute("data-id") || "", el),');
    expect(fn("progressModalHTML")).toContain('const title = kid ? "Edit " + kid.name : "Add a child";');
  });
  it("asks the grown-up check first, inside the pop-up", () => {
    expect(fn("progressModalHTML")).toContain("ProgressState.grownUpOk ? '<div id=\"your-children\" class=\"prmodal\">' + progressChildrenHTML(id) + '</div>' : progressCheckHTML(true)");
    expect(fn("progressCheckHTML")).toContain('data-act="close-modal">Cancel</button>');
    expect(fn("progressCheckAnswer")).toContain("rerender(); progressModalRefresh();");
  });
  it("uses the same child form, and closes after a save with no corner toast", () => {
    const save = fn("progressSaveChild");
    expect(save).toContain("if (fromModal){ S.modalFor = null; closeModal(); }");
    expect(save).toContain('const pen = id ? pens.find(b => b.getAttribute("data-id") === id) : pens[pens.length - 1];');
    expect(save).not.toContain("toast(");
    expect(fn("progressChildrenHTML")).toContain("if (only !== undefined){");
  });
});

describe("the Exclusive content tab shows how many there are (owner, 2027-01-01)", () => {
  it("counts the family's posts plus the lessons, like All", () => {
    expect(fn("portalExclusiveCount")).toContain("return posts ? posts.length + portalLessonItems().length : 0;");
    expect(html).toContain('(key === "new" && n ? \'<span class="ptab__n"><span class="sr-only">, </span>\' + n + \'<span class="sr-only"> items</span></span>\' : "")');
  });
});

describe("the grown-up's birth year (owner, 2027-01-01)", () => {
  it("is sent with Create account and kept in the portal state", () => {
    expect(html).toContain('birthYear: form.elements["birthYear"] ? String(form.elements["birthYear"].value || "").trim() : "" });');
    expect(fn("portalUnlock")).toContain("P.birthYear = Number(r.birthYear) || 0;");
    expect(html).toContain("newsletter: r.newsletter, birthYear: r.birthYear }");
  });
  it("shares one 18-to-110 rule between Create account and My Account", () => {
    const rule = new Function("function adultYearProblem(" + fn("adultYearProblem") + "\n}\nreturn adultYearProblem;")();
    const now = new Date().getFullYear();
    expect(rule("1988")).toBe("");
    expect(rule(String(now - 10))).toBe("young");
    expect(rule("19x8")).toBe("bad");
    expect(rule(String(now - 120))).toBe("bad");
    expect(fn("adultCheckProblem")).toContain("adultYearProblem(box.value)");
  });
  it("My Account shows it with Change, or asks to add it, and saves through birth_year", () => {
    const y = fn("portalYearHTML");
    expect(y).toContain('data-act="account-year-edit"');
    expect(y).toContain("'Add the year you were born for the grown-up check.'");
    expect(y).toContain('data-act="account-year" novalidate');
    expect(fn("portalAccountHTML")).toContain("portalYearHTML()");
    expect(html).toContain('portalCall("birth_year", { session: P.session || portalSavedSession(), birthYear: v })');
  });
  it("the grown-up check asks the year about one time in three, only when the account has one; a wrong year gets a times table", () => {
    expect(html).toContain("const GROWNUP_YEAR_CHANCE = 1 / 3;");
    expect(fn("progressNewCheck")).toContain("PortalState.birthYear && Math.random() < GROWNUP_YEAR_CHANCE ? { year: true } : grownUpQuestion(Math.random)");
    expect(fn("progressCheckHTML")).toContain("What year were you born?");
    expect(fn("progressCheckAnswer")).toContain("S.check.year ? n === PortalState.birthYear : n === S.check.answer");
    expect(html).toContain('if (act === "progress-check-year") return progressCheckAnswer(');
  });
  it("the Privacy Policy says the year is kept and can be changed", () => {
    expect(html).toContain("we keep the year with the account so the grown-up check before a child's report can ask for it, and the grown-up can change it in My Account");
  });
});

describe("Create account's year picker (owner, 2027-01-01: pick, don't type)", () => {
  it("offers decades, then the years of that decade, only for grown-ups 18 to 100", () => {
    const pick = fn("adultYearPickerHTML");
    expect(pick).toContain("top = now - 18, low = now - 100");
    expect(pick).toContain('data-act="yrpick-decade"');
    expect(pick).toContain('data-act="yrpick-year"');
    expect(pick).toContain("if (y < low || y > top) continue;");
    expect(pick).not.toContain('type="text"');
  });
  it("a tap fills the hidden year and says it; an empty pick points at the decades", () => {
    const tap = fn("adultYearPick");
    expect(tap).toContain('box.querySelector(\'input[name="birthYear"]\').value = y;');
    expect(tap).toContain('"You picked " + y + "."');
    expect(fn("adultCheckProblem")).toContain('"Pick the year you were born."');
  });
});

describe("Exclusive content (owner, 2027-01-01)", () => {
  it("is the tab's, the menu's and the heading's name", () => {
    expect(fn("portalTabsHTML")).toContain('"sparkles", "Exclusive content", "Exclusive")');
    expect(fn("navAccountHTML")).toContain('"sparkles", "Exclusive content", here === "family-new")');
    expect(html).toContain('label:"Posts title", fb:"Exclusive content" }');
  });
  it("shows AI lessons as Lessons, with every lesson from the Lessons page under it", () => {
    expect(html).toContain('const PORTAL_CAT_LABEL = { "AI lessons": "Lessons" };');
    expect(fn("portalLessonItems")).toContain("LESSONS.filter(lessonShown)");
    expect(fn("portalLessonCard")).toContain(`'<a class="card pcard" href="#/lessons/' + E(l.subject) + '/' + E(l.id) + '">'`);
    const v = fn("viewNewsletter");
    expect(v).toContain("const list = posts.concat(portalLessonItems());");
    expect(v).toContain("E(portalCatLabel(c))");
    expect(v).toContain("e.lesson ? portalLessonCard(e.lesson) : portalCard(e)");
  });
  it("keeps Videos posts for an admin only: not listed, counted or opened for a family", () => {
    expect(html).toContain('const PORTAL_ADMIN_ONLY_CATS = ["Videos"];');
    expect(fn("viewNewsletter")).toContain("portalFamilyEntries(PortalState.entries)");
    expect(html).toContain('(!portalIsAdmin() && PORTAL_ADMIN_ONLY_CATS.indexOf(e.category) >= 0)) return notFound("entry");');
  });
});

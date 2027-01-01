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

describe("the page", () => {
  it("the sign-in page has the approved words and no account-revealing line", () => {
    const v = fn("viewAuth");
    for (const s of ["Sign in to your family account.", "We’ll email a 6-digit code to the grown-up on the account. There’s no password.",
      " Send my code", "Back to the site", "New here?", "Check your email.", " has a family account, we just sent it a 6-digit code. It works for 15 minutes.",
      "Use a different email", "Send a new code", "No code after a few minutes? That email may not have an account yet."])
      expect(v).toContain(s);
    expect(v).not.toContain("no family account with that email");
  });
  it("the join page has the approved words and the grown-up part", () => {
    const v = fn("viewAuth");
    for (const s of ["Create a free family account.",
      'adultCheckHTML("au-adult")', 'heardFromHTML("au-heard")', " Create my account", "Already have an account?",
      "One last step.", " Finish and open my account", "It works for 24 hours.",
      "No ads, and we never sell anyone’s information. You can stop emails or delete the account yourself from the Family Portal."])
      expect(v).toContain(s);
  });
  it("starts at the email step when the page is new or reloaded", () => {
    expect(fn("viewAuth")).toContain('if (AuthPage.mode !== mode) Object.assign(AuthPage, { mode: mode, step: "email", email: "" });');
  });
  it("uses the treehouse picture, blurred, and no characters", () => {
    expect(html).toContain('.auth::before{ content:""; position:fixed; inset:-24px; z-index:-1; background:url("assets/hero/creative-lab-2.webp") center/cover no-repeat; filter:blur(7px); }');
    expect(fn("viewAuth")).not.toMatch(/assets\/(characters|home\/join-crew|team)/);
  });
});

describe("/join is the app's page now", () => {
  it("the old standalone join file is gone; an old room link still reaches the player page", () => {
    expect(() => readFileSync(new URL("../join/index.html", import.meta.url))).toThrow();
    expect(html).toContain('if (/^\\/join\\/?$/.test(location.pathname.slice(SITE_BASE.length - 1)) && /[?&]room=/.test(location.search)){ location.replace("/games/matching-suits-player.html" + location.search); return; }');
  });
  it("the link router and the service worker treat /join as a site page", () => {
    expect(html).toContain("!/^\\/(tv|play\\/controller|ar|pricing)(\\/|$)/.test(link.pathname.slice(SITE_BASE.length - 1))");
    const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
    expect(sw).toContain("/^\\/(tv|play\\/controller|ar|kiosk)(\\/|$)/.test(url.pathname)");
  });
  it("an old /?join=1 link opens the join page", () => {
    expect(html).toContain('if (!portalHasAccess()) navigate(authHref("join"));');
  });
});

describe("the page's details", () => {
  it("no Chike corner avatar on the grown-up pages", () => {
    expect(fn("renderTourRoot")).toContain('if (AppState.route.name === "admin" || AppState.route.name === "card" || AppState.route.name === "auth"){');
  });
  it("fields in the approved order: email, year, how did you hear, the tick boxes", () => {
    expect(html).toContain(".auth .auth__form > .admin-field{ order:1; } .auth .adultyear{ order:2; } .auth .heard{ order:3; } .auth .adultcheck{ order:4; } .auth .adultprivacy{ order:5; } .auth .auth__row{ order:6; } .auth .auth__hint{ order:7; }");
  });
});

describe("the logo", () => {
  it("the top of the page is the site logo, not a text wordmark (owner, 2027-01-01)", () => {
    const v = fn("viewAuth");
    expect(v).toContain('<a class="auth__logo" href="#/" aria-label="Chike’s Creative Space home"><img src="assets/brand/logo.webp" alt="Chike’s Creative Space" width="603" height="320"></a>');
    expect(v).not.toContain("FAMILY ACCOUNT");
    expect(v).not.toContain("admin-eyebrow");   // no small label above the headings (owner, 2027-01-01)
    expect(v).not.toContain("One account for the whole family.");
  });
});

describe("the forms move the page, not pop-ups", () => {
  const submit = html.split('if (act === "newsletter-submit"){')[1].split("\n  }\n")[0];
  const code = html.split('if (act === "newsletter-code"){')[1].split("\n  }\n")[0];
  it("a page form moves to its code step, even when the email has no account", () => {
    expect(submit).toContain('if (form.hasAttribute("data-auth")){ authSetStep(form.getAttribute("data-auth"), "code", email); return; }');
    expect(submit).not.toContain("mailingListModal(");
    expect(submit).not.toContain("newsletterCodeHTML(");
    expect(submit).not.toContain("There’s no family account with that email yet");
  });
  it("an inline join form continues on the join page", () => {
    expect(submit).toContain('Object.assign(AuthPage, { mode: "join", step: "code", email: email });');
    expect(submit).toContain('navigate(authHref("join", back));');
  });
  it("the right code opens next, else the Family Portal", () => {
    expect(code).toContain("portalSaveSession(r.session);");
    expect(code).not.toContain("closeModal();");
    expect(code).toContain('|| "/family"));');
  });
  it("a child stopped by the year check stays stopped after Use a different email", () => {
    expect(html.split('"auth-reset":')[1].split("\n")[0]).not.toContain("JOIN_UNDER_18");
    expect(fn("adultCheckProblem")).toContain("if (JOIN_UNDER_18) return");
  });
  it("Send a new code and Back to the site", () => {
    const resend = html.split('"auth-resend": async () => {')[1].split("\n  },\n")[0];
    expect(resend).toContain('portalCall("request", join');
    expect(resend).toContain("await joinTurnstile(");
    expect(html).toContain('"auth-back": () => { if (history.length > 1) history.back(); else navigate("#/"); },');
  });
});

describe("every way in goes to the pages", () => {
  it("Join and Sign in buttons open the pages", () => {
    const open = html.split('"open-mailing-list": (el) => {')[1].split("\n  },\n")[0];
    expect(open).toContain('if (next && portalIsAdmin()){ navigate("#" + next); return; }');
    expect(open).toContain('navigate(authHref(member ? "signin" : "join", next, game, el && el.getAttribute("data-what")));');
    expect(open).not.toContain("openModal(");
  });
  it("the locked-game grown-up goes to the join page for that game", () => {
    const go = html.split('"lock-grownup": () => {')[1].split("\n  },\n")[0];
    expect(go).toContain('navigate(authHref("join", next, S.game, S.what));');
  });
  it("nothing opens the old pop-ups any more", () => {
    expect(html).not.toContain('ACTIONS["open-mailing-list"](null)');
  });
  it("someone already signed in skips the pages", () => {
    expect(fn("viewAuth")).toContain("if (portalIsSubscriber()){");
  });
  it("the Family Portal sends a signed-out visitor to /signin, keeping the emailed-link screens", () => {
    expect(fn("portalSync")).toContain('Router.swap(authHref("signin", ');
    const g = fn("portalGateHTML");
    expect(g).toContain("One last tap");
    expect(g).not.toContain('data-act="portal-submit"');
    expect(g).not.toContain('data-act="portal-code"');
  });
});

describe("the redirects don't trap the Back button", () => {
  it("Router.swap replaces the address instead of adding one", () => {
    const sw = html.split("  swap(target){")[1].split("\n  },\n")[0];
    expect(sw).toContain('history.replaceState({}, "", url);');
    expect(sw).toContain("location.replace(");
  });
  it("the Family Portal and a signed-in visit use it, after the current drawing", () => {
    expect(fn("portalSync")).toContain('setTimeout(() => Router.swap(authHref("signin", "/" + path)), 0);');
    expect(fn("portalSync")).toContain('if (PortalState.phase !== "locked"){');   // only once the portal knows nobody is signed in
    expect(fn("viewAuth")).toContain('setTimeout(() => Router.swap("#" + (next || "/family")), 0);');
  });
});

describe("the card's foot", () => {
  it("links to the Terms and the Privacy Policy at the bottom of the card; no separate child-information line (owner, 2027-01-01)", () => {
    const v = fn("viewAuth");
    expect(v).toContain(`'<p class="auth__legal"><a href="#/terms">Terms and Conditions</a><a href="#/privacy">Privacy Policy</a></p>'`);
    expect(html).toContain(".auth .adultprivacy{ display:none; }");
    expect(v).not.toContain("Your account starts once you type it in.");   // removed under Create my account (owner, 2027-01-01)
  });
});

describe("the final review's fixes (2027-01-01)", () => {
  it("forgets the email and the code step once a code works, and when someone signs out (shared devices)", () => {
    expect(html).toContain('function authPageReset(){ Object.assign(AuthPage, { mode: "", step: "email", email: "" }); }');
    expect(fn("portalSignOut")).toContain("authPageReset();");
    expect(fn("artCloudForget")).toContain("authPageReset();");
    const ok = html.split('if (act === "newsletter-code"){')[1].split("\n  }\n")[0];
    expect(ok).toContain("authPageReset();");
  });
  it("says an emailed link's problem once, then forgets it", () => {
    expect(fn("portalSync")).toContain('if (m && m.title) toast(m.title + (m.text ? " " + m.text : ""), m.tone === "assertive" ? "bad" : "");\n    g.state = "idle";');
  });
});

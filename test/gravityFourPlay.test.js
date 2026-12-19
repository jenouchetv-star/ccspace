// Chike's Gravity 4 is on the Play page, but only subscribers can play it: the card has a lock, and its page
// sends everyone to the game's Subscriber's Portal entry, where the portal's own gate signs people up (email,
// consent, confirm link) before the game's code is ever handed out. The code never becomes a site file.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sql = readFileSync(new URL("../supabase/gravity-four-play.sql", import.meta.url), "utf8");
const fn = (name) => index.split("function " + name + "(")[1].split("\n}\n")[0];

describe("Gravity 4 on the Play page", () => {
  it("is a games row of its own kind, pointing at the portal entry, with no game file", () => {
    const seed = index.split('G({ id:"game-gravity-four"')[1].split("}),")[0];
    expect(seed).toContain('kind:"members"');
    expect(seed).toContain('portalSlug:"chikes-gravity-four"');
    expect(seed).toContain('path:""');
    expect(seed).toContain("interactive:true");
    expect(sql).toContain("insert into games (id, data) values ('game-gravity-four'");
    expect(sql).toContain('"kind":"members","portalSlug":"chikes-gravity-four","path":""');
    const statements = sql.split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(statements).not.toMatch(/portal_game_files|gameHtml|<html/i); // the code stays in the locked table
  });
  it("shows a Free account lock on its card", () => {
    expect(fn("gameCard")).toContain('g.kind === "members" ? \'<span class="chip chip--members">\' + ic("lock") + \' Free account</span>\'');
    /* New sits right beside Free account, in one badge row (owner, 2026-12-19) */
    expect(fn("gameCard")).toContain("cardBadges(");
    expect(index).toContain(".card__badges{");
    expect(index).toContain(".chip--members{");
  });
  it("never plays the game on its own page: a subscriber goes to the portal entry", () => {
    const p = fn("membersPoster");
    expect(p).toContain('const to = "#/newsletter/" + slug;');
    expect(p).toContain("portalHasAccess()");
    expect(p).not.toContain("open-game");
    expect(p).not.toContain("srcdoc");
    expect(fn("viewGame")).toContain('if (g.kind === "members"){');
  });
  it("sits its buttons low on the picture, under Chike's face, side by side (stacked on a phone, on a taller picture)", () => {
    expect(fn("membersPoster")).toContain('<div class="gameposter gameposter--low"');
    expect(index).toContain(".gameposter--low{ place-items:end center; }");
    expect(index).toContain(".gameposter--low{ aspect-ratio:4/3; }");
  });
  it("a child sees A grown-up can unlock this; the Join box opens only after the grown-up check (draft D, 2026-11-29)", () => {
    const p = fn("membersPoster");
    expect(p).toContain('data-act="lock-open" data-slug="\' + E(g.portalSlug || "") + \'" data-game="\' + E(g.title) + \'"\' + w + \'>\'');
    const pick = index.replace(/\r\n/g, "\n").split('"lock-pick": (el) => {')[1].split("\n  },\n")[0];
    expect(pick).toContain('openModal(mailingListModal(next, S.game, false, S.what), null, "modal--narrow");');
  });
  it("opens the Join modal in the matching words: Play Chike's Gravity 4 to join, Welcome back! to get a code", () => {
    const modal = fn("mailingListModal");
    expect(modal).toContain("const play = back && game ? String(game) : \"\";");
    expect(modal).toContain("const back2 = !!member;");
    expect(modal).toContain("? '<h3 style=\"margin:.2em 0 .3em;font-size:1.6rem\">' + (book ? 'This book comes with a free family account' : lesson ? 'This AI lesson comes with a free family account' : 'Create a free family account') + '</h3>'");
    expect(modal).not.toContain(">Play ' + nameHTML(play)");
    expect(modal).toContain("(book ? 'Create a free family account to read it, along with every AI lesson.' : lesson ? 'Create a free family account to see it, and every AI lesson.' : activity ? 'Create a free family account to try it.' : 'Create a free family account to play.') + ' We’ll email you a 6-digit code to confirm. '");
    expect(modal).toContain(">Welcome back!</h3>");
    expect(modal).toContain("Enter the grown-up email you used to sign up on your free family account. We’ll send a 6-digit code to ");
    expect(modal).toContain("(play ? (lesson ? 'open ' : activity ? 'try ' : 'play ') + nameHTML(play) + '.' : 'sign in to the Family Portal.')");
    // an AI lesson from the Create page is opened, not played
    expect(modal).toContain("const lesson = !!play && (what === \"lesson\" || book || /^AI Lesson\\b/i.test(play));");
    expect(modal).toContain("(back2 ? ' Send my code' : ' Join free')");
    expect(modal).toContain("(play ? '<input type=\"hidden\" name=\"code\" value=\"1\"><input type=\"hidden\" name=\"game\" value=\"' + E(play) + '\">' : \"\")");   // both ask for a code
    expect(modal).toContain('assets/home/join-crew.webp" alt="Chike and his seven friends making things together in their treehouse workshop"');              // the whole crew, for a game
    expect(index).toContain('game || member ? "modal--narrow" : ""');          // and a smaller box
    expect(index).toContain(".modal--narrow{ width:min(520px,100%); }");
    expect(modal).toContain('(back2 ? "" : heardFromHTML("ml-heard") + adultCheckHTML("ml-adult"))');   // the tick box is for joining, not for "Welcome back"
    expect(modal).toContain('(back2 ? \'<input type="hidden" name="member" value="1">\' : "")');
    expect(index).toContain('openModal(mailingListModal(el && el.getAttribute("data-next"), game, member, el && el.getAttribute("data-what")), null, game || member ? "modal--narrow" : "");');
  });
  it("brings people back to the game after they confirm their email", () => {
    const modal = fn("mailingListModal");
    expect(modal).toContain('<input type="hidden" name="next" value="');
    expect(modal).toContain("/^\\/newsletter(\\/[a-z0-9][a-z0-9-]{0,80})?$/i");   // the same rule the portal function uses
    const send = index.split('if (act === "newsletter-submit"){')[1].split("\n  }\n")[0];
    expect(send).toContain('next: back || "/newsletter"');
    expect(index).toContain('const next = "/newsletter/" + encodeURIComponent(S.slug)');   // the game's own page, after the grown-up check (draft D)
    expect(fn("portalNextPath")).toContain('"/newsletter/" + encodeURIComponent(r.params.id)');
  });
  it("can be set up from the admin games form, which insists on the portal game", () => {
    expect(index).toContain('{value:"members",label:"Free account (plays in the Family Portal)"}');
    expect(index).toContain('{ key:"portalSlug", label:"Family Portal game", type:"select"');
    expect(index).toContain('if (r.kind === "members" && isBlank(r.portalSlug)) err("portalSlug"');
  });
  it("has a cover and a small copy for the card, and stays out of the sitemap like the rest of the members' content", () => {
    expect(existsSync(new URL("../assets/games/gravity-four.jpg", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../assets/games/gravity-four-thumb.jpg", import.meta.url))).toBe(true);
    expect(readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8")).not.toContain("gravity-four");
    const gen = readFileSync(new URL("../supabase/generate-sitemap.mjs", import.meta.url), "utf8");
    expect(gen).toContain('skip: r => r.kind === "members"');               // the hourly sitemap job leaves it out too
    expect(gen).toContain("!(d.skip && d.skip(r))");
  });
});

describe("Pathbuilder's How to play", () => {
  it("no longer says players take turns", () => {
    const seed = index.split('G({ id:"game-pathbuilder"')[1].split("}),")[0];
    expect(seed).not.toContain("take turns");
    expect(seed).not.toContain("Randomize my deck");
    expect(seed).toContain("You both build at the same time");
    expect(sql).toContain("where id = 'game-pathbuilder'");
  });
});

describe("the code box after Send my link", () => {
  it("asks for the 6-digit code from the email, the same box for subscribers and newcomers", () => {
    const box = fn("newsletterCodeHTML");
    expect(box).toContain("We sent a 6-digit code to");
    expect(box).toContain('autocomplete="one-time-code"');
    expect(box).toContain('data-act="newsletter-code"');
    expect(box).toContain("Verify and play");
    const send = index.split('if (act === "newsletter-submit"){')[1].split("\n  }\n")[0];
    expect(send).toContain("code: true");
    expect(send).toContain('openModal(newsletterCodeHTML(email, game, member && !!back, member, back), null, "modal--narrow");');
  });
  it("checks the code with the portal, keeps the session, and opens the game", () => {
    const check = index.split('if (act === "newsletter-code"){')[1].split("\n  }\n")[0];
    expect(check).toContain('portalCall("verify_code", { email: email, code: code })');
    expect(check).toContain("portalSaveSession(r.session);");
    expect(check).toContain('navigate("#" + (r.next || "/newsletter"));');
    expect(index).toContain("too_many_tries:");
  });
  it("adds the wrong-guess counter to the tokens table, in the standalone file and for a fresh project", () => {
    const line = "alter table portal_tokens add column if not exists tries int not null default 0;";
    for (const f of ["portal-codes.sql", "newsletter-portal.sql", "migration.sql"]) {
      expect(readFileSync(new URL("../supabase/" + f, import.meta.url), "utf8")).toContain(line);
    }
  });
});

describe("Welcome back (Already joined? Sign in)", () => {
  it("is offered under every Join form: the nav box, the footer and the Articles box", () => {
    // in the Join box: the Join free button first, then "Already joined? Sign in" as a plain text link, and no Cancel (the ✕ closes it)
    const modal = fn("mailingListModal");
    expect(modal).toContain(`+ '<div class="modal__foot modal__foot--join">'\n    + '<button type="submit" class="btn btn--cyan joinbox__submit">' + ic("mail") + (back2 ? ' Send my code' : ' Join free') + '</button>'`);
    expect(modal).toContain(`'<p class="join-signin"><b>Already have an account?</b> <button type="button" class="join-signin__link" data-act="open-mailing-list" data-member'`);
    expect(modal).not.toContain(">Cancel</button>");
    expect(index).toContain(".join-signin__link{ font:inherit; font-weight:800; color:var(--cyan); background:none; border:0;");
    expect(index.split('signInLinkHTML("", ""').length - 1).toBe(2);   // the footer, and the Articles box (laid out beside its form)
    expect(fn("signInLinkHTML")).toContain("Already have an account?</b>");
  });
  const send = index.split('if (act === "newsletter-submit"){')[1].split("\n  }\n")[0];
  it("does not ask a subscriber to tick the grown-up box again", () => {
    expect(send).toContain('if (!member && (!adult || !adult.checked))');
  });
  it("asks only for a code, with no consent, so nobody new is ever added from it", () => {
    expect(send).toContain("? { email: email, code: true, next: back || \"/newsletter\" }");
  });
  it("turns into the Join version, email filled in, for an address that is not on the list", () => {
    expect(send).toContain('if (member && sent.status === "needs_consent"){');
    expect(send).toContain('openModal(mailingListModal(back, game, false), null, "modal--narrow");');
    expect(send).toContain("There’s no family account with that email yet.");
  });
});

describe("the AI lessons on the Create page", () => {
  const sql = readFileSync(new URL("../supabase/ai-lessons-create.sql", import.meta.url), "utf8");
  it("are activities rows of their own kind, each pointing at its Subscriber's Portal lesson", () => {
    expect(sql).toContain("'kind', 'members', 'portalSlug', 'chikes-gravity-four'");
    expect(sql).toContain("'kind', 'members', 'portalSlug', 'how-to-build-your-own-3d-computer'");
    expect(sql).toContain("'type', 'ai', 'access', 'members'");
    expect(index).toContain('{ id:"ai",        label:"AI Lesson",  icon:"bot"');
    expect(index).toContain('{id:"members",label:"Free account"}');
  });
  it("are back on Create's Digital Activities (owner, 2026-12-19), and the finder, home page, related activities and collections still leave them out", () => {
    expect(fn("publishedActivities")).toContain('a.status === "published" && a.kind !== "members"');
    expect(fn("createActivities")).toContain('a.status === "published"');
    /* owner, 2026-12-19: "move these to the digital activities page": Create lists every published activity again */
    expect(fn("createListActivities")).toContain("return createActivities();");
    expect(index).toContain('const COMPUTER_TYPES = ["ai", "computer"];');
    expect(fn("viewCreate")).toContain("let list = createListActivities();");
    expect(fn("createFilterMatches")).toContain("return createListActivities().filter(");
    expect(index).not.toContain("function aiLessons(");
  });
  it("have a lock on the card, and a click opens the join notice (or the lesson, for a subscriber), never an activity page", () => {
    expect(fn("activityCard")).toContain('if (a.kind === "members") return membersActivityCard(a);');
    const card = fn("membersActivityCard");
    expect(card).toContain("' Free account</span>'");
    expect(card).toContain(`'data-act="open-mailing-list" data-next="/newsletter/' + E(slug) + '" data-game="' + E(a.title) + '"' + (game ? ' data-what="activity"' : ' data-what="lesson"')`);
    expect(card).toContain(`'data-act="go" data-hash="#/newsletter/' + E(slug) + '"'`);
    expect(card).not.toContain("#/activity/");
    expect(fn("viewActivity")).toContain('membersPoster({ title: a.title, portalSlug: a.portalSlug, cover: a.image, p1: typeMeta(a.type).p1, p2: typeMeta(a.type).p2 }, a.type === "computer" ? "activity" : "lesson")');
  });
  it("stay out of the sitemap and need only a card's fields in the editor", () => {
    const gen = readFileSync(new URL("../supabase/generate-sitemap.mjs", import.meta.url), "utf8");
    expect(gen).toContain('{ table: "activities",  path: r => "/activity/" + r.id, skip: r => r.kind === "members" }');
    expect(index).toContain('if (col === "activities" && r.kind === "members"){');
    expect(index).toContain('{ key:"portalSlug", label:"Family Portal lesson", type:"select"');
  });
});

describe("compact cards on Watch, Read and Create", () => {
  it("use the Play page's compact card, three to a row (two on a tablet, one on a phone)", () => {
    expect(index).toContain(".grid--compact{ gap:clamp(14px,1.8vw,22px); grid-template-columns:repeat(3,minmax(0,1fr)); }");
    expect(index).toContain("@media (max-width:940px){ .grid--compact{ grid-template-columns:repeat(2,minmax(0,1fr)); } }");
    expect(index).toContain(".grid--compact .card__media, .grid--compact .ep__thumb{ aspect-ratio:16/9; }");
    expect(index).toContain("-webkit-line-clamp:2;");
    expect(index).toContain(`'<div class="grid ep-grid grid--compact">' + pageEps.map(v => episodeRow(v))`);
    // books add grid--books, which shows the whole description (test/bookCards.test.js)
    expect(fn("viewStories")).toContain('<div class="grid g-3 grid--compact grid--books">');
    expect(fn("viewCreate")).toContain('<div class="grid g-3 grid--compact">');
  });
});

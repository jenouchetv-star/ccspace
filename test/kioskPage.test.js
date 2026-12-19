// The kiosk page on restaurant tablets (kiosk/index.html; owner, 2026-12-17). Its logic is tested in kioskLib.test.js;
// this pins what the page itself promises: a patron's email is never kept, games run sealed, books open in the
// reader's kiosk mode, family-account items show the sheet, the idle reset clears everything, and the site's words
// and look.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const page = read("kiosk/index.html");
const script = page.slice(page.indexOf("<script>"));
const reader = read("books/reader.html");
const fnBody = (name) => {
  const i = script.indexOf("function " + name + "(");
  expect(i, name).toBeGreaterThan(-1);
  let depth = 0, j = script.indexOf("{", i);
  for (let k = j; k < script.length; k++){ if (script[k] === "{") depth++; else if (script[k] === "}" && --depth === 0) return script.slice(i, k + 1); }
  return "";
};

describe("a patron's email", () => {
  it("email field never keeps an address", () => {
    const input = page.match(/<input[^>]*id="mailInput"[^>]*>/)[0];
    for (const a of ['type="email"', 'autocomplete="off"', 'autocapitalize="off"', 'spellcheck="false"']) expect(input).toContain(a);
    expect(page).not.toMatch(/<form\b/i);
    expect(fnBody("clearMail")).toMatch(/var input = \$\("mailInput"\);\s*input\.value = "";/);
    expect(fnBody("clearMail")).toMatch(/\.name = "m" \+ Math\.random\(\)/);
    expect(fnBody("openMail")).toContain("clearMail()");
    expect(fnBody("closeMail")).toContain("clearMail()");
    expect(fnBody("resetKiosk")).toContain("closeMail()");
    expect(fnBody("sendMail")).toContain("clearMail()");
  });
  it("is never saved on the tablet", () => {
    expect(script).not.toMatch(/localStorage\.setItem|sessionStorage|document\.cookie\s*=/);
  });
  it("can't be sent twice by two quick taps", () => {
    const send = fnBody("sendMail");
    expect(send).toMatch(/if \(sending( \|\| !mailFor)?\) return;/);
    expect(send).toMatch(/\$\("mailSend"\)\.disabled = true/);
  });
});

describe("opening things", () => {
  it("runs a free game sealed, with its own folder as the base, and never reads family-account game code", () => {
    expect(script).toContain('setAttribute("sandbox", "allow-scripts allow-popups")');
    expect(fnBody("playGame")).toContain("KioskLib.withBase(");
    expect(fnBody("playGame")).toContain(".srcdoc = ");
    expect(page).not.toContain("portal_game_files");
    expect(page).not.toMatch(/allow-top-navigation/);
  });
  it("keeps a game's saves in memory only, cleared at every reset", () => {
    expect(script).toMatch(/var saves = new Map\(\)/);
    expect(fnBody("resetKiosk")).toContain("saves.clear()");
  });
  it("opens a book in the reader's kiosk mode", () => {
    expect(fnBody("readBook")).toContain("KioskLib.readerUrl(");
    // touches inside the reader count as someone being there (review finding 2): it's this site's page, so listen to it
    for (const w of ['f.addEventListener("load"', '"pointerdown"', "f.contentDocument.addEventListener(t, touch"]) expect(fnBody("readBook")).toContain(w);
    expect(fnBody("readBook")).toContain('"allow-scripts allow-same-origin"');
  });
  it("shows the family-account sheet for a locked game or book, with its QR code", () => {
    const open = fnBody("openItem");
    expect(open).toMatch(/if \(!item\.free\) return openSheet\(item\)/);
    expect(fnBody("openSheet")).toContain("KioskLib.qrLink(");
  });
  it("opens Send me this game inside the same pop-up, with a Back button to the game (owner, 2026-12-18)", () => {
    expect(page).toMatch(/<button class="btn btn--plain mail__back" id="mailBack" type="button" hidden>[\s\S]*?Back<\/button>/);
    const open = fnBody("openMail");
    expect(open).toMatch(/var inSheet = !!item;/);
    expect(open).toMatch(/if \(inSheet\)\{ \$\("sheetDlg"\)\.appendChild\(body\); \$\("lockView"\)\.hidden = true; \}/);
    expect(open).toMatch(/\$\("mailBack"\)\.hidden = !inSheet;/);
    const close = fnBody("closeMail");
    expect(close).toMatch(/\$\("mailDlg"\)\.appendChild\(\$\("mailBody"\)\)/);
    expect(close).toMatch(/\$\("lockView"\)\.hidden = false;/);
    expect(script).toContain('$("mailBack").addEventListener("click", closeMail);');
    expect(fnBody("closeSheet")).toContain("if (mailFor) closeMail();");
    expect(script).not.toMatch(/!\$\("mail"\)\.hidden/);   /* "is the email form open" is mailFor now, wherever the form sits */
  });
  it("counts a play when a free game or book opens", () => {
    expect(fnBody("openItem")).toMatch(/kind: "play", type: item\.kind, item: item\.id/);
  });
  it("opens a book's or game's \"You may also like\" card inside the kiosk", () => {
    expect(fnBody("onMessage")).toMatch(/ccsOpen/);
    expect(fnBody("openHref")).toMatch(/\^\\\/\(play\|stories\)\\\//);
  });
  it("hides family-account items when the restaurant chose Free games only", () => {
    expect(script).toMatch(/KioskLib\.visibleItems\(/);
  });
  it("lets a family pick All or Free; the restaurant's Free games only wins; a tab change or a reset goes back to All", () => {
    expect(fnBody("shown")).toMatch(/KioskLib\.visibleItems\(lists\[tab\], show === "free" \? "free" : filter\)/);
    expect(fnBody("renderGrid")).toMatch(/show === "free" \? "" :/);   // no filter row when only free things show
    for (const w of ['"All games"', '"Free games"', '"All books"', '"Free books"']) expect(fnBody("filterRow")).toContain(w);
    expect(fnBody("selectTab")).toContain('filter = "all";');
    expect(fnBody("openHref")).toContain("KioskLib.visibleItems(list, show)");   // a "You may also like" link ignores the family's filter
  });
});

describe("starting over", () => {
  it("keeps itself up to date (review finding 3): re-checks on/off at every reset, reloads after 6 hours, retries when off", () => {
    const r = fnBody("resetKiosk");
    expect(r).toMatch(/Date\.now\(\) - bootAt > 6 \* 3600000\) return location\.reload\(\);/);
    expect(r).toMatch(/call\(\{ action: "hello" \}\)[\s\S]*showOff\(\)/);
    expect(fnBody("showOff")).toMatch(/setTimeout\(start, 60000\)/);
    expect(fnBody("start")).toContain('call({ action: "hello" })');
  });
  it("waits for the next touch after a reset, so an empty kiosk isn't reset over and over", () => {
    expect(script).toMatch(/if \(\$\("app"\)\.hidden \|\| fresh\) return;/);
    expect(fnBody("touch")).toContain("fresh = false;");
    expect(fnBody("resetKiosk")).toContain("fresh = true;");
  });
  it("uses the 5 minute idle with no notice, and resets everything", () => {
    expect(script).toMatch(/KioskLib\.idle\(\{ now: Date\.now\(\), last: lastTouch \}\) === "reset"\) resetKiosk\(\);/);
    expect(page).not.toMatch(/Still here\? Tap|id="still"/);
    const r = fnBody("resetKiosk");
    for (const s of ["closeStage()", "closeSheet()", "closeMail()", "saves.clear()", 'selectTab("games")', "scrollTo(0, 0)"]) expect(r).toContain(s);
  });
  it("has no Back to menu button (owner, 2026-12-17: remove the back to menu from the kiosks)", () => {
    expect(page).not.toMatch(/Back to menu|data-back|id="back"|ccsKiosk: "close"|\.back\{/);
  });
  it("shows the blue logo loader while the kiosk starts, then fades it away (owner, 2026-12-17)", () => {
    expect(page).toMatch(/<div class="load boot" id="boot" role="status">/);
    expect(page).toMatch(/\.boot\{[^}]*position:fixed[^}]*z-index:30/);
    expect(fnBody("bootDone")).toContain('classList.add("is-done")');
    expect(fnBody("showOff")).toContain("bootDone()");
    expect(fnBody("start")).toContain("bootDone()");
  });
  it("shows a calm screen when the kiosk is off or unknown", () => {
    expect(page).toContain("Games aren't available on this tablet right now");
  });
});

describe("words and look", () => {
  it("tells patrons to play on their phone and at home, and points to the website under the email button (owner, 2026-12-18)", () => {
    expect(page).toContain('<p id="sideNote">and continue to play at home</p>');
    expect(script).toContain('"and continue to play at home"');
    expect(script).toContain('"and continue to read at home"');
    expect(page).not.toContain("Play these games at home, free.");
    expect(page).toContain('<h2 id="sideHead">Play on your device</h2>');   /* was Take them home (owner, 2026-12-18) */
    expect(page).not.toContain("Take them home");
    const btn = page.indexOf('id="emailAll"'), visit = page.indexOf('<p class="side__visit">or visit www.chikescreativespace.com</p>');
    expect(visit).toBeGreaterThan(btn);
    expect(visit).toBeLessThan(page.indexOf('</aside>'));
    expect(page).not.toContain('side__fine');   /* "We won't add you to any list" gone from the side (owner, 2026-12-18); the email sheet still says it */
    expect(page).toMatch(/\.side__visit\{[^}]*font-size:14px/);
  });
  it("sets the logo 280px in from the left, in the header and the game bar alike so it never moves (owner, 2026-12-17)", () => {
    expect(page).toMatch(/\.top__logo\{[^}]*margin-left:280px/);
    expect(page).toMatch(/\.stage__logo\{[^}]*margin-left:280px/);
  });
  it("uses the agreed words", () => {
    for (const w of ["Email me these games", "Email me these books", "Send me this game", "Send me this book",
      "Grown-ups: we'll email you a link. We won't add you to any list.", "Sent! Check your email.", "Free with a family account"]) {
      expect(page).toContain(w);
    }
    expect(page).not.toMatch(/subscriber|mailing list|donat/i);
    expect(page).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  });
  it("follows the site's button and heading rules", () => {
    expect(page).toMatch(/\.btn--primary\{[^}]*background:#1273B0/);
    expect(page).not.toMatch(/\.btn[^{]*\{[^}]*border-radius:\s*999px/);
    expect(page).not.toMatch(/h[1-3][^{]*\{[^}]*text-transform:\s*uppercase/);
  });
});

describe("the reader's kiosk mode", () => {
  it("leaves the video card off its last page when opened with kiosk=1", () => {
    expect(reader).toMatch(/const KIOSK = new URLSearchParams\(location\.search\)\.get\('kiosk'\) === '1';/);
    expect(reader).toMatch(/\(vid && !KIOSK \? card\("Episode "/);
  });
});

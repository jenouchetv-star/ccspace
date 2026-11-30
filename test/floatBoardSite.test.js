// Float the Board on the site (mockup part 1 and part 12): the activity page's tap-to-learn preview, the code to scan in
// its two states (a child's own code, or the plain one anyone can play), "Make it float", and the parent report's
// "about N minutes" on the activity.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { aboutMinutes, parentReport } from "../assets/lib/progress.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\nfunction ")[0];
const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n) => "<i data-lucide=\"" + n + "\"></i>";
const qrBox = new Function("E", "ic", "return function arQrBoxHTML(" + fn("arQrBoxHTML") + ";")(E, ic);

describe("the code to scan", () => {
  it("a signed-in family with a child picked gets that child's own code", () => {
    const b = qrBox({ child: { id: "c1", name: "Kiyah" }, visitor: false });
    expect(b).toContain("Scan to play as Kiyah");
    expect(b).toContain("This code works for 7 days.");
    expect(b).toContain("Make a new code");
    expect(b).toContain('data-qr="child"');
    expect(b).not.toContain("Join free");
    expect(b).not.toContain("Anyone can play");
  });
  it("a visitor gets the plain code, and the Join free line", () => {
    const b = qrBox({ child: null, visitor: true });
    expect(b).toContain("Anyone can play. Nothing is saved.");
    expect(b).toContain('data-qr="plain"');
    expect(b).toContain("Join free");
    expect(b).toContain('data-act="open-mailing-list"');
    expect(b).toContain("free family account");
  });
  it("Just me (signed in, no child) gets the plain code without the Join free line", () => {
    const b = qrBox({ child: null, visitor: false });
    expect(b).toContain("Anyone can play. Nothing is saved.");
    expect(b).not.toContain("Join free");
  });
  it("escapes the child's name", () => {
    expect(qrBox({ child: { id: "c1", name: "<b>" }, visitor: false })).not.toContain("<b>'s");
  });
  it("the child's code comes from kid-progress ar_link and is drawn with the vendored QR maker", () => {
    const paint = fn("arPaintQr");
    expect(paint).toContain('kidCall("ar_link", { child: ');
    expect(paint).toContain('activity: "float-the-board"');
    expect(html).toContain('"/assets/vendor/qrcode-generator/1.4.4/qrcode.js"');
    expect(html).toContain("arAfterRender();");
  });
});

describe("the activity page", () => {
  it("an activity with ar float-the-board gets its own page", () => {
    expect(fn("viewActivity")).toContain('if (a.ar === "float-the-board") return activityArHTML(a);');
  });
  it("shows the tap-to-learn preview, a blue Explore button and Print the card", () => {
    const page = fn("activityArHTML");
    expect(page).toContain('"/ar/float-the-board/?preview=1"');
    expect(page).toContain("<iframe");
    // "change it to a blue button that says Explore" (owner, 2026-11-30)
    expect(page).toContain('<a class="btn btn--cyan" href="/ar/float-the-board/">\' + ic("compass") + \' Explore</a>');
    expect(page).not.toContain("Make it float");
    expect(page).toContain("Print the card");
    expect(page).toContain("/ar/float-the-board/card.html");
    expect(page).toContain("Tap a part to learn");
    expect(page).toContain("deviceChipHTML(a)");
    expect(page).toContain("arQrBoxHTML(");
    expect(page).not.toContain("Open in AR");
    expect(page).not.toMatch(/raspberry/i);
  });
});

describe("about N minutes on the report", () => {
  it("rounds to whole minutes, at least 1", () => {
    expect(aboutMinutes(30)).toBe("about 1 minute");
    expect(aboutMinutes(89)).toBe("about 1 minute");
    expect(aboutMinutes(370)).toBe("about 6 minutes");
    expect(aboutMinutes(0)).toBe("");
    expect(aboutMinutes(undefined)).toBe("");
  });
  it("the day log adds up the seconds of an activity's answers", () => {
    const at = new Date(2026, 10, 30, 10).toISOString();
    const rows = [
      { g: "float-the-board", q: "power_ground", s: "engineering", c: true, h: 0, at, sec: 40 },
      { g: "float-the-board", q: "resistor", s: "engineering", c: true, h: 1, at, sec: 300 },
      { g: "float-the-board", q: "quiz-g23", s: "engineering", c: true, h: 0, at },
    ];
    const rep = parentReport({ answerRows: rows, days: [], progress: [], now: new Date(2026, 10, 30, 18).getTime() });
    const item = rep.dayLog.get("2026-11-30").find((x) => x.item === "float-the-board");
    expect(item.seconds).toBe(340);
    expect(aboutMinutes(item.seconds)).toBe("about 6 minutes");
  });
  it("the activity log shows it, and the report names the activity", () => {
    expect(html).toContain("aboutMinutes(it.seconds)");
    expect(fn("rpItem")).toContain("x.ar === id");
  });
  it("one entry per day for Float the Board: its answers and its done mark are merged", () => {
    const merge = new Function("return function rpMergeArItems(" + fn("rpMergeArItems") + ";")();
    const arOf = (g) => (g === "float-the-board" ? "act-float-the-board" : "");
    const items = [
      { kind: "game", item: "float-the-board", done: false, answers: 4, right: 3, seconds: 300 },
      { kind: "activity", item: "act-float-the-board", done: true, answers: 0, right: 0 },
      { kind: "game", item: "word-quest", done: false, answers: 2, right: 2 },
    ];
    const out = merge(items, arOf);
    expect(out.length).toBe(2);
    expect(out[0]).toMatchObject({ kind: "game", item: "float-the-board", done: true, answers: 4, seconds: 300 });
    expect(out[1].item).toBe("word-quest");
    /* done only (no answers that day): the activity entry stays as it is */
    expect(merge([{ kind: "activity", item: "act-float-the-board", done: true, answers: 0, right: 0 }], arOf).length).toBe(1);
    expect(html.match(/rpMergeArItems\(/g).length).toBeGreaterThanOrEqual(3);
  });
});

describe("one code at a time", () => {
  it("two drawings of the page share one ar_link call", () => {
    const paint = fn("arPaintQr");
    expect(paint).toContain("AR_CODE_BUSY[childId]");
    expect(html).toContain("const AR_CODE_BUSY = {};");
  });
});

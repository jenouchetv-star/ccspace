// Draft D (owner, 2026-11-29): a child who taps a locked game sees "A grown-up can unlock this", not the joining pitch.
// ONE card comes before joining (owner: "the user sees 2 cards before joining to unlock a game. That's still
// excessive"): it says a grown-up can unlock it and asks the progress report's times-table question; the right answer
// opens the Join box for that game straight away (it has Sign in too).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("a locked game", () => {
  it("the poster says a grown-up can unlock it, with no Join or Sign in on it", () => {
    const poster = fn("membersPoster").split("const act = what === \"activity\"")[1];
    expect(poster).toContain('data-act="lock-open"');
    expect(poster).toContain("' A grown-up can unlock this</button>'");
    expect(poster).not.toContain("Join free to play");
    expect(poster).not.toContain("Have an account? Sign in");
  });
  it("opens one card: a grown-up can unlock it, the times-table question, and Find another game", () => {
    const m = fn("lockModalHTML");
    expect(m).toContain("A grown-up can unlock this ' + thing + '</h2>");
    expect(m).toContain("S.check = grownUpQuestion(Math.random)");
    expect(m).toContain('data-act="lock-pick"');
    expect(m).toContain('href="#/play" data-act="close-modal">\' + ic("gamepad-2") + \' Find another game</a>');
    expect(m).not.toContain("lock-ask");                      // no second card in front of the question
    expect(m).not.toContain("S.step");
  });
  it("a wrong tap gets a new question", () => {
    expect(html).toContain("LockState.check = grownUpQuestion(Math.random); LockState.missed = true;");
  });
  it("the right answer opens the Join box for this game straight away, with Sign in on it", () => {
    const pick = html.split('"lock-pick": (el) => {')[1].split("\n  },\n")[0];
    expect(pick).toContain("if (LockState.check && n === LockState.check.answer){");
    expect(pick).toContain('const next = "/newsletter/" + encodeURIComponent(S.slug);');
    expect(pick).toContain('openModal(mailingListModal(next, S.game, false, S.what), null, "modal--narrow");');
    expect(fn("mailingListModal")).toContain("Already have an account?");
  });
});

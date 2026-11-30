// Draft D (owner, 2026-11-29: "Approve"): a child who taps a locked game sees "A grown-up can unlock this", not the
// joining pitch. Ask a grown-up opens the progress report's grown-up check; the right answer opens the Join box itself
// (owner, 2026-11-29: a panel in between "adds another unnecessary layer for the parent to unlock a game").
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("a locked game, for a child", () => {
  it("the poster says a grown-up can unlock it, with no Join or Sign in on it", () => {
    const poster = fn("membersPoster").split("const act = what === \"activity\"")[1];
    expect(poster).toContain('data-act="lock-open"');
    expect(poster).toContain("' A grown-up can unlock this</button>'");
    expect(poster).not.toContain("Join free to play");
    expect(poster).not.toContain("Have an account? Sign in");
  });
  it("first Chike's note, with Ask a grown-up and Find another game", () => {
    const m = fn("lockModalHTML");
    expect(m).toContain("A grown-up can unlock this ' + thing + '.</h2>");
    expect(m).toContain('data-act="lock-ask">\' + ic("users") + \' Ask a grown-up</button>');
    expect(m).toContain('href="#/play" data-act="close-modal">\' + ic("gamepad-2") + \' Find another game</a>');
  });
  it("Ask a grown-up opens the progress report's check; a wrong tap gets a new question", () => {
    const m = fn("lockModalHTML");
    expect(m).toContain("S.check = grownUpQuestion(Math.random)");
    expect(m).toContain("Tap the answer to see how to unlock this ' + thing + '.");
    expect(html).toContain("LockState.check = grownUpQuestion(Math.random); LockState.missed = true;");
  });
  it("the right answer opens the Join box for this game straight away, with Sign in on it, and no panel in between", () => {
    const pick = html.split('"lock-pick": (el) => {')[1].split("\n  },\n")[0];
    expect(pick).toContain("if (LockState.check && n === LockState.check.answer){");
    expect(pick).toContain('const next = "/newsletter/" + encodeURIComponent(S.slug);');
    expect(pick).toContain('openModal(mailingListModal(next, S.game, false, S.what), null, "modal--narrow");');
    expect(fn("lockModalHTML")).not.toContain('S.step === "join"');
    expect(fn("mailingListModal")).toContain("Already have an account?");
  });
});

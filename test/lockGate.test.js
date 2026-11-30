// Draft D (owner, 2026-11-29: "Approve"): a child who taps a locked game sees "A grown-up can unlock this", not the
// joining pitch. Ask a grown-up opens the progress report's grown-up check; only after it does Join free appear.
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
    expect(html).toContain('if (LockState.check && n === LockState.check.answer){ LockState.step = "join";');
    expect(html).toContain("else { LockState.check = grownUpQuestion(Math.random); LockState.missed = true; }");
  });
  it("only after the check: the family account panel with Join free, Sign in and the promises", () => {
    const join = fn("lockModalHTML").split('if (S.step === "join"){')[1].split("\n  }\n")[0];
    expect(join).toContain("Unlock this ' + thing + ' with a free family account</h2>");
    expect(join).toContain("progress report for up to ' + PROGRESS_MAX_CHILDREN");
    expect(join).toContain('data-act="open-mailing-list" data-next="\' + E(next) + \'"');
    expect(join).toContain("Already have an account?");
    expect(join).toContain("No ads");
    expect(join).toContain("No password");
    expect(join).toContain("No child accounts");
  });
});

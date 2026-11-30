// Float the Board (owner, 2026-11-30: "build it"): the board's parts, the words per grade band, the challenge rules and
// the one summary a session sends. Spec docs/superpowers/specs/2026-11-30-float-the-board-design.md; words from
// docs/mockups/float-the-board/float-the-board-drafts.html parts 7 and 10.
import { describe, it, expect } from "vitest";
import {
  PARTS, COPY, QUIZ, ORDER, bandFor, newChallenge, tapPart, pressButton, whatIf, conceptResults, buildSummary, validateSummary,
  pathsFor, fallbackFrom, viewOnlyAvailable,
} from "../assets/lib/floatBoard.js";

const IDS = ["power", "ground", "resistor", "led", "button", "strip"];
const T0 = 1_000_000;
/** taps in order, one second apart; returns the last state and every event */
function play(band, parts, start = T0) {
  let st = newChallenge(band, start), t = start;
  const events = [];
  for (const p of parts) { t += 1000; const r = tapPart(st, p, t); st = r.state; events.push(r.event); }
  return { st, events, t };
}
const goodSummary = (o = {}) => {
  const { st, t } = play("g23", ORDER);
  const lit = pressButton(st, t + 2000).state;
  return buildSummary(lit, { band: "g23", path: "nocam", sessionId: "s-0123456789abcdef", quiz: { qid: "quiz-g23", given: QUIZ.g23.choices[QUIZ.g23.answer], correct: true }, finished: true, ...o });
};

describe("the parts and the words", () => {
  it("has the six parts with their labels", () => {
    expect(PARTS.map((p) => p.id)).toEqual(IDS);
    expect(PARTS.map((p) => p.label)).toEqual(["Power pin", "Ground pin", "Resistor", "LED", "Button", "Breadboard strip"]);
  });
  it("has words for every part in every band", () => {
    for (const id of IDS) {
      expect(COPY.k1[id].say.length).toBeGreaterThan(10);
      expect(COPY.k1[id].text.length).toBeGreaterThan(5);
      expect(typeof COPY.k1[id].icon).toBe("string");
      expect(COPY.g23[id].text.length).toBeGreaterThan(10);
      expect(COPY.g45[id].text.length).toBeGreaterThan(10);
      expect(Array.isArray(COPY.g45[id].pins)).toBe(true);
    }
  });
  it("uses the mockup's LED words", () => {
    expect(COPY.k1.led.text).toBe("This is a light. It glows!");
    expect(COPY.k1.led.say).toBe("This is an LED. It's a tiny light. When electricity goes through it, it glows!");
    expect(COPY.g23.led.text).toBe("An LED is a tiny light. It glows when electricity flows through it, in the long leg and out the short leg.");
    expect(COPY.g45.led.pins).toEqual(["GP15 (+)", "GND (-)", "one way only"]);
  });
  it("has one quiz question per band, its right answer among the choices", () => {
    expect(QUIZ.k1.q).toBe("Which part makes light?");
    expect(QUIZ.g23.q).toBe("What does the resistor do?");
    expect(QUIZ.g45.q).toBe("Current leaves GP15. Where does it have to end up?");
    for (const b of ["k1", "g23", "g45"]) {
      expect(QUIZ[b].choices.length).toBe(3);
      expect(QUIZ[b].choices[QUIZ[b].answer]).toBeTruthy();
    }
    expect(QUIZ.g23.choices[QUIZ.g23.answer]).toBe("Slows the electricity down");
  });
  it("never says Raspberry and has no em dash", () => {
    const all = JSON.stringify({ PARTS, COPY, QUIZ });
    expect(all).not.toMatch(/raspberry/i);
    expect(all).not.toContain("â€”");
  });
});

describe("bandFor", () => {
  it("maps grades to bands", () => {
    expect(bandFor(0)).toBe("k1"); expect(bandFor(1)).toBe("k1");
    expect(bandFor(2)).toBe("g23"); expect(bandFor(3)).toBe("g23");
    expect(bandFor(4)).toBe("g45"); expect(bandFor(5)).toBe("g45"); expect(bandFor(6)).toBe("g45");
    expect(bandFor(null)).toBe(null); expect(bandFor(7)).toBe(null); expect(bandFor(-1)).toBe(null); expect(bandFor("3")).toBe(null);
  });
});

describe("the challenge", () => {
  it("power, resistor, LED, ground in order: next, next, next, built", () => {
    expect(ORDER).toEqual(["power", "resistor", "led", "ground"]);
    expect(play("g23", ORDER).events).toEqual(["next", "next", "next", "built"]);
  });
  it("two off-order taps give a hint naming the next part", () => {
    const { st } = play("g23", ["power", "resistor"]);
    const a = tapPart(st, "ground", T0 + 5000);
    expect(a.event).toBe("off_order");
    const b = tapPart(a.state, "button", T0 + 6000);
    expect(b.event).toBe("hint");
    expect(b.state.hintPart).toBe("led");
  });
  it("repeat taps: a part already connected is a repeat, no attempt, no step back", () => {
    const one = play("g23", ["power"]);
    const again = tapPart(one.st, "power", T0 + 3000);
    expect(again.event).toBe("repeat");
    expect(again.state.step).toBe(1);
    expect(conceptResults(again.state).power_ground.attempts).toBe(conceptResults(one.st).power_ground.attempts);
    const twice = tapPart(again.state, "power", T0 + 4000);
    expect(twice.event).toBe("repeat");
    expect(conceptResults(twice.state).power_ground.attempts).toBe(1);
    const built = play("g23", ORDER).st;
    const r = tapPart(built, "resistor", T0 + 9000);
    expect(r.event).toBe("repeat");
    expect(r.state.built).toBe(true);
  });
  it("the button lights the LED only once the circuit is built", () => {
    const half = play("g23", ["power", "resistor"]).st;
    expect(pressButton(half, T0 + 5000).event).toBe("not_built");
    const built = play("g23", ORDER).st;
    const lit = pressButton(built, T0 + 8000);
    expect(lit.event).toBe("lit");
    expect(conceptResults(lit.state).input_output.solved).toBe(true);
  });
  it("What if? only at grades 4-5: too bright, then safe", () => {
    const b45 = pressButton(play("g45", ORDER).st, T0 + 6000).state;
    const out = whatIf(b45, "remove", T0 + 7000);
    expect(out.event).toBe("too_bright");
    expect(whatIf(out.state, "replace", T0 + 9000).event).toBe("safe");
    const k1 = pressButton(play("k1", ORDER).st, T0 + 6000).state;
    expect(whatIf(k1, "remove", T0 + 7000).event).toBe("skip");
    expect(whatIf(k1, "replace", T0 + 7000).event).toBe("skip");
  });
  it("a hinted concept is not right on its own; the others are", () => {
    let { st } = play("g23", ["power", "resistor"]);
    st = tapPart(st, "ground", T0 + 5000).state;
    st = tapPart(st, "strip", T0 + 6000).state;
    st = tapPart(st, "led", T0 + 7000).state;
    st = tapPart(st, "ground", T0 + 8000).state;
    st = pressButton(st, T0 + 9000).state;
    const c = conceptResults(st);
    expect(c.resistor).toMatchObject({ solved: true, own: false, hints: 1 });
    expect(c.resistor.attempts).toBe(4);
    expect(c.power_ground).toMatchObject({ solved: true, own: true, hints: 0, attempts: 2 });
    expect(c.input_output).toMatchObject({ solved: true, own: true, attempts: 1 });
    expect(c.power_ground.seconds).toBe(2);
    expect(c.input_output.seconds).toBe(1);
  });
});

describe("the summary", () => {
  it("buildSummary passes validateSummary", () => {
    const s = goodSummary();
    const v = validateSummary(s);
    expect(v.ok).toBe(true);
    expect(v.value.concepts.power_ground.solved).toBe(true);
    expect(v.value.band).toBe("g23");
    expect(v.value.finished).toBe(true);
  });
  it("a summary left mid-challenge (no quiz) is valid too", () => {
    const { st } = play("k1", ["power"]);
    const s = buildSummary(st, { band: "k1", path: "card", sessionId: "s-0123456789abcdef", quiz: null, finished: false });
    expect(validateSummary(s).ok).toBe(true);
  });
  it("rejects anything out of range or unknown", () => {
    const bad = (f) => { const s = JSON.parse(JSON.stringify(goodSummary())); f(s); return validateSummary(s); };
    expect(bad((s) => { s.concepts.resistor.attempts = 51; }).ok).toBe(false);
    expect(bad((s) => { s.concepts.resistor.hints = 21; }).ok).toBe(false);
    expect(bad((s) => { s.concepts.resistor.seconds = 3601; }).ok).toBe(false);
    expect(bad((s) => { s.concepts.resistor.seconds = 1.5; }).ok).toBe(false);
    expect(bad((s) => { s.concepts.ohms = s.concepts.resistor; }).ok).toBe(false);
    expect(bad((s) => { delete s.concepts.resistor; }).ok).toBe(false);
    expect(bad((s) => { s.band = "k3"; }).ok).toBe(false);
    expect(bad((s) => { s.path = "vr"; }).ok).toBe(false);
    expect(bad((s) => { s.sessionId = "x"; }).ok).toBe(false);
    expect(bad((s) => { s.quiz.qid = "quiz-k1"; }).ok).toBe(false);
    expect(bad((s) => { s.quiz.given = "Something else"; }).ok).toBe(false);
    expect(bad((s) => { s.quiz.correct = false; }).ok).toBe(false);
    expect(bad((s) => { s.extra = 1; }).ok).toBe(false);
    expect(validateSummary(null).ok).toBe(false);
    expect(validateSummary([]).ok).toBe(false);
  });
  it("keeps counts in range when a child taps a lot", () => {
    let st = newChallenge("g23", T0);
    for (let i = 0; i < 80; i++) st = tapPart(st, "strip", T0 + i).state;
    const s = buildSummary(st, { band: "g23", path: "nocam", sessionId: "s-0123456789abcdef", quiz: null, finished: false });
    expect(validateSummary(s).ok).toBe(true);
    expect(s.concepts.power_ground.attempts).toBe(50);
  });
});

describe("the ways in (path choice and fallback)", () => {
  const iphone = { camera: true, webxrAR: false, webgl: true };
  const android = { camera: true, webxrAR: true, webgl: true };
  it("an iPhone: the card, or no camera", () => expect(pathsFor(iphone)).toEqual(["card", "nocam"]));
  it("an Android phone with ARCore: card, table, no camera (mockup part 5 order)", () => expect(pathsFor(android)).toEqual(["card", "surface", "nocam"]));
  it("no camera: only the no-camera activity", () => {
    expect(pathsFor({ camera: false, webxrAR: false, webgl: true })).toEqual(["nocam"]);
    expect(pathsFor({ camera: true, webxrAR: false, webgl: false })).toEqual(["nocam"]);
    expect(pathsFor({})).toEqual(["nocam"]);
  });
  it("fallback on camera denied: the card falls back to no camera", () => {
    expect(fallbackFrom("card", "denied")).toBe("nocam");
    expect(fallbackFrom("card", "unsupported")).toBe("nocam");
  });
  it("the table falls back to the card when there is a camera, else no camera", () => {
    expect(fallbackFrom("surface", "unsupported", android)).toBe("card");
    expect(fallbackFrom("surface", "unsupported", { camera: false, webxrAR: true, webgl: true })).toBe("nocam");
    expect(fallbackFrom("surface", "denied", android)).toBe("card");
  });
  it("never falls back to view only", () => {
    for (const p of ["card", "surface", "view", "nocam"]) expect(fallbackFrom(p, "unsupported", android)).not.toBe("view");
  });
  it("view only needs WebGL", () => {
    expect(viewOnlyAvailable(android)).toBe(true);
    expect(viewOnlyAvailable({ camera: false, webxrAR: false, webgl: false })).toBe(false);
  });
});
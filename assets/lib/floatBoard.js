/* Float the Board (owner, 2026-11-30: "build it"): the board's parts, the words per grade band, the challenge rules,
   the way in a device can take, and the one summary a session sends. Pure: no page, no clock of its own (times come
   from the caller). The AR page (assets/ar/float-the-board/app.js) and its tests use it; kid-progress keeps a copy of
   validateSummary (supabase/functions/kid-progress/index.ts) so the server checks the same schema.
   Spec: docs/superpowers/specs/2026-11-30-float-the-board-design.md. Words: docs/mockups/float-the-board, parts 7 and 10.
   Never the name of the real board's maker: always "Pico-style board". */

/** The parts a child can tap, in the order the part cards list them. The chip is drawn but not tappable. */
export const PARTS = Object.freeze([
  { id: "power", label: "Power pin" },
  { id: "ground", label: "Ground pin" },
  { id: "resistor", label: "Resistor" },
  { id: "led", label: "LED" },
  { id: "button", label: "Button" },
  { id: "strip", label: "Breadboard strip" },
]);
const PART_IDS = PARTS.map((p) => p.id);

/** What each part says at each band. K-1: a short line on screen, a longer spoken line (a recorded clip) and a big
    picture; 2-3: a sentence; 4-5: a sentence and the pin names. */
export const COPY = Object.freeze({
  k1: {
    power: { text: "Power starts here.", say: "This is the power pin. Electricity starts here and goes out to the parts.", icon: "plug" },
    ground: { text: "This is the way back home.", say: "This is ground. It's the way back home, where electricity goes back into the board.", icon: "home" },
    resistor: { text: "This keeps the light safe.", say: "This is a resistor. It slows electricity down, so the light stays safe.", icon: "shield" },
    led: { text: "This is a light. It glows!", say: "This is an LED. It's a tiny light. When electricity goes through it, it glows!", icon: "light" },
    button: { text: "Press it to tell the board something.", say: "This is a button. When you press it, you tell the board something!", icon: "hand" },
    strip: { text: "Parts plug in here.", say: "This is the breadboard. Parts plug in here, and metal strips inside join them.", icon: "grid" },
  },
  g23: {
    power: { text: "The power pin sends electricity out of the board." },
    ground: { text: "Ground is where electricity goes back into the board. A circuit needs a way back." },
    resistor: { text: "A resistor slows electricity down, so the LED doesn't get too much." },
    led: { text: "An LED is a tiny light. It glows when electricity flows through it, in the long leg and out the short leg." },
    button: { text: "The button is an input. Pressing it sends a message to the board." },
    strip: { text: "The breadboard holds the parts. Metal strips inside connect them." },
  },
  g45: {
    power: { text: "GP15 is a pin the board's program can switch on. When it's on, it gives the circuit 3.3 volts.", pins: ["GP15", "3.3 volts"] },
    ground: { text: "GND is 0 volts. Current leaves GP15, runs through the parts and returns to GND, closing the loop.", pins: ["GND", "0 volts"] },
    resistor: { text: "A resistor limits the current. This one (220 ohms) keeps the LED's current small and safe.", pins: ["220 ohms", "limits current"] },
    led: { title: "LED (light-emitting diode)", text: "An LED lets electricity flow only one way, and turns it into light. Its long leg goes toward GP15, its short leg toward GND.", pins: ["GP15 (+)", "GND (-)", "one way only"] },
    button: { text: "The button connects GP14 to ground when pressed. The program reads that input and switches the LED output.", pins: ["GP14", "input"] },
    strip: { text: "Holes in the same row are joined underneath, so parts in a row share electricity without soldering.", pins: ["rows joined", "no soldering"] },
  },
});

/** The kind hint after two taps out of order: what to look for next (the next part also glows softly). */
export const HINTS = Object.freeze({
  power: "Electricity starts at the power pin. Look for the glow.",
  resistor: "After power, electricity goes through the resistor. Look for the glow.",
  led: "After the resistor, electricity goes through the light. Look for the glow.",
  ground: "Last, electricity goes back home to ground. Look for the glow.",
  button: "Press the yellow button. Look for the glow.",
});

/** The finish question at each band; answer is the index of the right choice (the page shuffles them). */
export const QUIZ = Object.freeze({
  k1: { qid: "quiz-k1", q: "Which part makes light?", say: "Which part makes light? Tap its picture.", choices: ["LED", "Button", "Resistor"], answer: 0, hint: "Look for the part that glows." },
  g23: { qid: "quiz-g23", q: "What does the resistor do?", choices: ["Slows the electricity down", "Makes the light brighter", "Turns the board on"], answer: 0, hint: "Think about keeping the LED safe." },
  g45: { qid: "quiz-g45", q: "Current leaves GP15. Where does it have to end up?", choices: ["GND", "GP14", "The LED"], answer: 0, hint: "A circuit has to close the loop, back to 0 volts." },
});

export const BANDS = Object.freeze(["k1", "g23", "g45"]);
export const PATHS = Object.freeze(["card", "surface", "view", "nocam"]);
export const CONCEPTS = Object.freeze(["power_ground", "resistor", "input_output"]);
export const LIMITS = Object.freeze({ attempts: 50, hints: 20, seconds: 3600 });

/** A school grade (0 Kindergarten to 6) to its band; anything else, null. */
export function bandFor(grade) {
  if (typeof grade !== "number" || !Number.isInteger(grade)) return null;
  if (grade >= 0 && grade <= 1) return "k1";
  if (grade >= 2 && grade <= 3) return "g23";
  if (grade >= 4 && grade <= 6) return "g45";
  return null;
}

/* ---- the ways in ---- */

/** The ways to play this device can offer, in the order the page lists them (mockup part 5), "nocam" always last.
    caps: { camera, webxrAR, webgl }. The card needs a camera and WebGL; the table needs WebXR immersive-ar. */
export function pathsFor(caps) {
  const c = caps || {};
  const out = [];
  if (c.camera === true && c.webgl === true) out.push("card");
  if (c.webxrAR === true) out.push("surface");
  out.push("nocam");
  return out;
}

/** Where a camera way that could not start goes, quietly: the table falls back to the card when there is a camera,
    anything else to the full no-camera activity. Never to view only (that is an extra, not the activity). */
export function fallbackFrom(path, reason, caps) {
  if (path === "surface" && caps && caps.camera === true && caps.webgl === true) return "card";
  return "nocam";
}

/** "See it in your room" (view only) needs WebGL. */
export function viewOnlyAvailable(caps) {
  return !!(caps && caps.webgl === true);
}

/* ---- the challenge ---- */

/** Tap power, resistor, LED, ground: in that order. */
export const ORDER = Object.freeze(["power", "resistor", "led", "ground"]);
/* the idea each step tests: power first and ground last (power_ground), the resistor before the LED (resistor) */
const STEP_CONCEPT = ["power_ground", "resistor", "resistor", "power_ground"];
const HINT_AFTER = 2;

const blank = () => ({ attempts: 0, hints: 0, ms: 0, solved: false });
function copyState(s) {
  return { ...s, c: { power_ground: { ...s.c.power_ground }, resistor: { ...s.c.resistor }, input_output: { ...s.c.input_output } } };
}
const nowOr = (t) => (typeof t === "number" && isFinite(t) ? t : Date.now());

/** A new challenge for a band, started at nowMs. */
export function newChallenge(band, nowMs) {
  const t = nowOr(nowMs);
  return {
    band, step: 0, built: false, lit: false, removed: false, stepStart: t, builtAt: 0, removeAt: 0,
    offSinceRight: 0, hinted: false, hintPart: null,
    c: { power_ground: blank(), resistor: blank(), input_output: blank() },
  };
}

/** The child tapped a part. Events: "next" (the right part), "built" (the last one: the LED is on its path),
    "off_order" (not the next one; a kind word, it doesn't count against them), "hint" (the second off-order tap
    since the last right one, and every one after it: state.hintPart is the part to look for), "repeat" (a part
    already connected, or anything once the light is on: nothing changes). Once built, the button is the input:
    tapping it is pressButton (event "lit"). */
export function tapPart(state, partId, nowMs) {
  const t = nowOr(nowMs);
  if (!PART_IDS.includes(partId)) return { state, event: "repeat" };
  if (state.lit) return { state, event: "repeat" };
  if (state.built) {
    if (partId === "button") return pressButton(state, t);
    if (ORDER.includes(partId)) return { state, event: "repeat" };
    return offOrder(state, "input_output", "button");
  }
  if (ORDER.indexOf(partId) > -1 && ORDER.indexOf(partId) < state.step) return { state, event: "repeat" };
  const expected = ORDER[state.step];
  const concept = STEP_CONCEPT[state.step];
  if (partId !== expected) return offOrder(state, concept, expected);
  const s = copyState(state);
  const c = s.c[concept];
  c.attempts += 1;
  c.ms += Math.max(0, t - s.stepStart);
  s.step += 1; s.stepStart = t; s.offSinceRight = 0; s.hinted = false; s.hintPart = null;
  if (s.step === 3) s.c.resistor.solved = true;            /* the resistor went in before the LED */
  if (s.step === ORDER.length) {
    s.built = true; s.builtAt = t; s.c.power_ground.solved = true;
    return { state: s, event: "built" };
  }
  return { state: s, event: "next" };
}
function offOrder(state, concept, expected) {
  const s = copyState(state);
  s.c[concept].attempts += 1;
  s.offSinceRight += 1;
  if (s.offSinceRight < HINT_AFTER) return { state: s, event: "off_order" };
  if (!s.hinted) { s.c[concept].hints += 1; s.hinted = true; }
  s.hintPart = expected;
  return { state: s, event: "hint" };
}

/** The button, once the circuit is built: input, then output ("lit"). Before that, "not_built" and nothing changes;
    pressing again once lit changes nothing. */
export function pressButton(state, nowMs) {
  if (!state.built) return { state, event: "not_built" };
  if (state.lit) return { state, event: "lit" };
  const t = nowOr(nowMs);
  const s = copyState(state);
  const c = s.c.input_output;
  c.attempts += 1;
  c.ms += Math.max(0, t - s.builtAt);
  c.solved = true;
  s.lit = true; s.offSinceRight = 0; s.hinted = false; s.hintPart = null;
  return { state: s, event: "lit" };
}

/** What if? (grades 4-5 only, after the circuit is built): "remove" takes the resistor out (the LED glows too
    bright), "replace" puts it back (safe; one more try toward the resistor idea, and its time). Other bands: "skip". */
export function whatIf(state, action, nowMs) {
  if (state.band !== "g45" || !state.built) return { state, event: "skip" };
  const t = nowOr(nowMs);
  if (action === "remove") {
    if (state.removed) return { state, event: "too_bright" };
    const s = copyState(state); s.removed = true; s.removeAt = t;
    return { state: s, event: "too_bright" };
  }
  if (action === "replace") {
    if (!state.removed) return { state, event: "safe" };
    const s = copyState(state); s.removed = false;
    s.c.resistor.attempts += 1;
    s.c.resistor.ms += Math.max(0, t - s.removeAt);
    return { state: s, event: "safe" };
  }
  return { state, event: "skip" };
}

const clampInt = (n, hi) => Math.max(0, Math.min(hi, Math.round(Number(n) || 0)));

/** Each idea: solved, right on their own (solved before any hint), attempts, hints and seconds, kept in range. */
export function conceptResults(state) {
  const out = {};
  for (const id of CONCEPTS) {
    const c = state.c[id];
    out[id] = {
      solved: c.solved === true,
      own: c.solved === true && c.hints === 0,
      attempts: clampInt(c.attempts, LIMITS.attempts),
      hints: clampInt(c.hints, LIMITS.hints),
      seconds: clampInt(c.ms / 1000, LIMITS.seconds),
    };
  }
  return out;
}

/** The one summary a session sends (validateSummary is its schema). quiz: null, or the first pick at the finish
    question { qid, given, correct }. finished: the child reached the finish (that marks the activity done). */
export function buildSummary(state, { band, path, sessionId, quiz = null, finished = false } = {}) {
  return {
    sessionId: String(sessionId || ""),
    band,
    path,
    finished: finished === true,
    concepts: conceptResults(state),
    quiz: quiz ? { qid: quiz.qid, given: quiz.given, correct: quiz.correct } : null,
  };
}

const SESSION_ID = /^[A-Za-z0-9-]{16,64}$/;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sameKeys = (o, keys) => Object.keys(o).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
const wholeIn = (v, hi) => Number.isInteger(v) && v >= 0 && v <= hi;

/** The summary schema, checked on the page and again by kid-progress (its copy must stay the same). */
export function validateSummary(obj) {
  const no = (reason) => ({ ok: false, reason });
  if (!isObj(obj)) return no("not_object");
  if (!sameKeys(obj, ["sessionId", "band", "path", "finished", "concepts", "quiz"])) return no("keys");
  if (typeof obj.sessionId !== "string" || !SESSION_ID.test(obj.sessionId)) return no("sessionId");
  if (!BANDS.includes(obj.band)) return no("band");
  if (!PATHS.includes(obj.path)) return no("path");
  if (typeof obj.finished !== "boolean") return no("finished");
  if (!isObj(obj.concepts) || !sameKeys(obj.concepts, CONCEPTS)) return no("concepts");
  const concepts = {};
  for (const id of CONCEPTS) {
    const c = obj.concepts[id];
    if (!isObj(c) || !sameKeys(c, ["solved", "own", "attempts", "hints", "seconds"])) return no("concept");
    if (typeof c.solved !== "boolean" || typeof c.own !== "boolean" || (c.own && !c.solved)) return no("concept");
    if (!wholeIn(c.attempts, LIMITS.attempts) || !wholeIn(c.hints, LIMITS.hints) || !wholeIn(c.seconds, LIMITS.seconds)) return no("range");
    concepts[id] = { solved: c.solved, own: c.own, attempts: c.attempts, hints: c.hints, seconds: c.seconds };
  }
  let quiz = null;
  if (obj.quiz !== null) {
    const q = obj.quiz, Q = QUIZ[obj.band];
    if (!isObj(q) || !sameKeys(q, ["qid", "given", "correct"])) return no("quiz");
    if (q.qid !== Q.qid || typeof q.given !== "string" || !Q.choices.includes(q.given)) return no("quiz");
    if (q.correct !== (q.given === Q.choices[Q.answer])) return no("quiz");
    quiz = { qid: q.qid, given: q.given, correct: q.correct };
  }
  return { ok: true, value: { sessionId: obj.sessionId, band: obj.band, path: obj.path, finished: obj.finished, concepts, quiz } };
}

// Ribbon Road: what the voice says. Pure (no DOM), so the tests and the recording script use it as is.
// Each direction is one whole recorded clip ("Turn left on Oak Street."), said exactly the way the screen writes it,
// so it sounds like one sentence and never like words glued together. allLines lists every clip any route can ask for;
// scripts/ribbon-road-lines.mjs hands that list to record-lines.mjs (Kokoro af_heart, the site's voice).
import { turnList, sayTurn } from "./route.js";

const slug = (t) => t.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const COMPASS = ["north", "east", "south", "west"];

/** Lines that are not directions. */
export const LINES = {
  "wrong-reroute": "That road is not on the way. The GPS found a new way.",
  "wrong-back": "That road is not on the way. Turn around when it is safe.",
  "uturn": "Turn around when it is safe.",
  "errand-done": "Errand done!",
  "go": "Go!",
  "last-gate": "Last gate! Now the finish.",
  "race-win": "You won the race!",
  "race-done": "Race done!",
};

/** The clip keys for a direction step (one clip). words: "gps" or "compass". */
export const clipsFor = (step, words) => [slug(sayTurn(step, words))];
export const errandClip = (errand) => "errand-" + errand.id;
export const raceClip = (race) => "race-" + race.id;
export const arriveClip = (landmarkId) => "arrive-" + landmarkId;
const arriveText = (name) => "Here is the " + name + ".";

/** Which words the voice uses for turns with this help, or null when it does not say turns (finding the way is the lesson). */
export const voiceWords = (help) => (help === "line" || help === "turns" ? "gps" : help === "compass" ? "compass" : null);

/** Every clip: [{ key, text }]. Directions come from every pair of joined roads, plus "Head <way> on <road>" for every
    road in all four directions (a car can start anywhere on a curving road). */
export function allLines(town, errands, races, graph) {
  const out = new Map();
  const add = (key, text) => { if (!out.has(key)) out.set(key, text); };
  const addStep = (st) => { for (const w of ["gps", "compass"]) add(clipsFor(st, w)[0], sayTurn(st, w) + "."); };
  for (const a of graph.edges.values()) {
    if (a.pts.length < 2) continue;
    for (const c of COMPASS) addStep({ turn: a.kind === "ramp" ? "ramp-on" : "start", onto: a.name, compass: c });
    for (const b of graph.out.get(a.to) || []) {
      if (b.pts.length < 2) continue;
      for (const st of turnList({ edges: [a, b] })) addStep(st);
    }
  }
  for (const e of errands) add(errandClip(e), e.say);
  for (const r of races || []) add(raceClip(r), r.say);
  for (const lm of town.landmarks) add(arriveClip(lm.id), arriveText(lm.name));
  for (const st of town.stations || []) add(arriveClip(st.id), arriveText(st.name));
  for (const [k, t] of Object.entries(LINES)) add(k, t);
  return [...out].map(([key, text]) => ({ key, text }));
}

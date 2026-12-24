// Ribbon Road: what is kept and what the parent report gets. Pure (no DOM), so the tests drive it directly.
// The save is one small object per device (the site keeps it for a sealed family-account game, like every other
// game); a child's grade comes from the site (?grade=N or window.CCS_GRADE) and only sets the report's level.

/** The map skill each errand step teaches, as the parent report names it. */
export const SKILLS = { 1: "Following a GPS", 2: "Turn-by-turn directions", 3: "Reading a map", 4: "Compass directions",
  5: "Using landmarks", 6: "Overpasses and ramps", 7: "Planning a route" };

/** A save from storage or the site: anything broken or odd loads as empty. */
export function readSave(raw) {
  let s = raw;
  if (typeof raw === "string") { try { s = JSON.parse(raw); } catch (e) { return {}; } }
  return s && typeof s === "object" && !Array.isArray(s) ? s : {};
}

/** The best stars for each errand, from a save (bad entries dropped). */
export function bestStars(save) {
  const out = {}, b = save && save.progress && save.progress.best;
  if (b && typeof b === "object") for (const [k, v] of Object.entries(b)) if (Number.isInteger(v) && v >= 0 && v <= 3) out[k] = v;
  return out;
}

/** Keeps the better of the old and new stars for an errand. Returns the same best object. */
export function recordBest(best, errandId, stars) {
  if (!(best[errandId] >= stars)) best[errandId] = stars;
  return best;
}

/** The child's grade (0 = K .. 6), or null. */
export function gradeFrom(raw) {
  const n = typeof raw === "number" ? raw : /^[0-6]$/.test(String(raw)) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
}
/** The report's level for a grade: K and 1st k1, 2nd and 3rd g23, 4th and up g45; no grade g23. */
export const levelFor = (grade) => (grade === null || grade === undefined ? "g23" : grade <= 1 ? "k1" : grade <= 3 ? "g23" : "g45");

/** One parent-report answer for a finished errand.
    result = { errand, stars, wrongTurns, hinted, meters, shortestMeters } */
export function answerFor(result, grade) {
  const { errand, stars, wrongTurns = 0, hinted = false, meters = 0, shortestMeters = 0 } = result;
  const mi = (m) => (m / 1609.34).toFixed(1);
  const clean = wrongTurns === 0;
  return {
    game: "ribbon-road", qid: "rr-" + errand.id, subject: "math", level: levelFor(grade),
    correct: stars === 3,
    question: errand.title + " (" + SKILLS[errand.step] + ")",
    answer: "Got there in " + mi(meters) + " mi (shortest " + mi(shortestMeters) + " mi), " + stars + " of 3 stars",
    skill: SKILLS[errand.step], hints: hinted ? 1 : 0, tries: Math.min(50, 1 + wrongTurns),
    why: clean ? "Found the way with no wrong turns." : "Took " + wrongTurns + " wrong " + (wrongTurns === 1 ? "turn" : "turns") + " before finding the way.",
  };
}

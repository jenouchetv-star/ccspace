// Lists every line the narrator says in Bolt's Obstacle Course, keyed the way the game keys them (its own pure block:
// allLines and lineKey), so each plays as a pre-recorded clip in Heart's voice (Kokoro af_heart, voices at 80%).
//   node scripts/bolt-course-lines.mjs lines.json    (then: node scripts/record-lines.mjs lines.json assets/games/bolt-course/voice)
import { readFileSync, writeFileSync } from "node:fs";

const game = readFileSync(new URL("../supabase/private-games/bolt-course.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const pure = game.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const G = new Function(pure + "\nreturn { allLines, lineKey, LEVELS, SAY, LOGIC_LINES, starsFor, isExpert, failLine, answerFor, BLOCKS, OPEN, tryLine, blockOf, keyOf, itemOf, paletteKeys };")();

export const lineKey = G.lineKey;
export const LINES = G.allLines();
export const GAME = G;
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("scripts/bolt-course-lines.mjs") && process.argv[2])
  writeFileSync(process.argv[2], JSON.stringify(LINES.map((text) => ({ key: lineKey(text), text })), null, 1));

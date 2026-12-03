// Lists every line Tell Time with Chike reads aloud (games/tell-time.html: each stop's opening line, its questions,
// hints and answers, the Clock Lab and Calendar Lab challenges, "How did you know?" and the stickers), keyed by the
// same short hash the game names its clips by.
//   node scripts/tell-time-lines.mjs > lines.json
//   node scripts/record-lines.mjs lines.json assets/games/tell-time/voice
import { readFileSync } from "node:fs";

const game = readFileSync(new URL("../games/tell-time.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const pure = game.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const S = new Function(pure + "; return { allLines, lineKey };")();

export const lines = [...new Set(S.allLines().map(t => t.trim()))];
export const lineKey = S.lineKey;
if (process.argv[1] && process.argv[1].split("\\").join("/").endsWith("tell-time-lines.mjs"))
  console.log(JSON.stringify(lines.map(text => ({ key: lineKey(text), text })), null, 1));

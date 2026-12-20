// Lists every line the lesson player (games/lesson-player.html) reads aloud in Kokoro's voice, for every lesson in
// assets/learning/lessons: each question, each answer card, "or", each hint and why, the cheers, the round lines and
// the end line, keyed the way the player names its clips (the player's voice-pure block is used as is).
//   node scripts/lesson-lines.mjs > lines.json
//   node scripts/record-lines.mjs lines.json assets/learning/voice
// record-lines.mjs says each line's "text"; here "text" is already the line as said (fractions, times, powers).
import { readFileSync, readdirSync } from "node:fs";

const player = readFileSync(new URL("../games/lesson-player.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const pure = player.split("/* BEGIN voice-pure */")[1].split("/* END voice-pure */")[0];
const V = new Function(pure + "; return { spoken, lineKey, questionLines, roundClearLine, nextUpLine, endLine, mixTipLines };")();
const roundTitle = (rd, r) => rd.type === "pop" && (!rd.title || /pop/i.test(rd.title)) ? "Gem grab" : String(rd.title || "Round " + (r + 1));

export const lines = new Set(["Good try!", "That's it!", "Great job!", "or"]);
/* the mixing bowl's tips (Frost it rounds) */
for (const t of V.mixTipLines()) lines.add(t);
const dir = new URL("../assets/learning/lessons/", import.meta.url);
for (const f of readdirSync(dir).filter(f => f.endsWith(".json"))){
  const L = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  for (const set of Object.values(L.grades || {})){
    const rounds = Array.isArray(set.rounds) ? set.rounds : [];
    let n = 0;
    rounds.forEach((rd, r) => {
      if (r > 0){ lines.add(V.roundClearLine(r)); lines.add(V.nextUpLine(roundTitle(rd, r))); }
      for (const it of rd.items || []){
        if (!it || typeof it.q !== "string") continue;
        n++;
        const type = it.type || rd.type;
        /* the answers are read in any order the cards are dealt, so each one is its own clip */
        for (const l of V.questionLines(type, it.q, it.choices || [])) lines.add(l);
        if (it.hint) lines.add(it.hint);
        if (it.why) lines.add(it.why);
        if (it.goal && it.goal.extra) lines.add(it.goal.extra);
      }
    });
    for (let k = 0; k <= n; k++) lines.add(V.endLine(k, n));
  }
}
export const lineKey = V.lineKey;
export const list = [...lines].map(t => String(t).trim()).filter(Boolean);
if (process.argv[1] && process.argv[1].split("\\").join("/").endsWith("lesson-lines.mjs"))
  console.log(JSON.stringify([...new Set(list)].map(text => ({ key: V.lineKey(text), text: V.spoken(text) })), null, 1));

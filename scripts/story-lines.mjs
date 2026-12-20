// Lists every line of the story lessons (docs/lessons/narratives/*.json, the "teach first" part of each lesson) for
// Kokoro, keyed the way the lesson player names its clips, so the friend reads each scene aloud.
//   node scripts/story-lines.mjs > story-lines.json
//   node scripts/record-lines.mjs story-lines.json assets/learning/voice
import { readFileSync, readdirSync } from "node:fs";

const player = readFileSync(new URL("../games/lesson-player.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const pure = player.split("/* BEGIN voice-pure */")[1].split("/* END voice-pure */")[0];
const V = new Function(pure + "; return { spoken, lineKey, cardLines };")();

const lines = new Set(["Show me again", "Now you try"]);
const dir = new URL("../docs/lessons/narratives/", import.meta.url);
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))){
  const L = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  for (const g of Object.values(L.grades || {})) for (const s of g.scenes || []) if (typeof s.say === "string" && s.say.trim()){ lines.add(s.say.trim()); V.cardLines(s).forEach((t) => lines.add(t)); }
}
console.log(JSON.stringify([...lines].map((text) => ({ key: V.lineKey(text), text: V.spoken(text) })), null, 1));

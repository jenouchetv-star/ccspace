// Every line the Ribbon Road voice can say (games/ribbon-road/js/lines.js), as [{key, text}] for record-lines.mjs.
//   node scripts/ribbon-road-lines.mjs > rr-lines.json
//   node scripts/record-lines.mjs rr-lines.json assets/games/ribbon-road/voice
import { readFileSync } from "node:fs";
import { buildGraph } from "../games/ribbon-road/js/town.js";
import { allLines } from "../games/ribbon-road/js/lines.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const town = read("../games/ribbon-road/data/town.json"), data = read("../games/ribbon-road/data/errands.json");
console.log(JSON.stringify(allLines(town, data.errands, data.races, buildGraph(town)), null, 1));

// Every line Mateo can say in Area and Perimeter Designer (games/area-and-perimeter-designer.html), as [{key, text}] for record-lines.mjs.
// The page's own script runs here up to its PAGE START marker (no page needed), and its allLines() lists the lines the
// way the page builds them. A line missed here is only silent in the lesson: its words still show.
//   node scripts/area-and-perimeter-designer-lines.mjs > area-and-perimeter-designer-lines.json
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../games/area-and-perimeter-designer.html", import.meta.url), "utf8");
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes("/* PAGE START"));
const body = main.slice(0, main.indexOf("/* PAGE START"));

const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 },
  matchMedia: () => ({ matches: true }), document: stub(), window: {}, location: { origin: "", search: "" },
  localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {} };
vm.createContext(ctx);
vm.runInContext(body + "\nglobalThis.__lines = [...allLines()].map((t) => ({ key: lineKey(t), text: spoken(t) }));", ctx);
const lines = ctx.__lines, keys = new Map();
for (const l of lines){ if (keys.has(l.key) && keys.get(l.key) !== l.text) throw new Error("clip name clash: " + l.text); keys.set(l.key, l.text); }
process.stdout.write(JSON.stringify(lines, null, 1) + "\n");
console.error(lines.length + " lines");

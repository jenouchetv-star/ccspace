// Every line Kiyah can say in the Shapes lesson (games/shapes.html), as [{key, text}] for record-lines.mjs.
// The page's own script runs here (its shape lists, its a/an and its clip names), with the lines built the way the
// page builds them. A line missed here is only silent in the lesson: its words still show.
//   node scripts/shapes-lines.mjs > shapes-lines.json
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../games/shapes.html", import.meta.url), "utf8");
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes('const NAME = "Kiyah"'));
const body = main.slice(0, main.indexOf("const PARTS = "));   /* the shapes and helpers only, no page start */

const ENUM = `
const L = new Set(), add = (t) => L.add(t);
const word = { faces: "faces", edges: "edges", verts: "vertices" };
const solids = SOLIDS, counts = (s) => solidCounts(s);
/* Part 1 */
for (const s of FLAT){
  add(s.pts ? \`Watch me draw \${aN(s)}. Count the sides with me!\` : \`\${AN(s)} is one smooth line. Watch!\`);
  add(\`\${AN(s)}! \${s.note}\`);
  if (!s.pts) add(\`\${AN(s)} has no corners. It is round!\`);
}
const sideNs = [...new Set(POLY.map((s) => s.pts.length))];
for (const n of sideNs) for (let i = 1; i <= n; i++){ add(String(i) + (i === n ? \`! \${n} sides.\` : "")); add(\`Corner \${i}\` + (i === n ? \`. \${n} corners!\` : "")); }
for (let i = 1; i <= 8; i++){ add(\`Corner \${i}\`); add(\`Side \${i}\`); }
add("Now it fills with color.");
/* Part 2 */
for (const s of solids){
  const c = counts(s);
  add(\`\${AN(s)} is a solid shape. Watch me sketch it, then see it come to life!\`);
  add(\`\${AN(s)}! Drag it to spin it around.\`);
  add(\`\${c.faces} faces!\`); add(\`\${c.edges} edges!\`); add(\`\${c.verts} vertices!\`);
}
["Some edges hide in the back. I draw those with little dashes.", "Now it's solid!", "A face is a flat side. Let's count them!",
  "An edge is where two faces meet. Let's count!", "A vertex is a corner where edges meet. Let's count!"].forEach(add);
/* Part 3: questions, right answers, hints, the end */
["How many sides does it have?", "How many corners does it have?", "How many pairs of parallel sides?", "How many faces does it have?",
  "How many edges does it have?", "How many vertices does it have?", "Is it flat or solid?", "What is this shape called?"].forEach(add);
const right = (why) => add("You got it! " + why);
for (const s of POLY){
  const n = s.pts.length, p = parallelPairs(s.pts).length;
  right(\`\${AN(s)} has \${n} sides.\`); right(\`\${AN(s)} has \${n} corners.\`);
  right(p ? \`\${AN(s)} has \${p} pair\${p > 1 ? "s" : ""} of sides that go the same way.\` : \`No two sides of \${aN(s)} go the same way.\`);
}
for (const s of solids){
  const c = counts(s);
  for (const t of ["faces", "edges", "verts"]) right(\`\${AN(s)} has \${c[t]} \${word[t]}.\`);
  add(\`It has \${c.faces} faces and \${c.verts} vertices. How many edges?\`);
  right(\`\${c.faces} + \${c.verts} − 2 = \${c.edges} edges.\`);
}
for (const s of [...FLAT, ...ALL_SOLIDS]){
  right(isFlat(s) ? \`\${AN(s)} is flat. You can draw it right on paper.\` : \`\${AN(s)} is solid. You could hold it in your hand.\`);
  right(\`It is \${aN(s)}.\`);
  add("Not quite. Try again! " + (isFlat(s) ? (s.pts ? \`It has \${s.pts.length} sides.\` : s.note) : (s.curved ? s.note : \`Its faces: \${s.faces}.\`)));
}
const HINT = { sides: "Count with me, one at a time.", parallel: "Parallel sides go the same way, like train tracks.",
  faces: "Count the flat faces. Don't forget the ones in the back!", edges: "Count the lines. The dashed ones hide in the back.",
  verts: "Count the corners, front and back.", euler: "Faces plus vertices, then take away 2.", sort: "Flat shapes lie on the paper. Solid shapes have a back you can't see." };
for (const h of Object.values(HINT)) add("Not quite. Try again! " + h);
for (const t of ["edges", "verts"]) add("Not quite. Try again! " + HINT[t] + " Turn it to check.");
add("Not quite. Try again! " + HINT.faces + " Turn it to check.");
for (let k = 1; k <= 8; k++) add(\`Not quite. Try again! You can see \${k} faces now. Turn it to find the rest!\`);
for (let k = 0; k <= 5; k++) for (const end of ["", " You're ready for harder shapes!", " Let's try another round together."]) add(\`You got \${k} of 5 on the first try! You earned the Side Counter badge.\` + end);
/* Part 3 lessons */
for (const [, idea] of Object.values(TEACH3)) void idea;
for (const s of POLY){
  const n = s.pts.length, p = parallelPairs(s.pts).length;
  for (const t of ["sides", "corners", "parallel"]) add(TEACH3[t][1] + \` Watch me draw \${aN(s)}.\`);
  add(\`\${n} sides! I count each side once, all the way around. \${AN(s)} has \${n} sides.\`);
  add(\`\${n} corners! A flat shape has as many corners as it has sides.\`);
  if (p) add(\`\${AN(s)} has \${p} pair\${p > 1 ? "s" : ""} of parallel sides.\`);
}
add("These two sides go the same way. They would never meet. That is 1 pair.");
for (let k = 1; k < 4; k++) add(\`Here is pair \${k + 1}. These two go the same way too.\`);
["Every shape has a name. Let's say them together.", "Look at the sides, corners and faces to tell them apart.",
  "Flat shapes lie flat on the paper, like a drawing.", "Solid shapes are things you can hold. They have a front, a back and sides.",
  "Shading and dashed lines show the parts you can't see. That means solid!", "Take away 2.", "More faces hide in the back. Let's turn it!",
  "The dashed lines hide in the back. They count too!", "The dashed dots hide in the back. They count too!", "You can turn any solid to check its back.",
  "Your turn! Tap Now you try."].forEach(add);
for (const s of [...FLAT, ...ALL_SOLIDS]) add(s.name + (s.pts ? \`: \${s.pts.length} sides.\` : "."));
for (const s of solids){
  const c = counts(s);
  add(\`Here is a trick for solids with flat faces. Let's try it on \${aN(s)}.\`);
  add(\`\${AN(s)} has \${c.faces} faces.\`); add(\`Add its \${c.verts} vertices.\`); add(\`That makes \${c.edges}. \${AN(s)} has \${c.edges} edges!\`);
  for (const t of ["faces", "edges", "verts"]){ add(TEACH3[t][1] + \` Let's count them on \${aN(s)}.\`); add(\`\${c[t]} \${word[t]}! \${AN(s)} has \${c[t]} \${word[t]}.\`); }
}
/* Part 4 */
for (const o of OBJECTS){
  const s = byId(o.shape);
  add(\`Which one is \${aN(s)}?\`); add(\`What shape is the \${o.name.toLowerCase()}?\`); add(o.why);
  add("Not quite. Try again! " + (isFlat(s) ? (s.pts ? \`Look for \${s.pts.length} sides.\` : s.id === "circle" ? "Look for something round with no corners." : "Look for a stretched circle.") : SOLID_HINT[s.id]));
}
for (let k = 0; k <= 5; k++) add(\`You matched \${k} of 5 on the first try! You earned the Match Master badge.\`);
["Shapes are all around us. Let me show you how to spot them.", "Look at the outline. Count the sides, or check if it is flat or solid."].forEach(add);
/* Part 5 */
let most = 0;
for (const s of DRAW){
  let total, hidden = 0;
  if (s.flat) total = s.flat.length;
  else { const { V, F } = s.make(), E = edgesOf(F), front = F.map((f) => { const n = newell(V, f); return n[0] * VIEW[0] + n[1] * VIEW[1] + n[2] * VIEW[2] > 1e-6; });
    total = E.filter((e) => e.faces.some((fi) => front[fi])).length; hidden = E.length - total; }
  most = Math.max(most, total);
  add(s.flat ? \`Your turn! Join the dots to draw \${aN(s)}.\` : \`Your turn! Draw \${aN(s)}. Drag from one dot to the next.\`);
  add(s.flat ? \`You drew \${aN(s)} with \${total} sides!\` : \`You drew \${aN(s)}! \${total} edges you can see and \${hidden} hiding in the back.\`);
}
for (let k = 1; k < most; k++) add(\`\${k}! Keep going.\`);
["You drew that one already. Find another!", "Not quite. Try again! Follow the shape's edge.", "You did it!",
  "Now I'll add the edges that hide in the back, with little dashes.", "And now it's solid!", "Now it fills with color!"].forEach(add);
/* the badges */
for (const t of Object.values(BADGE_LINE)) add(t);
/* the clip is named from the line as shown; the recording reads the signs as words */
const aloud = (t) => spoken(t).replace(/ [+] /g, " plus ").replace(/ − /g, " minus ");
globalThis.__lines = [...L].map((text) => ({ key: lineKey(text), text: aloud(text) }));
`;

const stub = () => new Proxy(function(){}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : stub()), apply: () => stub() });
const ctx = { console, Math, JSON, Map, Set, Promise, setTimeout, performance: { now: () => 0 },
  matchMedia: () => ({ matches: true }), document: stub(), window: {}, location: { origin: "" },
  localStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame() {}, THREE: stub() };
vm.createContext(ctx);
vm.runInContext(body + ENUM, ctx);
const lines = ctx.__lines, keys = new Map();
for (const l of lines){ if (keys.has(l.key) && keys.get(l.key) !== l.text) throw new Error("clip name clash: " + l.text); keys.set(l.key, l.text); }
process.stdout.write(JSON.stringify(lines, null, 1) + "\n");
console.error(lines.length + " lines");

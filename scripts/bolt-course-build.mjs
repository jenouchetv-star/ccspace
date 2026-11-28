// Bolt's Obstacle Course is one sealed file (supabase/private-games/bolt-course.html), uploaded to the database like the
// other family-account games, so it carries its own copies of the rules (assets/lib/boltCourse.js, tested in
// test/boltCourse.test.js) and the levels (assets/games/bolt-course/levels.json). This puts fresh copies between the
// BOLT-LOGIC and BOLT-LEVELS markers. test/boltCourseGame.test.js fails when a copy is stale.
//   node scripts/bolt-course-build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL("../" + p, import.meta.url);
const GAME = "supabase/private-games/bolt-course.html";

export function logicCopy() { return readFileSync(at("assets/lib/boltCourse.js"), "utf8").replace(/\r\n/g, "\n").trim(); }
export function levelsCopy() {
  const { levels } = JSON.parse(readFileSync(at("assets/games/bolt-course/levels.json"), "utf8"));
  return "[\n" + levels.map((l) => JSON.stringify(l)).join(",\n") + "\n]";
}
export function build(html) {
  return html.replace(/\r\n/g, "\n")
    .replace(/\/\*BOLT-LOGIC-START\*\/[\s\S]*?\/\*BOLT-LOGIC-END\*\//, () => "/*BOLT-LOGIC-START*/\n" + logicCopy() + "\n/*BOLT-LOGIC-END*/")
    .replace(/\/\*BOLT-LEVELS-START\*\/[\s\S]*?\/\*BOLT-LEVELS-END\*\//, () => "/*BOLT-LEVELS-START*/" + levelsCopy() + "/*BOLT-LEVELS-END*/");
}
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("scripts/bolt-course-build.mjs")) {
  const before = readFileSync(at(GAME), "utf8"), after = build(before);
  writeFileSync(at(GAME), after);
  console.log(before.replace(/\r\n/g, "\n") === after ? "already up to date" : "updated " + GAME + " (" + Math.round(after.length / 1024) + " KB)");
}

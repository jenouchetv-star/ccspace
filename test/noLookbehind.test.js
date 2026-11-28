// Safari before 16.4 (older iPhones and iPads) can't read a regex lookbehind, (?<=...) or (?<!...). In a module that
// is a syntax error, and the site loads its libraries as one module group, so one such regex anywhere stops all of
// them: siteGrade() then throws and no game or Studio app opens (2026-11-28, writer.js). None may come back.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
function files(dir, ok){
  const out = [];
  for (const name of readdirSync(join(ROOT, dir))){
    const rel = dir + "/" + name, st = statSync(join(ROOT, rel));
    if (st.isDirectory()) out.push(...files(rel, ok));
    else if (ok(name)) out.push(rel);
  }
  return out;
}
const shipped = ["index.html", "sw.js"]
  .concat(files("assets", (n) => /\.(m?js|html)$/.test(n)))
  .concat(files("games", (n) => /\.html$/.test(n)));

describe("no regex lookbehind in anything the site ships", () => {
  it("finds the files to check", () => { expect(shipped.length).toBeGreaterThan(20); });
  for (const f of shipped){
    it(f, () => {
      const hits = readFileSync(join(ROOT, f), "utf8").split("\n")
        .map((line, i) => [i + 1, line]).filter(([, line]) => /\(\?<[=!]/.test(line)).map(([n]) => n);
      expect(hits, "lookbehind on line(s) " + hits.join(", ")).toEqual([]);
    });
  }
});

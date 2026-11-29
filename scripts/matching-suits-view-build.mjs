// Stack 'Em Up!: the picture of the table on a player's phone (owner, 2026-11-30: "When I hit join the table ... I need
// to see the table on my mobile device", "can the game look the same as the main game table for those who scanned the
// QR code?"). The phone page (games/matching-suits-player.html) shows games/matching-suits-view.html: this script makes
// it from the table screen (supabase/private-games/matching-suits.html, a family-account game in the database) with
// VIEW switched on and the room code left out (everything between HOST-ONLY markers), so the public copy can draw and
// replay the table but can't open a room or start a game. test/matchingSuitsView.test.js fails when the copy is stale.
//   node scripts/matching-suits-view-build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL("../" + p, import.meta.url);
export const TABLE = "supabase/private-games/matching-suits.html";
export const VIEW_FILE = "games/matching-suits-view.html";

export function buildView(table) {
  let html = table.replace(/\r\n/g, "\n");
  html = html.replace(/\/\*HOST-ONLY-START\*\/[\s\S]*?\/\*HOST-ONLY-END\*\//g, "/* (the table screen's room code is left out here) */");
  html = html.replace(/<title>[^<]*<\/title>/, "<title>Stack 'Em Up!: The Table</title>\n<meta name=\"robots\" content=\"noindex\">");
  html = html.replace('<script type="importmap">', "<script>window.STACK_VIEW = true;</script>\n<script type=\"importmap\">");
  return "<!-- Made by scripts/matching-suits-view-build.mjs from " + TABLE + ". Don't edit this copy: edit the table and run the script. -->\n" + html;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("scripts/matching-suits-view-build.mjs")) {
  const out = buildView(readFileSync(at(TABLE), "utf8"));
  let before = ""; try { before = readFileSync(at(VIEW_FILE), "utf8").replace(/\r\n/g, "\n"); } catch (_e) {}
  writeFileSync(at(VIEW_FILE), out);
  console.log(before === out ? "already up to date" : "wrote " + VIEW_FILE + " (" + Math.round(out.length / 1024) + " KB)");
}

// Security review SEC-14 (AF8): game rooms get longer codes, rooms that stop taking new players, and short messages.
// Every room game carries the same "room-safety" block (only ROOM_MSG_MAX differs), so this file pins it for all of
// them at once: the code maker (crypto, 8 characters, no lookalikes), the typed-code reader, the 3-hour check and the
// message-size guard, plus that each host really uses them. Play on your TV's pairing code (tv-link) is pinned at the end.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const START = "/* BEGIN room-safety";
const END = "/* END room-safety */";

/* file -> what it is, and the message limit picked from what the game really sends */
const ROOMS = {
  "games/chrono-billiards.html":                    { host: true,  max: 1024 },
  "games/Doodle-Dash.html":                         { host: true,  max: 1024 },
  "games/maze-quest.html":                          { host: true,  max: 512 },
  "games/pathbuilder.html":                         { host: true,  max: 512 },
  "games/write-with-yuna.html":                     { host: true,  max: 131072 },
  "games/write-with-yuna-pad.html":                 { host: false, max: 131072 },
  "games/lunar-salvage-remote.html":                { host: false, max: 512 },
  "games/matching-suits-player.html":               { host: false, max: 1024 },
  "games/matching-suits-view.html":                 { host: false, max: 1024 },
  "supabase/private-games/matching-suits.html":     { host: true,  max: 1024 },
  "supabase/private-games/remote-lunar-salvage.html": { host: true, max: 512 },
  "supabase/private-games/chikes-gravity-four.html": { host: true,  max: 512 },
  "supabase/portal-gravity-four.sql":               { host: true,  max: 512 },
};

function blockOf(src){
  const a = src.indexOf(START), b = src.indexOf(END);
  expect(a).toBeGreaterThan(-1);
  expect(b).toBeGreaterThan(a);
  expect(src.indexOf(START, a + 1)).toBe(-1);   // one block per page
  return src.slice(a, b + END.length);
}
const shape = (block) => block.split(/\r?\n/).map((l) => l.trim().replace(/ {2,}/g, " ")).filter(Boolean)
  .map((l) => l.replace(/^const ROOM_MSG_MAX = \d+;/, "const ROOM_MSG_MAX = N;")).join("\n");
const load = (block) => new Function(block + "; return { ROOM_ALPHABET, ROOM_CODE_LEN, ROOM_MAX_MS, ROOM_MSG_MAX, makeRoomCode, readRoomCode, formatRoomCode, roomClosed, msgTooBig, clampNum };")();

const HOUR = 60 * 60 * 1000;
const reference = shape(blockOf(read("games/chrono-billiards.html")));

describe.each(Object.entries(ROOMS))("%s", (file, want) => {
  const src = read(file);
  const block = blockOf(src);
  const R = load(block);

  it("carries the same room-safety block as every other room game", () => {
    expect(shape(block)).toBe(reference);
    expect(R.ROOM_MSG_MAX).toBe(want.max);
  });

  it("makes 8-character codes with crypto from 32 letters and numbers that don't look alike", () => {
    expect(block).toContain("crypto.getRandomValues(new Uint8Array(ROOM_CODE_LEN))");
    expect(block).not.toContain("Math.random");
    expect(R.ROOM_ALPHABET).toHaveLength(32);
    expect(new Set(R.ROOM_ALPHABET).size).toBe(32);
    expect(R.ROOM_ALPHABET).not.toMatch(/[IO01]/);
    expect(R.ROOM_CODE_LEN).toBe(8);   // 32^8 = 2^40
    const seen = new Set();
    for (let i = 0; i < 300; i++){
      const c = R.makeRoomCode();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      expect(R.readRoomCode(c)).toBe(c);
      seen.add(c);
    }
    expect(seen.size).toBe(300);
  });

  it("reads a typed code in any case, with spaces or dashes, and nothing else", () => {
    expect(R.readRoomCode("abcd 2345")).toBe("ABCD2345");
    expect(R.readRoomCode(" AB-CD-23-45 ")).toBe("ABCD2345");
    expect(R.formatRoomCode("ABCD2345")).toBe("ABCD 2345");
    for (const bad of ["ABCD234", "ABCD23456", "ABCO2345", "ABCD2341", "ABC234", "482913", "WXYZ", "", null, undefined, "ABCD<345"]){
      expect(R.readRoomCode(bad)).toBe(null);
    }
  });

  it("closes a room to new players 3 hours after it was made", () => {
    const made = 1_700_000_000_000;
    expect(R.ROOM_MAX_MS).toBe(3 * HOUR);
    expect(R.roomClosed(made, made)).toBe(false);
    expect(R.roomClosed(made, made + 3 * HOUR - 1)).toBe(false);
    expect(R.roomClosed(made, made + 3 * HOUR)).toBe(true);
    expect(R.roomClosed(0, made)).toBe(true);           // no room made yet: nobody gets in
    expect(R.roomClosed(undefined, made)).toBe(true);
  });

  it("ignores a message longer than the limit, or one that can't be measured", () => {
    expect(R.msgTooBig({ t: "hi", i: "abc" })).toBe(false);
    expect(R.msgTooBig({ t: "x", s: "a".repeat(want.max) })).toBe(true);
    expect(R.msgTooBig({ s: "a".repeat(want.max - 8) })).toBe(false);   // {"s":"..."} is exactly the limit
    expect(R.msgTooBig({ s: "a".repeat(want.max - 7) })).toBe(true);
    expect(R.msgTooBig({ t: "hi" }, 4)).toBe(true);
    expect(R.msgTooBig(undefined)).toBe(true);
    const loop = {}; loop.me = loop;
    expect(R.msgTooBig(loop)).toBe(true);
    expect(R.msgTooBig({ n: 10n })).toBe(true);
    expect(R.clampNum("7", 0, 5, 1)).toBe(5);
    expect(R.clampNum(-3, 0, 5, 1)).toBe(0);
    expect(R.clampNum("x", 0, 5, 1)).toBe(1);
    expect(R.clampNum(Infinity, 0, 5, 1)).toBe(1);
  });

  if (want.host){
    it("the host makes its codes with makeRoomCode, turns away new players once closed, and checks every message's size", () => {
      const outside = src.replace(block, "");
      expect(outside).toMatch(/makeRoomCode\(\)/);
      expect(outside).toMatch(/roomClosed\(/);
      expect(outside).toMatch(/msgTooBig\(/);
      expect(outside).toMatch(/madeAt\s*=\s*Date\.now\(\)/);
    });
  } else {
    it("the phone reads every code through readRoomCode", () => {
      const outside = src.replace(block, "");
      expect(outside).toMatch(/readRoomCode\(/);
    });
  }
});

describe("no room game still makes the old short codes", () => {
  it("the old 4- and 6-character makers are gone", () => {
    expect(read("games/chrono-billiards.html")).not.toContain("function makeCode(n)");
    expect(read("games/chrono-billiards.html")).not.toContain('placeholder="123 456"');
    expect(read("games/lunar-salvage-remote.html")).not.toContain('maxlength="6"');
    expect(read("games/write-with-yuna-pad.html")).not.toContain('placeholder="000000"');
    expect(read("games/matching-suits-player.html")).not.toContain("The 4 letters on the big screen");
    expect(read("supabase/private-games/chikes-gravity-four.html")).not.toContain('placeholder="6 digits"');
    for (const f of ["games/Doodle-Dash.html", "games/maze-quest.html", "games/pathbuilder.html"]){
      expect(read(f)).not.toContain('placeholder="ABC 234"');
    }
  });
  it("the Gravity 4 copy in the SQL matches the private game file's room-safety block", () => {
    expect(blockOf(read("supabase/portal-gravity-four.sql"))).toBe(blockOf(read("supabase/private-games/chikes-gravity-four.html")));
  });
});

describe("Play on your TV pairing (tv-link)", () => {
  const fn = read("supabase/functions/tv-link/index.ts");
  it("codes last 10 minutes, are used once, and the length lives in one place", () => {
    expect(fn).toContain("const CODE_MINUTES = 10;");
    expect(fn).toMatch(/const CODE_LEN = \d;/);
    expect(fn).toContain("while (c.length < CODE_LEN)");
    expect(fn).not.toMatch(/length !== 4/);
    expect(fn).toContain('await db.from("tv_links").delete().eq("code", code);   // handed over once');
  });
  it("refuses a request body longer than 2 KB before reading it as JSON", () => {
    expect(fn).toContain("const BODY_MAX = 2048;");
    expect(fn).toContain("if (raw.length > BODY_MAX) return json({ error: \"Request too large\" }, 413);");
    expect(fn).not.toContain("await req.json()");
  });
});

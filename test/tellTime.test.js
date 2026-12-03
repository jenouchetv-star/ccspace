// Tell Time with Chike (games/tell-time.html; owner, 2026-12-03: "Create an interactive lesson on Time using an
// interactive clock to an interactive calendar", PRD "Telling Time" v1.2, draft docs/mockups/lessons/lessons-and-time-draft.html).
// The clock math, the trails and every round's answer live in the game's pure block, so they are tested here directly.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { answerFromMessage } from "../assets/lib/progress.js";
import { lines as SCRIPT_LINES, lineKey as scriptKey } from "../scripts/tell-time-lines.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const game = read("games/tell-time.html");
const pure = game.split("/* BEGIN pure */")[1].split("/* END pure */")[0];
const TT = new Function(pure + "; return { minuteAngle, hourAngle, setMinuteFromAngle, setHourFromAngle, addMinutes, T, sameTime, fmt, timeWords, minutesWords, sky, daysIn, firstDow, daysBetween, weekdaysIn, clockLook, levelOf, gradeFrom, STOPS, TRAILS, SKILL, nextLevel, streakAfter, allLines, lineKey, speechOf, REASONS };")();
const index = read("index.html");

const allRounds = () => Object.entries(TT.STOPS).flatMap(([id, s]) => (s.levels || []).flatMap((lv, l) => lv.map((r, i) => ({ id, l, i, r }))));

describe("the clock", () => {
  it("puts the hands at the PRD's angles: the hour hand moves with the minutes", () => {
    expect(TT.minuteAngle({ h: 3, m: 0 })).toBe(0);
    expect(TT.hourAngle({ h: 3, m: 0 })).toBe(90);
    expect(TT.minuteAngle({ h: 2, m: 50 })).toBe(300);
    expect(TT.hourAngle({ h: 2, m: 50 })).toBe(85);   /* almost on the 3, never on it */
    expect(TT.hourAngle({ h: 15, m: 30 })).toBe(105);
  });
  it("snaps the dragged long hand and carries the hour across 12 both ways", () => {
    expect(TT.setMinuteFromAngle({ h: 4, m: 0 }, 92, 5)).toEqual({ h: 4, m: 15 });
    expect(TT.setMinuteFromAngle({ h: 4, m: 0 }, 80, 30)).toEqual({ h: 4, m: 0 });
    expect(TT.setMinuteFromAngle({ h: 4, m: 0 }, 170, 30)).toEqual({ h: 4, m: 30 });
    expect(TT.setMinuteFromAngle({ h: 4, m: 55 }, 6, 1)).toEqual({ h: 5, m: 1 });
    expect(TT.setMinuteFromAngle({ h: 4, m: 2 }, 354, 1)).toEqual({ h: 3, m: 59 });
    expect(TT.setMinuteFromAngle({ h: 23, m: 58 }, 3, 1)).toEqual({ h: 0, m: 1 });
  });
  it("moves the short hand alone to an hour for kindergarten, keeping morning or afternoon", () => {
    expect(TT.setHourFromAngle({ h: 9, m: 0 }, 60)).toEqual({ h: 2, m: 0 });
    expect(TT.setHourFromAngle({ h: 14, m: 0 }, 0)).toEqual({ h: 12, m: 0 });
  });
  it("adds minutes around the day, and says times the way kids hear them", () => {
    expect(TT.addMinutes({ h: 23, m: 50 }, 20)).toEqual({ h: 0, m: 10 });
    expect(TT.addMinutes({ h: 0, m: 5 }, -10)).toEqual({ h: 23, m: 55 });
    expect(TT.timeWords(TT.T("7:00"))).toBe("seven o'clock");
    expect(TT.timeWords(TT.T("8:30"))).toBe("half past eight");
    expect(TT.timeWords(TT.T("10:05"))).toBe("ten oh five");
    expect(TT.timeWords(TT.T("12:45"))).toBe("twelve forty-five");
    expect(TT.fmt(TT.T("19:15"), true)).toBe("7:15 p.m.");
    expect(TT.fmt(TT.T("0:20"), true)).toBe("12:20 a.m.");
    expect(TT.minutesWords(75)).toBe("1 hour and 15 minutes");
    expect(TT.minutesWords(35)).toBe("35 minutes");
  });
  it("only counts a.m. and p.m. when the round asks for them", () => {
    expect(TT.sameTime(TT.T("7:15"), TT.T("19:15"), false)).toBe(true);
    expect(TT.sameTime(TT.T("7:15"), TT.T("19:15"), true)).toBe(false);
  });
  it("shows less help as the grades go up (PRD 7)", () => {
    expect(TT.clockLook(0)).toMatchObject({ labels: true, ring: false, ticks: false, ampm: false, snap: 30 });
    expect(TT.clockLook(2)).toMatchObject({ ring: true, ticks: false, ampm: true, snap: 5 });
    expect(TT.clockLook(3)).toMatchObject({ ticks: true, snap: 1 });
    expect(TT.clockLook(4).labels).toBe(false);
  });
  it("paints the sky by the time of day", () => {
    expect(TT.sky(TT.T("7:30")).name).toBe("Morning");
    expect(TT.sky(TT.T("13:00")).name).toBe("Afternoon");
    expect(TT.sky(TT.T("21:00")).night).toBe(true);
  });
});

describe("the calendar", () => {
  it("knows the story months", () => {
    expect(TT.daysIn(2026, 11)).toBe(31);
    expect(TT.firstDow(2026, 11)).toBe(2);   /* December 1, 2026 is a Tuesday */
    expect(TT.daysIn(2027, 1)).toBe(28);
    expect(TT.daysBetween({ y: 2026, m: 11, d: 28 }, { y: 2027, m: 0, d: 4 })).toBe(7);
    expect(TT.weekdaysIn(2027, 2)).toBe(23);
  });
});

describe("the trails", () => {
  it("each grade goes from the clock to the calendar, 5 or 6 stops, starting in Clock Lab", () => {
    for (let g = 0; g <= 5; g++){
      const t = TT.TRAILS[g];
      expect(t.length).toBeGreaterThanOrEqual(5);
      expect(t[0]).toBe("clocklab");
      for (const id of t) expect(TT.STOPS[id], id).toBeTruthy();
      expect(TT.STOPS[t[t.length - 1]].cal, "grade " + g + " ends on a calendar").toBe(true);
    }
  });
  it("6th grade plays as 5th, and the report's levels match the site", () => {
    expect(TT.gradeFrom(6)).toBe(5);
    expect([0, 1, 2, 3, 4, 5].map(TT.levelOf)).toEqual(["k1", "k1", "g23", "g23", "g45", "g45"]);
  });
  it("steps up after two right, down after two wrong", () => {
    expect(TT.nextLevel(0, 2, 1)).toBe(1);
    expect(TT.nextLevel(1, 2, 1)).toBe(1);
    expect(TT.nextLevel(1, -2, 1)).toBe(0);
    expect(TT.streakAfter(1, true)).toBe(2);
    expect(TT.streakAfter(1, false)).toBe(-1);
  });
});

describe("every round", () => {
  it("has a question, a why and a hint, and its right answer is one of the choices", () => {
    for (const { id, r } of allRounds()){
      expect(typeof r.q, id).toBe("string");
      expect(r.why, id + " " + r.q).toMatch(/^Yes! /);
      expect(typeof r.hint, id).toBe("string");
      if (r.choices) expect(r.choices.map(c => JSON.stringify(c)), id + " " + r.q).toContain(JSON.stringify(r.answer));
      if (r.choices) expect(new Set(r.choices.map(c => JSON.stringify(c))).size, id + " " + r.q).toBe(r.choices.length);
    }
  });
  it("works out the sums itself: number line jumps, schedules and day counts", () => {
    const jumps = TT.STOPS.elapsed.levels[0][0];
    expect(jumps.mins).toBe(45);
    expect(jumps.answer).toBe("45 minutes");
    const plan = TT.STOPS.schedule.levels[0][0];
    expect(TT.fmt(plan.end)).toBe("10:10");
    const party = TT.STOPS.party.levels[0][0];
    expect(party.answer).toBe("6 days");
  });
  it("has no em dashes and never says he or she about a child", () => {
    for (const l of TT.allLines()){
      expect(l).not.toMatch(/—/);
      expect(l).not.toMatch(/\b(he|she|his|her|him)\b/i);
    }
  });
});

describe("answers for the progress report", () => {
  it("posts answers the site accepts", () => {
    expect(game).toContain('const GAME_ID = "lesson-tell-time";');
    const qid = ("tt-g4-detective4-1-2").slice(0, 40);
    const a = answerFromMessage({ ccsAnswer: { game: "lesson-tell-time", qid, subject: "math", level: "g45", correct: true, question: "Q", answer: "A", why: "W", given: "A", tries: 1, hints: 0, skill: TT.SKILL.elapsed } });
    expect(a).toBeTruthy();
    expect(game).toContain('toParent({ ccsAnswer: { game: GAME_ID, qid, subject: "math", level: levelOf(G.grade)');
  });
  it("names every skill the way the PRD does", () => {
    expect(Object.values(TT.SKILL)).toContain("Telling time to the half hour");
    expect(Object.values(TT.SKILL)).toContain("Reading a calendar");
  });
});

describe("the page", () => {
  it("shows no grade buttons once a child is picked (owner, 2026-12-01)", () => {
    expect(game).toContain("const CHILD_PICKED = CCS_CHILD_GRADE !== null;");
    expect(game).toContain('$("grades").hidden = CHILD_PICKED; $("who").hidden = CHILD_PICKED;');
  });
  it("makes no sound effects in code (owner, 2026-11-30)", () => {
    expect(game).not.toMatch(/AudioContext|createOscillator/);
  });
  it("is on the Lessons page in Math, opening its own file", () => {
    expect(index).toContain('{ id:"tell-time", title:"Tell Time with Chike", friend:"chike", subject:"math", icon:"alarm-clock", path:"games/tell-time.html"');
    expect(index).toMatch(/const LESSONS_READY = \[[^\]]*"tell-time"/);
  });
});

describe("Chike's voice", () => {
  it("the lines script lists the game's own lines, keyed the same way", () => {
    expect(SCRIPT_LINES.length).toBeGreaterThan(200);
    expect(SCRIPT_LINES).toContain("Today I learned that half past and thirty mean the same time.");
    expect(scriptKey("Hello")).toBe(TT.lineKey("Hello"));
    const r = TT.STOPS.lunch.levels[0][0];
    expect(SCRIPT_LINES).toContain(TT.speechOf(r, false));
  });
  it("every line has its clip once recorded", () => {
    const dir = "assets/games/tell-time/voice/";
    if (!existsSync(new URL("../" + dir, import.meta.url))) return;
    const missing = SCRIPT_LINES.filter(t => !existsSync(new URL("../" + dir + scriptKey(t) + ".mp3", import.meta.url)));
    expect(missing).toEqual([]);
  });
});

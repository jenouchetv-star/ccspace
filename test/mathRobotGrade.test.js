// Grade adjust: Robo Math Buddy (subscribers only, opened as a sealed srcdoc) starts at the picked child's grade.
// The site sets window.CCS_GRADE before the game's scripts; the buddy teaches Kindergarten to 5th grade.
// The chat is run here for real: the start-up memory block plus the conversation functions, with the screen stubbed.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../supabase/private-games/math-robot.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** One function of the game's main script, from its name to its closing brace at two-space indent. */
function fnText(name) {
  const start = html.indexOf("  function " + name + "(");
  return html.slice(start, html.indexOf("\n  }\n", start) + 4);
}
const startBlock = html.slice(html.indexOf("  const CCS_CHILD_GRADE"), html.indexOf("\n", html.indexOf("  var GRADES = ")) + 1);
const askMenu = html.slice(html.indexOf("  var ASK_MENU"), html.indexOf("\n", html.indexOf("  var ASK_MENU")) + 1);

/** Opens the buddy with this grade passed (undefined: none) and what this computer remembers; returns a chat to talk to. */
function openBuddy(grade, remembered = null, name, store = new Map(remembered ? [["robo-math-buddy", JSON.stringify(remembered)]] : [])) {
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const said = [];
  const code = startBlock.replace("  if (FORGET_NAME) save();\n", "") + fnText("greeting") + fnText("cleanName") + fnText("readGrade") + askMenu + fnText("startChat") + fnText("respond")
    + "; return { mem: () => mem, state: () => state, respond, save, CHILD_GRADE, KEY, FIRST_VISIT };";
  const win = Object.assign(grade === undefined ? {} : { CCS_GRADE: grade }, name === undefined ? {} : { CCS_NAME: name });
  const api = new Function("window", "location", "localStorage", "say", "mood", "showOnBoard", "scores", "askQuestion",
    code)(win, { search: "" }, localStorage, (t) => said.push(t), () => {}, () => {}, () => {}, () => {});
  return { ...api, said, store, hear: (t) => api.respond(t, t.toLowerCase()) };
}

describe("Robo Math Buddy: no child's name (owner, 2026-12-31: remove the name feature)", () => {
  it("never asks a name: with a grade it goes straight to the chat", () => {
    const b = openBuddy(3, null, "Maya");
    expect(b.mem()).not.toHaveProperty("name");
    expect(b.mem().grade).toBe(3);
    expect(b.state().phase).toBe("chat");
    expect(b.FIRST_VISIT).toBe(true);
    expect(html).not.toMatch(/CCS_NAME|CHILD_NAME|askName|nametag|mem\.name/);
    expect(html).not.toMatch(/first name or a nickname/);
  });
  it("without a grade it asks only the grade", () => {
    const b = openBuddy(undefined);
    expect(b.state().phase).toBe("askGrade");
    b.hear("3rd grade");
    expect(b.mem().grade).toBe(3);
    expect(b.state().phase).toBe("chat");
    expect(b.said.at(-1)).toMatch(/^3rd grade! Got it\. Good (morning|afternoon|evening)!/);
  });
  it("a name told in the chat is not kept or repeated", () => {
    const b = openBuddy(2);
    b.hear("My name is Maya");
    expect(b.said.at(-1)).toMatch(/^Nice to meet you! What would you like to do\?/);
    expect(b.said.join(" ")).not.toContain("Maya");
    expect(JSON.stringify(b.mem())).not.toContain("Maya");
  });
  it("a name remembered by an older version is wiped from this computer, and the rest is kept", () => {
    expect(html).toContain('if ("name" in saved) FORGET_NAME = true;');
    expect(html).toContain("  if (FORGET_NAME) save();\n");
    const b = openBuddy(undefined, { name: "Maya", grade: 4, highFives: 2 });
    expect(b.mem()).toEqual({ grade: 4, botName: "", right: 0, highFives: 2 });
    b.save();
    expect(b.store.get("robo-math-buddy")).not.toContain("Maya");
  });
  it("Clear memory keeps the child's grade and goes straight back to chatting", () => {
    expect(html).toContain('mem = { grade:CHILD_GRADE, botName:"", right:0, highFives:0 };');
    expect(html).toContain('if (mem.grade !== null){ startChat("My memory is all clear! "); return; }');
  });
});

describe("Robo Math Buddy: the child's grade", () => {
  it("clamps: a 6th grader plays 5th grade", () => {
    const b = openBuddy(6);
    expect(b.CHILD_GRADE).toBe(5);
    expect(b.mem().grade).toBe(5);
  });
  it("the child's grade wins over one remembered on this computer; a remembered grade counts when none is passed", () => {
    expect(openBuddy(1, { grade: 5 }).mem().grade).toBe(1);
    expect(openBuddy(undefined, { grade: 1 }).state().phase).toBe("chat");
    for (const bad of [undefined, 7, 2.5, "abc", ""]) expect(openBuddy(bad).state().phase, String(bad)).toBe("askGrade");
    const k = openBuddy(0);
    expect(k.mem().grade).toBe(0);
    expect(k.state().phase).toBe("chat");
  });
  it("change still works: \"grade 3\" in the chat changes it", () => {
    const b = openBuddy(1);
    b.hear("I'm in grade 3");
    expect(b.mem().grade).toBe(3);
    expect(b.said.at(-1)).toMatch(/^Got it, 3rd grade!/);
  });
});

// Email suggestions (owner, 2026-12-17: "SITE WIDE, any form fields that requires an email address make sure that when the
// user types in "@" then auto suggest/auto complete the email client in the form"). One shared script,
// assets/lib/email-suggest.js, loaded by every page with an email field.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const lib = read("assets/lib/email-suggest.js");
const S = (() => {
  const s = lib.slice(lib.indexOf("/* BEGIN pure */"), lib.indexOf("/* END pure */"));
  return new Function(s + "\nreturn { DOMAINS, suggest };")();
})();

describe("which addresses it suggests", () => {
  it("offers the common email services once an @ is typed", () => {
    expect(S.DOMAINS).toEqual(["gmail.com", "yahoo.com", "icloud.com", "outlook.com", "hotmail.com", "aol.com"]);
    expect(S.suggest("sam")).toEqual([]);
    expect(S.suggest("@")).toEqual([]);
    expect(S.suggest("sam@")).toEqual(S.DOMAINS.map((d) => "sam@" + d));
  });
  it("narrows as the service is typed, any case, and stops once it's complete", () => {
    expect(S.suggest("sam@g")).toEqual(["sam@gmail.com"]);
    expect(S.suggest("Sam.Lee@HO")).toEqual(["Sam.Lee@hotmail.com"]);
    expect(S.suggest("sam@o")).toEqual(["sam@outlook.com"]);
    expect(S.suggest("sam@gmail.com")).toEqual([]);
    expect(S.suggest("sam@school.org")).toEqual([]);
  });
  it("ignores spaces around it, a second @ and a typed address with no name", () => {
    expect(S.suggest("  sam@y ")).toEqual(["sam@yahoo.com"]);
    expect(S.suggest("sam@g@")).toEqual([]);
    expect(S.suggest(" @g")).toEqual([]);
  });
});

describe("the list", () => {
  it("works on every email field without being wired up one by one, and on fields added later", () => {
    expect(lib).toMatch(/document\.addEventListener\("input", /);
    expect(lib).toMatch(/type === "email"/);
    expect(lib).toMatch(/data-no-suggest/);   // a field can opt out
  });
  it("is a real list for screen readers and keyboards, and a tap doesn't take the cursor away", () => {
    for (const w of ['role", "listbox"', 'role="option"', "aria-activedescendant", "aria-expanded", "ArrowDown", "ArrowUp", "Escape", '"pointerdown"'])
      expect(lib).toContain(w);
  });
  it("keeps nothing: no storage of what was typed", () => {
    expect(lib).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
  });
});

describe("every page with an email field loads it", () => {
  for (const [page, tag] of [
    ["index.html", '<script src="assets/lib/email-suggest.js" defer></script>'],
    ["kiosk/index.html", '<script src="/assets/lib/email-suggest.js" defer></script>'],
    ["assets/apps/art-studio.html", '<script src="../lib/email-suggest.js" defer></script>'],
    ["assets/apps/sound-space.html", '<script src="../lib/email-suggest.js" defer></script>'],
    ["assets/apps/maker-demo.html", '<script src="../lib/email-suggest.js" defer></script>'],
  ]) it(page, () => expect(read(page)).toContain(tag));
});

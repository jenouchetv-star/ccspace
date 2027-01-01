// Owner 2026-12-31 (compliance review, Option A): Robo Math Buddy has no microphone; speech recognition in most
// browsers sends the child's voice to an outside service. Typing (and the controller) stay.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../supabase/private-games/math-robot.html", import.meta.url), "utf8");
describe("Robo Math Buddy without a microphone", () => {
  it("has no mic button and never starts speech recognition", () => {
    expect(src).not.toMatch(/id="mic"/);
    expect(src).not.toMatch(/SpeechRecognition/);
    expect(src).not.toMatch(/microphone/i);
  });
  it("still has the typing box and send button", () => {
    expect(src).toMatch(/id="send"/);
  });
});

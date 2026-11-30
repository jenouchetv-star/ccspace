import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* Device labels on game and Digital Activity pages (draft E; owner, 2026-11-30: "show device label in the details
   page for the games", "for the games and digital activities"). */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("device labels", () => {
  it("has the four labels from the draft, each with its icon", () => {
    for (const [id, icon, label] of [["phones", "smartphone", "Works on phones"], ["screen", "monitor", "Best on a tablet or computer"],
      ["camera", "camera", "Needs a camera"], ["tv", "tv", "Big screen + phones"]]){
      expect(html).toContain('{ id:"' + id + '", icon:"' + icon + '", label:"' + label + '" }');
    }
  });

  it("shows the label beside Players on a game's page", () => {
    expect(html).toMatch(/playersLabel\(g\.players\)\) \+ '<\/span>'\s*\+ deviceChipHTML\(g\)/);
  });

  it("shows the label on all three kinds of Digital Activity page", () => {
    expect(html.match(/deviceChipHTML\(a\)/g).length).toBeGreaterThanOrEqual(3);
  });

  it("is set in admin for games and activities, with None for card games and crafts", () => {
    expect(html.match(/key:"device", label:"Device label", type:"select", options:deviceLabelOptions/g).length).toBe(2);
    expect(html).toContain('[{ value:"", label:"None" }].concat(DEVICE_LABELS');
  });

  it("puts Share as an icon at the end of the chip line on phones", () => {
    expect(html).toMatch(/@media \(max-width:767px\)\{\s*\.game__top \.crumb\{ flex-basis:100%; \}\s*\.game__sharelbl\{ display:none; \}/);
    expect(html).toContain('aria-label="Share" data-act="share"');
  });
});

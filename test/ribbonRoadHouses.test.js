import { describe, it, expect } from "vitest";
import { houseFront, WIN } from "../games/ribbon-road/js/house.js";

/* owner 2026-12-24: "make sure that the doors aren't overlapping the windows and that the garage doors has a driveway" */
const clash = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

describe("Ribbon Road houses", () => {
  for (const w of [11, 12.3, 13.7, 15]) for (const garage of [false, true]) for (const h of [3.8, 7.6]) {
    it(`no window touches the door or the garage door (w ${w}, garage ${garage}, ${h > 4 ? "two" : "one"} floor)`, () => {
      const f = houseFront(w, h, garage);
      const doors = [f.door, ...(f.garage ? [f.garage] : [])];
      for (const win of f.windows) {
        /* inside the wall */
        expect(win.u - WIN.w / 2).toBeGreaterThan(-w / 2 + 0.3);
        expect(win.u + WIN.w / 2).toBeLessThan(w / 2 - 0.3);
        for (const d of doors) {
          const overlapX = clash(win.u - WIN.w / 2 - 0.3, win.u + WIN.w / 2 + 0.3, d.u - d.w / 2, d.u + d.w / 2);
          const overlapY = clash(win.y - WIN.h / 2, win.y + WIN.h / 2, 0, d.h + 0.25);
          expect(overlapX && overlapY, JSON.stringify({ win, d })).toBe(false);
        }
      }
      /* every house has windows on the front, upstairs ones too when it has two floors */
      expect(f.windows.filter((x) => x.y < 3).length).toBeGreaterThan(0);
      if (h > 4) expect(f.windows.filter((x) => x.y > 3).length).toBeGreaterThan(1);
    });
  }
  it("a garage gets a driveway as wide as its door, in front of it", () => {
    const f = houseFront(13, 3.8, true);
    expect(f.driveway.u).toBe(f.garage.u);
    expect(f.driveway.w).toBeGreaterThan(f.garage.w);
    expect(houseFront(13, 3.8, false).driveway).toBe(null);
  });
});

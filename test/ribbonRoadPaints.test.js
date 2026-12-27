import { describe, it, expect, vi } from "vitest";
vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import { PAINTS, OLD_PAINTS } from "../games/ribbon-road/js/cars.js";

describe("Ribbon Road paints (owner 2026-12-26)", () => {
  it("offers dark blue, greyish blue, red, dark teal, silver, grey, white and black", () => {
    expect(PAINTS.map((p) => p.name)).toEqual(["Dark blue", "Greyish blue", "Red", "Dark teal", "Silver", "Grey", "White", "Black"]);
    expect(new Set(PAINTS.map((p) => p.hex)).size).toBe(PAINTS.length);
  });
  it("opens a paint saved before the change as its new colour", () => {
    for (const [old, now] of Object.entries(OLD_PAINTS)) expect(PAINTS.some((p) => p.id === now)).toBe(true);
    expect(OLD_PAINTS.green).toBe("dark-teal"); expect(OLD_PAINTS.orange).toBe("silver");
  });
});

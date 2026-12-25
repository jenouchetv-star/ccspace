import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* cars.js needs three.js, so the list is read from the source */
const src = readFileSync(new URL("../games/ribbon-road/js/cars.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../supabase/private-games/ribbon-road.html", import.meta.url), "utf8");

describe("Ribbon Road car names (owner 2026-12-24)", () => {
  it("the four cars are CCS Coupe, Ultra ZE5, Turbo AC and JAS V8", () => {
    const names = [...src.matchAll(/\{ id: "(\w+)", name: "([^"]+)", file:/g)].map((m) => [m[1], m[2]]);
    expect(names).toEqual([["coupe", "CCS Coupe"], ["hatch", "Ultra ZE5"], ["fastback", "Turbo AC"], ["suv", "JAS V8"]]);
  });
  it("each car's license plate shows its own name (owner 2026-12-24)", () => {
    expect(src).toMatch(/function plateTexture\(name\)/);
    expect(src).toMatch(/m\.name === "Plate"\) \{ c\.map = plateTexture\(car\.name\)/);
  });
  it("the old names are gone from the game page", () => {
    for (const old of ["Sports Coupe", "Hot Hatchback", "Electric Fastback", "Luxury SUV"]) expect(page.includes(old), old).toBe(false);
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph } from "../games/ribbon-road/js/town.js";
import { makeCar } from "../games/ribbon-road/js/drive.js";
import { routeFromCar } from "../games/ribbon-road/js/route.js";
import { minimapTransform, northArrowAngle, markerLabel } from "../games/ribbon-road/js/hud.js";
import { compassReading } from "../games/ribbon-road/js/hud.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const g = buildGraph(town);

describe("Ribbon Road HUD", () => {
  it("minimap puts the car in the middle facing up", () => {
    const car = { x: 100, z: 0, heading: Math.PI / 2 };   /* facing east */
    const t = minimapTransform(car, 200, 400);
    expect(t(100, 0)).toEqual([100, 100]);
    const [px, py] = t(150, 0);   /* 50 m ahead */
    expect(px).toBeCloseTo(100, 6);
    expect(py).toBeCloseTo(75, 6);
    const [rx, ry] = t(100, 50);   /* 50 m to the south = to the car's right */
    expect(rx).toBeCloseTo(125, 6);
    expect(ry).toBeCloseTo(100, 6);
  });

  it("north arrow turns with the car", () => {
    expect(northArrowAngle(Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 6);
    expect(northArrowAngle(0)).toBeCloseTo(0, 6);
  });

  it("markerLabel", () => {
    expect(markerLabel({ name: "Library" }, 644)).toBe("Library 0.4 mi");
    expect(markerLabel({ name: "Library" }, 120)).toBe("Library, almost there");
  });

  it("the GPS route starts from the car, the way it is facing", () => {
    const car = makeCar(g, "main-1st", Math.PI / 2);
    car.x = 100;
    const r = routeFromCar(g, car, "main-3rd");
    expect(r.edges.map((e) => e.road)).toEqual(["main-a", "main-b", "main-b2"]);   /* Main Street splits where Lake Drive leaves it */
    expect(r.meters).toBeCloseTo(300, 0);
    expect(r.points[0]).toEqual([100, 0, 0]);
  });

  it("a destination behind the car means turning around", () => {
    const car = makeCar(g, "main-1st", Math.PI / 2);
    car.x = 100;
    const r = routeFromCar(g, car, "main-1st");
    expect(r.meters).toBeGreaterThan(100);   /* ahead to 2nd Avenue and back, or round the block */
    expect(r.uTurn).toBe(true);
  });
});

describe("digital compass", () => {
  it("reads heading as degrees and a direction", () => {
    expect(compassReading(0)).toEqual({ deg: 0, text: "000", dir: "N" });
    expect(compassReading(Math.PI / 2)).toEqual({ deg: 90, text: "090", dir: "E" });
    expect(compassReading(Math.PI * 1.25)).toEqual({ deg: 225, text: "225", dir: "SW" });
    expect(compassReading(-Math.PI / 4)).toEqual({ deg: 315, text: "315", dir: "NW" });
    expect(compassReading(Math.PI * 2 - 0.001)).toEqual({ deg: 0, text: "000", dir: "N" });
  });
});

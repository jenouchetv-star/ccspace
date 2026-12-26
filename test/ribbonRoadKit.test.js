// Ribbon Road on the CCS 3D kit: the new look (?look=new) builds the town in cells; the old look is untouched.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../games/ribbon-road/js/scene.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../games/ribbon-road/js/main.js", import.meta.url), "utf8");
const cars = readFileSync(new URL("../games/ribbon-road/js/cars.js", import.meta.url), "utf8");

describe("Ribbon Road on the 3D kit", () => {
  it("the new look builds through the kit", () => {
    expect(src).toContain('const NEW = opts.look === "new"');
    for (const name of ["cellRegistry", "makeVisibility", "occupancy", "quantizePositions", "quantizeNormals", "TIERS"]) expect(src).toContain(name);
    expect(src).toMatch(/cull\(camera\) \{\s*if \(!NEW\) return;/);
  });
  it("the old look still draws each bucket whole, as before", () => {
    expect(src).toContain("if (!NEW || o.whole) return addWhole(geos, mat, shadow);");
    expect(src).toContain("if (!NEW) scene.add(TI, CI);");
    expect(src).toContain('const farMesh = add(far, farMat, false, { whole: true });');   /* setTime hides it by itself */
  });
  it("far trees get a simpler crown and none past the draw distance", () => {
    expect(src).toContain("blob(2.1, 0, 4.3, 0, 1, 1)");
    expect(src).toMatch(/if \(d > tier\.drawDistance\) continue;/);
  });
  it("main passes the look and culls each frame before rendering", () => {
    expect(main).toMatch(/look: flags\.look/);
    expect(main.indexOf("world.cull(camera)")).toBeGreaterThan(0);
    expect(main.indexOf("world.cull(camera)")).toBeLessThan(main.indexOf("renderer.render(world.scene, camera)"));
  });
  it("cars merge their still parts only on the new look; wheels and repaintable bodies stay apart", () => {
    expect(cars).toContain("if (opts.merge) {");
    expect(main).toContain('rim: pick("rim"), merge: NEW_LOOK');
    expect(cars).toMatch(/if \(ca && ca\.itemSize === 4\) return;/);   /* CCS body repainted through its colors */
    expect(cars).toContain('wheels.forEach((w, i) => mergeCarParts(w.node, [], changing, w.keep, car.id + "|w" + i, held));');
  });
  it("far traffic becomes a simple car, built ahead in the background; the player's car never does", () => {
    expect(cars).toContain("export const FAR_AT = 30;");
    expect(cars).toContain("merge: !!opts.merge, far: !!opts.merge");
    expect(cars).toContain("if (opts.far) queueFar(live);");
    expect(main).not.toMatch(/makeModelCar\([^)]*far:/);
    expect(main).toContain("if (NEW_LOOK) setCarEye(camera.position);");
  });
  it("low things like cars keep their sun shadow (normal bias is half a shadow pixel, not 0.6 m)", () => {
    expect(src).toContain("sun.shadow.normalBias = 0.5 * 140 / size;");
    expect(0.5 * 140 / 1024).toBeLessThan(0.1);
  });
  it("slow computers on the new look get the Low traffic and no smoothing (review fix)", () => {
    const main = readFileSync(new URL("../games/ribbon-road/js/main.js", import.meta.url), "utf8");
    expect(main).toContain('antialias: (NEW_LOOK ? savedQuality0 : savedQuality) !== "low"');
    /* traffic is counted when the cars are first made, from the tier the start check picked */
    expect(main).toContain('const trafficN = () => ((NEW_LOOK ? curQ : savedQuality) === "low" ? 4 : 8);');
    expect(main).toContain("traffic = makeTraffic(graph, trafficCars.length, Math.random, car);");
    expect(main).not.toContain("TRAFFIC_N");
  });
});

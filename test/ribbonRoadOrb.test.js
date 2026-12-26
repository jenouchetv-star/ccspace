// Ribbon Road goal orbs: every stop has its own object in a floating orb; driving into the orb completes the stop.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));

const THREE = await import("../assets/vendor/three/0.160.0/three.module.min.js");
const { makeItem, makeGoalOrb, ITEM_FOR, POP_S, easeOut } = await import("../games/ribbon-road/js/orb.js");
const { startErrand, tick, TOUCH, gapToCar } = await import("../games/ribbon-road/js/errands.js");
const { buildGraph } = await import("../games/ribbon-road/js/town.js");

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const errands = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/errands.json", import.meta.url), "utf8")).errands;
const main = readFileSync(new URL("../games/ribbon-road/js/main.js", import.meta.url), "utf8");
const meshes = (o) => { let n = 0; o.traverse((x) => { if (x.isMesh) n++; }); return n; };

describe("goal orbs", () => {
  it("every errand stop has its own object, built in code", () => {
    const stops = new Set(errands.flatMap((e) => e.stops));
    for (const id of stops) {
      expect(ITEM_FOR[id], id).toBeTruthy();
      expect(meshes(makeItem(id)), id).toBeGreaterThan(0);
    }
    expect(ITEM_FOR.library).toBe("books");
    /* each object fits inside the orb */
    for (const id of stops) {
      const size = new THREE.Box3().setFromObject(makeItem(id)).getSize(new THREE.Vector3());
      expect(Math.max(size.x, size.y, size.z), id).toBeLessThan(2 * 1.4 * 0.9);
    }
  });

  it("the pop spreads and fades, slowing down (never bouncy), then hides the orb", () => {
    const scene = new THREE.Scene(), orb = makeGoalOrb(scene);
    orb.show({ x: 10, y: 0, z: 20 }, "library");
    expect(orb.visible).toBe(true);
    expect(orb.root.position.toArray()).toEqual([10, 0, 20]);
    orb.pop();
    expect(orb.popping).toBe(true);
    let prev = 0, prevStep = Infinity;
    for (let i = 1; i <= 10; i++) { const k = easeOut(i / 10); expect(k).toBeGreaterThanOrEqual(prev); expect(k - prev).toBeLessThanOrEqual(prevStep + 1e-9); prevStep = k - prev; prev = k; }
    expect(easeOut(1)).toBe(1);
    for (let t = 0; t < POP_S + 0.1; t += 0.05) orb.update(0.05);
    expect(orb.visible).toBe(false);
    expect(orb.popping).toBe(false);
  });

  it("a stop counts only when the car itself touches the orb", () => {
    expect(TOUCH).toBe(2);
    /* heading 0 drives toward -z; the car is 4.4 m long and 1.9 m wide */
    expect(gapToCar({ x: 0, z: 0, heading: 0 }, 0, -2)).toBe(0);             /* under the car */
    expect(gapToCar({ x: 0, z: 0, heading: 0 }, 0, -6)).toBeCloseTo(3.8);    /* 6 m ahead: the bumper is 3.8 m away */
    expect(gapToCar({ x: 0, z: 0, heading: 0 }, 2.75, 0)).toBeCloseTo(1.8);  /* beside it, driving in the lane */
    const graph = buildGraph(town), e = errands.find((x) => x.id === "s1-library");
    const run = startErrand(graph, town, e), n = graph.nodes.get(run.stopNodes[0]);
    const at = (dx, dz) => ({ x: n.x + dx, y: n.y, z: n.z + dz, heading: 0, edge: null, t: 0 });
    expect(tick(run, at(2.75, 6), graph).some((v) => v.type === "stop-reached")).toBe(false);   /* still short of it */
    expect(tick(run, at(2.75, 0), graph).some((v) => v.type === "stop-reached")).toBe(true);    /* passing it in the lane */
  });

  it("the game shows the orb on errands, pops it at each stop, and hides it in races and on the menu", () => {
    expect(main).toContain("orb.show(dest, errand.stops[0]);");
    expect(main).toMatch(/stop-reached[^\n]*orb\.pop\(camera\)/);
    expect(main).toMatch(/"done"\) \{ orbNext = null; orb\.pop\(camera\)/);
    expect(main).toMatch(/race = r; run = null;[^\n]*orb\.hide\(\)/);
    expect(main).toMatch(/mode = "menu";[^\n]*orb\.hide\(\)/);
    expect(main.indexOf("orb.update(dt, camera)")).toBeLessThan(main.indexOf("renderer.render(world.scene, camera)"));
  });
});

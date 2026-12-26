// CCS 3D kit: the world cut into cells, which cells can see which (over walls, from street level and from a bridge),
// and the registry that shows or hides each cell's meshes for the camera.
import { describe, it, expect } from "vitest";
import { cellKey, groupByCell, occupancy, buildVisibility, makeVisibility, cellRegistry, OPEN_SKY_Y } from "../games/kit3d/cells.js";

const bounds = { x0: 0, z0: -50, x1: 250, z1: 50 };
const grid = occupancy([{ x0: 120, z0: -100, x1: 125, z1: 100, h: 12 }], { res: 4, bounds });
const keys = ["0,-1", "1,-1", "2,-1", "3,-1", "4,-1", "0,0", "1,0", "2,0", "3,0", "4,0"];

describe("3D kit cells", () => {
  it("keys and groups by cell", () => {
    expect(cellKey(10, -5, 50)).toBe("0,-1");
    expect(cellKey(120, 60, 50)).toBe("2,1");
    const g = groupByCell([{ p: [1, 1] }, { p: [2, 3] }, { p: [60, 1] }], 50, (it) => it.p);
    expect(g.get("0,0").length).toBe(2); expect(g.get("1,0").length).toBe(1);
  });
  it("a wall hides the cells behind it at street level", () => {
    const v = buildVisibility(grid, { size: 50, keys, range: 1000, eyeY: 1.5 });
    expect(v.get("0,0").has("1,0")).toBe(true);
    expect(v.get("0,0").has("0,0")).toBe(true);
    expect(v.get("0,0").has("4,0")).toBe(false);
  });
  it("from a bridge you see over a low wall", () => {
    const low = occupancy([{ x0: 120, z0: -100, x1: 125, z1: 100, h: 6 }], { res: 4, bounds });
    expect(buildVisibility(low, { size: 50, keys, range: 1000, eyeY: 9 }).get("0,0").has("4,0")).toBe(true);
    expect(buildVisibility(low, { size: 50, keys, range: 1000, eyeY: 1.5 }).get("0,0").has("4,0")).toBe(false);
  });
  it("high cameras skip occlusion; draw and detail distances hide far things", () => {
    expect(OPEN_SKY_Y).toBe(30);
    const vis = makeVisibility(grid, { size: 50, keys, range: 1000 });
    const reg = cellRegistry({ size: 50, vis });
    const far = { visible: true }, prop = { visible: true };
    reg.add("4,0", far, { center: [225, 25] }); reg.add("1,0", prop, { detail: true, center: [75, 25] });
    reg.update({ x: 10, y: 1.5, z: 10 }, { detailDistance: 300, drawDistance: 900 }); expect(far.visible).toBe(false);
    reg.update({ x: 10, y: 80, z: 10 }, { detailDistance: 300, drawDistance: 900 }); expect(far.visible).toBe(true);
    reg.update({ x: 10, y: 80, z: 10 }, { detailDistance: 20, drawDistance: 900 }); expect(prop.visible).toBe(false);
    reg.update({ x: 10, y: 80, z: 10 }, { detailDistance: 300, drawDistance: 100 }); expect(far.visible).toBe(false);
    expect(reg.stats()).toEqual({ shown: 1, hidden: 1 });
  });
  it("a camera outside every known cell still sees what is in range", () => {
    const reg = cellRegistry({ size: 50, vis: makeVisibility(grid, { size: 50, keys, range: 1000 }) });
    const a = { visible: false }; reg.add("0,0", a, { center: [25, 25] });
    reg.update({ x: -400, y: 1.5, z: 25 }, { detailDistance: 300, drawDistance: 900 });
    expect(a.visible).toBe(true);
  });
  it("builds a 20x20 town table fast enough to do at load", () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const boxes = []; for (let i = 0; i < 300; i++) { const x = rnd() * 1580, z = rnd() * 1580; boxes.push({ x0: x, z0: z, x1: x + 20, z1: z + 20, h: 25 }); }
    const b = { x0: 0, z0: 0, x1: 1600, z1: 1600 }, g = occupancy(boxes, { res: 4, bounds: b });
    const ks = []; for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) ks.push(i + "," + j);
    const t0 = performance.now(); makeVisibility(g, { size: 80, keys: ks, range: 900 });
    expect(performance.now() - t0).toBeLessThan(1500);   // both tables; ~350 ms alone, slower while the whole suite runs at once
  });
  it("measures draw and detail distance to the nearest edge of a part, not its middle (review fix)", () => {
    const reg = cellRegistry({ size: 320, vis: null }), gear = { visible: false };
    /* rooftop gear spread across a 320 m block: its middle is 150 m away, its near edge 20 m */
    reg.add("0,0", gear, { detail: true, center: [170, 0], box: [20, -10, 320, 10] });
    reg.update({ x: 0, y: 1.8, z: 0 }, { drawDistance: 650, detailDistance: 100 });
    expect(gear.visible).toBe(true);
    reg.update({ x: -200, y: 1.8, z: 0 }, { drawDistance: 650, detailDistance: 100 });
    expect(gear.visible).toBe(false);
  });
});

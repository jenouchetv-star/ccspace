import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
const { buildGraph } = await import("../games/ribbon-road/js/town.js");
const { walkStreets, placeWalkers, along, crowdSpots, makePeople, LANE, END_GAP, TOWN_FILES } = await import("../games/ribbon-road/js/people.js");
const { parseGLB } = await import("../games/kit3d/people.js");
const { MeshoptDecoder } = await import("../assets/vendor/three/0.160.0/addons/libs/meshopt_decoder.module.js");
const glbFile = (n) => { const b = readFileSync(`assets/games/ribbon-road/people/${n}.glb`); return parseGLB(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), MeshoptDecoder); };

const town = JSON.parse(readFileSync("games/ribbon-road/data/town.json", "utf8"));
const graph = buildGraph(town);
const HALF = 5.5, SIDEWALK = 4.5;

/* distance from a point to the nearest ground-level road centre line */
function nearestRoad(x, z) {
  let best = Infinity;
  for (const e of graph.edges.values()) {
    if (e.level) continue;
    for (let i = 1; i < e.pts.length; i++) {
      const [ax, , az] = e.pts[i - 1], [bx, , bz] = e.pts[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
  }
  return best;
}

describe("townspeople (owner 2026-12-26)", () => {
  const streets = walkStreets(town, graph, HALF), walkers = placeWalkers(streets, 60, HALF);
  it("walk the busy districts' streets", () => {
    expect(streets.length).toBeGreaterThan(8);
    expect(walkers.length).toBe(60);
  });
  it("keep to the sidewalk: never on a road, all along their stroll", () => {
    expect(HALF + LANE).toBeLessThan(HALF + SIDEWALK);
    for (const w of walkers) {
      for (let s = w.lo; s <= w.hi; s += 4) {
        const p = along(w.street.path, s, w.side * w.off);
        expect(nearestRoad(p.x, p.z), w.street.id + " at " + s).toBeGreaterThan(HALF + 1.5);
      }
    }
  });
  it("turn round before the corners, so they never cross a street", () => {
    for (const w of walkers) { expect(w.lo).toBeGreaterThanOrEqual(END_GAP); expect(w.street.path.length - w.hi).toBeGreaterThanOrEqual(END_GAP); }
  });
  it("the party crowd stands on the sidewalk in front of the hall, facing the street", () => {
    const lot = { id: "event-hall", x: 230, z: -220, w: 42, d: 28, front: 1 };
    for (const c of crowdSpots(lot, 16)) {
      expect(Math.abs(c.x - lot.x)).toBeLessThan(lot.w / 2);
      expect((c.z - lot.z) * lot.front).toBeGreaterThan(lot.d / 2);
      expect((c.z - lot.z) * lot.front).toBeLessThan(lot.d / 2 + 4.6);   /* in front of the hall, behind the porch columns */
      expect([0.15, 0.6]).toContain(c.y);
    }
  });
  it("the Quaternius townspeople: one draw per model, the right height, and the crowd only shows on party day", async () => {
    await MeshoptDecoder.ready;
    const glbs = TOWN_FILES.map(glbFile);
    const lots = [{ id: "event-hall", x: 230, z: -220, w: 42, d: 28, front: 1 }];
    const P = makePeople({ graph, town, half: HALF, lots, glbs });
    await P.ready;
    expect(P.parts).toBe(TOWN_FILES.length);
    expect(P.group.children.length).toBe(P.parts);
    expect(P.crowd).toBe(16);
    const last = P.people[P.count - 1], mesh = P.group.children.find((m) => m.name === "people-" + TOWN_FILES[last.file]);
    const scaleOf = () => { const e = new (mesh.instanceMatrix.array.constructor)(mesh.instanceMatrix.array.buffer, last.slot * 64, 16); return Math.hypot(e[0], e[1], e[2]); };
    P.update(0.1, null);
    const drawn = () => P.group.children.reduce((t, m) => t + m.count, 0);
    expect(scaleOf()).toBe(0);                     /* no crowd yet */
    expect(drawn()).toBe(P.walkers);               /* and the guests are not even drawn */
    P.cheer(); P.update(0.1, null);
    expect(scaleOf()).toBeGreaterThan(0.001);      /* Surprise! */
    expect(drawn()).toBe(P.count);
    /* every model is drawn with the skeleton-bending attributes */
    for (const m of P.group.children) expect(m.geometry.getAttribute("aJoint")).toBeTruthy();
  });
  it("walkers' legs keep pace: one walk cycle covers a believable stride", async () => {
    await MeshoptDecoder.ready;
    const { skinnedModel } = await import("../games/kit3d/crowd.js");
    const THREE = await import("../assets/vendor/three/0.160.0/three.module.min.js");
    for (const n of TOWN_FILES) {
      const m = skinnedModel(THREE, glbFile(n), [{ name: "Walk", frames: 24, loop: true }, { name: "Idle_Neutral", frames: 8, loop: true }]);
      const s = 1.74 / m.height;
      expect(m.stride * s, n).toBeGreaterThan(0.9);
      expect(m.stride * s, n).toBeLessThan(2.4);
      expect(m.rows).toBe(32);
    }
  });
});

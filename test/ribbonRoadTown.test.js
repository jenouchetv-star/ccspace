import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph, nearestEdge, pointAt } from "../games/ribbon-road/js/town.js";

const town = JSON.parse(readFileSync(new URL("../games/ribbon-road/data/town.json", import.meta.url), "utf8"));
const g = buildGraph(town);
const node = (id) => town.nodes.find((n) => n.id === id);

/* where a bridge (level 1) passes over a street (level 0) with no junction */
function crossings() {
  const out = [];
  const seg = (e) => e.pts.slice(1).map((p, i) => [e.pts[i], p]);
  const hit = (a, b, c, d) => {
    const r = [b[0] - a[0], b[2] - a[2]], s = [d[0] - c[0], d[2] - c[2]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[2] - a[2]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[2] - a[2]) * r[0]) / den;
    return t > 0 && t < 1 && u > 0 && u < 1 ? [a[0] + t * r[0], a[2] + t * r[1]] : null;
  };
  for (const up of g.edges.values()) if (up.level === 1 && up.kind === "highway" && up.id.endsWith(":f"))
    for (const lo of g.edges.values()) if (lo.level === 0 && lo.id.endsWith(":f"))
      for (const [a, b] of seg(up)) for (const [c, d] of seg(lo)) { const p = hit(a, b, c, d); if (p) out.push({ up, lo, x: p[0], z: p[1] }); }
  return out;
}

describe("Ribbon Road town", () => {
  it("every road joins two real nodes", () => {
    for (const r of town.roads) { expect(node(r.from), r.id).toBeTruthy(); expect(node(r.to), r.id).toBeTruthy(); }
  });

  it("two-way roads give two edges, one-way give one", () => {
    const oneWay = town.roads.filter((r) => r.oneWay).length;
    expect(oneWay).toBeGreaterThan(0);
    expect(g.edges.size).toBe(2 * (town.roads.length - oneWay) + oneWay);
  });

  it("a bridge crossing is not a junction", () => {
    const xs = crossings();
    expect(xs.length).toBeGreaterThan(0);
    for (const { up, lo } of xs) {
      const shared = [up.from, up.to].filter((n) => n === lo.from || n === lo.to);
      expect(shared).toEqual([]);
      for (const n of [lo.from, lo.to]) expect(g.out.get(n).some((e) => e.road === up.road)).toBe(false);
    }
  });

  it("nearestEdge prefers the asked level", () => {
    const { up, lo, x, z } = crossings()[0];
    expect(nearestEdge(g, x, z, 1).edge.road).toBe(up.road);
    expect(nearestEdge(g, x, z, 0).edge.road).toBe(lo.road);
    expect(nearestEdge(g, x, z, 1).point[1]).toBeGreaterThan(6.9);
  });

  it("every landmark sits on a node", () => {
    expect(town.landmarks.length).toBeGreaterThan(0);
    for (const l of town.landmarks) expect(node(l.node), l.id).toBeTruthy();
  });

  it("edge length is the polyline length", () => {
    for (const e of g.edges.values()) {
      let len = 0;
      for (let i = 1; i < e.pts.length; i++) len += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1], e.pts[i][2] - e.pts[i - 1][2]);
      expect(Math.abs(len - e.length)).toBeLessThan(0.01);
    }
  });

  it("pointAt walks the edge and heading is clockwise from north", () => {
    const e = [...g.edges.values()].find((e) => e.pts.length === 2 && e.pts[0][0] === e.pts[1][0] && e.pts[1][2] < e.pts[0][2]);
    const p = pointAt(e, 0.5);
    expect(p.z).toBeCloseTo((e.pts[0][2] + e.pts[1][2]) / 2, 5);
    expect(p.heading).toBeCloseTo(0, 5); /* driving toward -Z is north */
  });
});

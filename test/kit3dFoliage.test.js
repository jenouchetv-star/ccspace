// CCS 3D kit: leafy tree crowns.
import { describe, it, expect, vi } from "vitest";

vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { leafCrown, setLeafTier, LEAF_CARDS, rng, branches, bushGeometry } from "../games/kit3d/foliage.js";

const BLOBS = [{ r: 2.1, x: 0, y: 4.3, z: 0 }, { r: 1.6, x: 0.9, y: 5.4, z: 0.4 }, { r: 1.5, x: -0.8, y: 5.1, z: -0.5 }, { r: 1.3, x: 0.2, y: 6.3, z: -0.2 }];

describe("3D kit foliage", () => {
  it("builds the high tier's leaf cards as quads, same every time", () => {
    const g = leafCrown(THREE, BLOBS, { seed: 3 });
    expect(g.attributes.position.count).toBe(LEAF_CARDS.high * 6);
    expect(g.attributes.uv.count).toBe(LEAF_CARDS.high * 6);
    expect(Array.from(leafCrown(THREE, BLOBS, { seed: 3 }).attributes.position.array.slice(0, 9))).toEqual(Array.from(g.attributes.position.array.slice(0, 9)));
  });

  it("keeps the cards around the crown, not on the ground or far off", () => {
    const g = leafCrown(THREE, BLOBS), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeGreaterThan(1.2);
      expect(p.getY(i)).toBeLessThan(8.6);
      expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(4);
    }
  });

  it("shades as one round crown: normals point out from the middle and lean up", () => {
    const g = leafCrown(THREE, BLOBS), p = g.attributes.position, n = g.attributes.normal;
    let up = 0, out = 0;
    for (let i = 0; i < p.count; i += 6) {
      expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
      up += n.getY(i);
      const dx = p.getX(i), dz = p.getZ(i);
      if (dx * n.getX(i) + dz * n.getZ(i) > -0.2) out++;
    }
    expect(up / (p.count / 6)).toBeGreaterThan(0.1);   /* on average the normals lean up */
    expect(out / (p.count / 6)).toBeGreaterThan(0.9);
  });

  it("bakes shade into the crown: inner and lower leaves darker than outer, upper ones", () => {
    const g = leafCrown(THREE, BLOBS), p = g.attributes.position, c = g.attributes.color;
    let inSum = 0, inN = 0, outSum = 0, outN = 0;
    for (let i = 0; i < p.count; i += 6) {
      const d = Math.hypot(p.getX(i), p.getY(i) - 5, p.getZ(i)), v = c.getX(i);
      expect(v).toBeGreaterThanOrEqual(0.62);   /* gentle shade: one green (owner 2026-12-26) */ expect(v).toBeLessThanOrEqual(1);
      if (d < 1.2 || p.getY(i) < 3.4) { inSum += v; inN++; } else if (d > 2.2 && p.getY(i) > 5.5) { outSum += v; outN++; }
    }
    expect(inN).toBeGreaterThan(5); expect(outN).toBeGreaterThan(5);
    expect(outSum / outN - inSum / inN).toBeGreaterThan(0.06);
  });

  it("adds a few branches from the top of the trunk into the crown", async () => {
    const { mergeGeometries } = await import("../assets/vendor/three/0.160.0/addons/utils/BufferGeometryUtils.js");
    const g = branches(THREE, mergeGeometries, { top: 2.7, count: 5 });
    g.computeBoundingBox();
    expect(g.boundingBox.min.y).toBeGreaterThan(1.9);
    expect(g.boundingBox.max.y).toBeLessThan(6);
  });

  it("draws fewer leaves on lower tiers from the same geometry", () => {
    const g = leafCrown(THREE, BLOBS);
    setLeafTier(g, "low"); expect(g.drawRange.count).toBe(LEAF_CARDS.low * 6);
    setLeafTier(g, "medium"); expect(g.drawRange.count).toBe(LEAF_CARDS.medium * 6);
    setLeafTier(g, "high"); expect(g.drawRange.count).toBe(LEAF_CARDS.high * 6);
    expect(LEAF_CARDS.low).toBeLessThan(LEAF_CARDS.medium);
    expect(LEAF_CARDS.medium).toBeLessThan(LEAF_CARDS.high);
  });

  it("seeded random stays between 0 and 1", () => {
    const r = rng(5);
    for (let i = 0; i < 200; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
  it("bushes are low and round, about 1.6 m wide", () => {
    const g = bushGeometry(THREE); g.computeBoundingBox(); const b = g.boundingBox;
    expect(b.min.y).toBeGreaterThan(-0.4); expect(b.max.y).toBeLessThan(2);
    expect(b.max.x - b.min.x).toBeGreaterThan(1.2); expect(b.max.x - b.min.x).toBeLessThan(2.8);
  });

});

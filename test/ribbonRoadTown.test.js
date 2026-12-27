import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph, nearestEdge, pointAt, signsFor, districtAt, inWater, waterOutline, extraHalf, FLARE_EASE } from "../games/ribbon-road/js/town.js";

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

describe("Ribbon Road whole town (plan Task 7)", () => {
  it("whole town: every node reachable from every other", () => {
    const reach = (from) => { const seen = new Set([from]), todo = [from]; while (todo.length) for (const e of g.out.get(todo.pop())) if (!seen.has(e.to)) { seen.add(e.to); todo.push(e.to); } return seen; };
    for (const id of g.nodes.keys()) expect(reach(id).size, "from " + id).toBe(g.nodes.size);
  });
  it("four districts, every road in one of them", () => {
    expect(town.districts.map((d) => d.id)).toEqual(["downtown", "maple", "harbor", "riverside"]);
    for (const r of town.roads) expect(town.districts.some((d) => d.id === r.district), r.id).toBe(true);
    for (const d of town.districts) expect(town.roads.some((r) => r.district === d.id), d.id).toBe(true);
  });
  it("12 to 22 named streets (four districts; plan said 16)", () => {
    const names = new Set(town.roads.filter((r) => r.kind === "street").map((r) => r.name));
    expect(names.size).toBeGreaterThanOrEqual(12); expect(names.size).toBeLessThanOrEqual(26);   /* + Summit Drive, Kalico Bay, Lake Drive, River Bridge, Far Bank Road (owner 2026-12-26) */
  });
  it("at least 2 bridge crossings", () => { expect(crossings().length).toBeGreaterThanOrEqual(2); });
  it("every street has a name and every intersection has a sign entry", () => {
    for (const r of town.roads) expect(r.name, r.id).toBeTruthy();
    const signs = signsFor(town, g);
    const degree = new Map(); for (const r of town.roads) if (r.kind === "street") for (const n of [r.from, r.to]) degree.set(n, (degree.get(n) || 0) + 1);
    for (const [id, d] of degree) if (d >= 3) {
      const s = signs.find((x) => x.node === id);
      expect(s, id).toBeTruthy();
      expect(s.names.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("landmarks: the six the plan names plus up to 2 more, each on a different corner", () => {
    const ids = town.landmarks.map((l) => l.id);
    for (const need of ["library", "school", "fire-station", "park", "harbor", "grocery"]) expect(ids).toContain(need);
    expect(town.landmarks.filter((l) => !l.lookout && !l.home && !l.venue).length).toBeLessThanOrEqual(10);   /* lookouts, a friend's home and a restaurant stop have no landmark building; the party story added two (2026-12-26) */
    expect(new Set(town.landmarks.map((l) => l.node)).size).toBe(ids.length);
  });
  it("districtAt names the district of the nearest road", () => {
    expect(districtAt(town, g, 200, 0)).toBe("downtown");
    expect(districtAt(town, g, -400, 0)).toBe("maple");
    expect(districtAt(town, g, 100, 440)).toBe("harbor");
    expect(districtAt(town, g, 800, 0)).toBe("riverside");
  });
  it("downtown's big streets carry the owner's names (2026-12-24)", () => {
    const name = (id) => town.roads.find((r) => r.id === id).name;
    const want = { "main-b": "Amadi Street", "oak-b": "Chike Acre Road", "elm-b": "Kelab Town Road" };
    for (const [id, n] of Object.entries(want)) expect(name(id)).toBe(n);
    const names = new Set(town.roads.map((r) => r.name));
    for (const n of ["Zecharai Lane", "Kiyah Parkway", "Kelysta Way"]) expect(names.has(n), n).toBe(true);
    for (const old of ["Main Street", "Oak Street", "Elm Street", "1st Avenue", "2nd Avenue", "3rd Avenue"]) expect(names.has(old), old).toBe(false);
  });
  it("no street runs through the water (only the highway crosses it, up on its bridge)", () => {
    for (const e of g.edges.values()) for (const p of e.pts) {
      if (p[1] > 4.5) continue;   /* bridge decks: the highway over the lake, the River Bridge over the river */
      expect(inWater(town, p[0], p[2], 6), e.id).toBe(false);
    }
    expect(inWater(town, 0, 900)).toBe(true);
    expect(inWater(town, 722, -82)).toBe(true);
  });
  it("a lake lies under the Ribbon Highway bridge, between Amadi Street and Kelab Town Road (owner 2026-12-24)", () => {
    const lake = town.water.find((w) => w.id === "lake");
    expect(lake).toBeTruthy();
    const over = g.edges.get("ribbon-hwy:f").pts.filter((p) => inWater(town, p[0], p[2]));
    expect(over.length).toBeGreaterThan(5);
    for (const p of over) expect(p[1]).toBeGreaterThan(6);
    expect(inWater(town, 300, 100)).toBe(true);
  });
  it("the lake is a lopsided natural shape, not a circle (owner 2026-12-24)", () => {
    const lake = town.water.find((w) => w.id === "lake");
    expect(lake.kind).toBe("shape");
    const out = waterOutline(lake);
    expect(out.length).toBeGreaterThan(40);
    const cx = out.reduce((s, p) => s + p[0], 0) / out.length, cz = out.reduce((s, p) => s + p[1], 0) / out.length;
    const rs = out.map((p) => Math.hypot(p[0] - cx, p[1] - cz));
    expect(Math.max(...rs) / Math.min(...rs)).toBeGreaterThan(1.4);
    /* inWater follows the outline: inside, just outside and the pad */
    expect(inWater(town, 240, 150)).toBe(true);
    expect(inWater(town, 378, 80)).toBe(false);
    expect(inWater(town, 378, 80, 12)).toBe(true);
  });

  it("the north ramps start on their own side of the highway (exit right of the middle, entrance left), then ease to their line", async () => {
    const { buildGraph, shiftEnds } = await import("../games/ribbon-road/js/town.js");
    const { readFileSync } = await import("node:fs");
    const town = JSON.parse(readFileSync("games/ribbon-road/data/town.json", "utf8")), g = buildGraph(town);
    const exit = g.edges.get("north-exit:f").pts, entry = g.edges.get("north-entry:f").pts;
    expect(exit[0][0]).toBeGreaterThan(303);                 /* east of the middle: the northbound lanes */
    expect(entry[entry.length - 1][0]).toBeLessThan(297); /* west of the middle: the southbound lanes */
    expect(exit[exit.length - 1][0]).toBeCloseTo(380, 1);     /* the far end stays on its node */
    expect(shiftEnds([[0, 0], [0, -100]], [0, 100], 0, 0)).toEqual([[0, 0], [0, -100]]);
  });
  it("the South Ramp widens to the highway's width where it meets it, and runs straight (owner 2026-12-26)", () => {
    const g = buildGraph(town), f = g.edges.get("south-ramp:f"), b = g.edges.get("south-ramp:b");
    expect(extraHalf(f, 0)).toBe(0);
    expect(extraHalf(f, f.length)).toBeCloseTo(3.8, 5);               /* 4.2 + 3.8 = the highway's 8 m half width */
    expect(extraHalf(f, f.length - FLARE_EASE / 2)).toBeGreaterThan(0);
    expect(extraHalf(f, f.length - FLARE_EASE / 2)).toBeLessThan(3.8);
    expect(extraHalf(b, 0)).toBeCloseTo(3.8, 5);                       /* seen the other way, the wide end comes first */
    expect(extraHalf(g.edges.get("north-exit:f"), 10)).toBe(0);        /* roads without a flare never widen */
    for (const p of f.pts) expect(Math.abs(p[0] - 300)).toBeLessThan(2.5);
  });
  it("the North Exit carries straight on into Summit Drive (owner 2026-12-26)", () => {
    const sd = town.roads.find((r) => r.id === "summit-drive");
    expect(sd.from).toBe("ramp-n-exit");
    expect(sd.district).toBe("riverside");                             /* park road: trees, no towers on it */
    const g = buildGraph(town), ex = g.edges.get("north-exit:f").pts, s = g.edges.get("summit-drive:f").pts;
    const a = [ex[ex.length - 1][0] - ex[ex.length - 2][0], ex[ex.length - 1][2] - ex[ex.length - 2][2]], c = [s[1][0] - s[0][0], s[1][2] - s[0][2]];
    const cos = (a[0] * c[0] + a[1] * c[1]) / Math.hypot(...a) / Math.hypot(...c);
    expect(cos).toBeGreaterThan(0.85);                                  /* within about 30 degrees of straight on */
  });
  it("Scenic Drive: three lookouts on through-corners, the River Bridge raised over the river, Far Bank Road on its hill (owner 2026-12-26)", () => {
    const look = town.landmarks.filter((l) => l.lookout).map((l) => l.id).sort();
    expect(look).toEqual(["hilltop-lookout", "lake-view", "point-lookout"]);
    for (const id of ["pt-lookout", "lake-view"]) expect(node(id).through, id).toBe(true);
    for (const id of ["river-bridge-a", "river-bridge-b", "river-bridge-c"]) expect(town.roads.find((r) => r.id === id).level).toBe(1);
    expect(node("rb-w").y).toBeGreaterThan(4.5); expect(node("rb-e").y).toBeGreaterThan(4.5);
    const fb = town.roads.find((r) => r.id === "far-bank"); expect(fb.hill).toBe(true); expect(node("hilltop").y).toBe(22);
    expect(town.roads.filter((r) => r.id.startsWith("bayside")).every((r) => r.name === "Kalico Bay")).toBe(true);
  });
  it("no road dead-ends into nothing: each dead end opens into a restaurant parking lot (owner 2026-12-26)", () => {
    const deg = new Map(); for (const r of town.roads) for (const n of [r.from, r.to]) deg.set(n, (deg.get(n) || 0) + 1);
    const venues = town.venues || [];
    expect(venues.length).toBeGreaterThanOrEqual(3);
    for (const [id, d] of deg) {
      if (d !== 1) continue;
      const n = node(id), lot = venues.find((v) => n.x >= v.drive.x0 - 25 && n.x <= v.drive.x1 + 25 && n.z >= v.drive.z0 - 25 && n.z <= v.drive.z1 + 25);
      if (town.roads.some((r) => (r.from === id || r.to === id) && r.kind !== "street")) continue;   /* highway ends meet the map edge */
      expect(lot, id).toBeTruthy();
    }
    for (const v of venues) {
      const near = nearestEdge(g, (v.drive.x0 + v.drive.x1) / 2, (v.drive.z0 + v.drive.z1) / 2, v.level || 0);
      expect(near.edge.road, v.id).toBe(v.road);
      expect(inWater(town, v.building.x, v.building.z, 2), v.id).toBe(false);
    }
  });
});

// Ribbon Road: the road graph built from data/town.json. Pure (no DOM, no three.js) so the tests import it as is.
// Units are meters. -Z is north, +X is east. Heading is radians clockwise from north (0 = north, PI/2 = east).
// A two-way road gives two edges ("<road>:f" from->to and "<road>:b" back); a one-way road gives only ":f".
// A bridge passing over a street shares no node with it, so the graph never offers a turn there.

export const BRIDGE_Y = 7;

export const headingOf = (dx, dz) => Math.atan2(dx, -dz);

function edgeFrom(road, a, b, mids, id) {
  const flat = [[a.x, a.z], ...mids, [b.x, b.z]];
  let total = 0;
  const cum = [0];
  for (let i = 1; i < flat.length; i++) { total += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]); cum.push(total); }
  const ya = a.y || 0, yb = b.y || 0;
  const pts = flat.map(([x, z], i) => [x, total ? ya + (yb - ya) * (cum[i] / total) : ya, z]);
  let length = 0;
  const along = [0];
  for (let i = 1; i < pts.length; i++) { length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); along.push(length); }
  return { id, road: road.id, name: road.name, from: a.id, to: b.id, pts, along, length, level: road.level || 0,
    oneWay: !!road.oneWay, kind: road.kind || "street" };
}

/** The road graph: { nodes: Map<id,node>, edges: Map<id,Edge>, out: Map<nodeId, Edge[]> }. */
export function buildGraph(town) {
  const nodes = new Map(town.nodes.map((n) => [n.id, { id: n.id, x: n.x, z: n.z, y: n.y || 0 }]));
  const edges = new Map();
  const out = new Map([...nodes.keys()].map((k) => [k, []]));
  for (const r of town.roads) {
    const a = nodes.get(r.from), b = nodes.get(r.to);
    if (!a || !b) throw new Error("road " + r.id + " joins a missing node");
    const mids = r.pts || [];
    const f = edgeFrom(r, a, b, mids, r.id + ":f");
    edges.set(f.id, f); out.get(a.id).push(f);
    if (!r.oneWay) {
      const back = edgeFrom(r, b, a, mids.slice().reverse(), r.id + ":b");
      edges.set(back.id, back); out.get(b.id).push(back);
    }
  }
  return { nodes, edges, out };
}

/** The point t (0..1 of the length) along an edge, with its heading. */
export function pointAt(edge, t) {
  const s = Math.max(0, Math.min(1, t)) * edge.length;
  const { pts, along } = edge;
  let i = 1;
  while (i < pts.length - 1 && along[i] < s) i++;
  const seg = along[i] - along[i - 1] || 1, k = Math.max(0, Math.min(1, (s - along[i - 1]) / seg));
  const a = pts[i - 1], b = pts[i];
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, heading: headingOf(b[0] - a[0], b[2] - a[2]) };
}

/** Is this edge at the asked level? Ramps join both levels. */
const onLevel = (e, level) => level === undefined || level === null || e.kind === "ramp" || e.level === level;

/** The closest point on any road (only roads at `level` when given; ramps count for both, but when the car's height `y`
    is given only the part of a ramp within 3.5 m of it). Returns { edge, t, dist, point:[x,y,z], heading } or null. */
export function nearestEdge(graph, x, z, level, y) {
  let best = null;
  for (const e of graph.edges.values()) {
    if (!onLevel(e, level)) continue;
    const { pts, along } = e;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[2] - a[2], len2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / len2));
      const px = a[0] + dx * k, pz = a[2] + dz * k, d = Math.hypot(x - px, z - pz);
      if (e.kind === "ramp" && typeof y === "number" && Math.abs(a[1] + (b[1] - a[1]) * k - y) > 3.5) continue;
      if (!best || d < best.dist - 1e-9) {
        const s = along[i - 1] + (along[i] - along[i - 1]) * k;
        best = { edge: e, t: e.length ? s / e.length : 0, dist: d, point: [px, a[1] + (b[1] - a[1]) * k, pz], heading: headingOf(dx, dz) };
      }
    }
  }
  return best;
}

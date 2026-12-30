// Ribbon Road: the road graph built from data/town.json. Pure (no DOM, no three.js) so the tests import it as is.
// Units are meters. -Z is north, +X is east. Heading is radians clockwise from north (0 = north, PI/2 = east).
// A two-way road gives two edges ("<road>:f" from->to and "<road>:b" back); a one-way road gives only ":f".
// A bridge passing over a street shares no node with it, so the graph never offers a turn there.

export const BRIDGE_Y = 7;

export const headingOf = (dx, dz) => Math.atan2(dx, -dz);

/* a road drawn through its bend points as a smooth curve (centripetal Catmull-Rom), a point about every 6 m */
export function smoothLine(ctrl, spacing = 6) {
  if (ctrl.length < 3) return ctrl.map((p) => p.slice());
  const out = [ctrl[0].slice()];
  const P = [[2 * ctrl[0][0] - ctrl[1][0], 2 * ctrl[0][1] - ctrl[1][1]], ...ctrl,
    [2 * ctrl[ctrl.length - 1][0] - ctrl[ctrl.length - 2][0], 2 * ctrl[ctrl.length - 1][1] - ctrl[ctrl.length - 2][1]]];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const kt = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, 0.5);
    const t1 = kt(p0, p1), t2 = t1 + kt(p1, p2), t3 = t2 + kt(p2, p3);
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / spacing));
    for (let j = 1; j <= n; j++) {
      const t = t1 + ((t2 - t1) * j) / n;
      const L = (a, b, ta, tb) => [0, 1].map((c) => ((tb - t) / (tb - ta)) * a[c] + ((t - ta) / (tb - ta)) * b[c]);
      const A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3);
      out.push(j === n ? p2.slice() : L(B1, B2, t1, t2));
    }
  }
  return out;
}

/* a ramp that leaves or joins a highway starts on its own side of it (road.shiftFrom / shiftTo: meters to the right of the
   road's ":f" direction at that end), easing back to its own line over SHIFT_EASE meters, so the exit ramp carries on from
   the outer lanes and the walls and edge lines run on from the highway's instead of two ramps crossing in the middle */
export const SHIFT_EASE = 45;
/* a ramp that meets a highway end-on (road.flareFrom / flareTo: extra half width, meters, at that end) widens to the
   highway's width over FLARE_EASE meters, so the deck, its walls and where the car may drive taper instead of stepping */
export const FLARE_EASE = 40;
export function extraHalf(edge, s) {
  if (!edge || !edge.flare) return 0;
  const sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  return edge.flare[0] * sm(1 - s / FLARE_EASE) + edge.flare[1] * sm(1 - (edge.length - s) / FLARE_EASE);
}
export function shiftEnds(flat, cum, sA, sB, ease = SHIFT_EASE) {
  if (!sA && !sB) return flat;
  const total = cum[cum.length - 1], smooth = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  return flat.map((p, i) => {
    const a = flat[Math.max(0, i - 1)], b = flat[Math.min(flat.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    const o = sA * smooth(1 - cum[i] / ease) + sB * smooth(1 - (total - cum[i]) / ease);
    return [p[0] - (dz / L) * o, p[1] + (dx / L) * o];
  });
}

function edgeFrom(road, a, b, mids, id) {
  let flat = smoothLine([[a.x, a.z], ...mids, [b.x, b.z]]);
  let total = 0;
  let cum = [0];
  for (let i = 1; i < flat.length; i++) { total += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]); cum.push(total); }
  const back = id.endsWith(":b");
  if (road.shiftFrom || road.shiftTo) {
    flat = shiftEnds(flat, cum, back ? -(road.shiftTo || 0) : road.shiftFrom || 0, back ? -(road.shiftFrom || 0) : road.shiftTo || 0);
    total = 0; cum = [0];
    for (let i = 1; i < flat.length; i++) { total += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]); cum.push(total); }
  }
  const ya = a.y || 0, yb = b.y || 0;
  const pts = flat.map(([x, z], i) => [x, total ? ya + (yb - ya) * (cum[i] / total) : ya, z]);
  let length = 0;
  const along = [0];
  for (let i = 1; i < pts.length; i++) { length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); along.push(length); }
  /* climbs: a road whose ends sit on both sides of the 3.5 m line (the River Bridge's approaches rise from the street to
     the deck) joins both levels like a ramp, or a car on the street meets an invisible wall where it starts */
  const climbs = road.kind === "ramp" || (Math.min(ya, yb) <= 3.5 && Math.max(ya, yb) > 3.5);
  return { id, road: road.id, name: road.name, from: a.id, to: b.id, pts, along, length, level: road.level || 0, climbs,
    oneWay: !!road.oneWay, kind: road.kind || "street" , flare: road.flareFrom || road.flareTo ? (back ? [road.flareTo || 0, road.flareFrom || 0] : [road.flareFrom || 0, road.flareTo || 0]) : null };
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
const onLevel = (e, level) => level === undefined || level === null || e.climbs || e.level === level;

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
      if (e.climbs && typeof y === "number" && Math.abs(a[1] + (b[1] - a[1]) * k - y) > 3.5) continue;
      if (!best || d < best.dist - 1e-9) {
        const s = along[i - 1] + (along[i] - along[i - 1]) * k;
        best = { edge: e, t: e.length ? s / e.length : 0, dist: d, point: [px, a[1] + (b[1] - a[1]) * k, pz], heading: headingOf(dx, dz) };
      }
    }
  }
  return best;
}

/** Street-name signs: one per ground corner where three or more streets meet, with the different street names there.
    [{ node, x, z, names: [..] }]. */
export function signsFor(town, graph) {
  const at = new Map();
  for (const r of town.roads) {
    if (r.kind !== "street") continue;
    for (const n of [r.from, r.to]) { if (!at.has(n)) at.set(n, []); at.get(n).push(r.name); }
  }
  const out = [];
  for (const [id, list] of at) {
    if (list.length < 3) continue;
    const n = graph.nodes.get(id);
    if (!n || n.y > 0.05) continue;
    out.push({ node: id, x: n.x, z: n.z, names: [...new Set(list)] });
  }
  return out;
}

/** The district id of the road nearest to (x, z), for the name under the GPS. */
export function districtAt(town, graph, x, z) {
  const n = nearestEdge(graph, x, z);
  if (!n) return null;
  const r = town.roads.find((rd) => rd.id === n.edge.road);
  return (r && r.district) || null;
}

/** The shore of a "shape" water: its bend points as a smooth closed curve, [[x, z], ...] (cached on the water). */
export function waterOutline(w) {
  if (w._outline) return w._outline;
  const c = w.pts, n = c.length;
  const wrap = [c[n - 1], ...c, c[0], c[1]];
  const out = smoothLine(wrap, 4);
  /* keep one loop: from the first real point round to just before it again */
  const start = out.findIndex((p) => p[0] === c[0][0] && p[1] === c[0][1]);
  const end = out.findIndex((p, i) => i > start && p[0] === c[0][0] && p[1] === c[0][1]);
  Object.defineProperty(w, "_outline", { value: out.slice(start, end), enumerable: false });
  return w._outline;
}

function inShape(poly, x, z, pad) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  if (inside || pad <= 0) return inside;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i], dx = bx - ax, dz = bz - az;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - dx * k, z - az - dz * k) < pad) return true;
  }
  return false;
}

/** Is (x, z) in the bay, the river, the pond or the lake (with `pad` meters to spare)? */
export function inWater(town, x, z, pad = 0) {
  for (const w of town.water || []) {
    if (w.kind === "rect" && x > w.x1 - pad && x < w.x2 + pad && z > w.z1 - pad && z < w.z2 + pad) return true;
    if (w.kind === "circle" && Math.hypot(x - w.x, z - w.z) < w.r + pad) return true;
    if (w.kind === "shape" && inShape(waterOutline(w), x, z, pad)) return true;
  }
  return false;
}

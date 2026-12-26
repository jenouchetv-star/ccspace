// CCS 3D kit: the world cut into square cells, so whole cells can be skipped.
// - occupancy: a height grid of everything that blocks the view (buildings, houses), tallest per square.
// - buildVisibility: which cells can see which. Cell A sees cell B if any of a few sight lines from A (at the eye
//   height) to B (at 2 m) passes over every blocker in between. Blockers inside A and B themselves never block (a
//   viewer standing beside a building still sees past it). A cell always sees itself and its 8 neighbors.
// - makeVisibility: two tables, one at street level (1.5 m) and one raised (9 m, bridges and overpasses).
// - cellRegistry: shows or hides each cell's meshes for the camera: inside the draw distance, inside the detail
//   distance for small things, and in a cell the camera's cell can see. A camera above OPEN_SKY_Y (the start page,
//   the garage, the full map) skips occlusion, and so does a camera outside every known cell.
// Pure (no three), so the tests drive it.
export const OPEN_SKY_Y = 30;
export const STREET_EYE = 1.5, RAISED_EYE = 9, RAISED_FROM = 4, TARGET_Y = 2;

export const cellKey = (x, z, size) => Math.floor(x / size) + "," + Math.floor(z / size);
const parseKey = (k) => { const c = k.indexOf(","); return [+k.slice(0, c), +k.slice(c + 1)]; };

export function groupByCell(items, size, posOf) {
  const m = new Map();
  for (const it of items) {
    const [x, z] = posOf(it), k = cellKey(x, z, size);
    let a = m.get(k); if (!a) m.set(k, (a = [])); a.push(it);
  }
  return m;
}

export function occupancy(blockers, { res = 4, bounds }) {
  const w = Math.max(1, Math.ceil((bounds.x1 - bounds.x0) / res)), d = Math.max(1, Math.ceil((bounds.z1 - bounds.z0) / res));
  const h = new Float32Array(w * d);
  for (const b of blockers) {
    const i0 = Math.max(0, Math.floor((Math.min(b.x0, b.x1) - bounds.x0) / res)), i1 = Math.min(w - 1, Math.floor((Math.max(b.x0, b.x1) - bounds.x0) / res));
    const j0 = Math.max(0, Math.floor((Math.min(b.z0, b.z1) - bounds.z0) / res)), j1 = Math.min(d - 1, Math.floor((Math.max(b.z0, b.z1) - bounds.z0) / res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (b.h > h[j * w + i]) h[j * w + i] = b.h;
  }
  return { res, bounds, w, d, h };
}

/* true if the line from (ax, ay, az) to (bx, by, bz) clears every grid square outside the two cells */
function clear(grid, ax, ay, az, bx, by, bz, skipA, skipB, size) {
  const { res, bounds, w, d, h } = grid;
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 1e-6) return true;
  const steps = Math.ceil(len / res), inv = 1 / res, dy = by - ay;
  const ax0 = skipA[0] * size, ax1 = ax0 + size, az0 = skipA[1] * size, az1 = az0 + size;
  const bx0 = skipB[0] * size, bx1 = bx0 + size, bz0 = skipB[1] * size, bz1 = bz0 + size;
  const gx = bounds.x0, gz = bounds.z0;
  for (let s = 1; s < steps; s++) {
    const t = s / steps, x = ax + dx * t, z = az + dz * t;
    if ((x >= ax0 && x < ax1 && z >= az0 && z < az1) || (x >= bx0 && x < bx1 && z >= bz0 && z < bz1)) continue;
    const i = ((x - gx) * inv) | 0, j = ((z - gz) * inv) | 0;
    if (x < gx || z < gz || i >= w || j >= d) continue;
    if (h[j * w + i] > ay + dy * t) return false;
  }
  return true;
}

export function buildVisibility(grid, { size, keys, range, eyeY, samples = 3 }) {
  const cells = keys.map((k) => [k, parseKey(k)]);
  const out = new Map(cells.map(([k]) => [k, new Set([k])]));
  const pts = []; for (let a = 0; a < samples; a++) for (let b = 0; b < samples; b++) pts.push([(a + 0.5) / samples, (b + 0.5) / samples]);
  const center = (ij) => [(ij[0] + 0.5) * size, (ij[1] + 0.5) * size];
  for (const [ka, A] of cells) {
    const seen = out.get(ka), [cax, caz] = center(A);
    for (const [kb, B] of cells) {
      if (ka === kb || seen.has(kb)) continue;
      if (Math.abs(A[0] - B[0]) <= 1 && Math.abs(A[1] - B[1]) <= 1) { seen.add(kb); continue; }
      const [cbx, cbz] = center(B);
      if (Math.hypot(cbx - cax, cbz - caz) > range) continue;
      /* the center line first (it settles most open pairs), then the rest */
      let ok = clear(grid, cax, eyeY, caz, cbx, TARGET_Y, cbz, A, B, size);
      /* then matching sample points (a parallel bundle) and their mirror (crossing lines): 2 x samples^2 lines */
      for (let p = 0; !ok && p < pts.length; p++) {
        const q = pts.length - 1 - p;
        ok = clear(grid, (A[0] + pts[p][0]) * size, eyeY, (A[1] + pts[p][1]) * size, (B[0] + pts[p][0]) * size, TARGET_Y, (B[1] + pts[p][1]) * size, A, B, size)
          || clear(grid, (A[0] + pts[p][0]) * size, eyeY, (A[1] + pts[p][1]) * size, (B[0] + pts[q][0]) * size, TARGET_Y, (B[1] + pts[q][1]) * size, A, B, size);
      }
      if (ok) seen.add(kb);
    }
  }
  return out;
}

export function makeVisibility(grid, { size, keys, range, samples = 3 }) {
  return {
    street: buildVisibility(grid, { size, keys, range, eyeY: STREET_EYE, samples }),
    raised: buildVisibility(grid, { size, keys, range, eyeY: RAISED_EYE, samples }),
  };
}

export function cellRegistry({ size, vis }) {
  const items = [];
  let shown = 0, hidden = 0;
  return {
    /** box: [x0, z0, x1, z1] of the part; distances are measured to its nearest edge (a part can span a whole cell) */
    add(key, obj, { detail = false, center, box } = {}) {
      const c = center || (() => { const [i, j] = parseKey(key); return [(i + 0.5) * size, (j + 0.5) * size]; })();
      items.push({ key, obj, detail, cx: c[0], cz: c[1], box: box || [c[0], c[1], c[0], c[1]] });
    },
    update(cam, tier) {
      const table = !vis || cam.y > OPEN_SKY_Y ? null : cam.y > RAISED_FROM ? vis.raised : vis.street;
      const sees = table ? table.get(cellKey(cam.x, cam.z, size)) : null;
      const dd = tier.drawDistance, det = tier.detailDistance;
      shown = 0; hidden = 0;
      for (const it of items) {
        const b = it.box, dist = Math.hypot(Math.max(b[0] - cam.x, 0, cam.x - b[2]), Math.max(b[1] - cam.z, 0, cam.z - b[3]));
        const v = dist <= dd && (!it.detail || dist <= det) && (!sees || sees.has(it.key));
        it.obj.visible = v; if (v) shown++; else hidden++;
      }
    },
    stats: () => ({ shown, hidden }),
  };
}

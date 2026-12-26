// CCS 3D kit: corner shading (ambient occlusion) baked once, when the world is built, so it costs nothing while
// playing. Each vertex sends a fixed fan of short rays over its surface; rays that hit a box (a building, a house)
// or the ground soon darken it. The result multiplies the base color only (vertex colors), never the glow of lit
// windows. Pure (no three), so the tests drive it.

/** A spatial hash of boxes {x0,y0,z0,x1,y1,z1} on the ground plane, `size` meters a square. */
export function indexBoxes(boxes, size = 16) {
  const map = new Map();
  boxes.forEach((b, n) => {
    const i0 = Math.floor(Math.min(b.x0, b.x1) / size), i1 = Math.floor(Math.max(b.x0, b.x1) / size);
    const j0 = Math.floor(Math.min(b.z0, b.z1) / size), j1 = Math.floor(Math.max(b.z0, b.z1) / size);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i + "," + j; let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(n);
    }
  });
  const flat = new Float32Array(boxes.length * 6);
  boxes.forEach((b, n) => flat.set([Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.min(b.z0, b.z1), Math.max(b.x0, b.x1), Math.max(b.y0, b.y1), Math.max(b.z0, b.z1)], n * 6));
  return { size, map, flat, count: boxes.length };
}

/* fixed directions over the up hemisphere (a golden-angle spiral), never quite flat */
function hemisphere(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const y = 0.08 + 0.88 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}

/** One brightness per vertex in [floor, 1]. */
export function bakeAO(positions, normals, index, { radius = 6, rays = 12, floor = 0.45, ground = true } = {}) {
  const n = positions.length / 3, out = new Float32Array(n), dirs = hemisphere(rays);
  const { size, map, flat, count } = index;
  const stamp = new Int32Array(count).fill(-1), cand = [];
  for (let v = 0; v < n; v++) {
    let nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const px = positions[v * 3] + nx * 0.02, py = positions[v * 3 + 1] + ny * 0.02, pz = positions[v * 3 + 2] + nz * 0.02;
    /* a frame around the normal: t, n, b */
    let tx, ty, tz;
    if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 1; ty = 0; tz = 0; }
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    /* the boxes near this vertex */
    cand.length = 0;
    const i0 = Math.floor((px - radius) / size), i1 = Math.floor((px + radius) / size), j0 = Math.floor((pz - radius) / size), j1 = Math.floor((pz + radius) / size);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = map.get(i + "," + j); if (!a) continue;
      for (const k of a) if (stamp[k] !== v) { stamp[k] = v; cand.push(k); }
    }
    let occ = 0;
    for (const d of dirs) {
      const dx = tx * d[0] + nx * d[1] + bx * d[2], dy = ty * d[0] + ny * d[1] + by * d[2], dz = tz * d[0] + nz * d[1] + bz * d[2];
      let hit = Infinity;
      if (ground && dy < -1e-6 && py > 0) { const t = -py / dy; if (t < hit) hit = t; }
      for (const k of cand) {
        const o = k * 6;
        let t0 = 0, t1 = hit;
        /* slab test on x, y, z */
        let inv = 1 / dx, a = (flat[o] - px) * inv, b = (flat[o + 3] - px) * inv;
        if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue;
        inv = 1 / dy; a = (flat[o + 1] - py) * inv; b = (flat[o + 4] - py) * inv;
        if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue;
        inv = 1 / dz; a = (flat[o + 2] - pz) * inv; b = (flat[o + 5] - pz) * inv;
        if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue;
        if (t0 > 1e-4 && t0 < hit) hit = t0;
      }
      if (hit < radius) occ += 1 - hit / radius;
    }
    out[v] = Math.max(floor, 1 - (1 - floor) * Math.min(1, (occ / dirs.length) * 1.6));
  }
  return out;
}

/** RGB per vertex: base (white by default) times the shading. */
export function aoToColors(ao, base) {
  const out = new Float32Array(ao.length * 3);
  for (let i = 0; i < ao.length; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = (base ? base[i * 3 + c] : 1) * ao[i];
  return out;
}

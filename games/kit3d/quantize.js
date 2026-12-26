// CCS 3D kit: mesh quantization. Positions are stored as 16-bit numbers around the mesh's own center (the mesh is
// then placed at `offset` and scaled by `scale`), normals as 8-bit numbers, which roughly halves a static mesh's GPU
// memory. Pure (no three), so the tests drive it.
export function quantizePositions(p) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const c = i % 3; if (p[i] < lo[c]) lo[c] = p[i]; if (p[i] > hi[c]) hi[c] = p[i]; }
  if (!p.length) return { data: new Int16Array(0), offset: [0, 0, 0], scale: [1, 1, 1] };
  const offset = [0, 1, 2].map((c) => (lo[c] + hi[c]) / 2), scale = [0, 1, 2].map((c) => Math.max(1e-6, (hi[c] - lo[c]) / 2));
  const data = new Int16Array(p.length);
  for (let i = 0; i < p.length; i++) { const c = i % 3; data[i] = Math.max(-32767, Math.min(32767, Math.round(((p[i] - offset[c]) / scale[c]) * 32767))); }
  return { data, offset, scale };
}

export function quantizeNormals(n) {
  const out = new Int8Array(n.length);
  for (let i = 0; i < n.length; i++) out[i] = Math.max(-127, Math.min(127, Math.round(n[i] * 127)));
  return out;
}

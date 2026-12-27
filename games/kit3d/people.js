// CCS 3D kit: people from Quaternius's free (CC0) packs, assets/games/PEOPLE-CREDITS.md. Kart Rally's drivers only
// ever sit, so instead of a full model loader (and its weight in the trimmed three.js) this reads the small .glb
// files itself, puts each driver in the last frame of a pose (SitDown), and bakes the result into one plain mesh
// with the outfit painted on as vertex colors: one draw call per driver, no skeleton at run time. Never a CCS kid.

// the mohawk driver (Casual2_Male) is out (owner 2026-12-27: "swap out the mohawk character")
export const DRIVER_FILES = ["Casual_Male", "Casual_Female", "Casual3_Male", "Casual2_Female", "Casual3_Female"];

/** Bright race-day outfits (owner 2026-12-27: "give the kart race characters colorful clothing"). */
export const OUTFITS = [
  { shirt: "#FF5CA8", pants: "#2F6BFF", belt: "#FFC23D", hair: "#3B2416" },
  { shirt: "#22C7E8", pants: "#8E3CF0", belt: "#FF8A1F", hair: "#1E1410" },
  { shirt: "#FFC23D", pants: "#E83A5C", belt: "#2FD39B", hair: "#6B3A1E" },
  { shirt: "#7BDB2F", pants: "#1E5FD8", belt: "#FF5CA8", hair: "#2A1A12" },
  { shirt: "#FF7A1F", pants: "#14A3A3", belt: "#FFE45C", hair: "#C98A3E" },
  { shirt: "#A55CFF", pants: "#FF4F6E", belt: "#22C7E8", hair: "#4A2A18" },
];
/** Driver i's outfit with their skin tone. */
export const driverOutfit = (i, skin) => ({ ...OUTFITS[((i % OUTFITS.length) + OUTFITS.length) % OUTFITS.length], skin, face: "#FFFDF4" });

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Reads a .glb: its JSON and each buffer view's bytes (meshopt-compressed views decoded). */
export function parseGLB(arrayBuffer, decoder) {
  const dv = new DataView(arrayBuffer);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a glb");
  let off = 12, json = null, bin = null;
  while (off < arrayBuffer.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), data = new Uint8Array(arrayBuffer, off + 8, len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(data)); else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  const views = (json.bufferViews || []).map((bv) => {
    const mo = bv.extensions && bv.extensions.EXT_meshopt_compression;
    if (mo) {
      const out = new Uint8Array(mo.count * mo.byteStride), src = bin.subarray(mo.byteOffset || 0, (mo.byteOffset || 0) + mo.byteLength);
      decoder.decodeGltfBuffer(out, mo.count, mo.byteStride, src, mo.mode, mo.filter);
      return { bytes: out, stride: mo.byteStride };
    }
    return { bytes: bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), stride: bv.byteStride || 0 };
  });
  return { json, views };
}

/** An accessor as plain float numbers (normalized integers scaled back to -1..1 / 0..1). */
export function read(glb, i) {
  const a = glb.json.accessors[i], v = glb.views[a.bufferView], T = COMP[a.componentType], n = SIZE[a.type];
  const el = T.BYTES_PER_ELEMENT, stride = v.stride || n * el, base = v.bytes.byteOffset + (a.byteOffset || 0);
  const dv = new DataView(v.bytes.buffer), out = new Float32Array(a.count * n), k = a.normalized ? NORM[a.componentType] : 0;
  const get = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
  for (let j = 0; j < a.count; j++) for (let c = 0; c < n; c++) {
    let x = dv[get](base + j * stride + c * el, true);
    if (k) x = Math.max(x / k, -1);
    out[j * n + c] = x;
  }
  return out;
}

/**
 * Each node's translation / rotation / scale at `time` seconds into `clip` (null: the rest pose). Between keyframes
 * positions blend in a straight line and turns take the shortest way round; past the last key it holds the last one.
 */
export function trsAt(glb, clip, time) {
  const J = glb.json;
  const trs = J.nodes.map((n) => ({ t: n.translation ? [...n.translation] : [0, 0, 0], r: n.rotation ? [...n.rotation] : [0, 0, 0, 1], s: n.scale ? [...n.scale] : [1, 1, 1] }));
  const anim = clip && (J.animations || []).find((a) => a.name === clip);
  if (anim) for (const ch of anim.channels) {
    const key = { translation: "t", rotation: "r", scale: "s" }[ch.target.path];
    if (!key) continue;
    const s = anim.samplers[ch.sampler], inp = read(glb, s.input), out = read(glb, s.output), n = key === "r" ? 4 : 3, last = inp.length - 1;
    let i = 0; while (i < last && inp[i + 1] <= time) i++;
    const j = Math.min(i + 1, last), span = inp[j] - inp[i], u = s.interpolation === "STEP" || span <= 0 ? 0 : Math.min(1, Math.max(0, (time - inp[i]) / span));
    const a = out.subarray(i * n, i * n + n), b = out.subarray(j * n, j * n + n);
    let v;
    if (key === "r") {
      const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], sg = d < 0 ? -1 : 1;
      v = [0, 1, 2, 3].map((c) => a[c] * (1 - u) + b[c] * sg * u);
      const L = Math.hypot(...v) || 1; v = v.map((c) => c / L);
    } else v = [0, 1, 2].map((c) => a[c] * (1 - u) + b[c] * u);
    trs[ch.target.node][key] = v;
  }
  return trs;
}

/**
 * Poses a skinned character at the end of `clip` (null: the file's rest pose) and returns a non-indexed BufferGeometry
 * with position, normals and vertex colors from `outfit` (material name -> color: Skin, Shirt, Pants, Belt, Face, Hair).
 * smooth (default): matching corners of the same color are welded so the shading rolls smoothly over the body (owner
 * 2026-12-27: "make the poly mesh smoother"); edges between colors stay crisp. smooth:false gives the faceted look.
 * grip {x, y, z}: put both hands on a steering wheel (owner 2026-12-27: "put the drivers' hands on the steering wheel").
 * Points in the character's own space (as baked, facing +Z): each hand goes to (mid ± x, y, z), mid = between the
 * shoulders; a two-bone solve bends each elbow down and outward. Out-of-reach targets get as close as the arm allows.
 */
export function bakePose(THREE, glb, { clip = "SitDown", outfit = {}, smooth = true, grip = null } = {}) {
  const J = glb.json, nodes = J.nodes;
  // the pose: each node's TRS, overridden by the clip's last keyframe
  const trs = trsAt(glb, clip, Infinity);
  const local = trs.map(({ t, r, s }) => new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion(...r).normalize(), new THREE.Vector3(...s)));
  const world = nodes.map(() => null), parent = nodes.map(() => -1);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
  const W = (i) => world[i] || (world[i] = parent[i] < 0 ? local[i].clone() : W(parent[i]).clone().multiply(local[i]));
  if (grip) {
    const id = (nm) => nodes.findIndex((n) => n.name === nm), P = (i) => new THREE.Vector3().setFromMatrixPosition(W(i));
    // turn node i (in world space, about its own origin) by the rotation taking direction `from` to `to`
    const turn = (i, from, to) => {
      const q = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()), o = P(i);
      const R = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z));
      const want = R.multiply(W(i)), par = parent[i] < 0 ? new THREE.Matrix4() : W(parent[i]).clone().invert();
      local[i] = par.multiply(want); world.fill(null);
    };
    const sides = ["L", "R"].map((sd) => { const u = id("UpperArm." + sd), l = id("LowerArm." + sd); return { u, l, h: (nodes[l] && nodes[l].children || [])[0] }; }).filter((a) => a.u >= 0 && a.l >= 0 && a.h != null);
    if (sides.length === 2) {
      const mid = P(sides[0].u).add(P(sides[1].u)).multiplyScalar(0.5);
      sides.forEach(({ u, l, h }) => {
        const pu = P(u), a = pu.distanceTo(P(l)), b = P(l).distanceTo(P(h)), reach = a + b, sx = Math.sign(pu.x - mid.x) || 1;
        const T = new THREE.Vector3(mid.x + sx * grip.x, grip.y, grip.z);
        const d = Math.min(pu.distanceTo(T), reach * 0.995), dir = T.clone().sub(pu).normalize();
        const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
        const pole = new THREE.Vector3(sx * 0.6, -1, 0); pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();   // elbows bend down and out
        const E = pu.clone().add(dir.clone().multiplyScalar(a * cosA)).add(pole.multiplyScalar(a * sinA));
        turn(u, P(l).sub(pu), E.clone().sub(pu));
        turn(l, P(h).sub(P(l)), T.clone().sub(P(l)));
      });
    }
  }

  const C = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const pos = [], col = [], v = new THREE.Vector3(), acc = new THREE.Vector3(), tmp = new THREE.Vector3();
  nodes.forEach((node, ni) => {
    if (node.mesh == null) return;
    const skin = node.skin != null ? J.skins[node.skin] : null;
    let mats = null;
    if (skin) {
      const ibm = read(glb, skin.inverseBindMatrices);
      mats = skin.joints.map((j, k) => W(j).clone().multiply(new THREE.Matrix4().fromArray(ibm, k * 16)));
    }
    const still = W(ni);
    for (const p of J.meshes[node.mesh].primitives) {
      const P = read(glb, p.attributes.POSITION), idx = p.indices != null ? read(glb, p.indices) : null;
      const JO = skin ? read(glb, p.attributes.JOINTS_0) : null, WE = skin ? read(glb, p.attributes.WEIGHTS_0) : null;
      const name = (J.materials[p.material] || {}).name || "", hit = Object.keys(outfit).find((k) => name.toLowerCase().startsWith(k.toLowerCase()));
      const rgb = hit ? C(outfit[hit]) : C("#9AA0A8");
      const baked = new Float32Array(P.length);
      for (let i = 0; i < P.length / 3; i++) {
        v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        if (skin) {
          acc.set(0, 0, 0); let ws = 0;
          for (let c = 0; c < 4; c++) { const w = WE[i * 4 + c]; if (w <= 0) continue; ws += w; acc.addScaledVector(tmp.copy(v).applyMatrix4(mats[JO[i * 4 + c]]), w); }
          v.copy(ws > 0 ? acc.multiplyScalar(1 / ws) : v.applyMatrix4(still));
        } else v.applyMatrix4(still);
        baked[i * 3] = v.x; baked[i * 3 + 1] = v.y; baked[i * 3 + 2] = v.z;
      }
      const count = idx ? idx.length : P.length / 3;
      for (let i = 0; i < count; i++) { const k = idx ? idx[i] : i; pos.push(baked[k * 3], baked[k * 3 + 1], baked[k * 3 + 2]); col.push(...rgb); }
    }
  });
  const g = new THREE.BufferGeometry();
  if (smooth) {
    const map = new Map(), P2 = [], C2 = [], idx = [], q = (x) => Math.round(x * 1e4);
    for (let i = 0; i < pos.length / 3; i++) {
      const key = q(pos[i * 3]) + "," + q(pos[i * 3 + 1]) + "," + q(pos[i * 3 + 2]) + "," + q(col[i * 3]) + "," + q(col[i * 3 + 1]) + "," + q(col[i * 3 + 2]);
      let k = map.get(key);
      if (k === undefined) { k = P2.length / 3; map.set(key, k); P2.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); C2.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]); }
      idx.push(k);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(P2, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C2, 3));
    g.setIndex(idx);
  } else {
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  }
  g.computeVertexNormals();   // indexed: smooth normals; non-indexed: flat, faceted
  return g;
}

/** Fetches and parses the drivers (one fetch each, in parallel). Resolves to an array of parsed files, null for any that failed. */
export async function loadDrivers(decoder, base = "/assets/games/kart-rally/drivers/") {
  await decoder.ready;
  return Promise.all(DRIVER_FILES.map(async (n) => {
    try { const r = await fetch(base + n + ".glb"); if (!r.ok) throw new Error(r.status); return parseGLB(await r.arrayBuffer(), decoder); }
    catch (e) { console.warn("driver " + n + " did not load", e); return null; }
  }));
}

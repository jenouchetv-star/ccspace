// CCS 3D kit: many animated people for the price of one draw per model. Each Quaternius character (CC0, see
// assets/games/PEOPLE-CREDITS.md) keeps its own skeleton; every frame of the clips we use is worked out once, up front,
// into a small table of bone positions (a float texture), and the graphics card bends each person's body from that
// table. Each person picks their own moment in their own clip, plus their own skin tone and hair colour.
import { read, trsAt } from "./people.js";

/* which parts of a model take the person's own colours, by the file's material name */
export const SLOT = { other: 0, skin: 1, skinDark: 2, hair: 3, hairLight: 4 };
export function slotOf(name) {
  const n = name.toLowerCase();
  if (n === "skin") return SLOT.skin;
  if (n.startsWith("skin")) return SLOT.skinDark;
  if (n === "hair_blond") return SLOT.hairLight;
  if (n.startsWith("hair") || n.startsWith("eyebrow") || n.startsWith("moustache") || n.startsWith("beard")) return SLOT.hair;
  return SLOT.other;
}

/** world matrix of every node for a pose (trs from trsAt) */
function worldOf(THREE, glb, trs) {
  const nodes = glb.json.nodes, parent = nodes.map(() => -1), world = nodes.map(() => null);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
  const local = trs.map(({ t, r, s }) => new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion(...r).normalize(), new THREE.Vector3(...s)));
  const W = (i) => world[i] || (world[i] = parent[i] < 0 ? local[i].clone() : W(parent[i]).clone().multiply(local[i]));
  nodes.forEach((_, i) => W(i));
  return world;
}

/**
 * A skinned model, ready to draw many times over.
 * clips: [{ name, frames, loop }]; smooth (default true) rounds the shading. → { geometry (bind pose with aJoint, aWeight, aSlot, color), bones (Float32Array, RGBA,
 * width = joints × 4, one row per frame), width, rows, joints, clips: { name: { start, frames, dur, loop } },
 * height, ground (lowest point standing in the first frame of the first clip), stride (metres the feet travel in one walk
 * cycle, when a clip named "Walk" is asked for) }.
 */
export function skinnedModel(THREE, glb, clips, { smooth = true } = {}) {
  const J = glb.json, skins = J.skins || [], joff = [], ibms = [];
  let joints = 0;
  skins.forEach((sk, k) => { joff[k] = joints; joints += sk.joints.length; ibms[k] = read(glb, sk.inverseBindMatrices); });
  const pos = [], nor = [], col = [], slot = [], jo = [], we = [], idx = [];
  J.nodes.forEach((node) => {
    if (node.mesh == null || node.skin == null) return;
    for (const p of J.meshes[node.mesh].primitives) {
      const P = read(glb, p.attributes.POSITION), N = read(glb, p.attributes.NORMAL), JO = read(glb, p.attributes.JOINTS_0), WE = read(glb, p.attributes.WEIGHTS_0);
      const I = p.indices != null ? read(glb, p.indices) : null, base = pos.length / 3, m = J.materials[p.material] || {};
      const c = (m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor) || [0.6, 0.6, 0.6, 1], sl = slotOf(m.name || "");
      for (let i = 0; i < P.length / 3; i++) {
        pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nor.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); col.push(c[0], c[1], c[2]); slot.push(sl);
        let ws = 0; for (let q = 0; q < 4; q++) ws += WE[i * 4 + q];
        for (let q = 0; q < 4; q++) { jo.push(JO[i * 4 + q] + joff[node.skin]); we.push(ws > 0 ? WE[i * 4 + q] / ws : q === 0 ? 1 : 0); }
      }
      const n = I ? I.length : P.length / 3;
      for (let i = 0; i < n; i++) idx.push(base + (I ? I[i] : i));
    }
  });
  /* smooth shading (as the drivers, owner 2026-12-27: "make the poly mesh smoother"): corners at the same spot with the
     same material share one averaged normal, so the light rolls over the body; edges between materials stay crisp */
  if (smooth) {
    const sum = new Map(), key = (i) => Math.round(pos[i * 3] * 1e4) + "," + Math.round(pos[i * 3 + 1] * 1e4) + "," + Math.round(pos[i * 3 + 2] * 1e4) + "," + col[i * 3] + "," + col[i * 3 + 1] + "," + col[i * 3 + 2];
    for (let i = 0; i < pos.length / 3; i++) {
      const k = key(i), a = sum.get(k) || [0, 0, 0];
      a[0] += nor[i * 3]; a[1] += nor[i * 3 + 1]; a[2] += nor[i * 3 + 2]; sum.set(k, a);
    }
    for (let i = 0; i < pos.length / 3; i++) {
      const a = sum.get(key(i)), L = Math.hypot(a[0], a[1], a[2]);
      if (L > 1e-6) { nor[i * 3] = a[0] / L; nor[i * 3 + 1] = a[1] / L; nor[i * 3 + 2] = a[2] / L; }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geometry.setAttribute("aSlot", new THREE.Float32BufferAttribute(slot, 1));
  geometry.setAttribute("aJoint", new THREE.Float32BufferAttribute(jo, 4));
  geometry.setAttribute("aWeight", new THREE.Float32BufferAttribute(we, 4));
  geometry.setIndex(idx);

  const width = joints * 4, info = {}, rowsData = [], M = new THREE.Matrix4(), B = new THREE.Matrix4();
  const animOf = (name) => (J.animations || []).find((a) => a.name === name);
  const durOf = (a) => Math.max(...a.samplers.map((s) => J.accessors[s.input].max[0]));
  const frameWorlds = [];
  for (const c of clips) {
    const a = animOf(c.name); if (!a) continue;
    const dur = durOf(a), start = rowsData.length;
    for (let f = 0; f < c.frames; f++) {
      const t = c.loop ? (dur * f) / c.frames : (dur * f) / Math.max(1, c.frames - 1);
      const W = worldOf(THREE, glb, trsAt(glb, c.name, t)), row = new Float32Array(width * 4);
      skins.forEach((sk, k) => sk.joints.forEach((j, q) => {
        M.multiplyMatrices(W[j], B.fromArray(ibms[k], q * 16));
        row.set(M.elements, (joff[k] + q) * 16);   /* four texels: the matrix's four columns */
      }));
      rowsData.push(row); frameWorlds.push({ clip: c.name, W });
    }
    info[c.name] = { start, frames: c.frames, dur, loop: !!c.loop };
  }
  const rows = rowsData.length, bones = new Float32Array(width * 4 * rows);
  rowsData.forEach((r, i) => bones.set(r, i * width * 4));

  /* size: skin the first frame on the CPU and measure it */
  const v = new THREE.Vector3(), acc = new THREE.Vector3(), tmp = new THREE.Vector3(), mats = [];
  for (let j = 0; j < joints; j++) mats.push(new THREE.Matrix4().fromArray(bones, j * 16));
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pos.length / 3; i++) {
    v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); acc.set(0, 0, 0);
    for (let q = 0; q < 4; q++) { const w = we[i * 4 + q]; if (w > 0) acc.addScaledVector(tmp.copy(v).applyMatrix4(mats[jo[i * 4 + q]]), w); }
    lo = Math.min(lo, acc.y); hi = Math.max(hi, acc.y);
  }
  /* how far one walk cycle carries the body: a planted foot slides back by its step while the body goes forward, and
     each foot is planted for about 60% of the cycle */
  let stride = 0;
  const foot = J.nodes.findIndex((n) => n.name === "Foot.L");
  if (info.Walk && foot >= 0) {
    const zs = frameWorlds.filter((f) => f.clip === "Walk").map((f) => new THREE.Vector3().setFromMatrixPosition(f.W[foot]).z);
    stride = (Math.max(...zs) - Math.min(...zs)) / 0.6;
  }
  return { geometry, bones, width, rows, joints, clips: info, height: hi - lo, ground: lo, stride };
}

/* the shader additions: bend the body by the bone table, and colour skin and hair per person */
const HEAD = `
uniform highp sampler2D crowdBones;
attribute vec4 aJoint;
attribute vec4 aWeight;
attribute float aSlot;
attribute vec3 iAnim;
attribute vec3 iSkin;
attribute vec3 iHair;
mat4 crowdBone(float row, float j) {
  int x = int(j + 0.5) * 4, y = int(row + 0.5);
  return mat4(texelFetch(crowdBones, ivec2(x, y), 0), texelFetch(crowdBones, ivec2(x + 1, y), 0),
              texelFetch(crowdBones, ivec2(x + 2, y), 0), texelFetch(crowdBones, ivec2(x + 3, y), 0));
}
mat4 crowdMix(float j) { return crowdBone(iAnim.x, j) * (1.0 - iAnim.z) + crowdBone(iAnim.y, j) * iAnim.z; }
void main() {
  mat4 crowdSkin = aWeight.x * crowdMix(aJoint.x);   /* most corners follow one or two bones: skip the empty ones */
  if (aWeight.y > 0.0) crowdSkin += aWeight.y * crowdMix(aJoint.y);
  if (aWeight.z > 0.0) crowdSkin += aWeight.z * crowdMix(aJoint.z);
  if (aWeight.w > 0.0) crowdSkin += aWeight.w * crowdMix(aJoint.w);`;
function patch(shader, tex, { normals, colors }) {
  shader.uniforms.crowdBones = { value: tex };
  let v = shader.vertexShader.replace("void main() {", HEAD);
  v = v.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed = (crowdSkin * vec4(position, 1.0)).xyz;");
  if (normals) v = v.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n  objectNormal = normalize(mat3(crowdSkin) * objectNormal);");
  if (colors) v = v.replace("#include <color_vertex>", `#include <color_vertex>
  vColor = aSlot > 3.5 ? mix(iHair, vec3(0.75, 0.6, 0.35), 0.35) : aSlot > 2.5 ? iHair : aSlot > 1.5 ? iSkin * 0.8 : aSlot > 0.5 ? iSkin : color;`);
  shader.vertexShader = v;
}

/**
 * One InstancedMesh for `capacity` people sharing a model from skinnedModel. Per person (index i):
 * set(i, matrix, rowA, rowB, blend) and paint(i, skinColor, hairColor) (THREE.Color, linear). Hide someone with a zero-scale
 * matrix, or keep the people who come and go at the end and draw only the first `shown` with show(shown).
 */
export function crowdMesh(THREE, model, capacity, { roughness = 0.78 } = {}) {
  const tex = new THREE.DataTexture(model.bones, model.width, model.rows, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const geometry = model.geometry.clone();
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3), skin = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3), hair = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  anim.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("iAnim", anim); geometry.setAttribute("iSkin", skin); geometry.setAttribute("iHair", hair);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  material.onBeforeCompile = (sh) => patch(sh, tex, { normals: true, colors: true });
  material.customProgramCacheKey = () => "kit-crowd";
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => patch(sh, tex, { normals: false, colors: false });
  depth.customProgramCacheKey = () => "kit-crowd-depth";
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.customDepthMaterial = depth;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = false;
  return {
    mesh, texture: tex,
    set(i, matrix, rowA, rowB, blend) { mesh.setMatrixAt(i, matrix); anim.setXYZ(i, rowA, rowB, blend); },
    paint(i, skinC, hairC) { skin.setXYZ(i, skinC.r, skinC.g, skinC.b); hair.setXYZ(i, hairC.r, hairC.g, hairC.b); skin.needsUpdate = hair.needsUpdate = true; },
    show(shown) { mesh.count = Math.max(0, Math.min(capacity, shown)); },
    commit() { mesh.instanceMatrix.needsUpdate = true; anim.needsUpdate = true; },
  };
}

/** rows to show for a clip at `phase` (0..1 of a cycle, wraps for loops): [rowA, rowB, blend] */
export function rowsAt(model, clip, phase) {
  const c = model.clips[clip]; if (!c) return [0, 0, 0];
  const p = c.loop ? phase - Math.floor(phase) : Math.min(1, Math.max(0, phase));
  const f = c.loop ? p * c.frames : p * (c.frames - 1), a = Math.min(c.frames - 1, Math.floor(f)), b = c.loop ? (a + 1) % c.frames : Math.min(c.frames - 1, a + 1);
  return [c.start + a, c.start + b, f - a];
}

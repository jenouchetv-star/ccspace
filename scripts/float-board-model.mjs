// Float the Board: builds the low-poly "Pico-style" board and its breadboard strip in three.js and writes
// assets/ar/float-the-board/board.glb. Every tappable part is its own node named by its id in assets/lib/floatBoard.js
// PARTS (power, ground, resistor, led, button, strip), so a tap on a mesh finds its part by walking up to that name.
// Also: "board" and "chip" (drawn, not tappable), "button_cap" (moves when pressed) and "bypass" (the plain wire that
// takes the resistor's place in What if?, hidden until then). Colours follow the mockup's drawing.
//   node scripts/float-board-model.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import * as THREE from "../assets/vendor/three/0.160.0/three.module.min.js";
import { W, px, PWR, GND, BTN } from "../assets/ar/float-the-board/layout.js";

const OUT = new URL("../assets/ar/float-the-board/board.glb", import.meta.url);
const S = 1 / 52;

/* ---- shapes, in the mockup's units ---- */
/** A box from (x0, y0, z0) to (x1, y1, z1). */
function box(x0, y0, z0, x1, y1, z1) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0) * S, Math.abs(z1 - z0) * S, Math.abs(y1 - y0) * S);
  const [x, y, z] = W((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  g.translate(x, y, z);
  return g;
}
/** An upright cylinder at (x, y) from z0 to z1. */
function cyl(x, y, z0, z1, r, seg = 12) {
  const g = new THREE.CylinderGeometry(r * S, r * S, (z1 - z0) * S, seg);
  const [cx, cy, cz] = W(x, y, (z0 + z1) / 2);
  g.translate(cx, cy, cz);
  return g;
}
/** A cylinder lying along x, from x0 to x1, at (y, z). */
function rod(x0, x1, y, z, r, seg = 10) {
  const g = new THREE.CylinderGeometry(r * S, r * S, (x1 - x0) * S, seg);
  g.rotateZ(Math.PI / 2);
  const [cx, cy, cz] = W((x0 + x1) / 2, y, z);
  g.translate(cx, cy, cz);
  return g;
}
/** The top half of a ball at (x, y, z). */
function dome(x, y, z, r) {
  const g = new THREE.SphereGeometry(r * S, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const [cx, cy, cz] = W(x, y, z);
  g.translate(cx, cy, cz);
  return g;
}
/** A wire arching from (x, y0) on the board up and over to (x, y1) on the strip. */
function wire(x, y0, y1, r = 0.55) {
  const v = (p) => new THREE.Vector3(...W(...p));
  const curve = new THREE.QuadraticBezierCurve3(v([x, y0, 2.3]), v([x, (y0 + y1) / 2, 13]), v([x, y1, 3.05]));
  return new THREE.TubeGeometry(curve, 12, r * S, 6, false);
}
/** A thin lead along a list of points. */
function lead(points, r = 0.25) {
  const v = points.map((p) => new THREE.Vector3(...W(...p)));
  const path = new THREE.CurvePath();
  for (let i = 0; i < v.length - 1; i++) path.add(new THREE.LineCurve3(v[i], v[i + 1]));
  return new THREE.TubeGeometry(path, Math.max(2, (v.length - 1) * 2), r * S, 5, false);
}

/* ---- materials ---- */
const MAT = {
  pcb: "#2F8F4E", gold: "#E2B33C", usb: "#C9CED3", chip: "#2B3035", part: "#3A4046", silk: "#BFE3C8",
  strip: "#F3EFE6", hole: "#A39C8E", railRed: "#D6453B", railBlue: "#1273B0", lead: "#8C939A",
  wireRed: "#D6453B", wireGround: "#4A5157", wireBlue: "#1273B0",
  buttonBase: "#3E464C", buttonCap: "#F2C230", led: "#E8392E", resistor: "#D9B98A",
  band1: "#7A4A23", band2: "#22262A", band3: "#8A4A2A", band4: "#C9A23A",
};

/* ---- the parts: name -> [[material, geometry], ...] ---- */
const parts = {};
const add = (name, mat, g) => { (parts[name] = parts[name] || []).push([mat, g]); };

/* the board (not tappable) */
add("board", "pcb", box(0, 0, 0, 52, 21, 2));
for (let i = 0; i < 20; i++) { add("board", "gold", box(px(i) - 0.7, -0.2, 2, px(i) + 0.7, 1.4, 2.25)); add("board", "gold", box(px(i) - 0.7, 19.6, 2, px(i) + 0.7, 21.2, 2.25)); }
add("board", "usb", box(-1.6, 7.4, 2, 4.4, 13.6, 4.6));
add("board", "part", box(14, 8, 2, 17, 10, 2.8));
add("board", "part", box(34, 7, 2, 37.5, 10.5, 2.9));
add("board", "gold", box(40, 13, 2, 41.4, 14.2, 2.6)); add("board", "gold", box(43, 13, 2, 44.4, 14.2, 2.6)); add("board", "gold", box(8, 14, 2, 9.4, 15.2, 2.6));
add("board", "silk", box(1.6, 2.4, 2, 50.4, 2.8, 2.05)); add("board", "silk", box(1.6, 18.2, 2, 50.4, 18.6, 2.05));
add("chip", "chip", box(21.5, 6.2, 2, 31.5, 15.8, 3.2));

/* the breadboard strip, its rails, holes and the jumpers lying on it */
add("strip", "strip", box(2, 25, 0, 50, 37, 3));
add("strip", "railRed", box(3, 25.9, 3, 49, 26.3, 3.06));
add("strip", "railBlue", box(3, 35.7, 3, 49, 36.1, 3.06));
for (let x = 3.6; x < 49; x += 2.5) for (const y of [27.5, 29, 30.5, 32.5, 34]) add("strip", "hole", box(x - 0.3, y - 0.3, 3, x + 0.3, y + 0.3, 3.04));
add("strip", "lead", lead([[PWR, 27.5, 3.05], [PWR, 31.5, 3.05], [42.2, 31.5, 3.05]]));
add("strip", "lead", lead([[31.8, 31.5, 3.05], [29.4, 31.5, 3.05]]));
add("strip", "lead", lead([[24.6, 31.5, 3.05], [GND, 31.5, 3.05], [GND, 27.5, 3.05]]));
add("strip", "lead", lead([[11, 33, 3.05], [13, 35.9, 3.05]]));

/* power: the red wire from GP15, and a red mark on its pin */
add("power", "wireRed", wire(PWR, 20.6, 27.5));
add("power", "wireRed", box(PWR - 0.9, 19.4, 2.25, PWR + 0.9, 21.4, 2.7));
/* ground: the dark wire back to GND */
add("ground", "wireGround", wire(GND, 20.6, 27.5));
add("ground", "wireGround", box(GND - 0.9, 19.4, 2.25, GND + 0.9, 21.4, 2.7));

/* the button: its base, the blue wire to GP14, and the cap (its own node, so it can press down) */
add("button", "buttonBase", box(6, 29, 3, 11, 34, 5));
add("button", "wireBlue", wire(BTN, 20.6, 28.6, 0.45));
add("button_cap", "buttonCap", cyl(8.5, 31.5, 5, 6.6, 1.6));

/* the LED: a red body with a dome, its legs in the strip */
add("led", "led", cyl(27, 31.5, 3, 3.7, 2.6));
add("led", "led", cyl(27, 31.5, 3.7, 6.4, 2.2));
add("led", "led", dome(27, 31.5, 6.4, 2.2));
add("led", "lead", lead([[29.4, 31.5, 3.05], [28.2, 31.5, 3.6]]));
add("led", "lead", lead([[24.6, 31.5, 3.05], [25.8, 31.5, 3.6]]));

/* the resistor: a tan body with four colour bands, its legs bent down into the strip */
add("resistor", "resistor", rod(33, 41, 31.5, 4.7, 0.75));
[[34.4, "band1"], [36.4, "band2"], [38.4, "band3"], [40, "band4"]].forEach(([x, m]) => add("resistor", m, rod(x, x + 0.8, 31.5, 4.7, 0.8)));
add("resistor", "lead", lead([[42.2, 31.5, 3.05], [41.6, 31.5, 4.7], [41, 31.5, 4.7]]));
add("resistor", "lead", lead([[31.8, 31.5, 3.05], [32.4, 31.5, 4.7], [33, 31.5, 4.7]]));

/* What if?: the plain wire in the resistor's place (hidden until then) */
add("bypass", "lead", lead([[42.2, 31.5, 3.05], [41.6, 31.5, 3.9], [32.4, 31.5, 3.9], [31.8, 31.5, 3.05]], 0.35));

/* ---- glTF 2.0 binary ---- */
const chunks = [];
let byteLength = 0;
const json = { asset: { version: "2.0", generator: "scripts/float-board-model.mjs" }, scene: 0, scenes: [{ name: "float-the-board", nodes: [0] }],
  nodes: [{ name: "float-the-board", children: [] }], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
const matIndex = {};
function material(name) {
  if (matIndex[name] !== undefined) return matIndex[name];
  const c = new THREE.Color(MAT[name]);   /* colours given in sRGB; glTF wants linear */
  const lin = c.clone();
  json.materials.push({ name, pbrMetallicRoughness: { baseColorFactor: [lin.r, lin.g, lin.b, 1], metallicFactor: name === "gold" || name === "lead" ? 0.4 : 0, roughnessFactor: 0.75 } });
  return (matIndex[name] = json.materials.length - 1);
}
function view(typed, target) {
  const pad = (4 - (byteLength % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); byteLength += pad; }
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  json.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: buf.length, target });
  chunks.push(buf); byteLength += buf.length;
  return json.bufferViews.length - 1;
}
/** Joins geometries into one primitive's position, normal and index arrays. */
function merge(geoms) {
  const pos = [], nor = [], idx = [];
  let base = 0;
  for (const g of geoms) {
    const p = g.getAttribute("position"), n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < p.count; i++) idx.push(i + base);
    base += p.count;
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: base > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}
function mesh(name, list) {
  const byMat = new Map();
  for (const [m, g] of list) byMat.set(m, [...(byMat.get(m) || []), g]);
  const primitives = [];
  for (const [m, geoms] of byMat) {
    const { pos, nor, idx } = merge(geoms);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i + k]); max[k] = Math.max(max[k], pos[i + k]); }
    json.accessors.push({ bufferView: view(pos, 34962), componentType: 5126, count: pos.length / 3, type: "VEC3", min, max });
    const pa = json.accessors.length - 1;
    json.accessors.push({ bufferView: view(nor, 34962), componentType: 5126, count: nor.length / 3, type: "VEC3" });
    const na = json.accessors.length - 1;
    json.accessors.push({ bufferView: view(idx, 34963), componentType: idx instanceof Uint32Array ? 5125 : 5123, count: idx.length, type: "SCALAR" });
    primitives.push({ attributes: { POSITION: pa, NORMAL: na }, indices: json.accessors.length - 1, material: material(m) });
  }
  json.meshes.push({ name, primitives });
  return json.meshes.length - 1;
}
const nodeOf = {};
for (const name of ["board", "chip", "strip", "power", "ground", "resistor", "led", "button", "bypass"]) {
  json.nodes.push({ name, mesh: mesh(name, parts[name]) });
  nodeOf[name] = json.nodes.length - 1;
  json.nodes[0].children.push(nodeOf[name]);
}
/* the cap is the button's child, so a tap on it is a tap on the button */
json.nodes.push({ name: "button_cap", mesh: mesh("button_cap", parts.button_cap) });
json.nodes[nodeOf.button].children = [json.nodes.length - 1];

const bin = Buffer.concat(chunks);
const binPad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
json.buffers.push({ byteLength: binPad.length });
let jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binPad.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binPad.length, 0); bh.writeUInt32LE(0x004e4942, 4);
mkdirSync(new URL("./", OUT), { recursive: true });
const glb = Buffer.concat([header, jh, jsonBuf, bh, binPad]);
writeFileSync(OUT, glb);
console.log("wrote", OUT.pathname, glb.length, "bytes,", json.nodes.length, "nodes");

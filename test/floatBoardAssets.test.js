// Float the Board's files: the libraries kept in the repo (no CDN at run time) with their licenses, the low-poly board
// (a GLB built by scripts/float-board-model.mjs, its parts named so a tap finds the part), the card picture the camera
// tracks, and Heart's recorded voice for the K-1 part lines and question. Never the real board maker's name.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { PARTS } from "../assets/lib/floatBoard.js";

const root = new URL("../", import.meta.url);
const at = (p) => new URL(p, root);
const has = (p) => existsSync(at(p));

const VENDOR = [
  "assets/vendor/three/0.160.0/three.module.min.js",
  "assets/vendor/three/0.160.0/addons/loaders/GLTFLoader.js",
  "assets/vendor/three/0.160.0/addons/utils/BufferGeometryUtils.js",
  "assets/vendor/three/0.160.0/LICENSE",
  "assets/vendor/three/0.160.0/addons/renderers/CSS3DRenderer.js",
  "assets/vendor/mind-ar/1.2.5/mindar-image-three.prod.js",
  "assets/vendor/mind-ar/1.2.5/controller-mGt1s8dJ.js",
  "assets/vendor/mind-ar/1.2.5/ui-fBadYuor.js",
  "assets/vendor/mind-ar/1.2.5/LICENSE",
  "assets/vendor/model-viewer/3.5.0/model-viewer.min.js",
  "assets/vendor/model-viewer/3.5.0/LICENSE",
  "assets/vendor/qrcode-generator/1.4.4/qrcode.js",
  "assets/vendor/qrcode-generator/1.4.4/LICENSE",
];

/** The JSON chunk of a GLB file. */
function glbJson(path) {
  const b = readFileSync(at(path));
  expect(b.readUInt32LE(0)).toBe(0x46546c67);            // "glTF"
  expect(b.readUInt32LE(4)).toBe(2);
  const len = b.readUInt32LE(12);
  expect(b.readUInt32LE(16)).toBe(0x4e4f534a);           // "JSON"
  return JSON.parse(b.slice(20, 20 + len).toString("utf8"));
}

describe("vendored libraries", () => {
  for (const f of VENDOR) it(f, () => { expect(has(f)).toBe(true); expect(statSync(at(f)).size).toBeGreaterThan(100); });
  it("the licenses are the expected ones", () => {
    expect(readFileSync(at("assets/vendor/three/0.160.0/LICENSE"), "utf8")).toMatch(/MIT License/);
    expect(readFileSync(at("assets/vendor/mind-ar/1.2.5/LICENSE"), "utf8")).toMatch(/MIT/);
    expect(readFileSync(at("assets/vendor/model-viewer/3.5.0/LICENSE"), "utf8")).toMatch(/Apache License/);
    expect(readFileSync(at("assets/vendor/qrcode-generator/1.4.4/LICENSE"), "utf8")).toMatch(/MIT/);
  });
});

describe("the board model", () => {
  const glb = "assets/ar/float-the-board/board.glb";
  it("exists and is under 300 KB", () => {
    expect(has(glb)).toBe(true);
    expect(statSync(at(glb)).size).toBeLessThan(300 * 1024);
  });
  it("names a node for every part", () => {
    const names = glbJson(glb).nodes.map((n) => n.name);
    for (const p of PARTS) expect(names).toContain(p.id);
    for (const id of ["power", "ground", "resistor", "led", "button", "strip"]) expect(names).toContain(id);
  });
  it("is built by a script that can make it again", () => {
    expect(has("scripts/float-board-model.mjs")).toBe(true);
  });
});

describe("the card picture and the voice", () => {
  it("has the target picture and its compiled tracking file", () => {
    expect(has("assets/ar/float-the-board/target.png")).toBe(true);
    expect(has("assets/ar/float-the-board/target.mind")).toBe(true);
    expect(statSync(at("assets/ar/float-the-board/target.mind")).size).toBeGreaterThan(1000);
  });
  it("has a recorded clip for each part and the K-1 question", () => {
    for (const p of PARTS) expect(has(`assets/ar/float-the-board/voice/${p.id}.mp3`), p.id).toBe(true);
    expect(has("assets/ar/float-the-board/voice/quiz-k1.mp3")).toBe(true);
  });
});

describe("never the real board maker's name", () => {
  const walk = (dir) => readdirSync(at(dir), { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(dir + d.name + "/") : [dir + d.name]);
  it("in the AR files and the page", () => {
    const files = [...walk("assets/ar/"), "scripts/float-board-model.mjs"].filter((f) => /\.(js|mjs|html|json|glb|svg)$/.test(f));
    if (has("ar/float-the-board/")) files.push(...walk("ar/float-the-board/"));
    for (const f of files) expect(readFileSync(at(f), "latin1"), f).not.toMatch(/raspberry/i);
  });
});

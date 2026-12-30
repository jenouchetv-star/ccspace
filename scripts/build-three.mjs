/* CCS 3D kit: a trimmed three.js 0.160 for the kit's games (phase 3, Kart Rally's new look).
   Run `node scripts/build-three.mjs` after changing KIT_THREE_NAMES; the output is committed, so the site still
   needs no build step when it deploys. Keep the output smaller than the r128 build (603,445 bytes). */
import { fileURLToPath } from "node:url";
import { writeFileSync, statSync, mkdtempSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";

export const KIT_THREE_NAMES = [
  // what race.js and arcade-kit.js use today
  "Mesh", "Color", "MeshBasicMaterial", "Vector3", "DoubleSide", "AdditiveBlending", "Float32BufferAttribute",
  "MeshLambertMaterial", "Group", "TorusGeometry", "BufferGeometry", "SphereGeometry", "PlaneGeometry",
  "CylinderGeometry", "BufferAttribute", "RepeatWrapping", "PointsMaterial", "Points", "MeshStandardMaterial",
  "ConeGeometry", "CanvasTexture", "WebGLRenderer", "SpriteMaterial", "Sprite", "Scene", "PerspectiveCamera",
  "OctahedronGeometry", "MeshPhongMaterial", "IcosahedronGeometry", "Fog", "CircleGeometry", "BackSide",
  "TextureLoader", "Shape", "Quaternion", "Object3D", "MixOperation", "Matrix4", "Matrix3", "InstancedMesh",
  "HemisphereLight", "ExtrudeGeometry", "Euler", "DirectionalLight", "CubeTexture", "ClampToEdgeWrapping",
  "CatmullRomCurve3", "BoxGeometry", "AddOperation",
  // what the kit modules in the new look need
  "MeshPhysicalMaterial", "WebGLRenderTarget", "ShaderMaterial", "ColorManagement", "LinearSRGBColorSpace",
  "SRGBColorSpace", "PCFSoftShadowMap", "ACESFilmicToneMapping", "DataTexture", "HalfFloatType", "DepthTexture",
  "OrthographicCamera", "Vector2", "Vector4", "Box3", "Sphere", "Frustum", "LOD", "MathUtils", "Clock", "Raycaster",
  "InstancedBufferAttribute", "LinearFilter", "NearestFilter", "RGBAFormat", "UnsignedByteType", "NoToneMapping",
  "FrontSide", "NormalBlending", "LatheGeometry", "TubeGeometry", "CapsuleGeometry", "ShaderChunk", "UniformsUtils",
  "LinearMipmapLinearFilter", "FloatType", "UnsignedIntType", "DepthFormat", "Uint16BufferAttribute",
  "Uint32BufferAttribute", "Int16BufferAttribute", "Int8BufferAttribute", "Curve", "Vector2", "Path",
  // what Sky Hoops' engine (flight-new.js) adds
  "DodecahedronGeometry", "AmbientLight", "GridHelper",
];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = join(ROOT, "assets/vendor/three/0.160.0/three.kit.min.js");

async function build() {
  const { build: esbuild } = await import("esbuild");
  const names = [...new Set(KIT_THREE_NAMES)];
  const dir = mkdtempSync(join(tmpdir(), "three-kit-"));
  const entry = join(dir, "entry.js");
  const src = join(ROOT, "assets/vendor/three/0.160.0/three.module.min.js").replace(/\\/g, "/");
  writeFileSync(entry, "export { " + names.join(", ") + " } from " + JSON.stringify(src) + ";\n");
  await esbuild({ entryPoints: [entry], bundle: true, format: "esm", minify: true, treeShaking: true, outfile: OUT, legalComments: "none",
    banner: { js: "/* three.js 0.160.0 (MIT, see LICENSE), trimmed for the CCS 3D kit by scripts/build-three.mjs */" } });
  console.log("three.kit.min.js:", statSync(OUT).size, "bytes (r128 build: 603445)");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) build();

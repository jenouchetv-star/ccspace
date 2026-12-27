// Shrinks the Quaternius people for Kart Rally and Ribbon Road (owner OK 2026-12-27). Run from a folder with
// @gltf-transform/core@4, @gltf-transform/extensions@4, @gltf-transform/functions@4 and meshoptimizer installed:
//   node slim-people.mjs <in.gltf> <out.glb> <Clip,Clip,...>

// Keeps only the animations we use, cleans up, and writes a compact .glb (quantized; plain GLTFLoader reads it).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune, dedup, resample, weld, meshopt, quantize } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const [, , src, out, keepCsv] = process.argv;
const keep = new Set(keepCsv.split(","));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(src);
// kids' site: no weapons, ever (the Suit man ships holding a pistol)
for (const n of doc.getRoot().listNodes()) if (/pistol|gun|sword|knife|rifle|axe/i.test(n.getName())) n.dispose();
// no textures in these models: the UVs are dead weight
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const uv = p.getAttribute("TEXCOORD_0"); if (uv) { p.setAttribute("TEXCOORD_0", null); uv.dispose(); } }
for (const a of doc.getRoot().listAnimations()) if (!keep.has(a.getName())) a.dispose();
await doc.transform(resample(), dedup(), weld(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeWeight: 8 }), meshopt({ encoder: MeshoptEncoder, level: "high" }));
await io.write(out, doc);
console.log(out.split(/[\\/]/).pop(), doc.getRoot().listAnimations().map((a) => a.getName()).join(","));

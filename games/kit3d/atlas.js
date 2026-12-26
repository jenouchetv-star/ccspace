// CCS 3D kit: the trim sheet. Many building textures packed into one sheet, so many building styles share one
// material and one draw call per cell. Each vertex carries its texture's rectangle in the sheet (attribute
// atlasRect = [u0, v0, du, dv]); the shader wraps the UV inside that rectangle (fract) and samples with the unwrapped
// UV's slopes (textureGrad), so tiling textures still tile and there are no seams from mipmaps.
// packAtlas and rectUV are pure (tests drive them); patchAtlas changes a three.js material's shader.

/** Shelf packing, tallest first. Returns the sheet size and each item's drawable rectangle (inside `pad`). */
export function packAtlas(items, maxWidth = 2048, pad = 8) {
  const order = [...items].sort((a, b) => b.h - a.h || b.w - a.w);
  const rects = new Map();
  let x = 0, y = 0, shelf = 0, width = 0;
  for (const it of order) {
    const w = it.w + pad * 2, h = it.h + pad * 2;
    if (w > maxWidth) throw new Error("atlas item too wide: " + it.id);
    if (x + w > maxWidth) { y += shelf; x = 0; shelf = 0; }
    rects.set(it.id, { x: x + pad, y: y + pad, w: it.w, h: it.h });
    x += w; shelf = Math.max(shelf, h); width = Math.max(width, x);
  }
  const used = y + shelf;
  let height = 1; while (height < used) height *= 2;
  let wpow = 1; while (wpow < width) wpow *= 2;
  /* keep the requested order in the map */
  const out = new Map(items.map((it) => [it.id, rects.get(it.id)]));
  return { width: Math.min(maxWidth, wpow), height, rects: out };
}

/** [u0, v0, du, dv] for a rectangle (top-left pixel origin) in WebGL texture space (v from the bottom). */
export function rectUV(r, width, height) {
  return [r.x / width, 1 - (r.y + r.h) / height, r.w / width, r.h / height];
}

export const ATLAS_GLSL = `
vec4 atlasSample( sampler2D t, vec2 uv, vec4 r ) {
  vec2 w = r.xy + fract(uv) * r.zw;
  return textureGrad( t, w, dFdx( uv ) * r.zw, dFdy( uv ) * r.zw );
}`;

/** Makes a three.js material sample its map, emissive map and normal map inside each vertex's atlasRect.
    ShaderChunk is THREE.ShaderChunk (passed in, so this module needs no three import). */
export function patchAtlas(material, ShaderChunk) {
  const swap = (chunk, from, to) => ShaderChunk[chunk].split(from).join(to);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <uv_pars_vertex>", "#include <uv_pars_vertex>\nattribute vec4 atlasRect;\nvarying vec4 vAtlasRect;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvAtlasRect = atlasRect;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <uv_pars_fragment>", "#include <uv_pars_fragment>\nvarying vec4 vAtlasRect;\n" + ATLAS_GLSL)
      .replace("#include <map_fragment>", swap("map_fragment", "texture2D( map, vMapUv )", "atlasSample( map, vMapUv, vAtlasRect )"))
      .replace("#include <emissivemap_fragment>", swap("emissivemap_fragment", "texture2D( emissiveMap, vEmissiveMapUv )", "atlasSample( emissiveMap, vEmissiveMapUv, vAtlasRect )"))
      .replace("#include <normal_fragment_maps>", swap("normal_fragment_maps", "texture2D( normalMap, vNormalMapUv )", "atlasSample( normalMap, vNormalMapUv, vAtlasRect )"));
  };
  material.customProgramCacheKey = () => "ccs-atlas";
  material.needsUpdate = true;
  return material;
}

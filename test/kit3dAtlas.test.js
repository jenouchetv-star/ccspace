// CCS 3D kit: the trim sheet. Building textures packed into one sheet; a shader helper keeps each one tiling inside
// its own rectangle, so many building styles share one material (fewer draw calls).
import { describe, it, expect } from "vitest";
import { packAtlas, rectUV, ATLAS_GLSL } from "../games/kit3d/atlas.js";

describe("3D kit trim sheet", () => {
  it("packs without overlaps, inside the sheet, power-of-two height", () => {
    const a = packAtlas([{ id: "brick", w: 512, h: 512 }, { id: "office", w: 512, h: 1024 }, { id: "shop", w: 1024, h: 256 }, { id: "siding", w: 256, h: 256 }]);
    const R = [...a.rects.values()];
    expect(R.length).toBe(4);
    for (const r of R) { expect(r.x + r.w).toBeLessThanOrEqual(a.width); expect(r.y + r.h).toBeLessThanOrEqual(a.height); expect(r.x).toBeGreaterThanOrEqual(0); }
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const A = R[i], B = R[j]; expect(A.x + A.w <= B.x || B.x + B.w <= A.x || A.y + A.h <= B.y || B.y + B.h <= A.y).toBe(true);
    }
    expect(Math.log2(a.height) % 1).toBe(0);
    expect(a.rects.get("office")).toMatchObject({ w: 512, h: 1024 });
  });
  it("rectUV flips v and the shader helper wraps with textureGrad", () => {
    expect(rectUV({ x: 0, y: 0, w: 512, h: 512 }, 2048, 2048)).toEqual([0, 0.75, 0.25, 0.25]);
    expect(ATLAS_GLSL).toContain("textureGrad");
    expect(ATLAS_GLSL).toContain("fract(uv)");
  });
});

# Ribbon Road: turns an AI-made car shape (Hunyuan3D, no texture) into the game's CCS car.
#   1. cuts off the floor plate the AI copied from the picture
#   2. cuts out the wheels (the game adds its own rolling wheels)
#   3. reduces the triangles (vertex clustering)
#   4. colours every vertex by projecting the side / front / back / top views of the approved sheet onto it
#   5. writes a small GLB: positions, normals, colours (alpha = 1 where the body paint is), wheel spots in extras
# Usage: python -I scripts/ribbon-road-car.py <shape.glb> <sheet.png> <out.glb>
# Sheet boxes (pixels in the 2720 x 1532 sheet) are in VIEWS below; the car's front is +z, up +y, its left side +x.
import json, struct, sys
import numpy as np
from PIL import Image

LENGTH = 4.75          # meters, the game's car length
CELL = 1 / 260         # clustering cell, as a share of the car's length
VIEWS = {               # crop boxes on the sheet around each view (car plus some background)
    "side": (140, 50, 1430, 445),     # left side, nose to the left
    "front": (1960, 50, 2530, 445),
    "back": (1960, 460, 2530, 855),
    "top": (140, 470, 1400, 900),     # from above, nose to the left
}

def load(path):
    b = open(path, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); data = b[20 + jl + 8:]
    def acc(i):
        a = j["accessors"][i]; bv = j["bufferViews"][a["bufferView"]]; off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]; dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a["componentType"]]
        arr = np.frombuffer(data, dtype=dt, count=a["count"] * n, offset=off)
        return arr.reshape(-1, n) if n > 1 else arr
    pr = j["meshes"][0]["primitives"][0]
    return acc(pr["attributes"]["POSITION"]).astype(np.float64), acc(pr["indices"]).reshape(-1, 3).astype(np.int64)

def keep_faces(P, F, mask):
    F = F[mask]; used = np.unique(F); remap = -np.ones(len(P), np.int64); remap[used] = np.arange(len(used))
    return P[used], remap[F]

def main(shape, sheet, out):
    P, F = load(shape)
    # 1. the floor plate: a thin slab at the very bottom, much wider than the car
    y0 = P[:, 1].min(); plate_top = y0 + 0.024
    car = P[P[:, 1] > plate_top + 0.01]
    lo, hi = car.min(0), car.max(0)
    v = P[F]; cen = v.mean(1)
    inside = (cen[:, 0] > lo[0] - 0.01) & (cen[:, 0] < hi[0] + 0.01) & (cen[:, 2] > lo[2] - 0.01) & (cen[:, 2] < hi[2] + 0.01)
    P, F = keep_faces(P, F, inside & (v[:, :, 1].min(1) > plate_top))
    # scale to meters, wheels-bottom on y = 0, centred
    lo, hi = P.min(0), P.max(0); k = LENGTH / (hi[2] - lo[2])
    P = (P - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]) * k
    halfW, H = (P[:, 0].max() - P[:, 0].min()) / 2, P[:, 1].max()
    # 2. wheels: the body touches the ground only at the tyres; find the two contact spots along z
    low = P[P[:, 1] < 0.05]
    zs = np.sort(low[:, 2]); gaps = np.diff(zs); cut = np.argmax(gaps)
    front_z, rear_z = zs[cut + 1:].mean(), zs[:cut + 1].mean()
    front_z, rear_z = max(front_z, rear_z), min(front_z, rear_z)
    R = 0.36
    wheels = [[s * (halfW - 0.13), R, z] for z in (front_z, rear_z) for s in (1, -1)]
    v = P[F]; cen = v.mean(1)
    in_wheel = np.zeros(len(F), bool)
    for wx, wy, wz in wheels:
        d = np.hypot(cen[:, 1] - wy, cen[:, 2] - wz)
        in_wheel |= (d < R * 1.02) & (np.abs(cen[:, 0]) > halfW - 0.30) & (np.sign(cen[:, 0]) == np.sign(wx))
    P, F = keep_faces(P, F, ~in_wheel)
    # 3. vertex clustering
    cell = LENGTH * CELL
    key = np.floor(P / cell).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    n = inv.max() + 1
    NP = np.zeros((n, 3)); np.add.at(NP, inv, P); NP /= np.bincount(inv, minlength=n)[:, None]
    NF = inv[F]
    NF = NF[(NF[:, 0] != NF[:, 1]) & (NF[:, 1] != NF[:, 2]) & (NF[:, 0] != NF[:, 2])]
    P, F = keep_faces(NP, NF, np.ones(len(NF), bool))
    # normals
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    N = np.zeros_like(P)
    for c in range(3): np.add.at(N, F[:, c], fn)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    # 4. colours from the sheet views
    img = np.asarray(Image.open(sheet).convert("RGB")).astype(np.float64) / 255
    def view(name):
        x0, y0_, x1, y1 = VIEWS[name]; crop = img[y0_:y1, x0:x1]
        sat = crop.max(2) - crop.min(2); dark = crop.mean(2)
        m = (sat > 0.12) | (dark < 0.55)
        ys, xs = np.where(m)
        return crop, (xs.min(), ys.min(), xs.max(), ys.max())
    lo, hi = P.min(0), P.max(0)
    def sample(name, u, w):   # u, w in 0..1 across the car's box in that view
        crop, (bx0, by0, bx1, by1) = view(name)
        px = np.clip((bx0 + u * (bx1 - bx0)).astype(int), 0, crop.shape[1] - 1)
        py = np.clip((by0 + w * (by1 - by0)).astype(int), 0, crop.shape[0] - 1)
        return crop[py, px]
    nz = lambda a, b: (a - lo[b]) / (hi[b] - lo[b])
    up = 1 - nz(P[:, 1], 1)
    col = np.zeros_like(P); wsum = np.zeros(len(P))
    def add(c, wgt): nonlocal col, wsum; col += c * wgt[:, None]; wsum += wgt
    add(sample("side", 1 - nz(P[:, 2], 2), up), np.clip(np.abs(N[:, 0]), 0, 1) ** 2 + 1e-4)       # both sides from the left-side picture (the car is symmetric)
    add(sample("front", nz(P[:, 0], 0), up), np.clip(N[:, 2], 0, 1) ** 2)
    add(sample("back", 1 - nz(P[:, 0], 0), up), np.clip(-N[:, 2], 0, 1) ** 2)
    add(sample("top", 1 - nz(P[:, 2], 2), nz(P[:, 0], 0)), np.clip(N[:, 1], 0, 1) ** 2)
    col /= wsum[:, None]
    # paint = the blue body colour; everything else (glass, lights, trim) keeps its own colour
    r, g, b = col[:, 0], col[:, 1], col[:, 2]
    mx, mn = col.max(1), col.min(1); sat = (mx - mn) / (mx + 1e-6)
    hue = np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) % 360
    paint = ((hue > 185) & (hue < 250) & (sat > 0.22) & (mx > 0.12)).astype(np.float64)
    # smooth the mask over neighbours so no stray spots stay blue (or turn into paint)
    for _ in range(3):
        acc = np.zeros(len(P)); cnt = np.zeros(len(P))
        for c in range(3):
            fm = paint[F].mean(1); np.add.at(acc, F[:, c], fm); np.add.at(cnt, F[:, c], 1)
        paint = ((acc / np.maximum(cnt, 1)) > 0.5).astype(np.float64)
    # 5. write the GLB
    lin = np.where(col <= 0.04045, col / 12.92, ((col + 0.055) / 1.055) ** 2.4)   # glTF vertex colours are linear
    col = lin
    pos = P.astype(np.float32); nor = N.astype(np.float32)
    rgba = np.concatenate([col, paint[:, None]], 1).astype(np.float32); idx = F.astype(np.uint32).ravel()
    chunks = [pos.tobytes(), nor.tobytes(), rgba.tobytes(), idx.tobytes()]
    views, off = [], 0
    blob = b""
    for c in chunks:
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(c)}); blob += c; off += len(c)
        while off % 4: blob += b"\0"; off += 1
    gltf = {
        "asset": {"version": "2.0", "generator": "CCS ribbon-road-car.py", "copyright": "Chike's Creative Space"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "Body", "mesh": 0, "extras": {"wheels": [[round(a, 4) for a in w] for w in wheels], "wheelRadius": R}}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2}, "indices": 3, "material": 0}]}],
        "materials": [{"name": "Paint", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.3, "roughnessFactor": 0.35}}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(0).tolist(), "max": pos.max(0).tolist()},
            {"bufferView": 1, "componentType": 5126, "count": len(nor), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(rgba), "type": "VEC4"},
            {"bufferView": 3, "componentType": 5125, "count": len(idx), "type": "SCALAR"},
        ],
        "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(gltf).encode()
    while len(js) % 4: js += b" "
    with open(out, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(blob), 0x004E4942)); f.write(blob)
    print("triangles", len(F), "vertices", len(P), "size", round((P.max(0) - P.min(0)).tolist()[0], 2), round(H, 2), "wheels z", round(front_z, 2), round(rear_z, 2), "paint share", round(paint.mean(), 2))

if __name__ == "__main__":
    main(*sys.argv[1:4])

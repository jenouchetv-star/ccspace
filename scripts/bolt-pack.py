"""Bolt's Obstacle Course: pack the full-size art (docs/mockups) into small, game-ready files.

  backdrops   -> 1920 px wide webp (q80); animated worlds keep their mp4 loop
  pieces      -> tiles, objects, obstacles, terrain, effects: scaled so one tile is TILE px, webp (q85)
  moves       -> Bolt's and the rival's sprite sheets re-encoded (q78), same frames (24 a second)
and writes assets/games/bolt-course/art/manifest.json listing everything the game can load, per world.

Run: python scripts/bolt-pack.py   (or --feet-only to just refresh the per-frame feet in manifest.json)
"""
import json, os, shutil
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "docs", "mockups")
OUT = os.path.join(ROOT, "assets", "games", "bolt-course", "art")
TILE = 160            # px per tile in the packed pieces
SHEET_TILE = 310      # about how many px one tile is on the Higgsfield sheets
MOVE_H = 170          # standing Bolt's height in the packed move sheets (shown at about 150-300 px in the game)
WORLDS = ["sunny-meadow", "crate-canyon", "switch-factory", "gear-garage", "helper-hill", "space-station", "machine-warehouse", "boss-arena"]
ANIMATED = {"space-station", "machine-warehouse"}

def kb(p): return os.path.getsize(p) // 1024
def save_piece(src, dst, scale):
    im = Image.open(src).convert("RGBA")
    w, h = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    im.resize((w, h), Image.LANCZOS).save(dst, "WEBP", quality=85, method=6)
    return [w, h]

def add_feet(man):
    """Each move's clip has Bolt's own travel in it (a jump rises and lands inside the frame). Record the lowest
    drawn row of every frame ("feet"), so the game can pin his feet to where the rules put him and keep only the pose."""
    import numpy as np
    for who in ("bolt", "rival"):
        for name, m in man[who].items():
            a = np.array(Image.open(os.path.join(OUT, m["file"])).convert("RGBA"))[:, :, 3]
            feet = []
            for i in range(m["frames"]):
                x, y = (i % m["cols"]) * m["frameW"], (i // m["cols"]) * m["frameH"]
                rows = np.where((a[y:y + m["frameH"], x:x + m["frameW"]] > 40).any(1))[0]
                feet.append(int(rows.max()) if len(rows) else m["feetY"])
            m["feet"] = feet

def add_flag_pole(man):
    """The waving flag's pole sits at a different spot in each frame (owner, 2026-11-30: "the flag pole ... is moving back
    and forth"). Record the pole's middle in every frame ("poleX"), so the game lines the frames up on the pole."""
    import numpy as np
    f = man["fx"].get("flag")
    if not f: return
    a = np.array(Image.open(os.path.join(OUT, f["file"])).convert("RGBA"))[:, :, 3] > 40
    poles = []
    for i in range(f["frames"]):
        fr = a[:, i * f["frameW"]:(i + 1) * f["frameW"]]
        tall = [c for c in range(fr.shape[1]) if fr[:, c].sum() > 0.6 * fr.shape[0]]
        poles.append(round((min(tall) + max(tall)) / 2, 1) if tall else f["frameW"] / 2)
    f["poleX"] = poles
    f["baseY"] = int(max(np.where(a[:, i * f["frameW"]:(i + 1) * f["frameW"]].any(1))[0].max() for i in range(f["frames"])))   # the pole's foot: rows below it are empty
    # where each world's ground looks solid (grass blades or crust above it are soft): the eye reads "ground" there
    for wname, W in man["worlds"].items():
        P = W["pieces"]; g = P.get("tile-grass") or P.get("tile-top")
        if not g: continue
        t = np.array(Image.open(os.path.join(OUT, g["file"])).convert("RGBA"))[:, :, 3] > 40
        rows = [r for r in range(t.shape[0]) if t[r].sum() >= 0.92 * t.shape[1]]
        W["surface"] = round((rows[0] if rows else 0) / t.shape[0], 3)

def main():
    total = 0
    man = {"tile": TILE, "worlds": {}, "terrain": {}, "fx": {}, "bolt": {}, "rival": {}}
    scale = TILE / SHEET_TILE
    for w in WORLDS:
        src = os.path.join(SRC, "bolt-scenes", w); dst = os.path.join(OUT, "worlds", w)
        os.makedirs(os.path.join(dst, "obstacles"), exist_ok=True)
        entry = {"pieces": {}, "obstacles": {}}
        bg = Image.open(os.path.join(src, "backdrop.png")).convert("RGB")
        bg = bg.resize((1920, round(bg.height * 1920 / bg.width)), Image.LANCZOS)
        bg.save(os.path.join(dst, "backdrop.webp"), "WEBP", quality=80, method=6)
        entry["backdrop"] = "worlds/%s/backdrop.webp" % w; total += kb(os.path.join(dst, "backdrop.webp"))
        if w in ANIMATED:
            shutil.copy(os.path.join(src, "loop.mp4"), os.path.join(dst, "loop.mp4"))
            entry["loop"] = "worlds/%s/loop.mp4" % w; total += kb(os.path.join(dst, "loop.mp4"))
        for f in sorted(os.listdir(src)):
            if f.endswith(".png") and f != "backdrop.png":
                n = f[:-4]; entry["pieces"][n] = {"file": "worlds/%s/%s.webp" % (w, n), "size": save_piece(os.path.join(src, f), os.path.join(dst, n + ".webp"), scale)}
                total += kb(os.path.join(dst, n + ".webp"))
        od = os.path.join(src, "obstacles")
        if os.path.isdir(od):
            for f in sorted(os.listdir(od)):
                if f.endswith(".png") and f != "sheet.png":
                    n = f[:-4]; entry["obstacles"][n] = {"file": "worlds/%s/obstacles/%s.webp" % (w, n), "size": save_piece(os.path.join(od, f), os.path.join(dst, "obstacles", n + ".webp"), scale)}
                    total += kb(os.path.join(dst, "obstacles", n + ".webp"))
        man["worlds"][w] = entry
    # shared terrain and effects (effects strips keep their frames: frameW/H scale with them)
    for kind, folder in (("terrain", "terrain"), ("fx", "common")):
        src = os.path.join(SRC, "bolt-scenes", folder); dst = os.path.join(OUT, kind); os.makedirs(dst, exist_ok=True)
        meta = {}
        for jf in ("terrain-anim.json", "effects.json"):
            if os.path.exists(os.path.join(src, jf)): meta.update(json.load(open(os.path.join(src, jf))))
        for f in sorted(os.listdir(src)):
            if not f.endswith(".png"): continue
            n = f[:-4]; size = save_piece(os.path.join(src, f), os.path.join(dst, n + ".webp"), scale)
            item = {"file": "%s/%s.webp" % (kind, n), "size": size}
            key = n[3:] if n.startswith("fx-") else n
            if key in meta:
                m = meta[key]; item.update({"frames": m["frames"], "frameW": round(m["frameW"] * scale), "frameH": round(m["frameH"] * scale)})
            man[kind][key] = item; total += kb(os.path.join(dst, n + ".webp"))
    # moves: same frames, smaller files
    for who, src, prefix in (("bolt", os.path.join(SRC, "bolt-gifs", "moves"), "bolt-"), ("rival", os.path.join(SRC, "bolt-scenes", "rival", "moves"), "bolt-rv-")):
        dst = os.path.join(OUT, who); os.makedirs(dst, exist_ok=True)
        for f in sorted(os.listdir(src)):
            if not f.endswith(".json"): continue
            m = json.load(open(os.path.join(src, f))); name = f[len(prefix):-5].replace("sd-", "").replace("rv-", "")
            # standing Bolt drawn MOVE_H px tall (the sheets have him at boltH): each frame scaled on its own so the grid stays exact
            k = MOVE_H / m["boltH"]; sheet = Image.open(os.path.join(src, m["file"])).convert("RGBA")
            fw, fh = round(m["frameW"] * k), round(m["frameH"] * k); cols = m["cols"]; rows = (m["frames"] + cols - 1) // cols
            out = Image.new("RGBA", (fw * cols, fh * rows), (0, 0, 0, 0))
            for i in range(m["frames"]):
                sx, sy = (i % cols) * m["frameW"], (i // cols) * m["frameH"]
                fr = sheet.crop((sx, sy, sx + m["frameW"], sy + m["frameH"])).resize((fw, fh), Image.LANCZOS)
                out.paste(fr, ((i % cols) * fw, (i // cols) * fh))
            out.save(os.path.join(dst, name + ".webp"), "WEBP", quality=76, method=6)
            m.update({"file": "%s/%s.webp" % (who, name), "frameW": fw, "frameH": fh, "feetY": round(m["feetY"] * k), "boltH": MOVE_H})
            man[who][name] = m; total += kb(os.path.join(dst, name + ".webp"))
    add_feet(man)
    add_flag_pole(man)
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(man, fh, indent=1)
    print("packed", total // 1024, "MB total")
    for w in WORLDS:
        d = os.path.join(OUT, "worlds", w); s = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(d) for f in fs)
        print("  %-18s %5d KB" % (w, s // 1024))
    for who in ("bolt", "rival", "terrain", "fx"):
        d = os.path.join(OUT, who); s = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))
        print("  %-18s %5d KB" % (who, s // 1024))

if __name__ == "__main__":
    import sys
    if "--feet-only" in sys.argv:          # just add the per-frame feet to the packed manifest
        path = os.path.join(OUT, "manifest.json"); man = json.load(open(path, encoding="utf-8")); add_feet(man); add_flag_pole(man)
        json.dump(man, open(path, "w", encoding="utf-8"), indent=1); print("feet added")
    else:
        main()

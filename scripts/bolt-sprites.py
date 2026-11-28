"""Bolt's Obstacle Course: cut the Higgsfield sprite sheets into game sprite strips.

Each source sheet (assets/games/bolt-course/art/source/<name>.png) is a grid of frames on a plain white background.
For each sheet this:
  1. splits it into its grid cells (columns x rows),
  2. makes the white background transparent by flood-filling from the cell edges (white inside Bolt, like eye
     highlights, is enclosed by his outline and stays),
  3. trims every cell by the same box (the union of all the cells' content), so frames keep their place relative to
     each other (a jump stays high, a landing stays low),
  4. scales the frames to FRAME_H pixels tall and lays them side by side in one strip:
     assets/games/bolt-course/art/bolt-<name>.webp
and writes assets/games/bolt-course/art/sprites.json: { name: { frameW, frameH, frames, labels } }.

Run: python scripts/bolt-sprites.py
"""
import json
import os
from collections import deque

from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "..", "assets", "games", "bolt-course", "art")
SRC = os.path.join(ROOT, "source")
FRAME_H = 256
WHITE_TOL = 26          # how far from pure white still counts as background

# name: (source file, columns, rows, frame labels in reading order)
SHEETS = {
    "idle-walk": ("idle-walk.png", 4, 2, ["idle", "blink", "tilt", "bob", "walk1", "walk2", "walk3", "walk4"]),
    "jump": ("jump.png", 4, 2, ["crouch", "spring", "rise", "peak", "fall", "land", "bounce", "settle"]),
    "propeller": ("propeller.png", 3, 2, ["open", "pop", "lift", "fly", "descend", "close"]),
    "rocket": ("rocket.png", 3, 2, ["slide", "ready", "burst", "dash", "recoil", "stow"]),
    "wheels": ("wheels.png", 3, 2, ["crouch", "fold", "wheels", "roll", "ramp", "unfold"]),
    "climb": ("climb.png", 3, 2, ["step1", "step2", "step3", "ladder1", "ladder2", "ladderTop"]),
    "oops-win": ("oops-win.png", 4, 2, ["bonk", "dizzy", "shake", "sheepish", "cheer", "dance1", "dance2", "wave"]),
    "tools": ("tools.png", 3, 2, ["grab", "grabPull", "push", "pull", "magnet", "magnetCeiling"]),
    "powers": ("powers.png", 3, 2, ["shrink", "shrinkCrawl", "glide", "float", "scan", "helper"]),
}


def is_bg(p):
    r, g, b = p[0], p[1], p[2]
    return r >= 255 - WHITE_TOL and g >= 255 - WHITE_TOL and b >= 255 - WHITE_TOL


def clear_background(cell):
    """White touching the cell's edge becomes transparent (flood fill), with a soft edge for the outline's anti-aliasing."""
    cell = cell.convert("RGBA")
    w, h = cell.size
    px = cell.load()
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0)); q.append((x, h - 1))
    for y in range(h):
        q.append((0, y)); q.append((w - 1, y))
    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h:
            continue
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        p = px[x, y]
        if not is_bg(p):
            continue
        px[x, y] = (255, 255, 255, 0)
        q.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
    # soften the fringe: light pixels next to cleared ones get partly transparent
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            lum = (r + g + b) / 3
            if lum > 200:
                near = any(0 <= x + dx < w and 0 <= y + dy < h and px[x + dx, y + dy][3] == 0 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                if near:
                    px[x, y] = (r, g, b, int(max(0, min(255, (255 - lum) * 255 / 55))))
    return drop_edge_scraps(cell)


def drop_edge_scraps(cell):
    """A cell can catch a sliver of a neighbouring frame (the tip of an antenna from the row below). Pieces that touch
    the cell's edge and are small next to the biggest piece are cleared."""
    import numpy as np
    from scipy import ndimage
    a = np.array(cell)
    solid = a[:, :, 3] > 0
    labels, n = ndimage.label(solid, structure=np.ones((3, 3)))
    if n < 2:
        return cell
    sizes = ndimage.sum(solid, labels, range(1, n + 1))
    biggest = sizes.max()
    edge = set(np.unique(np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]]))) - {0}
    for lab in edge:
        if sizes[lab - 1] < biggest * 0.08:
            a[labels == lab, 3] = 0
    return Image.fromarray(a, "RGBA")


def main():
    manifest = {}
    for name, (src, cols, rows, labels) in SHEETS.items():
        path = os.path.join(SRC, src)
        if not os.path.exists(path):
            print("skip (no source yet):", name)
            continue
        sheet = Image.open(path).convert("RGB")
        W, H = sheet.size
        cw, ch = W // cols, H // rows
        cells = []
        for r in range(rows):
            for c in range(cols):
                cells.append(clear_background(sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))))
        # one trim box for the whole sheet, so frames keep their relative positions
        boxes = [cell.getbbox() for cell in cells if cell.getbbox()]
        x0 = max(0, min(b[0] for b in boxes) - 6); y0 = max(0, min(b[1] for b in boxes) - 6)
        x1 = min(cw, max(b[2] for b in boxes) + 6); y1 = min(ch, max(b[3] for b in boxes) + 6)
        scale = FRAME_H / (y1 - y0)
        fw = int(round((x1 - x0) * scale))
        strip = Image.new("RGBA", (fw * len(cells), FRAME_H), (0, 0, 0, 0))
        for i, cell in enumerate(cells):
            frame = cell.crop((x0, y0, x1, y1)).resize((fw, FRAME_H), Image.LANCZOS)
            strip.paste(frame, (i * fw, 0), frame)
        out = os.path.join(ROOT, "bolt-" + name + ".webp")
        strip.save(out, "WEBP", quality=90, method=6)
        manifest[name] = {"file": "bolt-" + name + ".webp", "frameW": fw, "frameH": FRAME_H, "frames": len(cells), "labels": labels}
        print("ok", name, len(cells), "frames", fw, "x", FRAME_H, os.path.getsize(out) // 1024, "KB")
    with open(os.path.join(ROOT, "sprites.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)


if __name__ == "__main__":
    main()

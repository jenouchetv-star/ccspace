"""Turn a Kling clip of Bolt on white into a transparent sprite strip + preview GIF.
usage: python video_to_strip.py <video.mp4> <name> [fps]
  1. ffmpeg pulls frames at <fps> (default 12)
  2. white touching the frame edge becomes transparent (connected components, so white inside Bolt stays)
  3. finds the cleanest loop (start s, length p where frame s+p looks most like frame s)
  4. trims every frame by one shared box, scales to 256 tall, writes strip webp + gif on sky blue
"""
import os, subprocess, sys, glob, json
import numpy as np
from PIL import Image
from scipy import ndimage

FFMPEG = r"C:\Users\JenoU\AppData\Roaming\Python\Python314\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
HERE = os.path.dirname(os.path.abspath(__file__))
TOL = 30
BOLT_H = 220          # standing Bolt, antenna tip to feet, in every sheet

video, name = sys.argv[1], sys.argv[2]
fps = int(sys.argv[3]) if len(sys.argv) > 3 else 12
fdir = os.path.join(HERE, "frames-" + name)
os.makedirs(fdir, exist_ok=True)
for f in glob.glob(os.path.join(fdir, "*.png")):
    os.remove(f)
subprocess.run([FFMPEG, "-loglevel", "error", "-i", video, "-vf", "fps=%d" % fps, os.path.join(fdir, "f%03d.png")], check=True)
paths = sorted(glob.glob(os.path.join(fdir, "f*.png")))
print("frames", len(paths))


def cutout(path):
    a = np.array(Image.open(path).convert("RGB")).astype(np.int16)
    white = (a >= 255 - TOL).all(axis=2)
    lab, n = ndimage.label(white)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bg = np.isin(lab, edge[edge > 0])
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # soft fringe: light pixels bordering background fade
    near = ndimage.binary_dilation(bg) & ~bg
    lum = a.mean(axis=2)
    fade = near & (lum > 200)
    alpha[fade] = np.clip((255 - lum[fade]) * 255 / 55, 0, 255).astype(np.uint8)
    # drop specks: keep only big solid pieces
    solid = alpha > 0
    lab2, n2 = ndimage.label(solid, structure=np.ones((3, 3)))
    if n2 > 1:
        sizes = ndimage.sum(solid, lab2, range(1, n2 + 1))
        keep = np.isin(lab2, np.nonzero(sizes >= sizes.max() * 0.02)[0] + 1)
        # a thin upright line on its own (a wall the clip drew, like oops's) is the game's job, not Bolt's
        for k, sl in enumerate(ndimage.find_objects(lab2), start=1):
            if sl is None: continue
            hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            if wid <= 10 and hgt > 60: keep[lab2 == k] = False
        alpha[~keep] = 0
    rgba = np.dstack([a.astype(np.uint8), alpha])
    return Image.fromarray(rgba, "RGBA")


frames = [cutout(p) for p in paths]

# a still, upright grey line the clip drew (oops's wall): columns where light grey fills much of the height in most
# frames. Only light grey is cleared there (Bolt's outline is near black, his colors are orange and teal).
def grey_mask(f):
    a = np.array(f).astype(np.int16)
    rgb = a[:, :, :3]; sat = rgb.max(2) - rgb.min(2); lum = rgb.mean(2)
    return (a[:, :, 3] > 0) & (sat < 28) & (lum > 45) & (lum < 240)
votes = sum((grey_mask(f).mean(0) > 0.35).astype(int) for f in frames)
wall = np.nonzero(votes > len(frames) * 0.5)[0]
if len(wall):
    cols = np.unique(np.clip(np.concatenate([wall + d for d in range(-3, 4)]), 0, frames[0].width - 1))
    print("clearing a still grey line at x =", cols.min(), "to", cols.max())
    for i, f in enumerate(frames):
        a = np.array(f); g = grey_mask(f)
        band = np.zeros_like(g); band[:, cols] = True
        a[g & band, 3] = 0
        # and the crumbs it leaves: small loose pieces in that band
        solid = a[:, :, 3] > 0
        lab3, n3 = ndimage.label(solid, structure=np.ones((3, 3)))
        if n3 > 1:
            sizes3 = ndimage.sum(solid, lab3, range(1, n3 + 1))
            for k, sl in enumerate(ndimage.find_objects(lab3), start=1):
                if sl is not None and sizes3[k - 1] < sizes3.max() * 0.02 and sl[1].start <= cols.max() and sl[1].stop >= cols.min():
                    a[lab3 == k, 3] = 0
        frames[i] = Image.fromarray(a, "RGBA")
small = [np.array(f.resize((160, 90))).astype(np.float32) for f in frames]

# best loop: a stretch that really moves (skips the still start and end), whose last frame leads back to its first.
# score = seam difference / average frame-to-frame motion inside the loop; p between 0.5s and 2s
step = [np.abs(small[i] - small[i + 1]).mean() for i in range(len(small) - 1)]
mode = sys.argv[4] if len(sys.argv) > 4 else "loop"
if mode == "action":
    # one-shot move: from the first real motion to the last, plus a couple of still frames each side
    thresh = max(step) * 0.12
    moving = [i for i, v in enumerate(step) if v > thresh]
    s = max(0, moving[0] - 2); e = min(len(frames), moving[-1] + 3)
    d, p = 0.0, e - s
    top = min((f.getbbox() or (0, 9999))[1] for f in frames[s:e])
    print("action frames", s, "to", e, "| highest point y =", top, "(0 = touching the top edge)")
else:
    lo, hi = int(len(frames) * 0.15), int(len(frames) * 0.92)
    best = None
    for p in range(max(6, fps // 2), fps * 2 + 1):
        for s in range(lo, hi - p):
            motion = np.mean(step[s:s + p])
            seam = np.abs(small[s + p - 1] - small[s]).mean()      # last frame -> first frame jump
            score = abs(seam - motion) / motion + (np.abs(small[s] - small[s + p]).mean() / motion)
            if best is None or score < best[0]:
                best = (score, s, p)
    d, s, p = best
print("loop start", s, "length", p, "(%.2fs)" % (p / fps), "diff %.2f" % d)
loop = frames[s:s + p]

boxes = [f.getbbox() for f in loop if f.getbbox()]
x0 = max(0, min(b[0] for b in boxes) - 6); y0 = max(0, min(b[1] for b in boxes) - 6)
x1 = min(loop[0].width, max(b[2] for b in boxes) + 6); y1 = min(loop[0].height, max(b[3] for b in boxes) + 6)
# one scale for every move: standing Bolt (frame 0 is the still) is always BOLT_H pixels tall,
# so moves that travel (jump, float) get taller frames instead of a smaller Bolt
sb = frames[0].getbbox()
scale = BOLT_H / (sb[3] - sb[1])
fw = int(round((x1 - x0) * scale))
FRAME_H = int(round((y1 - y0) * scale))
cols = min(len(loop), 16)                  # a grid, so long moves stay under WebP's 16383 px limit
rows = (len(loop) + cols - 1) // cols
strip = Image.new("RGBA", (fw * cols, FRAME_H * rows), (0, 0, 0, 0))
gif = []
for i, f in enumerate(loop):
    fr = f.crop((x0, y0, x1, y1)).resize((fw, FRAME_H), Image.LANCZOS)
    strip.paste(fr, ((i % cols) * fw, (i // cols) * FRAME_H), fr)
    bg = Image.new("RGBA", fr.size, (210, 236, 248, 255)); bg.alpha_composite(fr)
    gif.append(bg.convert("RGB").quantize(colors=128))
strip.save(os.path.join(HERE, "bolt-" + name + ".webp"), "WEBP", quality=90, method=6)
gif[0].save(os.path.join(HERE, "bolt-" + name + ".gif"), save_all=True, append_images=gif[1:], duration=int(1000 / fps), loop=0)
json.dump({"file": "bolt-" + name + ".webp", "frameW": fw, "frameH": FRAME_H, "frames": len(loop), "cols": cols, "boltH": BOLT_H,
           "feetY": int(round((sb[3] - y0) * scale)), "fps": fps, "loop": mode != "action"},
          open(os.path.join(HERE, "bolt-" + name + ".json"), "w"), indent=2)
print("strip", fw, "x", FRAME_H, len(loop), "frames", os.path.getsize(os.path.join(HERE, "bolt-" + name + ".webp")) // 1024, "KB")

// Ribbon Road: the town in three.js, built from the road graph. Roads are ribbons with painted lines; bridges and ramps
// are concrete decks on pillars with barriers; downtown sits on a concrete plaza with curbs; buildings line the streets
// with window textures that light up at night; streetlights pool warm light on the road; a skyline and hills fade into
// the fog. Everything is drawn from code (canvas textures), so nothing here is a picture used elsewhere on the site.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "/assets/vendor/three/0.160.0/addons/utils/BufferGeometryUtils.js";
import { nearestEdge, inWater, signsFor, waterOutline, extraHalf } from "./town.js";
import { houseFront, wallWindows, WIN } from "./house.js";
import { stationLayout, inRect } from "./energy.js";
import { cellKey, occupancy, makeVisibility, cellRegistry } from "../../kit3d/cells.js";
import { quantizePositions, quantizeNormals } from "../../kit3d/quantize.js";
import { TIERS } from "../../kit3d/quality.js";
import { leafCrown, setLeafTier, drawLeaves, leafMaterial, branches, bushGeometry } from "../../kit3d/foliage.js";
import { makeScatter, DENSITY } from "../../kit3d/scatter.js";
import { groundContact } from "../../kit3d/contact.js";
import { useSoftShadows } from "../../kit3d/shadows.js";
import { detailFromMap, breakTiling } from "../../kit3d/surface.js";
import { shade, tint, shiftU } from "../../kit3d/variety.js";
import { PROPS } from "../../kit3d/props.js";
import { rippleWater, mistCards, drawMist, makeMist } from "../../kit3d/water.js";
import { skyTime, bounceDir, raysFor, sunRays, sunRaysCanvas } from "../../kit3d/sky.js";

export const HALF = { street: 5.5, highway: 8, ramp: 4.2 };
const DECK = 1.3;          /* bridge deck thickness */
const SIDEWALK = 4.5;      /* plaza strip between curb and buildings */

/* ---------- small helpers ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
function tex(c, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, n, colors, r, size = 2) {
  for (let i = 0; i < n; i++) { g.fillStyle = colors[(r() * colors.length) | 0]; g.globalAlpha = 0.25 + r() * 0.5; g.fillRect(r() * w, r() * h, size * (0.5 + r()), size * (0.5 + r())); }
  g.globalAlpha = 1;
}

/* ---------- canvas textures ---------- */
/* asphalt for one road kind: u across the road (0..1 = full width), v along it (one tile = 16 m) */
function asphalt(kind) {
  const W = 512, Hh = 512, c = canvas(W, Hh), g = c.getContext("2d"), r = rng(kind.length * 97);
  const width = HALF[kind === "ramp2" ? "ramp" : kind] * 2, px = W / width, m = (x) => x * px;
  g.fillStyle = "#34363b"; g.fillRect(0, 0, W, Hh);
  speckle(g, W, Hh, 9000, ["#2a2c30", "#3e4045", "#46484d", "#26282b"], r, 2);
  /* worn darker strips where tyres run */
  g.globalAlpha = 0.16; g.fillStyle = "#16171a";
  const lanes = kind === "highway" ? [2, 6, 10, 14] : kind === "ramp" ? [4.2] : [2.75, 8.25];
  for (const l of lanes) { g.fillRect(m(l - 1.1), 0, m(0.6), Hh); g.fillRect(m(l + 0.5), 0, m(0.6), Hh); }
  g.globalAlpha = 1;
  /* a few patched squares and cracks */
  for (let i = 0; i < 5; i++) { g.fillStyle = r() < 0.5 ? "#2c2e32" : "#3a3c41"; g.globalAlpha = 0.5; g.fillRect(r() * W, r() * Hh, 30 + r() * 80, 20 + r() * 60); }
  g.globalAlpha = 0.35; g.strokeStyle = "#1b1c1f"; g.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) { g.beginPath(); let x = r() * W, y = r() * Hh; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += r() * 30; g.lineTo(x, y); } g.stroke(); }
  g.globalAlpha = 1;
  const line = (x, w, color, dash) => {
    g.fillStyle = color;
    if (!dash) { g.fillRect(m(x - w / 2), 0, m(w), Hh); return; }
    const tile = Hh / 16;   /* px per meter along */
    for (let y = 0; y < Hh; y += dash[1] * tile) g.fillRect(m(x - w / 2), y, m(w), dash[0] * tile);
  };
  const white = "rgba(236,236,228,.92)", yellow = "rgba(240,190,60,.95)";
  /* a two-way ramp ("ramp2") is painted like a street: white edges and a double yellow centre line */
  if (kind === "street" || kind === "ramp2") { line(0.35, 0.14, white); line(width - 0.35, 0.14, white); line(width / 2 - 0.14, 0.12, yellow); line(width / 2 + 0.14, 0.12, yellow); }
  else if (kind === "highway") { line(0.4, 0.18, yellow); line(width - 0.4, 0.18, white); line(width / 2 - 0.16, 0.14, yellow); line(width / 2 + 0.16, 0.14, yellow);
    line(width / 4, 0.14, white, [3, 8]); line((width * 3) / 4, 0.14, white, [3, 8]); }
  else { line(0.35, 0.14, white); line(width - 0.35, 0.14, white); }
  /* paint wears a little */
  g.globalCompositeOperation = "destination-out"; g.globalAlpha = 0.18; speckle(g, W, Hh, 2500, ["#000"], r, 2); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  return tex(c);
}
function plainAsphalt() { const c = canvas(256, 256), g = c.getContext("2d"), r = rng(7); g.fillStyle = "#34363b"; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 4000, ["#2a2c30", "#3e4045", "#46484d"], r, 2); return tex(c); }
function concrete(seed, base = "#9a978f", tile = true) {
  const c = canvas(256, 256), g = c.getContext("2d"), r = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 3500, ["#8a877f", "#a9a69e", "#b3b0a8", "#7f7c75"], r, 2);
  if (tile) { g.strokeStyle = "rgba(60,58,54,.35)"; g.lineWidth = 2; for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } }
  return tex(c);
}
function grass() {
  const c = canvas(256, 256), g = c.getContext("2d"), r = rng(11);
  /* golf-course green: deep and cool, not lime (owner 2026-12-26) */
  g.fillStyle = "#3d6b34"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 256, rad = 20 + r() * 50, gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, r() > 0.5 ? "rgba(84,128,72,.3)" : "rgba(34,66,34,.3)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  speckle(g, 256, 256, 14000, ["#35602f", "#467a3c", "#4f8443", "#3b6a34", "#5a8c4a", "#2c5228"], r, 2);
  return tex(c);
}
/* white brick (owner 2026-12-26) with grey mortar: one tile is 2 m wide and 1 m tall (128 px a meter), courses in running bond */
function brickTex() {
  const c = canvas(256, 128), g = c.getContext("2d"), r = rng(23);
  g.fillStyle = "#a9a7a2"; g.fillRect(0, 0, 256, 128);
  const ch = 128 / 13, bw = 28;
  for (let row = 0; row < 13; row++) for (let x = (row % 2) * -bw / 2; x < 256; x += bw) {
    const k = r(), col = k < 0.35 ? "#f2f0eb" : k < 0.65 ? "#e9e6df" : k < 0.88 ? "#f7f6f2" : "#dedad2";
    g.fillStyle = col; g.fillRect(x + 1.2, row * ch + 1.1, bw - 2.4, ch - 2.2);
  }
  speckle(g, 256, 128, 2500, ["#cfcac0", "#ffffff", "#d8d3ca"], r, 1.5);
  return tex(c);
}
function crosswalk() {
  const c = canvas(256, 64), g = c.getContext("2d");
  g.clearRect(0, 0, 256, 64); g.fillStyle = "rgba(236,236,228,.9)";
  for (let x = 6; x < 256; x += 26) g.fillRect(x, 0, 14, 64);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
/* building fronts: 8 bays x 8 floors per tile (one bay 4 m, one floor 3.6 m), 24 px per meter.
   Returns { map, emissive, normal }: the normal map gives the windows real depth (recessed, with a sill and a lintel)
   and the bricks or panels a little relief. */
const FACADES = [
  { id: "brick", wall: "#8a4a36", mortar: "#b9a993", glass: "#263241", frame: "#efe6d6", trim: "#d9ccb4", win: [0.2, 0.2, 0.6, 0.56] },
  { id: "office", wall: "#59626d", mortar: "#4d555f", glass: "#3a536b", frame: "#8e98a3", trim: "#a7b0ba", win: [0.04, 0.06, 0.92, 0.82] },
  { id: "stone", wall: "#cdbd9f", mortar: "#b3a387", glass: "#2b3644", frame: "#7e705a", trim: "#e2d6bd", win: [0.22, 0.2, 0.56, 0.56] },
  { id: "dark", wall: "#34373e", mortar: "#2a2d33", glass: "#3d4c5f", frame: "#5e646d", trim: "#4a4e56", win: [0.12, 0.16, 0.76, 0.62] },
];
const NRM = { flat: "rgb(128,128,255)", right: "rgb(205,128,225)", left: "rgb(51,128,225)", up: "rgb(128,205,225)", down: "rgb(128,51,225)" };
function recess(gn, x, y, w, h, d) {
  /* the inside walls of a hole in the wall, as normal-map colors (texture y grows downward, facade "up" is -y) */
  gn.fillStyle = NRM.right; gn.fillRect(x, y, d, h);
  gn.fillStyle = NRM.left; gn.fillRect(x + w - d, y, d, h);
  gn.fillStyle = NRM.down; gn.fillRect(x, y, w, d);
  gn.fillStyle = NRM.up; gn.fillRect(x, y + h - d, w, d);
}
function facade(f, seed) {
  const N = 8, S = 96, W = N * S, Hh = Math.round(N * S * 0.9);
  const c = canvas(W, Hh), e = canvas(W, Hh), n = canvas(W, Hh), g = c.getContext("2d"), ge = e.getContext("2d"), gn = n.getContext("2d"), r = rng(seed);
  const bayW = S, flH = Hh / N;
  g.fillStyle = f.wall; g.fillRect(0, 0, W, Hh);
  gn.fillStyle = NRM.flat; gn.fillRect(0, 0, W, Hh);
  ge.fillStyle = "#000"; ge.fillRect(0, 0, W, Hh);
  if (f.id === "brick") {
    /* running bond: 0.22 m x 0.075 m bricks, each a slightly different red */
    const bw = 5.3, bh = 1.8;
    for (let y = 0, row = 0; y < Hh; y += bh, row++) for (let x = (row % 2) * -bw / 2; x < W; x += bw) {
      const k = r(); g.fillStyle = `rgb(${120 + k * 40},${58 + k * 22},${42 + k * 16})`; g.fillRect(x, y, bw - 0.7, bh - 0.6);
    }
    g.globalAlpha = 0.5; g.fillStyle = f.mortar; for (let y = 0; y < Hh; y += 1.8) g.fillRect(0, y + 1.2, W, 0.6); g.globalAlpha = 1;
    gn.globalAlpha = 0.5; for (let y = 0; y < Hh; y += 1.8) { gn.fillStyle = NRM.down; gn.fillRect(0, y + 1.8, W, 0.5); gn.fillStyle = NRM.up; gn.fillRect(0, y + 1.1, W, 0.5); } gn.globalAlpha = 1;
  } else {
    speckle(g, W, Hh, 14000, [f.mortar, f.wall], r, 2);
    /* panel joints on every floor and every bay */
    g.fillStyle = f.mortar; gn.fillStyle = NRM.up;
    for (let y = 0; y < Hh; y += flH) { g.fillRect(0, y, W, 2); gn.fillRect(0, y + 2, W, 1.5); }
    if (f.id !== "office") for (let x = 0; x < W; x += bayW) { g.fillRect(x, 0, 2, Hh); gn.fillStyle = NRM.right; gn.fillRect(x + 2, 0, 1.5, Hh); }
  }
  /* weathering: soft streaks down from each sill */
  const [wx, wy, ww, wh] = f.win;
  for (let fy = 0; fy < N; fy++) for (let bx = 0; bx < N; bx++) {
    const x = bx * bayW + wx * bayW, y = fy * flH + wy * flH, w = ww * bayW, h = wh * flH, d = f.id === "office" ? 2 : 5;
    /* frame, glass reflecting the sky, an inside you can just see, mullions */
    g.fillStyle = f.frame; g.fillRect(x - 2, y - 2, w + 4, h + 4);
    const sky = g.createLinearGradient(x, y, x + w * 0.4, y + h);
    sky.addColorStop(0, "#8ea4bd"); sky.addColorStop(0.35, f.glass); sky.addColorStop(1, "#1a222c");
    g.fillStyle = sky; g.fillRect(x, y, w, h);
    if (r() < 0.5) { g.fillStyle = `rgba(${200 + r() * 40},${190 + r() * 30},${170},.35)`; g.fillRect(x + (r() < 0.5 ? 0 : w * 0.62), y + 2, w * 0.38, h - 4); }   /* a curtain */
    g.fillStyle = f.frame;
    if (f.id === "office") { for (let k = 1; k < 3; k++) g.fillRect(x + (w * k) / 3 - 1, y, 2, h); g.fillRect(x, y + h * 0.7, w, 2); }
    else { g.fillRect(x + w / 2 - 1.5, y, 3, h); g.fillRect(x, y + h * 0.45, w, 3); }
    /* the window sits back in the wall: the lintel above throws a soft shadow down the glass and one side */
    const sd = f.id === "office" ? 6 : 14;
    const top = g.createLinearGradient(0, y, 0, y + sd); top.addColorStop(0, "rgba(0,0,0,.55)"); top.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = top; g.fillRect(x, y, w, sd);
    const side = g.createLinearGradient(x, 0, x + sd * 0.6, 0); side.addColorStop(0, "rgba(0,0,0,.4)"); side.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = side; g.fillRect(x, y, sd * 0.6, h);
    if (f.id !== "office") {
      g.fillStyle = f.trim; g.fillRect(x - 5, y + h + 2, w + 10, 5);                      /* sill */
      g.fillRect(x - 3, y - 8, w + 6, 6);                                                  /* lintel */
      gn.fillStyle = NRM.up; gn.fillRect(x - 5, y + h + 2, w + 10, 2); gn.fillStyle = NRM.down; gn.fillRect(x - 5, y + h + 6, w + 10, 2);
      const st = g.createLinearGradient(0, y + h + 7, 0, y + h + 7 + flH * 0.5); st.addColorStop(0, "rgba(0,0,0,.18)"); st.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = st; g.fillRect(x, y + h + 7, w, flH * 0.5);
    }
    recess(gn, x, y, w, h, d);
    const lit = r() < 0.4;
    if (lit) {
      const warm = r() < 0.78;
      const col = warm ? `rgb(${235 + r() * 20},${180 + r() * 45},${105 + r() * 50})` : `rgb(${165 + r() * 30},${198 + r() * 30},${232})`;
      const gl = ge.createLinearGradient(0, y, 0, y + h); gl.addColorStop(0, col); gl.addColorStop(1, "rgba(60,40,20,1)");
      ge.globalAlpha = 0.5 + r() * 0.5; ge.fillStyle = gl; ge.fillRect(x + d, y + d, w - 2 * d, h - 2 * d); ge.globalAlpha = 1;
      if (r() < 0.45) { ge.fillStyle = "rgba(0,0,0,.65)"; ge.fillRect(x + d, y + d, w - 2 * d, (h - 2 * d) * (0.3 + r() * 0.5)); }   /* a blind part way down */
    }
  }
  /* grime toward the bottom */
  const grime = g.createLinearGradient(0, 0, 0, Hh); grime.addColorStop(0, "rgba(0,0,0,0)"); grime.addColorStop(1, "rgba(0,0,0,.12)");
  g.fillStyle = grime; g.fillRect(0, 0, W, Hh);
  const nt = tex(n, 1, 1, false);
  return { map: tex(c), emissive: tex(e), normal: nt };
}
/* the ground floor: shops with a sign band, big display windows lit from inside, a door now and then.
   8 bays (4 m) wide and 4.5 m tall per tile. */
const SIGN = ["#2f5d50", "#7a2e2e", "#23415e", "#7a6330", "#3c3c44", "#5a3b5e", "#1f5560"];
function storefront(seed) {
  const W = 1024, Hh = 144, bay = 128, c = canvas(W, Hh), e = canvas(W, Hh), n = canvas(W, Hh), g = c.getContext("2d"), ge = e.getContext("2d"), gn = n.getContext("2d"), r = rng(seed);
  g.fillStyle = "#2a2b2f"; g.fillRect(0, 0, W, Hh); ge.fillStyle = "#000"; ge.fillRect(0, 0, W, Hh); gn.fillStyle = NRM.flat; gn.fillRect(0, 0, W, Hh);
  for (let x = 0; x < W;) {
    const bays = 1 + ((r() * 3) | 0), w = Math.min(bays * bay, W - x), sign = SIGN[(r() * SIGN.length) | 0];
    /* sign band with a lit panel (no letters) */
    g.fillStyle = sign; g.fillRect(x + 3, 6, w - 6, 26);
    const pw = Math.min(w * 0.5, 150), px = x + (w - pw) / 2;
    g.fillStyle = "#f1e9d8"; g.fillRect(px, 12, pw, 14); ge.fillStyle = "rgba(255,236,200,.9)"; ge.fillRect(px, 12, pw, 14);
    gn.fillStyle = NRM.down; gn.fillRect(x + 3, 32, w - 6, 3);
    /* display window over a low stone base, split by thin metal mullions, with a glass door at one end:
       the glass shows the sky and the street by day and a warm shop inside at night (the emissive map) */
    const door = r() < 0.7 ? x + w - 46 : -1, base = 16;
    const gx = x + 8, gw = (door > 0 ? door - 6 : x + w - 8) - gx, gy = 40, gh = Hh - 40 - base;
    g.fillStyle = "#8c867b"; g.fillRect(x + 4, Hh - base, w - 8, base);                       /* the stone base */
    g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x + 4, Hh - base, w - 8, 2);
    const inside = g.createLinearGradient(0, gy, 0, gy + gh); inside.addColorStop(0, "#6b6253"); inside.addColorStop(1, "#3a332b");
    g.fillStyle = inside; g.fillRect(gx, gy, gw, gh);
    for (let k = 0; k < gw / 14; k++) { g.fillStyle = SIGN[(r() * SIGN.length) | 0]; g.globalAlpha = 0.45; const hh = 8 + r() * 22; g.fillRect(gx + 4 + r() * (gw - 12), gy + gh - hh - 4, 5 + r() * 9, hh); } g.globalAlpha = 1;   /* goods on display */
    /* the sky in the glass, brightest at the top, with a slanted light streak */
    const ref = g.createLinearGradient(0, gy, 0, gy + gh); ref.addColorStop(0, "rgba(196,218,236,.6)"); ref.addColorStop(0.45, "rgba(120,146,170,.32)"); ref.addColorStop(1, "rgba(40,48,58,.25)");
    g.fillStyle = ref; g.fillRect(gx, gy, gw, gh);
    g.save(); g.beginPath(); g.rect(gx, gy, gw, gh); g.clip(); g.fillStyle = "rgba(255,255,255,.16)";
    for (let k = 0; k < 2; k++) { const sx = gx + r() * gw; g.beginPath(); g.moveTo(sx, gy); g.lineTo(sx + 26, gy); g.lineTo(sx - 14, gy + gh); g.lineTo(sx - 40, gy + gh); g.fill(); } g.restore();
    const glow = ge.createLinearGradient(0, gy, 0, gy + gh); glow.addColorStop(0, "rgba(255,214,160,.95)"); glow.addColorStop(1, "rgba(150,100,60,.7)");
    ge.fillStyle = glow; ge.fillRect(gx, gy, gw, gh);
    /* frame and mullions in dark metal */
    g.fillStyle = "#26282c"; g.fillRect(gx - 3, gy - 3, gw + 6, 4); g.fillRect(gx - 3, gy + gh - 1, gw + 6, 4); g.fillRect(gx - 3, gy, 3, gh); g.fillRect(gx + gw, gy, 3, gh);
    const panes = Math.max(1, Math.round(gw / 60)); for (let k = 1; k < panes; k++) { const mx = gx + (gw * k) / panes; g.fillRect(mx - 1.5, gy, 3, gh); ge.fillStyle = "#000"; ge.fillRect(mx - 1.5, gy, 3, gh); }
    recess(gn, gx, gy, gw, gh, 4);
    if (door > 0) {
      const dy = gy - 4, dh = Hh - dy;
      g.fillStyle = "#26282c"; g.fillRect(door, dy, 38, dh);
      const dg = g.createLinearGradient(0, dy, 0, Hh); dg.addColorStop(0, "#9fb6c9"); dg.addColorStop(1, "#4a4a46"); g.fillStyle = dg; g.fillRect(door + 5, dy + 5, 28, dh - 9);
      g.fillStyle = "#c9c2b2"; g.fillRect(door + 27, dy + dh * 0.5, 3, 12);   /* handle */
      ge.fillStyle = "rgba(255,210,150,.6)"; ge.fillRect(door + 5, dy + 5, 28, dh - 9); recess(gn, door, dy, 38, dh, 4);
    }
    /* pilaster between shops */
    g.fillStyle = "#6a655c"; g.fillRect(x, 0, 5, Hh); gn.fillStyle = NRM.left; gn.fillRect(x + 4, 0, 1.5, Hh);
    x += w;
  }
  return { map: tex(c), emissive: tex(e), normal: tex(n, 1, 1, false) };
}
function awningTex(color) {
  const c = canvas(128, 64), g = c.getContext("2d");
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#efe7d6" : color; g.fillRect(i * 16, 0, 16, 64); }
  const sh = g.createLinearGradient(0, 0, 0, 64); sh.addColorStop(0, "rgba(255,255,255,.12)"); sh.addColorStop(1, "rgba(0,0,0,.25)"); g.fillStyle = sh; g.fillRect(0, 0, 128, 64);
  return tex(c);
}
function roofTex() { const c = canvas(128, 128), g = c.getContext("2d"), r = rng(5); g.fillStyle = "#4a4b4f"; g.fillRect(0, 0, 128, 128); speckle(g, 128, 128, 2000, ["#3d3e42", "#57585c", "#626368"], r, 2); return tex(c); }
function glowSprite(inner = "rgba(255,226,170,1)", mid = "rgba(255,190,110,.35)") {
  const c = canvas(128, 128), g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.25, mid); gr.addColorStop(1, "rgba(255,170,80,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/* ---------- the other districts (plan Task 7): houses, warehouses, civic buildings, signs, water ---------- */
/* house siding, one floor (3.8 m) by 12 m per tile: two windows with white frames and shutters; the emissive map lights them at night */
/* weathered wooden planks for the piers */
function deckTex() {
  const W = 128, H = 128, c = canvas(W, H), g = c.getContext("2d"), r = rng(83);
  g.fillStyle = "#3e2f22"; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 16) { const k = r(); g.fillStyle = k < 0.5 ? "#9a7b57" : "#8a6c4b"; g.fillRect(x + 1, 0, 14, H); for (let i = 0; i < 6; i++) { g.fillStyle = "rgba(60,40,20,.25)"; g.fillRect(x + 2 + r() * 11, 0, 1, H); } }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function houseTex(seed) {
  const W = 384, H = 122, c = canvas(W, H), g = c.getContext("2d"), e = canvas(W, H), ge = e.getContext("2d"), r = rng(seed);
  g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 6) { g.fillStyle = "rgba(0,0,0,.07)"; g.fillRect(0, y, W, 1.5); g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(0, y + 1.5, W, 1); }
  ge.fillStyle = "#000"; ge.fillRect(0, 0, W, H);
  /* plain siding: the windows are placed on each wall one by one, clear of the doors (owner 2026-12-24) */
  return { map: tex(c), emissive: tex(e) };
}
/* one house window, 1.1 m by 1.3 m: white frame, cross bars, a sill. The second canvas is its glow at night. */
function houseWindowTex() {
  const W = 110, H = 130, c = canvas(W, H), g = c.getContext("2d"), e = canvas(W, H), ge = e.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
  const gl = g.createLinearGradient(0, 8, 0, H - 14); gl.addColorStop(0, "#6a88a2"); gl.addColorStop(1, "#2c3d4f"); g.fillStyle = gl; g.fillRect(8, 8, W - 16, H - 24);
  g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.moveTo(8, 8); g.lineTo(46, 8); g.lineTo(8, 60); g.fill();
  g.fillStyle = "#ffffff"; g.fillRect(W / 2 - 3, 8, 6, H - 24); g.fillRect(8, (H - 16) / 2 - 3, W - 16, 6);
  g.fillStyle = "#e4dfd5"; g.fillRect(0, H - 12, W, 12);
  ge.fillStyle = "#000"; ge.fillRect(0, 0, W, H);
  ge.fillStyle = "#ffd59a"; ge.fillRect(8, 8, W - 16, H - 24);
  ge.fillStyle = "#000"; ge.fillRect(W / 2 - 3, 8, 6, H - 24); ge.fillRect(8, (H - 16) / 2 - 3, W - 16, 6);
  return { map: tex(c), emissive: tex(e) };
}
/* ribbed metal for warehouses: 4 m by 8 m per tile */
function ribTex() {
  const c = canvas(128, 256), g = c.getContext("2d"), r = rng(31);
  g.fillStyle = "#e6e6e2"; g.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 128; x += 8) { g.fillStyle = "rgba(0,0,0,.16)"; g.fillRect(x, 0, 2, 256); g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x + 3, 0, 2, 256); }
  speckle(g, 128, 256, 500, ["#b9b4aa", "#cfcac0"], r, 2);
  g.fillStyle = "rgba(0,0,0,.12)"; g.fillRect(0, 250, 128, 6);
  return tex(c);
}
/* a roll-up door */
function doorTex() {
  const c = canvas(128, 128), g = c.getContext("2d");
  g.fillStyle = "#c9ccd0"; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) { g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(0, y, 128, 2); }
  g.strokeStyle = "#7b8088"; g.lineWidth = 6; g.strokeRect(0, 0, 128, 128);
  return tex(c);
}
/* civic walls: 8 m by one 5 m floor per tile, a tall window with a stone surround */
function civicTex() {
  const c = canvas(160, 100), g = c.getContext("2d"), r = rng(41);
  g.fillStyle = "#f2efe8"; g.fillRect(0, 0, 160, 100); speckle(g, 160, 100, 700, ["#e3ded3", "#faf7f1"], r, 2);
  g.fillStyle = "#d9d3c6"; g.fillRect(50, 14, 60, 74);
  const gl = g.createLinearGradient(0, 18, 0, 84); gl.addColorStop(0, "#58718a"); gl.addColorStop(1, "#273647"); g.fillStyle = gl; g.fillRect(56, 18, 48, 66);
  g.fillStyle = "#efe9dd"; g.fillRect(78, 18, 4, 66); g.fillRect(56, 44, 48, 3);
  g.fillStyle = "rgba(0,0,0,.08)"; g.fillRect(0, 96, 160, 4);
  return tex(c);
}
/* a name sign: white letters on deep blue (or given colors); returns the texture and its width/height ratio */
function signTex(text, bg = "#0c2a4e", fg = "#ffffff", h = 96) {
  const probe = canvas(8, 8).getContext("2d"); probe.font = `800 ${h * 0.62}px system-ui, sans-serif`;
  const w = Math.ceil(probe.measureText(text).width + h * 0.9), c = canvas(w, h), g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = h * 0.05; g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h - h * 0.16);
  g.font = `800 ${h * 0.62}px system-ui, sans-serif`; g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h * 0.54);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return { tex: t, aspect: w / h };
}
/* small waves for the water's normal map */
function waveNormals() {
  const S = 256, c = canvas(S, S), g = c.getContext("2d"), img = g.createImageData(S, S), r = rng(55);
  const waves = Array.from({ length: 6 }, () => ({ kx: (1 + ((r() * 4) | 0)) * (r() < 0.5 ? -1 : 1), ky: 1 + ((r() * 5) | 0), ph: r() * 6.28, a: 0.25 + r() * 0.35 }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let dx = 0, dy = 0;
    for (const w of waves) { const t = ((w.kx * x + w.ky * y) / S) * Math.PI * 2 + w.ph, k = Math.cos(t) * w.a; dx += k * w.kx * 0.12; dy += k * w.ky * 0.12; }
    const i = (y * S + x) * 4; img.data[i] = 128 + Math.max(-127, Math.min(127, dx * 60)); img.data[i + 1] = 128 + Math.max(-127, Math.min(127, dy * 60)); img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, 1, 1, false);
}

/* ---------- geometry along a polyline ---------- */
function frames(pts) {
  /* per point: [x,y,z], unit tangent (tx,tz), left normal (nx,nz), distance along */
  const out = []; let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[2] - a[2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    if (i > 0) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
    out.push({ p: pts[i], tx, tz, nx: tz, nz: -tx, s });
  }
  return out;
}
/* the frame at distance s along (interpolated) */
function atS(fr, s) {
  let i = 1; while (i < fr.length - 1 && fr[i].s < s) i++;
  const a = fr[i - 1], b = fr[i], k = Math.max(0, Math.min(1, (s - a.s) / ((b.s - a.s) || 1)));
  const p = [0, 1, 2].map((c) => a.p[c] + (b.p[c] - a.p[c]) * k);
  let tx = a.tx + (b.tx - a.tx) * k, tz = a.tz + (b.tz - a.tz) * k; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
  return { p, tx, tz, nx: tz, nz: -tx, s };
}
/* a strip between offsets o1..o2 from the centerline (o > 0 is to the left), at height y(p)+dy, uv u across, v along/vTile */
/* an offset is meters left of the line, or a function of the frame (a road that widens) */
const at = (o, f) => (typeof o === "function" ? o(f) : o);
function strip(fr, O1, O2, dy, vTile, flipUp = false) {
  const pos = [], uv = [], idx = [];
  fr.forEach((f, i) => {
    const y = f.p[1] + dy, o1 = at(O1, f), o2 = at(O2, f);
    pos.push(f.p[0] + f.nx * o1, y, f.p[2] + f.nz * o1, f.p[0] + f.nx * o2, y, f.p[2] + f.nz * o2);
    uv.push(0, f.s / vTile, 1, f.s / vTile);
    if (i) { const k = i * 2; flipUp ? idx.push(k - 2, k, k - 1, k - 1, k, k + 1) : idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
/* a vertical wall along offset o, from y(p)+y1 to y(p)+y2, facing +normal when face > 0 */
function wall(fr, O, y1, y2, face, vTile = 4) {
  const pos = [], uv = [], idx = [];
  fr.forEach((f, i) => {
    const o = at(O, f), x = f.p[0] + f.nx * o, z = f.p[2] + f.nz * o;
    pos.push(x, f.p[1] + y1, z, x, f.p[1] + y2, z); uv.push(f.s / vTile, 0, f.s / vTile, (y2 - y1) / vTile);
    if (i) { const k = i * 2; face > 0 ? idx.push(k - 2, k, k - 1, k - 1, k, k + 1) : idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
const trimmed = (pts, a, b) => {
  /* cut a meters off the start and b off the end of a polyline */
  const fr = frames(pts), total = fr[fr.length - 1].s;
  if (total - a - b < 1) return null;
  const at = (s) => { let i = 1; while (i < fr.length - 1 && fr[i].s < s) i++; const p = fr[i - 1].p, q = fr[i].p, k = (s - fr[i - 1].s) / ((fr[i].s - fr[i - 1].s) || 1); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; };
  const out = [at(a)]; for (const f of fr) if (f.s > a && f.s < total - b) out.push(f.p); out.push(at(total - b)); return out;
};

/* ---------- sky ---------- */
const TIMES = {
  day: { pano: true, top: "#2e6fc6", mid: "#6fa6e0", horizon: "#c9def0", ground: "#8d9aa3", sun: "#fff4dc", sunDir: [0.7, 0.75, 0.35], sunInt: 6, sunColor: "#ffecd0",
    hemiSky: "#c4dcf4", hemiGround: "#6e6a55", hemiInt: 0.45,   /* a strong sun and less sky fill: sunlit and shaded sides, like the step pictures */ fog: "#93a5a6", fogNear: 260, fogFar: 3800, windows: 0, lamps: 0, exposure: 0.92, glow: 0, clouds: 0.55, hills: "#6f8a6a" },
  sunset: { top: "#22305e", mid: "#7c5a8c", horizon: "#ffb072", ground: "#3a2c34", sun: "#ffd59a", sunDir: [-0.82, 0.1, -0.56], sunInt: 3.4, sunColor: "#ffb47a",
    hemiSky: "#a9b8d6", hemiGround: "#4b3c36", hemiInt: 0.62, fog: "#d79a7c", fogNear: 140, fogFar: 1500, windows: 0.2, lamps: 0.35, exposure: 1.0, glow: 0.18 },
  night: { top: "#03060f", mid: "#0b1430", horizon: "#24284a", ground: "#07080e", sun: "#c7d6ff", sunDir: [0.4, 0.55, -0.7], sunInt: 0.35, sunColor: "#9db2ff",
    /* night fill: the street lights and lit windows bounce a warm light round the streets (owner 2026-12-26: was too dark) */
    hemiSky: "#7c8cc0", hemiGround: "#6a5238", hemiInt: 1.1, fog: "#1f2238", fogNear: 90, fogFar: 1200, windows: 1.4, lamps: 1, exposure: 1.3, glow: 1, spill: 0.75 },
};
function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
      sun: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunSize: { value: 1 }, clouds: { value: 0 }, pano: { value: null }, panoOn: { value: 0 }, cloudT: { value: 0 }, cloudTint: { value: 0 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }",
    fragmentShader: `uniform vec3 top, mid, horizon, ground, sun, sunDir; uniform float sunSize, clouds, panoOn, cloudT, cloudTint; uniform sampler2D pano; varying vec3 vDir;
      float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; mat2 r = mat2(0.8, -0.6, 0.6, 0.8); for (int i = 0; i < 6; i++){ v += a * noise(p); p = r * p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
      void main(){ vec3 dir = normalize(vDir); float h = dir.y; vec3 c = h > 0.0 ? mix(horizon, mix(mid, top, smoothstep(0.18, 0.75, h)), smoothstep(0.0, 0.22, h)) : mix(horizon, ground, smoothstep(0.0, 0.08, -h));
        float d = max(dot(dir, normalize(sunDir)), 0.0);
        if (panoOn > 0.5) {
          /* the Higgsfield (Seedream) landscape photo as the sky and horizon */
          float lon = atan(dir.x, -dir.z), lat = asin(clamp(h, -1.0, 1.0));
          /* the photo wraps twice round the horizon, the second copy mirrored (each half the circle) so hills keep a natural size; high up it fades into its own sky blue */
          float pv = 0.28 + lat / 1.34;
          vec3 pc = texture2D(pano, vec2(abs(fract(0.25 + lon / 6.2831853) * 2.0 - 1.0), clamp(pv, 0.004, 0.996))).rgb;   /* mirrored at east and west: the edges always meet */
          gl_FragColor = vec4(mix(pc, vec3(0.435, 0.58, 0.741), smoothstep(0.9, 1.0, pv)), 1.0); return;
        }
        if (clouds > 0.0 && h > 0.0) {
          vec2 uv = dir.xz / (h + 0.25) * 2.2 + vec2(cloudT, cloudT * 0.35);   /* the clouds drift (new look) */
          float n = fbm(uv + vec2(3.0, 1.0)), cov = smoothstep(1.0 - clouds - 0.05, 1.0 - clouds + 0.38, n);
          float thick = fbm(uv * 2.1 + 7.0);
          vec3 cl = mix(vec3(0.78, 0.82, 0.88), vec3(1.0), smoothstep(0.35, 0.75, thick)) + sun * pow(d, 6.0) * 0.25;
          cl = mix(cl, horizon * 0.9 + sun * pow(d, 3.0) * 0.6, cloudTint);   /* at sunset and night they take the sky's colour */
          c = mix(c, cl, cov * smoothstep(0.0, 0.12, h) * 0.85);
        }
        c += sun * (pow(d, 900.0) * 6.0 * sunSize + pow(d, 24.0) * 0.45 + pow(d, 4.0) * 0.12);
        gl_FragColor = vec4(c, 1.0); }`,
  });
}

/* ---------- the town ---------- */
export function buildScene(renderer, graph, town, opts = {}) {
  const scene = new THREE.Scene();
  /* the new look (?look=new, CCS 3D kit): the same town, drawn in cells that are skipped when out of sight or out of range */
  const NEW = opts.look === "new";
  const r = rng(2026);
  /* new look: bushes use their own random numbers, so the town itself is laid out exactly as before */
  const pr = rng(77), bushAt = [];
  /* new look: every building its own shade, shop fronts starting at different shops, porches (own random numbers too) */
  const vr = rng(131);
  const shaded = (g, rgb) => (NEW ? tint(THREE, g, rgb) : g);
  /* new look: world dressing (benches, cans, hydrants, planters, fences, flowers, rocks), placed with its own numbers */
  const dr = rng(173), propAt = { bench: [], trashCan: [], hydrant: [], planter: [], fencePanel: [], flowerClump: [], rock: [] };
  const facing = (b) => b.rot + (b.front < 0 ? Math.PI : 0);
  const T = { roads: {}, plain: plainAsphalt(), conc: concrete(3), deck: concrete(4, "#a8a49a", false), plaza: concrete(9, "#8f8b84"), grass: grass(), cross: crosswalk(), roof: roofTex(), glow: glowSprite() };
  for (const k of [...Object.keys(HALF), "ramp2"]) T.roads[k] = asphalt(k);
  T.plaza.repeat.set(1, 1);

  const M = {
    road: {}, plain: new THREE.MeshStandardMaterial({ map: T.plain, roughness: 0.62, metalness: 0.02 }),   /* matches the road so corners show no dark patch */
    deck: new THREE.MeshStandardMaterial({ map: T.deck, roughness: 0.9, side: THREE.DoubleSide }), conc: new THREE.MeshStandardMaterial({ map: T.conc, roughness: 0.92, side: THREE.DoubleSide }),
    curb: new THREE.MeshStandardMaterial({ color: "#b9b6ae", roughness: 0.85, side: THREE.DoubleSide }),
    grass: new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }), plaza: new THREE.MeshStandardMaterial({ map: T.plaza, roughness: 0.95 }),
    cross: new THREE.MeshStandardMaterial({ map: T.cross, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }),
    roof: new THREE.MeshStandardMaterial({ map: T.roof, roughness: 0.95 }),
    pole: new THREE.MeshStandardMaterial({ color: "#3b4048", roughness: 0.5, metalness: 0.6 }),
    lampHead: new THREE.MeshStandardMaterial({ color: "#222", emissive: new THREE.Color("#ffd9a0"), emissiveIntensity: 2 }),
    trunk: new THREE.MeshStandardMaterial({ color: "#4b3a2c", roughness: 1 }),
    leaves: new THREE.MeshStandardMaterial({ color: "#3d5a2a", roughness: 0.85 }),
  };
  for (const k of [...Object.keys(HALF), "ramp2"]) M.road[k] = new THREE.MeshStandardMaterial({ map: T.roads[k], roughness: 0.62, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1 });

  /* ground: grass everywhere; sidewalks are built with the streets below */
  const xs = [...graph.nodes.values()].map((n) => n.x), zs = [...graph.nodes.values()].map((n) => n.z);
  const bx = [Math.min(...xs) - 70, Math.max(...xs) + 70], bz = [Math.min(...zs) - 70, Math.max(...zs) + 70];
  T.grass.repeat.set(400, 400);
  if (NEW) {
    /* surface detail: bumps (and on asphalt, shine) drawn from each surface's own picture, so cracks, joints and worn
       tyre tracks sink in and paint and grass blades stand up; grass also gets big soft patches so its tile doesn't repeat */
    for (const k of [...Object.keys(HALF), "ramp2"]) detailFromMap(THREE, M.road[k], { strength: 3, normalScale: 0.8, rough: [0.42, 0.82] });
    detailFromMap(THREE, M.plain, { strength: 3, normalScale: 0.8, rough: [0.42, 0.82] });
    detailFromMap(THREE, M.plaza, { strength: 4, normalScale: 0.9 });
    detailFromMap(THREE, M.grass, { strength: 3, normalScale: 0.7 });
    breakTiling(M.grass);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), M.grass); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; scene.add(ground);
  /* no plaza: sidewalks run along the streets and grass shows everywhere else */

  /* node degree (how many roads meet), for intersection patches, crosswalks and trims */
  const degree = new Map();
  for (const rd of town.roads) for (const n of [rd.from, rd.to]) degree.set(n, (degree.get(n) || 0) + 1);
  /* "through" nodes (a lookout part way along a road) are not corners: sidewalks and curbs run on, no corner pads */
  for (const n of town.nodes) if (n.through) degree.set(n.id, 1);
  const halfOf = (e) => HALF[e.kind] || HALF.street;
  /* how far back from a corner one side of a road must stop so it stays off the other roads there: two roads meeting
     at a shallow angle overlap a long way, so their sidewalks, curbs and crosswalks stop further back (meters along the
     road from the node; at a square corner this is just the other road's half width plus pad). side: +1 left of the :f
     direction, -1 right. */
  const groundRoadsAt = new Map();
  for (const rd of town.roads) { const e = graph.edges.get(rd.id + ":f"); for (const n of [rd.from, rd.to]) { if (!groundRoadsAt.has(n)) groundRoadsAt.set(n, []); groundRoadsAt.get(n).push({ rd, e }); } }
  const awayDir = (e, atStart) => {
    const P = atStart ? e.pts : e.pts.slice().reverse(), a = P[0];
    let b = P[P.length - 1];
    for (const q of P) if (Math.hypot(q[0] - a[0], q[2] - a[2]) >= 9) { b = q; break; }
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L];
  };
  const cornerTrim = (rd, e, node, side, w, pad, floor) => {
    const atStart = rd.from === node, [ax, az] = awayDir(e, atStart);
    /* the left normal of the :f direction, as frames() gives it (nx = tz, nz = -tx); the :f direction is "away" at the from end */
    const sg = atStart ? 1 : -1, nx = az * sg, nz = -ax * sg;
    let need = floor;
    for (const o of groundRoadsAt.get(node) || []) {
      if (o.rd === rd || o.e.pts.some((p) => p[1] > 0.05) && !(o.rd.from === node ? o.e.pts[0][1] < 0.05 : o.e.pts[o.e.pts.length - 1][1] < 0.05)) continue;
      const [bx, bz] = awayDir(o.e, o.rd.from === node);
      if ((bx * nx + bz * nz) * side <= 0) continue;   /* the other road is on the far side */
      const cos = ax * bx + az * bz, sin = Math.sqrt(Math.max(0, 1 - cos * cos));
      if (sin < 0.05) { need = Math.max(need, 40); continue; }
      need = Math.max(need, Math.min(40, (w * Math.max(0, cos) + halfOf(o.e) + pad) / sin));
    }
    return need;
  };

  const roadGeo = { street: [], highway: [], ramp: [], ramp2: [] }, flareLines = { yellow: [], white: [] }, deckGeo = [], barrierGeo = [], curbGeo = [], crossGeo = [], walkGeo = [], stopGeo = [], flareGeo = [];
  const pillars = [], lamps = [], trees = [];
  const nearStreet = (x, z, gap) => { const n = nearestEdge(graph, x, z, 0, 0); return n && n.edge.kind === "street" && n.dist < HALF.street + gap; };

  const raisedRoads = town.roads.map((rd) => graph.edges.get(rd.id + ":f")).filter((e) => e.pts.some((p) => p[1] > 0.05));
  const groundStreets = town.roads.map((rd) => graph.edges.get(rd.id + ":f")).filter((e) => !e.pts.some((p) => p[1] > 0.05));
  /* true where (x, y, z) lies on another road at about the same height: a joining deck, or a street a ramp starts from */
  const onOtherDeck = (x, y, z, id, pad = 0.2) => [...raisedRoads, ...groundStreets].some((e) => {
    if (e.road === id) return false;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[2] - a[2], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - a[0] - dx * k, z - a[2] - dz * k) < halfOf(e) + extraHalf(e, e.along[i - 1] + (e.along[i] - e.along[i - 1]) * k) + pad && Math.abs(a[1] + (b[1] - a[1]) * k - y) < 1.5) return true;
    }
    return false;
  });

  /* meters from (x, z) to the edge of the nearest road at street level (negative = on the asphalt) */
  const roadGap = (x, z) => {
    let best = Infinity;
    for (const rd of town.roads) {
      const e = graph.edges.get(rd.id + ":f");
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[2] - a[2], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        if (a[1] + (b[1] - a[1]) * k > 0.6) continue;
        best = Math.min(best, Math.hypot(x - a[0] - dx * k, z - a[2] - dz * k) - halfOf(e) - extraHalf(e, e.along[i - 1] + (e.along[i] - e.along[i - 1]) * k));
      }
    }
    return best;
  };
  /* true where (x, z) is under a raised deck: a street light or tree there would poke up through the overpass */
  const underDeck = (x, z, pad = 2) => raisedRoads.some((e) => {
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[2] - a[2], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      if (a[1] + (b[1] - a[1]) * k > 0.8 && Math.hypot(x - a[0] - dx * k, z - a[2] - dz * k) < halfOf(e) + pad) return true;
    }
    return false;
  });

  for (const rd of town.roads) {
    const e = graph.edges.get(rd.id + ":f"), hw = halfOf(e), fr = frames(e.pts);
    /* half width here: a ramp that flares out to meet a highway end-on widens over its last stretch (town.js extraHalf) */
    const W = e.flare ? (f) => hw + extraHalf(e, f.s) : () => hw, plus = (k) => (e.flare ? (f) => W(f) + k : hw + k), minus = (k) => (e.flare ? (f) => -W(f) - k : -hw - k);
    const raised = e.pts.some((p) => p[1] > 0.05);
    /* the painted road keeps its normal width (its lines stay put); where it flares, the extra width is plain asphalt
       outside the edge line, like a real pull-off (stretching the painted texture pulled the double yellow apart) */
    roadGeo[e.kind === "ramp" && !e.oneWay ? "ramp2" : e.kind].push(strip(fr, hw, -hw, raised ? 0.02 : 0.03, 16));
    if (e.flare) {
      flareGeo.push(strip(fr, plus(0), hw, raised ? 0.019 : 0.029, 16), strip(fr, -hw, minus(0), raised ? 0.019 : 0.029, 16));
      /* the edge lines follow the widening out to meet the highway's edge lines (yellow on one side, white on the other,
         as the highway is painted), so no line starts out of nowhere (owner 2026-12-26: "fix the lines on the road") */
      const wide = fr.filter((f) => W(f) - hw > 0.05), y = (raised ? 0.02 : 0.03) + 0.002;
      if (wide.length > 1) {
        const i0 = fr.indexOf(wide[0]), i1 = fr.indexOf(wide[wide.length - 1]), run = fr.slice(Math.max(0, i0 - 1), i1 + 1);
        flareLines.yellow.push(strip(run, (f) => W(f) - 0.31, (f) => W(f) - 0.49, y, 4));
        flareLines.white.push(strip(run, (f) => -W(f) + 0.49, (f) => -W(f) + 0.31, y, 4));
      }
    }
    if (raised) {
      /* walls and deck sides only where the deck is really up; where a ramp comes down to the street it ends like a street,
         with curbs and sidewalks that wrap into the corner (trimmed for the corner's angle) */
      const up = fr.filter((f) => f.p[1] >= 0.45), foot = fr.filter((f) => f.p[1] < 0.9);
      const groundEnd = e.pts[0][1] < 0.05 ? rd.from : e.pts[e.pts.length - 1][1] < 0.05 ? rd.to : null;
      if (groundEnd && foot.length > 1 && (degree.get(groundEnd) || 0) > 1) {
        const fp = foot.map((f) => f.p), atA = groundEnd === rd.from;
        for (const side of [1, -1]) {
          const t = cornerTrim(rd, e, groundEnd, side, hw + SIDEWALK, SIDEWALK, hw + SIDEWALK), tc = cornerTrim(rd, e, groundEnd, side, hw, 1.5, HALF.street + 1.5);
          const wcut = trimmed(fp, atA ? t : 0, atA ? 0 : t), ccut = trimmed(fp, atA ? tc : 0, atA ? 0 : tc);
          if (ccut) { const cf = frames(ccut), o = side * hw; curbGeo.push(wall(cf, o, -0.02, 0.16, -side)); }
          if (wcut) {
            const wf = frames(wcut);
            walkGeo.push(side > 0 ? strip(wf, hw + SIDEWALK, hw + 0.35, 0.15, SIDEWALK) : strip(wf, -hw - 0.35, -hw - SIDEWALK, 0.15, SIDEWALK));
            curbGeo.push(wall(wf, side * (hw + SIDEWALK), -0.05, 0.15, side));
          }
        }
      }
      if (up.length > 1 && !rd.hill) deckGeo.push(wall(up, plus(0.6), -DECK, 0.02, 1), wall(up, minus(0.6), -DECK, 0.02, -1), strip(up, plus(0.6), minus(0.6), -DECK, 8, true));
      /* barriers on both edges, opened where another raised road's deck joins (ramp splits), so the car never meets a wall it may drive through */
      for (const side of rd.hill ? [] : [1, -1]) {
        const o = (f) => side * (W(f) + 0.3), runs = [[]];
        for (const f of up) {
          if (onOtherDeck(f.p[0] + f.nx * o(f), f.p[1], f.p[2] + f.nz * o(f), rd.id)) { if (runs[runs.length - 1].length) runs.push([]); }
          else runs[runs.length - 1].push(f);
        }
        for (const run of runs) if (run.length > 1)
          barrierGeo.push(wall(run, (f) => o(f) + side * 0.3, 0, 0.95, side), wall(run, (f) => o(f) - side * 0.3, 0, 0.95, -side), strip(run, (f) => o(f) + 0.3, (f) => o(f) - 0.3, 0.95, 4));
      }
      /* pillars every 30 m where the deck is high enough, never standing in a street */
      const total = fr[fr.length - 1].s;
      for (let s = 15; s < total - 5 && !rd.hill; s += 30) {
        const f = atS(fr, s);
        if (f.p[1] < 2.6) continue;
        for (const o of e.kind === "ramp" ? [0] : [-hw * 0.55, hw * 0.55]) {
          const x = f.p[0] + f.nx * o, z = f.p[2] + f.nz * o;
          if (nearStreet(x, z, 2.5)) continue;
          pillars.push({ x, z, h: f.p[1] - DECK, rot: Math.atan2(f.tx, f.tz) });
        }
      }
      /* highway lights on the barriers */
      for (let s = 20; s < total - 10; s += 46) {
        const f = atS(fr, s), side = (Math.round(s / 46) % 2) ? 1 : -1;
        if (onOtherDeck(f.p[0] + f.nx * side * (hw + 0.5), f.p[1], f.p[2] + f.nz * side * (hw + 0.5), rd.id, 1.5)) continue;   /* never in a joining road */
        lamps.push({ x: f.p[0] + f.nx * side * (W(f) + 0.5), y: f.p[1], z: f.p[2] + f.nz * side * (W(f) + 0.5), ax: -f.nx * side, az: -f.nz * side, reach: 3.2 });
      }
    } else {
      /* curbs and sidewalks on each side, trimmed where other roads meet: further back on a side where a road joins at a
         shallow angle, so no sidewalk or curb lies across the other road */
      const busy = (n) => (degree.get(n) || 0) > 1;
      for (const side of [1, -1]) {
        const tA = busy(rd.from) ? cornerTrim(rd, e, rd.from, side, hw, 1.5, HALF.street + 1.5) : 0, tB = busy(rd.to) ? cornerTrim(rd, e, rd.to, side, hw, 1.5, HALF.street + 1.5) : 0;
        const cut = trimmed(e.pts, tA, tB);
        /* half width at a frame of a trimmed piece that starts "base" meters along the road (wider where the road flares) */
        const hwAt = (base) => (e.flare ? (f) => hw + extraHalf(e, f.s + base) : () => hw), at0 = (fn, k) => (e.flare ? (f) => fn(f) + k : fn() + k);
        if (cut) {
          const cf = frames(cut), H0 = hwAt(tA), o = (k) => at0((f) => side * H0(f), k);
          curbGeo.push(wall(cf, o(0), -0.02, 0.16, -side), strip(cf, o(side > 0 ? 0.35 : 0), o(side > 0 ? 0 : -0.35), 0.16, 4));
        }
        const wA = busy(rd.from) ? cornerTrim(rd, e, rd.from, side, hw + SIDEWALK, SIDEWALK, hw + SIDEWALK) : 0, wB = busy(rd.to) ? cornerTrim(rd, e, rd.to, side, hw + SIDEWALK, SIDEWALK, hw + SIDEWALK) : 0;
        const wcut = trimmed(e.pts, wA, wB);
        if (wcut) {
          const wf = frames(wcut), H1 = hwAt(wA), o = (k) => at0((f) => side * (H1(f) + k), 0);
          walkGeo.push(side > 0 ? strip(wf, o(SIDEWALK), o(0.35), 0.15, SIDEWALK) : strip(wf, o(0.35), o(SIDEWALK), 0.15, SIDEWALK));
          curbGeo.push(wall(wf, o(SIDEWALK), -0.05, 0.15, side));
        }
      }
      /* crosswalks at busy corners */
      for (const [node, atStart] of [[rd.from, true], [rd.to, false]]) {
        if ((degree.get(node) || 0) < 3 || e.kind !== "street") continue;
        /* the crosswalk sits just clear of the other roads; at a very shallow corner there is no room for one */
        const clear = Math.max(cornerTrim(rd, e, node, 1, hw, 0.5, 0), cornerTrim(rd, e, node, -1, hw, 0.5, 0));
        if (clear > 16) continue;
        const f = atStart ? fr[0] : fr[fr.length - 1], dir = atStart ? 1 : -1, d = Math.max(HALF.street + 2.8, clear + 1.6);
        const cx = f.p[0] + f.tx * d * dir, cz = f.p[2] + f.tz * d * dir;
        const q = new THREE.PlaneGeometry(hw * 2 - 0.6, 3); q.rotateX(-Math.PI / 2); q.rotateY(Math.atan2(f.tx, f.tz));
        q.translate(cx, 0.06, cz); crossGeo.push(q);
        /* a stop line across the lane that arrives here (traffic keeps right, and o > 0 is left of the road's direction) */
        const sd = d + 2.1, lo = (atStart ? 1 : -1) * hw / 2, sx = f.p[0] + f.tx * sd * dir + f.nx * lo, sz = f.p[2] + f.tz * sd * dir + f.nz * lo;
        const sl = new THREE.PlaneGeometry(hw - 0.7, 0.45); sl.rotateX(-Math.PI / 2); sl.rotateY(Math.atan2(f.tx, f.tz)); sl.translate(sx, 0.06, sz); stopGeo.push(sl);
      }
      /* street lights and trees along both sides */
      const total = fr[fr.length - 1].s;
      for (let s = 14, k = 0; s < total - 14; s += 30, k++) {
        const f = atS(fr, s), side = k % 2 ? 1 : -1, o = side * (hw + 1.1);
        if (!onOtherDeck(f.p[0] + f.nx * o, 0, f.p[2] + f.nz * o, rd.id, 1.5) && !underDeck(f.p[0] + f.nx * o, f.p[2] + f.nz * o, 3.5)) lamps.push({ x: f.p[0] + f.nx * o, y: 0, z: f.p[2] + f.nz * o, ax: -f.nx * side, az: -f.nz * side, reach: 2.4 });
        const t = side * -1 * (hw + 2.6);
        if (s + 15 < total - 12) { const g = atS(fr, s + 15); if (!onOtherDeck(g.p[0] + g.nx * t, 0, g.p[2] + g.nz * t, rd.id, 2) && !underDeck(g.p[0] + g.nx * t, g.p[2] + g.nz * t, 3)) trees.push({ x: g.p[0] + g.nx * t, z: g.p[2] + g.nz * t, pit: 0.15, s: 0.8 + r() * 0.4 }); }
      }
    }
  }
  /* intersection patches cover line ends where roads meet */
  const discGeo = [];
  for (const [id, n] of graph.nodes) {
    if ((degree.get(id) || 0) < 2 || n.y > 0.05) continue;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(HALF.street + 0.9, 28), M.plain);
    disc.rotation.x = -Math.PI / 2; disc.position.set(n.x, 0.045, n.z); disc.receiveShadow = true;
    if (NEW) { disc.updateMatrix(); discGeo.push(disc.geometry.applyMatrix4(disc.matrix)); } else scene.add(disc);
  }
  /* a "through" point (a lookout part way along a road) joins two road pieces at a slight bend: each piece ends square,
     so the outside of the bend leaves a thin wedge where the grass showed through. An asphalt disc just under the road
     surface fills it without covering the lane lines. */
  const seamGeo = [];
  for (const n of town.nodes) {
    if (!n.through || (n.y || 0) > 0.05) continue;
    seamGeo.push(new THREE.CircleGeometry(HALF.street + 0.6, 24).rotateX(-Math.PI / 2).translate(n.x, 0.015, n.z));
    /* the sidewalks on either side bend there too: a short patch on each side, just under their top, lined up with the
       road (the mean of the two pieces' directions), fills their wedge the same way */
    const outs = graph.out.get(n.id) || [];
    let dx = 0, dz = 0;
    outs.forEach((e, i) => { const a = e.pts[0], b = e.pts[1]; const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, k = i % 2 ? -1 : 1; dx += k * (b[0] - a[0]) / L; dz += k * (b[2] - a[2]) / L; });
    if (!dx && !dz) continue;
    const yaw = Math.atan2(dx, dz), mid = HALF.street + (0.35 + SIDEWALK) / 2;
    for (const side of [-1, 1]) walkGeo.push(new THREE.BoxGeometry(SIDEWALK - 0.35, 0.02, 3).translate(side * mid, 0.14, 0).rotateY(yaw).translate(n.x, 0, n.z));
  }
  const addWhole = (geos, mat, shadow = true) => { if (!geos.length) return null; const m = new THREE.Mesh(mergeGeometries(geos), mat); m.receiveShadow = true; m.castShadow = shadow; scene.add(m); return m; };
  /* new look: pieces wait in buckets and are drawn per cell at the end (flushCells) */
  const pending = [];
  const add = (geos, mat, shadow = true, o = {}) => {
    if (!NEW || o.whole) return addWhole(geos, mat, shadow);
    if (geos.length) pending.push({ geos, mat, shadow, detail: !!o.detail, renderOrder: o.renderOrder || 0 });
    return null;
  };
  if (NEW && discGeo.length) add(discGeo, M.plain, false);
  if (seamGeo.length) add(seamGeo, M.plain, false);
  for (const k of Object.keys(roadGeo)) add(roadGeo[k], M.road[k], false);
  /* where two raised roads meet end to end (a ramp running into the highway), a short patch of plain asphalt just under
     the seam, so no hairline of light shows across the road between the two (owner 2026-12-26: "fix the road") */
  for (const [id, n] of graph.nodes) {
    const ends = raisedRoads.filter((e) => e.from === id || e.to === id);
    if (ends.length !== 2 || (degree.get(id) || 0) !== 2 || (n.y || 0) < 0.45) continue;
    const e = ends.find((x) => x.kind !== "ramp") || ends[0], atA = e.from === id, P = atA ? e.pts[0] : e.pts[e.pts.length - 1], Q = atA ? e.pts[1] : e.pts[e.pts.length - 2];
    const L = Math.hypot(P[0] - Q[0], P[2] - Q[2]) || 1, tx = (P[0] - Q[0]) / L, tz = (P[2] - Q[2]) / L, w = Math.max(...ends.map((x) => halfOf(x)));
    flareGeo.push(strip(frames([[P[0] - tx * 1.5, P[1], P[2] - tz * 1.5], [P[0] + tx * 1.5, P[1], P[2] + tz * 1.5]]), w, -w, 0.012, 4));
  }
  if (flareGeo.length) add(flareGeo, M.plain, false);
  if (flareLines.yellow.length) {
    add(flareLines.yellow, new THREE.MeshStandardMaterial({ color: "#e8b53c", roughness: 0.6 }), false);
    add(flareLines.white, new THREE.MeshStandardMaterial({ color: "#e4e4dc", roughness: 0.6 }), false);
  }
  /* sidewalk corner pads where streets meet */
  for (const [id, n] of graph.nodes) {
    if ((degree.get(id) || 0) < 2 || n.y > 0.05) continue;
    const d = HALF.street + SIDEWALK / 2;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = n.x + sx * d, z = n.z + sz * d;
      /* only in a real corner: a pad whose middle is closer than half a sidewalk to any road's edge would sit on the road
         (roads meeting at a slant or a T leave some diagonals on the asphalt) */
      if (roadGap(x, z) < SIDEWALK / 2 - 0.3) continue;
      const g = new THREE.BoxGeometry(SIDEWALK + 0.7, 0.2, SIDEWALK + 0.7); g.translate(x - sx * 0.35, 0.05, z - sz * 0.35);
      walkGeo.push(g);
    }
  }
  add(deckGeo, M.deck); add(barrierGeo, M.conc); add(curbGeo, M.curb, false); add(walkGeo, M.plaza, false); add(crossGeo, M.cross, false);
  add(stopGeo, new THREE.MeshStandardMaterial({ color: "#ecece4", roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }), false);

  /* pillars */
  if (pillars.length) {
    const pg = new THREE.BoxGeometry(1.6, 1, 1.6), pm = new THREE.InstancedMesh(pg, M.deck, pillars.length), o = new THREE.Object3D();
    pillars.forEach((p, i) => { o.position.set(p.x, p.h / 2, p.z); o.scale.set(1, p.h, 1); o.rotation.set(0, p.rot, 0); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); });
    pm.castShadow = pm.receiveShadow = true; scene.add(pm);
  }

  /* buildings along the streets */
  const placed = [], stats = { road: 0, overlap: 0 };
  const corners = (b) => { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.x + c * u * b.w / 2 + s * v * b.d / 2, b.z - s * u * b.w / 2 + c * v * b.d / 2]); };
  const overlaps = (a, b) => {
    const A = corners(a), B = corners(b);
    for (const poly of [A, B]) for (let i = 0; i < 4; i++) {
      const p = poly[i], q = poly[(i + 1) % 4], ax = q[1] - p[1], az = p[0] - q[0];
      const pa = A.map((v) => v[0] * ax + v[1] * az), pb = B.map((v) => v[0] * ax + v[1] * az);
      if (Math.max(...pa) < Math.min(...pb) + 1 || Math.max(...pb) < Math.min(...pa) + 1) return false;
    }
    return true;
  };
  const clearOfRoads = (b) => {
    const pts = [...corners(b), [b.x, b.z]];
    const cs = corners(b); for (let i = 0; i < 4; i++) pts.push([(cs[i][0] + cs[(i + 1) % 4][0]) / 2, (cs[i][1] + cs[(i + 1) % 4][1]) / 2]);
    return pts.every(([x, z]) => { const n = nearestEdge(graph, x, z); return !n || n.dist > halfOf(n.edge) + (n.edge.kind === "street" ? SIDEWALK - 0.5 : 9); });
  };
  const cx = (bx[0] + bx[1]) / 2, cz = (bz[0] + bz[1]) / 2, span = Math.max(bx[1] - bx[0], bz[1] - bz[0]) / 2;
  const facadeTex = FACADES.map((f, i) => facade(f, 100 + i));
  const bGeos = FACADES.map(() => []), roofs = [];
  /* towers rise toward the middle of Downtown (not of the whole town) */
  const dn = town.roads.filter((rd) => (rd.district || "downtown") === "downtown" && rd.kind === "street").flatMap((rd) => [graph.nodes.get(rd.from), graph.nodes.get(rd.to)]);
  const dx0 = Math.min(...dn.map((n) => n.x)), dx1 = Math.max(...dn.map((n) => n.x)), dz0 = Math.min(...dn.map((n) => n.z)), dz1 = Math.max(...dn.map((n) => n.z));
  const dcx = (dx0 + dx1) / 2, dcz = (dz0 + dz1) / 2, dspan = Math.max(dx1 - dx0, dz1 - dz0) / 2 + 70;
  /* landmark buildings first, each on a corner lot of its own corner, so the street buildings leave them room */
  const LM = {
    library: { w: 30, d: 24, h: 13, color: "#d9cdb2", kind: "civic", cols: true }, museum: { w: 38, d: 26, h: 15, color: "#e8e1d0", kind: "civic", cols: true },
    school: { w: 40, d: 24, h: 10, color: "#b25a42", kind: "civic", flag: true }, "fire-station": { w: 26, d: 20, h: 9, color: "#b8322a", kind: "fire" },
    grocery: { w: 36, d: 26, h: 7.5, color: "#e3e8ea", kind: "shop", awning: "#1273B0" }, bakery: { w: 18, d: 14, h: 7, color: "#f1e2c2", kind: "shop", awning: "#F2B705" },
    harbor: { w: 20, d: 14, h: 6.5, color: "#dfe9f1", kind: "shop", awning: "#1273B0", lighthouse: true }, park: { w: 20, d: 4, h: 6, kind: "gate" },
    station: { w: 26, d: 22, h: 5.6, kind: "station" },
    /* the party story (owner 2026-12-26): a party shop and the hall where the party happens */
    "party-supply": { w: 22, d: 16, h: 7, color: "#f3ecdf", kind: "shop", awning: "#4FB8F0" },
    "event-hall": { w: 42, d: 28, h: 12, color: "#ece4d4", kind: "civic", cols: true },
  };
  const blockers = [], landmarkLots = [];
  for (const lm of [...(town.landmarks || []), ...(town.stations || []).map((st) => ({ ...st, station: true }))]) {
    /* lookouts are pull-offs on the road (drawn with the roads); a friend's home is one of the houses; a restaurant stop
       is its venue's own building: none of these gets a landmark building */
    if (lm.lookout || lm.home || lm.venue) continue;
    const spec = LM[lm.station ? "station" : lm.id] || { w: 24, d: 18, h: 9, color: "#cfc8bb", kind: "civic" }, n = graph.nodes.get(lm.node), gap = HALF.street + SIDEWALK + 1.5;
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const b = { x: n.x + sx * (gap + spec.w / 2), z: n.z + sz * (gap + spec.d / 2), w: spec.w, d: spec.d, rot: 0, sx, sz, lm, spec };
      if (!clearOfRoads(b) || inWater(town, b.x, b.z, spec.w / 2 + 2) || blockers.some((p) => overlaps(p, b))) continue;
      blockers.push(b); landmarkLots.push(b); break;
    }
  }
  /* Gas & Charge driveways (stationLayout): the car can drive in; no street light or tree stands in the way */
  const stationLots = [];
  for (const b of landmarkLots) {
    if (b.spec.kind !== "station") continue;
    const n = graph.nodes.get(b.lm.node), L = stationLayout(b, n, HALF.street), front = nearestEdge(graph, b.x, n.z, 0);
    b.layout = L;
    stationLots.push({ id: b.lm.id, station: b.lm, drive: L.drive, canopy: L.canopy, islands: L.islands, y: 0.15, edge: front.edge.id, t: front.t });
    const clear = { x0: L.drive.x0 - 2, x1: L.drive.x1 + 2, z0: Math.min(L.apron.z0, L.drive.z0) - 1, z1: Math.max(L.apron.z1, L.drive.z1) + 1 };
    for (const list of [lamps, trees]) for (let i = list.length - 1; i >= 0; i--) if (inRect(clear, list[i].x, list[i].z)) list.splice(i, 1);
  }
  /* restaurants with parking lots (town.venues): the lot is a driveway the car can pull into, like Gas & Charge, and
     the parked cars are things it bumps off; the restaurant stands at the back of the lot, facing it */
  const venues = town.venues || [], parked = [], PARK_MAX = 14;
  for (const v of venues) {
    const B = v.building, D = v.drive, back = B.z < v.lot.z0 ? -1 : 1;   /* -1: the building is north of the lot */
    /* the lot stops behind the sidewalk all along its road side, even where the road curves toward it (owner 2026-12-26) */
    const L = v.lot = { ...v.lot };
    for (let pass = 0; pass < 6; pass++) {
      let need = 0; const zr = back < 0 ? L.z1 : L.z0;
      for (let k = 0; k <= 12; k++) { const x = L.x0 + (L.x1 - L.x0) * k / 12, n = nearestEdge(graph, x, zr, v.level || 0); if (n) need = Math.max(need, halfOf(n.edge) + SIDEWALK + 0.6 - n.dist); }
      if (need <= 0.05) break;
      if (back < 0) L.z1 -= need + 0.2; else L.z0 += need + 0.2;
    }
    /* the driveway: straight out from the middle of the lot's road side, square to the road; nothing may stand in it */
    { const cxL = (L.x0 + L.x1) / 2, roadSide = back < 0 ? L.z1 : L.z0, rn = nearestEdge(graph, cxL, roadSide, v.level || 0);
      if (rn) {
        const ex = rn.point[0], ez = rn.point[2], dx = cxL - ex, dz = roadSide - ez, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl, h = halfOf(rn.edge);
        v.dw = { ex, ez, ux, uz, h, dl, W: 8 };
        for (const list of [trees, lamps]) for (let i = list.length - 1; i >= 0; i--) { const t = list[i], px = t.x - ex, pz = t.z - ez, along = px * ux + pz * uz, side = Math.abs(px * uz - pz * ux); if (along > h - 2 && along < dl + 2 && side < 4 + 2) list.splice(i, 1); }
      } }
    const x0 = Math.min(D.x0, B.x - B.w / 2) - 2, x1 = Math.max(D.x1, B.x + B.w / 2) + 2;
    const z0 = Math.min(L.z0, B.z - B.d / 2) - 2, z1 = Math.max(L.z1, B.z + B.d / 2) + 2;
    blockers.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, rot: 0 });
    for (const list of [lamps, trees]) for (let i = list.length - 1; i >= 0; i--) if (inRect({ x0: Math.min(x0, L.x0 - 4), x1: Math.max(x1, L.x1 + 4), z0: Math.min(z0, L.z0 - 4), z1: Math.max(z1, L.z1 + 4) }, list[i].x, list[i].z)) list.splice(i, 1);
    /* three rows of bays like a real lot: one nose-in along the building, then a back-to-back pair across the
       first aisle; a second aisle runs along the street side. At most PARK_MAX cars (the game shows that many). */
    const edge = back < 0 ? L.z0 : L.z1, inward = -back, islands = [];
    v.lotRect = { x0, x1, z0, z1 };
    v.rows = [{ z: edge + inward * 2.8, face: back }, { z: edge + inward * 15.4, face: -back }, { z: edge + inward * 22.6, face: back }];
    /* a raised planter strip with small trees between the back-to-back rows (solid: the car goes round it) */
    v.planter = { x0: L.x0 + 2, x1: L.x1 - 2, z: edge + inward * 19 };
    islands.push({ x0: v.planter.x0, x1: v.planter.x1, z0: v.planter.z - 1.3, z1: v.planter.z + 1.3 });
    const top = v.y + (v.y < 0.05 ? 0.17 : 0.04) + 0.4;
    for (let x = v.planter.x0 + 3; x <= v.planter.x1 - 2; x += 6.6) trees.push({ x, z: v.planter.z, y: top, pit: top, s: 0.55 + r() * 0.15 });
    v.bays = [];
    for (let x = L.x0 + 3; x <= L.x1 - 2.9; x += 3.3) v.bays.push(x);
    v.back = back;
    const spots = [];
    for (const row of v.rows) for (const x of v.bays) spots.push({ x, row });
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    for (const { x, row } of spots.slice(0, PARK_MAX)) {
      parked.push({ x, y: v.y + (v.y < 0.05 ? 0.17 : 0.04), z: row.z,   /* on the lot surface (a ground lot is raised 17 cm), not sunk into it */
        heading: row.face < 0 ? 0 : Math.PI, speed: 0, venue: v.id });
      islands.push({ x0: x - 1.05, x1: x + 1.05, z0: row.z - 2.35, z1: row.z + 2.35 });
    }
    const front = nearestEdge(graph, (D.x0 + D.x1) / 2, back < 0 ? D.z1 : D.z0, v.level || 0);
    stationLots.push({ id: v.id, venue: v, drive: D, islands, y: v.y + (v.y < 0.05 ? 0.17 : 0.04), level: v.level || 0, edge: front.edge.id, t: front.t });
  }
  for (const rd of town.roads) {
    if (rd.kind !== "street" || (rd.district || "downtown") !== "downtown") continue;
    const e = graph.edges.get(rd.id + ":f"), fr = frames(e.pts), total = fr[fr.length - 1].s;
    for (const side of [1, -1]) {
      for (let s = 15; s < total - 15;) {
        const w = 16 + r() * 18, d = 16 + r() * 16;
        const f = atS(fr, s + w / 2), off = side * (HALF.street + SIDEWALK + d / 2);
        const b = { x: f.p[0] + f.nx * off, z: f.p[2] + f.nz * off, w, d, rot: Math.atan2(-f.tz, f.tx), front: side };
        s += w + 1 + r() * 3;
        if (!clearOfRoads(b)) { stats.road++; continue; }
        if (placed.some((p) => overlaps(p, b)) || blockers.some((p) => overlaps(p, b))) { stats.overlap++; continue; }
        const center = 1 - Math.min(1, Math.hypot(b.x - dcx, b.z - dcz) / dspan);
        b.h = 10 + r() * r() * 46 + center * center * 70 * r();
        b.style = b.h > 48 ? (r() < 0.6 ? 1 : 3) : (r() * 4) | 0;
        /* none on the lake under the highway (checked after the random picks, so every other building stays as it was) */
        if (inWater(town, b.x, b.z, Math.max(w, d) / 2 + 4)) continue;
        placed.push(b);
      }
    }
  }
  /* Maple Neighborhood: houses behind front lawns. The Harbor: warehouses on the land side of the streets */
  const houses = [], sheds = [], buffer = [];
  const taken = (b) => [placed, blockers, houses, sheds].some((list) => list.some((p) => overlaps(p, b)));
  /* homes keep well away from the city: at least CITY_GAP of open ground to any downtown building or harbor warehouse
     (owner 2026-12-26: the neighborhood was too close to the city). The strip between gets trees. */
  const CITY_GAP = 60, gapTo = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) - (Math.max(a.w, a.d) + Math.max(b.w, b.d)) / 2;
  const nearCity = (b) => [...placed, ...sheds].some((p) => gapTo(p, b) < CITY_GAP);
  for (const rd of town.roads) {
    const dist = rd.district || "downtown";
    if (rd.kind !== "street" || (dist !== "maple" && dist !== "harbor")) continue;
    const e = graph.edges.get(rd.id + ":f"), fr = frames(e.pts), total = fr[fr.length - 1].s, home = dist === "maple";
    for (const side of [1, -1]) {
      for (let s = 14; s < total - 14;) {
        const w = home ? 11 + r() * 4 : 24 + r() * 16, d = home ? 9 + r() * 3 : 18 + r() * 8, set = home ? 8 + r() * 3 : 1.5;
        const f = atS(fr, s + w / 2), off = side * (HALF.street + SIDEWALK + set + d / 2);
        const b = { x: f.p[0] + f.nx * off, z: f.p[2] + f.nz * off, w, d, rot: Math.atan2(-f.tz, f.tx), front: side, set };
        s += w + (home ? 7 + r() * 6 : 3 + r() * 6);
        if (!clearOfRoads(b) || inWater(town, b.x, b.z, Math.max(w, d) / 2 + 6) || taken(b)) continue;
        if (home && nearCity(b)) { buffer.push(b); continue; }
        b.h = home ? (r() < 0.45 ? 7.6 : 3.8) : 8 + r() * 5;
        b.tint = (r() * 5) | 0;
        (home ? houses : sheds).push(b);
      }
    }
  }
  /* a warehouse placed after a house (roads run in town order): that house goes, and its spot joins the green strip */
  for (let i = houses.length - 1; i >= 0; i--) if (sheds.some((p) => gapTo(p, houses[i]) < CITY_GAP)) buffer.push(...houses.splice(i, 1));
  /* the green strip between the city and the homes: a few trees where each skipped house would have stood */
  for (const b of buffer) for (let k = 0; k < 2; k++) {
    const x = b.x + (r() - 0.5) * b.w, z = b.z + (r() - 0.5) * b.d;
    if (!lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 3)) trees.push({ x, z, s: 0.9 + r() * 0.6 });
  }
  /* every building stands on a paved lot that meets the sidewalk, never on grass (houses have lawns) */
  const lotGeo = [];
  for (const b of [...placed, ...sheds, ...landmarkLots.filter((x) => x.spec.kind !== "gate")]) {
    const g = new THREE.PlaneGeometry(b.w + 5, b.d + 5).rotateX(-Math.PI / 2).rotateY(b.rot).translate(b.x, 0.13, b.z);
    const ps = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < ps.count; i++) uv.setXY(i, ps.getX(i) / 9, ps.getZ(i) / 9);
    lotGeo.push(g);
  }
  add(lotGeo, M.plaza, false);
  /* soft contact shade where walls meet the pavement, and under each tree: grounds things even when sun shadows are off (Low) */
  {
    const c = canvas(4, 64), g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, "rgba(0,0,0,.5)"); gr.addColorStop(0.35, "rgba(0,0,0,.2)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const shadeMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const A = 2.4, shade = [];
    for (const b of [...placed, ...sheds, ...landmarkLots.filter((x) => x.spec.kind !== "gate" && x.spec.kind !== "station")]) {
      for (let k = 0; k < 4; k++) {
        const along = k % 2 ? b.d : b.w, out = k % 2 ? b.w / 2 : b.d / 2;
        const g2 = new THREE.PlaneGeometry(along + A * 0.6, A).rotateX(-Math.PI / 2).translate(0, 0, out + A / 2).rotateY((k * Math.PI) / 2).rotateY(b.rot).translate(b.x, 0.165, b.z);
        shade.push(g2);
      }
    }
    if (shade.length) { if (NEW) add(shade, shadeMat, false, { renderOrder: 1 }); else { const m = new THREE.Mesh(mergeGeometries(shade), shadeMat); m.renderOrder = 1; scene.add(m); } }
    /* at night the lit shop windows spill warm light onto the sidewalk in front of them */
    {
      const sc = canvas(4, 64), sg = sc.getContext("2d"), sgr = sg.createLinearGradient(0, 0, 0, 64);
      sgr.addColorStop(0, "rgba(255,190,120,1)"); sgr.addColorStop(0.4, "rgba(255,170,100,.45)"); sgr.addColorStop(1, "rgba(255,160,90,0)"); sg.fillStyle = sgr; sg.fillRect(0, 0, 4, 64);
      const st = tex(sc); st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping;
      const spillMat = new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -5 });
      const S = 7, spill = [];
      for (const b of placed) for (let k = 0; k < 4; k++) {
        const along = k % 2 ? b.d : b.w, out = k % 2 ? b.w / 2 : b.d / 2;
        spill.push(new THREE.PlaneGeometry(along, S).rotateX(-Math.PI / 2).translate(0, 0, out + S / 2).rotateY((k * Math.PI) / 2).rotateY(b.rot).translate(b.x, 0.17, b.z));
      }
      if (spill.length) { if (NEW) add(spill, spillMat, false, { renderOrder: 2 }); else { const m = new THREE.Mesh(mergeGeometries(spill), spillMat); m.renderOrder = 2; scene.add(m); } }
      M.spill = spillMat;
    }
    const bc = canvas(64, 64), bg = bc.getContext("2d"), rg = bg.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, "rgba(0,0,0,.42)"); rg.addColorStop(0.6, "rgba(0,0,0,.18)"); rg.addColorStop(1, "rgba(0,0,0,0)"); bg.fillStyle = rg; bg.fillRect(0, 0, 64, 64);
    const bt = tex(bc); bt.wrapS = bt.wrapT = THREE.ClampToEdgeWrapping;
    const blobs = trees.map((t2) => new THREE.PlaneGeometry(5.5 * t2.s, 5.5 * t2.s).rotateX(-Math.PI / 2).translate(t2.x, 0.17, t2.z));
    const blobMat = new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    if (blobs.length) { if (NEW) add(blobs, blobMat, false, { renderOrder: 1, detail: true }); else { const m = new THREE.Mesh(mergeGeometries(blobs), blobMat); m.renderOrder = 1; scene.add(m); } }
  }
  /* a box whose side faces show whole bays and floors (uv: 32 m and `vSpan` m per texture tile), walls or tops only */
  const box = (w, h, d, x, y0, z, rot, vSpan, part, uSpan = 32) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, nn = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) { if (Math.abs(nn.getY(i)) > 0.5) continue; const fw = Math.abs(nn.getX(i)) > 0.5 ? d : w; uv.setXY(i, (uv.getX(i) * fw) / uSpan, (uv.getY(i) * h) / vSpan); }
    g.rotateY(rot); g.translate(x, y0 + h / 2, z);
    if (part) { const idx = [], ix = g.index; for (let i = 0; i < ix.count; i += 3) { const up = Math.abs(g.attributes.normal.getY(ix.getX(i))) > 0.5; if (up === (part === "top")) idx.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); } g.setIndex(idx); }
    return g;
  };
  const shopGeos = [], trimGeos = FACADES.map(() => []), awnings = [], gear = [];
  const AWN = ["#2f5d50", "#7a2e2e", "#23415e", "#7a6330"];
  const awnGeos = AWN.map(() => []);
  const GF = 4.5;   /* ground floor height */
  for (const b of placed) {
    const c = Math.cos(b.rot), sn = Math.sin(b.rot), at = (u, v) => [b.x + c * u + sn * v, b.z - sn * u + c * v];
    /* shops on the ground floor, the facade above, a ledge between, a cornice on top */
    const bs = NEW ? shade(vr, b.style === 0 ? { light: [0.78, 1.12], warm: 0.1, sat: 0.12 } : {}) : null;
    shopGeos.push(NEW ? shiftU(box(b.w, GF, b.d, b.x, 0, b.z, b.rot, GF, "walls"), vr()) : box(b.w, GF, b.d, b.x, 0, b.z, b.rot, GF, "walls"));
    bGeos[b.style].push(shaded(box(b.w, b.h - GF, b.d, b.x, GF, b.z, b.rot, 28.8, "walls"), bs));
    roofs.push(box(b.w, b.h - GF, b.d, b.x, GF, b.z, b.rot, 28.8, "top"));
    trimGeos[b.style].push(box(b.w + 0.5, 0.4, b.d + 0.5, b.x, GF, b.z, b.rot, 4));
    trimGeos[b.style].push(box(b.w + 0.8, 0.8, b.d + 0.8, b.x, b.h - 0.2, b.z, b.rot, 4));
    /* tall ones step back near the top */
    let top = b.h + 0.6;
    if (b.h > 42) {
      const k = 0.62 + r() * 0.15, h2 = 6 + r() * 16;
      bGeos[b.style].push(shaded(box(b.w * k, h2, b.d * k, b.x, b.h + 0.6, b.z, b.rot, 28.8, "walls"), bs));
      roofs.push(box(b.w * k, h2, b.d * k, b.x, b.h + 0.6, b.z, b.rot, 28.8, "top"));
      trimGeos[b.style].push(box(b.w * k + 0.6, 0.6, b.d * k + 0.6, b.x, b.h + 0.6 + h2 - 0.2, b.z, b.rot, 4));
      top = b.h + 0.6 + h2;
      if (r() < 0.5) { const ant = new THREE.CylinderGeometry(0.15, 0.25, 9, 6); ant.translate(b.x, top + 4.5, b.z); gear.push(ant); }
    }
    /* roof gear: air units, a water tank on the brick ones */
    for (let k = 0; k < 2 + ((r() * 3) | 0); k++) { const [x, z] = at((r() - 0.5) * b.w * 0.6, (r() - 0.5) * b.d * 0.6); gear.push(box(1.5 + r() * 2.5, 1.2 + r(), 1.5 + r() * 2, x, b.h + 0.6, z, b.rot, 4)); }
    if (b.style === 0 && b.h < 40 && r() < 0.6) { const [x, z] = at(b.w * 0.2, -b.d * 0.15); const t = new THREE.CylinderGeometry(1.6, 1.6, 3, 14); t.translate(x, b.h + 3.6, z); gear.push(t); const cone = new THREE.ConeGeometry(1.8, 1.2, 14); cone.translate(x, b.h + 5.7, z); gear.push(cone); }
    /* awnings over some shop fronts, on the side facing the street */
    const face = b.front;
    for (let u = -b.w / 2 + 2; u < b.w / 2 - 6; u += 8 + r() * 6) {
      if (r() < 0.45) continue;
      const aw = 5 + r() * 3, g = new THREE.PlaneGeometry(aw, 1.9); g.rotateX(-Math.PI / 2); g.rotateX(0.38);
      if (face < 0) g.rotateY(Math.PI);
      g.translate(u + aw / 2, GF - 0.9, face * (b.d / 2 + 0.85)); g.rotateY(b.rot); g.translate(b.x, 0, b.z);
      awnGeos[(r() * AWN.length) | 0].push(g);
    }
    if (NEW) {
      /* the sidewalk in front: benches and planters against the shop wall, cans, a hydrant near the curb clear of street lights */
      const at = (u, v) => [b.x + c * u + sn * v, b.z - sn * u + c * v], rot = facing(b);
      for (let u = -b.w / 2 + 1.6; u < b.w / 2 - 1.6; u += 4.5 + dr() * 4) {
        const k = dr();
        if (k < 0.22) { const [x, z] = at(u, b.front * (b.d / 2 + 0.6)); propAt.bench.push({ x, z, rot }); }
        else if (k < 0.38) { const [x, z] = at(u, b.front * (b.d / 2 + 0.5)); propAt.trashCan.push({ x, z, rot: dr() * 6.28 }); }
        else if (k < 0.55) { const [x, z] = at(u, b.front * (b.d / 2 + 0.55)); propAt.planter.push({ x, z, rot }); }
      }
      if (dr() < 0.4) { const [x, z] = at((dr() - 0.5) * (b.w - 4), b.front * (b.d / 2 + SIDEWALK - 0.7)); if (!lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 2.5)) propAt.hydrant.push({ x, z, rot: dr() * 6.28 }); }
    }
  }
  const windowMats = [];
  /* new look: walls fade darker where they meet the ground (corner shading) */
  const walls = (m) => (NEW ? groundContact(m) : m);
  /* Pondarosa Lane (owner 2026-12-26): the homes sit inside a black iron fence with bushes along its outside; where a
     street from another district crosses the fence there is an all-brick entrance with gold letters on both sides */
  {
    const ENTRY_NAME = "Pondarosa Lane";
    const distOf = (rd) => rd.district || "downtown", touch = new Map();
    for (const rd of town.roads) for (const n of [rd.from, rd.to]) { if (!touch.has(n)) touch.set(n, new Set()); touch.get(n).add(distOf(rd)); }
    /* the fence line: the outline (convex hull) around every house, pushed 7 m out */
    const pts = [];
    for (const h of houses) { const k = Math.max(h.w, h.d) / 2 + 1; pts.push([h.x - k, h.z - k], [h.x + k, h.z - k], [h.x - k, h.z + k], [h.x + k, h.z + k]); }
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of [...pts].reverse()) { while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const hull0 = pts.length > 2 ? lo.slice(0, -1).concat(up.slice(0, -1)) : [];
    const mx = hull0.reduce((a, p) => a + p[0], 0) / (hull0.length || 1), mz = hull0.reduce((a, p) => a + p[1], 0) / (hull0.length || 1);
    const hull = hull0.map(([x, z]) => { const d = Math.hypot(x - mx, z - mz) || 1; return [x + ((x - mx) / d) * 7, z + ((z - mz) / d) * 7]; });
    const inside = (x, z) => { let c = false; for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) { const [xi, zi] = hull[i], [xj, zj] = hull[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const brick = [], hedge = [], letters = [], signViews = [], goldText = goldLetters(ENTRY_NAME);
    for (const rd of town.roads) {
      if (rd.kind !== "street" || distOf(rd) !== "maple" || hull.length < 3) continue;
      const outEnd = [rd.from, rd.to].find((n) => [...touch.get(n)].some((d) => d !== "maple" && d !== "harbor") && ![...touch.get(n)].includes("harbor"));
      if (!outEnd) continue;
      const e = graph.edges.get(rd.id + ":f"), fr = frames(e.pts), total = fr[fr.length - 1].s, hw = halfOf(e);
      const fromStart = outEnd === rd.from, sAt = (u) => (fromStart ? u : total - u);
      /* walk in from the city end to where the street crosses the fence */
      let u0 = null;
      for (let u = 4; u < total - 4; u += 1) { const f = atS(fr, sAt(u)); if (inside(f.p[0], f.p[2])) { u0 = u; break; } }
      if (u0 === null) continue;
      const f = atS(fr, sAt(Math.max(8, u0))), dx = fromStart ? -f.tx : f.tx, dz = fromStart ? -f.tz : f.tz;   /* (dx, dz): toward the city */
      const wallRot = Math.atan2(-f.nz, f.nx), face = Math.atan2(dx, dz), L = 10;
      for (const side of [1, -1]) {
        const o = side * (hw + SIDEWALK + 0.8 + L / 2), cx = f.p[0] + f.nx * o, cz = f.p[2] + f.nz * o;
        /* all brick: the wall, a brick coping, tall pillars with stepped brick caps */
        brick.push(box(L, 1.8, 0.7, cx, 0, cz, wallRot, 1, null, 2), box(L + 0.2, 0.16, 0.86, cx, 1.8, cz, wallRot, 1, null, 2));
        for (const k of [-1, 1]) {
          const px = cx + f.nx * k * (L / 2), pz = cz + f.nz * k * (L / 2);
          brick.push(box(1.2, 2.8, 1.2, px, 0, pz, wallRot, 1, null, 2), box(1.45, 0.2, 1.45, px, 2.8, pz, wallRot, 1, null, 2), box(0.9, 0.3, 0.9, px, 3.0, pz, wallRot, 1, null, 2));
        }
        hedge.push({ x: cx + dx * 1.2, z: cz + dz * 1.2, rot: wallRot, len: L - 2 });
        const lw = L - 3.2, lh = lw / goldText.aspect, lg = new THREE.PlaneGeometry(lw, lh); lg.rotateY(face); lg.translate(cx + dx * 0.37, 1.8 - 0.12 - lh / 2, cz + dz * 0.37); letters.push(lg);
        for (const list of [lamps, trees]) for (let i = list.length - 1; i >= 0; i--) if (Math.hypot(list[i].x - cx, list[i].z - cz) < L / 2 + 2.5) list.splice(i, 1);
        blockers.push({ x: cx, z: cz, w: L + 2, d: 3, rot: wallRot });
        signViews.push({ x: cx + dx * 14, z: cz + dz * 14, r: 16 });   /* keep the view of the sign clear of trees */
      }
    }
    function goldLetters(text) {
      const h = 128, probe = canvas(8, 8).getContext("2d"); probe.font = `700 ${h * 0.62}px Georgia, "Times New Roman", serif`;
      const w = Math.ceil(probe.measureText(text).width + h * 0.6), c = canvas(w, h), g = c.getContext("2d");
      g.font = probe.font; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "rgba(40,24,8,.55)"; g.fillText(text, w / 2 + 3, h / 2 + 4);
      const gr = g.createLinearGradient(0, h * 0.2, 0, h * 0.8); gr.addColorStop(0, "#fbe38a"); gr.addColorStop(0.5, "#d9a92b"); gr.addColorStop(1, "#a8761a");
      g.fillStyle = gr; g.fillText(text, w / 2, h / 2);
      const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return { tex: t, aspect: w / h };
    }
    /* the fence: an iron panel every 2.4 m along the outline, with an opening wherever a street, a lot, a building or
       the water is in the way; bushes run along its outside */
    const panels = [], posts = [], bushes = [];
    const clearAt = (x, z) => {
      const n = nearestEdge(graph, x, z);
      if (n && n.dist < halfOf(n.edge) + SIDEWALK + 1.2) return false;
      if (inWater(town, x, z, 2)) return false;
      for (const list of [placed, sheds, blockers, houses]) for (const b of list) if (Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(z - b.z) < b.d / 2 + 3 && Math.hypot(x - b.x, z - b.z) < Math.max(b.w, b.d) / 2 + 3) return false;
      for (const b of landmarkLots) if (Math.hypot(x - b.x, z - b.z) < Math.max(b.w, b.d) / 2 + 4) return false;
      return true;
    };
    for (let i = 0; i < hull.length; i++) {
      const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.4));
      const ux = (bx - ax) / len, uz = (bz - az) / len, rot = Math.atan2(-uz, ux);
      let ox = uz, oz = -ux; if ((ax + ox - mx) ** 2 + (az + oz - mz) ** 2 < (ax - mx) ** 2 + (az - mz) ** 2) { ox = -ox; oz = -oz; }   /* (ox, oz): outward */
      for (let k = 0; k < n; k++) {
        const x = ax + (bx - ax) * (k + 0.5) / n, z = az + (bz - az) * (k + 0.5) / n;
        if (!clearAt(x, z)) continue;
        const pg = new THREE.PlaneGeometry(len / n, 1.6); pg.rotateY(rot); pg.translate(x, 0.8, z); panels.push(pg);
        posts.push(box(0.12, 1.75, 0.12, x - (ux * len) / n / 2, 0, z - (uz * len) / n / 2, rot, 1));
        if (k % 1 === 0) bushes.push({ x: x + ox * 1.3, z: z + oz * 1.3, s: 0.85 + r() * 0.35 }, { x: x + ux * 1.1 + ox * 1.4, z: z + uz * 1.1 + oz * 1.4, s: 0.75 + r() * 0.3 });
        for (const list of [lamps, trees]) for (let j = list.length - 1; j >= 0; j--) if (Math.hypot(list[j].x - x, list[j].z - z) < 2.2) list.splice(j, 1);
      }
    }
    /* more trees (owner 2026-12-26): backyards and lake banks inside the fence, a wooded band outside it; never on a
       street, a sidewalk, a house, a driveway, the water or the fence itself */
    if (hull.length > 2) {
      const xs = hull.map((p) => p[0]), zs = hull.map((p) => p[1]);
      const X0 = Math.min(...xs) - 30, X1 = Math.max(...xs) + 30, Z0 = Math.min(...zs) - 30, Z1 = Math.max(...zs) + 30;
      const edgeDist = (x, z) => { let m = 1e9; for (let i = 0; i < hull.length; i++) { const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
      const okSpot = (x, z) => {
        const n = nearestEdge(graph, x, z);
        if (n && n.dist < halfOf(n.edge) + SIDEWALK + 3) return false;
        if (inWater(town, x, z, 2.5)) return false;
        if (signViews.some((v) => Math.hypot(x - v.x, z - v.z) < v.r)) return false;
        for (const list of [houses, placed, sheds, blockers]) for (const b of list) if (Math.hypot(x - b.x, z - b.z) < Math.max(b.w, b.d) / 2 + 3) return false;
        for (const b of landmarkLots) if (Math.hypot(x - b.x, z - b.z) < Math.max(b.w, b.d) / 2 + 5) return false;
        if (trees.some((t) => Math.abs(t.x - x) < 5 && Math.abs(t.z - z) < 5)) return false;
        return true;
      };
      let inN = 0, outN = 0;
      /* small groves: a seed spot, then 2-5 trees around it */
      const IN_MAX = 480, OUT_MAX = 340;
      for (let i = 0; i < 4000 && (inN < IN_MAX || outN < OUT_MAX); i++) {
        const sx = X0 + r() * (X1 - X0), sz = Z0 + r() * (Z1 - Z0), k = 1 + Math.floor(r() * 5);
        for (let j = 0; j < k; j++) {
          const x = sx + (j ? (r() - 0.5) * 16 : 0), z = sz + (j ? (r() - 0.5) * 16 : 0), ins = inside(x, z), ed = edgeDist(x, z);
          if (ed < 4) continue;                                        /* clear of the fence and its bushes */
          if (ins ? inN >= IN_MAX : (outN >= OUT_MAX || ed > 30)) continue; /* outside: a band up to 30 m wide */
          if (!okSpot(x, z)) continue;
          trees.push({ x, z, s: 0.75 + r() * 0.8 }); ins ? inN++ : outN++;
        }
      }
    }
    function ironTex() {
      const c = canvas(256, 160), g = c.getContext("2d");
      g.clearRect(0, 0, 256, 160); g.fillStyle = "#141619";
      g.fillRect(0, 22, 256, 7); g.fillRect(0, 136, 256, 7); g.fillRect(0, 118, 256, 4);
      for (let x = 8; x < 256; x += 16) {
        g.fillRect(x - 2, 10, 4, 146);
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 5, 10); g.lineTo(x, 16); g.lineTo(x - 5, 10); g.closePath(); g.fill();   /* spear tops */
      }
      const t = tex(c); return t;
    }
    if (brick.length || panels.length) {
      const brickMat = walls(new THREE.MeshStandardMaterial({ map: brickTex(), roughness: 0.92 }));
      if (brick.length) add(brick, brickMat);
      if (letters.length) add(letters, new THREE.MeshStandardMaterial({ map: goldText.tex, transparent: true, alphaTest: 0.4, metalness: 0.75, roughness: 0.3, emissive: new THREE.Color("#3a2a08"), emissiveMap: goldText.tex, side: THREE.DoubleSide }), false);
      if (panels.length) add(panels, new THREE.MeshStandardMaterial({ map: ironTex(), transparent: true, alphaTest: 0.5, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }), false);
      if (posts.length) add(posts, new THREE.MeshStandardMaterial({ color: "#141619", roughness: 0.5, metalness: 0.4 }), false);
      /* bushes: soft lumpy rounds, instanced (one draw call), plus the hedges in front of each entrance wall */
      for (const h of hedge) for (let u = -h.len / 2 + 0.7; u <= h.len / 2 - 0.6; u += 1.3) bushes.push({ x: h.x + Math.cos(h.rot) * u, z: h.z - Math.sin(h.rot) * u, s: 0.5 });   /* low, under the letters */
      if (bushes.length) {
        const gi = new THREE.IcosahedronGeometry(0.85, 2); gi.deleteAttribute("uv"); gi.deleteAttribute("normal");
        const g0 = mergeVertices(gi), ps = g0.attributes.position, rb = rng(31);   /* shared corners: smooth shading, not facets */
        for (let i = 0; i < ps.count; i++) { const k = 1 + (rb() - 0.5) * 0.25; ps.setXYZ(i, ps.getX(i) * k, ps.getY(i) * k * 0.8, ps.getZ(i) * k); }
        g0.computeVertexNormals(); g0.translate(0, 0.55, 0);
        const IM = new THREE.InstancedMesh(g0, new THREE.MeshStandardMaterial({ color: "#2f5a2c", roughness: 1 }), bushes.length), o = new THREE.Object3D();
        bushes.forEach((b, i) => { o.position.set(b.x, 0, b.z); o.rotation.set(0, r() * 6.28, 0); o.scale.setScalar(b.s); o.updateMatrix(); IM.setMatrixAt(i, o.matrix); });
        IM.castShadow = true; IM.receiveShadow = true; scene.add(IM);
      }
    }
  }

  const shopTex = storefront(77);
  const shopMat = new THREE.MeshStandardMaterial({ map: shopTex.map, emissiveMap: shopTex.emissive, normalMap: shopTex.normal, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.6, roughness: 0.5, metalness: 0.1 });
  windowMats.push(shopMat); add(shopGeos, walls(shopMat));
  FACADES.forEach((f, i) => {
    const m = new THREE.MeshStandardMaterial({ map: facadeTex[i].map, emissiveMap: facadeTex[i].emissive, normalMap: facadeTex[i].normal, normalScale: new THREE.Vector2(1.2, 1.2),
      emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.4, roughness: f.id === "office" ? 0.3 : 0.82, metalness: f.id === "office" ? 0.4 : 0.04 });
    if (NEW) m.vertexColors = true;
    windowMats.push(m); add(bGeos[i], m);   /* upper floors: well above the ground, no shading */
    add(trimGeos[i], new THREE.MeshStandardMaterial({ color: f.trim, roughness: 0.75 }));
  });
  AWN.forEach((col, i) => add(awnGeos[i], new THREE.MeshStandardMaterial({ map: awningTex(col), roughness: 0.85, side: THREE.DoubleSide }), true, { detail: true }));
  add(roofs, M.roof);
  add(gear, new THREE.MeshStandardMaterial({ color: "#8c8f94", roughness: 0.55, metalness: 0.5 }), true, { detail: true });

  /* ---------- the other districts (plan Task 7) ---------- */
  /* a building's front (local +z times b.front) as world placement helpers */
  const facePlane = (w, h, u, y, b, out = 0.04) => { const g = new THREE.PlaneGeometry(w, h); if (b.front < 0) g.rotateY(Math.PI); g.translate(u, y, b.front * (b.d / 2 + out)); g.rotateY(b.rot); g.translate(b.x, 0, b.z); return g; };
  const flatRect = (x, z, ux, uz, len, wid, y) => { const g = new THREE.PlaneGeometry(wid, len); g.rotateX(-Math.PI / 2); g.rotateY(Math.atan2(ux, uz)); g.translate(x, y, z); return g; };
  const localAt = (b) => { const c = Math.cos(b.rot), sn = Math.sin(b.rot); return (u, v) => [b.x + c * u + sn * v, b.z - sn * u + c * v]; };
  const gable = (w, d, rh) => {
    const ox = w / 2 + 0.4, oz = d / 2 + 0.7, P = [[-ox, 0, -oz], [ox, 0, -oz], [ox, 0, oz], [-ox, 0, oz], [-ox, rh, 0], [ox, rh, 0]];
    const pos = [], uv = [];
    for (const t of [[0, 4, 5], [0, 5, 1], [3, 2, 5], [3, 5, 4], [0, 3, 4], [1, 5, 2]]) for (const k of t) { pos.push(...P[k]); uv.push(P[k][0] / 3, (Math.abs(P[k][2]) + P[k][1]) / 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
  };

  /* front porches, Toll Brothers style (owner 2026-12-26): a raised floor with steps, white columns and a covered roof in
     the house's own roofing, each one different: a full-width shed roof, a gabled entry, a shed roof with a gable over
     the steps, or a deep porch with a hipped front; round or square columns, some on stone bases, some with railings */
  const porchFloor = [], porchStone = [], por = rng(211);
  const plate = (w, t, l) => { const g = new THREE.BoxGeometry(w, t, l), uv = g.attributes.uv, nn = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) { const up = Math.abs(nn.getY(i)) > 0.5; uv.setXY(i, uv.getX(i) * (up ? w : Math.max(w, l)) / 3, uv.getY(i) * (up ? l : t) / 3); } return g; };
  const tri = (pts) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); g.computeVertexNormals(); return g; };
  function frontPorch(b, F, roofShade) {
    const style = por() * 4 | 0, D = 2.2 + por() * 1.2, deck = 0.32;
    /* the span: round the door, never over the garage, inside the front wall */
    let lo = -b.w / 2 + 0.25, hi = b.w / 2 - 0.25;
    if (F.garage) { const gl = F.garage.u - F.garage.w / 2 - 0.5, gh = F.garage.u + F.garage.w / 2 + 0.5; if (F.garage.u > F.door.u) hi = Math.min(hi, gl); else lo = Math.max(lo, gh); }
    const want = style === 1 ? F.door.w + 2.4 + por() * 0.8 : style === 0 || style === 3 ? hi - lo : Math.min(hi - lo, F.door.w + 5 + por() * 3);
    const W = Math.max(F.door.w + 2.2, Math.min(want, hi - lo)), cu = Math.min(Math.max(F.door.u, lo + W / 2), hi - W / 2);
    const top = Math.min(b.h - 0.35, 2.95 + por() * 0.35), roofG = [], whiteG = [], floorG = [], stoneG = [];
    /* floor, steps */
    floorG.push(plate(W, deck, D).translate(0, deck / 2, D / 2));
    floorG.push(plate(Math.min(2.2, W - 0.4), deck / 2, 0.45).translate(F.door.u - cu, deck / 4, D + 0.22));
    /* columns along the front edge */
    const n = W > 7 ? 4 + (por() < 0.5 ? 1 : 0) : W > 4.4 ? 3 + (por() < 0.4 ? 1 : 0) : 2, round = por() < 0.55, stone = por() < 0.35;
    const cols = []; for (let i = 0; i < n; i++) cols.push(-W / 2 + 0.25 + (W - 0.5) * (i / (n - 1)));
    for (const x of cols) {
      const y0 = deck + (stone ? 0.95 : 0), h = top - y0;
      if (stone) stoneG.push(plate(0.5, 0.95, 0.5).translate(x, deck + 0.475, D - 0.3));
      whiteG.push((round ? new THREE.CylinderGeometry(0.12, 0.15, h, 12).toNonIndexed() : plate(0.28, h, 0.28)).translate(x, y0 + h / 2, D - 0.3));
    }
    whiteG.push(plate(W + 0.1, 0.3, 0.34).translate(0, top + 0.15, D - 0.3));   /* the beam */
    /* railings between the columns, open at the steps */
    if (por() < 0.55) for (let i = 0; i < n - 1; i++) {
      const a = cols[i], c = cols[i + 1], mid = (a + c) / 2, len = c - a - 0.3; if (Math.abs(mid - (F.door.u - cu)) < len / 2 + 0.6) continue;
      whiteG.push(plate(len, 0.08, 0.1).translate(mid, deck + 0.9, D - 0.3), plate(len, 0.06, 0.08).translate(mid, deck + 0.12, D - 0.3));
      for (let x = a + 0.3; x < c - 0.2; x += 0.16) whiteG.push(plate(0.04, 0.78, 0.04).translate(x, deck + 0.51, D - 0.3));
    }
    /* the roof, in the house's roofing */
    const over = 0.35, rise = Math.min(b.h - top - 0.1, 0.55 + D * 0.18), front = D + over;
    const shed = (w, x0) => { const L = Math.hypot(front, rise), g = plate(w, 0.12, L); g.rotateX(Math.atan2(rise, front)); g.translate(x0, top + 0.3 + rise / 2, front / 2); return g; };
    const gableRoof = (w, x0, z0, z1, h0) => {   /* ridge running out from the house, a white pediment at the front */
      const half = w / 2 + 0.25, rh = Math.min(1.4, w * 0.32), L = Math.hypot(half, rh), len = z1 - z0;
      for (const sd of [-1, 1]) { const g = plate(L, 0.12, len); g.rotateZ(-sd * Math.atan2(rh, half)); g.translate(x0 + sd * half / 2, h0 + rh / 2, z0 + len / 2); roofG.push(g); }
      whiteG.push(tri([[x0 - half + 0.15, h0 + 0.05, z1 - 0.05], [x0 + half - 0.15, h0 + 0.05, z1 - 0.05], [x0, h0 + rh - 0.08, z1 - 0.05]]));
      whiteG.push(tri([[x0 + half - 0.15, h0 + 0.05, z1 - 0.06], [x0 - half + 0.15, h0 + 0.05, z1 - 0.06], [x0, h0 + rh - 0.08, z1 - 0.06]]));
    };
    if (style === 0) roofG.push(shed(W + 2 * over, 0));
    else if (style === 1) gableRoof(W, 0, 0, front, top + 0.3);
    else if (style === 2) { roofG.push(shed(W + 2 * over, 0)); gableRoof(Math.min(2.8, W - 1), F.door.u - cu, D * 0.35, front + 0.15, top + 0.3 + rise * 0.15); }
    else { roofG.push(shed(W + 2 * over, 0)); for (const sd of [-1, 1]) { const g = plate(Math.hypot(1.1, rise), 0.12, front * 0.98); g.rotateZ(-sd * Math.atan2(rise, 1.1)); g.translate(sd * (W / 2 + over - 0.5), top + 0.3 + rise / 2, front / 2); roofG.push(g); } }
    const place = (g) => { if (b.front < 0) g.rotateY(Math.PI); g.translate(cu, 0, b.front * (b.d / 2)); g.rotateY(b.rot); g.translate(b.x, 0, b.z); return g; };
    for (const g of roofG) houseRoof[b.tint % 2].push(shaded(place(g.index ? g.toNonIndexed() : g), roofShade));
    for (const g of whiteG) porchGeo.push(place(g.index ? g.toNonIndexed() : g));
    for (const g of floorG) porchFloor.push(place(g.index ? g.toNonIndexed() : g));
    for (const g of stoneG) porchStone.push(place(g.index ? g.toNonIndexed() : g));
    return { u: cu, w: W };
  }

  /* houses: siding in five soft colors, a gable roof, a front door, some garages and chimneys, a path to the sidewalk, a yard tree */
  const HOUSE = ["#f1ece1", "#c9d8e2", "#ecd9ae", "#cfdec6", "#e3cbc6"], hTex = houseTex(61);
  const houseWall = HOUSE.map(() => []), houseRoof = [[], []], porchGeo = [], doorGeo = [], garageGeo = [], pathGeo = [], chimneyGeo = [], driveGeo = [], winLit = [], winDark = [];
  const wr = rng(97);   /* its own random numbers, so which windows glow never changes the rest of the town */
  /* a window on a side wall: side +1 is the house's local +x end, -1 the other */
  const sidePlane = (u, y, side, b) => { const g = new THREE.PlaneGeometry(WIN.w, WIN.h); g.rotateY(side * Math.PI / 2); g.translate(side * (b.w / 2 + 0.05), y, u); g.rotateY(b.rot); g.translate(b.x, 0, b.z); return g; };
  for (const b of houses) {
    const at = localAt(b), c = Math.cos(b.rot), sn = Math.sin(b.rot);
    houseWall[b.tint].push(shaded(box(b.w, b.h, b.d, b.x, 0, b.z, b.rot, 3.8, "walls", 12), NEW && shade(vr, { light: [0.9, 1.05], warm: 0.05 })));
    const roofShade = NEW && shade(vr, { light: [0.7, 1.3], warm: 0.14, sat: 0.15 });   /* the porch roof gets the same shade */
    houseRoof[b.tint % 2].push(shaded(gable(b.w, b.d, 2.2 + b.d * 0.09).rotateY(b.rot).translate(b.x, b.h, b.z), roofShade));
    /* doors, windows and the driveway from one plan, so no window sits behind a door (owner 2026-12-24) */
    const F = houseFront(b.w, b.h, r() < 0.55);
    doorGeo.push(facePlane(F.door.w, F.door.h, F.door.u, F.door.h / 2, b));
    const porch = NEW ? frontPorch(b, F, roofShade) : null;
    const lit = (g) => (wr() < 0.45 ? winLit : winDark).push(g);
    for (const w of F.windows) lit(facePlane(WIN.w, WIN.h, w.u, w.y, b, 0.05));
    for (const w of wallWindows(b.w, b.h)) lit(facePlane(WIN.w, WIN.h, w.u, w.y, { ...b, front: -b.front }, 0.05));
    for (const side of [1, -1]) for (const w of wallWindows(b.d, b.h)) lit(sidePlane(w.u, w.y, side, b));
    const len = b.set + 0.6;
    if (F.garage) {
      garageGeo.push(facePlane(F.garage.w, F.garage.h, F.garage.u, F.garage.h / 2, b));
      const [dx, dz] = at(F.driveway.u, b.front * (b.d / 2 + len / 2));
      driveGeo.push(flatRect(dx, dz, sn * b.front, c * b.front, len, F.driveway.w, 0.11));
    }
    const [px, pz] = at(F.door.u, b.front * (b.d / 2 + len / 2));
    pathGeo.push(flatRect(px, pz, sn * b.front, c * b.front, len, 1.6, 0.1));
    if (NEW) {
      /* shrubs along the front wall, clear of the door and the garage (lawns stay mowed: no tufts) */
      const clear = (u, half) => Math.abs(u - F.door.u) > F.door.w / 2 + half + 0.5 && (!F.garage || Math.abs(u - F.garage.u) > F.garage.w / 2 + half + 0.4) && (!porch || Math.abs(u - porch.u) > porch.w / 2 + half + 0.3);
      for (let u = -b.w / 2 + 1; u < b.w / 2 - 0.8; u += 1.5 + pr() * 1.2) if (clear(u, 0.7) && pr() < 0.8) { const [x, z] = at(u, b.front * (b.d / 2 + 0.85)); bushAt.push({ x, z, s: 0.75 + pr() * 0.35, rot: pr() * 6.28 }); }
      /* a white picket fence along some front lot lines, open for the path and the driveway */
      const offDrive = (u, half) => !F.driveway || Math.abs(u - F.driveway.u) > F.driveway.w / 2 + half + 0.2;
      if (dr() < 0.4) for (let u = -b.w / 2 - 1; u <= b.w / 2 + 1.01; u += 2) {
        if (Math.abs(u - F.door.u) < 1.9 || !offDrive(u, 1)) continue;
        const [x, z] = at(u, b.front * (b.d / 2 + len - 0.3)); propAt.fencePanel.push({ x, z, rot: b.rot });
      }
      /* flowers along both sides of some front paths */
      if (dr() < 0.45) for (const side of [-1, 1]) {
        const u = F.door.u + side * 1.15; if (!offDrive(u, 0.4)) continue;
        for (let v = 1.9; v < len - 0.6; v += 0.75) { const [x, z] = at(u, b.front * (b.d / 2 + v)); propAt.flowerClump.push({ x, z, s: 0.55 + dr() * 0.25, rot: dr() * 6.28 }); }
      }
    }
    /* the yard tree stands on the lawn, never on the driveway */
    if (r() < 0.6) { const right = r() < 0.5 && !F.garage; const [tx, tz] = at(b.w * 0.36 * (right ? 1 : -1), b.front * (b.d / 2 + b.set * 0.55)); trees.push({ x: tx, z: tz, s: 0.75 + r() * 0.4 }); }
    if (r() < 0.5) { const [hx, hz] = at(b.w * 0.25, -b.front * b.d * 0.12); chimneyGeo.push(box(0.9, 3, 0.9, hx, b.h + 0.8, hz, b.rot, 4)); }
  }
  /* the Far Bank hill's height under (x, z) (defined early so houses on its slope can sit on it) */
  const hillRoads = town.roads.filter((rd) => rd.hill).map((rd) => graph.edges.get(rd.id + ":f"));
  const hillFlats = venues.filter((v) => v.y > 0.5);
  let hillY = () => 0;   /* the ground's height under (x, z): 0 except on the hill (trees use it) */
  const hillAt = (x, z) => {
      if (!hillRoads.length) return 0;
      if (inWater(town, x, z, 3)) return 0;
      let h = 0;
      /* level ground under a restaurant and its lot up on the hill, easing down over 50 m */
      for (const v of hillFlats) {
        const R = { x0: Math.min(v.lot.x0, v.building.x - v.building.w / 2) - 4, x1: Math.max(v.lot.x1, v.building.x + v.building.w / 2) + 4,
          z0: Math.min(v.lot.z0, v.building.z - v.building.d / 2) - 4, z1: Math.max(v.lot.z1, v.building.z + v.building.d / 2) + 4 };
        const d = Math.hypot(Math.max(R.x0 - x, 0, x - R.x1), Math.max(R.z0 - z, 0, z - R.z1)), k = Math.max(0, 1 - d / 50);
        h = Math.max(h, v.y * k * k * (3 - 2 * k));
      }
      for (const e of hillRoads) {
        const a = e.pts[0], b = e.pts[e.pts.length - 1], dx = b[0] - a[0], dz = b[2] - a[2];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t), edge = HALF.street + extraHalf(e, t * e.length) + 3;
        const k = d <= edge ? 1 : Math.max(0, 1 - (d - edge) / 80), top = a[1] + (b[1] - a[1]) * t;
        h = Math.max(h, top * k * k * (3 - 2 * k));
      }
      return h;
    };
  /* lake houses along Far Bank Road, facing the river (owner 2026-12-26): white, black roofs, blue or black shutters, a wooden pier out from the bank and a boat tied up at some of them */
  /* a flat slab between two points (it slopes if they differ in height) */
  const slab = (A, B, w, t) => {
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], h = Math.hypot(dx, dz) || 0.01, g = new THREE.BoxGeometry(w, t, Math.hypot(h, dy));
    g.rotateX(-Math.atan2(dy, h)); g.rotateY(Math.atan2(dx, dz)); g.translate((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - t / 2, (A[2] + B[2]) / 2); return g;
  };
  const lakeWall = [], lakeRoof = [], shutter = [[], []], pierDeck = [], pierPost = [], boatHull = [], boatTop = [], boatSeat = [], boatBand = [];
  const riverW = (town.water || []).find((w) => w.id === "river"), farBank = town.roads.find((rd) => rd.id === "far-bank");
  if (riverW && farBank) {
    const made = [], ZS = farBank.pts.map((q) => q[1]), zTop = Math.max(...ZS) - 18, zEnd = Math.min(...ZS) + 10;
    for (let k = 0, z = zTop; z > zEnd; k++, z -= 25 + (k % 2) * 4) {
      const S = { x: riverW.x2, z, nx: 1, nz: 0 }, hw = 10 + (k % 3), hd = 8, hh = 5.6 + (k % 2) * 2.6, set = 9;
      const b = { x: S.x + S.nx * (set + hd / 2), z: S.z, w: hw, d: hd, h: hh, rot: Math.atan2(-S.nx, -S.nz), front: 1 };
      const near = nearestEdge(graph, b.x, b.z);
      if (near && near.dist < halfOf(near.edge) + SIDEWALK + hd) continue;
      if (blockers.some((q) => Math.abs(q.x - b.x) < q.w / 2 + hw / 2 + 3 && Math.abs(q.z - b.z) < q.d / 2 + hw / 2 + 3)) continue;
      /* the ground slopes up toward the road: the floor sits at its highest corner, the walls go down to the lowest */
      const at0 = localAt(b), cornerY = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const [x, z2] = at0(u * hw / 2, v * hd / 2); return hillAt(x, z2); });
      b.base = Math.max(...cornerY); b.low = Math.min(...cornerY) - 0.3;
      made.push(b);
      const at = localAt(b);
      const base = b.base;
      lakeWall.push(box(hw, hh + base - b.low, hd, b.x, b.low, b.z, b.rot, 3.8, "walls", 12));
      lakeRoof.push(gable(hw, hd, 2.4 + hd * 0.12).rotateY(b.rot).translate(b.x, base + hh, b.z));
      /* windows on the water side and the back, each with a pair of shutters; a glass door onto the water */
      const blue = k % 2 === 0, floors = hh > 7 ? [1.7, 4.3] : [1.7];
      doorGeo.push(facePlane(1.6, 2.3, 0, base + 1.15, b));
      for (const face of [1, -1]) for (const y of floors) for (const u of [-hw / 2 + 1.8, -hw / 4 + 0.3, hw / 4 - 0.3, hw / 2 - 1.8]) {
        if (face === 1 && y < 3 && Math.abs(u) < 1.6) continue;
        const bb = { ...b, front: face };
        (wr() < 0.45 ? winLit : winDark).push(facePlane(WIN.w, WIN.h, u, base + y, bb, 0.05));
        for (const sd of [-1, 1]) { const [sx, sz] = at(u + sd * (WIN.w / 2 + 0.3), face * (hd / 2 + 0.06)); shutter[blue ? 0 : 1].push(box(0.5, WIN.h + 0.1, 0.07, sx, base + y - WIN.h / 2 - 0.05, sz, b.rot, 4)); }
      }
      /* the pier: a deck on posts from the bank out over the water */
      const PL = 13, sx0 = S.x + S.nx * 1.5, sz0 = S.z + S.nz * 1.5, mx = sx0 - S.nx * PL / 2, mz = sz0 - S.nz * PL / 2;
      pierDeck.push(box(2.2, 0.22, PL + 1.5, mx, 0.5, mz, b.rot, 4));
      for (let v = -PL / 2; v <= PL / 2 + 0.01; v += 3.2) for (const u of [-1, 1]) { const [px, pz] = [mx - S.nx * v + Math.cos(b.rot) * u, mz - S.nz * v - Math.sin(b.rot) * u]; pierPost.push(box(0.22, 1.5, 0.22, px, -0.6, pz, b.rot, 4)); }
      /* a boardwalk from the water-side door down to the pier */
      { const [ax, az] = at(0, hd / 2), [bx0, bz0] = [sx0, sz0]; pierDeck.push(slab([ax, base + 0.1, az], [bx0, 0.6, bz0], 1.5, 0.16)); }
      /* a driveway up the slope to Far Bank Road */
      { const [ax, az] = at(0, -hd / 2), rn = nearestEdge(graph, ax, az); if (rn) { const hwR = halfOf(rn.edge) - 0.3, ux = (ax - rn.point[0]) / (rn.dist || 1), uz = (az - rn.point[2]) / (rn.dist || 1); const ex = rn.point[0] + ux * hwR, ez = rn.point[2] + uz * hwR, N = Math.max(2, Math.ceil(Math.hypot(ex - ax, ez - az) / 3));
        /* in short pieces that follow the hill, so it never sinks into the grass */
        const ptAt = (i) => { const t = i / N, x = ax + (ex - ax) * t, z = az + (ez - az) * t; return [x, i === 0 ? base + 0.05 : i === N ? rn.point[1] + 0.05 : Math.max(hillAt(x, z), base * (1 - t) + rn.point[1] * t - 0.6) + 0.1, z]; };
        for (let i = 0; i < N; i++) driveGeo.push(slab(ptAt(i), ptAt(i + 1), 3.2, 0.14)); } }
      /* some piers have a boat tied up alongside */
      if (k % 3 !== 1) {
        const side = k % 2 ? 1 : -1, bx = mx - S.nx * 2 + Math.cos(b.rot) * side * 2.6, bz = mz - S.nz * 2 - Math.sin(b.rot) * side * 2.6;
        const hull = new THREE.Shape(); hull.moveTo(-0.95, -2.6); hull.lineTo(0.95, -2.6); hull.lineTo(1.05, 1.2); hull.quadraticCurveTo(0.9, 2.6, 0, 3.2); hull.quadraticCurveTo(-0.9, 2.6, -1.05, 1.2); hull.closePath();
        const hg = new THREE.ExtrudeGeometry(hull, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2, curveSegments: 8 });
        hg.rotateX(-Math.PI / 2); hg.rotateY(Math.PI); hg.translate(0, -0.25, 0); hg.rotateY(b.rot); hg.translate(bx, 0, bz); boatHull.push(hg);   /* bow toward the open water */
        const band = new THREE.ExtrudeGeometry(hull, { depth: 0.16, bevelEnabled: false, curveSegments: 8 });
        band.scale(1.1, 1.04, 1); band.rotateX(-Math.PI / 2); band.rotateY(Math.PI); band.translate(0, 0.38, 0); band.rotateY(b.rot); band.translate(bx, 0, bz); boatBand.push(band);
        const [cx2, cz2] = [bx, bz];
        const top = new THREE.BoxGeometry(1.6, 0.12, 3.4); top.translate(0, 0.72, -0.4); top.rotateY(b.rot); top.translate(cx2, 0, cz2); boatTop.push(top);
        const seat = new THREE.BoxGeometry(1.5, 0.45, 0.5); seat.translate(0, 0.98, -0.2); seat.rotateY(b.rot); seat.translate(cx2, 0, cz2); boatSeat.push(seat);
      }
      /* no trees, lamps or bushes inside the house, on the pier or on the path down to it */
      for (let i = trees.length - 1; i >= 0; i--) { const t = trees[i]; if (Math.hypot(t.x - b.x, t.z - b.z) < Math.max(hw, hd) / 2 + 3.5 || Math.hypot(t.x - S.x, t.z - S.z) < 6) trees.splice(i, 1); }
      blockers.push({ x: b.x, z: b.z, w: hw, d: hd, rot: b.rot });
    }
  }
  if (lakeWall.length) {
    add(lakeWall, new THREE.MeshStandardMaterial({ color: "#fbfaf6", map: hTex.map, roughness: 0.85 }));
    add(lakeRoof, new THREE.MeshStandardMaterial({ color: "#232428", map: T.roof, roughness: 0.85, side: THREE.DoubleSide }));   /* black roofs (owner 2026-12-26) */
    add(shutter[0], new THREE.MeshStandardMaterial({ color: "#1f4f86", roughness: 0.6 }), false);
    add(shutter[1], new THREE.MeshStandardMaterial({ color: "#16181c", roughness: 0.6 }), false);
    add(pierDeck, new THREE.MeshStandardMaterial({ map: deckTex(), roughness: 0.9 }));
    add(pierPost, new THREE.MeshStandardMaterial({ color: "#5b4636", roughness: 0.95 }), false);
    add(boatHull, new THREE.MeshStandardMaterial({ color: "#f4f4f0", roughness: 0.4 }));
    add(boatTop, new THREE.MeshStandardMaterial({ color: "#c9b28a", roughness: 0.8 }), false);
    add(boatBand, new THREE.MeshStandardMaterial({ color: "#1d3557", roughness: 0.5 }), false);
    add(boatSeat, new THREE.MeshStandardMaterial({ color: "#1273B0", roughness: 0.6 }), false);
  }
  HOUSE.forEach((col, i) => { const m = new THREE.MeshStandardMaterial({ color: col, map: hTex.map, emissiveMap: hTex.emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.4, roughness: 0.85 }); if (NEW) m.vertexColors = true; windowMats.push(m); add(houseWall[i], walls(m)); });
  ["#4b525c", "#6e4a3e"].forEach((col, i) => add(houseRoof[i], new THREE.MeshStandardMaterial({ color: col, map: T.roof, roughness: 0.9, side: THREE.DoubleSide, vertexColors: NEW })));
  if (porchGeo.length) add(porchGeo, new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.6, side: THREE.DoubleSide }));
  if (porchFloor.length) add(porchFloor, new THREE.MeshStandardMaterial({ color: "#b9b2a6", map: T.conc, roughness: 0.85 }));
  if (porchStone.length) add(porchStone, new THREE.MeshStandardMaterial({ color: "#c4c0b8", map: T.conc, roughness: 0.95 }));
  const T2 = { rib: ribTex(), door: doorTex(), civic: civicTex() };
  add(doorGeo, new THREE.MeshStandardMaterial({ color: "#2f4a66", roughness: 0.6 }), false, { detail: true });
  add(garageGeo, new THREE.MeshStandardMaterial({ map: T2.door, roughness: 0.6 }), false, { detail: true });
  add(pathGeo, M.plaza, false);
  add(driveGeo, new THREE.MeshStandardMaterial({ map: T.conc, color: "#b9b6ae", roughness: 0.9 }), false);
  const wTex = houseWindowTex();
  add(winDark, new THREE.MeshStandardMaterial({ map: wTex.map, roughness: 0.35, metalness: 0.1 }), false);
  const winLitMat = new THREE.MeshStandardMaterial({ map: wTex.map, emissiveMap: wTex.emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.4, roughness: 0.35, metalness: 0.1 });
  windowMats.push(winLitMat); add(winLit, winLitMat, false);
  add(chimneyGeo, new THREE.MeshStandardMaterial({ color: "#8a4a36", roughness: 0.9 }), true, { detail: true });

  /* warehouses: ribbed metal in harbor colors, roll-up doors on the street side */
  const SHED = ["#9fb0c0", "#c2b49c", "#a9bca5", "#d0cbc2", "#8d9db2"], shedWall = SHED.map(() => []), rollGeo = [], shedTrim = [];
  for (const b of sheds) {
    shedWall[b.tint].push(box(b.w, b.h, b.d, b.x, 0, b.z, b.rot, 8, "walls", 4));
    roofs.push(box(b.w, b.h, b.d, b.x, 0, b.z, b.rot, 8, "top"));
    shedTrim.push(box(b.w + 0.4, 0.5, b.d + 0.4, b.x, b.h - 0.3, b.z, b.rot, 4));
    for (let u = -b.w / 2 + 6; u < b.w / 2 - 4; u += 11) rollGeo.push(facePlane(5, 5, u, 2.5, b));
  }
  /* a business sign over the doors of every warehouse (owner 2026-12-26: "add signage"): one atlas of made-up harbor
     businesses, so all the signs together are a single draw */
  {
    const BIZ = [["Kalico Freight", "#0c2a4e", "#ffffff"], ["Harbor Supply Co.", "#1273B0", "#ffffff"], ["Anchor Storage", "#F2B705", "#0c2a4e"],
      ["Dockside Lumber", "#2f5d50", "#ffffff"], ["Lighthouse Marine", "#ffffff", "#0c2a4e"], ["Riverside Movers", "#0c2a4e", "#F2B705"],
      ["Ribbon Shipping", "#1273B0", "#ffffff"], ["Pier Nine Fish Co.", "#ffffff", "#1273B0"], ["Tugboat Parts", "#F2B705", "#0c2a4e"],
      ["Blue Crate Storage", "#0c2a4e", "#ffffff"], ["Bay Ice House", "#4FB8F0", "#0c2a4e"], ["Kelab Town Printing", "#2f5d50", "#ffffff"]];
    const RH = 128, CW = 1024, c = canvas(CW, RH * BIZ.length), g = c.getContext("2d"), rects = [];
    BIZ.forEach(([text, bg, fg], i) => {
      let fs = RH * 0.6; g.font = `800 ${fs}px system-ui, sans-serif`;
      let w = g.measureText(text).width + RH * 0.9; if (w > CW) { fs *= CW / w; w = CW; g.font = `800 ${fs}px system-ui, sans-serif`; }
      const x0 = (CW - w) / 2, y0 = i * RH;
      g.fillStyle = bg; g.fillRect(x0, y0, w, RH);
      g.strokeStyle = fg; g.globalAlpha = 0.55; g.lineWidth = RH * 0.04; g.strokeRect(x0 + RH * 0.08, y0 + RH * 0.08, w - RH * 0.16, RH - RH * 0.16); g.globalAlpha = 1;
      g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, CW / 2, y0 + RH * 0.54);
      rects.push({ u0: x0 / CW, u1: (x0 + w) / CW, v0: 1 - (y0 + RH) / (RH * BIZ.length), v1: 1 - y0 / (RH * BIZ.length), aspect: w / RH });
    });
    const at = tex(c); at.wrapS = at.wrapT = THREE.ClampToEdgeWrapping; at.anisotropy = 4;
    const bizGeo = [];
    sheds.forEach((b, i) => {
      const R = rects[i % rects.length], hgt = Math.min(1.9, b.h - 6.2); if (hgt < 0.9) return;
      const wid = Math.min(hgt * R.aspect, b.w * 0.8), hh = wid / R.aspect;
      const sg = facePlane(wid, hh, 0, Math.min(b.h - 0.9 - hh / 2, 5.6 + hh / 2 + 0.3), b, 0.08), uv = sg.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, R.u0 + uv.getX(k) * (R.u1 - R.u0), R.v0 + uv.getY(k) * (R.v1 - R.v0));
      bizGeo.push(sg);
    });
    if (bizGeo.length) add(bizGeo, new THREE.MeshBasicMaterial({ map: at, toneMapped: false }), false);
  }
  SHED.forEach((col, i) => add(shedWall[i], walls(new THREE.MeshStandardMaterial({ color: col, map: T2.rib, roughness: 0.55, metalness: 0.35 }))));
  add(rollGeo, new THREE.MeshStandardMaterial({ map: T2.door, roughness: 0.6 }), false, { detail: true });
  add(shedTrim, new THREE.MeshStandardMaterial({ color: "#6d7680", roughness: 0.6 }));

  /* landmark buildings, each with its name in big letters over the door */
  /* the Gas & Charge logo (owner 2026-12-27): a blue badge, a white fuel drop with a yellow charge bolt through it,
     drawn here in code; on the canopy at each corner and over the shop door */
  const stationLogo = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#1273B0"; g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(128, 34);
    g.bezierCurveTo(150, 74, 192, 118, 192, 156); g.bezierCurveTo(192, 194, 163, 222, 128, 222);
    g.bezierCurveTo(93, 222, 64, 194, 64, 156); g.bezierCurveTo(64, 118, 106, 74, 128, 34); g.fill();
    g.fillStyle = "#F2B705"; g.strokeStyle = "#0b3d66"; g.lineWidth = 5; g.lineJoin = "round"; g.beginPath();
    g.moveTo(140, 92); g.lineTo(100, 162); g.lineTo(126, 162); g.lineTo(114, 206); g.lineTo(158, 132); g.lineTo(131, 132); g.lineTo(146, 92); g.closePath(); g.fill(); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.5, toneMapped: false });
  })();
  /* the pumps' power cells: a stack of glowing green bars on each lane side of every pump (owner 2026-12-27) */
  const cellMat = new THREE.MeshStandardMaterial({ color: "#0fa844", emissive: new THREE.Color("#0bd84e"), emissiveIntensity: 1.1, roughness: 0.3 });
  /* a soft halo round each stack of cells, stronger at night */
  M.pumpHalo = new THREE.MeshBasicMaterial({ color: "#2bff77", transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const cellGeo = [], haloGeo = [], logoGeo = [], shopGlass = [], shopFrame = [], shopEntry = [];
  const pumpMat = new THREE.MeshStandardMaterial({ color: "#1273B0", roughness: 0.45 });
  const shopGlassMat = new THREE.MeshStandardMaterial({ color: "#2a3d4f", roughness: 0.08, metalness: 0.5, emissive: new THREE.Color("#ffd7a0"), emissiveIntensity: 0 });
  M.shopGlass = shopGlassMat;
  const logoAt = (size, x, y, z, f) => { const g = new THREE.PlaneGeometry(size, size); if (f < 0) g.rotateY(Math.PI); logoGeo.push(g.translate(x, y, z)); };
  const signMat = (text, bg, fg) => { const st = signTex(text, bg, fg); return { mat: new THREE.MeshBasicMaterial({ map: st.tex, toneMapped: false }), aspect: st.aspect }; };
  /* a friend's home (the party story): the house nearest its corner gets a mailbox with the family name and a bunch of
     party balloons tied to it, so you can tell which house it is when you pull up */
  for (const lm of town.landmarks || []) {
    if (!lm.home) continue;
    const n = graph.nodes.get(lm.node); if (!n) continue;
    let best = null, bd = 70;
    for (const h of houses) { const d = Math.hypot(h.x - n.x, h.z - n.z); if (d < bd) { bd = d; best = h; } }
    if (!best) continue;
    const at = localAt(best), out = best.front * (best.d / 2 + best.set - 0.9), [mx, mz] = at(-best.w / 2 + 1.2, out), rot = best.rot;
    const wood = new THREE.MeshStandardMaterial({ color: "#f4f4f0", roughness: 0.7 }), boxMat = new THREE.MeshStandardMaterial({ color: "#14223a", roughness: 0.45, metalness: 0.3 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.12), wood); post.position.set(mx, 0.52, mz);
    const mbox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.55), boxMat); mbox.position.set(mx, 1.18, mz); mbox.rotation.y = rot;
    const name = lm.name.replace(/'s House$/, ""), plate = signMat(name, "#ffffff", "#0c2a4e");
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.34 * plate.aspect, 0.34), plate.mat);
    pl.position.set(mx, 0.78, mz); pl.rotation.y = rot + (best.front > 0 ? 0 : Math.PI);
    pl.position.x += Math.sin(pl.rotation.y) * 0.08; pl.position.z += Math.cos(pl.rotation.y) * 0.08;
    scene.add(post, mbox, pl);
    const cols = ["#1273B0", "#F2B705", "#4FB8F0", "#ffffff", "#1273B0"], strings = [];
    cols.forEach((c, i) => {
      const a = (i / cols.length) * Math.PI * 2, bx = mx + Math.cos(a) * 0.45, bz = mz + Math.sin(a) * 0.45, by = 2.6 + (i % 2) * 0.35;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12).scale(1, 1.18, 1), new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.05 }));
      ball.position.set(bx, by, bz); ball.castShadow = true; scene.add(ball);
      strings.push(mx, 1.33, mz, bx, by - 0.38, bz);
    });
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(strings, 3));
    scene.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: "#d8d8d8" })));
  }
  const stoneMat = walls(new THREE.MeshStandardMaterial({ color: "#d8d2c4", roughness: 0.8 })), stoneGeo = [], lmRoof = [], darkGeo = [], flagGeo = [], poleGeo = [], lmDoors = [];
  let lighthouseAt = null;
  for (const b of landmarkLots) {
    const S = b.spec, f = -b.sz, fb = { ...b, front: f, rot: 0 }, sign = signMat(b.lm.name);
    if (S.kind === "station") {
      /* Gas & Charge: a driveway from the street, a canopy on posts over four pump islands (two yellow fuel pumps,
         two blue chargers) with lanes between them, and a small shop at the back */
      const L = b.layout, cy = S.h, cz = L.canopyZ;
      const ap = L.apron, apron = new THREE.PlaneGeometry(ap.x1 - ap.x0, ap.z1 - ap.z0 + 0.6).rotateX(-Math.PI / 2).translate((ap.x0 + ap.x1) / 2, 0.17, (ap.z0 + ap.z1) / 2);
      add([apron], new THREE.MeshStandardMaterial({ color: "#5d6166", roughness: 0.92 }), false);
      stoneGeo.push(box(S.w, 0.9, 12, b.x, cy, cz, 0, 4));
      const pumps = [], chargers = [];
      for (const isl of L.islands) {
        const list = isl.kind === "fuel" ? pumps : chargers;
        stoneGeo.push(box(1.6, 0.2, 3.6, isl.x, 0.1, cz, 0, 2));
        list.push(box(1.0, 1.9, 0.7, isl.x, 0.3, cz, 0, 2));
        for (const sd of [-1, 1]) {
          for (let i = 0; i < 4; i++) cellGeo.push(box(0.04, 0.2, 0.42, isl.x + sd * 0.515, 0.62 + i * 0.3, cz, 0, 1));
          haloGeo.push(box(0.12, 1.3, 0.62, isl.x + sd * 0.53, 0.5, cz, 0, 1));
        }
        for (const uz of [-1.45, 1.45]) stoneGeo.push(new THREE.CylinderGeometry(0.22, 0.22, cy, 10).translate(isl.x, cy / 2, cz + uz));
      }
      /* every pump the same blue, so the green power cells read the same on all of them (owner 2026-12-27) */
      add([...pumps, ...chargers], pumpMat, true, { detail: true });
      const shopZ = b.z - f * (S.d / 2 - 4);
      add([box(S.w * 0.55, 4.2, 6, b.x, 0, shopZ, 0, 4)], new THREE.MeshStandardMaterial({ color: "#e3e8ea", map: T2.civic, roughness: 0.8 }));
      /* the shop front (owner 2026-12-27): big windows either side, white frames, and a navy entry that steps out with
         glass double doors, a white canopy over them and the logo on top, so the way in is plain to see */
      const fz = shopZ + f * 3, half = S.w * 0.275, pane = (w, h, x, y, z) => { const g = new THREE.PlaneGeometry(w, h); if (f < 0) g.rotateY(Math.PI); return g.translate(x, y, z); };
      for (const sd of [-1, 1]) {
        const x0 = 2.3, x1 = half - 0.7, wx = b.x + sd * (x0 + x1) / 2, ww = x1 - x0;
        shopGlass.push(pane(ww, 1.9, wx, 1.65, fz + f * 0.03));
        shopFrame.push(box(ww + 0.3, 0.16, 0.14, wx, 0.55, fz, 0, 1), box(ww + 0.3, 0.16, 0.14, wx, 2.6, fz, 0, 1));
        for (const k of [-0.5, 0, 0.5]) shopFrame.push(box(0.12, 2.1, 0.12, wx + k * ww, 0.6, fz, 0, 1));
      }
      shopEntry.push(box(3.6, 3.9, 1.0, b.x, 0, fz + f * 0.5, 0, 1));
      shopGlass.push(pane(2.3, 2.4, b.x, 1.25, fz + f * 1.02));
      shopFrame.push(box(0.1, 2.45, 0.06, b.x, 0.05, fz + f * 1.02, 0, 1), box(2.5, 0.12, 0.08, b.x, 2.45, fz + f * 1.02, 0, 1));
      for (const sd of [-1, 1]) shopFrame.push(box(0.1, 2.5, 0.08, b.x + sd * 1.2, 0, fz + f * 1.02, 0, 1), box(0.05, 0.5, 0.08, b.x + sd * 0.28, 1.0, fz + f * 1.06, 0, 1));
      shopFrame.push(box(3.4, 0.16, 1.4, b.x, 2.75, fz + f * 1.6, 0, 1));
      stoneGeo.push(box(3.0, 0.06, 1.6, b.x, 0, fz + f * 1.75, 0, 1));
      logoAt(1.0, b.x, 3.3, fz + f * 1.03, f);
      const sw = Math.min(S.w * 0.7, 0.75 * sign.aspect), sg = new THREE.PlaneGeometry(sw, sw / sign.aspect);
      if (f < 0) sg.rotateY(Math.PI); sg.translate(b.x, cy + 0.45, cz + f * 6.05); add([sg], sign.mat, false);
      for (const sd of [-1, 1]) { logoAt(0.86, b.x + sd * (S.w / 2 - 0.75), cy + 0.45, cz + f * 6.05, f); logoAt(0.86, b.x + sd * (S.w / 2 - 0.75), cy + 0.45, cz - f * 6.05, -f); }
      continue;
    }
    if (S.kind === "gate") {
      for (const u of [-S.w / 2, S.w / 2]) stoneGeo.push(box(1.8, S.h, 1.8, b.x + u, 0, b.z, 0, 4));
      stoneGeo.push(box(S.w + 1.8, 1.4, 1.4, b.x, S.h - 1.2, b.z, 0, 4));
      const sw = Math.min(S.w - 2, 1.1 * sign.aspect), g1 = new THREE.PlaneGeometry(sw, sw / sign.aspect), g2 = g1.clone().rotateY(Math.PI);
      add([g1.translate(b.x, S.h - 0.5, b.z + 0.72), g2.translate(b.x, S.h - 0.5, b.z - 0.72)], sign.mat, false);
      continue;
    }
    const wallMat = new THREE.MeshStandardMaterial({ color: S.color, map: T2.civic, roughness: 0.8 });
    add([box(S.w, S.h, S.d, b.x, 0, b.z, 0, 5, "walls", 8)], wallMat);
    lmRoof.push(box(S.w, S.h, S.d, b.x, 0, b.z, 0, 5, "top"));
    stoneGeo.push(box(S.w + 0.8, 0.8, S.d + 0.8, b.x, S.h - 0.4, b.z, 0, 4));
    const fz = b.z + f * (S.d / 2);
    let signY = S.h - 1.4, signZ = fz + f * 0.08, signW = Math.min(S.w * 0.8, 1.6 * sign.aspect);
    if (S.cols) {
      /* a porch with columns and a roof over it; the name goes on the porch roof */
      stoneGeo.push(box(S.w * 0.72, 0.6, 5, b.x, 0, fz + f * 2.5, 0, 4));
      stoneGeo.push(box(S.w * 0.74, 1.6, 5.4, b.x, S.h - 2.2, fz + f * 2.7, 0, 4));
      for (let i = 0; i < 6; i++) { const cg = new THREE.CylinderGeometry(0.45, 0.55, S.h - 2.8, 12); cg.translate(b.x - S.w * 0.33 + (i * S.w * 0.66) / 5, (S.h - 2.8) / 2 + 0.6, fz + f * 4.6); stoneGeo.push(cg); }
      signY = S.h - 1.4; signZ = fz + f * 5.45; signW = Math.min(S.w * 0.66, 1.3 * sign.aspect);
      lmDoors.push(facePlane(3, 4, 0, 2.6, { ...fb, x: b.x, z: b.z }));
    } else if (S.kind === "fire") {
      for (const u of [-S.w * 0.22, S.w * 0.22]) lmDoors.push(facePlane(5.5, 5.5, u, 2.75, fb, 0.05));
      signY = S.h - 1.3;
    } else {
      lmDoors.push(facePlane(2.6, 3, -S.w * 0.2, 1.5, fb));
      /* the shop awning */
      const ag = new THREE.PlaneGeometry(S.w * 0.92, 2.4); ag.rotateX(-Math.PI / 2); ag.rotateX(0.36); if (f < 0) ag.rotateY(Math.PI);
      ag.translate(b.x, 4.2, fz + f * 1.1);
      add([ag], new THREE.MeshStandardMaterial({ map: awningTex(S.awning), roughness: 0.85, side: THREE.DoubleSide }));
      signY = S.h - 1.1; signW = Math.min(S.w * 0.85, 1.3 * sign.aspect);
    }
    const sg = new THREE.PlaneGeometry(signW, signW / sign.aspect); if (f < 0) sg.rotateY(Math.PI); sg.translate(b.x, signY, signZ);
    add([sg], sign.mat, false);
    if (S.flag) {
      const px = b.x + S.w / 2 + 3, pz = fz + f * 4;
      const pg = new THREE.CylinderGeometry(0.1, 0.13, 12, 8); pg.translate(px, 6, pz); poleGeo.push(pg);
      const fl = new THREE.PlaneGeometry(3, 1.8); fl.translate(px + 1.6, 10.9, pz); flagGeo.push(fl);
    }
    if (S.lighthouse) lighthouseAt = { x: b.x + 24, z: 485 };
  }
  add(stoneGeo, stoneMat); add(lmRoof, M.roof);
  if (cellGeo.length) { add(cellGeo, cellMat, false); add(haloGeo, M.pumpHalo, false); }
  if (shopGlass.length) { add(shopGlass, shopGlassMat, false); add(shopFrame, new THREE.MeshStandardMaterial({ color: "#f4f6f8", roughness: 0.5 })); add(shopEntry, new THREE.MeshStandardMaterial({ color: "#1d3a5f", roughness: 0.6 })); }
  if (logoGeo.length) add(logoGeo, stationLogo, false);
  add(lmDoors, new THREE.MeshStandardMaterial({ map: T2.door, color: "#9aa6b2", roughness: 0.6 }), false);
  add(poleGeo, M.pole); add(flagGeo, new THREE.MeshStandardMaterial({ color: "#1273B0", roughness: 0.8, side: THREE.DoubleSide }), false);

  /* street-name signs on a post at busy corners, one blade per street, readable from both sides */
  const bladeGeo = new Map(), postGeo = [];
  for (const sg of signsFor(town, graph)) {
    const n = graph.nodes.get(sg.node);
    let spot = null;
    for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = n.x + sx * (HALF.street + 1.8), z = n.z + sz * (HALF.street + 1.8), near = nearestEdge(graph, x, z, 0, 0);
      if (near && near.dist > HALF.street + 0.8 && !underDeck(x, z, 2)) { spot = [x, z]; break; }
    }
    if (!spot) continue;
    const pg = new THREE.CylinderGeometry(0.07, 0.09, 4.1, 8); pg.translate(spot[0], 2.05, spot[1]); postGeo.push(pg);
    sg.names.slice(0, 2).forEach((name, i) => {
      const e = (graph.out.get(sg.node) || []).find((x) => x.name === name); if (!e) return;
      const dx = e.pts[1][0] - e.pts[0][0], dz = e.pts[1][2] - e.pts[0][2], l = Math.hypot(dx, dz) || 1, th = Math.atan2(-dz / l, dx / l);
      if (!bladeGeo.has(name)) bladeGeo.set(name, []);
      for (const flip of [0, Math.PI]) { const g = new THREE.PlaneGeometry(2.7, 0.48); g.rotateY(th + flip); g.translate(spot[0], 3.35 + i * 0.52, spot[1]); bladeGeo.get(name).push(g); }
    });
  }
  add(postGeo, M.pole, true, { detail: true });
  for (const [name, geos] of bladeGeo) { const st = signTex(name, "#1d6b45", "#ffffff", 64); add(geos, new THREE.MeshBasicMaterial({ map: st.tex, toneMapped: false, side: THREE.FrontSide }), false); }

  /* the Far Bank hill: a grassy ridge under each "hill" road, rising with it to its end (the Hilltop Lookout), rounded off
     past the top and falling to the plain over about 50 m on each side; never over water */
  /* the Far Bank hill */
  if (hillRoads.length) {
    const flats = hillFlats;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const e of hillRoads) for (const q of e.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
    for (const v of flats) { x0 = Math.min(x0, v.lot.x0); x1 = Math.max(x1, v.lot.x1); z0 = Math.min(z0, v.building.z - v.building.d / 2); z1 = Math.max(z1, v.lot.z1); }
    x0 -= 100; x1 += 100; z0 -= 100; z1 += 100;
    const hg = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 3), Math.ceil((z1 - z0) / 3));
    hg.rotateX(-Math.PI / 2); hg.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const hp = hg.attributes.position, huv = hg.attributes.uv;
    /* the same grass tiling as the ground (6000 m plane), so the hill's grass meets the plain's without a seam */
    for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), z = hp.getZ(i); hp.setY(i, hillAt(x, z) - 0.08); huv.setXY(i, (x + 3000) / 6000, (3000 - z) / 6000); }
    hg.computeVertexNormals();
    const hill = new THREE.Mesh(hg, M.grass); hill.receiveShadow = true; hill.castShadow = true; scene.add(hill);
    hillY = hillAt;
    /* a round paved turnaround at the top of each hill road (the lookout) */
    for (const e of hillRoads) {
      const top = e.pts[e.pts.length - 1], rad = HALF.street + extraHalf(e, e.length) + 2.5;
      const pad = new THREE.CircleGeometry(rad, 40).rotateX(-Math.PI / 2); pad.translate(top[0], top[1] + 0.02, top[2]); add([pad], M.plain, false);
    }
    /* a grove on the slopes, clear of the road */
    for (let i = 0; i < 140; i++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), h = hillAt(x, z), near = nearestEdge(graph, x, z);
      if (h < 1.5 || (near && near.dist < HALF.street + 9) || inWater(town, x, z, 6) || blockers.some((b) => Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(z - b.z) < b.d / 2 + 3)) continue;
      trees.push({ x, z, y: h - 0.3, s: 0.9 + r() * 0.8 });
    }
  }
  /* lookouts: a railing on the view side (the water, or for the hilltop the town), two benches and a coin telescope */
  {
    const rail = [], seat = [], scope = [];
    for (const lm of town.landmarks || []) {
      if (!lm.lookout) continue;
      const n = graph.nodes.get(lm.node), outs = graph.out.get(lm.node) || [], e = outs[0];
      const q0 = e.pts[0], q1 = e.pts[Math.min(4, e.pts.length - 1)];
      let tx = q1[0] - q0[0], tz = q1[2] - q0[2]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = tz, nz = -tx, dead = outs.length === 1, half = HALF.street + extraHalf(e, 0);
      const toTown = (sd) => Math.hypot(n.x + nx * sd * 30 - 300, n.z + nz * sd * 30);
      const side = inWater(town, n.x + nx * 30, n.z + nz * 30, 0) ? 1 : inWater(town, n.x - nx * 30, n.z - nz * 30, 0) ? -1 : toTown(1) < toTown(-1) ? 1 : -1;
      const ground = n.y < 0.05, y = ground ? 0.15 : n.y;
      /* ground lookouts: along the outer edge of the sidewalk; the hilltop (a dead end): across the end, past the turnaround */
      const out = ground ? half + SIDEWALK - 0.35 : half + 2.5;
      const P = (along, off) => [n.x + tx * along + nx * side * off, n.z + tz * along + nz * side * off];
      const rot = Math.atan2(tx, tz), span = dead ? half + 2 : 13;
      const railAt = (cx, cz, r, len) => {
        rail.push(box(0.08, 0.09, len, cx, y + 1.0, cz, r, 4), box(0.06, 0.06, len, cx, y + 0.55, cz, r, 4));
        const ux = Math.sin(r), uz = Math.cos(r);
        for (let k = -len / 2; k <= len / 2 + 0.01; k += 2) rail.push(box(0.1, 1.05, 0.1, cx + ux * k, y, cz + uz * k, r, 4));
      };
      { const [cx, cz] = P(dead ? 2 : 0, out); railAt(cx, cz, rot, dead ? 16 : span * 2); }
      /* benches facing the view and a telescope at the rail */
      for (const along of [-5, 5]) {
        const [bx, bz] = P(along * (dead ? 0.6 : 1) + (dead ? 2 : 0), out - 1.4);
        const br = rot + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
        seat.push(box(1.9, 0.08, 0.5, bx, y + 0.42, bz, br, 4), box(0.08, 0.42, 0.4, bx + Math.cos(br) * 0.85, y, bz - Math.sin(br) * 0.85, br, 4),
          box(0.08, 0.42, 0.4, bx - Math.cos(br) * 0.85, y, bz + Math.sin(br) * 0.85, br, 4));
      }
      const [sx, sz] = P(dead ? 2 : 0, out - 0.8);
      scope.push(box(0.16, 1.15, 0.16, sx, y, sz, rot, 4), box(0.34, 0.34, 0.8, sx, y + 1.15, sz, rot + Math.PI / 2, 4));
    }
    if (rail.length) {
      add(rail, new THREE.MeshStandardMaterial({ color: "#3c4650", roughness: 0.5, metalness: 0.6 }));
      add(seat, new THREE.MeshStandardMaterial({ color: "#4a525c", roughness: 0.6, metalness: 0.3 }));
      add(scope, new THREE.MeshStandardMaterial({ color: "#1273B0", roughness: 0.4, metalness: 0.4 }));
    }
  }
  /* each restaurant's look: the cafe in CCS navy and gold; "upscale" (Poschi Grill, owner 2026-12-26) in charcoal, black and brass */
  const RESTAURANT_LOOKS = {
    cafe: { wall: "#efe3cf", base: "#8d8a84", entry: "#0c2a4e", gold: "#d9a514", awning: "#1273B0", frame: "#24272b", trim: "#f3f1ec", sign: ["#0c2a4e", "#F2B705"] },
    upscale: { wall: "#34353a", base: "#1a1b1e", entry: "#141518", gold: "#b8925a", awning: null, awningColor: "#202125", frame: "#0e0f10", trim: "#d9d3c7", sign: ["#121315", "#d8b885"] },
  };
  const restaurantParts = {};
  const partsFor = (style) => restaurantParts[style] || (restaurantParts[style] = { walk: [], wall: [], base: [], roof: [], glass: [], frame: [], trim: [], awning: [], entry: [], gold: [], canopy: [], sconce: [], light: [], step: [], planter: [], shrub: [], signBack: [] });
  /* the restaurants: a paved lot with painted bays, then a low building with a lit glass front, an awning and its name */
  for (const v of venues) {
    const B = v.building, D = v.drive, L = v.lot, y = v.y, ground = y < 0.05, f = -v.back;   /* f: the side the front faces (+1 south) */
    /* paving from the back of the lot to the road's edge (across the sidewalk on a street) */
    /* the lot itself, edged with a curb, and a driveway straight out to the road, square to it, crossing the sidewalk
       (owner 2026-12-26: a lot stretched to a curving road cut across the sidewalk at a slant) */
    const lotMat = new THREE.MeshStandardMaterial({ color: "#55595e", roughness: 0.92 }), ly = y + (ground ? 0.17 : 0.04);
    const roadSide = v.back < 0 ? L.z1 : L.z0, cxL = (L.x0 + L.x1) / 2;
    const lot = new THREE.PlaneGeometry(L.x1 - L.x0, L.z1 - L.z0).rotateX(-Math.PI / 2).translate(cxL, ly, (L.z0 + L.z1) / 2);
    const lotGeo = [lot], curbGeo = [];
    if (v.dw) {
      /* the sidewalk carries straight across in concrete (a lowered apron at the curb), then asphalt up to the lot */
      const { ex, ez, ux, uz, h, dl, W: DW } = v.dw, rot = Math.atan2(ux, uz);
      const strip = (a, b, w, yy, list) => { const g = new THREE.PlaneGeometry(w, b - a).rotateX(-Math.PI / 2); g.rotateY(rot); g.translate(ex + ux * (a + b) / 2, yy, ez + uz * (a + b) / 2); list.push(g); };
      const apron = [];
      strip(h - 0.05, h + SIDEWALK + 0.05, DW + 2.4, ly + 0.012, apron);
      add(apron, M.plaza, false);
      strip(h + SIDEWALK, dl + 1.5, DW, ly + 0.01, lotGeo);
      /* a low curb along the road side of the lot, open for the driveway */
      const ox = ex + ux * dl;
      v.gap = ox;
    }
    add(lotGeo, lotMat, false);
    /* a sidewalk all round the lot (owner 2026-12-26), open where the driveway comes in */
    { const SW = 2.4, rs = v.back < 0 ? 1 : -1, zr = v.back < 0 ? L.z1 : L.z0, zb = v.back < 0 ? L.z0 : L.z1, X0 = L.x0 - SW, X1 = L.x1 + SW;
      const run = (a0, a1, zc) => { if (a1 - a0 > 0.4) curbGeo.push(box(a1 - a0, 0.16, SW, (a0 + a1) / 2, ly - 0.02, zc, 0, 1)); };
      if (v.gap != null) { run(X0, v.gap - 4, zr + rs * SW / 2); run(v.gap + 4, X1, zr + rs * SW / 2); } else run(X0, X1, zr + rs * SW / 2);
      run(X0, X1, zb - rs * SW / 2);
      for (const xc of [L.x0 - SW / 2, L.x1 + SW / 2]) curbGeo.push(box(SW, 0.16, L.z1 - L.z0, xc, ly - 0.02, (L.z0 + L.z1) / 2, 0, 1));
    }
    if (curbGeo.length) add(curbGeo, M.plaza, false);
    const lines = [];
    for (const row of v.rows) for (const x of [...v.bays.map((bx) => bx - 1.65), v.bays[v.bays.length - 1] + 1.65]) {
      const g = new THREE.PlaneGeometry(0.14, 5.2).rotateX(-Math.PI / 2); g.translate(x, y + (ground ? 0.19 : 0.06), row.z); lines.push(g);
    }
    add(lines, new THREE.MeshBasicMaterial({ color: "#e9ece8" }), false);
    const pl = v.planter, pw = pl.x1 - pl.x0, py = y + (ground ? 0.17 : 0.04);
    /* a concrete curb box filled with grass: the trees grow out of the grass, never out of the concrete */
    add([box(pw, 0.4, 2.6, (pl.x0 + pl.x1) / 2, py, pl.z, 0, 1)], M.plaza, false);
    const turf = new THREE.PlaneGeometry(pw - 0.6, 2.0).rotateX(-Math.PI / 2); turf.translate((pl.x0 + pl.x1) / 2, py + 0.41, pl.z);
    add([turf], M.grass, false);
    /* the building (owner 2026-12-26: better windows, an obvious way in): cream stucco on a stone base, big framed picture
       windows lit warm at night, and a navy entry that steps out from the front with glass double doors, a canopy, two
       wall lights and the name above it; a striped awning over each run of windows */
    const look = RESTAURANT_LOOKS[v.style] ? v.style : "cafe", H = 5.6, fz = B.z + f * (B.d / 2), R = partsFor(look);
    R.wall.push(box(B.w, H, B.d, B.x, y, B.z, 0, 5, "walls", 8));
    R.base.push(box(B.w + 0.12, 0.75, B.d + 0.12, B.x, y, B.z, 0, 1));
    R.roof.push(box(B.w, H, B.d, B.x, y, B.z, 0, 5, "top"), box(B.w + 0.6, 0.7, B.d + 0.6, B.x, y + H - 0.1, B.z, 0, 4));
    const pane = (w, h, cx, cy, cz, rot) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(rot); g.translate(cx, cy, cz); R.glass.push(g); };
    const frame = (w, h, cx, cy, cz, rot, bars) => {   /* outer frame, a sill, and vertical bars */
      const fr = (fw, fh, ox, oy) => { const g = new THREE.BoxGeometry(fw, fh, 0.14); g.rotateY(rot); g.translate(cx + Math.cos(rot) * ox, cy + oy, cz - Math.sin(rot) * ox); R.frame.push(g); };
      fr(w + 0.24, 0.16, 0, h / 2 + 0.04); fr(w + 0.24, 0.16, 0, -h / 2 - 0.04); fr(0.16, h + 0.2, -w / 2 - 0.04, 0); fr(0.16, h + 0.2, w / 2 + 0.04, 0);
      for (let i = 1; i < bars; i++) fr(0.08, h, -w / 2 + (w * i) / bars, 0);
      const sill = new THREE.BoxGeometry(w + 0.5, 0.1, 0.3); sill.rotateY(rot); sill.translate(cx + Math.sin(rot) * 0.1, cy - h / 2 - 0.12, cz + Math.cos(rot) * 0.1); R.trim.push(sill);
    };
    const fRot = f > 0 ? 0 : Math.PI, eW = 4.6, eD = 1.8, eH = H + 0.9;
    /* picture windows either side of the entry */
    const runW = (B.w - eW) / 2 - 1.2, nWin = Math.max(1, Math.round(runW / 3.4)), wW = runW / nWin - 0.5;
    for (const sd of [-1, 1]) {
      const c0 = B.x + sd * (eW / 2 + 0.6 + runW / 2);
      for (let i = 0; i < nWin; i++) { const cx = c0 - runW / 2 + (runW / nWin) * (i + 0.5); pane(wW, 2.7, cx, y + 2.3, fz + f * 0.03, fRot); frame(wW, 2.7, cx, y + 2.3, fz + f * 0.07, fRot, 2); }
      const ag = new THREE.PlaneGeometry(runW + 0.4, 1.9); ag.rotateX(-Math.PI / 2); ag.rotateX(0.42); if (f < 0) ag.rotateY(Math.PI);
      ag.translate(c0, y + 4.25, fz + f * 0.85); R.awning.push(ag);
    }
    /* windows down each side */
    for (const sd of [-1, 1]) {
      const sx = B.x + sd * (B.w / 2), sRot = sd * Math.PI / 2, n = Math.max(1, Math.floor((B.d - 2) / 4));
      for (let i = 0; i < n; i++) { const cz = B.z - B.d / 2 + 1 + ((B.d - 2) / n) * (i + 0.5); pane(2.4, 2.2, sx + sd * 0.03, y + 2.4, cz, sRot); frame(2.4, 2.2, sx + sd * 0.07, y + 2.4, cz, sRot, 2); }
    }
    /* the entry: a navy bay stepping out, gold band at the top, glass double doors with a transom, a canopy and wall lights */
    const ez = fz + f * eD / 2;
    R.entry.push(box(eW, eH, eD, B.x, y, ez, 0, 4));
    R.gold.push(box(eW + 0.1, 0.22, eD + 0.1, B.x, y + eH - 0.6, ez, 0, 1));
    const dz = fz + f * (eD + 0.03);
    pane(2.4, 2.7, B.x, y + 1.5, dz, fRot); frame(2.4, 2.7, B.x, y + 1.5, dz + f * 0.04, fRot, 2);
    pane(2.4, 0.7, B.x, y + 3.35, dz, fRot); frame(2.4, 0.7, B.x, y + 3.35, dz + f * 0.04, fRot, 1);
    for (const sd of [-0.18, 0.18]) R.trim.push(box(0.06, 1.1, 0.1, B.x + sd, y + 0.95, dz + f * 0.1, 0, 1));   /* door pulls */
    R.canopy.push(box(eW + 1.2, 0.22, 2.0, B.x, y + 3.95, fz + f * (eD + 0.95), 0, 1));
    for (const sd of [-1, 1]) R.sconce.push(box(0.26, 0.42, 0.18, B.x + sd * 1.75, y + 2.6, dz + f * 0.1, 0, 1));
    for (const sd of [-1, 1]) R.light.push(box(0.5, 0.04, 0.5, B.x + sd * 1.4, y + 3.92, fz + f * (eD + 1.2), 0, 1));   /* downlights under the canopy */
    R.step.push(box(eW + 1.6, 0.16, 1.6, B.x, y + 0.15, fz + f * (eD + 0.8), 0, 1));
    /* a walkway from the parking lot straight to the door (owner 2026-12-26) */
    { const za = fz + f * (eD + 1.5), zb = v.back < 0 ? L.z0 : L.z1, len = Math.abs(zb - za);
      if (len > 0.3) R.walk.push(box(3.4, 0.16, len + 0.2, B.x, y + 0.05, (za + zb) / 2, 0, 1)); }
    for (const sd of [-1, 1]) { R.planter.push(box(1.0, 0.7, 1.0, B.x + sd * (eW / 2 + 1.1), y + 0.15, fz + f * (eD + 0.9), 0, 1)); R.shrub.push(new THREE.SphereGeometry(0.62, 10, 8).toNonIndexed().scale(1, 0.8, 1).translate(B.x + sd * (eW / 2 + 1.1), y + 1.2, fz + f * (eD + 0.9))); }
    /* the name over the entry */
    const st = signTex(v.name, ...RESTAURANT_LOOKS[look].sign), sw = Math.min(eW + 3, 1.3 * st.aspect);
    const sg = new THREE.PlaneGeometry(sw, sw / st.aspect); if (f < 0) sg.rotateY(Math.PI); sg.translate(B.x, y + eH + 0.05 + sw / st.aspect / 2, fz + f * (eD + 0.04));
    add([sg], new THREE.MeshBasicMaterial({ map: st.tex, toneMapped: false }), false);
    R.signBack.push(box(sw + 0.3, sw / st.aspect + 0.25, 0.2, B.x, y + eH - 0.08, fz + f * (eD - 0.08), 0, 1));
    /* a sidewalk along the front, and lamps at the lot's corners */
    add([box(B.w + 2, 0.15, 3, B.x, y, fz + f * 1.5, 0, 4)], M.plaza, false);
    for (const [lx, ax] of [[L.x0 - 1.2, 1], [L.x1 + 1.2, -1]]) lamps.push({ x: lx, y, z: v.back < 0 ? L.z1 - 1 : L.z0 + 1, ax, az: 0, reach: 3.2 });   /* on the sidewalk, arms over the lot */
  }
  {
    const S = (o) => new THREE.MeshStandardMaterial(o);
    /* behind the glass at night: a warm dining room, pendant lights near the ceiling, tables and chairs low down */
    const ic = document.createElement("canvas"); ic.width = 128; ic.height = 128; const x = ic.getContext("2d");
    const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, "#f6d39a"); gr.addColorStop(0.55, "#c98b4e"); gr.addColorStop(1, "#5a3a22");
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    for (const px of [22, 64, 106]) { x.fillStyle = "#3a2a1c"; x.fillRect(px - 0.5, 0, 1, 26); const l = x.createRadialGradient(px, 30, 0, px, 30, 16); l.addColorStop(0, "#fff6e0"); l.addColorStop(1, "rgba(255,230,180,0)"); x.fillStyle = l; x.fillRect(px - 16, 14, 32, 32); }
    x.fillStyle = "#3b2616"; for (const px of [22, 64, 106]) { x.fillRect(px - 14, 86, 28, 5); x.fillRect(px - 2, 91, 4, 26); x.fillRect(px - 22, 96, 6, 22); x.fillRect(px + 16, 96, 6, 22); }
    const iTex = new THREE.CanvasTexture(ic); iTex.colorSpace = THREE.SRGBColorSpace;
    /* the glass: the room shows faintly through the reflection by day, warm dining-room light at dusk and night */
    const glass = S({ color: "#7d8a96", map: iTex, roughness: 0.08, metalness: 0.45, emissive: new THREE.Color("#ffffff"), emissiveMap: iTex, emissiveIntensity: 0 });
    windowMats.push(glass);
    const glow = S({ color: "#fff4dc", emissive: new THREE.Color("#ffd08a"), emissiveIntensity: 0.3, roughness: 0.5 });
    windowMats.push(glow);
    for (const [look, R] of Object.entries(restaurantParts)) {
      const C = RESTAURANT_LOOKS[look], up = look === "upscale";
      add(R.wall, walls(S({ color: C.wall, map: T.conc, roughness: up ? 0.7 : 0.9 })));
      add(R.base, S({ color: C.base, map: T.conc, roughness: 0.6 }), false);
      add(R.walk, M.plaza, false);
      add(R.roof, M.roof);
      add(R.glass, glass, false);
      add(R.frame, S({ color: C.frame, roughness: 0.35, metalness: up ? 0.6 : 0.4 }), false, { detail: true });
      add([...R.trim, ...R.step, ...R.planter], S({ color: C.trim, map: T.conc, roughness: 0.7 }), false, { detail: true });
      add(R.awning, C.awning ? S({ map: awningTex(C.awning), roughness: 0.85, side: THREE.DoubleSide }) : S({ color: C.awningColor, roughness: 0.8, side: THREE.DoubleSide }));
      add([...R.entry, ...R.signBack], S({ color: C.entry, roughness: up ? 0.35 : 0.6, metalness: up ? 0.2 : 0 }));
      add([...R.gold, ...R.canopy], S({ color: C.gold, roughness: up ? 0.28 : 0.45, metalness: up ? 0.75 : 0.35 }));
      add([...R.sconce, ...R.light], glow, false);
      add(R.shrub, S({ color: "#2f5a2c", roughness: 0.95 }), false, { detail: true });
    }
  }
  /* the bay, the river and the pond, with concrete edges; the harbor quay with containers, a pier, a lighthouse and boats */
  const waterMat = new THREE.MeshStandardMaterial({ color: "#2a6a8c", roughness: 0.12, metalness: 0.5, normalMap: waveNormals(), normalScale: new THREE.Vector2(0.5, 0.5) });
  const waterGeo = [], edgeGeo = [], shoreGeo = [], bankGeo = [];
  const tileUv = (g, sx, sz) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx / 30, uv.getY(i) * sz / 30); return g; };
  for (const w of town.water || []) {
    if (w.kind === "rect") {
      const W = w.x2 - w.x1, D = w.z2 - w.z1;
      waterGeo.push(tileUv(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), W, D).translate((w.x1 + w.x2) / 2, 0.03, (w.z1 + w.z2) / 2));
    } else if (w.kind === "shape") {
      /* the lake under the highway: a lopsided shore (owner 2026-12-24), with a stone edge 2.2 m wide just outside it */
      const o = waterOutline(w), n = o.length;
      const flat = (pts) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), 1).rotateX(-Math.PI / 2);
      waterGeo.push(tileUv(flat(o), 1, 1).translate(0, 0.04, 0));
      let area = 0; for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
      const out = area > 0 ? -1 : 1;
      /* a natural lake (Pondarosa Lake): no stone, just a narrow dark mossy bank where the grass meets the water */
      const wide = w.natural ? 1.2 : 2.2;
      const rim = o.map((p, i) => { const a = o[(i + n - 1) % n], b = o[(i + 1) % n], tx = b[0] - a[0], tz = b[1] - a[1], L = Math.hypot(tx, tz) || 1; return [p[0] - (tz / L) * wide * out, p[1] + (tx / L) * wide * out]; });
      (w.natural ? bankGeo : shoreGeo).push(tileUv(flat(rim), 1 / 9 * 30 / 30, 1 / 9 * 30 / 30).translate(0, 0.02, 0));
    } else waterGeo.push(tileUv(new THREE.CircleGeometry(w.r, 48).rotateX(-Math.PI / 2), w.r * 2, w.r * 2).translate(w.x, 0.04, w.z));
  }
  add(waterGeo, waterMat, false);
  if (bankGeo.length) add(bankGeo, new THREE.MeshStandardMaterial({ color: "#34482c", roughness: 1 }), false);
  /* new look: two drifting wave layers (ripples) and low mist over the water, thickest at sunset */
  let mist = null;
  if (NEW) {
    rippleWater(waterMat);
    const ws = town.water || [], xs = [], zs = [];
    for (const w of ws) {
      if (w.kind === "rect") { xs.push(w.x1, w.x2); zs.push(w.z1, w.z2); }
      else if (w.kind === "circle") { xs.push(w.x - w.r, w.x + w.r); zs.push(w.z - w.r, w.z + w.r); }
      else for (const [x, z] of waterOutline(w)) { xs.push(x); zs.push(z); }
    }
    if (xs.length) {
      const cards = mistCards([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], (x, z, pad) => inWater(town, x, z, -pad));
      const mt = new THREE.CanvasTexture(drawMist(canvas, 4)); mt.colorSpace = THREE.SRGBColorSpace;
      mist = makeMist(THREE, cards, mt); scene.add(mist.mesh);
    }
  }
  if (shoreGeo.length) add(shoreGeo, M.plaza, false);
  const bay = (town.water || []).find((w) => w.id === "bay"), river = (town.water || []).find((w) => w.id === "river"), pond = (town.water || []).find((w) => w.id === "pond");
  if (bay) {
    const segs = river ? [[-1500, river.x1], [river.x2, 1800]] : [[-1500, 1800]];
    for (const [a, b2] of segs) edgeGeo.push(box(b2 - a, 0.75, 1.4, (a + b2) / 2, -0.25, bay.z1 - 0.5, 0, 4));
    /* the quay: paving between Dock Road and the water, from the Bakery to the Lighthouse Road end */
    /* it starts at the corner where Kalico Bay leaves Dock Road, so it never paves over that road (owner 2026-12-26) */
    const dockW = graph.nodes.get("dock-w"), qx0 = dockW ? dockW.x + HALF.street + SIDEWALK : -240, qx1 = 560, qz0 = HALF.street + SIDEWALK + 430 - 0.5, qz1 = bay.z1 - 1.1;
    /* its road edge follows Dock Road, which bows south past the Harbor Way ramp: a straight edge paved over the
       south lane there (owner 2026-12-26) */
    const dockPts = []; for (const e of graph.edges.values()) if (e.name === "Dock Road") dockPts.push(...e.pts);
    const roadZ = (x) => { let best = 430, bd = Infinity; for (let i = 0; i < dockPts.length; i++) { const d = Math.abs(dockPts[i][0] - x); if (d < bd) { bd = d; best = dockPts[i][2]; } }
      /* between two nearest samples on either side */
      let lo = null, hi = null; for (const p of dockPts) { if (p[0] <= x && (!lo || p[0] > lo[0])) lo = p; if (p[0] >= x && (!hi || p[0] < hi[0])) hi = p; }
      return lo && hi && hi[0] > lo[0] ? lo[2] + (hi[2] - lo[2]) * (x - lo[0]) / (hi[0] - lo[0]) : best; };
    const qShape = new THREE.Shape(); qShape.moveTo(qx0, -qz1); qShape.lineTo(qx1, -qz1);
    for (let x = qx1; x >= qx0; x -= 2) qShape.lineTo(x, -(roadZ(x) + qz0 - 430));
    qShape.lineTo(qx0, -(roadZ(qx0) + qz0 - 430));
    const q = new THREE.ShapeGeometry(qShape).rotateX(-Math.PI / 2), quv = q.attributes.uv;
    for (let i = 0; i < quv.count; i++) quv.setXY(i, quv.getX(i) / 9, quv.getY(i) / 9);
    q.translate(0, 0.12, 0); add([q], M.plaza, false);
    /* shipping containers in rows */
    const BOX = ["#1273B0", "#F2B705", "#b8322a", "#2f5d50", "#8a8f96"], boxGeo = BOX.map(() => []);
    for (let x = qx0 + 20; x < qx1 - 20; x += 14) {
      if (r() < 0.35 || landmarkLots.some((l) => Math.abs(x - l.x) < l.w / 2 + 9) || (lighthouseAt && Math.abs(x - lighthouseAt.x) < 14)) continue;
      for (const zz of [roadZ(x) + qz0 - 430 + 13, roadZ(x) + qz0 - 430 + 26]) { if (zz > qz1 - 3 || r() < 0.3) continue; const k = (r() * BOX.length) | 0; boxGeo[k].push(box(12.2, 2.6, 2.44, x, 0.12, zz, 0, 2.6, null, 4)); if (r() < 0.35) boxGeo[(k + 2) % BOX.length].push(box(12.2, 2.6, 2.44, x, 2.72, zz, 0, 2.6, null, 4)); }
    }
    BOX.forEach((col, i) => add(boxGeo[i], new THREE.MeshStandardMaterial({ color: col, map: T2.rib, roughness: 0.6, metalness: 0.3 })));
    if (lighthouseAt) {
      const lx = lighthouseAt.x, lz = bay.z1 + 95;
      edgeGeo.push(box(7, 1.3, 98, lx, -0.6, bay.z1 + 47, 0, 4));   /* the pier */
      const white = [], red = [];
      const cyl = (rt, rb, h, y, list, seg = 24) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(lx, y + h / 2, lz); list.push(g); };
      cyl(6, 6.5, 1.6, -0.6, white); cyl(2.4, 3.4, 20, 1, white);
      cyl(3.15, 3.2, 2.4, 7, red); cyl(2.85, 2.9, 2.4, 13, red);
      cyl(3.4, 3.4, 0.4, 21, red); cyl(2.6, 2.6, 0.5, 25.6, red); const cone = new THREE.ConeGeometry(2.4, 1.8, 24); cone.translate(lx, 27, lz); red.push(cone);
      add(white, new THREE.MeshStandardMaterial({ color: "#f4f3ef", roughness: 0.6 })); add(red, new THREE.MeshStandardMaterial({ color: "#b8322a", roughness: 0.6 }));
      const lampRoom = new THREE.CylinderGeometry(1.8, 1.8, 2.6, 16); lampRoom.translate(lx, 22.7, lz);
      const lampMat = new THREE.MeshStandardMaterial({ color: "#2b3644", emissive: new THREE.Color("#ffe08a"), emissiveIntensity: 0.4, roughness: 0.2, metalness: 0.3 });
      windowMats.push(lampMat); add([lampRoom], lampMat);
      /* boats tied up beside the pier */
      const hull = [], cabin = [];
      for (const [bx2, bz2, rot] of [[lx - 14, bay.z1 + 30, 0.1], [lx + 14, bay.z1 + 42, -0.05], [lx - 15, bay.z1 + 62, 0.02], [lx + 16, bay.z1 + 76, 0.12], [lx - 60, bay.z1 + 55, 1.2]]) {
        hull.push(box(3.4, 1.7, 10, bx2, -0.6, bz2, rot, 4)); cabin.push(box(2.6, 1.6, 3.4, bx2, 1.1, bz2 + 1.8, rot, 4));
      }
      add(hull, new THREE.MeshStandardMaterial({ color: "#f2f2ee", roughness: 0.5 })); add(cabin, new THREE.MeshStandardMaterial({ color: "#1273B0", roughness: 0.5 }));
    }
  }
  if (river) for (const x of [river.x1 - 0.5, river.x2 + 0.5]) edgeGeo.push(box(1.4, 0.75, 1400 + (bay ? bay.z1 : 0) - 1.4, x, -0.25, (-1400 + (bay ? bay.z1 : 0)) / 2, 0, 4));
  add(edgeGeo, M.conc);
  /* a stone edge round the pond */
  for (const w of (town.water || []).filter((x) => x.kind === "circle")) { const ring = new THREE.RingGeometry(w.r, w.r + 2.2, 64).rotateX(-Math.PI / 2); ring.translate(w.x, 0.09, w.z); add([ring], M.plaza, false); }

  /* Riverside Park: trees all over the grass, never on a road, a lot or in the water */
  {
    const P0 = town.roads.filter((rd) => rd.district === "riverside").flatMap((rd) => [graph.nodes.get(rd.from), graph.nodes.get(rd.to)]);
    if (P0.length) {
      const x0 = Math.min(...P0.map((n) => n.x)) - 60, x1 = (river ? river.x1 - 8 : Math.max(...P0.map((n) => n.x)) + 60), z0 = Math.min(...P0.map((n) => n.z)) - 80, z1 = Math.max(...P0.map((n) => n.z)) + 80;
      for (let i = 0; i < 380; i++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), near = nearestEdge(graph, x, z);
        if ((near && near.dist < HALF.street + SIDEWALK + 2.5) || inWater(town, x, z, 5) || underDeck(x, z, 4) || blockers.some((b) => Math.abs(x - b.x) < b.w / 2 + 4 && Math.abs(z - b.z) < b.d / 2 + 6)) continue;
        if (x < dx1 + 40) continue;   /* the park starts past Downtown's last avenue */
        trees.push({ x, z, s: 0.9 + r() * 0.9 });
        if (NEW) {
          /* a few bushes round some park trees */
          /* the tree knows how far the road is, so everything stays that much closer than the sidewalk's edge */
          const room = Math.min(9, (near ? near.dist : 99) - (HALF.street + SIDEWALK + 1));
          if (pr() < 0.3 && room > 3.5) for (let k = 0, n = 1 + Math.floor(pr() * 3); k < n; k++) { const a = pr() * 6.28, d = 2.8 + pr() * Math.min(2.5, room - 3.3); bushAt.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, s: 0.85 + pr() * 0.5, rot: pr() * 6.28 }); }
          /* park dressing: a bench looking out from under some trees, rocks, flower clumps */
          const ring = (d) => { const a = dr() * 6.28; return [x + Math.cos(a) * d, z + Math.sin(a) * d, a]; };
          const k = dr();
          if (k < 0.08 && room > 4.6) { const [bx2, bz2, a] = ring(3.6); propAt.bench.push({ x: bx2, z: bz2, rot: Math.atan2(Math.cos(a), Math.sin(a)) }); }
          else if (k < 0.2 && room > 4.2) for (let n = 1 + Math.floor(dr() * 2); n > 0; n--) { const [rx, rz] = ring(3.2 + dr() * 1.5); propAt.rock.push({ x: rx, z: rz, s: 0.6 + dr() * 0.9, rot: dr() * 6.28, color: new THREE.Color().setScalar(0.8 + dr() * 0.3) }); }
          else if (k < 0.32 && room > 4.2) for (let n = 2 + Math.floor(dr() * 3); n > 0; n--) { const [fx, fz] = ring(3 + dr() * 1.4); propAt.flowerClump.push({ x: fx, z: fz, s: 0.8 + dr() * 0.4, rot: dr() * 6.28 }); }
        }
      }
    }
  }

  /* street lights (instanced), their glow and the light they pool on the road */
  const lampGlow = [];
  if (lamps.length) {
    const pole = new THREE.CylinderGeometry(0.09, 0.13, 8, 8); pole.translate(0, 4, 0);
    const arm = new THREE.BoxGeometry(0.12, 0.12, 1); arm.translate(0, 0, 0.5);
    const head = new THREE.BoxGeometry(0.5, 0.16, 0.9);
    const P = new THREE.InstancedMesh(pole, M.pole, lamps.length), A = new THREE.InstancedMesh(arm, M.pole, lamps.length), Hd = new THREE.InstancedMesh(head, M.lampHead, lamps.length);
    const o = new THREE.Object3D(), glowPos = [];
    lamps.forEach((l, i) => {
      const rot = Math.atan2(l.ax, l.az);
      o.position.set(l.x, l.y, l.z); o.rotation.set(0, rot, 0); o.scale.set(1, 1, 1); o.updateMatrix(); P.setMatrixAt(i, o.matrix);
      o.position.set(l.x, l.y + 7.9, l.z); o.scale.set(1, 1, l.reach); o.updateMatrix(); A.setMatrixAt(i, o.matrix);
      const hx = l.x + l.ax * l.reach, hz = l.z + l.az * l.reach;
      o.position.set(hx, l.y + 7.8, hz); o.scale.set(1, 1, 1); o.updateMatrix(); Hd.setMatrixAt(i, o.matrix);
      glowPos.push(hx, l.y + 7.6, hz);
      lampGlow.push({ x: hx, y: l.y, z: hz });
    });
    P.castShadow = true; scene.add(P, A, Hd);
    const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(glowPos, 3));
    const glowPts = new THREE.Points(gg, new THREE.PointsMaterial({ map: T.glow, size: 5.5, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: "#ffd6a0" }));
    scene.add(glowPts);
    const pool = new THREE.CircleGeometry(12, 24); pool.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({ map: T.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: "#ffb870", opacity: 0.4, polygonOffset: true, polygonOffsetFactor: -4 });
    const pools = new THREE.InstancedMesh(pool, poolMat, lampGlow.length);
    lampGlow.forEach((l, i) => { o.position.set(l.x, l.y + 0.08, l.z); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); pools.setMatrixAt(i, o.matrix); });
    scene.add(pools);
    M.glowPts = glowPts.material; M.pool = poolMat;
  }

  /* trees: along the streets and scattered on the grass outside town */
  let treeLod = null;
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = span + 120 + r() * 600, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const n = nearestEdge(graph, x, z); if (n && n.dist < 20) continue;
    if (inWater(town, x, z, 6) || venues.some((v) => inRect(v.lotRect, x, z, 3))) continue;
    trees.push({ x, z, s: 1 + r() * 0.9 });
  }
  /* every tree that stands in paving gets a bed of soil with a stone edge around its trunk */
  {
    const soil = [], rim = [];
    for (const t of trees) {
      if (t.pit === undefined) continue;
      const y = t.pit;
      const g = new THREE.CircleGeometry(1.1, 24).rotateX(-Math.PI / 2); g.translate(t.x, y + 0.06, t.z); soil.push(g);
      const ring = new THREE.RingGeometry(1.1, 1.32, 24).rotateX(-Math.PI / 2); ring.translate(t.x, y + 0.065, t.z); rim.push(ring);
    }
    if (soil.length) {
      add(soil, new THREE.MeshStandardMaterial({ color: "#3a3127", roughness: 1 }), false);
      add(rim, new THREE.MeshStandardMaterial({ color: "#8f9296", roughness: 0.9 }), false);
    }
  }
  if (trees.length) {
    const trunk = new THREE.CylinderGeometry(0.18, 0.26, 3, 6); trunk.translate(0, 1.5, 0);
    const blob = (rad, x, y, z, seed, det = 3) => { const g0 = new THREE.IcosahedronGeometry(rad, det); g0.deleteAttribute("uv"); g0.deleteAttribute("normal"); const gg = mergeVertices(g0), p = gg.attributes.position, rr = rng(seed);
      for (let i = 0; i < p.count; i++) { const k = 1 + (rr() - 0.5) * 0.22; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9, p.getZ(i) * k); }
      gg.computeVertexNormals(); gg.translate(x, y, z); return gg; };
    const crown = mergeGeometries([blob(2.1, 0, 4.3, 0, 1), blob(1.6, 0.9, 5.4, 0.4, 2), blob(1.5, -0.8, 5.1, -0.5, 3), blob(1.3, 0.2, 6.3, -0.2, 4)]);
    const TI = new THREE.InstancedMesh(trunk, M.trunk, trees.length), CI = new THREE.InstancedMesh(crown, M.leaves, trees.length), o = new THREE.Object3D(), col = new THREE.Color();
    trees.forEach((t, i) => { o.position.set(t.x, t.y || 0, t.z); o.rotation.set(0, r() * 6.28, 0); o.scale.setScalar(t.s); o.updateMatrix(); TI.setMatrixAt(i, o.matrix); CI.setMatrixAt(i, o.matrix); CI.setColorAt(i, col.setHSL(0.24 + r() * 0.07, 0.35 + r() * 0.2, 0.22 + r() * 0.1)); });
    TI.castShadow = CI.castShadow = true;
    if (!NEW) scene.add(TI, CI);
    else {
      /* new look: near trees keep the full crown, far ones a simpler one, and none past the draw distance (level of detail) */
      const lo = mergeGeometries([blob(2.1, 0, 4.3, 0, 1, 1), blob(1.6, 0.9, 5.4, 0.4, 2, 1), blob(1.5, -0.8, 5.1, -0.5, 3, 1), blob(1.3, 0.2, 6.3, -0.2, 4, 1)]);
      const n = trees.length, mats = [], cols = [], CF = new THREE.InstancedMesh(lo, M.leaves, n);
      for (let i = 0; i < n; i++) { const m = new THREE.Matrix4(), c = new THREE.Color(); TI.getMatrixAt(i, m); CI.getColorAt(i, c); mats.push(m); cols.push(c); CF.setColorAt(i, c); }
      CF.castShadow = true;
      /* leafy crowns (phase 2, foliage): near trees get leaf clumps filling the crown, shaded darker inside and
         underneath, around a small dark core and a few branches; far trees keep the plain crown. The cards are
         shuffled, so a tier draws only its share of them. */
      const BLOBS = [{ r: 2.1, x: 0, y: 4.3, z: 0 }, { r: 1.6, x: 0.9, y: 5.4, z: 0.4 }, { r: 1.5, x: -0.8, y: 5.1, z: -0.5 }, { r: 1.3, x: 0.2, y: 6.3, z: -0.2 }];
      const leafGeo = leafCrown(THREE, BLOBS, { seed: 11 });
      const leafTex = new THREE.CanvasTexture(drawLeaves((w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }));
      leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.anisotropy = 4;
      const leafMat = leafMaterial(THREE, leafTex, { smooth: !!(renderer.getContextAttributes() || {}).antialias });
      const core = mergeGeometries(BLOBS.map((b, k) => blob(b.r * 0.55, b.x, b.y, b.z, k + 1, 2)));
      const LI = new THREE.InstancedMesh(leafGeo, leafMat, n);
      scene.remove(CI); CI.geometry = core;   /* the inner core replaces the full crown up close */
      /* one leaf color for every tree (owner 2026-12-26), the darker green the owner picked */
      const ONE = new THREE.Color().setHSL(0.275, 0.45, 0.27);
      for (let i = 0; i < n; i++) { cols[i].copy(ONE); CF.setColorAt(i, ONE); }
      /* the core inside the crown takes the leaves' own green (the leaf picture's tint times the leaf color), so a tree reads as one color */
      const leafCols = cols.map((c) => c.clone().multiplyScalar(0.3)), coreCols = cols.map((c) => c.clone().offsetHSL(0.02, 0, 0).multiplyScalar(0.8));
      const limbs = branches(THREE, mergeGeometries), withLimbs = mergeGeometries([trunk.toNonIndexed(), limbs.index ? limbs.toNonIndexed() : limbs]);
      if (withLimbs) TI.geometry = withLimbs;
      for (let i = 0; i < n; i++) LI.setColorAt(i, leafCols[i]);
      LI.castShadow = true;
      M.leafMat = leafMat;
      for (const m of [TI, CI, CF, LI]) m.frustumCulled = false;   /* the instances move between them, so a kept bounding sphere would be wrong */
      const tierName = (tier) => Object.keys(TIERS).find((k) => TIERS[k] === tier) || "medium";
      let last = null;
      const dist = new Float32Array(n), LEAFY = { low: 180, medium: 340, high: 520 };
      treeLod = (cam, tier) => {
        if (last && last.tier === tier && Math.hypot(cam.x - last.x, cam.z - last.z) < 4 && Math.abs(cam.y - last.y) < 4) return;
        last = { x: cam.x, y: cam.y, z: cam.z, tier };
        let a = 0, b = 0, c = 0;
        /* only the nearest trees get the leafy crown (a fixed budget per tier), so adding trees never slows the game
           down enough to drop the quality tier; the rest keep the plain crown */
        const near = [];
        for (let i = 0; i < n; i++) { const t = trees[i], d = Math.hypot(t.x - cam.x, t.z - cam.z); dist[i] = d; if (d <= tier.detailDistance) near.push(i); }
        const cap = LEAFY[tierName(tier)] || 300;
        if (near.length > cap) { near.sort((p, q) => dist[p] - dist[q]); for (let k = cap; k < near.length; k++) dist[near[k]] = -dist[near[k]]; }
        for (let i = 0; i < n; i++) {
          const d = Math.abs(dist[i]);
          if (d > tier.drawDistance) continue;
          TI.setMatrixAt(c++, mats[i]);
          if (dist[i] >= 0 && d <= tier.detailDistance) { CI.setMatrixAt(a, mats[i]); CI.setColorAt(a, coreCols[i]); LI.setMatrixAt(a, mats[i]); LI.setColorAt(a++, leafCols[i]); } else { CF.setMatrixAt(b, mats[i]); CF.setColorAt(b++, cols[i]); }
        }
        TI.count = c; CI.count = a; LI.count = a; CF.count = b;
        setLeafTier(leafGeo, tierName(tier));
        for (const m of [TI, CI, CF, LI]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      };
      scene.add(TI, CI, CF, LI);
    }
  }

  /* new look: bushes near the camera (kit scatter), fewer on lower tiers */
  const scatters = [];
  if (NEW) {
    const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const smooth = !!(renderer.getContextAttributes() || {}).antialias;
    const leafTex2 = new THREE.CanvasTexture(drawLeaves(mk, 13)); leafTex2.colorSpace = THREE.SRGBColorSpace; leafTex2.anisotropy = 4;
    const bushMat = leafMaterial(THREE, leafTex2, { smooth, swayFrom: 0.4, sway: 0.03 });
    const bc = new THREE.Color();
    const bushes = makeScatter(THREE, bushGeometry(THREE), bushMat, bushAt.map((b) => ({ ...b, color: bc.setHSL(0.27 + pr() * 0.05, 0.45, 0.2 + pr() * 0.06).clone() })), { near: 160, density: DENSITY.bush, shadows: true, seed: 3 });
    scene.add(bushes.mesh);
    scatters.push(bushes);
    /* world dressing: one instanced mesh per kind, one shared material (colors are in the shapes) */
    const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    const SHADOW = { bench: true, fencePanel: true, planter: true, rock: true };
    Object.entries(propAt).forEach(([kind, items], n) => {
      if (!items.length) return;
      const sc = makeScatter(THREE, PROPS[kind](THREE, mergeGeometries), propMat, items,
        { near: kind === "fencePanel" ? 140 : 110, density: kind === "fencePanel" ? DENSITY.whole : DENSITY.props, shadows: !!SHADOW[kind], seed: 11 + n });
      scene.add(sc.mesh); scatters.push(sc);
    });
    M.sway = [bushMat];
  }

  /* a far skyline and hills for depth */
  const far = [];
  for (let i = 0; i < 140; i++) {
    const a = r() * Math.PI * 2, d = 780 + r() * 420, w = 18 + r() * 30, h = 20 + r() * r() * 170;
    if (inWater(town, cx + Math.cos(a) * d, cz + Math.sin(a) * d, 45)) continue;
    const g = new THREE.BoxGeometry(w, h, w * (0.6 + r() * 0.8)); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * w) / 32, (uv.getY(k) * h) / 28.8);
    g.rotateY(r() * 3); g.translate(cx + Math.cos(a) * d, h / 2, cz + Math.sin(a) * d); far.push(g);
  }
  const farMat = new THREE.MeshStandardMaterial({ color: "#3a4256", map: facadeTex[3].map, emissiveMap: facadeTex[1].emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.5, roughness: 0.9 });
  windowMats.push(farMat); const farMesh = add(far, farMat, false, { whole: true });
  {
    const seg = 160, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, R = 1900, h = 70 + 90 * Math.sin(a * 3.1 + 1) ** 2 + 60 * Math.sin(a * 7.3) ** 2 + 30 * Math.sin(a * 17);
      pos.push(cx + Math.cos(a) * R, -5, cz + Math.sin(a) * R, cx + Math.cos(a) * R, h, cz + Math.sin(a) * R);
      if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    M.hills = new THREE.MeshBasicMaterial({ color: "#3b2f4a", side: THREE.DoubleSide, fog: true });
    M.hillsMesh = new THREE.Mesh(g, M.hills); scene.add(M.hillsMesh);
  }

  /* ---------- the new look: the waiting pieces drawn per cell (CCS 3D kit) ----------
     Plain-colored materials with the same finish share one material, the color kept per vertex (fewer draw calls, the
     same picture); each bucket is cut into cells by triangle, stored in 16-bit numbers (quantized), and every cell mesh
     is shown only when its cell is in range and in sight (cellRegistry). */
  const CELL = 320;   /* measured 2026-12-26: 160-480 m tried; 320 with light buckets kept whole draws the fewest calls */
  let registry = null;
  if (NEW) {
    const palettes = new Map(), buckets = new Map(), cellItems = [];
    const plainKey = (m) => m.type === "MeshStandardMaterial" && !m.map && !m.emissiveMap && !m.normalMap && !m.roughnessMap && !m.transparent && !m.vertexColors
      && !(m.emissive && (m.emissive.r || m.emissive.g || m.emissive.b)) ? ["p", m.roughness, m.metalness, m.side, m.polygonOffset, m.polygonOffsetFactor, m.envMapIntensity].join("|") : null;
    for (const it of pending) {
      const pk = plainKey(it.mat);
      let mat = it.mat;
      if (pk) {
        mat = palettes.get(pk);
        if (!mat) { const o = it.mat; mat = new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: o.roughness, metalness: o.metalness, side: o.side, polygonOffset: o.polygonOffset, polygonOffsetFactor: o.polygonOffsetFactor, envMapIntensity: o.envMapIntensity }); palettes.set(pk, mat); }
      }
      let g = mergeGeometries(it.geos); if (!g) continue;
      if (g.index) g = g.toNonIndexed();
      /* textured materials keep their uvs, and their vertex colors when they use them (per-building shades) */
      const keep = pk ? ["position", "normal"] : it.mat.vertexColors ? ["position", "normal", "uv", "color"] : ["position", "normal", "uv"];
      for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      const nv = g.attributes.position.count;
      if (!pk && !g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
      if (pk) { const c = it.mat.color, a = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); }
      const bk = mat.uuid + "|" + it.shadow + "|" + it.detail + "|" + it.renderOrder;
      let b = buckets.get(bk); if (!b) buckets.set(bk, (b = { mat, shadow: it.shadow, detail: it.detail, renderOrder: it.renderOrder, geos: [] }));
      b.geos.push(g);
    }
    for (const b of buckets.values()) {
      const g = b.geos.length > 1 ? mergeGeometries(b.geos) : b.geos[0];
      if (!g) continue;
      /* a light bucket (few triangles) stays one mesh: cutting it would only add draw calls */
      const light = g.attributes.position.count / 3 < 4000;
      const pos = g.attributes.position.array, groups = new Map();
      for (let t = 0, n = pos.length / 9; t < n; t++) {
        const o = t * 9, k = light ? "*" : cellKey((pos[o] + pos[o + 3] + pos[o + 6]) / 3, (pos[o + 2] + pos[o + 5] + pos[o + 8]) / 3, CELL);
        let a = groups.get(k); if (!a) groups.set(k, (a = [])); a.push(t);
      }
      for (const [k, tris] of groups) {
        const part = {};
        for (const [name, at] of Object.entries(g.attributes)) {
          const sz = at.itemSize, out = new Float32Array(tris.length * 3 * sz);
          tris.forEach((t, i) => out.set(at.array.subarray(t * 3 * sz, (t + 1) * 3 * sz), i * 3 * sz));
          part[name] = out;
        }
        const q = quantizePositions(part.position), cg = new THREE.BufferGeometry();
        cg.setAttribute("position", new THREE.BufferAttribute(q.data, 3, true));
        /* the mesh is scaled by q.scale, which three undoes on normals: store them pre-scaled so they come out right */
        const nm = part.normal;
        for (let i = 0; i < nm.length; i += 3) { const x = nm[i] * q.scale[0], y = nm[i + 1] * q.scale[1], z = nm[i + 2] * q.scale[2], l = Math.hypot(x, y, z) || 1; nm[i] = x / l; nm[i + 1] = y / l; nm[i + 2] = z / l; }
        cg.setAttribute("normal", new THREE.BufferAttribute(quantizeNormals(nm), 3, true));
        if (part.uv) cg.setAttribute("uv", new THREE.BufferAttribute(part.uv, 2));
        if (part.color) cg.setAttribute("color", new THREE.BufferAttribute(part.color, 3));
        const m = new THREE.Mesh(cg, b.mat);
        m.position.set(...q.offset); m.scale.set(...q.scale); m.updateMatrix(); m.matrixAutoUpdate = false;
        m.castShadow = b.shadow; m.receiveShadow = true; m.renderOrder = b.renderOrder;
        scene.add(m); if (k !== "*") cellItems.push({ key: k, obj: m, detail: b.detail, center: [q.offset[0], q.offset[2]], box: [q.offset[0] - q.scale[0], q.offset[2] - q.scale[2], q.offset[0] + q.scale[0], q.offset[2] + q.scale[2]] });
      }
    }
    pending.length = 0;
    /* what blocks the view: every building, warehouse, house and landmark, as 2 m squares (rotated lots too) */
    const blocks = [];
    const footprint = (b, h) => { const c = Math.cos(b.rot || 0), sn = Math.sin(b.rot || 0); for (let u = -b.w / 2 + 1; u < b.w / 2; u += 2) for (let v = -b.d / 2 + 1; v < b.d / 2; v += 2) { const x = b.x + c * u + sn * v, z = b.z - sn * u + c * v; blocks.push({ x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1, h }); } };
    for (const b of [...placed, ...sheds, ...houses]) footprint(b, b.h);
    for (const b of landmarkLots) if (b.spec.kind !== "gate" && b.spec.kind !== "station") footprint(b, b.spec.h);
    const grid = occupancy(blocks, { res: 4, bounds: { x0: bx[0] - 300, z0: bz[0] - 300, x1: bx[1] + 300, z1: bz[1] + 300 } });
    const keys = [...new Set(cellItems.map((c) => c.key))];
    registry = cellRegistry({ size: CELL, vis: makeVisibility(grid, { size: CELL, keys, range: TIERS.high.drawDistance }) });
    for (const c of cellItems) registry.add(c.key, c.obj, { detail: c.detail, center: c.center, box: c.box });
  }

  /* sky, sun, light, fog */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 64, 32), skyMaterial()); scene.add(sky);
  /* the daytime panorama loads after the town shows; until then the code sky stands in */
  new THREE.TextureLoader().load("/assets/games/ribbon-road/sky/day-panorama.webp", (tex) => {
    tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.wrapS = THREE.RepeatWrapping;   /* no mips: no seam line where the picture wraps */
    sky.material.uniforms.pano.value = tex; setTime(time);
  });
  const hemi = new THREE.HemisphereLight(); scene.add(hemi);
  /* new look, light and sky (kit3d/sky.js): a warm bounce light up from the sunlit ground into the shade, and sun rays
     round the sun that hills and buildings break up (none on Low) */
  const bounce = NEW ? new THREE.DirectionalLight() : null, rays = NEW ? sunRays(THREE, { canvas: sunRaysCanvas(document) }) : null;
  if (bounce) { scene.add(bounce, bounce.target); }
  if (rays) scene.add(rays.sprite);
  /* real light from the two street lamps nearest the car at dusk and night (owner 2026-12-26: "the surface of the car
     should be affected by the light"): the paint lights up, shines and reflects as it passes under each lamp */
  const lampLights = [0, 1].map(() => { const L = new THREE.PointLight("#ffcf94", 0, 26, 2); L.visible = false; scene.add(L); return L; });
  let lampAt = null;
  const sun = new THREE.DirectionalLight(); sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 600 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  /* new look: shadows sharp where they touch, softer the farther they fall (before any material compiles) */
  if (NEW) useSoftShadows(THREE, { depthRange: sun.shadow.camera.far - sun.shadow.camera.near });
  scene.add(sun, sun.target);
  scene.fog = new THREE.Fog("#000", 100, 1000);

  /* reflections for the car paint and glass come from the sky */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), sky.material); envScene.add(envSky);
  /* what glossy things reflect (the cars' clear coat, glass): the sky, plus a ring of buildings on the horizon, the dark
     road below and the sun's bright spot; at night, street lights. Rendered once per time of day (owner 2026-12-26: clear coat) */
  const envBld = new THREE.MeshBasicMaterial({ color: "#5d6470" }), envRoad = new THREE.MeshBasicMaterial({ color: "#2f3236" });
  const envSunMat = new THREE.MeshBasicMaterial({ color: "#ffffff" }), envLampMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  {
    const er = rng(91);
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + er() * 0.12, h = 10 + er() * er() * 40, w = 9 + er() * 14;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 6), envBld); b.position.set(Math.cos(a) * 80, h / 2 - 3, Math.sin(a) * 80); b.lookAt(0, h / 2 - 3, 0); envScene.add(b);
    }
    const road = new THREE.Mesh(new THREE.CircleGeometry(99, 32).rotateX(-Math.PI / 2), envRoad); road.position.y = -3; envScene.add(road);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, l = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), envLampMat); l.position.set(Math.cos(a) * 45, 6, Math.sin(a) * 45); l.userData.lamp = true; envScene.add(l); }
  }
  const envSun = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 8), envSunMat); envScene.add(envSun);
  /* a bright band of sky right above the horizon, behind the buildings: the crisp line glossy paint shows along its sides */
  const envHazeMat = new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.BackSide });
  const envHaze = new THREE.Mesh(new THREE.CylinderGeometry(95, 95, 14, 48, 1, true), envHazeMat); envHaze.position.y = 4; envScene.add(envHaze);
  let envRT = null;

  let time = opts.time || "day";
  function setTime(t) {
    time = TIMES[t] ? t : "day";
    const P = TIMES[time], u = sky.material.uniforms;
    u.top.value.set(P.top); u.mid.value.set(P.mid); u.horizon.value.set(P.horizon); u.ground.value.set(P.ground); u.sun.value.set(P.sun);
    const K = skyTime(time);
    u.sunDir.value.set(...P.sunDir).normalize(); u.sunSize.value = time === "night" ? 0.35 : 1; u.clouds.value = NEW ? K.clouds : P.clouds || 0; u.cloudTint.value = NEW ? K.cloudTint : 0;
    if (bounce) { bounce.color.set(K.bounceColor); bounce.intensity = K.bounce; bounce.visible = K.bounce > 0; }
    if (rays) rays.set(raysFor(time, quality), P.sunColor); u.panoOn.value = P.pano && u.pano.value ? 1 : 0;
    /* the panorama has its own hills and skyline: the code-drawn ones step aside */
    M.hillsMesh.visible = farMesh.visible = !u.panoOn.value;
    hemi.color.set(P.hemiSky); hemi.groundColor.set(P.hemiGround); hemi.intensity = P.hemiInt;
    sun.color.set(P.sunColor); sun.intensity = P.sunInt;
    scene.fog.color.set(P.fog); scene.fog.near = P.fogNear; scene.fog.far = P.fogFar;
    for (const m of windowMats) m.emissiveIntensity = P.windows;
    for (const L of lampLights) { L.intensity = 1000 * P.lamps; L.visible = P.lamps > 0; }
    M.lampHead.emissiveIntensity = 0.6 + 2.4 * P.lamps;
    if (M.shopGlass) M.shopGlass.emissiveIntensity = 0.32 * P.windows;
    if (M.pumpHalo) M.pumpHalo.opacity = 0.12 + 0.4 * P.lamps;
    if (M.glowPts) M.glowPts.opacity = 0.35 + 0.65 * P.lamps;
    if (M.pool) M.pool.opacity = P.glow;
    if (M.spill) { M.spill.opacity = P.spill || 0; M.spill.visible = !!P.spill; }
    if (mist) mist.setTime(time, new THREE.Color(P.fog).lerp(new THREE.Color("#ffffff"), time === "night" ? 0.25 : 0.5));
    M.hills.color.set(P.hills || (time === "night" ? "#0c0e1c" : "#5b4458"));
    renderer.toneMappingExposure = P.exposure;
    envSun.position.set(...P.sunDir).normalize().multiplyScalar(85);
    envSunMat.color.set(P.sunColor).multiplyScalar(time === "night" ? 0 : 14);
    envBld.color.set(time === "night" ? "#1c1f2b" : time === "sunset" ? "#3a3240" : "#454c57");
    envHazeMat.color.set(P.horizon).multiplyScalar(time === "night" ? 0.6 : 2.2);
    envRoad.color.set(time === "night" ? "#0d0e12" : "#2f3236");
    envLampMat.color.set("#ffc98a").multiplyScalar(P.lamps * 6);
    envScene.traverse((o) => { if (o.userData.lamp) o.visible = P.lamps > 0; });
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0.04); scene.environment = envRT.texture;
  }

  let quality = opts.quality || "medium";
  let tierNow = TIERS[quality] || TIERS.medium;
  function setQuality(q) {
    quality = q; tierNow = TIERS[q] || TIERS.medium;
    if (rays) rays.set(raysFor(time, q), TIMES[time].sunColor);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === "high" ? 1.5 : q === "medium" ? 1.25 : 1));
    renderer.shadowMap.enabled = q !== "low"; sun.castShadow = q !== "low";
    const size = q === "high" ? 2048 : 1024;
    /* half a shadow-map pixel: enough to stop stripes on walls, small enough that low things (cars) still cast a shadow.
       (It was 0.6 m, which wiped out every shadow lower than about half a metre, the cars' included.) */
    sun.shadow.normalBias = 0.5 * 140 / size;
    /* the widest blur, in shadow-map texels (only read by the new look's soft filter; about 0.4 m either way) */
    sun.shadow.radius = q === "high" ? 6 : 3.5;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  setTime(time); setQuality(quality);

  const sunOffset = new THREE.Vector3();
  return {
    scene, sun, stationLots, parked, stats: () => ({ ...stats, placed: placed.length }),
    /* where each landmark building stands, and which way its front faces (z: +1 or -1), for the party crowd */
    lots: landmarkLots.map((b) => ({ id: b.lm.id, x: b.x, z: b.z, w: b.w, d: b.d, front: -b.sz })),
    get time() { return time; },
    update(car) {
      /* the sun's shadow box follows the car */
      sunOffset.set(...TIMES[time].sunDir).normalize().multiplyScalar(250);
      sun.position.set(car.x + sunOffset.x, car.y + sunOffset.y + 20, car.z + sunOffset.z); sun.target.position.set(car.x, car.y, car.z); sun.target.updateMatrixWorld();
      sky.position.set(car.x, 0, car.z);
      if (bounce) { const b = bounceDir(TIMES[time].sunDir); bounce.position.set(car.x + b[0] * 100, car.y + b[1] * 100, car.z + b[2] * 100); bounce.target.position.set(car.x, car.y, car.z); bounce.target.updateMatrixWorld(); }
      if (rays) { rays.place(car, TIMES[time].sunDir); sky.material.uniforms.cloudT.value = performance.now() / 1000 * 0.004; }
      if (lampLights[0].visible && lampGlow.length && (!lampAt || Math.hypot(car.x - lampAt.x, car.z - lampAt.z) > 1.5)) {
        lampAt = { x: car.x, z: car.z };
        let a = null, b = null, da = Infinity, db = Infinity;
        for (const g of lampGlow) { const d = (g.x - car.x) ** 2 + (g.z - car.z) ** 2; if (d < da) { b = a; db = da; a = g; da = d; } else if (d < db) { b = g; db = d; } }
        if (a) lampLights[0].position.set(a.x, a.y + 7.4, a.z);
        if (b) lampLights[1].position.set(b.x, b.y + 7.4, b.z);
      }
      const t = performance.now() / 1000;
      if (waterMat.userData.tick) waterMat.userData.tick(t); else waterMat.normalMap.offset.set(t * 0.012, t * 0.007);
      if (mist) mist.update(t, quality, car);
    },
    setTime, setQuality,
    /* new look: show the cells and trees this camera needs (call before each render); nothing on the old look */
    cull(camera) {
      if (!NEW) return;
      const p = camera.position;
      if (registry) registry.update(p, tierNow);
      if (treeLod) treeLod(p, tierNow);
      const tn = Object.keys(TIERS).find((k) => TIERS[k] === tierNow) || "medium";
      for (const sc of scatters) sc.update(p, tn);
      const now = performance.now() / 1000;
      if (M.leafMat) M.leafMat.userData.tick(now);   /* the leaves' gentle sway */
      for (const m of M.sway || []) m.userData.tick(now);
    },
    cellStats: () => (registry ? registry.stats() : null),
  };
}

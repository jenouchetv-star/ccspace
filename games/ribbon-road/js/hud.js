// Ribbon Road: the HUD. Pure helpers (tested) plus the canvas drawing for the digital speedometer and the GPS screen.
import { milesText } from "./route.js";
import { waterOutline } from "./town.js";

/** World (x, z) to minimap pixels: the car sits in the middle of a size x size box, facing up; `meters` fit across it. */
export function minimapTransform(car, size, meters) {
  const k = size / meters, c = Math.cos(car.heading), s = Math.sin(car.heading), h = size / 2;
  return (x, z) => {
    const dx = x - car.x, dz = z - car.z;
    const fwd = dx * s - dz * c;          /* meters ahead */
    const right = dx * c + dz * s;        /* meters to the right */
    return [h + right * k + 0, h - fwd * k + 0];
  };
}
/** Rotation (radians) of the north arrow on a car-up map. */
export const northArrowAngle = (heading) => -heading;
/** "Library 0.4 mi", or "Library, almost there" under 0.1 mile. */
export const markerLabel = (lm, meters) => (meters < 161 ? lm.name + ", almost there" : lm.name + " " + milesText(meters));

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** Heading (radians, clockwise from north) as whole degrees 0-359, three digits, and the nearest of 8 directions. */
export function compassReading(heading) {
  const deg = ((Math.round((heading * 180) / Math.PI) % 360) + 360) % 360;
  return { deg, text: String(deg).padStart(3, "0"), dir: DIRS[Math.round(deg / 45) % 8] };
}

/* ---------------- drawing (browser only) ---------------- */
const GLOW = "#4FB8F0", BLUE = "#1273B0", YELLOW = "#F2B705", DIM = "rgba(214,224,238,.22)";

/* seven-segment digits with bevelled ends, like a car dash */
const SEGS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
function segPath(g, seg, x, y, w, h, t) {
  const m = h / 2, q = t / 2, gap = t * 0.18;
  const H = (x0, x1, yy) => { g.moveTo(x0 + gap, yy); g.lineTo(x0 + q + gap, yy - q); g.lineTo(x1 - q - gap, yy - q); g.lineTo(x1 - gap, yy); g.lineTo(x1 - q - gap, yy + q); g.lineTo(x0 + q + gap, yy + q); g.closePath(); };
  const V = (xx, y0, y1) => { g.moveTo(xx, y0 + gap); g.lineTo(xx + q, y0 + q + gap); g.lineTo(xx + q, y1 - q - gap); g.lineTo(xx, y1 - gap); g.lineTo(xx - q, y1 - q - gap); g.lineTo(xx - q, y0 + q + gap); g.closePath(); };
  const L = x + q, R = x + w - q, T = y + q, B = y + h - q, M = y + m;
  ({ a: () => H(L, R, T), b: () => V(R, T, M), c: () => V(R, M, B), d: () => H(L, R, B), e: () => V(L, M, B), f: () => V(L, T, M), g: () => H(L, R, M) })[seg]();
}
export function drawDigits(g, text, cx, cy, h, color) {
  const w = h * 0.52, t = h * 0.13, sp = h * 0.16, total = text.length * w + (text.length - 1) * sp;
  let x = cx - total / 2;
  for (const ch of text) {
    for (const s of "abcdefg") {
      g.beginPath(); segPath(g, s, x, cy - h / 2, w, h, t);
      const on = (SEGS[ch] || "").includes(s);
      g.fillStyle = on ? color : "rgba(214,224,238,.06)"; g.shadowBlur = on ? h * 0.18 : 0; g.shadowColor = color; g.fill();
    }
    x += w + sp;
  }
  g.shadowBlur = 0;
}

/** The digital speedometer: a ring of lit bars (0-80 MPH) round big seven-segment numbers. */
export function drawSpeedo(cv, mphNow, highway, boostLeft = 1, boosting = false) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), S = cv.clientWidth;
  if (cv.width !== S * dpr) { cv.width = cv.height = S * dpr; }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
  const c = S / 2, R = S * 0.46, bars = 54, a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, lit = Math.min(1, mphNow / 80) * bars;
  g.beginPath(); g.arc(c, c, R * 0.98, 0, Math.PI * 2); g.fillStyle = "rgba(9,18,32,.72)"; g.fill();
  for (let i = 0; i < bars; i++) {
    const a = a0 + (sweep * (i + 0.5)) / bars, on = i < lit;
    g.save(); g.translate(c + Math.cos(a) * R * 0.82, c + Math.sin(a) * R * 0.82); g.rotate(a);
    g.fillStyle = on ? (i / bars > 45 / 80 ? YELLOW : GLOW) : DIM;
    g.shadowColor = g.fillStyle; g.shadowBlur = on ? 10 : 0;
    g.fillRect(-R * 0.1, -R * 0.022, R * 0.2, R * 0.044); g.restore();
  }
  g.font = `800 ${Math.round(S * 0.075)}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for (const v of [0, 20, 40, 60, 80]) {
    const a = a0 + (sweep * v) / 80;
    g.fillStyle = v <= mphNow ? GLOW : "rgba(214,224,238,.7)";
    g.fillText(String(v), c + Math.cos(a) * R * 0.56, c + Math.sin(a) * R * 0.56);
  }
  drawDigits(g, String(Math.round(mphNow)), c, c - S * 0.02, S * 0.27, GLOW);
  g.font = `800 ${Math.round(S * 0.07)}px system-ui, sans-serif`; g.fillStyle = "rgba(214,224,238,.8)";
  g.fillText(highway ? "MPH  HIGHWAY" : "MPH", c, c + S * 0.22);
  /* the boost: a short bar under the digits, yellow while boosting, dim while it fills again */
  const bw = S * 0.34, bh = Math.max(4, S * 0.028), bx = c - bw / 2, by = c + S * 0.31;
  g.beginPath(); g.roundRect(bx, by, bw, bh, bh / 2); g.fillStyle = DIM; g.fill();
  if (boostLeft > 0.01) {
    g.beginPath(); g.roundRect(bx, by, bw * boostLeft, bh, bh / 2); g.fillStyle = boosting ? YELLOW : boostLeft >= 1 ? GLOW : "rgba(79,184,240,.55)";
    g.shadowColor = g.fillStyle; g.shadowBlur = boosting ? 12 : 0; g.fill(); g.shadowBlur = 0;
  }
  g.font = `800 ${Math.round(S * 0.055)}px system-ui, sans-serif`; g.fillStyle = "rgba(214,224,238,.75)"; g.fillText("Boost", c, by + bh + S * 0.05);
}

/** The fuel gauge (a battery for the electric car): a tall stack of lit bars, yellow when low, with F/E or a percent. */
export function drawTank(cv, tank, filling) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  g.beginPath(); g.roundRect(0, 0, W, H, 14); g.fillStyle = "rgba(9,18,32,.72)"; g.fill();
  const low = tank.level < 0.25, col = low ? YELLOW : GLOW, blink = low && !filling && Math.floor(performance.now() / 500) % 2 === 0;
  /* the icon: a pump, or a plug for the battery */
  const ix = W / 2, iy = H * 0.12, s = H * 0.07;
  g.strokeStyle = g.fillStyle = col; g.lineWidth = 2; g.lineJoin = g.lineCap = "round";
  if (tank.kind === "battery") {
    g.beginPath(); g.roundRect(ix - s * 0.8, iy - s * 0.4, s * 1.6, s * 1.3, 3); g.stroke();
    g.beginPath(); g.moveTo(ix - s * 0.4, iy - s * 0.4); g.lineTo(ix - s * 0.4, iy - s); g.moveTo(ix + s * 0.4, iy - s * 0.4); g.lineTo(ix + s * 0.4, iy - s);
    g.moveTo(ix, iy + s * 0.9); g.lineTo(ix, iy + s * 1.3); g.stroke();
  } else {
    g.beginPath(); g.roundRect(ix - s * 0.75, iy - s, s * 1.1, s * 2.1, 2); g.stroke();
    g.fillRect(ix - s * 0.55, iy - s * 0.75, s * 0.7, s * 0.6);
    g.beginPath(); g.moveTo(ix + s * 0.35, iy - s * 0.3); g.lineTo(ix + s * 0.8, iy - s * 0.3); g.lineTo(ix + s * 0.8, iy + s * 0.6); g.lineTo(ix + s * 1.05, iy + s * 0.6); g.lineTo(ix + s * 1.05, iy - s * 0.6); g.stroke();
  }
  /* the bars, bottom up */
  const bars = 10, top = H * 0.25, bot = H * 0.78, bh = (bot - top) / bars, lit = Math.ceil(tank.level * bars - 0.001);
  for (let i = 0; i < bars; i++) {
    const on = i < lit && !(blink && i === lit - 1), y = bot - (i + 1) * bh + 2;
    g.fillStyle = on ? col : DIM; g.shadowColor = col; g.shadowBlur = on ? 8 : 0;
    g.beginPath(); g.roundRect(W * 0.24, y, W * 0.52, bh - 4, 3); g.fill();
  }
  g.shadowBlur = 0;
  g.font = `800 ${Math.round(H * 0.085)}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "rgba(214,224,238,.85)";
  const pct = Math.round(tank.level * 100);
  g.fillText(filling ? (tank.kind === "battery" ? "Charging" : "Filling") : tank.kind === "battery" ? pct + "%" : (tank.level >= 0.95 ? "F" : tank.level <= 0 ? "E" : ["1/4", "1/4", "1/2", "3/4", "3/4"][Math.round(tank.level * 4)]), W / 2, H * 0.875);
  g.font = `700 ${Math.round(H * 0.06)}px system-ui, sans-serif`; g.fillStyle = "rgba(214,224,238,.55)";
  g.fillText(tank.kind === "battery" ? "BATTERY" : "FUEL", W / 2, H * 0.95);
}

/** The GPS screen: glowing streets on deep blue, the route in yellow, the car arrow, an N badge, miles left. */
/** The whole town in view: its middle and how many meters fit across a w x h map. */
export function townView(graph, w, h) {
  const ns = [...graph.nodes.values()], xs = ns.map((n) => n.x), zs = ns.map((n) => n.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, span: Math.max(x1 - x0 + 140, ((z1 - z0 + 140) * Math.max(w, h)) / Math.min(w, h)) };
}

export function drawGps(cv, { graph, town, car, route, dest, meters, full, area, gates, others }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const r = 18;
  g.save(); g.beginPath(); g.roundRect(0, 0, W, H, r); g.clip();
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0c2a4e"); bg.addColorStop(1, "#071a33"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  /* faint grid */
  g.strokeStyle = "rgba(79,184,240,.07)"; g.lineWidth = 1;
  for (let x = 0; x < W; x += 22) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  /* car-up when driving; north-up and whole town on the full map */
  const tv = full ? townView(graph, W, H) : null;
  const span = full ? tv.span : 340, view = full ? { x: tv.x, z: tv.z, heading: 0 } : car;
  const T = minimapTransform(view, Math.max(W, H), span), ox = (W - Math.max(W, H)) / 2, oy = (H - Math.max(W, H)) / 2 + (full ? 0 : H * 0.2);
  const P = (p) => { const [x, y] = T(p[0], p[2]); return [x + ox, y + oy]; };
  const line = (pts, width, color, blur) => {
    g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.lineWidth = width; g.strokeStyle = color; g.shadowColor = color; g.shadowBlur = blur; g.lineCap = g.lineJoin = "round"; g.stroke(); g.shadowBlur = 0;
  };
  const k = Math.max(W, H) / span;
  /* water first, under the streets */
  if (town && town.water) {
    g.fillStyle = "rgba(20,70,120,.85)";
    for (const w of town.water) {
      g.beginPath();
      if (w.kind === "rect") { const c = [[w.x1, w.z1], [w.x2, w.z1], [w.x2, w.z2], [w.x1, w.z2]].map(([x, z]) => P([x, 0, z])); c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
      else if (w.kind === "shape") { waterOutline(w).map(([x, z]) => P([x, 0, z])).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
      else { const [x, y] = P([w.x, 0, w.z]); g.arc(x, y, w.r * k, 0, Math.PI * 2); }
      g.fill();
    }
  }
  const roads = [...graph.edges.values()].filter((e) => !e.id.endsWith(":b"));
  for (const lvl of [0, 1]) for (const e of roads) {
    if ((e.level || 0) !== lvl) continue;
    const w = Math.max(2.5, (e.kind === "highway" ? 16 : e.kind === "ramp" ? 8 : 11) * k);
    if (lvl) line(e.pts, w + 4, "#071a33", 0);   /* overpass sits on top with a dark edge */
    line(e.pts, w, "rgba(79,184,240,.42)", 0);
    line(e.pts, Math.max(1.6, w * 0.34), "rgba(170,224,252,.95)", 10);
  }
  if (route && route.points.length > 1) { line(route.points, Math.max(5, 7 * k), YELLOW, 14); line(route.points, Math.max(2, 2.5 * k), "#fff3c4", 0); }
  /* Gas & Charge on every map: a blue square with a white pump */
  if (town && town.stations) for (const st of town.stations) {
    const n = graph.nodes.get(st.node); if (!n) continue;
    const [x, y] = P([n.x, 0, n.z]); if (x < -10 || x > W + 10 || y < -10 || y > H + 10) continue;
    const r = full ? 9 : 7;
    g.beginPath(); g.roundRect(x - r, y - r, r * 2, r * 2, 4); g.fillStyle = "#1273B0"; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#fff"; g.stroke();
    g.fillStyle = "#fff"; g.fillRect(x - r * 0.45, y - r * 0.55, r * 0.6, r * 1.1); g.fillStyle = "#1273B0"; g.fillRect(x - r * 0.33, y - r * 0.42, r * 0.36, r * 0.3);
    g.fillStyle = "#fff"; g.fillRect(x + r * 0.2, y - r * 0.2, r * 0.25, r * 0.12); g.fillRect(x + r * 0.35, y - r * 0.2, r * 0.12, r * 0.65);
    if (full) {
      g.font = "800 13px system-ui, sans-serif"; const tw = g.measureText(st.name).width + 14;
      g.beginPath(); g.roundRect(x + 12, y - 11, tw, 22, 11); g.fillStyle = "rgba(255,255,255,.95)"; g.fill();
      g.fillStyle = "#0c2a4e"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(st.name, x + 19, y + 0.5); g.textAlign = "center";
    }
  }
  if (!full) {
    /* street names on the driving GPS too, so a kid can match "turn right on Elk Street" to the map (owner 2026-12-24):
       each street is named once, at its point nearest the car that is on screen, turned to run along it and never upside down */
    g.font = "700 11px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const [cx, cy] = P([car.x, 0, car.z]), done = [];
    const spots = [];
    for (const e of roads) {
      if (e.kind === "ramp" || !e.name) continue;
      let best = null;
      for (let i = 1; i < e.pts.length - 1; i++) {
        const [x, y] = P(e.pts[i]);
        if (x < 34 || x > W - 34 || y < (W < 300 ? 78 : 60) || y > H - 16) continue;   /* clear of the miles, place and area text at the top */
        const d = Math.hypot(x - cx, y - cy);
        if (d > 22 && (!best || d < best.d)) best = { i, x, y, d };
      }
      if (best) spots.push({ e, ...best });
    }
    spots.sort((p, q) => p.d - q.d);
    for (const s of spots) {
      if (done.some((d) => (d.name === s.e.name && Math.hypot(d.x - s.x, d.y - s.y) < 170) || Math.hypot(d.x - s.x, d.y - s.y) < 26)) continue;
      done.push({ name: s.e.name, x: s.x, y: s.y });
      const a = P(s.e.pts[s.i - 1]), b = P(s.e.pts[s.i + 1]);
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      g.save(); g.translate(s.x, s.y); g.rotate(ang); g.lineWidth = 3.5; g.strokeStyle = "rgba(7,26,51,.92)"; g.strokeText(s.e.name, 0, -9); g.fillStyle = "rgba(226,242,252,.97)"; g.fillText(s.e.name, 0, -9); g.restore();
    }
  }
  if (full && town) {
    /* every street's name along it (once per stretch), and every landmark */
    g.font = "700 12px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const done = [];
    for (const e of roads) {
      if (e.kind === "ramp" || e.length < 70) continue;   /* short streets get names too */
      const mid = e.pts[Math.floor(e.pts.length / 2)], [x, y] = P(mid);
      if (done.some((d) => d.name === e.name && Math.hypot(d.x - x, d.y - y) < 160) || x < 30 || x > W - 30 || y < 20 || y > H - 20) continue;
      done.push({ name: e.name, x, y });
      const a = e.pts[Math.max(0, Math.floor(e.pts.length / 2) - 1)], b = e.pts[Math.min(e.pts.length - 1, Math.floor(e.pts.length / 2) + 1)];
      let ang = Math.atan2(P(b)[1] - P(a)[1], P(b)[0] - P(a)[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      g.save(); g.translate(x, y); g.rotate(ang); g.lineWidth = 4; g.strokeStyle = "rgba(7,26,51,.9)"; g.strokeText(e.name, 0, -12); g.fillStyle = "rgba(214,236,250,.95)"; g.fillText(e.name, 0, -12); g.restore();
    }
    g.font = "800 13px system-ui, sans-serif";
    for (const lm of town.landmarks || []) {
      const n = graph.nodes.get(lm.node); if (!n) continue;
      const [x, y] = P([n.x, 0, n.z]);
      g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 2; g.strokeStyle = BLUE; g.stroke();
      const tw = g.measureText(lm.name).width + 14;
      g.beginPath(); g.roundRect(x + 9, y - 11, tw, 22, 11); g.fillStyle = "rgba(255,255,255,.95)"; g.fill();
      g.fillStyle = "#0c2a4e"; g.textAlign = "left"; g.fillText(lm.name, x + 16, y + 0.5); g.textAlign = "center";
    }
    /* the district names, big and faint */
    g.font = "800 20px system-ui, sans-serif"; g.fillStyle = "rgba(170,224,252,.35)";
    for (const d of town.districts || []) {
      const ns = town.roads.filter((r) => r.district === d.id).flatMap((r) => [graph.nodes.get(r.from), graph.nodes.get(r.to)]);
      if (!ns.length) continue;
      const [x, y] = P([ns.reduce((a, n) => a + n.x, 0) / ns.length, 0, ns.reduce((a, n) => a + n.z, 0) / ns.length]);
      g.fillText(d.name, x, y + 34);
    }
  }
  /* race gates: numbered rings, the ones passed fade; rivals as small white dots */
  if (gates) gates.forEach((gt, i) => {
    const [x, y] = P([gt.x, 0, gt.z]);
    g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fillStyle = gt.passed ? "rgba(242,183,5,.25)" : "rgba(9,18,32,.9)"; g.fill();
    g.lineWidth = 2; g.strokeStyle = gt.passed ? "rgba(242,183,5,.4)" : YELLOW; g.stroke();
    g.font = "900 11px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = gt.passed ? "rgba(255,255,255,.45)" : "#fff"; g.fillText(String(i + 1), x, y + 0.5);
  });
  if (others) for (const o of others) {
    const [x, y] = P([o.x, 0, o.z]);
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#0c2a4e"; g.stroke();
  }
  if (dest) {
    const [x, y] = P([dest.x, 0, dest.z]);
    g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fillStyle = YELLOW; g.shadowColor = YELLOW; g.shadowBlur = 14; g.fill(); g.shadowBlur = 0;
    g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fillStyle = "#0c2a4e"; g.fill();
  }
  /* the car */
  const [cx, cy] = P([car.x, 0, car.z]);
  g.save(); g.translate(cx, cy); g.rotate(full ? car.heading : 0);
  g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fillStyle = BLUE; g.shadowColor = GLOW; g.shadowBlur = 12; g.fill(); g.shadowBlur = 0;
  g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke();
  g.beginPath(); g.moveTo(0, -7); g.lineTo(5.5, 5.5); g.lineTo(0, 2.5); g.lineTo(-5.5, 5.5); g.closePath(); g.fillStyle = "#fff"; g.fill();
  g.restore();
  g.restore();
  /* frame */
  g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, r); g.lineWidth = 2; g.strokeStyle = "rgba(79,184,240,.55)"; g.stroke();
  /* miles left */
  if (meters != null) {
    g.font = "800 20px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = "#fff";
    g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 6; g.fillText(milesText(meters), 14, 12); g.shadowBlur = 0;
    if (dest) { g.font = "700 13px system-ui, sans-serif"; g.fillStyle = "rgba(214,224,238,.85)"; g.fillText(dest.name, 14, 36); }
  }
  /* the district you are in, bottom left */
  if (area && !full) {
    g.font = "800 12px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillStyle = "rgba(214,224,238,.9)";
    /* on a narrow phone GPS it goes under the place name instead, clear of the N badge that runs round the edge */
    const top = W < 300 && meters != null; if (top) { g.font = "700 11px system-ui, sans-serif"; g.textBaseline = "top"; }
    g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 4; g.fillText(area, 14, top ? 54 : H - 12); g.shadowBlur = 0;
  }
  /* N badge on the rim, pointing north */
  const na = full ? 0 : northArrowAngle(car.heading), bx = W / 2 + Math.sin(na) * (W / 2 - 16), by = H / 2 - Math.cos(na) * (H / 2 - 16);
  const nx = Math.max(16, Math.min(W - 16, bx)), ny = Math.max(16, Math.min(H - 16, by));
  g.beginPath(); g.arc(nx, ny, 12, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
  g.font = "900 13px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#0c2a4e"; g.fillText("N", nx, ny + 0.5);
  /* how to open or close the full map */
  /* a narrow GPS (phones): no key letter, and the button sits top right so it never covers the neighborhood name */
  const narrow = !full && W < 300, hint = full ? "Close map  (M)" : narrow ? "Full map" : "Full map  (M)";
  g.font = "800 12px system-ui, sans-serif"; const tw = g.measureText(hint).width + 20, hx = W - tw - 10, hy = narrow ? 10 : H - 32;
  g.beginPath(); g.roundRect(hx, hy, tw, 24, 12); g.fillStyle = "rgba(18,115,176,.9)"; g.fill();
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(hint, hx + tw / 2, hy + 12.5);
}

/** The digital compass: a sliding strip of directions with a yellow marker, and the heading in glowing digits. */
export function drawCompass(cv, heading) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const rd = compassReading(heading), stripH = H * 0.5, deg = (heading * 180) / Math.PI, pxPerDeg = W / 120;
  g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 14); g.fillStyle = "rgba(9,18,32,.72)"; g.fill();
  g.strokeStyle = "rgba(79,184,240,.45)"; g.lineWidth = 1.5; g.stroke();
  g.save(); g.beginPath(); g.rect(8, 0, W - 16, stripH + 6); g.clip();
  g.textAlign = "center"; g.textBaseline = "middle";
  for (let d = Math.floor((deg - 70) / 5) * 5; d <= deg + 70; d += 5) {
    const x = W / 2 + (d - deg) * pxPerDeg, n = ((d % 360) + 360) % 360, major = n % 45 === 0;
    const fade = 1 - Math.min(1, Math.abs(x - W / 2) / (W / 2));
    g.globalAlpha = 0.25 + 0.75 * fade;
    if (major) {
      const label = DIRS[n / 45], cardinal = label.length === 1;
      g.font = `${cardinal ? 900 : 800} ${Math.round(stripH * (cardinal ? 0.5 : 0.36))}px system-ui, sans-serif`;
      g.fillStyle = label === "N" ? "#ff6b6b" : GLOW; g.shadowColor = g.fillStyle; g.shadowBlur = 8;
      g.fillText(label, x, stripH * 0.55); g.shadowBlur = 0;
    } else {
      g.fillStyle = DIM.replace(".22", n % 15 === 0 ? ".7" : ".4");
      g.fillRect(x - 1, stripH * (n % 15 === 0 ? 0.3 : 0.42), 2, stripH * (n % 15 === 0 ? 0.5 : 0.28));
    }
  }
  g.restore(); g.globalAlpha = 1;
  /* the yellow marker in the middle */
  g.beginPath(); g.moveTo(W / 2 - 7, 3); g.lineTo(W / 2 + 7, 3); g.lineTo(W / 2, 12); g.closePath(); g.fillStyle = YELLOW; g.fill();
  g.fillRect(W / 2 - 1, 10, 2, stripH - 4);
  /* the heading: three digits, a degree ring and the direction */
  const dh = H * 0.32, cy = stripH + (H - stripH) / 2;
  drawDigits(g, rd.text, W / 2 - dh * 0.55, cy, dh, GLOW);
  g.beginPath(); g.arc(W / 2 + dh * 0.62, cy - dh * 0.38, dh * 0.1, 0, Math.PI * 2); g.strokeStyle = GLOW; g.lineWidth = 2; g.stroke();
  g.font = `900 ${Math.round(dh * 0.7)}px system-ui, sans-serif`; g.textAlign = "left"; g.fillStyle = YELLOW;
  g.shadowColor = YELLOW; g.shadowBlur = 8; g.fillText(rd.dir, W / 2 + dh * 0.95, cy + 1); g.shadowBlur = 0;
}

/** The race position list: one row per car, the player's row marked. rows = standings(); writes only when it changed. */
export function drawPositions(el, rows) {
  const html = rows.map((r) => '<li' + (r.isPlayer ? ' class="me"' : "") + '><b>' + r.place + "</b>" + r.name + "</li>").join("");
  if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }
}

/** A race's track map for the Races menu: the town's streets faint, the race route in yellow, a white start dot and
    the gates numbered in order (the last one is the finish flag). path = racePath(); checkpoints = node ids in order. */
export function drawRaceMap(cv, { graph, path, start, checkpoints, locked }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0c2a4e"); bg.addColorStop(1, "#071a33"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  /* frame the route with room around it, the same scale both ways */
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { edge } of path.edges) for (const p of edge.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  const pad = 0.16, w = (x1 - x0) * (1 + 2 * pad) || 100, h = (z1 - z0) * (1 + 2 * pad) + 40 || 100;   /* + room for the finish flag */
  const k = Math.min(W / w, H / h), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const X = (x) => W / 2 + (x - cx) * k, Z = (z) => H / 2 + 7 + (z - cz) * k;
  const line = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[2])) : g.moveTo(X(p[0]), Z(p[2])))); g.stroke(); };
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = "rgba(160,205,240,.28)"; g.lineWidth = 2;
  for (const e of graph.edges.values()) line(e.pts);
  g.strokeStyle = locked ? "rgba(242,183,5,.45)" : "#F2B705"; g.lineWidth = 4;
  g.shadowColor = "rgba(242,183,5,.55)"; g.shadowBlur = locked ? 0 : 6;
  for (const { edge } of path.edges) line(edge.pts);
  g.shadowBlur = 0;
  const dot = (id, fill, text) => {
    const n = graph.nodes.get(id); if (!n) return;
    g.beginPath(); g.arc(X(n.x), Z(n.z), 8, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 2; g.strokeStyle = "#0c1220"; g.stroke();
    if (text) { g.fillStyle = "#0c1220"; g.font = '800 10px "Plus Jakarta Sans", system-ui, sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, X(n.x), Z(n.z) + 0.5); }
  };
  checkpoints.forEach((id, i) => { if (i < checkpoints.length - 1) dot(id, "#F2B705", String(i + 1)); });
  const fin = graph.nodes.get(checkpoints[checkpoints.length - 1]);
  if (fin) {   /* the finish: a small checkered flag */
    const fx = X(fin.x), fz = Z(fin.z);
    g.fillStyle = "#0c1220"; g.fillRect(fx - 1, fz - 16, 2, 16);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { g.fillStyle = (r + c) % 2 ? "#0c1220" : "#ffffff"; g.fillRect(fx + 1 + c * 4, fz - 16 + r * 4, 4, 4); }
  }
  if (start !== checkpoints[checkpoints.length - 1]) dot(start, "#ffffff", "");
}

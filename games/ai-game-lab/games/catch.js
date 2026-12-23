/* AI Game Maker: "Catch" (classic game, arcade rebuild, draft).
   The hero slides along the bottom and catches what falls from the sky. Items arrive in named waves
   (rain, sweep, rainbow arc, wiggle, zig-zag, double line, spiral, find the gap, golden rush), with
   golden (x5), rainbow (x3) and rare giant (x10) specials. Catch chains build a x2..x5 combo; a miss
   resets it. Power-ups fall too (magnet, wide catch, slow time, double points, shield). Hazards
   (storm puffs or space rocks) cost a heart. The last level ends with a 10-second star shower.
   Silent (house rule). Uses the shared arcade kit (AGM.kit). */
(function(){
  "use strict";
  const K = AGM.kit;
  const OUT = "#1A0B45", TAU = Math.PI * 2, RED = "#E8384F", SKIN = "#A86B45";

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const wrap = (x, w) => ((x % w) + w) % w;
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const reducedMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  function rr(ctx, x, y, w, h, r){ r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function circle(ctx, x, y, r){ ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function starPath(ctx, x, y, r, inner, n){ n = n || 5; ctx.beginPath(); for (let i = 0; i < n * 2; i++){ const a = -Math.PI / 2 + i * Math.PI / n, rr2 = i % 2 ? r * (inner || .5) : r; ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } ctx.closePath(); }
  function heartPath(ctx, x, y, s){ ctx.beginPath(); ctx.moveTo(x, y + s * .9); ctx.bezierCurveTo(x - s * 1.4, y - s * .1, x - s * .7, y - s * 1.1, x, y - s * .45); ctx.bezierCurveTo(x + s * .7, y - s * 1.1, x + s * 1.4, y - s * .1, x, y + s * .9); ctx.closePath(); }
  /** Fills the current path idea with a neon rim glow, then lets the caller stroke it. */
  function glowFill(ctx, path, fill, o){ ctx.save(); ctx.shadowColor = o.neon; ctx.shadowBlur = o.glow; path(); ctx.fillStyle = fill; ctx.fill(); ctx.restore(); }
  function ink(ctx, w){ ctx.lineWidth = w || 5; ctx.strokeStyle = OUT; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke(); }
  /** A puffy cloud of 4 circles (one path, so it fills as one shape). */
  function cloud(ctx, x, y, s, fill){
    ctx.fillStyle = fill; ctx.beginPath();
    [[-.62, .05, .42], [-.15, -.28, .55], [.42, -.12, .46], [.82, .1, .3], [.1, .12, .45]].forEach(([dx, dy, r]) => { ctx.moveTo(x + dx * s + r * s, y + dy * s); ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU); });
    ctx.fill();
  }
  /** A soft wavy ridge (hills, mountains, banks) from baseline y0 down to the bottom. */
  function ridge(ctx, W, H, y0, amp, waves, off, fill){
    ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W + 10; x += 10){ const u = (x + off) / W * waves * Math.PI; ctx.lineTo(x, y0 - amp * (.55 * Math.sin(u) + .3 * Math.sin(u * 2.3 + 1.3) + .15 * Math.sin(u * 5.1 + .4))); }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }
  function fireflies(ctx, v, n, color, y0, y1){
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++){
      const x = wrap(hash(i) * v.W + Math.sin(v.T * .4 + i) * 40 * v.U - v.cam * v.W * .1, v.W), y = y0 + hash(i + 50) * (y1 - y0) + Math.sin(v.T * .7 + i * 2) * 14 * v.U;
      const a = .35 + .35 * Math.sin(v.T * 1.6 + i * 1.9), g = ctx.createRadialGradient(x, y, 0, x, y, 9 * v.U);
      g.addColorStop(0, K.hexA(color, a)); g.addColorStop(1, K.hexA(color, 0)); ctx.fillStyle = g; ctx.fillRect(x - 9 * v.U, y - 9 * v.U, 18 * v.U, 18 * v.U);
    }
    ctx.restore();
  }

  /* ---------- the six worlds: 2-3 parallax layers with moving props, then the floor ---------- */
  function wSpace(ctx, v){
    const { W, H, T, cam, th, G, U } = v;
    ctx.save(); ctx.globalCompositeOperation = "lighter";   // nebula clouds
    [[.2, .3, th.neon2], [.6, .18, th.neon], [.88, .52, th.neon2]].forEach(([x, y, col], i) => { const cx = x * W - cam * W * .02 + Math.sin(T * .07 + i * 2) * 20 * U, cy = y * H, r = 240 * U, g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, K.hexA(col, .17)); g.addColorStop(1, K.hexA(col, 0)); ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); });
    ctx.restore();
    const sp = (T % 5.5) / 1.1;   // a shooting star every few seconds
    if (sp < 1){ const i = Math.floor(T / 5.5), x = (.15 + .55 * hash(i)) * W + sp * 240 * U, y = (.1 + .18 * hash(i + 9)) * H + sp * 110 * U, g = ctx.createLinearGradient(x - 100 * U, y - 46 * U, x, y); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255," + (.9 * (1 - sp)) + ")"); ctx.strokeStyle = g; ctx.lineWidth = 3 * U; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x - 100 * U, y - 46 * U); ctx.lineTo(x, y); ctx.stroke(); }
    // ringed planet (back ring, planet, front ring)
    const px = W * .8 - cam * W * .05, py = H * .3 + Math.sin(T * .3) * 5 * U, pr = 52 * U;
    const ring = (a0, a1) => { ctx.save(); ctx.translate(px, py); ctx.rotate(-.35); ctx.strokeStyle = K.hexA(th.accent, .8); ctx.lineWidth = 7 * U; ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.8, pr * .42, 0, a0, a1); ctx.stroke(); ctx.restore(); };
    ring(Math.PI, TAU);
    const pg = ctx.createLinearGradient(px - pr, py - pr, px + pr, py + pr); pg.addColorStop(0, th.neon2); pg.addColorStop(1, th.wall);
    ctx.save(); ctx.shadowColor = th.neon2; ctx.shadowBlur = 30 * U; circle(ctx, px, py, pr); ctx.fillStyle = pg; ctx.fill(); ctx.restore();
    ctx.save(); circle(ctx, px, py, pr); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fillRect(px - pr, py - pr * .35, pr * 2, pr * .22); ctx.fillRect(px - pr, py + pr * .2, pr * 2, pr * .14); ctx.restore();
    ring(0, Math.PI);
    // small moon
    const mx = W * .13 - cam * W * .03, my = H * .2; circle(ctx, mx, my, 20 * U); ctx.fillStyle = "#C9C2E8"; ctx.fill();
    ctx.fillStyle = "rgba(90,70,160,.35)"; circle(ctx, mx - 6 * U, my - 4 * U, 5 * U); ctx.fill(); circle(ctx, mx + 7 * U, my + 6 * U, 3.5 * U); ctx.fill();
    if (v.plain) return floorSpace(ctx, v);
    // far crater ridge, then floor
    ridge(ctx, W, H, G - 26 * U, 34 * U, 3, cam * W * .1 + 200, K.hexA(th.wall, .45));
    floorSpace(ctx, v);
  }
  function floorSpace(ctx, v){
    const { W, H, cam, th, G, U } = v, g = ctx.createLinearGradient(0, G, 0, H);
    g.addColorStop(0, th.ground); g.addColorStop(1, th.fog); ctx.fillStyle = g; ctx.fillRect(0, G, W, H - G);
    if (!v.plain) for (let i = 0; i < 9; i++){ const x = wrap(hash(i) * W * 1.4 - cam * W * .25, W * 1.4) - W * .2, y = G + (.3 + .55 * hash(i + 3)) * (H - G), rx = (12 + 18 * hash(i + 5)) * U; ctx.fillStyle = "rgba(0,0,20,.28)"; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * .3, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = K.hexA(th.neon, .25); ctx.lineWidth = 1.5 * U; ctx.beginPath(); ctx.ellipse(x, y + 1.5 * U, rx, rx * .3, 0, .2, Math.PI - .2); ctx.stroke(); }
    K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(0, G); ctx.lineTo(W, G); }, th.neon, 3 * U);
  }

  function wSky(ctx, v){
    const { W, H, T, cam, th, G, U } = v;
    const sx = W * .12 - cam * W * .02, sy = H * .2, sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 110 * U);   // sun with turning rays
    sg.addColorStop(0, "rgba(255,240,150,.7)"); sg.addColorStop(1, "rgba(255,240,150,0)"); ctx.fillStyle = sg; ctx.fillRect(sx - 110 * U, sy - 110 * U, 220 * U, 220 * U);
    if (!v.plain){ ctx.save(); ctx.translate(sx, sy); ctx.rotate(T * .12); ctx.strokeStyle = "rgba(255,226,92,.55)"; ctx.lineWidth = 5 * U; ctx.lineCap = "round"; for (let i = 0; i < 12; i++){ ctx.rotate(TAU / 12); ctx.beginPath(); ctx.moveTo(44 * U, 0); ctx.lineTo(60 * U, 0); ctx.stroke(); } ctx.restore(); }
    circle(ctx, sx, sy, 34 * U); ctx.fillStyle = th.neon2; ctx.fill();
    for (let i = 0; i < 6; i++) cloud(ctx, wrap(hash(i) * W * 1.3 - T * 8 * U - cam * W * .03, W * 1.3) - W * .15, H * (.1 + .3 * hash(i + 4)), (22 + 18 * hash(i + 7)) * U, "rgba(255,255,255,.5)");
    if (!v.plain){
      for (let i = 0; i < 2; i++) balloon(ctx, wrap(W * (.38 + .4 * i) - T * (6 + 4 * i) * U - cam * W * .05, W * 1.2) - W * .1, H * (.3 + .1 * i) + Math.sin(T * .6 + i * 2) * 10 * U, (20 + 6 * i) * U, i ? th.accent : th.neon2);
      island(ctx, W * .62 - cam * W * .07, H * .5 + Math.sin(T * .5) * 6 * U, U, T);
      for (let i = 0; i < 3; i++) cloud(ctx, wrap(hash(i + 20) * W * 1.5 - T * 15 * U - cam * W * .1, W * 1.5) - W * .25, H * (.58 + .1 * hash(i + 30)), 62 * U, "rgba(255,255,255,.85)");
    }
    // cloud floor
    const g = ctx.createLinearGradient(0, G, 0, H); g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, "#CFEFFF");
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath();
    for (let i = -1; i < W / (56 * U) + 2; i++){ const x = i * 56 * U - wrap(cam * W * .15, 56 * U), r = (34 + 8 * Math.sin(i * 1.7 + T * .8)) * U; ctx.moveTo(x + r, G + 16 * U); ctx.arc(x, G + 16 * U, r, 0, TAU); }
    ctx.fill(); ctx.fillStyle = g; ctx.fillRect(0, G + 10 * U, W, H - G);
    ctx.strokeStyle = "rgba(46,123,234,.25)"; ctx.lineWidth = 2 * U; ctx.beginPath(); ctx.moveTo(0, G + 8 * U); ctx.lineTo(W, G + 8 * U); ctx.stroke();
  }
  function balloon(ctx, x, y, s, col){
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = "rgba(26,11,69,.6)"; ctx.lineWidth = s * .06; ctx.beginPath(); ctx.moveTo(-s * .5, s * .5); ctx.lineTo(-s * .25, s * 1.25); ctx.moveTo(s * .5, s * .5); ctx.lineTo(s * .25, s * 1.25); ctx.stroke();
    const env = () => { ctx.beginPath(); ctx.moveTo(0, s * .95); ctx.bezierCurveTo(-s * 1.2, s * .2, -s, -s, 0, -s); ctx.bezierCurveTo(s, -s, s * 1.2, s * .2, 0, s * .95); ctx.closePath(); };
    env(); ctx.fillStyle = col; ctx.fill();
    ctx.save(); env(); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillRect(-s * .18, -s, s * .36, s * 2); ctx.fillRect(-s * .9, -s, s * .2, s * 2); ctx.fillRect(s * .7, -s, s * .2, s * 2); ctx.restore();
    env(); ink(ctx, s * .07);
    ctx.fillStyle = "#B07A4A"; rr(ctx, -s * .28, s * 1.2, s * .56, s * .36, s * .08); ctx.fill(); ink(ctx, s * .06);
    ctx.restore();
  }
  function island(ctx, x, y, U, T){
    ctx.fillStyle = "#A68A6D"; ctx.beginPath(); ctx.moveTo(x - 70 * U, y); ctx.lineTo(x + 70 * U, y); ctx.lineTo(x + 10 * U, y + 60 * U); ctx.lineTo(x - 20 * U, y + 44 * U); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#7BD15C"; ctx.beginPath(); ctx.ellipse(x, y, 74 * U, 14 * U, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 4 * U; ctx.beginPath(); ctx.moveTo(x + 40 * U, y + 6 * U); ctx.lineTo(x + 40 * U, y + 40 * U + Math.sin(T * 3) * 3 * U); ctx.stroke();
    ctx.fillStyle = "#8A5A34"; ctx.fillRect(x - 32 * U, y - 34 * U, 6 * U, 30 * U);
    ctx.fillStyle = "#3E9B5A"; circle(ctx, x - 29 * U, y - 40 * U, 18 * U); ctx.fill(); circle(ctx, x - 18 * U, y - 30 * U, 12 * U); ctx.fill();
  }

  function wRiver(ctx, v){
    const { W, H, T, cam, th, G, U } = v;
    ridge(ctx, W, H, H * .5, 70 * U, 2.2, cam * W * .03, K.hexA(th.fog, .6));   // far mountains
    if (!v.plain){
      for (let i = 0; i < 3; i++){   // floating ribbons
        ctx.strokeStyle = K.hexA([th.neon2, th.accent, th.neon][i], .55); ctx.lineWidth = 6 * U; ctx.lineCap = "round"; ctx.beginPath();
        for (let x = -20; x <= W + 20; x += 14 * U){ const y = H * (.14 + .1 * i) + Math.sin(x / W * TAU * 1.2 + T * .8 + i * 2) * 16 * U; x < 0 ? ctx.moveTo(x, y) : ctx.lineTo(x - cam * W * .04, y); }
        ctx.stroke();
      }
    }
    ridge(ctx, W, H, G - 30 * U, 20 * U, 3, cam * W * .1, "#13605C");   // the far bank
    if (!v.plain) for (let i = 0; i < 9; i++){   // pine trees sway on the bank
      const x = wrap(hash(i) * W * 1.4 - cam * W * .1, W * 1.4) - W * .2, h = (50 + 34 * hash(i + 2)) * U, by = G - 26 * U;
      ctx.save(); ctx.translate(x, by); ctx.rotate(Math.sin(T * 1.1 + i) * .04); ctx.fillStyle = "#0B4A40";
      for (let k = 0; k < 3; k++){ const w = h * (.42 - k * .1), yy = -h * (.25 + k * .27); ctx.beginPath(); ctx.moveTo(-w, yy + h * .3); ctx.lineTo(0, yy - h * .2); ctx.lineTo(w, yy + h * .3); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    if (!v.plain) fireflies(ctx, v, 10, th.neon, H * .35, G - 40 * U);
    // water with moving wave lines, glints and lily pads
    const g = ctx.createLinearGradient(0, G - 6 * U, 0, H); g.addColorStop(0, th.wall); g.addColorStop(1, th.fog); ctx.fillStyle = g; ctx.fillRect(0, G - 6 * U, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = 2 * U;
    for (let j = 0; j < 4; j++){ const y = G + (j + .6) * (H - G) / 4.5; ctx.beginPath(); for (let x = 0; x <= W; x += 12 * U) ctx.lineTo(x, y + Math.sin(x / (30 * U) + T * (1.6 + j * .3) + j - cam * 6) * 3 * U); ctx.stroke(); }
    if (!v.plain){
      for (let i = 0; i < 3; i++){ const x = wrap(hash(i + 70) * W * 1.3 + T * 12 * U - cam * W * .2, W * 1.3) - W * .15, y = G + (.4 + .4 * hash(i + 71)) * (H - G); ctx.fillStyle = "#3FAE6A"; ctx.beginPath(); ctx.ellipse(x, y, 20 * U, 7 * U, 0, .35, TAU - .1); ctx.lineTo(x, y); ctx.closePath(); ctx.fill(); if (i === 1){ ctx.fillStyle = th.neon2; circle(ctx, x - 4 * U, y - 3 * U, 4 * U); ctx.fill(); } }
      for (let i = 0; i < 12; i++){ const a = .5 + .5 * Math.sin(T * 2 + i * 1.7); ctx.fillStyle = "rgba(255,255,255," + (.5 * a) + ")"; ctx.fillRect(wrap(hash(i + 90) * W - cam * W * .2, W), G + hash(i + 91) * (H - G), 10 * U, 2 * U); }
      reeds(ctx, v, 14 * U, -1); reeds(ctx, v, W - 14 * U, 1);
    }
    K.neon(ctx, () => { ctx.beginPath(); for (let x = 0; x <= W; x += 12 * U) ctx.lineTo(x, G - 6 * U + Math.sin(x / (40 * U) + T * 2) * 2 * U); }, th.neon, 2.5 * U);
  }
  function reeds(ctx, v, x, side){
    const { H, T, U } = v;
    for (let i = 0; i < 4; i++){ const bx = x + side * -i * 10 * U, h = (60 + 20 * hash(i + side)) * U, sw = Math.sin(T * 1.3 + i) * 6 * U;
      ctx.strokeStyle = "#1E6B3A"; ctx.lineWidth = 3 * U; ctx.beginPath(); ctx.moveTo(bx, H); ctx.quadraticCurveTo(bx, H - h * .6, bx + sw, H - h); ctx.stroke();
      ctx.fillStyle = "#7A4A2A"; ctx.beginPath(); ctx.ellipse(bx + sw, H - h, 3.5 * U, 10 * U, 0, 0, TAU); ctx.fill(); }
  }

  function wHills(ctx, v){
    const { W, H, T, cam, th, G, U } = v;
    const sx = W * .7 - cam * W * .02, sy = H * .55, sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 150 * U);   // low sun
    sg.addColorStop(0, "rgba(255,220,120,.75)"); sg.addColorStop(1, "rgba(255,220,120,0)"); ctx.fillStyle = sg; ctx.fillRect(sx - 150 * U, sy - 150 * U, 300 * U, 300 * U);
    circle(ctx, sx, sy, 56 * U); ctx.fillStyle = "#FFD27A"; ctx.fill();
    if (!v.plain){
      const rx = W * .34 - cam * W * .03, ry = H * .8;   // rainbow
      ["#FF6B6B", "#FF9F43", "#FFE45C", "#7BD15C", "#5CC8FF", "#B48CFF"].forEach((col, i) => { ctx.strokeStyle = K.hexA(col, .5); ctx.lineWidth = 10 * U; ctx.beginPath(); ctx.arc(rx, ry, H * .52 - i * 10 * U, Math.PI, TAU); ctx.stroke(); });
      for (let i = 0; i < 3; i++) cloud(ctx, wrap(hash(i + 40) * W * 1.3 - T * 10 * U - cam * W * .04, W * 1.3) - W * .15, H * (.16 + .14 * i), 34 * U, "rgba(255,235,245,.75)");
    }
    ridge(ctx, W, H, H * .62, 40 * U, 2, cam * W * .04, K.hexA(th.fog, .8));
    if (!v.plain){   // rainbow-colored round hills
      const cols = ["#FF8FB1", "#FFD27A", "#8FE3A0", "#7FC8FF", "#C9A0FF"];
      for (let i = 0; i < 7; i++){ const x = wrap(i * W * .22 - cam * W * .09, W * 1.54) - W * .2, r = (110 + 40 * hash(i + 12)) * U; ctx.fillStyle = cols[i % 5]; ctx.beginPath(); ctx.ellipse(x, G - 12 * U, r, r * .55, 0, Math.PI, TAU); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 3 * U; ctx.beginPath(); ctx.ellipse(x, G - 12 * U, r * .82, r * .42, 0, Math.PI * 1.15, Math.PI * 1.45); ctx.stroke(); }
    }
    const g = ctx.createLinearGradient(0, G - 16 * U, 0, H); g.addColorStop(0, th.ground); g.addColorStop(1, "#3E8A3A");
    ridge(ctx, W, H, G - 4 * U, 10 * U, 4, cam * W * .15, g);
    if (!v.plain) flowers(ctx, v, G + 4 * U, .15, 16);
    K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(0, G); ctx.lineTo(W, G); }, th.neon, 2.5 * U);
  }
  function flowers(ctx, v, y, par, n){
    const { W, H, T, cam, U, th } = v, cols = [th.neon2, th.accent, "#FFFFFF", th.neon, "#FF8FB1"];
    for (let i = 0; i < n; i++){
      const x = wrap(hash(i + 300) * W * 1.3 - cam * W * par, W * 1.3) - W * .15, by = y + hash(i + 301) * (H - y) * .8, h = (14 + 12 * hash(i + 302)) * U, sw = Math.sin(T * 1.5 + i) * 4 * U;
      ctx.strokeStyle = "#2E7D32"; ctx.lineWidth = 2.5 * U; ctx.beginPath(); ctx.moveTo(x, by); ctx.quadraticCurveTo(x, by - h * .5, x + sw, by - h); ctx.stroke();
      ctx.fillStyle = cols[i % cols.length]; for (let k = 0; k < 5; k++){ const a = k * TAU / 5 + T * .2; circle(ctx, x + sw + Math.cos(a) * 4.5 * U, by - h + Math.sin(a) * 4.5 * U, 3.6 * U); ctx.fill(); }
      ctx.fillStyle = "#FFE45C"; circle(ctx, x + sw, by - h, 2.6 * U); ctx.fill();
    }
  }

  function wTree(ctx, v){
    const { W, H, T, cam, th, G, U } = v;
    if (!v.plain){ ctx.save(); ctx.globalCompositeOperation = "lighter"; for (let i = 0; i < 4; i++){ const x = W * (.1 + .25 * i) - cam * W * .02, a = .05 + .03 * Math.sin(T * .5 + i * 1.7); ctx.fillStyle = "rgba(255,250,200," + a + ")"; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 60 * U, 0); ctx.lineTo(x + 220 * U, G); ctx.lineTo(x + 120 * U, G); ctx.closePath(); ctx.fill(); } ctx.restore(); }
    for (let i = 0; i < 6; i++){ const x = wrap(hash(i + 5) * W * 1.3 - cam * W * .04, W * 1.3) - W * .15, w = (24 + 26 * hash(i + 6)) * U; ctx.fillStyle = "rgba(8,30,18,.55)"; ctx.fillRect(x - w / 2, 0, w, G); }
    if (!v.plain){
      // big trunk with the treehouse
      const tx = W * .84 - cam * W * .08, ty = H * .3;
      ctx.fillStyle = "#5A3A22"; ctx.fillRect(tx - 44 * U, 0, 88 * U, G); ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(tx + 14 * U, 0, 30 * U, G);
      ctx.fillStyle = th.wall; rr(ctx, tx - 80 * U, ty, 150 * U, 84 * U, 8 * U); ctx.fill(); ink(ctx, 4 * U);
      ctx.strokeStyle = "rgba(90,50,20,.45)"; ctx.lineWidth = 2 * U; for (let k = 1; k < 4; k++){ ctx.beginPath(); ctx.moveTo(tx - 78 * U, ty + k * 21 * U); ctx.lineTo(tx + 68 * U, ty + k * 21 * U); ctx.stroke(); }
      ctx.fillStyle = "#8A3D2B"; ctx.beginPath(); ctx.moveTo(tx - 96 * U, ty + 4 * U); ctx.lineTo(tx - 5 * U, ty - 56 * U); ctx.lineTo(tx + 86 * U, ty + 4 * U); ctx.closePath(); ctx.fill(); ink(ctx, 4 * U);
      ctx.save(); ctx.shadowColor = "#FFD27A"; ctx.shadowBlur = 22 * U; ctx.fillStyle = "#FFD27A"; rr(ctx, tx - 56 * U, ty + 20 * U, 34 * U, 30 * U, 5 * U); ctx.fill(); rr(ctx, tx + 12 * U, ty + 20 * U, 34 * U, 30 * U, 5 * U); ctx.fill(); ctx.restore();
      ctx.strokeStyle = "#C9A26B"; ctx.lineWidth = 3 * U; ctx.beginPath(); ctx.moveTo(tx - 30 * U, ty + 84 * U); ctx.lineTo(tx - 30 * U, G); ctx.moveTo(tx - 10 * U, ty + 84 * U); ctx.lineTo(tx - 10 * U, G); for (let y = ty + 100 * U; y < G; y += 20 * U){ ctx.moveTo(tx - 30 * U, y); ctx.lineTo(tx - 10 * U, y); } ctx.stroke();
      // left trunk, branch and a swinging lantern
      const lx = W * .1 - cam * W * .08; ctx.fillStyle = "#4E321E"; ctx.fillRect(lx - 30 * U, 0, 60 * U, G);
      ctx.strokeStyle = "#4E321E"; ctx.lineWidth = 12 * U; ctx.beginPath(); ctx.moveTo(lx, H * .2); ctx.lineTo(lx + 130 * U, H * .16); ctx.stroke();
      ctx.save(); ctx.translate(lx + 110 * U, H * .17); ctx.rotate(Math.sin(T * 1.1) * .16);
      ctx.strokeStyle = OUT; ctx.lineWidth = 2 * U; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 40 * U); ctx.stroke();
      ctx.shadowColor = th.neon2; ctx.shadowBlur = 30 * U; ctx.fillStyle = th.neon2; rr(ctx, -11 * U, 40 * U, 22 * U, 28 * U, 6 * U); ctx.fill(); ctx.shadowBlur = 0; ink(ctx, 3 * U); ctx.restore();
      // leafy canopy along the top
      for (let i = 0; i < 12; i++){ const x = i * W / 10 - wrap(cam * W * .06, W / 10) + Math.sin(T * .7 + i) * 4 * U, r = (40 + 26 * hash(i + 80)) * U; ctx.fillStyle = i % 2 ? "#1F6B3A" : "#2E8B4A"; circle(ctx, x, -6 * U + hash(i + 81) * 20 * U, r); ctx.fill(); }
      fireflies(ctx, v, 14, th.neon, H * .25, G - 20 * U);
    }
    // wooden deck floor
    ctx.fillStyle = th.ground; ctx.fillRect(0, G, W, H - G); ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.fillRect(0, G + (H - G) * .5, W, (H - G) * .5);
    ctx.strokeStyle = "rgba(40,20,10,.45)"; ctx.lineWidth = 2 * U; const pw = 70 * U, off = wrap(cam * W * .2, pw);
    for (let x = -off; x < W; x += pw){ ctx.beginPath(); ctx.moveTo(x, G); ctx.lineTo(x - 10 * U, H); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, G + (H - G) * .5); ctx.lineTo(W, G + (H - G) * .5); ctx.stroke();
    K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(0, G); ctx.lineTo(W, G); }, th.neon2, 2.5 * U);
  }

  function wPin(ctx, v){
    const { W, H, T, cam, th, G, U } = v, windy = v.F.wind ? 1.7 : 1;
    for (let i = 0; i < 4; i++) cloud(ctx, wrap(hash(i + 60) * W * 1.3 - T * 12 * windy * U - cam * W * .04, W * 1.3) - W * .15, H * (.12 + .12 * i), (30 + 12 * hash(i)) * U, "rgba(255,255,255,.8)");
    ridge(ctx, W, H, H * .62, 36 * U, 1.6, cam * W * .04, K.hexA(th.fog, .55));
    ridge(ctx, W, H, H * .74, 26 * U, 2.4, cam * W * .08, "#46A85A");
    if (!v.plain){
      const cols = [th.neon2, th.neon, th.accent, th.wall];
      [[.08, 120, 30], [.28, 92, 24], [.5, 140, 36], [.7, 100, 26], [.92, 130, 32]].forEach(([fx, hh, s], i) => {
        const x = fx * W - cam * W * .12, by = G - 4 * U, h = hh * U, r = s * U;
        ctx.strokeStyle = "#E8E2D0"; ctx.lineWidth = 5 * U; ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by - h); ctx.stroke();
        ctx.save(); ctx.translate(x, by - h); ctx.rotate(T * (1.3 + .35 * i) * windy * (i % 2 ? -1 : 1));
        for (let k = 0; k < 4; k++){ ctx.rotate(Math.PI / 2); ctx.fillStyle = cols[(k + i) % 4]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * .2, -r); ctx.quadraticCurveTo(r * .9, -r * .8, r, -r * .25); ctx.closePath(); ctx.fill(); ink(ctx, 2.5 * U); }
        ctx.fillStyle = "#FFFFFF"; circle(ctx, 0, 0, 4 * U); ctx.fill(); ink(ctx, 2 * U); ctx.restore();
      });
      ctx.save(); ctx.globalAlpha = .8; for (let i = 0; i < 10; i++){ const p = (T * .08 * windy + hash(i + 400)) % 1, x = wrap(hash(i + 401) * W + p * W * .6, W), y = H * .2 + p * (G - H * .2) + Math.sin(T * 2 + i) * 10 * U; ctx.fillStyle = [th.neon2, "#FFFFFF", th.accent][i % 3]; ctx.beginPath(); ctx.ellipse(x, y, 5 * U, 2.6 * U, T * 2 + i, 0, TAU); ctx.fill(); } ctx.restore();
    }
    const g = ctx.createLinearGradient(0, G, 0, H); g.addColorStop(0, th.ground); g.addColorStop(1, "#2F8A44"); ctx.fillStyle = g; ctx.fillRect(0, G, W, H - G);
    if (!v.plain) flowers(ctx, v, G + 6 * U, .2, 18);
    K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(0, G); ctx.lineTo(W, G); }, th.neon, 2.5 * U);
  }
  const WORLDS = { space:wSpace, sky:wSky, river:wRiver, hills:wHills, treehouse:wTree, pinwheel:wPin };
  function drawWorld(ctx, v){ K.paintSky(ctx, v.W, v.H, v.c, v.T * 1000); (WORLDS[v.world] || wSpace)(ctx, v); }

  /* ---------- heroes (drawn in a 100-unit box: x -50..50, y -110..0, origin at the feet) ---------- */
  const HOVER = { rocket:1, kite:1, robot:1 };
  const HEROES = {
    rocket(ctx, o){
      const f = .85 + .2 * Math.sin(o.t * 38) + .1 * Math.sin(o.t * 21 + 1);
      ctx.fillStyle = "#FF8A3D"; ctx.beginPath(); ctx.moveTo(-12, -26); ctx.quadraticCurveTo(-10, -8, 0, -26 + 28 * f); ctx.quadraticCurveTo(10, -8, 12, -26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFE45C"; ctx.beginPath(); ctx.moveTo(-6, -26); ctx.quadraticCurveTo(-5, -14, 0, -26 + 17 * f); ctx.quadraticCurveTo(5, -14, 6, -26); ctx.closePath(); ctx.fill();
      [-1, 1].forEach((s) => { ctx.fillStyle = RED; ctx.beginPath(); ctx.moveTo(s * 17, -54); ctx.lineTo(s * 34, -32); ctx.quadraticCurveTo(s * 36, -22, s * 26, -24); ctx.lineTo(s * 17, -30); ctx.closePath(); ctx.fill(); ink(ctx, 4.5); });
      const body = () => { ctx.beginPath(); ctx.moveTo(0, -110); ctx.bezierCurveTo(30, -96, 28, -50, 19, -28); ctx.lineTo(-19, -28); ctx.bezierCurveTo(-28, -50, -30, -96, 0, -110); ctx.closePath(); };
      glowFill(ctx, body, "#F7F6FF", o);
      ctx.save(); body(); ctx.clip(); ctx.fillStyle = RED; ctx.fillRect(-40, -114, 80, 26); ctx.fillRect(-40, -36, 80, 8); ctx.fillStyle = "rgba(90,70,160,.15)"; ctx.fillRect(7, -114, 40, 90); ctx.restore();
      body(); ink(ctx);
      ctx.fillStyle = RED; rr(ctx, -3.5, -46, 7, 22, 3); ctx.fill(); ink(ctx, 3.5);
      circle(ctx, 0, -64, 13); ctx.fillStyle = "#3FA9F5"; ctx.fill(); ink(ctx, 4.5);
      ctx.fillStyle = OUT; circle(ctx, -4.5, -66, 2.3); ctx.fill(); circle(ctx, 4.5, -66, 2.3); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -63, 5, .2 * Math.PI, .8 * Math.PI); ink(ctx, 2.2);
      ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.ellipse(-5, -70, 3.5, 2, -.6, 0, TAU); ctx.fill();
    },
    boat(ctx, o){
      ctx.rotate(Math.sin(o.t * 2.2) * .06);
      ctx.fillStyle = "#8A5A34"; rr(ctx, -3, -104, 6, 74, 2); ctx.fill(); ink(ctx, 3);
      const fw = Math.sin(o.t * 7); ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.moveTo(3, -104); ctx.quadraticCurveTo(14, -108 + fw * 3, 25, -100 + fw * 2); ctx.quadraticCurveTo(14, -96 - fw * 2, 3, -94); ctx.closePath(); ctx.fill(); ink(ctx, 3);
      ctx.fillStyle = "#E9E5FF"; ctx.beginPath(); ctx.moveTo(-5, -86); ctx.lineTo(-5, -40); ctx.lineTo(-32, -42); ctx.quadraticCurveTo(-22, -66, -5, -86); ctx.closePath(); ctx.fill(); ink(ctx, 4);
      const sail = () => { ctx.beginPath(); ctx.moveTo(5, -94); ctx.quadraticCurveTo(34, -72, 44, -40); ctx.lineTo(5, -40); ctx.closePath(); };
      glowFill(ctx, sail, "#FFFFFF", o); sail(); ink(ctx, 4.5);
      starPath(ctx, 19, -56, 9, .48); ctx.fillStyle = "#FFD23F"; ctx.fill(); ink(ctx, 2.5);
      const hull = () => { ctx.beginPath(); ctx.moveTo(-52, -36); ctx.lineTo(52, -36); ctx.quadraticCurveTo(48, -4, 30, -2); ctx.lineTo(-30, -2); ctx.quadraticCurveTo(-48, -4, -52, -36); ctx.closePath(); };
      glowFill(ctx, hull, RED, o);
      ctx.save(); hull(); ctx.clip(); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-60, -31, 120, 7); ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fillRect(-60, -36, 120, 4); ctx.restore();
      hull(); ink(ctx);
      ctx.fillStyle = OUT; circle(ctx, -11, -15, 3); ctx.fill(); circle(ctx, 11, -15, 3); ctx.fill();
      ctx.fillStyle = "#fff"; circle(ctx, -10, -16, 1); ctx.fill(); circle(ctx, 12, -16, 1); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -13, 6, .15 * Math.PI, .85 * Math.PI); ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.stroke();
    },
    kite(ctx, o){
      const back = -(o.face || 1), C = -72;
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, -22);
      const pts = [];
      for (let i = 1; i <= 16; i++){ const k = i / 16, x = back * i * 2.6 - o.tilt * 50 * k + Math.sin(o.t * 6 - i * .7) * 6 * k, y = -22 + i * 2.1; ctx.lineTo(x, y); pts.push([x, y]); }
      ctx.stroke();
      [[4, "#FF5C8A"], [9, "#FFD23F"], [15, "#5CF2FF"]].forEach(([i, col]) => { const [x, y] = pts[i]; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y - 5); ctx.lineTo(x - 7, y + 5); ctx.closePath(); ctx.moveTo(x, y); ctx.lineTo(x + 7, y - 5); ctx.lineTo(x + 7, y + 5); ctx.closePath(); ctx.fill(); ink(ctx, 1.8); });
      const dia = () => { ctx.beginPath(); ctx.moveTo(0, -114); ctx.lineTo(38, C); ctx.lineTo(0, -22); ctx.lineTo(-38, C); ctx.closePath(); };
      glowFill(ctx, dia, "#2EC4B6", o);
      ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.moveTo(0, -114); ctx.lineTo(38, C); ctx.lineTo(0, C); ctx.closePath(); ctx.moveTo(-38, C); ctx.lineTo(0, -22); ctx.lineTo(0, C); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(122,74,42,.85)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -112); ctx.lineTo(0, -24); ctx.moveTo(-36, C); ctx.lineTo(36, C); ctx.stroke();
      dia(); ink(ctx);
      ctx.fillStyle = "#FFF6E0"; circle(ctx, 0, C + 2, 13); ctx.fill(); ink(ctx, 3);
      ctx.fillStyle = OUT; circle(ctx, -5, C, 2.4); ctx.fill(); circle(ctx, 5, C, 2.4); ctx.fill();
      ctx.beginPath(); ctx.arc(0, C + 3, 5, .15 * Math.PI, .85 * Math.PI); ink(ctx, 2.2);
      ctx.fillStyle = "rgba(255,92,138,.5)"; circle(ctx, -9, C + 5, 2.5); ctx.fill(); circle(ctx, 9, C + 5, 2.5); ctx.fill();
    },
    robot(ctx, o){
      const f = .8 + .25 * Math.sin(o.t * 40);
      [-13, 13].forEach((x) => { ctx.fillStyle = "#5CF2FF"; ctx.beginPath(); ctx.moveTo(x - 6, -10); ctx.quadraticCurveTo(x, -10 + 22 * f, x + 6, -10); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(x - 3, -10); ctx.quadraticCurveTo(x, -10 + 12 * f, x + 3, -10); ctx.closePath(); ctx.fill(); });
      ctx.fillStyle = "#6B6790"; rr(ctx, -22, -22, 16, 12, 4); ctx.fill(); ink(ctx, 4); rr(ctx, 6, -22, 16, 12, 4); ctx.fill(); ink(ctx, 4);
      [-1, 1].forEach((s) => { ctx.save(); ctx.translate(s * 30, -58); ctx.rotate(-s * (.2 + 2.3 * o.sq) + Math.sin(o.t * 3 + s) * .06); ctx.fillStyle = "#C9CEDD"; rr(ctx, -5, 0, 10, 24, 5); ctx.fill(); ink(ctx, 3.5); circle(ctx, 0, 27, 6); ctx.fill(); ink(ctx, 3.5); ctx.restore(); });
      const body = () => rr(ctx, -28, -66, 56, 46, 14);
      glowFill(ctx, body, "#D5DAE8", o);
      ctx.save(); body(); ctx.clip(); ctx.fillStyle = "rgba(60,50,120,.13)"; ctx.fillRect(10, -70, 30, 60); ctx.restore(); body(); ink(ctx);
      ctx.fillStyle = "#3B3760"; rr(ctx, -15, -55, 30, 18, 5); ctx.fill();
      ["#FF5C8A", "#FFD23F", "#5CF2FF"].forEach((col, i) => { ctx.fillStyle = col; circle(ctx, -8 + i * 8, -46, 3); ctx.fill(); });
      const head = () => rr(ctx, -27, -104, 54, 38, 13);
      glowFill(ctx, head, "#E4E8F2", o); head(); ink(ctx);
      ctx.fillStyle = "#123049"; rr(ctx, -21, -97, 42, 21, 9); ctx.fill();
      ctx.save(); ctx.shadowColor = "#5CF2FF"; ctx.shadowBlur = o.glow; ctx.fillStyle = "#5CF2FF"; rr(ctx, -19, -95, 38, 17, 8); ctx.fill(); ctx.restore();
      const look = clamp(o.tilt * 24, -7, 7); ctx.fillStyle = OUT; circle(ctx, -7 + look, -86.5, 3.4); ctx.fill(); circle(ctx, 7 + look, -86.5, 3.4); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -104); ctx.lineTo(0, -116); ink(ctx, 3);
      const p = .5 + .5 * Math.sin(o.t * 3); circle(ctx, 0, -118, 5); ctx.fillStyle = "#FF5C8A"; ctx.fill(); ctx.save(); ctx.globalAlpha = p; ctx.shadowColor = "#FFE45C"; ctx.shadowBlur = o.glow; ctx.fillStyle = "#FFE45C"; ctx.fill(); ctx.restore(); circle(ctx, 0, -118, 5); ink(ctx, 2.5);
    },
    explorer(ctx, o){
      ctx.scale(o.face || 1, 1);
      const mv = Math.min(1, o.speed * 5), sw = Math.sin(o.run) * mv, up = o.sq;
      [-1, 1].forEach((j) => { const hip = j * 6, a = j * sw * .6, fx = hip + Math.sin(a) * 22, fy = -30 + Math.cos(a) * 22;
        ctx.beginPath(); ctx.moveTo(hip, -30); ctx.lineTo(fx, fy); ctx.strokeStyle = OUT; ctx.lineWidth = 10; ctx.lineCap = "round"; ctx.stroke(); ctx.strokeStyle = "#2A3A6E"; ctx.lineWidth = 6; ctx.stroke();
        ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.ellipse(fx + 3, fy + 1, 8.5, 5, 0, 0, TAU); ctx.fill(); ink(ctx, 3); ctx.fillStyle = RED; ctx.fillRect(fx - 1, fy - 1, 7, 2.5); });
      ctx.fillStyle = "#FF8A3D"; rr(ctx, -25, -62, 14, 30, 5); ctx.fill(); ink(ctx, 4);
      const torso = () => rr(ctx, -15, -61, 30, 34, 10);
      glowFill(ctx, torso, "#2F7CF6", o); torso(); ink(ctx);
      ctx.strokeStyle = "#B85A1E"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-11, -60); ctx.lineTo(-4, -30); ctx.stroke();
      [-1, 1].forEach((j) => { const sx = j * 13, a = up > .05 ? Math.PI - j * .5 : -j * sw * .8 + .15 * j, ex = sx + Math.sin(a) * 20, ey = -55 + Math.cos(a) * 20;
        ctx.beginPath(); ctx.moveTo(sx, -55); ctx.lineTo(ex, ey); ctx.strokeStyle = OUT; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = SKIN; ctx.lineWidth = 5; ctx.stroke(); });
      circle(ctx, 0, -78, 17); ctx.fillStyle = SKIN; ctx.fill(); ink(ctx, 4.5);
      circle(ctx, -9, -76, 4); ctx.fill(); ink(ctx, 2.5);
      ctx.fillStyle = OUT; circle(ctx, 4, -79, 2.4); ctx.fill(); circle(ctx, 11, -79, 2.4); ctx.fill();
      ctx.beginPath(); ctx.arc(7, -73, 4.5, .15 * Math.PI, .85 * Math.PI); ink(ctx, 2.2);
      ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.ellipse(0, -88, 25, 5.5, 0, 0, TAU); ctx.fill(); ink(ctx, 4);
      ctx.beginPath(); ctx.moveTo(-15, -89); ctx.quadraticCurveTo(-15, -106, 0, -106); ctx.quadraticCurveTo(15, -106, 15, -89); ctx.closePath(); ctx.fill(); ink(ctx, 4);
      ctx.fillStyle = "#8A5A34"; ctx.fillRect(-14, -94, 28, 4.5);
    },
    plain(ctx, o){
      const cy = -38;
      ctx.save(); ctx.translate(0, cy); ctx.rotate(o.roll);
      const ball = () => { ctx.beginPath(); for (let i = 0; i < 14; i++){ const a = i / 14 * TAU, r = 36 * (.9 + .12 * hash(i + 7)); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); };
      glowFill(ctx, ball, "#F4EBD0", o); ball(); ink(ctx);
      ctx.strokeStyle = "rgba(120,100,60,.38)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-22, -10); ctx.lineTo(-6, -2); ctx.lineTo(4, -18); ctx.moveTo(8, 10); ctx.lineTo(22, 2); ctx.lineTo(26, 16); ctx.moveTo(-18, 18); ctx.lineTo(-4, 14); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = OUT; circle(ctx, -10, cy - 5, 3.6); ctx.fill(); circle(ctx, 10, cy - 5, 3.6); ctx.fill();
      ctx.beginPath(); ctx.arc(0, cy + 1, 7, .2 * Math.PI, .8 * Math.PI); ink(ctx, 3);
    },
  };

  /** The hero plus its shadow, its catch glow, its ride (wave or raft) and its shield bubble. */
  function drawHero(ctx, v, s, catchHalf){
    const { U, G, T, th, heroH } = v, x = s.hx * v.W, kind = v.hero, k = heroH / 100;
    const lift = (HOVER[kind] ? (7 + 3 * Math.sin(T * 3)) * U : Math.abs(Math.sin(T * 2)) * 1.5 * U) + Math.sin(Math.PI * clamp(s.sq, 0, 1)) * 8 * U;
    const sink = kind === "boat" && v.world === "river" ? 6 * U : 0;
    ctx.fillStyle = "rgba(0,0,20,.28)"; ctx.beginPath(); ctx.ellipse(x, G + 2 * U, heroH * .42, heroH * .07, 0, 0, TAU); ctx.fill();
    // catch glow: a soft neon bowl over the hero's head shows how wide it catches
    const cy = G - heroH * 1.08, wide = !!s.power.wide, cc = wide ? th.accent : th.neon;
    ctx.save(); ctx.globalAlpha = wide ? .75 : .45; const gg = ctx.createRadialGradient(x, cy, 0, x, cy, catchHalf); gg.addColorStop(0, K.hexA(cc, .35)); gg.addColorStop(1, K.hexA(cc, 0)); ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(x, cy, catchHalf, 14 * U, 0, 0, TAU); ctx.fill();
    K.neon(ctx, () => { ctx.beginPath(); ctx.ellipse(x, cy, catchHalf, 9 * U, 0, .1, Math.PI - .1); }, cc, 2.5 * U); ctx.restore();
    if (kind === "boat" && v.world !== "river"){   // a magic wave carries the boat on dry worlds
      ctx.save(); ctx.translate(x, G); ctx.fillStyle = "#4FB6FF"; ctx.beginPath(); ctx.ellipse(0, 0, 62 * k, 11 * k, 0, Math.PI, TAU); ctx.fill(); ink(ctx, 3 * k);
      ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2.5 * k; ctx.beginPath(); for (let i = -50; i <= 50; i += 5) ctx.lineTo(i * k, -4 * k + Math.sin(i * .2 + T * 5) * 2 * k); ctx.stroke(); ctx.restore();
    }
    if (v.world === "river" && (kind === "explorer" || kind === "plain")){   // a little raft on the river
      ctx.save(); ctx.translate(x, G - 2 * U + Math.sin(T * 2) * 1.5 * U); ctx.fillStyle = "#B07A4A"; for (let i = -2; i <= 2; i++){ rr(ctx, i * 14 * k - 7 * k, -6 * k, 13 * k, 12 * k, 5 * k); ctx.fill(); ink(ctx, 2.5 * k); } ctx.restore();
    }
    ctx.save(); ctx.translate(x, G - lift + sink - (v.world === "river" && (kind === "explorer" || kind === "plain") ? 6 * U : 0));
    if (s.inv > 0 && s.phase !== "done") ctx.globalAlpha = .62;
    const rot = s.tilt + Math.sin(T * 26) * .3 * s.wob;
    ctx.translate(0, -heroH * .45); ctx.rotate(rot); ctx.translate(0, heroH * .45);
    ctx.scale(k * (1 + .14 * s.sq), k * (1 - .16 * s.sq));
    HEROES[kind](ctx, { t:T, neon:th.neon, glow:(v.F.glow ? 26 : 12) * U, face:s.face, tilt:s.tilt, sq:s.sq, speed:Math.abs(s.vel), run:s.run, roll:s.hx * v.W / (36 * k) });
    ctx.restore();
    if (s.power.shield){   // shield bubble
      const by = G - heroH * .5, br = heroH * .7; ctx.save(); const bg = ctx.createRadialGradient(x, by, br * .6, x, by, br); bg.addColorStop(0, "rgba(92,242,255,0)"); bg.addColorStop(1, "rgba(92,242,255,.22)"); ctx.fillStyle = bg; circle(ctx, x, by, br); ctx.fill();
      ctx.strokeStyle = "rgba(92,242,255,.75)"; ctx.lineWidth = 3 * U; ctx.stroke(); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.arc(x, by, br * .86, T * 1.5, T * 1.5 + .9); ctx.stroke(); ctx.restore();
    }
  }

  /* ---------- falling things: items, power-ups, hazards ---------- */
  const ITEM = { norm:{ pts:10, r:17 }, gold:{ pts:50, r:21 }, rainbow:{ pts:30, r:19 }, giant:{ pts:100, r:38 } };
  const POWERS = {
    magnet:{ name:"Magnet!", color:"#FF5C8A", dur:8 },
    wide:{ name:"Wide catch!", color:"#2FCB86", dur:10 },
    slow:{ name:"Slow time!", color:"#8D7BFF", dur:6 },
    double:{ name:"Double points!", color:"#FFA41B", dur:10 },
    shield:{ name:"Shield!", color:"#3FA9F5", dur:15 },
  };
  function itemColor(kind, sub, T, id){
    if (sub === "rainbow") return "hsl(" + Math.round((T * 140 + id * 47) % 360) + ",95%,62%)";
    if (sub === "gold") return "#FFE98A";
    return kind === "gem" ? "#4FB6FF" : "#FFD23F";
  }
  /** A star or gem shape at the origin, radius r, with an outline, a shine and an optional face. */
  function itemShape(ctx, kind, r, fill, face){
    if (kind === "gem"){ ctx.beginPath(); ctx.moveTo(-.55 * r, -.78 * r); ctx.lineTo(.55 * r, -.78 * r); ctx.lineTo(r, -.2 * r); ctx.lineTo(0, r); ctx.lineTo(-r, -.2 * r); ctx.closePath(); }
    else starPath(ctx, 0, 0, r * 1.05, .52);
    ctx.fillStyle = fill; ctx.fill(); ctx.lineJoin = "round"; ctx.lineWidth = Math.max(1.5, r * .15); ctx.strokeStyle = OUT; ctx.stroke();
    if (kind === "gem"){ ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.beginPath(); ctx.moveTo(-.55 * r, -.78 * r); ctx.lineTo(.55 * r, -.78 * r); ctx.lineTo(.32 * r, -.2 * r); ctx.lineTo(-.32 * r, -.2 * r); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(26,11,69,.35)"; ctx.lineWidth = r * .06; ctx.beginPath(); ctx.moveTo(-.32 * r, -.2 * r); ctx.lineTo(0, r); ctx.lineTo(.32 * r, -.2 * r); ctx.stroke(); }
    else { ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); ctx.ellipse(-.22 * r, -.32 * r, .17 * r, .09 * r, -.6, 0, TAU); ctx.fill(); }
    if (face){ ctx.fillStyle = OUT; circle(ctx, -.2 * r, -.02 * r, .085 * r); ctx.fill(); circle(ctx, .2 * r, -.02 * r, .085 * r); ctx.fill(); ctx.beginPath(); ctx.arc(0, .08 * r, .16 * r, .2 * Math.PI, .8 * Math.PI); ctx.lineWidth = r * .07; ctx.strokeStyle = OUT; ctx.stroke(); }
  }
  function powerIcon(ctx, sub, r){
    ctx.save(); ctx.strokeStyle = "#fff"; ctx.fillStyle = "#fff"; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = r * .2;
    if (sub === "magnet"){ ctx.beginPath(); ctx.moveTo(-.4 * r, -.45 * r); ctx.lineTo(-.4 * r, 0); ctx.arc(0, 0, .4 * r, Math.PI, 0, true); ctx.lineTo(.4 * r, -.45 * r); ctx.stroke(); ctx.strokeStyle = OUT; ctx.lineWidth = r * .1; ctx.beginPath(); ctx.moveTo(-.52 * r, -.3 * r); ctx.lineTo(-.28 * r, -.3 * r); ctx.moveTo(.28 * r, -.3 * r); ctx.lineTo(.52 * r, -.3 * r); ctx.stroke(); }
    else if (sub === "wide"){ ctx.beginPath(); ctx.moveTo(-.58 * r, 0); ctx.lineTo(.58 * r, 0); ctx.moveTo(-.32 * r, -.26 * r); ctx.lineTo(-.58 * r, 0); ctx.lineTo(-.32 * r, .26 * r); ctx.moveTo(.32 * r, -.26 * r); ctx.lineTo(.58 * r, 0); ctx.lineTo(.32 * r, .26 * r); ctx.stroke(); }
    else if (sub === "slow"){ ctx.lineWidth = r * .14; circle(ctx, 0, 0, .5 * r); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -.32 * r); ctx.moveTo(0, 0); ctx.lineTo(.24 * r, .1 * r); ctx.stroke(); }
    else if (sub === "double"){ ctx.font = Math.round(r * .82) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = r * .14; ctx.strokeStyle = OUT; ctx.strokeText("x2", 0, r * .06); ctx.fillText("x2", 0, r * .06); }
    else { ctx.beginPath(); ctx.moveTo(0, -.58 * r); ctx.quadraticCurveTo(.4 * r, -.42 * r, .5 * r, -.4 * r); ctx.lineTo(.45 * r, .05 * r); ctx.quadraticCurveTo(.35 * r, .45 * r, 0, .62 * r); ctx.quadraticCurveTo(-.35 * r, .45 * r, -.45 * r, .05 * r); ctx.lineTo(-.5 * r, -.4 * r); ctx.quadraticCurveTo(-.4 * r, -.42 * r, 0, -.58 * r); ctx.fill(); }
    ctx.restore();
  }
  function powerBubble(ctx, sub, r, T){
    const col = POWERS[sub].color;
    const hg = ctx.createRadialGradient(0, 0, r * .6, 0, 0, r * 2); hg.addColorStop(0, K.hexA(col, .45)); hg.addColorStop(1, K.hexA(col, 0)); ctx.fillStyle = hg; ctx.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    ctx.save(); ctx.setLineDash([r * .35, r * .3]); ctx.lineDashOffset = -T * r * 1.2; ctx.strokeStyle = K.hexA(col, .9); ctx.lineWidth = r * .1; circle(ctx, 0, 0, r * 1.32); ctx.stroke(); ctx.restore();
    const bg = ctx.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r); bg.addColorStop(0, "#FFFFFF"); bg.addColorStop(.35, col); bg.addColorStop(1, col);
    circle(ctx, 0, 0, r); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = r * .13; ctx.strokeStyle = OUT; ctx.stroke();
    powerIcon(ctx, sub, r);
  }
  function drawHazard(ctx, e, r, v){
    const T = v.T;
    if (v.obsKind === "rock"){
      ctx.save(); ctx.rotate(e.rot);
      const rock = () => { ctx.beginPath(); for (let i = 0; i < 9; i++){ const a = i / 9 * TAU, q = r * (.82 + .22 * hash(e.id * 13 + i)); ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); } ctx.closePath(); };
      rock(); ctx.lineWidth = r * .24; ctx.strokeStyle = OUT; ctx.lineJoin = "round"; ctx.stroke();
      const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, "#B3A397"); g.addColorStop(1, "#5E5048"); rock(); ctx.fillStyle = g; ctx.fill();
      ctx.fillStyle = "rgba(40,28,24,.4)"; [[-.3, -.2, .22], [.3, .25, .16], [.25, -.35, .12]].forEach(([x, y, q]) => { ctx.beginPath(); ctx.ellipse(x * r, y * r, q * r, q * r * .8, 0, 0, TAU); ctx.fill(); });
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.ellipse(-r * .3, -r * .45, r * .25, r * .1, -.5, 0, TAU); ctx.fill();
    } else {
      for (let i = 0; i < 3; i++){ const p = (T * 1.6 + i * .33 + e.id * .1) % 1; ctx.fillStyle = "rgba(150,200,255," + (.8 * (1 - p)) + ")"; ctx.beginPath(); ctx.ellipse((-.4 + .4 * i) * r, r * (.5 + p * .8), r * .06, r * .13, 0, 0, TAU); ctx.fill(); }
      const puff = () => { ctx.beginPath(); [[-.5, .12, .45], [0, -.2, .6], [.52, .06, .46], [-.15, .32, .42], [.28, .3, .4]].forEach(([x, y, q]) => { ctx.moveTo(x * r + q * r, y * r); ctx.arc(x * r, y * r, q * r, 0, TAU); }); };
      puff(); ctx.lineWidth = r * .22; ctx.strokeStyle = OUT; ctx.stroke();
      const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#B2AAD6"); g.addColorStop(1, "#6E6699"); puff(); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = r * .07; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(-.22 * r, -.02 * r, .1 * r, Math.PI * 1.1, Math.PI * 1.9); ctx.moveTo(.32 * r, -.02 * r); ctx.arc(.22 * r, -.02 * r, .1 * r, Math.PI * 1.1 + Math.PI * .8, Math.PI * 1.9 + Math.PI * .8, true); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, .26 * r, .09 * r, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    }
  }
  /** Everything that falls, with the hazard warning markers at the top edge. */
  function drawEnts(ctx, v, s){
    const { W, H, U, T } = v;
    if (s.power.magnet){ ctx.save(); ctx.setLineDash([6 * U, 8 * U]); ctx.lineDashOffset = T * 40 * U; ctx.strokeStyle = K.hexA(POWERS.magnet.color, .35); ctx.lineWidth = 2 * U; s.ents.forEach((e) => { if (e.kind === "item" && e.y > .15){ ctx.beginPath(); ctx.moveTo(e.x * W, e.y * H); ctx.lineTo(s.hx * W, v.G - v.heroH); ctx.stroke(); } }); ctx.restore(); }
    for (const e of s.ents){
      const x = e.x * W, y = e.y * H, r = e.r * U;
      const wy = Math.min(v.top + 66 * v.ui, v.H * .4), ws = 13 * v.ui;
      if (e.kind === "hazard" && y + r < wy - ws){   // a soft warning marker (under the panels) before a hazard drops in
        const a = .65 + .25 * Math.sin(T * 6);
        ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = "#FFB020"; ctx.beginPath(); ctx.moveTo(x, wy - ws); ctx.lineTo(x + ws, wy + ws * .8); ctx.lineTo(x - ws, wy + ws * .8); ctx.closePath(); ctx.fill(); ink(ctx, 2.5 * v.ui);
        ctx.fillStyle = OUT; ctx.font = Math.round(ws * 1.1) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("!", x, wy + ws * .2); ctx.restore();
      }
      if (y < -r * 2) continue;
      ctx.save(); ctx.translate(x, y);
      if (e.kind === "hazard") drawHazard(ctx, e, r, v);
      else if (e.kind === "power"){ const p = 1 + .07 * Math.sin(T * 5 + e.id); ctx.scale(p, p); powerBubble(ctx, e.sub, r, T); }
      else {
        const col = itemColor(v.itemKind, e.sub, T, e.id), pulse = .7 + .3 * Math.sin(T * 5 + e.id), gr = r * (e.sub === "norm" ? 2 : 2.6);
        const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, gr); hg.addColorStop(0, col.startsWith("hsl") ? "rgba(255,255,255,.4)" : K.hexA(col, (v.F.glow ? .6 : .4) * pulse)); hg.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = hg; ctx.fillRect(-gr, -gr, gr * 2, gr * 2);
        if (e.sub === "gold" || e.sub === "giant"){ ctx.save(); ctx.rotate(T * 1.5); ctx.fillStyle = "rgba(255,240,170,.45)"; for (let i = 0; i < 8; i++){ ctx.rotate(TAU / 8); ctx.beginPath(); ctx.moveTo(-r * .12, -r * 1.1); ctx.lineTo(0, -r * 1.9); ctx.lineTo(r * .12, -r * 1.1); ctx.closePath(); ctx.fill(); } ctx.restore(); }
        ctx.rotate(e.rot);
        itemShape(ctx, v.itemKind, r, col, true);
        if (e.sub === "giant"){ ctx.rotate(-e.rot); ctx.font = Math.round(r * .45) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = r * .12; ctx.strokeStyle = OUT; ctx.strokeText("x10", 0, r * 1.35); ctx.fillStyle = "#FFE45C"; ctx.fillText("x10", 0, r * 1.35); }
      }
      ctx.restore();
    }
  }

  /* ---------- in-canvas UI: goal bar, combo meter, hearts, power-up timers ---------- */
  function panel(ctx, x, y, w, h, ui){ rr(ctx, x, y, w, h, 10 * ui); ctx.fillStyle = "rgba(10,6,30,.66)"; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 1.5 * ui; ctx.stroke(); }
  function text(ctx, s, x, y, size, color, align){ ctx.font = Math.round(size) + "px " + K.FONT; ctx.textAlign = align || "left"; ctx.textBaseline = "middle"; ctx.lineWidth = size * .2; ctx.strokeStyle = "rgba(10,6,30,.9)"; ctx.lineJoin = "round"; ctx.strokeText(s, x, y); ctx.fillStyle = color; ctx.fillText(s, x, y); }
  function drawUI(ctx, v, s){
    const { W, H, ui, top, th, T } = v, MC = ["#FFFFFF", th.neon, "#FFE45C", th.neon2, "#FFB020"];
    // goal / shower panel, top-left
    const gw = 152 * ui, gh = 34 * ui, gx = 10 * ui, gy = top;
    panel(ctx, gx, gy, gw, gh, ui);
    const bx = gx + 34 * ui, bw = gw - 34 * ui - 50 * ui, by = gy + gh / 2 - 5 * ui;
    let frac, label;
    if (s.phase === "shower"){ frac = clamp(s.showerT / 10, 0, 1); label = Math.ceil(Math.max(0, s.showerT)) + "s"; }
    else { frac = clamp(s.goalShown / Math.max(1, s.goal), 0, 1); label = Math.min(s.goal, Math.round(s.goalShown)) + "/" + s.goal; }
    ctx.save(); ctx.translate(gx + 18 * ui, gy + gh / 2); itemShape(ctx, v.itemKind, 10 * ui, itemColor(v.itemKind, "norm"), false); ctx.restore();
    rr(ctx, bx, by, bw, 10 * ui, 5 * ui); ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fill();
    if (frac > 0){ rr(ctx, bx, by, Math.max(10 * ui, bw * frac), 10 * ui, 5 * ui); const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0); bg.addColorStop(0, th.neon); bg.addColorStop(1, s.phase === "shower" ? "#FFE45C" : th.neon2); ctx.fillStyle = bg; ctx.fill(); }
    text(ctx, label, gx + gw - 8 * ui, gy + gh / 2 + ui, 13 * ui, "#FFFFFF", "right");
    // combo meter, top-right (under the page's buttons)
    const cw = 120 * ui, ch = 46 * ui, cx = W - 10 * ui - cw, cy = top, shake = Math.sin(T * 40) * 4 * ui * s.meterShake;
    panel(ctx, cx + shake, cy, cw, ch, ui);
    const shower = s.phase === "shower";
    text(ctx, "Combo", cx + shake + 10 * ui, cy + 15 * ui, 10 * ui, "rgba(255,255,255,.7)");
    text(ctx, "x" + s.mult, cx + shake + cw - 10 * ui, cy + 17 * ui, (18 + s.mult * 1.5) * ui, MC[s.mult - 1], "right");
    const mx = cx + shake + 10 * ui, mw = cw - 20 * ui, my = cy + ch - 13 * ui, mf = s.mult >= 5 ? 1 : (s.combo % 5) / 5;
    rr(ctx, mx, my, mw, 7 * ui, 3.5 * ui); ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fill();
    if (mf > 0){ rr(ctx, mx, my, Math.max(7 * ui, mw * mf), 7 * ui, 3.5 * ui); ctx.fillStyle = MC[Math.min(4, s.mult)]; ctx.fill(); }
    const tags = []; if (s.power.double) tags.push("x2 points"); if (shower) tags.push("Shower x2");
    if (tags.length) text(ctx, tags.join(" · "), cx + cw, cy + ch + 12 * ui, 10 * ui, "#FFE45C", "right");
    // hearts, bottom-left
    for (let i = 0; i < 3; i++){ const hx = 22 * ui + i * 30 * ui, hy = H - 20 * ui, full = i < s.hearts;
      heartPath(ctx, hx, hy, 11 * ui); ctx.fillStyle = full ? "#FF5C8A" : "rgba(10,6,30,.55)"; ctx.fill(); ctx.lineWidth = 2.5 * ui; ctx.strokeStyle = full ? OUT : "rgba(255,255,255,.45)"; ctx.stroke();
      if (full){ ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.ellipse(hx - 5 * ui, hy - 4 * ui, 3 * ui, 2 * ui, -.6, 0, TAU); ctx.fill(); } }
    // active power-ups with timer rings, bottom-right
    let k = 0;
    Object.keys(POWERS).forEach((p) => { if (!s.power[p]) return; const px = W - 26 * ui - k * 44 * ui, py = H - 26 * ui, r = 15 * ui; k++;
      ctx.save(); ctx.translate(px, py); powerBubble(ctx, p, r, 0); ctx.restore();
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 3.5 * ui; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(px, py, r + 5 * ui, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(s.power[p] / POWERS[p].dur, 0, 1)); ctx.stroke(); });
    // level star rating (only when the box is tall enough to sit under the banner)
    if (s.phase === "clear" && s.lvStars && v.cssH >= 380 && s.phaseT < 2.35){
      const fade = s.phaseT > 1.95 ? 1 - (s.phaseT - 1.95) / .4 : 1;
      for (let i = 0; i < 3; i++){ const e = easeOut((s.phaseT - .45 - i * .3) / .4); if (e <= 0) continue;
        ctx.save(); ctx.globalAlpha = fade; ctx.translate(W / 2 + (i - 1) * 62 * ui, H * .5 + 92 * v.px); ctx.scale(e, e);
        starPath(ctx, 0, 0, 24 * ui, .5); ctx.fillStyle = i < s.lvStars ? "#FFD23F" : "rgba(10,6,30,.6)"; ctx.fill(); ctx.lineWidth = 3.5 * ui; ctx.strokeStyle = i < s.lvStars ? OUT : "rgba(255,255,255,.5)"; ctx.lineJoin = "round"; ctx.stroke(); ctx.restore(); }
    }
  }

  /* ---------- view: sizes for this frame (canvas pixels) ---------- */
  function makeView(W, H, cssW, c){
    const px = W / Math.max(1, cssW), U = H / 600, size = clamp(+c.size || 1, .7, 1.4);
    return { W, H, U, px, cssH:H / px, ui:px * clamp(cssW / 760, .8, 1.2), top:(cssW < 520 ? 84 : 58) * px,   /* narrow boxes: the HUD tags wrap to two rows */ G:H * .86, c, th:K.theme(c), F:K.fx(c),
      world:WORLDS[c.world] ? c.world : "space", plain:!!c.plain, hero:HEROES[c.hero] ? c.hero : "plain",
      heroH:88 * U * size, itemKind:c.item === "gem" ? "gem" : "star", obsKind:c.obstacle === "rock" ? "rock" : "puff", T:0, cam:0 };
  }

  /* ---------- wave patterns: each returns spawns { at, x, sub, vy, sw, sf, ph, swg } ---------- */
  const range = (n) => Array.from({ length:n }, (_, i) => i);
  const PATTERNS = [
    { id:"rain", min:1, name:(w) => w === "gems" ? "Gem rain!" : "Star rain!", make:(lv, v, sp) => range(6 + lv).map((i) => ({ at:i * rnd(.34, .5) * (1 - .05 * lv), x:rnd(.08, .92), sub:sp(), vy:v * rnd(.9, 1.1) })) },
    { id:"sweep", min:1, name:() => "Sweep!", make:(lv, v, sp) => { const d = Math.random() < .5; return range(7).map((i) => ({ at:i * .3, x:d ? .1 + .8 * i / 6 : .9 - .8 * i / 6, sub:i === 6 ? "gold" : sp(), vy:v })); } },
    { id:"arc", min:1, name:() => "Rainbow arc!", make:(lv, v) => range(7).map((i) => ({ at:0, x:.2 + .6 * i / 6, y:-.06 - .16 * Math.sin(Math.PI * i / 6), sub:i === 3 ? "rainbow" : "norm", vy:v * .95 })) },
    { id:"wiggle", min:1, name:() => "Wiggle drop!", make:(lv, v, sp) => range(5).map((i) => ({ at:i * .55, x:rnd(.25, .75), sub:sp(), vy:v * .9, sw:.1, sf:2.6 })) },
    { id:"zigzag", min:2, name:() => "Zig-zag!", make:(lv, v, sp) => range(10).map((i) => ({ at:i * .24, x:.16 + .68 * (1 - Math.abs(((i / 3) % 2) - 1)), sub:i === 9 ? "gold" : sp(), vy:v })) },
    { id:"vee", min:2, name:() => "Double line!", make:(lv, v, sp) => range(6).flatMap((i) => [{ at:i * .3, x:.1 + .065 * i, sub:sp(), vy:v }, { at:i * .3, x:.9 - .065 * i, sub:sp(), vy:v }]) },
    { id:"spiral", min:3, name:() => "Spiral!", make:(lv, v) => range(12).map((i) => ({ at:i * .2, x:.5, sub:i % 4 === 3 ? "rainbow" : "norm", vy:v * .85, ph:i * .9, swg:.12, swMax:.36, sf:3 })) },
    { id:"wall", min:3, hazard:true, name:() => "Find the gap!", make:null },
    { id:"rush", min:4, name:() => "Golden rush!", make:(lv, v) => range(6).map((i) => ({ at:i * .42, x:rnd(.12, .88), sub:"gold", vy:v })) },
  ];

  /* ---------- the game ---------- */
  function run(c, canvas, hud, onEnd){
    const ctx = canvas.getContext("2d");
    const tourN = Array.isArray(c.tour) ? c.tour.filter((w) => WORLDS[w]).length : 0;   // a world tour allows a 6th level (one per world)
    const F = K.fx(c), L = clamp(Math.round(+c.levels || 3), 1, tourN ? Math.max(5, Math.min(6, tourN)) : 5), COUNT = clamp(Math.round(+c.count || 10), 3, 30);
    const SM = K.speedMult(c) * (F.calm ? .85 : 1), word = c.item === "gem" ? "gems" : "stars";
    const hazardsOn = !(c.extras && c.extras.obstacles === false), reduce = reducedMotion(), MORE = c.more ? 2 : 0;
    const P = K.particles(), pops = K.popups(), big = K.popups();
    let cssW = 1;
    const box = K.fitCanvas(canvas, () => { cssW = canvas.getBoundingClientRect().width || 1; });
    cssW = canvas.getBoundingClientRect().width || 1;
    const keys = K.keys(canvas);
    const goalFor = (lv) => Math.min(40, COUNT + 3 * (lv - 1));
    const fall = (lv) => (.2 + .035 * (lv - 1)) * SM;   // screen heights per second
    const S0 = clamp(Math.round(+c.startAt || 0), 0, L - 1);   // c.startAt: 0-based level to start on (st.level is 1-based)
    /* World tour (c.tour): level n plays in c.tour[(n - 1) % length]; without it the one world c.world is used.
       Every world here is drawn in code, so there are no pictures to preload. */
    const TOUR = Array.isArray(c.tour) ? c.tour.filter((w) => WORLDS[w]) : [];
    const worldAt = (lv) => TOUR.length ? TOUR[(lv - 1) % TOUR.length] : c.world;
    const cfgAt = (lv) => TOUR.length ? Object.assign({}, c, { world:worldAt(lv) }) : c;
    const worldTag = (lv) => TOUR.length ? " · " + K.THEMES[worldAt(lv)].name : "";
    const FADE = .45;   // seconds for the decelerating crossfade between worlds
    let cur = cfgAt(S0 + 1), fade = null, off = null;   // fade = { from:config, t }; off = a scratch canvas, only while fading
    const st = { paused:false, phase:"intro", phaseT:0, step:0, level:S0 + 1, goal:goalFor(S0 + 1), caught:0, goalShown:0, score:0, shown:0, hearts:3, combo:0, mult:1, total:0,
      power:{}, ents:[], queue:[], levelT:0, playT:0, waveGap:.6, waveNo:0, lastPat:"", lastPower:-99, lastGiant:-99, showerT:0, spawnAcc:0, giantDone:false,
      lvCaught:0, lvMissed:0, lvHits:0, lvStars:0, stars:[], T:0, hx:.5, tx:.5, vel:0, tilt:0, sq:0, wob:0, inv:0, shake:0, meterShake:0, face:1, run:0, last:false };
    let alive = true, ended = false, raf = 0, last = performance.now(), uid = 0, usingKeys = false, hudA = "", hudB = "";

    /* pointer: move or drag anywhere, the hero follows x */
    const ptr = (e) => { const r = canvas.getBoundingClientRect(); st.tx = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1); usingKeys = false; };
    const down = (e) => { ptr(e); canvas.focus({ preventScroll:true }); try { canvas.setPointerCapture(e.pointerId); } catch(_){} };
    canvas.addEventListener("pointermove", ptr); canvas.addEventListener("pointerdown", down);

    const view = () => { const v = makeView(box.W, box.H, cssW, cur); v.T = st.T; v.cam = st.hx - .5; return v; };
    /** The old world, drawn live on a scratch canvas and laid over the new one, fading out (ease-out). */
    function drawOldWorld(v){
      if (!off) off = document.createElement("canvas");
      if (off.width !== v.W || off.height !== v.H){ off.width = v.W; off.height = v.H; }
      const o = off.getContext("2d"), ov = makeView(v.W, v.H, cssW, fade.from); ov.T = v.T; ov.cam = v.cam;
      o.setTransform(1, 0, 0, 1, 0, 0); drawWorld(o, ov);
      ctx.save(); ctx.globalAlpha = 1 - easeOut(fade.t / FADE); ctx.drawImage(off, 0, 0); ctx.restore();
    }
    const catchHalf = (v) => v.heroH * .58 * (st.power.wide ? 1.75 : 1);

    /** Adds one falling thing. */
    function mk(o){
      const kind = o.kind || "item", sub = o.sub || "norm";
      let vy = o.vy || fall(st.level); if (sub === "gold") vy *= 1.45; if (sub === "giant") vy *= .62;
      const r = kind === "hazard" ? (c.obstacle === "rock" ? 26 : 30) + st.level * 1.2 : kind === "power" ? 21 : ITEM[sub].r;
      const y = o.y != null ? o.y : kind === "hazard" ? -.28 : -.06;
      st.ents.push({ id:++uid, kind, sub, x:o.x, bx:o.x, y, vy, vx:o.vx || 0, sw:o.sw || 0, sf:o.sf || 2.4, ph:o.ph != null ? o.ph : Math.random() * TAU, swg:o.swg || 0, swMax:o.swMax || .3, r, rot:0, vr:rnd(-2, 2), age:0, counts:sub === "giant" ? 3 : 1, passed:false });
    }
    const special = (lv) => () => { const r = Math.random(); return r < .05 + .03 * lv ? "gold" : lv >= 2 && r < .1 + .03 * lv ? "rainbow" : "norm"; };

    /** Picks and queues the next wave for this level (a new pattern opens each level). */
    function newWave(){
      const lv = st.level, v = fall(lv), sp = special(lv);
      let pool = PATTERNS.filter((p) => p.min <= lv && p.id !== st.lastPat && (!p.hazard || hazardsOn));
      const fresh = pool.filter((p) => p.min === lv);
      const p = st.waveNo === 0 && fresh.length ? pick(fresh) : pick(pool);
      st.lastPat = p.id; st.waveNo++;
      let evs;
      if (p.id === "wall"){   // a row of hazards with one wide gap and a golden prize in it
        const g = rnd(.25, .75); evs = [];
        for (let x = .07; x <= .94; x += .14) if (Math.abs(x - g) > .16) evs.push({ at:0, kind:"hazard", x, vy:v * .8 });
        evs.push({ at:.9, x:g, sub:"gold", vy:v * .7 }); range(4).forEach((i) => evs.push({ at:1.6 + i * .35, x:clamp(g + rnd(-.2, .2), .1, .9), sub:sp(), vy:v }));
      } else evs = p.make(lv, v, sp);
      for (let i = 0; i < MORE; i++) evs.push({ at:rnd(0, 1.5), x:rnd(.1, .9), sub:"norm", vy:v });
      const end = evs.reduce((m, e) => Math.max(m, e.at), 0);
      if (hazardsOn && p.id !== "wall" && (lv > 1 || st.caught >= 3)){   // hazards mixed in (few and slow on level 1)
        const n = lv === 1 ? (st.waveNo % 2 === 0 ? 1 : 0) : lv === 2 ? 1 + (Math.random() < .3 ? 1 : 0) : 1 + (Math.random() < .5 ? 1 : 0) + (lv >= 5 && Math.random() < .5 ? 1 : 0);
        for (let i = 0; i < n; i++) evs.push({ at:rnd(.2, end + .2), kind:"hazard", x:rnd(.1, .9), vy:v * (lv === 1 ? .7 : rnd(.85, 1.15)), vx:lv >= 4 && c.obstacle === "rock" ? rnd(-.07, .07) : 0, sw:c.obstacle === "rock" ? 0 : .03, sf:1.4 });
      }
      if (st.T - st.lastPower > (lv === 1 ? 6 : 9) && (Math.random() < .4 || (lv === 1 && st.waveNo === 2))){
        evs.push({ at:rnd(.2, end + .1), kind:"power", sub:pick(Object.keys(POWERS)), x:rnd(.15, .85), vy:v * .8 }); st.lastPower = st.T;
      }
      if (lv >= 2 && st.T - st.lastGiant > 18 && Math.random() < .1 + .03 * lv){ evs.push({ at:end + .4, sub:"giant", x:rnd(.25, .75), vy:v }); st.lastGiant = st.T; }
      evs.forEach((e) => { e.at += st.levelT; }); st.queue = st.queue.concat(evs).sort((a, b) => a.at - b.at);
      st.waveGap = Math.max(.45, 1.15 - .13 * lv);
      const v2 = view(); big.add(v2.W / 2, Math.min(v2.top + 100 * v2.ui, v2.H * .42), p.name(word), "#FFFFFF");
    }
    function spawnTick(sdt){
      while (st.queue.length && st.queue[0].at <= st.levelT) mk(st.queue.shift());
      if (!st.queue.length){ st.waveGap -= sdt; if (st.waveGap <= 0) newWave(); }
    }

    /* catching, missing, getting bumped */
    function catchIt(e, v){
      const x = e.x * v.W, y = e.y * v.H, hy = v.G - v.heroH * 1.15;
      if (e.kind === "power"){ const p = POWERS[e.sub]; st.power[e.sub] = p.dur; big.add(x, hy - 30 * v.U, p.name, p.color); P.burst(x, y, p.color, 26, v.U); st.sq = 1; return; }
      const base = ITEM[e.sub].pts * (st.power.double ? 2 : 1) * (st.phase === "shower" ? 2 : 1);
      st.combo++; const prev = st.mult; st.mult = Math.min(5, 1 + Math.floor(st.combo / 5));
      st.score += base * st.mult; st.total += e.counts;
      if (st.phase === "play"){ st.caught = Math.min(st.goal, st.caught + e.counts); st.lvCaught++; }
      const col = itemColor(v.itemKind, e.sub, st.T, e.id);
      pops.add(x, hy, "+" + base + (st.mult > 1 ? " x" + st.mult : ""), e.sub === "norm" ? "#FFE45C" : "#FFFFFF");
      P.burst(x, y, col.startsWith("hsl") ? "#FF8FD8" : col, e.sub === "giant" ? 40 : 16, v.U); P.burst(x, y, "#FFFFFF", 6, v.U * .6);
      st.sq = 1;
      if (st.mult > prev){ big.add(st.hx * v.W, hy - 40 * v.U, "Combo x" + st.mult + "!", v.th.neon2); P.burst(st.hx * v.W, hy, v.th.neon2, 24, v.U * 1.3); }
      else if (e.sub === "gold") big.add(x, hy - 36 * v.U, "Golden!", "#FFE45C");
      else if (e.sub === "rainbow") big.add(x, hy - 36 * v.U, "Rainbow!", "#FF8FD8");
      else if (e.sub === "giant") big.add(x, hy - 36 * v.U, word === "gems" ? "Giant gem!" : "Giant star!", "#FFE45C");
    }
    function miss(e, v){
      if (e.kind === "power") return;
      P.burst(e.x * v.W, v.G, "rgba(255,255,255,.6)", 6, v.U * .5);
      if (st.phase === "play") st.lvMissed++;
      if (st.combo >= 3) pops.add(e.x * v.W, v.G - 24 * v.U, "Combo reset", "#C9C3E8");
      if (st.combo > 0) st.meterShake = 1;
      st.combo = 0; st.mult = 1;
    }
    function hit(e, v){
      const x = e.x * v.W, y = e.y * v.H;
      P.burst(x, y, c.obstacle === "rock" ? "#B3A397" : "#C9C3E8", 18, v.U * .8);
      if (st.power.shield){ delete st.power.shield; big.add(st.hx * v.W, v.G - v.heroH * 1.6, "Shield saved you!", "#5CF2FF"); st.inv = .8; return; }
      st.hearts = Math.max(0, st.hearts - 1); st.lvHits++; st.combo = 0; st.mult = 1; st.wob = 1; st.inv = 1.6; if (!reduce) st.shake = 1;
      pops.add(st.hx * v.W, v.G - v.heroH * 1.35, st.hearts ? "Oops!" : "Oh no!", "#FFB3C7");
    }

    /** Moves every falling thing and checks catches, misses and bumps. */
    function moveEnts(sdt, dt, v){
      const { W, H, U, G } = v, hx = st.hx * W, half = catchHalf(v), cTop = G - v.heroH * 1.12, cBot = G - v.heroH * .2;
      const bl = hx - v.heroH * .3, br = hx + v.heroH * .3, bt = G - v.heroH * .85, bb = G - 4 * U;
      const wind = F.wind ? Math.sin(st.T * .35) * .03 : 0, live = st.phase === "play" || st.phase === "shower";
      for (const e of st.ents){
        e.age += sdt;
        if (st.power.magnet && e.kind === "item" && e.y > .12) e.bx += (st.hx - e.x) * Math.min(1, dt * 3.2);
        e.bx += (e.vx + wind) * sdt; if (e.vx && (e.bx < .05 || e.bx > .95)) e.vx = -e.vx; e.bx = clamp(e.bx, .04, .96);
        const sw = e.swg ? Math.min(e.swMax, e.swg * e.age) : e.sw;
        e.x = clamp(e.bx + sw * Math.sin(e.ph + e.age * e.sf), .03, .97);
        e.y += e.vy * sdt;
        e.rot = e.kind === "hazard" ? e.rot + e.vr * sdt * .5 : Math.sin(e.age * 3 + e.id) * .22;
        const ex = e.x * W, ey = e.y * H, r = e.r * U;
        if ((e.sub === "gold" || e.sub === "rainbow" || e.sub === "giant") && Math.random() < .5) P.trail(ex, ey - r * .5, e.sub === "rainbow" ? "#FF8FD8" : "#FFE98A");
        if (e.kind === "hazard"){
          if (live && st.inv <= 0){ const nx = clamp(ex, bl, br), ny = clamp(ey, bt, bb); if ((ex - nx) ** 2 + (ey - ny) ** 2 < (r * .7) ** 2){ hit(e, v); e.dead = true; continue; } }
          if (!e.passed && ey > G - v.heroH * .3){ e.passed = true; const gap = Math.abs(ex - hx) - (v.heroH * .3 + r * .7); if (live && st.inv <= 0 && gap > 0 && gap < 26 * U){ st.score += 25 * st.mult; pops.add(ex, ey - r, "Near miss! +" + 25 * st.mult, v.th.neon); } }
          if (ey + r * .4 > G){ P.burst(ex, G, c.obstacle === "rock" ? "#A08E80" : "#C9C3E8", 10, U * .6); e.dead = true; }
        } else {
          if (live && ey + r * .5 >= cTop && ey - r * .3 <= cBot && Math.abs(ex - hx) <= half + r * .7){ catchIt(e, v); e.dead = true; continue; }
          if (ey - r > G + 4 * U){ miss(e, v); e.dead = true; }
        }
      }
      st.ents = st.ents.filter((e) => !e.dead);
    }

    /* level flow */
    function levelClear(){
      const v = view();
      st.phase = "clear"; st.phaseT = 0; st.step = 0; st.last = st.level >= L;
      const acc = st.lvCaught / Math.max(1, st.lvCaught + st.lvMissed);
      const stars = acc >= .85 && st.lvHits === 0 ? 3 : acc >= .6 && st.lvHits <= 1 ? 2 : 1;
      st.lvStars = stars; st.stars.push(stars);
      const bonus = (50 + 50 * stars) * st.level; st.score += bonus;
      st.ents.forEach((e) => P.burst(e.x * v.W, e.y * v.H, e.kind === "hazard" ? "#C9C3E8" : "#FFE98A", 8, v.U * .6)); st.ents = []; st.queue = [];
      K.banner(hud.root, "Level " + st.level + " clear!", "★★★".slice(0, stars) + "☆☆☆".slice(0, 3 - stars) + "  " + (stars === 3 ? "Perfect! " : "") + "Bonus +" + fmt(bonus), 2000);
    }
    const TIPS = ["", "Zig-zags and double lines!", hazardsOn ? "Spirals, and find the gap!" : "Spirals are coming!", "Golden rush! Everything is faster.", "The biggest rains yet!", "The fastest rain of all!"];
    const tip = (lv) => TIPS[Math.min(TIPS.length - 1, lv - 1)];
    function clearTick(){
      // on tour: as the "Level N clear!" banner fades out, the next level's world fades in
      if (st.step === 0 && !st.last && st.phaseT > 1.95 && cur.world !== worldAt(st.level + 1)){ fade = { from:cur, t:0 }; cur = cfgAt(st.level + 1); }
      if (st.step === 0 && st.phaseT > 2.4){
        st.step = 1;
        if (st.last) K.banner(hud.root, word === "gems" ? "Gem shower!" : "Star shower!", "10 seconds. Catch all you can!", 1500);
        else { st.level++; st.goal = goalFor(st.level); st.caught = 0; st.goalShown = 0; st.lvCaught = st.lvMissed = st.lvHits = 0; K.banner(hud.root, "Level " + st.level + worldTag(st.level), "Catch " + st.goal + " " + word + ". " + tip(st.level), 1600); }
      }
      if (st.step === 1 && st.phaseT > 3.7){
        if (st.last){ st.phase = "shower"; st.showerT = 10; st.spawnAcc = 0; st.giantDone = false; }
        else { st.phase = "play"; st.levelT = 0; st.waveGap = .3; st.waveNo = 0; st.lastPat = ""; }
      }
    }
    function showerTick(dt){
      if (st.showerT > 0){
        st.spawnAcc += dt; const every = .17 / Math.min(1.2, SM);
        while (st.spawnAcc >= every){ st.spawnAcc -= every; const r = Math.random(); mk({ x:rnd(.06, .94), sub:r < .14 ? "gold" : r < .22 ? "rainbow" : "norm", vy:fall(L) * rnd(1, 1.3) }); }
        if (!st.giantDone && st.showerT < 3.5){ st.giantDone = true; mk({ x:clamp(st.hx + rnd(-.2, .2), .25, .75), sub:"giant", vy:fall(L) * 1.6 }); }
      }
    }
    function finish(won){
      if (ended) return; ended = true; st.phase = "done";
      const b = K.best("catch", st.score), pts = fmt(st.score) + " points", nb = b.isNew ? " New best!" : "";
      const text = won
        ? "You cleared " + (L === 1 ? "the level" : S0 === L - 1 ? "level " + L : S0 > 0 ? "levels " + (S0 + 1) + " to " + L : "all " + L + " levels") + " and caught " + st.total + " " + word + " for " + pts + "!" + nb
        : (st.level > 1 ? "You reached level " + st.level + " and scored " + pts + ". Try again, you can do it!" : "You caught " + st.total + " " + word + " and scored " + pts + ". Try again, you can do it!") + nb;
      st.result = { won, text };
      onEnd({ won, text, level:st.level - 1 });
    }

    /** One simulation step. */
    function update(dt){
      st.T += dt;
      if (fade){ fade.t += dt; if (fade.t >= FADE){ fade = null; off = null; } }
      const v = view();
      // hero: keys nudge the target, pointer sets it; the hero glides toward it and tilts
      const dir = keys.ax ? keys.ax : (keys.r ? 1 : 0) - (keys.l ? 1 : 0);   /* a controller's stick: how far it is pushed */
      if (dir){ if (!usingKeys){ st.tx = st.hx; usingKeys = true; } st.tx = clamp(st.tx + dir * 1.2 * dt * Math.max(1, SM), 0, 1); }
      const hn = v.heroH * .5 / v.W, tx = clamp(st.tx, hn, 1 - hn), ox = st.hx;
      if (st.phase !== "out" && st.phase !== "done") st.hx += (tx - st.hx) * (1 - Math.exp(-dt * 13));
      st.vel = (st.hx - ox) / Math.max(dt, 1e-4);
      st.tilt += (clamp(st.vel * .5, -.38, .38) - st.tilt) * (1 - Math.exp(-dt * 9));
      if (Math.abs(st.vel) > .05) st.face = st.vel > 0 ? 1 : -1;
      st.run += Math.abs(st.vel) * v.W / v.U * dt * .09;
      st.sq = Math.max(0, st.sq - dt * 5); st.wob = Math.max(st.phase === "out" ? .5 : 0, st.wob - dt * 1.4); st.inv = Math.max(0, st.inv - dt);
      st.shake = Math.max(0, st.shake - dt * 3); st.meterShake = Math.max(0, st.meterShake - dt * 3);
      if (F.magic && Math.random() < .8) P.trail(st.hx * v.W + rnd(-12, 12) * v.U, v.G - v.heroH * rnd(.2, .7), Math.random() < .5 ? v.th.neon : v.th.neon2);
      // power-up timers run in real time
      Object.keys(st.power).forEach((k) => { st.power[k] -= dt; if (st.power[k] <= 0) delete st.power[k]; });
      const sdt = dt * (st.power.slow ? .5 : 1);
      if (st.phase === "play"){
        st.playT += dt; st.levelT += sdt; spawnTick(sdt);
        if (st.hearts <= 0){ st.phase = "out"; st.phaseT = 0; }
        else if (st.caught >= st.goal) levelClear();
      } else if (st.phase === "shower"){
        st.playT += dt; st.showerT -= dt; showerTick(dt);
        if (st.showerT <= 0 && (!st.ents.length || st.showerT < -3.5)) finish(true);
      } else if (st.phase === "clear"){ st.phaseT += dt; clearTick(); }
      else if (st.phase === "out"){ st.phaseT += dt; if (st.phaseT > 1.4) finish(false); }
      moveEnts(sdt, dt, v);
      P.update(dt); pops.update(dt); big.update(dt);
      st.shown += (st.score - st.shown) * (1 - Math.exp(-dt * 7)); if (Math.abs(st.score - st.shown) < 1) st.shown = st.score;
      st.goalShown += (st.caught - st.goalShown) * (1 - Math.exp(-dt * 10));
      // HUD tags (only touch the DOM when the text changes)
      const narrow = cssW < 520;   // short tags on phones so the HUD row does not wrap three times
      const a = (st.phase === "shower" ? (narrow ? "Shower" : word === "gems" ? "Gem shower" : "Star shower") : (narrow ? "Lv " : "Level ") + st.level + "/" + L) + " · " + fmt(st.shown) + (narrow ? "" : " pts"), b = K.clock(st.playT);
      if (a !== hudA || b !== hudB){ hudA = a; hudB = b; K.hudSet(hud, a, b); }
    }
    function draw(){
      const v = view(), sx = st.shake > 0 ? Math.sin(st.T * 57) * st.shake * 6 * v.U : 0, sy = st.shake > 0 ? Math.cos(st.T * 43) * st.shake * 4 * v.U : 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.save(); if (sx || sy){ ctx.translate(sx, sy); ctx.scale(1.02, 1.02); ctx.translate(-v.W * .01, -v.H * .01); }
      drawWorld(ctx, v);
      if (fade) drawOldWorld(v);
      if (st.power.slow){ ctx.fillStyle = "rgba(120,100,255,.1)"; ctx.fillRect(0, 0, v.W, v.H); }
      drawEnts(ctx, v, st);
      drawHero(ctx, v, st, catchHalf(v));
      P.draw(ctx, v.U * 1.2);
      ctx.restore();
      pops.draw(ctx, 22 * v.U); big.draw(ctx, 32 * v.U);
      drawUI(ctx, v, st);
      K.finish(ctx, v.W, v.H);
    }
    function frame(now){
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!st.paused) update(dt);
      draw();
    }

    K.hudSet(hud, "Level " + st.level + "/" + L + " · 0 pts", "0:00");
    const go = () => { if (alive) K.countdown(hud.root, () => {
      if (!alive || st.phase !== "intro") return;
      st.phase = "play"; st.levelT = 0; st.waveGap = .2;
      const v = view(); big.add(v.W / 2, v.H * .42, "Catch " + st.goal + " " + word + "!", "#FFE45C");
    }); };
    // a later start level gets its normal "Level N" banner first, then the countdown
    let introTimer = 0;
    if (S0 > 0){ K.banner(hud.root, "Level " + st.level + worldTag(st.level), "Catch " + st.goal + " " + word + ". " + tip(st.level), 1600); introTimer = setTimeout(go, 1750); }
    else go();
    raf = requestAnimationFrame(frame);

    return {
      st,
      stop(){
        alive = false; cancelAnimationFrame(raf); clearTimeout(introTimer); box.dispose(); keys.dispose(); fade = null; off = null;
        canvas.removeEventListener("pointermove", ptr); canvas.removeEventListener("pointerdown", down);
        const l = hud.root && hud.root.querySelector(".agm-layer"); if (l) l.replaceChildren();
      },
      pause(p){ st.paused = !!p; last = performance.now(); },
    };
  }

  /* ---------- a still picture for the gallery and result cards ---------- */
  function snapshot(canvas, c){
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), cw = r.width || 320;
    const W = canvas.width = Math.max(1, Math.round(cw * d)), H = canvas.height = Math.max(1, Math.round((r.height || 200) * d));
    const ctx = canvas.getContext("2d"), v = makeView(W, H, cw, c);
    v.T = 2.4; v.cam = -.05; v.top = 8 * v.px;
    let id = 0; const e = (kind, sub, x, y, rad) => ({ id:++id, kind, sub, x, y, r:rad, rot:0, age:0 });
    const s = { T:2.4, hx:.45, tilt:-.1, sq:.3, wob:0, inv:0, face:1, vel:.1, run:1, hearts:3, combo:11, mult:3, power:{ magnet:5 }, goal:10, goalShown:6, phase:"play", meterShake:0, lvStars:0,
      ents:[e("item", "norm", .22, .34, 17), e("item", "norm", .32, .27, 17), e("item", "rainbow", .42, .24, 19), e("item", "norm", .52, .27, 17), e("item", "norm", .62, .34, 17),
        e("item", "gold", .76, .2, 21), e("power", "wide", .16, .58, 21), e("hazard", "", .8, .55, 30), e("item", "norm", .47, .5, 17)] };
    if (c.extras && c.extras.obstacles === false) s.ents.splice(7, 1);
    drawWorld(ctx, v); drawEnts(ctx, v, s); drawHero(ctx, v, s, v.heroH * .58);
    if (cw >= 240) drawUI(ctx, v, s);   /* a small level picture shows the world, not the scoreboard (owner, 2026-12-22: "I can't tell what these are") */
    K.finish(ctx, W, H);
  }

  // c.startAt is supported; c.big is a no-op (a single-screen catcher has no bigger play area)
  AGM.games.catch = { run, snapshot, supports:{ startAt:true, big:false } };
})();

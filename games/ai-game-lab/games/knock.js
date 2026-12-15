/* AI Game Maker game type "knock": Block Smash (draft).
   Fling balls from a springy launcher on the left at a stack of blocks on the right and knock every block
   down (broken, or fallen off its platform). Each level gives a short queue of balls; special balls have a
   power that fires when you tap while they fly. Chains of knocked blocks build a points multiplier, glowing
   pickups float in the air, later levels add moving bumpers, and the last level is a finale with a gold crown block.
   Physics: a small rigid-body engine in this file (boxes + circles, sequential impulses with warm starting,
   sleeping), stepped at a fixed 1/120 s. Silent (house rule).
   Optional: c.startAt = 0-based level to start on (a new version jumps straight to its new level);
   c.big = taller/wider structures (one more row or floor each, finale gets an extra pyramid) and one more ball. */
(function(){
  "use strict";
  const K = AGM.kit, TYPE = "knock";

  /* ---------- 0. Small helpers ---------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  function mix(hex, to, k){ const n = parseInt(hex.slice(1), 16), m = parseInt(to.slice(1), 16), f = (s) => Math.round(((n >> s) & 255) * (1 - k) + ((m >> s) & 255) * k); return "#" + ((1 << 24) + (f(16) << 16) + (f(8) << 8) + f(0)).toString(16).slice(1); }
  function gray(hex, k){ const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, l = .3 * r + .59 * g + .11 * b, m = (x) => Math.round(l + (x - l) * k); return "#" + ((1 << 24) + (m(r) << 16) + (m(g) << 8) + m(b)).toString(16).slice(1); }
  function lcg(seed){ let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function rr(ctx, x, y, w, h, r){ r = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function blob(ctx, x, y, r, col, a){ const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, K.hexA(col, a)); g.addColorStop(1, K.hexA(col, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); }
  function star(ctx, x, y, r, rot){ ctx.beginPath(); for (let i = 0; i < 10; i++){ const a = rot + i * Math.PI / 5 - Math.PI / 2, rad = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } ctx.closePath(); }

  /* ---------- 1. Physics engine (y is up, units are meters) ---------- */
  const DT = 1 / 120, ITERS = 10, GRAV = -15;
  function makeEngine(){ return { bodies:[], arb:new Map(), id:1 }; }
  function body(E, o){ const b = Object.assign({ id:E.id++, x:0, y:0, a:0, vx:0, vy:0, w:0, fr:.6, e:.05, gs:1, ax:0, sleep:false, sT:0, grp:0 }, o); E.bodies.push(b); return b; }
  function setMass(b, m){ b.dyn = m > 0; b.mass = m; b.I = b.type ? .5 * m * b.r * b.r : m * (4 * b.hx * b.hx + 4 * b.hy * b.hy) / 12; const on = b.dyn && !b.sleep; b.im = on ? 1 / m : 0; b.ii = on ? 1 / b.I : 0; }
  function addBox(E, x, y, w, h, dens, o){ const b = body(E, Object.assign({ type:0, x, y, hx:w / 2, hy:h / 2 }, o)); setMass(b, dens > 0 ? dens * w * h : 0); return b; }
  function addCircle(E, x, y, r, dens, o){ const b = body(E, Object.assign({ type:1, x, y, r }, o)); setMass(b, dens * Math.PI * r * r); return b; }
  function sleepBody(b){ b.sleep = true; b.vx = b.vy = b.w = 0; b.im = b.ii = 0; }
  function wake(b){ if (b.dyn && b.sleep){ b.sleep = false; b.sT = 0; b.im = 1 / b.mass; b.ii = 1 / b.I; } }
  function removeBody(E, b){ const i = E.bodies.indexOf(b); if (i >= 0) E.bodies.splice(i, 1); for (const [k, ar] of E.arb) if (ar.a === b || ar.b === b){ wake(ar.a); wake(ar.b); E.arb.delete(k); } b.gone = true; }
  const moving = (b) => b.dyn && !b.sleep && (b.vx * b.vx + b.vy * b.vy > .3 || Math.abs(b.w) > .7);
  function bounds(b){ let ex, ey; if (b.type){ ex = ey = b.r; } else { const c = Math.abs(Math.cos(b.a)), s = Math.abs(Math.sin(b.a)); ex = c * b.hx + s * b.hy; ey = s * b.hx + c * b.hy; } b.x0 = b.x - ex; b.x1 = b.x + ex; b.y0 = b.y - ey; b.y1 = b.y + ey; }

  // Box vs box: separating axis + edge clipping (the classic "Box2D-lite" method); contact normal points A -> B.
  function incident(hx, hy, px, py, c, s, nx, ny){
    const lx = -(c * nx + s * ny), ly = -(-s * nx + c * ny); let v;
    if (Math.abs(lx) > Math.abs(ly)) v = lx >= 0 ? [hx, -hy, 3, 4, hx, hy, 4, 1] : [-hx, hy, 1, 2, -hx, -hy, 2, 3];
    else v = ly >= 0 ? [hx, hy, 4, 1, -hx, hy, 1, 2] : [-hx, -hy, 2, 3, hx, -hy, 3, 4];
    return [{ x:px + c * v[0] - s * v[1], y:py + s * v[0] + c * v[1], i1:0, o1:0, i2:v[2], o2:v[3] }, { x:px + c * v[4] - s * v[5], y:py + s * v[4] + c * v[5], i1:0, o1:0, i2:v[6], o2:v[7] }];
  }
  function clipSeg(vin, nx, ny, off, edge){
    const out = [], d0 = nx * vin[0].x + ny * vin[0].y - off, d1 = nx * vin[1].x + ny * vin[1].y - off;
    if (d0 <= 0) out.push(vin[0]); if (d1 <= 0) out.push(vin[1]);
    if (d0 * d1 < 0){ const t = d0 / (d0 - d1), src = d0 > 0 ? vin[0] : vin[1], p = Object.assign({}, src, { x:vin[0].x + t * (vin[1].x - vin[0].x), y:vin[0].y + t * (vin[1].y - vin[0].y) }); if (d0 > 0){ p.i1 = edge; p.i2 = 0; } else { p.o1 = edge; p.o2 = 0; } out.push(p); }
    return out;
  }
  function collideBoxes(A, B, out){
    const cA = Math.cos(A.a), sA = Math.sin(A.a), cB = Math.cos(B.a), sB = Math.sin(B.a), dpx = B.x - A.x, dpy = B.y - A.y;
    const dAx = cA * dpx + sA * dpy, dAy = -sA * dpx + cA * dpy, dBx = cB * dpx + sB * dpy, dBy = -sB * dpx + cB * dpy;
    const C11 = cA * cB + sA * sB, C12 = sA * cB - cA * sB, a11 = Math.abs(C11), a12 = Math.abs(C12), a21 = a12, a22 = a11;
    const fAx = Math.abs(dAx) - A.hx - (a11 * B.hx + a12 * B.hy), fAy = Math.abs(dAy) - A.hy - (a21 * B.hx + a22 * B.hy);
    if (fAx > 0 || fAy > 0) return 0;
    const fBx = Math.abs(dBx) - (a11 * A.hx + a21 * A.hy) - B.hx, fBy = Math.abs(dBy) - (a12 * A.hx + a22 * A.hy) - B.hy;
    if (fBx > 0 || fBy > 0) return 0;
    let axis = 0, sep = fAx, nx = dAx > 0 ? cA : -cA, ny = dAx > 0 ? sA : -sA;
    if (fAy > .95 * sep + .01 * A.hy){ axis = 1; sep = fAy; nx = dAy > 0 ? -sA : sA; ny = dAy > 0 ? cA : -cA; }
    if (fBx > .95 * sep + .01 * B.hx){ axis = 2; sep = fBx; nx = dBx > 0 ? cB : -cB; ny = dBx > 0 ? sB : -sB; }
    if (fBy > .95 * sep + .01 * B.hy){ axis = 3; sep = fBy; nx = dBy > 0 ? -sB : sB; ny = dBy > 0 ? cB : -cB; }
    let fnx, fny, front, snx, sny, side, neg, pos, ne, pe, inc;
    if (axis < 2){ fnx = nx; fny = ny; } else { fnx = -nx; fny = -ny; }
    const R = axis < 2 ? A : B, O = axis < 2 ? B : A, cR = axis < 2 ? cA : cB, sR = axis < 2 ? sA : sB, cO = axis < 2 ? cB : cA, sO = axis < 2 ? sB : sA;
    if (axis === 0 || axis === 2){ front = R.x * fnx + R.y * fny + R.hx; snx = -sR; sny = cR; side = R.x * snx + R.y * sny; neg = -side + R.hy; pos = side + R.hy; ne = 3; pe = 1; }
    else { front = R.x * fnx + R.y * fny + R.hy; snx = cR; sny = sR; side = R.x * snx + R.y * sny; neg = -side + R.hx; pos = side + R.hx; ne = 2; pe = 4; }
    inc = incident(O.hx, O.hy, O.x, O.y, cO, sO, fnx, fny);
    let cp = clipSeg(inc, -snx, -sny, neg, ne); if (cp.length < 2) return 0;
    cp = clipSeg(cp, snx, sny, pos, pe); if (cp.length < 2) return 0;
    let n = 0;
    for (const p of cp){
      const s = fnx * p.x + fny * p.y - front; if (s > 0) continue;
      let i1 = p.i1, o1 = p.o1, i2 = p.i2, o2 = p.o2; if (axis >= 2){ [i1, i2] = [i2, i1]; [o1, o2] = [o2, o1]; }
      out.push({ x:p.x - s * fnx, y:p.y - s * fny, nx, ny, sep:s, key:i1 + o1 * 5 + i2 * 25 + o2 * 125 }); n++;
    }
    return n;
  }
  function boxCircle(A, B, out){
    const c = Math.cos(A.a), s = Math.sin(A.a), dx = B.x - A.x, dy = B.y - A.y, lx = c * dx + s * dy, ly = -s * dx + c * dy;
    const qx = clamp(lx, -A.hx, A.hx), qy = clamp(ly, -A.hy, A.hy), ex = lx - qx, ey = ly - qy, d2 = ex * ex + ey * ey;
    let nlx, nly, sep, px, py;
    if (d2 > 1e-12){ const d = Math.sqrt(d2); if (d > B.r) return 0; nlx = ex / d; nly = ey / d; sep = d - B.r; px = qx; py = qy; }
    else { const ox = A.hx - Math.abs(lx), oy = A.hy - Math.abs(ly); if (ox < oy){ nlx = lx >= 0 ? 1 : -1; nly = 0; sep = -ox - B.r; px = nlx * A.hx; py = ly; } else { nlx = 0; nly = ly >= 0 ? 1 : -1; sep = -oy - B.r; px = lx; py = nly * A.hy; } }
    out.push({ x:A.x + c * px - s * py, y:A.y + s * px + c * py, nx:c * nlx - s * nly, ny:s * nlx + c * nly, sep, key:1 }); return 1;
  }
  function circles(A, B, out){
    const dx = B.x - A.x, dy = B.y - A.y, d2 = dx * dx + dy * dy, R = A.r + B.r; if (d2 > R * R) return 0;
    const d = Math.sqrt(d2) || 1e-6, nx = d2 > 0 ? dx / d : 1, ny = d2 > 0 ? dy / d : 0;
    out.push({ x:A.x + nx * A.r, y:A.y + ny * A.r, nx, ny, sep:d - R, key:1 }); return 1;
  }
  function applyP(p, q, c, Px, Py){ p.vx -= p.im * Px; p.vy -= p.im * Py; p.w -= p.ii * (c.r1x * Py - c.r1y * Px); q.vx += q.im * Px; q.vy += q.im * Py; q.w += q.ii * (c.r2x * Py - c.r2y * Px); }
  const tmp = [];
  /** One fixed step: find contacts, wake bodies that get hit, solve contacts (with friction and bounce), move, sleep. */
  function stepEngine(E, dt, onHit){
    const B = E.bodies, n = B.length, act = [];
    for (let i = 0; i < n; i++) bounds(B[i]);
    for (let i = 0; i < n; i++){
      const A = B[i];
      for (let j = i + 1; j < n; j++){
        const Q = B[j];
        if ((A.im === 0 && Q.im === 0) || (A.grp && A.grp === Q.grp)) continue;
        let p = A, q = Q; if (p.type === 1 && q.type === 0){ p = Q; q = A; }
        const key = A.id < Q.id ? A.id * 65536 + Q.id : Q.id * 65536 + A.id;
        let nC = 0; tmp.length = 0;
        if (!(A.x1 < Q.x0 || Q.x1 < A.x0 || A.y1 < Q.y0 || Q.y1 < A.y0)) nC = p.type === 0 ? (q.type === 0 ? collideBoxes(p, q, tmp) : boxCircle(p, q, tmp)) : circles(p, q, tmp);
        let ar = E.arb.get(key);
        if (!nC){ if (ar){ E.arb.delete(key); wake(p); wake(q); } continue; }
        if (p.sleep && moving(q)) wake(p);
        if (q.sleep && moving(p)) wake(q);
        if (p.type) p.touch = true; if (q.type) q.touch = true;
        if (!ar){ ar = { a:p, b:q, cs:[] }; E.arb.set(key, ar); }
        ar.fr = Math.sqrt(p.fr * q.fr); ar.e = Math.max(p.e, q.e);
        const old = ar.cs; ar.cs = tmp.slice();
        for (const c of ar.cs){ const o = old.find((k) => k.key === c.key); c.Pn = o ? o.Pn : 0; c.Pt = o ? o.Pt : 0; }
        if (p.im === 0 && q.im === 0) continue;
        act.push(ar);
      }
    }
    for (const b of B) if (b.im > 0){ b.vy += GRAV * b.gs * dt; b.vx += b.ax * dt; b.w *= 1 - .4 * dt; }
    // impact speeds before solving (used for damage and bounce)
    for (const ar of act){
      const p = ar.a, q = ar.b; let hit = 0;
      for (const c of ar.cs){
        c.r1x = c.x - p.x; c.r1y = c.y - p.y; c.r2x = c.x - q.x; c.r2y = c.y - q.y;
        const dvx = q.vx - q.w * c.r2y - p.vx + p.w * c.r1y, dvy = q.vy + q.w * c.r2x - p.vy - p.w * c.r1x;
        c.vn0 = dvx * c.nx + dvy * c.ny; if (-c.vn0 > hit) hit = -c.vn0;
      }
      if (onHit && hit > 0) onHit(ar, hit);
    }
    const inv = 1 / dt;
    for (const ar of act){
      const p = ar.a, q = ar.b;
      for (const c of ar.cs){
        const tx = c.ny, ty = -c.nx, r1 = c.r1x * c.r1x + c.r1y * c.r1y, r2 = c.r2x * c.r2x + c.r2y * c.r2y;
        const rn1 = c.r1x * c.nx + c.r1y * c.ny, rn2 = c.r2x * c.nx + c.r2y * c.ny, rt1 = c.r1x * tx + c.r1y * ty, rt2 = c.r2x * tx + c.r2y * ty;
        c.mn = 1 / (p.im + q.im + p.ii * (r1 - rn1 * rn1) + q.ii * (r2 - rn2 * rn2));
        c.mt = 1 / (p.im + q.im + p.ii * (r1 - rt1 * rt1) + q.ii * (r2 - rt2 * rt2));
        c.bias = -.2 * inv * Math.min(0, c.sep + .01);
        if (ar.e > .1 && c.vn0 < -1) c.bias = Math.max(c.bias, -ar.e * c.vn0);
        applyP(p, q, c, c.Pn * c.nx + c.Pt * tx, c.Pn * c.ny + c.Pt * ty);   // warm start
      }
    }
    for (let it = 0; it < ITERS; it++) for (const ar of act){
      const p = ar.a, q = ar.b;
      for (const c of ar.cs){
        let dvx = q.vx - q.w * c.r2y - p.vx + p.w * c.r1y, dvy = q.vy + q.w * c.r2x - p.vy - p.w * c.r1x;
        let d = c.mn * (-(dvx * c.nx + dvy * c.ny) + c.bias); const P0 = c.Pn; c.Pn = Math.max(P0 + d, 0); d = c.Pn - P0;
        applyP(p, q, c, d * c.nx, d * c.ny);
        dvx = q.vx - q.w * c.r2y - p.vx + p.w * c.r1y; dvy = q.vy + q.w * c.r2x - p.vy - p.w * c.r1x;
        const tx = c.ny, ty = -c.nx, m = ar.fr * c.Pn, T0 = c.Pt;
        c.Pt = clamp(T0 + c.mt * -(dvx * tx + dvy * ty), -m, m); d = c.Pt - T0;
        applyP(p, q, c, d * tx, d * ty);
      }
    }
    for (const b of B){
      if (b.im === 0) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
      if (b.noSleep) continue;
      if (b.vx * b.vx + b.vy * b.vy < .015 && Math.abs(b.w) < .12){ b.sT += dt; if (b.sT > .5) sleepBody(b); } else b.sT = 0;
    }
  }

  /* ---------- 2. World, materials and balls ---------- */
  const PPM = 40, WH = 20, GROUND = 1.2, PLAT = 3.2, POUCH = { x:4.6, y:4.3 }, MAXPULL = 2.6, VMAX = 21;
  const X = (m) => m * PPM, Y = (m) => (WH - m) * PPM, GY = Y(GROUND), PX = X(POUCH.x), PY = Y(POUCH.y);
  const MATS = { light:{ dens:.6, hp:5, fr:.7 }, ice:{ dens:.9, hp:3.2, fr:.35 }, stone:{ dens:2.2, hp:13, fr:.85 }, gold:{ dens:.7, hp:2.4, fr:.6 } };
  const MATCOL = {   // [face, shade] per material, styled per world
    space:{ light:["#B7A6FF", "#7B62E8"], ice:["#8AF7FF", "#36C6E0"], stone:["#62588A", "#3B3358"] },
    sky:{ light:["#FFD9A8", "#E9A866"], ice:["#D6F0FF", "#8CC9F2"], stone:["#B4BCD0", "#7D879E"] },
    river:{ light:["#E9C58A", "#B98A4E"], ice:["#A9F5E9", "#4FCDBA"], stone:["#6E8C92", "#47636A"] },
    hills:{ light:["#FFC870", "#E89236"], ice:["#E0D2FF", "#9C7FF0"], stone:["#9A86A8", "#6B5A7A"] },
    treehouse:{ light:["#DDA060", "#A96A33"], ice:["#C9F7B8", "#7FD16A"], stone:["#857865", "#5C523F"] },
    pinwheel:{ light:["#FFE07A", "#E0B23C"], ice:["#BFF2FF", "#6FD0EA"], stone:["#A79C92", "#776C62"] },
  };
  const BALLS = {
    classic:{ name:"Classic ball", col:"#FF5A4E", dark:"#B4231C", word:"" },
    split:{ name:"Split ball", col:"#FFC93C", dark:"#C98A00", word:"Split!" },
    zoom:{ name:"Zoom ball", col:"#3FC4FF", dark:"#1273B0", word:"Zoom!" },
    heavy:{ name:"Heavy ball", col:"#77749A", dark:"#34324F", word:"Heavy!" },
    pop:{ name:"Pop ball", col:"#FF62C8", dark:"#B02886", word:"Pop!" },
    bouncy:{ name:"Bouncy ball", col:"#5CE07A", dark:"#239140", word:"Boing!" },
  };
  const PICKS = { x2:{ name:"Double points!", col:"#FFD23F", sym:"x2" }, plus:{ name:"+1 ball!", col:"#5CE07A", sym:"+1" }, big:{ name:"Giant ball!", col:"#5CC8FF", sym:"big" } };

  function makeScene(c){
    const th = K.theme(c), w = MATCOL[c.world] ? c.world : "space", f = K.fx(c);
    const mats = {};
    for (const k in MATCOL[w]) mats[k] = MATCOL[w][k].map((x) => c.plain ? gray(x, .3) : f.calm ? gray(x, .8) : x);
    mats.gold = c.plain ? ["#D8D0B0", "#A8A080"] : ["#FFD94A", "#E0A800"];
    return { c, th, f, w, plain:!!c.plain, mats, E:makeEngine(), blocks:[], balls:[], ledges:[], pickups:[], bumpers:[], queue:[], loaded:null,
      cam:{ cx:680, z:1, lift:0, shake:0 }, parts:K.particles(), pops:K.popups(), bigPops:K.popups(), shards:[], rings:[], stars:[], t:0, simT:0, wind:0,
      ballR:.42 * clamp(c.size || 1, .8, 1.3), view:{ S:1, ox:0, oy:0, W:1, H:1, u:1 } };
  }

  /* ---------- 3. Block structures (built in local meters: x from the left edge, y from the platform top) ---------- */
  const CU = .9, PT = .34, PH = 1.8, GAP = .03;
  function builder(){ const o = { blocks:[], ledges:[], home:0 }; o.put = (x, y, w, h) => { o.blocks.push({ x:x + w / 2, y:y + h / 2, w, h, home:o.home }); return y + h; }; return o; }
  function pyramid(o, x, y, n){ for (let r = 0; r < n; r++) for (let i = 0; i < n - r; i++) o.put(x + r * (CU + GAP) / 2 + i * (CU + GAP), y + r * CU, CU, CU); return n * CU + (n - 1) * GAP; }
  function tower(o, x, y, floors, w){ w = w || 2.8; for (let f = 0; f < floors; f++){ o.put(x, y, PT, PH); o.put(x + w - PT, y, PT, PH); o.put(x + w / 2 - CU / 2, y, CU, CU); y = o.put(x, y + PH, w, PT); } o.put(x + w / 2 - .35, y, .7, .7); return w; }
  function arch(o, x, y, h){ const s = 3; for (let i = 0; i < h; i++){ o.put(x, y + i * CU, CU, CU); o.put(x + s - CU, y + i * CU, CU, CU); } const top = o.put(x, y + h * CU, s, PT); pyramid(o, x + (s - 2 * CU - GAP) / 2, top, 2); return s; }
  function twin(o, x, y, h){ const w = 3.9; for (let i = 0; i < h; i++){ o.put(x, y + i * CU, CU, CU); o.put(x + w - CU, y + i * CU, CU, CU); } o.put(x + w / 2 - CU / 2, y, CU, CU); const top = o.put(x, y + h * CU, w, PT); o.put(x + .1, top, .6, .6); o.put(x + w / 2 - .3, top, .6, .6); o.put(x + w - .7, top, .6, .6); return w; }
  function castle(o, x, y, tall){
    const w = 5, top = y + PH + PT;
    o.put(x, y, PT, PH); o.put(x + w / 2 - PT / 2, y, PT, PH); o.put(x + w - PT, y, PT, PH);
    o.put(x + 1.25 - CU / 2, y, CU, CU); o.put(x + 3.75 - CU / 2, y, CU, CU);
    o.put(x, y + PH, 2.49, PT); o.put(x + 2.51, y + PH, 2.49, PT);
    o.put(x, top, .6, .6); o.put(x, top + .6, .6, .6); o.put(x + w - .6, top, .6, .6); o.put(x + w - .6, top + .6, .6, .6);
    o.put(x + 1.2, top, .6, .6); o.put(x + 3.2, top, .6, .6);
    if (tall){ o.put(x + 2, top, PT, 1.2); o.put(x + 2.66, top, PT, 1.2); const r = o.put(x + 1.8, top + 1.2, 1.4, PT); o.put(x + 2.2, r, .6, .6); }
    return w;
  }
  function wobbly(o, x, y, n){ const seq = [[.9, .9], [PT, 1.4], [1.5, PT], [.8, .8], [PT, 1.2], [1.3, PT], [.7, .7], [PT, 1], [1.1, PT], [.6, .6]], c = x + .75; for (let i = 0; i < n; i++){ const [w, h] = seq[i]; y = o.put(c - w / 2, y, w, h); } return 1.5; }
  function ledgeArr(o, big, g){ const w1 = pyramid(o, 0, 0, (big ? 3 : 2) + g), lx = w1 + 1.5, ly = 3.2; o.ledges.push({ x:lx, w:2.6, y:ly }); o.home = ly; if (big) tower(o, lx + .1, ly, 1 + g, 2.4); else pyramid(o, lx + .35, ly, 2); o.home = 0; return w1; }
  /* g = 1 when c.big ("make it bigger"): every structure gets one more row/floor (wobbly stacks two more pieces) */
  const ARR = {
    pyramid3:(o, g) => pyramid(o, 0, 0, 3 + g), tower1:(o, g) => tower(o, 0, 0, 1 + g), wobbly4:(o, g) => wobbly(o, 0, 0, 4 + 2 * g), arch1:(o, g) => arch(o, 0, 0, 1 + g),
    pyramid4:(o, g) => pyramid(o, 0, 0, 4 + g), tower2:(o, g) => tower(o, 0, 0, 2 + g), twin2:(o, g) => twin(o, 0, 0, 2 + g), castle:(o, g) => castle(o, 0, 0, !!g),
    ledge:(o, g) => ledgeArr(o, false, g), arch2:(o, g) => arch(o, 0, 0, 2 + g), wobbly6:(o, g) => wobbly(o, 0, 0, 6 + 2 * g),
    tower3:(o, g) => tower(o, 0, 0, 3 + g), twin3:(o, g) => twin(o, 0, 0, 3 + g), wobbly8:(o, g) => wobbly(o, 0, 0, 8 + 2 * g),
    castleTall:(o, g) => { const a = castle(o, 0, 0, true); return g ? a + .8 + pyramid(o, a + .8, 0, 3) : a; },
    ledgeBig:(o, g) => ledgeArr(o, true, g), pyramid5:(o, g) => pyramid(o, 0, 0, 5 + g),
    pyrTower:(o, g) => { const a = pyramid(o, 0, 0, 3 + g); return a + 1 + tower(o, a + 1, 0, 2 + g); },
    archStack:(o, g) => { const a = arch(o, 0, 0, 2 + g); return a + 1 + wobbly(o, a + 1, 0, 5 + 2 * g); },
    finale:(o, g) => { const a = castle(o, 0, 0, true), b = a + .8 + twin(o, a + .8, 0, 3 + g); return g ? b + .8 + pyramid(o, b + .8, 0, 3) : b; },   // the big last-level fortress
  };
  const POOLS = [null, ["pyramid3", "tower1", "wobbly4", "arch1"], ["pyramid4", "tower2", "twin2", "castle", "ledge", "arch2", "wobbly6"],
    ["tower3", "twin3", "castleTall", "wobbly8", "ledgeBig", "pyramid5", "pyrTower", "archStack"]];
  function pickMat(L){ const r = Math.random(), s = L <= 1 ? 0 : L === 2 ? .15 : .28; return r < s ? "stone" : r < s + .35 ? "ice" : "light"; }
  function cracks(){ const out = []; for (let k = 0; k < 2; k++){ let u = rnd(-1, 1), v = Math.random() < .5 ? -1 : 1; if (Math.random() < .5) [u, v] = [v, u]; const pts = [[u, v]]; for (let i = 1; i <= 3; i++){ const t = i / 3 * .8; pts.push([u * (1 - t) + rnd(-.25, .25), v * (1 - t) + rnd(-.25, .25)]); } out.push(pts); } return out; }

  /** Builds a level: ground, platform, optional floating ledge, blocks (asleep, so stacks stand still), bumpers and pickups. */
  function buildLevel(sc, L, final, presim, forced){
    const E = sc.E = makeEngine(); sc.blocks = []; sc.balls = []; sc.ledges = []; sc.pickups = []; sc.bumpers = [];
    let name = forced;
    if (!name){ const pool = final && L >= 3 ? ["finale"] : POOLS[Math.min(L, 3)].filter((n) => n !== sc.lastArr); name = pool[Math.random() * pool.length | 0]; }
    sc.lastArr = name;
    const o = builder(), pw = ARR[name](o, sc.c.big ? 1 : 0);
    let span = pw; o.ledges.forEach((l) => { span = Math.max(span, l.x + l.w); });
    if (final){ let top = o.blocks[0]; o.blocks.forEach((b) => { if (b.y + b.h / 2 > top.y + top.h / 2 + .01) top = b; }); const s = Math.min(.6, top.w); o.blocks.push({ x:top.x, y:top.y + top.h / 2 + s / 2, w:s, h:s, home:top.home, gold:true }); }
    const x0 = clamp(22.8 - span / 2, 12, 29.2 - span);
    addBox(E, 15, GROUND - 2, 90, 4, 0, { tag:"ground", fr:.9 });
    sc.plat = { x0:x0 - .8, x1:x0 + pw + .8, top:PLAT };
    addBox(E, (sc.plat.x0 + sc.plat.x1) / 2, PLAT / 2, sc.plat.x1 - sc.plat.x0, PLAT, 0, { tag:"ground", fr:.9 });
    for (const l of o.ledges){ const g = { x0:x0 + l.x, x1:x0 + l.x + l.w, top:PLAT + l.y }; sc.ledges.push(g); addBox(E, (g.x0 + g.x1) / 2, g.top - .2, l.w, .4, 0, { tag:"ground", fr:.9 }); }
    for (const k of o.blocks){
      const mat = k.gold ? "gold" : pickMat(L), M = MATS[mat], b = addBox(E, x0 + k.x, PLAT + k.y, k.w, k.h, M.dens, { tag:"block", mat, fr:M.fr });
      b.hp = b.hp0 = M.hp * (k.w * k.h > 1.2 ? 1.3 : 1); b.home = PLAT + k.home; b.cracks = cracks(); b.seed = Math.random(); b.pulse = 0; b.down = false; b.fadeT = .9; b.gold = !!k.gold;
      sc.blocks.push(b);
    }
    // later levels: moving bumper pads in the air (escalation)
    const nb = L >= 5 ? 2 : L >= 3 ? 1 : 0;
    for (let i = 0; i < nb; i++){ const bp = addBox(E, i ? 9.6 : 12.6, 8, .5, 2.4, 0, { tag:"bumper", e:.8, fr:.3 }); bp.cy = 8.2; bp.amp = 2.6; bp.sp = .9 + L * .08; bp.ph = i * Math.PI; sc.bumpers.push(bp); }
    // glowing pickups floating in the flight path
    const kinds = ["x2", "plus", "big"].sort(() => Math.random() - .5), np = L === 1 ? 1 : 2;
    for (let i = 0; i < np; i++){ let x, tries = 0; do { x = rnd(8.5, 16.5); tries++; } while (tries < 20 && (sc.bumpers.some((b) => Math.abs(b.x - x) < 1.4) || sc.pickups.some((p) => Math.abs(p.x - x) < 2))); sc.pickups.push({ kind:kinds[i], x, y:rnd(6.5, 10.5), ph:Math.random() * 6, got:false }); }
    if (presim) for (let i = 0; i < 60; i++) stepEngine(E, DT, null);   // let contacts warm up, then freeze the stack
    for (const b of sc.blocks) sleepBody(b);
    return name;
  }
  function makeQueue(L, n){
    const pool = L === 1 ? ["classic", "split"] : L === 2 ? ["classic", "split", "zoom", "heavy"] : ["classic", "split", "zoom", "heavy", "pop", "bouncy"];
    const q = (L === 1 ? ["classic", "split"] : L === 2 ? ["zoom", "heavy"] : L === 3 ? ["pop", "bouncy"] : pool.slice().sort(() => Math.random() - .5)).slice(0, n);
    while (q.length < n){ const k = pool[Math.random() * pool.length | 0]; if (k !== q[q.length - 1]) q.push(k); }
    return q;
  }

  /* ---------- 4. Drawing: the six worlds (far + mid parallax layers, ground, platform, launcher) ---------- */
  const RAINBOW = ["#FF6B6B", "#FFB15C", "#FFE45C", "#7BD15C", "#5CC8FF", "#9C7BFF"];
  function cloud(ctx, x, y, s, col){ ctx.fillStyle = col; ctx.beginPath(); [[0, 0, 1], [-.95, .3, .7], [.95, .3, .75], [-.45, -.35, .75], [.5, -.3, .65]].forEach(([dx, dy, r]) => { ctx.moveTo(x + dx * s + r * s, y + dy * s); ctx.arc(x + dx * s, y + dy * s, r * s, 0, 7); }); ctx.fill(); }
  function wheel(ctx, x, y, r, ang, cols){ ctx.save(); ctx.translate(x, y); ctx.rotate(ang); for (let i = 0; i < 4; i++){ ctx.rotate(Math.PI / 2); ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.lineTo(r * .78, -r * .32); ctx.closePath(); ctx.fill(); } ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * .14, 0, 7); ctx.fill(); ctx.restore(); }
  function hillPath(ctx, base, amp, k, ph){ ctx.beginPath(); ctx.moveTo(-600, 1700); for (let x = -600; x <= 1900; x += 30) ctx.lineTo(x, base - amp * (.6 * Math.sin(x * k + ph) + .4 * Math.sin(x * k * 2.3 + ph * 1.7))); ctx.lineTo(1900, 1700); ctx.closePath(); }
  function groundFill(ctx, col){ ctx.fillStyle = col; ctx.fillRect(-700, GY, 2700, 1000); }
  function edgeLine(ctx, sc, x0, x1, y, col){ if (sc.f.glow || !sc.plain) K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); }, col, 2.5); }
  function flower(ctx, x, y, s, col, sway){ ctx.strokeStyle = "#3E8E3A"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x, y - s, x + sway, y - s * 1.6); ctx.stroke(); ctx.fillStyle = col; for (let i = 0; i < 5; i++){ const a = i * 1.257; ctx.beginPath(); ctx.arc(x + sway + Math.cos(a) * s * .32, y - s * 1.6 + Math.sin(a) * s * .32, s * .26, 0, 7); ctx.fill(); } ctx.fillStyle = "#FFE45C"; ctx.beginPath(); ctx.arc(x + sway, y - s * 1.6, s * .2, 0, 7); ctx.fill(); }

  const WORLDS = {
    space:{
      band:(th) => th.neon,
      far(ctx, sc, t){ const th = sc.th;
        blob(ctx, 300, 260, 360, th.neon2, .16); blob(ctx, 930, 215, 300, th.neon, .12);
        ctx.save(); ctx.translate(900, 215); ctx.strokeStyle = K.hexA(th.accent, .7); ctx.lineWidth = 7;
        ctx.beginPath(); ctx.ellipse(0, 0, 104, 24, -.3, Math.PI, Math.PI * 2); ctx.stroke();
        const g = ctx.createRadialGradient(-20, -24, 6, 0, 0, 60); g.addColorStop(0, mix(th.neon2, "#ffffff", .35)); g.addColorStop(1, mix(th.wall, "#000000", .25));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 58, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0, 104, 24, -.3, 0, Math.PI); ctx.stroke(); ctx.restore();
        ctx.fillStyle = "#D9D2F5"; ctx.beginPath(); ctx.arc(170, 120, 30, 0, 7); ctx.fill();
        ctx.fillStyle = "rgba(90,70,150,.35)"; [[-9, -6, 7], [10, 8, 5], [5, -15, 4]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(170 + dx, 120 + dy, r, 0, 7); ctx.fill(); });
        const ph = (t * .07) % 1; if (ph < .25){ const k = ph / .25, x = -200 + k * 1800, y = 50 + k * 170, gr = ctx.createLinearGradient(x - 140, y - 20, x, y); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(255,255,255,.8)"); ctx.strokeStyle = gr; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 140, y - 20); ctx.lineTo(x, y); ctx.stroke(); }
      },
      mid(ctx, sc, t){ const th = sc.th, r = lcg(11);
        ctx.fillStyle = mix(th.ground, th.sky[0], .35); ctx.beginPath(); ctx.moveTo(-600, 900); for (let x = -600; x <= 1900; x += 60) ctx.lineTo(x, 640 - r() * 90); ctx.lineTo(1900, 900); ctx.fill();
        [560, 1240].forEach((x, i) => { ctx.strokeStyle = mix(th.wall, "#000000", .3); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, 640); ctx.lineTo(x, 560); ctx.stroke(); ctx.beginPath(); ctx.arc(x - 4, 560, 18, Math.PI * .1, Math.PI * .9 + .6); ctx.stroke(); blob(ctx, x, 540, 18, i ? th.neon2 : th.neon, .55 + .35 * Math.sin(t * 2 + i)); });
      },
      ground(ctx, sc){ const th = sc.th, r = lcg(5); groundFill(ctx, th.ground); ctx.fillStyle = mix(th.ground, "#000000", .3); for (let i = 0; i < 22; i++){ ctx.beginPath(); ctx.ellipse(-300 + r() * 2000, GY + 14 + r() * 26, 14 + r() * 26, 4 + r() * 4, 0, 0, 7); ctx.fill(); } edgeLine(ctx, sc, -700, 2000, GY, th.neon); },
      plat(ctx, sc, x0, x1, top){ const th = sc.th; ctx.fillStyle = mix(th.wall, "#000000", .58); ctx.fillRect(x0, top, x1 - x0, GY + 60 - top);
        ctx.strokeStyle = mix(th.wall, "#000000", .3); ctx.lineWidth = 2; for (let x = x0 + 30; x < x1 - 10; x += 34){ ctx.beginPath(); ctx.moveTo(x, top + 14); ctx.lineTo(x, GY + 60); ctx.stroke(); }
        ctx.fillStyle = th.wall; ctx.fillRect(x0, top, x1 - x0, 12);
        for (let x = x0 + 20; x < x1 - 10; x += 46) blob(ctx, x, top + 40, 9, th.neon2, .6 + .3 * Math.sin(sc.t * 2 + x));
        edgeLine(ctx, sc, x0, x1, top, th.neon); },
    },
    sky:{
      band:(th) => th.accent,
      far(ctx, sc, t){ const th = sc.th;
        blob(ctx, 1120, 110, 170, th.neon2, .5); ctx.fillStyle = mix(th.neon2, "#ffffff", .4); ctx.beginPath(); ctx.arc(1120, 110, 44, 0, 7); ctx.fill();
        ctx.lineWidth = 14; RAINBOW.forEach((col, i) => { ctx.strokeStyle = K.hexA(col, .22); ctx.beginPath(); ctx.arc(880, 860, 600 - i * 14, Math.PI, Math.PI * 2); ctx.stroke(); });
        for (let i = 0; i < 6; i++) cloud(ctx, ((i * 400 + t * 6) % 2400) - 500, 120 + (i % 3) * 70, 26, "rgba(255,255,255,.5)");
      },
      mid(ctx, sc, t){ const th = sc.th;
        for (let i = 0; i < 4; i++) cloud(ctx, ((i * 620 + t * 14) % 2500) - 500, 290 + (i % 2) * 120, 50, "rgba(255,255,255,.88)");
        const bx = 330 + Math.sin(t * .3) * 50, by = 250 + Math.sin(t * .5) * 18;
        ctx.strokeStyle = "rgba(90,60,40,.6)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(bx - 14, by + 30); ctx.lineTo(bx - 8, by + 52); ctx.moveTo(bx + 14, by + 30); ctx.lineTo(bx + 8, by + 52); ctx.stroke();
        ctx.fillStyle = th.accent; ctx.beginPath(); ctx.ellipse(bx, by, 32, 38, 0, 0, 7); ctx.fill(); ctx.fillStyle = th.neon2; ctx.beginPath(); ctx.ellipse(bx, by, 12, 38, 0, 0, 7); ctx.fill();
        ctx.fillStyle = "#A8743F"; ctx.fillRect(bx - 9, by + 50, 18, 12);
      },
      ground(ctx, sc){ const th = sc.th; groundFill(ctx, "#FFFFFF"); ctx.fillStyle = "#E3F1FF"; ctx.fillRect(-700, GY + 26, 2700, 1000);
        ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); for (let x = -700; x < 2000; x += 48){ ctx.moveTo(x + 30, GY + 4); ctx.arc(x, GY + 4, 30, 0, 7); } ctx.fill(); edgeLine(ctx, sc, -700, 2000, GY - 20, th.neon2); },
      plat(ctx, sc, x0, x1, top){ const th = sc.th; ctx.fillStyle = "#F4F9FF"; rr(ctx, x0, top, x1 - x0, GY - top + 20, 18); ctx.fill();
        ctx.fillStyle = "#D7E9FF"; ctx.fillRect(x0 + 6, top + 26, x1 - x0 - 12, GY - top - 20); ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); for (let x = x0 + 18; x < x1; x += 36){ ctx.moveTo(x + 18, top + 24); ctx.arc(x, top + 24, 18, 0, 7); } ctx.fill();
        ctx.fillStyle = th.accent; ctx.fillRect(x0, top, x1 - x0, 8); edgeLine(ctx, sc, x0, x1, top, th.neon2); },
    },
    river:{
      band:() => "#E8D9A0",
      far(ctx, sc, t){ const th = sc.th;
        ctx.fillStyle = K.hexA(mix(th.sky[0], "#000000", .2), .7); hillPath(ctx, 560, 70, .004, 1); ctx.fill();
        for (let i = 0; i < 2; i++){ ctx.strokeStyle = K.hexA(i ? th.neon : th.neon2, .3); ctx.lineWidth = 12; ctx.beginPath(); for (let x = -600; x <= 1900; x += 30) ctx.lineTo(x, 170 + i * 80 + Math.sin(x * .006 + t * .8 + i * 2) * 26); ctx.stroke(); }
      },
      mid(ctx, sc, t){ const th = sc.th, r = lcg(9);
        ctx.fillStyle = mix(th.ground, th.sky[1], .35); ctx.fillRect(-600, 690, 2500, 80);
        for (let i = 0; i < 16; i++){ const x = -500 + i * 150 + r() * 60, s = 30 + r() * 22, sw = Math.sin(t * 1.2 + i) * 3; ctx.fillStyle = mix(th.ground, "#000000", .35); ctx.fillRect(x - 4, 690 - s, 8, s); ctx.fillStyle = mix(th.ground, "#0B3B3F", .3 + r() * .2); ctx.beginPath(); ctx.arc(x + sw, 690 - s - 10, s * .7, 0, 7); ctx.fill(); }
        ctx.strokeStyle = K.hexA(th.neon, .35); ctx.lineWidth = 2; for (let i = 0; i < 6; i++){ const x = ((i * 300 + t * 20) % 2200) - 400; ctx.beginPath(); ctx.moveTo(x, 735); ctx.lineTo(x + 60, 735); ctx.stroke(); }
      },
      ground(ctx, sc){ const th = sc.th, t = sc.t; groundFill(ctx, mix(th.ground, "#3A8FD8", .45));
        const g = ctx.createLinearGradient(0, GY, 0, GY + 60); g.addColorStop(0, mix(th.ground, "#4FC3F7", .35)); g.addColorStop(1, mix(th.ground, "#0B2E4A", .5)); ctx.fillStyle = g; ctx.fillRect(380, GY, 2000, 1000);
        ctx.fillStyle = mix(th.ground, "#C9B37A", .5); ctx.beginPath(); ctx.moveTo(-700, GY - 6); ctx.lineTo(360, GY - 6); ctx.quadraticCurveTo(400, GY + 20, 380, GY + 1000); ctx.lineTo(-700, GY + 1000); ctx.fill();
        ctx.strokeStyle = K.hexA(th.neon, .6); ctx.lineWidth = 2; for (let k = 0; k < 3; k++){ ctx.beginPath(); for (let x = 390; x < 2000; x += 12) ctx.lineTo(x, GY + 4 + k * 14 + Math.sin(x * .05 + t * 2 + k) * 2.5); ctx.stroke(); }
        [540, 720, 1150].forEach((x, i) => { const y = GY + 6 + Math.sin(t * 1.5 + i) * 2; ctx.fillStyle = "#3FBF6A"; ctx.beginPath(); ctx.ellipse(x, y, 22, 7, 0, .3, Math.PI * 2 - .1); ctx.lineTo(x, y); ctx.fill(); if (i === 1){ ctx.fillStyle = th.neon2; ctx.beginPath(); ctx.arc(x + 4, y - 5, 6, 0, 7); ctx.fill(); } });
        ctx.strokeStyle = "#2F8F4A"; ctx.lineWidth = 3; for (let i = 0; i < 7; i++){ const x = 300 + i * 11, sw = Math.sin(t * 1.4 + i) * 5; ctx.beginPath(); ctx.moveTo(x, GY); ctx.quadraticCurveTo(x, GY - 30, x + sw, GY - 48 - (i % 3) * 8); ctx.stroke(); }
        edgeLine(ctx, sc, -700, 370, GY - 6, th.neon); },
      plat(ctx, sc, x0, x1, top){ const th = sc.th; ctx.fillStyle = mix(th.wall, "#3A5A60", .55); ctx.fillRect(x0, top, x1 - x0, GY + 60 - top);
        ctx.strokeStyle = mix(th.wall, "#1A3036", .6); ctx.lineWidth = 2; for (let y = top + 14, row = 0; y < GY + 60; y += 22, row++){ ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); for (let x = x0 + (row % 2) * 22 + 22; x < x1; x += 44){ ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 22); ctx.stroke(); } }
        ctx.fillStyle = mix(th.wall, "#ffffff", .25); ctx.fillRect(x0 - 4, top, x1 - x0 + 8, 12); ctx.fillStyle = K.hexA("#4FC3F7", .45); ctx.fillRect(x0, GY, x1 - x0, 40);
        edgeLine(ctx, sc, x0 - 4, x1 + 4, top, th.neon); },
    },
    hills:{
      band:(th) => th.neon2,
      far(ctx, sc, t){ const th = sc.th; blob(ctx, 980, 380, 320, th.accent, .25);
        ctx.fillStyle = mix(th.sky[1], th.ground, .35); hillPath(ctx, 560, 80, .0035, 2); ctx.fill();
        ctx.lineWidth = 7; RAINBOW.forEach((col, i) => { ctx.strokeStyle = K.hexA(col, .35); ctx.beginPath(); for (let x = -600; x <= 1900; x += 30) ctx.lineTo(x, 520 + i * 7 - 80 * (.6 * Math.sin(x * .0035 + 2) + .4 * Math.sin(x * .00805 + 3.4)) + 40); ctx.stroke(); });
      },
      mid(ctx, sc, t){ const th = sc.th; ctx.fillStyle = mix(th.ground, "#2E6B3A", .25); hillPath(ctx, 660, 50, .006, .5); ctx.fill();
        [120, 470, 860, 1230].forEach((x, i) => { const sw = Math.sin(t * 1.1 + i) * 4, y = 660 - 50 * (.6 * Math.sin(x * .006 + .5) + .4 * Math.sin(x * .0138 + .85)); ctx.strokeStyle = "#F4E9D8"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, y + 20); ctx.lineTo(x + sw, y - 40); ctx.stroke(); ctx.fillStyle = RAINBOW[i % 6]; ctx.beginPath(); ctx.arc(x + sw, y - 58, 22, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + sw, y - 58, 12, 0, 5); ctx.stroke(); });
      },
      ground(ctx, sc){ const th = sc.th, r = lcg(3); groundFill(ctx, th.ground); ctx.fillStyle = mix(th.ground, "#000000", .15); ctx.fillRect(-700, GY + 22, 2700, 1000);
        for (let i = 0; i < 26; i++) flower(ctx, -300 + r() * 2100, GY + 14, 8, RAINBOW[i % 6], Math.sin(sc.t * 1.5 + i) * 2);
        edgeLine(ctx, sc, -700, 2000, GY, th.neon); },
      plat(ctx, sc, x0, x1, top){ const th = sc.th; ctx.fillStyle = mix(th.wall, "#4B2A86", .45); rr(ctx, x0, top, x1 - x0, GY + 60 - top, 16); ctx.fill();
        RAINBOW.forEach((col, i) => { ctx.fillStyle = K.hexA(col, .55); ctx.fillRect(x0, top + 30 + i * 8, x1 - x0, 8); });
        ctx.fillStyle = th.ground; ctx.beginPath(); ctx.moveTo(x0, top); ctx.lineTo(x1, top); for (let x = x1; x >= x0; x -= 14) ctx.lineTo(x, top + 14 + Math.sin(x * .5) * 4); ctx.fill();
        edgeLine(ctx, sc, x0, x1, top, th.neon); },
    },
    treehouse:{
      band:() => "#8BD24A",
      far(ctx, sc, t){ const th = sc.th, r = lcg(21);
        for (let i = 0; i < 8; i++){ const x = -400 + i * 300 + r() * 80, w = 40 + r() * 30; ctx.fillStyle = K.hexA(mix(th.sky[0], "#000000", .3), .75); ctx.fillRect(x, -100, w, 900); ctx.fillStyle = K.hexA(mix(th.sky[0], th.neon, .12), .8); ctx.beginPath(); for (let k = 0; k < 4; k++){ ctx.moveTo(x + w / 2 + 90, 40 + k * 30); ctx.arc(x + w / 2 + (k - 1.5) * 50, 40 + k * 30, 90, 0, 7); } ctx.fill(); }
      },
      mid(ctx, sc, t){ const th = sc.th;
        [60, 600, 1220].forEach((x, i) => { const w = 70 + i * 6; ctx.fillStyle = mix(th.ground, "#000000", .35); ctx.fillRect(x, -100, w, 900); ctx.strokeStyle = mix(th.ground, "#000000", .55); ctx.lineWidth = 3; for (let y = 60; y < 760; y += 70){ ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.quadraticCurveTo(x + w / 2, y + 20, x + w - 14, y + 4); ctx.stroke(); } ctx.fillStyle = mix(th.sky[0], "#2A7A3A", .45); ctx.beginPath(); for (let k = 0; k < 5; k++){ ctx.moveTo(x + w / 2 + (k - 2) * 60 + 80, 20 + (k % 2) * 40); ctx.arc(x + w / 2 + (k - 2) * 60, 20 + (k % 2) * 40, 80, 0, 7); } ctx.fill(); });
        for (let i = 0; i < 5; i++){ const x = 200 + i * 230, sw = Math.sin(t * .9 + i) * 10, len = 140 + (i % 3) * 60; ctx.strokeStyle = "#4E9A3C"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + sw, len / 2, x + sw * 1.5, len); ctx.stroke(); ctx.fillStyle = "#6CC24A"; for (let k = 1; k <= 3; k++){ ctx.beginPath(); ctx.ellipse(x + sw * k / 2.2 + 6, len * k / 3.4, 8, 4, .5, 0, 7); ctx.fill(); } }
        for (let i = 0; i < 14; i++){ const x = 640 + Math.sin(t * .4 + i * 2.1) * 620, y = 400 + Math.sin(t * .55 + i * 1.3) * 230; blob(ctx, x, y, 12, th.neon, .5 + .35 * Math.sin(t * 2 + i)); }
      },
      ground(ctx, sc){ const th = sc.th, r = lcg(4); groundFill(ctx, mix(th.ground, "#000000", .25));
        for (let i = 0; i < 9; i++){ const x = -200 + r() * 1900; ctx.fillStyle = "#F4E9D8"; ctx.fillRect(x - 2, GY - 10, 5, 10); ctx.fillStyle = "#FF6B6B"; ctx.beginPath(); ctx.arc(x, GY - 10, 9, Math.PI, 0); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x - 3, GY - 14, 2, 0, 7); ctx.fill(); }
        edgeLine(ctx, sc, -700, 2000, GY, th.neon); },
      plat(ctx, sc, x0, x1, top){ const th = sc.th; ctx.fillStyle = mix(th.ground, "#000000", .45); ctx.fillRect(x0 + 8, top, x1 - x0 - 16, GY + 60 - top);
        ctx.strokeStyle = mix(th.ground, "#000000", .6); ctx.lineWidth = 2; for (let x = x0 + 22; x < x1 - 10; x += 22){ ctx.beginPath(); ctx.moveTo(x, top + 16); ctx.lineTo(x, GY + 60); ctx.stroke(); }
        ctx.fillStyle = mix(th.ground, "#000000", .15); [x0 + 4, x1 - 22].forEach((x) => ctx.fillRect(x, top, 18, GY + 60 - top));
        ctx.fillStyle = th.wall; ctx.fillRect(x0 - 6, top, x1 - x0 + 12, 16); ctx.strokeStyle = mix(th.wall, "#000000", .35); for (let x = x0 + 40; x < x1; x += 58){ ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + 16); ctx.stroke(); }
        edgeLine(ctx, sc, x0 - 6, x1 + 6, top, th.neon); },
    },
    pinwheel:{
      band:(th) => th.neon2,
      far(ctx, sc, t){ const th = sc.th; ctx.fillStyle = mix(th.ground, th.sky[1], .55); hillPath(ctx, 600, 60, .004, 4); ctx.fill();
        [[250, 470], [760, 440], [1500, 480]].forEach(([x, y], i) => { ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 140); ctx.stroke(); wheel(ctx, x, y, 22, t * .8 + i, ["rgba(255,255,255,.75)", K.hexA(th.neon, .7)]); });
      },
      mid(ctx, sc, t){ const th = sc.th, spin = sc.wind ? 2.6 : 1.4, cols = [th.neon2, th.neon, th.accent, th.wall];
        [[90, 470], [380, 520], [1180, 430], [1500, 500]].forEach(([x, y], i) => { ctx.strokeStyle = "#F4E9D8"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, GY); ctx.stroke(); wheel(ctx, x, y, 46, t * spin * (i % 2 ? -1 : 1) + i, cols); });
        for (let i = 0; i < 10; i++){ const x = ((i * 190 + t * 40) % 2200) - 400, y = 250 + Math.sin(t + i * 1.7) * 120 + i * 12; ctx.fillStyle = K.hexA(cols[i % 4], .7); ctx.beginPath(); ctx.ellipse(x, y, 7, 4, t + i, 0, 7); ctx.fill(); }
      },
      ground(ctx, sc){ const th = sc.th, r = lcg(8); groundFill(ctx, th.ground); ctx.fillStyle = mix(th.ground, "#000000", .12); ctx.fillRect(-700, GY + 20, 2700, 1000);
        for (let i = 0; i < 30; i++) flower(ctx, -300 + r() * 2100, GY + 12, 9, [th.neon2, "#FFFFFF", th.neon, th.accent][i % 4], Math.sin(sc.t * 1.8 + i) * 2.5);
        edgeLine(ctx, sc, -700, 2000, GY, th.neon); },
      plat(ctx, sc, x0, x1, top){ const th = sc.th; ctx.fillStyle = mix(th.wall, "#7A3A1A", .3); ctx.fillRect(x0, top, x1 - x0, GY + 60 - top);
        ctx.strokeStyle = mix(th.wall, "#FFFFFF", .45); ctx.lineWidth = 2; for (let y = top + 16, row = 0; y < GY + 60; y += 18, row++){ ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); for (let x = x0 + (row % 2) * 18 + 18; x < x1; x += 36){ ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 18); ctx.stroke(); } }
        ctx.fillStyle = mix(th.wall, "#FFFFFF", .3); ctx.fillRect(x0 - 5, top, x1 - x0 + 10, 14); edgeLine(ctx, sc, x0 - 5, x1 + 5, top, th.neon); },
    },
  };
  function plainGround(ctx, sc){ groundFill(ctx, sc.th.ground); edgeLine(ctx, sc, -700, 2000, GY, sc.th.neon); }
  function plainPlat(ctx, sc, x0, x1, top){ ctx.fillStyle = mix(sc.th.wall, "#000000", .35); ctx.fillRect(x0, top, x1 - x0, GY + 60 - top); ctx.fillStyle = sc.th.wall; ctx.fillRect(x0, top, x1 - x0, 12); edgeLine(ctx, sc, x0, x1, top, sc.th.neon); }
  function drawLedge(ctx, sc, g){
    const th = sc.th, x0 = X(g.x0), x1 = X(g.x1), top = Y(g.top);
    if (!sc.plain) blob(ctx, (x0 + x1) / 2, top + 26, (x1 - x0) * .6, th.neon, .3);
    if (sc.w === "sky" && !sc.plain){ cloud(ctx, (x0 + x1) / 2, top + 12, 22, "#FFFFFF"); cloud(ctx, x0 + 20, top + 10, 14, "#FFFFFF"); cloud(ctx, x1 - 20, top + 10, 14, "#FFFFFF"); }
    ctx.fillStyle = mix(th.wall, "#000000", .2); rr(ctx, x0, top, x1 - x0, 16, 6); ctx.fill();
    if (sc.w === "space" && !sc.plain) [x0 + 20, x1 - 20].forEach((x) => blob(ctx, x, top + 26, 16, th.neon2, .7 + .2 * Math.sin(sc.t * 6 + x)));
    edgeLine(ctx, sc, x0, x1, top, th.neon);
  }
  function tips(sc){ return sc.w === "space" && !sc.plain ? [{ x:PX - 30, y:PY }, { x:PX + 30, y:PY }] : [{ x:X(4.05), y:Y(4.7) }, { x:X(5.15), y:Y(4.7) }]; }
  /** The launcher: a neon ring in space, a springy fork everywhere else (branch, bamboo, candy stripes, ribbons, pinwheels). */
  function drawLauncher(ctx, sc){
    const th = sc.th, w = sc.plain ? "plain" : sc.w, bx = PX, [tl, tr] = tips(sc);
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (w === "space"){
      ctx.fillStyle = mix(th.wall, "#000000", .35); ctx.beginPath(); ctx.moveTo(bx - 18, GY + 4); ctx.lineTo(bx + 18, GY + 4); ctx.lineTo(bx + 6, PY + 30); ctx.lineTo(bx - 6, PY + 30); ctx.fill();
      blob(ctx, PX, PY, 46, th.neon, .25); K.neon(ctx, () => { ctx.beginPath(); ctx.arc(PX, PY, 30, 0, 7); }, th.neon, 4);
      ctx.restore(); return;
    }
    const col = { sky:"#F4F7FF", river:"#7CC46A", hills:"#FF8FB1", treehouse:"#8A5A34", pinwheel:"#C98A4B", plain:mix(th.wall, "#000000", .2) }[w];
    const path = () => { ctx.beginPath(); ctx.moveTo(bx, GY + 4); ctx.lineTo(bx, PY + 28); ctx.moveTo(bx, PY + 30); ctx.quadraticCurveTo(bx - 4, PY + 6, tl.x, tl.y); ctx.moveTo(bx, PY + 30); ctx.quadraticCurveTo(bx + 4, PY + 6, tr.x, tr.y); };
    ctx.strokeStyle = "rgba(16,8,36,.55)"; ctx.lineWidth = 17; path(); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 12; path(); ctx.stroke();
    if (w === "hills"){ ctx.setLineDash([7, 7]); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 12; path(); ctx.stroke(); ctx.setLineDash([]); }
    if (w === "river"){ ctx.strokeStyle = "#3F7F3A"; ctx.lineWidth = 2; for (let y = GY - 20; y > PY + 30; y -= 22){ ctx.beginPath(); ctx.moveTo(bx - 6, y); ctx.lineTo(bx + 6, y); ctx.stroke(); } }
    if (w === "treehouse"){ ctx.fillStyle = "#6CC24A"; ctx.beginPath(); ctx.ellipse(tr.x + 8, tr.y - 4, 10, 5, -.6, 0, 7); ctx.fill(); }
    if (w === "pinwheel"){ wheel(ctx, tl.x, tl.y - 6, 11, sc.t * 3, [th.neon2, th.neon]); wheel(ctx, tr.x, tr.y - 6, 11, -sc.t * 3, [th.accent, th.neon]); }
    if (w === "sky"){ const by = tl.y - 50 + Math.sin(sc.t * 1.5) * 4; ctx.strokeStyle = "rgba(60,60,90,.5)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tl.x, tl.y); ctx.lineTo(tl.x - 6, by + 14); ctx.stroke(); ctx.fillStyle = th.accent; ctx.beginPath(); ctx.ellipse(tl.x - 6, by, 11, 14, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function drawBand(ctx, sc, tip, bx, by, r){ const col = sc.plain ? "#DDDDDD" : WORLDS[sc.w].band(sc.th); ctx.save(); ctx.lineCap = "round"; ctx.strokeStyle = "rgba(16,8,36,.45)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(bx, by); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.stroke(); if (sc.f.glow){ ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.stroke(); } ctx.restore(); }

  /* ---------- 5. Drawing blocks, balls, pickups and effects ---------- */
  function drawBlock(ctx, sc, b){
    const cols = sc.mats[b.mat], w = b.hx * 2 * PPM, h = b.hy * 2 * PPM, x = -w / 2, y = -h / 2, a0 = b.down ? clamp(b.fadeT / .9, 0, 1) : 1;
    ctx.save(); ctx.translate(X(b.x), Y(b.y)); ctx.rotate(-b.a);
    const rad = b.mat === "stone" ? 7 : 4;
    if (b.gold && !sc.plain) blob(ctx, 0, 0, w * 1.4, "#FFD23F", .45 + .2 * Math.sin(sc.t * 3));
    ctx.globalAlpha = a0 * (b.mat === "ice" ? .86 : 1); rr(ctx, x, y, w, h, rad); ctx.fillStyle = cols[0]; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = cols[1]; ctx.fillRect(x, y + h * .72, w, h * .28); ctx.globalAlpha = a0;
    if (b.mat === "light"){
      ctx.strokeStyle = K.hexA(cols[1], .7); ctx.lineWidth = 1.6;
      if (sc.w === "space" && !sc.plain){ ctx.fillStyle = cols[1]; [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sx, sy]) => { ctx.beginPath(); ctx.arc(sx * (w / 2 - 5), sy * (h / 2 - 5), 2, 0, 7); ctx.fill(); }); }
      else if (w >= h){ for (const k of [.34, .6]){ ctx.beginPath(); ctx.moveTo(x + 3, y + h * k); ctx.quadraticCurveTo(0, y + h * k + 3, x + w - 3, y + h * k); ctx.stroke(); } }
      else { for (const k of [.34, .64]){ ctx.beginPath(); ctx.moveTo(x + w * k, y + 3); ctx.quadraticCurveTo(x + w * k + 3, 0, x + w * k, y + h - 3); ctx.stroke(); } }
    } else if (b.mat === "ice"){
      ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(x + w * .15, y); ctx.lineTo(x + w * .38, y); ctx.lineTo(x, y + h * .5); ctx.lineTo(x, y + h * .2); ctx.fill();
    } else if (b.mat === "stone"){
      ctx.fillStyle = cols[1]; const r = lcg(1 + (b.seed * 1e6 | 0)); for (let i = 0; i < 4; i++){ ctx.beginPath(); ctx.arc(x + r() * w, y + r() * h * .7, 1.5 + r() * 2.5, 0, 7); ctx.fill(); }
    } else { ctx.fillStyle = "rgba(255,255,255,.6)"; star(ctx, 0, 0, Math.min(w, h) * .3, 0); ctx.fill(); }
    const dmg = 1 - b.hp / b.hp0;
    if (dmg > .28){ ctx.strokeStyle = "rgba(30,15,40,.7)"; ctx.lineWidth = 2; b.cracks.slice(0, dmg > .58 ? 2 : 1).forEach((pts) => { ctx.beginPath(); pts.forEach(([u, v], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, u * w / 2, v * h / 2)); ctx.stroke(); }); }
    if (b.pulse > 0){ ctx.fillStyle = "rgba(255,255,255," + (.35 * b.pulse) + ")"; ctx.fillRect(x, y, w, h); }
    ctx.restore();
    rr(ctx, x, y, w, h, rad); ctx.strokeStyle = "rgba(16,8,36,.6)"; ctx.lineWidth = 2.5; ctx.stroke();
    if (sc.f.glow) K.neon(ctx, () => rr(ctx, x + 1, y + 1, w - 2, h - 2, rad), b.gold ? "#FFD23F" : sc.th.neon, 2);
    ctx.restore();
  }
  /** A ball with its own color, marking (turns as it rolls) and two eyes that look where it is going and blink. */
  function drawBall(ctx, sc, kind, x, y, r, ang, lx, ly, sq, sqA, blink){
    const k = BALLS[kind]; ctx.save(); ctx.translate(x, y);
    if (sq > 0){ ctx.rotate(sqA); ctx.scale(1 - .22 * sq, 1 + .16 * sq); ctx.rotate(-sqA); }
    if (sc.f.glow) blob(ctx, 0, 0, r * 2, k.col, .5);
    const g = ctx.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r); g.addColorStop(0, mix(k.col, "#ffffff", .45)); g.addColorStop(.6, k.col); g.addColorStop(1, k.dark);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip(); ctx.rotate(-ang); ctx.strokeStyle = ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = r * .13; ctx.lineCap = "round";
    if (kind === "classic"){ ctx.beginPath(); ctx.arc(-r * 1.25, 0, r * .95, -.7, .7); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 1.25, 0, r * .95, Math.PI - .7, Math.PI + .7); ctx.stroke(); }
    else if (kind === "split"){ for (let i = 0; i < 3; i++){ const a = i * 2.094 + Math.PI / 2; ctx.beginPath(); ctx.arc(Math.cos(a) * r * .55, Math.sin(a) * r * .55, r * .15, 0, 7); ctx.fill(); } }
    else if (kind === "zoom"){ for (const dx of [-.3, .12]){ ctx.beginPath(); ctx.moveTo((dx - .18) * r, r * .55); ctx.lineTo((dx + .12) * r, r * .25); ctx.lineTo((dx - .18) * r, -r * .05); ctx.stroke(); } }
    else if (kind === "heavy"){ ctx.fillStyle = "rgba(20,16,40,.55)"; ctx.fillRect(-r, r * .2, 2 * r, r * .32); ctx.fillStyle = "rgba(255,255,255,.7)"; [-.5, .5].forEach((dx) => { ctx.beginPath(); ctx.arc(dx * r, r * .36, r * .08, 0, 7); ctx.fill(); }); }
    else if (kind === "pop"){ ctx.beginPath(); ctx.arc(0, r * .15, r * .62, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, r * .15, r * .3, 0, 7); ctx.stroke(); }
    else { ctx.beginPath(); for (let i = 0; i <= 5; i++) ctx.lineTo(-r * .75 + i * r * .3, r * .42 + (i % 2 ? -1 : 1) * r * .16); ctx.stroke(); }
    ctx.restore();
    // eyes stay upright
    const ex = clamp(lx, -1, 1) * r * .08, ey = clamp(ly, -1, 1) * r * .08;
    for (const s of [-1, 1]){ ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(s * r * .3, -r * .22, r * .2, blink ? r * .04 : r * .24, 0, 0, 7); ctx.fill(); if (!blink){ ctx.fillStyle = "#1A0B45"; ctx.beginPath(); ctx.arc(s * r * .3 + ex, -r * .2 + ey, r * .11, 0, 7); ctx.fill(); } }
    if (kind === "heavy"){ ctx.strokeStyle = "#1A0B45"; ctx.lineWidth = r * .08; for (const s of [-1, 1]){ ctx.beginPath(); ctx.moveTo(s * r * .12, -r * .44); ctx.lineTo(s * r * .48, -r * .52); ctx.stroke(); } }
    ctx.strokeStyle = "rgba(16,8,36,.65)"; ctx.lineWidth = Math.max(2, r * .1); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    if (sc.f.glow) K.neon(ctx, () => { ctx.beginPath(); ctx.arc(0, 0, r + 2, 0, 7); }, sc.th.neon, 2);
    ctx.restore();
  }
  function drawPickup(ctx, sc, p){
    const k = PICKS[p.kind], x = X(p.x), y = Y(p.y) + Math.sin(sc.t * 2 + p.ph) * 8, r = 20, pulse = .5 + .5 * Math.sin(sc.t * 3 + p.ph);
    blob(ctx, x, y, r * 2.4, k.col, .35 + .25 * pulse);
    ctx.fillStyle = "rgba(16,8,36,.75)"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    K.neon(ctx, () => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); }, k.col, 3);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(sc.t * 1.5 + p.ph) * .15); ctx.fillStyle = k.col; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = (p.kind === "big" ? 13 : 16) + "px " + K.FONT; ctx.fillText(k.sym, 0, 1); ctx.restore();
  }
  function drawBumper(ctx, sc, b){
    const x = X(b.x), y = Y(b.y), w = b.hx * 2 * PPM, h = b.hy * 2 * PPM, th = sc.th;
    blob(ctx, x, y, h * .9, th.neon2, .3);
    ctx.fillStyle = "rgba(16,8,36,.85)"; rr(ctx, x - w / 2, y - h / 2, w, h, 10); ctx.fill();
    K.neon(ctx, () => rr(ctx, x - w / 2, y - h / 2, w, h, 10), th.neon2, 3);
    ctx.strokeStyle = K.hexA(th.neon2, .8); ctx.lineWidth = 2.5; for (let i = -1; i <= 1; i++){ ctx.beginPath(); ctx.moveTo(x - 6, y + i * 26 - 4); ctx.lineTo(x, y + i * 26 + 3); ctx.lineTo(x + 6, y + i * 26 - 4); ctx.stroke(); }
  }

  /** Draws one whole frame of the scene. ui = the in-play overlays (only while running). */
  function drawScene(ctx, sc, W, H, ui){
    const cam = sc.cam, t = sc.t, th = sc.th, WD = WORLDS[sc.w];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    K.paintSky(ctx, W, H, sc.c, t * 1000);
    const S0 = Math.min(W / 1160, H / 725), S = S0 * cam.z, half = W / (2 * S), cx = half * 2 >= 1280 ? 640 : clamp(cam.cx, half, 1280 - half);   // rest view: 29 x 18 m
    let jx = 0, jy = 0; if (cam.shake > .3){ jx = (Math.random() - .5) * cam.shake; jy = (Math.random() - .5) * cam.shake; }
    const layer = (p) => ctx.setTransform(S, 0, 0, S, W / 2 - (640 + (cx - 640) * p) * S + jx * S * p, H - 800 * S + cam.lift * S * p + jy * S * p);
    sc.view.S = S; sc.view.ox = W / 2 - cx * S + jx * S; sc.view.oy = H - 800 * S + cam.lift * S + jy * S; sc.view.W = W; sc.view.H = H;
    if (!sc.plain){ layer(.3); WD.far(ctx, sc, t); layer(.6); WD.mid(ctx, sc, t); }
    layer(1);
    (sc.plain ? plainGround : WD.ground)(ctx, sc);
    if (sc.plat) (sc.plain ? plainPlat : WD.plat)(ctx, sc, X(sc.plat.x0), X(sc.plat.x1), Y(sc.plat.top));
    sc.ledges.forEach((g) => drawLedge(ctx, sc, g));
    if (sc.wind){ ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 2; for (let i = 0; i < 9; i++){ const x = (((i * 173 + t * 160 * Math.sign(sc.wind)) % 1700) + 1700) % 1700 - 200, y = 120 + (i * 97) % 520; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 50 * Math.sign(sc.wind), y); ctx.stroke(); } }
    sc.bumpers.forEach((b) => drawBumper(ctx, sc, b));
    sc.pickups.forEach((p) => { if (!p.got) drawPickup(ctx, sc, p); });
    // launcher, back band, waiting balls
    const [tl, tr] = tips(sc); drawLauncher(ctx, sc);
    const n = sc.queue.length, sp = n > 1 ? Math.min(.5, 1 / (n - 1)) : 0;
    sc.queue.forEach((k, i) => { const r = i === 0 ? .32 : .23; drawBall(ctx, sc, k, X(3.75 - i * sp), Y(GROUND + r), r * PPM, 0, 1, 0, 0, 0, false); });
    const lb = sc.loaded ? sc.aimBall || { x:POUCH.x, y:POUCH.y } : null;
    if (lb) drawBand(ctx, sc, tr, X(lb.x), Y(lb.y), sc.ballR);
    else { drawBand(ctx, sc, tr, (tl.x + tr.x) / 2, Math.max(tl.y, tr.y) + 6, 0); }
    sc.blocks.forEach((b) => drawBlock(ctx, sc, b));
    // flying balls with trails
    for (const b of sc.balls){
      const k = BALLS[b.kind], tr2 = b.trail, a = b.out ? Math.max(0, b.fade) : 1;
      ctx.globalAlpha = a;
      for (let i = 0; i < tr2.length; i += 2){ const f = i / tr2.length; ctx.fillStyle = K.hexA(k.col, .28 * f); ctx.beginPath(); ctx.arc(tr2[i], tr2[i + 1], b.r * PPM * (.35 + .55 * f), 0, 7); ctx.fill(); }
      if (b.zoomT > 0){ ctx.strokeStyle = K.hexA("#ffffff", .6 * b.zoomT / .45); ctx.lineWidth = 3; for (const o of [-.6, 0, .6]){ const sp2 = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / sp2, uy = b.vy / sp2; ctx.beginPath(); ctx.moveTo(X(b.x - ux * b.r * 1.2 - uy * o * b.r), Y(b.y - uy * b.r * 1.2 + ux * o * b.r)); ctx.lineTo(X(b.x - ux * b.r * 4 - uy * o * b.r), Y(b.y - uy * b.r * 4 + ux * o * b.r)); ctx.stroke(); } }
      if (b.powerReady && b === sc.main){ ctx.strokeStyle = K.hexA("#ffffff", .35 + .3 * Math.sin(t * 6)); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), b.r * PPM + 7 + 2 * Math.sin(t * 6), 0, 7); ctx.stroke(); }
      drawBall(ctx, sc, b.kind, X(b.x), Y(b.y), b.r * PPM, b.a, b.vx / 8, -b.vy / 8, b.sq || 0, b.sqA || 0, false);
      ctx.globalAlpha = 1;
    }
    if (lb){ drawBall(ctx, sc, sc.loaded, X(lb.x), Y(lb.y), sc.ballR * (sc.bigNext ? 1.5 : 1) * PPM, 0, 1, -.3, 0, 0, (t % 3.2) < .12); drawBand(ctx, sc, tl, X(lb.x), Y(lb.y), sc.ballR); }
    // dotted aim arc (first ~0.6 s of flight)
    if (sc.aim){ const { vx, vy } = sc.aim; for (let i = 1; i <= 15; i++){ const tt = i * .04, x = POUCH.x + vx * tt, y = POUCH.y + vy * tt + .5 * GRAV * tt * tt; ctx.fillStyle = "rgba(255,255,255," + (.9 - i * .045) + ")"; ctx.beginPath(); ctx.arc(X(x), Y(y), 5.5 - i * .22, 0, 7); ctx.fill(); } }
    // effects: shards, sparkles, pop rings, star shower, pop-ups
    for (const s of sc.shards){ ctx.save(); ctx.globalAlpha = clamp(s.life, 0, 1); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.fillStyle = s.col; ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h); ctx.restore(); }
    sc.parts.draw(ctx, 1);
    for (const r of sc.rings){ const k = r.t / .5; ctx.strokeStyle = K.hexA(BALLS.pop.col, .8 * (1 - k)); ctx.lineWidth = 8 * (1 - k) + 2; ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), r.R * PPM * easeOut(k), 0, 7); ctx.stroke(); }
    for (const s of sc.stars){ ctx.fillStyle = s.col; ctx.globalAlpha = clamp(s.life, 0, 1); star(ctx, s.x, s.y, s.r, s.a); ctx.fill(); ctx.globalAlpha = 1; }
    sc.pops.draw(ctx, 24); sc.bigPops.draw(ctx, 40);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ui) ui(ctx, W, H, S);
    K.finish(ctx, W, H);
  }

  /* ---------- 6. The game ---------- */
  function run(c, canvas, hud, onEnd){
    const sc = makeScene(c), th = sc.th, f = sc.f, ctx = canvas.getContext("2d");
    const N = clamp(Math.round(c.levels || 3), 1, 5), NB = clamp(Math.round(c.count == null ? 4 : c.count), 2, 8) + (c.big ? 1 : 0);   // bigger towers: one more ball
    const L0 = clamp(Math.round(+c.startAt || 0), 0, N - 1) + 1;   // c.startAt is 0-based; levels here are 1-based
    const tScale = (1 + (K.speedMult(c) - 1) * .55) * (f.calm ? .9 : 1);
    const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const st = { paused:false, level:1, levels:N, score:0, shown:0, left:0, state:"ready", timer:0, chain:0, mult:1, shotKnocks:0, dbl:0, big:0, stars:0, starT:0, used:0, calmT:0 };
    const keys = K.keys(canvas), fit = K.fitCanvas(canvas), kb = { ang:38, pow:.75, used:false }, breakQ = [];
    let raf = 0, last = performance.now(), stopped = false, ended = false, acc = 0, drag = null, hintSeen = false, grp = 1, hint = "", hintT = 0, labelT = 0, lastHud = "";
    sc.wind = f.wind ? (Math.random() < .5 ? -1 : 1) * 1.5 : 0;

    function startLevel(L){ st.level = L; buildLevel(sc, L, L === N, true); sc.queue = makeQueue(L, NB + (L === N && L >= 3 ? 1 : 0)); sc.loaded = null;   /* the big finale fortress gets one extra ball */ st.left = sc.blocks.length; st.used = 0; st.chain = 0; st.mult = 1; }
    function loadNext(){
      sc.loaded = sc.queue.shift() || null; if (!sc.loaded){ st.state = "out"; st.timer = .8; return; }
      st.state = "aim"; st.shotKnocks = 0; drag = null; labelT = 0; sc.bigNext = st.big > 0;
      if (sc.loaded !== "classic" && !hintSeen){ hintSeen = true; hint = "Tap while it flies to use its power!"; hintT = 5; }
    }
    function launch(vx, vy){
      const kind = sc.loaded, big = st.big > 0, r = sc.ballR * (big ? 1.5 : 1);
      const b = addCircle(sc.E, POUCH.x, POUCH.y, r, 3.4, { tag:"ball", kind, fr:.5, e:kind === "bouncy" ? .45 : .28, noSleep:true });
      Object.assign(b, { vx, vy, w:-vx / r * .2, age:0, slowT:0, fade:1, trail:[], dmgMul:big ? 1.5 : 1, out:false, powerReady:kind !== "classic" });
      if (big) st.big--;
      sc.balls.push(b); sc.main = b; sc.loaded = null; sc.aim = null; sc.aimBall = null; st.state = "fly"; st.used++;
      if (hint.startsWith("Drag")) hintT = 0;
      sc.parts.burst(PX, PY, th.neon, 10, .6);
    }
    function addKid(b, ang){ const c2 = Math.cos(ang), s2 = Math.sin(ang), k = addCircle(sc.E, b.x - s2 * b.r * 2.2, b.y + c2 * b.r * 2.2 * Math.sign(ang), b.r, 3.4, { tag:"ball", kind:b.kind, fr:.5, e:.28, noSleep:true, grp:b.grp }); Object.assign(k, { vx:(b.vx * c2 - b.vy * s2) * 1.02, vy:(b.vx * s2 + b.vy * c2) * 1.02, w:b.w, age:b.age, slowT:0, fade:1, trail:[], dmgMul:b.dmgMul, out:false, powerReady:false }); sc.balls.push(k); }
    /** Fires the flying ball's power (tap / click / Space). */
    function usePower(){
      const b = sc.main; if (!b || b.gone || b.out || !b.powerReady) return;
      b.powerReady = false; const sp = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / sp, uy = b.vy / sp;
      if (b.kind === "split"){ b.grp = ++grp; b.r *= .74; setMass(b, 3.4 * Math.PI * b.r * b.r); addKid(b, .26); addKid(b, -.26); }
      else if (b.kind === "zoom"){ const v = Math.max(24, sp * 1.6); b.vx = ux * v; b.vy = uy * v; b.noG = .45; b.zoomT = .45; b.dmgMul *= 1.5; }
      else if (b.kind === "heavy"){ setMass(b, b.mass * 6); b.vx *= .45; b.vy = Math.min(b.vy, 0) - 12; b.dmgMul *= 2.2; b.e = 0; b.heavy = true; }
      else if (b.kind === "pop"){ popWave(b.x, b.y); b.out = true; b.fade = 0; removeBody(sc.E, b); }
      else if (b.kind === "bouncy"){ b.e = .95; b.vy = Math.max(b.vy, 0) + 7; b.dmgMul *= 1.2; }
      sc.parts.burst(X(b.x), Y(b.y), BALLS[b.kind].col, 18, 1);
      sc.bigPops.add(X(b.x), Y(b.y) - 40, BALLS[b.kind].word, b.kind === "heavy" ? "#E6E3FF" : BALLS[b.kind].col);
    }
    /** Pop ball: a round push-wave that shoves nearby blocks outward and dents them. */
    function popWave(x, y){
      const R = 3.8; sc.rings.push({ x, y, R, t:0 });
      for (const b of sc.blocks){ if (b.down || b.gone) continue; const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy), k = clamp(1 - d / (R + .5), 0, 1); if (!k) continue;
        wake(b); b.vx += dx / (d || 1) * 11 * k; b.vy += dy / (d || 1) * 11 * k + 3 * k; b.w += rnd(-4, 4) * k; hurt(b, 7 * k); }
      if (!reduce) sc.cam.shake = 10;
    }
    function hurt(b, dmg){ if (b.tag !== "block" || b.down || dmg <= 0) return; b.hp -= dmg; b.pulse = 1; if (b.hp <= 0 && !breakQ.includes(b)) breakQ.push(b); }
    /** Contact callback: damage blocks by impact speed and the other body's weight; squash balls; sparks. */
    function onImpact(ar, v){
      if (v < 1.8) return;
      const p = ar.a, q = ar.b, c0 = ar.cs[0];
      for (const [me, other] of [[p, q], [q, p]]){
        if (me.tag === "block"){ const om = other.dyn ? other.mass : 3; hurt(me, (v - 1.8) * Math.sqrt(clamp(om, .3, 8)) * (other.tag === "ball" ? other.dmgMul : 1)); }
        if (me.tag === "ball" && v > 3){ me.sq = Math.min(1, v / 12); me.sqA = Math.atan2(-c0.ny, c0.nx); }
      }
      if (v > 3.5 && (p.tag === "ball" || q.tag === "ball" || v > 6)) sc.parts.burst(X(c0.x), Y(c0.y), v > 8 ? th.accent : "#FFFFFF", Math.min(14, 3 + v | 0), .5);
      if (!reduce && v > 9 && (p.heavy || q.heavy)) sc.cam.shake = Math.max(sc.cam.shake, 8);
    }
    function shardsFor(b){ const cols = sc.mats[b.mat]; for (let i = 0; i < 9; i++) sc.shards.push({ x:X(b.x) + rnd(-12, 12), y:Y(b.y) + rnd(-12, 12), vx:rnd(-160, 160) + b.vx * 30, vy:rnd(-260, -40) - b.vy * 20, a:rnd(0, 6), va:rnd(-8, 8), w:rnd(6, 14), h:rnd(4, 9), col:cols[i % 2], life:1.1 }); }
    /** A block is knocked down: points (x multiplier), pop-ups, and the level clears when none are left. */
    function knock(b, broke){
      if (b.down) return; b.down = true; st.left--; st.shotKnocks++; st.chain++;
      const m = Math.min(4, 1 + Math.floor(st.chain / 3));
      if (m > st.mult){ st.mult = m; sc.bigPops.add(X(b.x), Y(b.y) - 50, "Combo x" + m + "!", th.neon2); }
      const pts = (b.gold ? 500 : 50) * st.mult * (st.dbl > 0 ? 2 : 1); st.score += pts;
      (b.gold ? sc.bigPops : sc.pops).add(X(b.x), Y(b.y), "+" + pts, b.gold ? "#FFD23F" : th.accent);
      sc.parts.burst(X(b.x), Y(b.y), sc.mats[b.mat][0], broke ? 16 : 8, broke ? 1 : .6);
      if (broke){ shardsFor(b); removeBody(sc.E, b); } else b.fadeT = .9;
      if (st.left <= 0 && ["aim", "fly", "settle", "out"].includes(st.state)){ st.state = "clearing"; st.timer = 1.1; }
    }
    function collect(p, b){
      p.got = true; const k = PICKS[p.kind]; sc.parts.burst(X(p.x), Y(p.y), k.col, 22, 1.1); sc.bigPops.add(X(p.x), Y(p.y) - 30, k.name, k.col);
      if (p.kind === "x2") st.dbl = 12; else if (p.kind === "plus") sc.queue.push(["split", "zoom", "pop", "heavy", "bouncy"][Math.random() * (st.level === 1 ? 1 : 5) | 0]); else st.big++;
    }
    function judge(){
      if (st.shotKnocks === 0){ st.chain = 0; st.mult = 1; }
      if (sc.queue.length) loadNext(); else { st.state = "out"; st.timer = .8; }
    }
    function levelBonus(){
      const saved = sc.queue.length + (sc.loaded ? 1 : 0), bonus = saved * 150 * (st.dbl > 0 ? 2 : 1) + 100 * st.level;
      st.stars = saved >= 2 ? 3 : saved === 1 ? 2 : 1; st.starT = 0; st.score += bonus;
      const n = sc.queue.length, sp = n > 1 ? Math.min(.5, 1 / (n - 1)) : 0;
      sc.queue.forEach((k, i) => { sc.pops.add(X(3.75 - i * sp), Y(GROUND + .6), "+150", th.accent); sc.parts.burst(X(3.75 - i * sp), Y(GROUND + .3), BALLS[k].col, 10); });
      if (sc.loaded) sc.parts.burst(PX, PY, BALLS[sc.loaded].col, 10);
      if (st.used === 1) sc.bigPops.add(X((sc.plat.x0 + sc.plat.x1) / 2), Y(9), "Perfect!", "#FFD23F");
      sc.queue = []; sc.loaded = null; sc.aim = null; sc.aimBall = null; hintT = 0;
      K.banner(hud.root, "Clear!", "+" + bonus + " bonus", 1600);
      if (st.level === N) sc.shower = 3.5;
      st.state = "bonus"; st.timer = 2.4;
    }
    function levelIntro(){   // the "Level n" banner, then the first ball loads
      K.banner(hud.root, "Level " + st.level, st.level === N ? "Final tower! Knock it all down." : "Knock down every block!", 1600);
      st.state = "intro"; st.timer = 1.5;
    }
    function nextLevel(){
      if (st.level >= N){ st.state = "finale"; st.timer = 1.4; return; }
      startLevel(st.level + 1); levelIntro();
    }
    function finish(won){
      if (ended) return; ended = true; st.state = "over";
      const b = K.best(TYPE, st.score), nb = b.isNew ? " New best!" : "";
      const where = L0 === 1 ? "in all " + N + " levels" : L0 === N ? "in level " + N : "in levels " + L0 + " to " + N;   // started later (c.startAt): name the levels played
      onEnd({ won, text:(won ? (N > 1 ? "You knocked down every block " + where + " with " + st.score + " points!" : "You knocked down every block with " + st.score + " points!")
        : "So close! " + st.left + (st.left === 1 ? " block was" : " blocks were") + " still standing, and you scored " + st.score + " points.") + nb });
    }
    // test helpers (used by the bench to drive late levels)
    st.debug = { clear(){ sc.blocks.forEach((b) => { if (!b.down) knock(b, true); }); }, drain(){ sc.queue.length = 0; },
      blocks:() => sc.blocks.map((b) => [+b.x.toFixed(3), +b.y.toFixed(3), +b.a.toFixed(3), b.sleep ? 1 : 0]), wakeAll(){ sc.blocks.forEach(wake); },
      level(L, name){ startLevel(L); if (name){ buildLevel(sc, L, L === N, true, name); st.left = sc.blocks.length; } loadNext(); }, step(n){ for (let i = 0; i < n; i++) stepEngine(sc.E, DT, null); }, sc };

    /* aiming: drag back from the ball (relative drag, starts near the launcher), or keyboard angle/power */
    function toWorld(e){ const r = canvas.getBoundingClientRect(), v = sc.view, sx = (e.clientX - r.left) * canvas.width / r.width, sy = (e.clientY - r.top) * canvas.height / r.height; return { x:(sx - v.ox) / v.S / PPM, y:WH - (sy - v.oy) / v.S / PPM }; }
    function setAim(dx, dy){
      let len = Math.min(MAXPULL, Math.hypot(dx, dy)), ang = Math.atan2(dy, dx);
      if (len < .05){ sc.aim = null; sc.aimBall = null; return 0; }
      ang = clamp(ang, -.44, 1.48); const ux = Math.cos(ang), uy = Math.sin(ang), pw = len / MAXPULL;
      sc.aim = { vx:ux * pw * VMAX, vy:uy * pw * VMAX }; sc.aimBall = { x:POUCH.x - ux * len * .7, y:Math.max(GROUND + sc.ballR, POUCH.y - uy * len * .7) };   /* the ball moves back a bit less than the finger */
      return pw;
    }
    const onDown = (e) => {
      if (st.paused || stopped) return; canvas.focus({ preventScroll:true }); e.preventDefault();
      const p = toWorld(e);
      if (st.state === "aim" && (Math.hypot(p.x - POUCH.x, p.y - POUCH.y) < 3.4 || p.x < 12)){ drag = { id:e.pointerId, x:p.x, y:p.y, pw:0 }; try { canvas.setPointerCapture(e.pointerId); } catch(err){} }
      else if (st.state === "fly") usePower();
    };
    const onMove = (e) => { if (!drag || e.pointerId !== drag.id || st.state !== "aim") return; const p = toWorld(e); drag.pw = setAim(drag.x - p.x, drag.y - p.y); };
    const onUp = (e) => { if (!drag || e.pointerId !== drag.id) return; const pw = drag.pw; drag = null; if (st.state === "aim" && pw >= .15 && sc.aim) launch(sc.aim.vx, sc.aim.vy); else { sc.aim = null; sc.aimBall = null; } };
    canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp);

    function physStep(){
      sc.simT += DT;
      for (const bp of sc.bumpers){ const ny = bp.cy + bp.amp * Math.sin(sc.simT * bp.sp + bp.ph); bp.vy = (ny - bp.y) / DT; bp.y = ny; }
      for (const b of sc.balls){ b.ax = sc.wind * (.8 + .2 * Math.sin(sc.simT * 1.3)); if (b.noG > 0){ b.noG -= DT; b.gs = b.noG > 0 ? 0 : 1; } b.touch = false; }
      stepEngine(sc.E, DT, onImpact);
      for (const b of sc.balls) if (b.touch){ const k = 1 - 1.5 * DT; b.vx *= k; b.w *= k; }
      while (breakQ.length){ const b = breakQ.pop(); if (!b.down) knock(b, true); }
    }
    function update(dt){
      sc.t += dt;
      // keyboard
      if (st.state === "aim"){
        const L = keys.l, R = keys.r, U = keys.u, D = keys.d;
        if (L || R || U || D){ kb.used = true; drag = null; kb.ang = clamp(kb.ang + ((L ? 1 : 0) - (R ? 1 : 0)) * 50 * dt, -20, 80); kb.pow = clamp(kb.pow + ((U ? 1 : 0) - (D ? 1 : 0)) * .5 * dt, .2, 1); }
        if (kb.used && !drag){ const a = kb.ang * Math.PI / 180; setAim(Math.cos(a) * kb.pow * MAXPULL, Math.sin(a) * kb.pow * MAXPULL); }
      }
      if (keys.take("act") || keys.take("enter")){
        if (st.state === "aim"){ if (!sc.aim){ const a = kb.ang * Math.PI / 180; setAim(Math.cos(a) * kb.pow * MAXPULL, Math.sin(a) * kb.pow * MAXPULL); } launch(sc.aim.vx, sc.aim.vy); }
        else if (st.state === "fly") usePower();
      }
      // physics, fixed steps
      acc += dt * tScale; let n = 0; while (acc >= DT && n < 6){ physStep(); acc -= DT; n++; } if (n === 6) acc = 0;
      // blocks: knocked when below their platform or out of the world; fade, crack pulse
      for (const b of sc.blocks){
        if (b.gone) continue;
        if (!b.down && (b.y < b.home - .15 || b.x < -3 || b.x > 37 || b.y < -2)) knock(b, false);
        if (b.down && !b.gone){ b.fadeT -= dt; if (b.fadeT <= 0 || b.y < -2) removeBody(sc.E, b); }
        if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - dt * 3);
      }
      sc.blocks = sc.blocks.filter((b) => !b.gone);
      // balls: trails, done when slow / gone / too old, pickups
      for (const b of sc.balls){
        if (b.gone) continue; b.age += dt;
        b.trail.push(X(b.x), Y(b.y)); if (b.trail.length > 40) b.trail.splice(0, 2);
        if (f.magic && !b.out) sc.parts.trail(X(b.x) + rnd(-6, 6), Y(b.y) + rnd(-6, 6), Math.random() < .5 ? th.neon : th.accent);
        if (b.sq > 0) b.sq = Math.max(0, b.sq - dt * 5); if (b.zoomT > 0) b.zoomT -= dt;
        b.slowT = Math.hypot(b.vx, b.vy) < .5 ? b.slowT + dt : 0;
        if (!b.out && (b.x > 38 || b.x < -5 || b.y < -3 || b.slowT > .7 || b.age > 8)) b.out = true;
        if (b.out){ b.fade -= dt * 3; if (b.fade <= 0) removeBody(sc.E, b); continue; }
        for (const p of sc.pickups) if (!p.got && Math.hypot(p.x - b.x, p.y + Math.sin(sc.t * 2 + p.ph) * .2 - b.y) < b.r + .8) collect(p, b);
      }
      sc.balls = sc.balls.filter((b) => !b.gone);
      // effects
      sc.parts.update(dt); sc.pops.update(dt); sc.bigPops.update(dt);
      sc.shards.forEach((s) => { s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.va * dt; s.life -= dt; }); sc.shards = sc.shards.filter((s) => s.life > 0);
      sc.rings.forEach((r) => { r.t += dt; }); sc.rings = sc.rings.filter((r) => r.t < .5);
      if (sc.shower > 0){ sc.shower -= dt; for (let i = 0; i < 2; i++) sc.stars.push({ x:rnd(-100, 1380), y:-20 - sc.cam.lift, vy:rnd(120, 260), vx:rnd(-30, 30), r:rnd(7, 15), a:rnd(0, 6), va:rnd(-2, 2), col:[th.accent, th.neon, "#FFD23F", th.neon2][i + (Math.random() * 2 | 0)], life:3 }); }
      sc.stars.forEach((s) => { s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.va * dt; s.life -= dt * .6; }); sc.stars = sc.stars.filter((s) => s.life > 0 && s.y < 900);
      if (st.dbl > 0 && ["aim", "fly", "settle"].includes(st.state)) st.dbl = Math.max(0, st.dbl - dt);
      if (hintT > 0) hintT -= dt; labelT += dt; st.starT += dt;
      st.shown += (st.score - st.shown) * Math.min(1, dt * 6); if (Math.abs(st.score - st.shown) < 1) st.shown = st.score;
      // the shot / level flow
      st.timer -= dt;
      if (st.state === "fly" && !sc.balls.some((b) => !b.out)){ st.state = "settle"; st.timer = 5; st.calmT = 0; }
      else if (st.state === "settle"){ const calm = sc.blocks.every((b) => b.down || b.sleep || (b.vx * b.vx + b.vy * b.vy < .1 && Math.abs(b.w) < .3)); st.calmT = calm ? st.calmT + dt : 0; if (st.calmT > 1.5 || st.timer <= 0) judge(); }
      else if (st.state === "clearing" && st.timer <= 0) levelBonus();
      else if (st.state === "bonus" && st.timer <= 0) nextLevel();
      else if (st.state === "intro" && st.timer <= 0) loadNext();
      else if (st.state === "out" && st.timer <= 0) finish(false);
      else if (st.state === "finale" && st.timer <= 0) finish(true);
      // camera: a slight zoom + pan that follows the flying ball, then eases back
      const cam = sc.cam, lead = st.state === "fly" ? (sc.main && !sc.main.gone && !sc.main.out ? sc.main : sc.balls.find((b) => !b.out)) : null, v = sc.view;
      let tz = 1, tcx = 680, tl = 0;
      if (lead){ tz = 1.1; tcx = X(lead.x) + 60; const topY = 800 - v.H / (v.S / cam.z * 1.1); if (Y(lead.y) < topY + 80) tl = Math.min(500, topY + 80 - Y(lead.y)); }
      const k = 1 - Math.exp(-2.4 * dt); cam.z += (tz - cam.z) * k; cam.cx += (tcx - cam.cx) * k; cam.lift += (tl - cam.lift) * k; cam.shake *= Math.exp(-8 * dt);
      // HUD
      const s1 = "Level " + st.level + "/" + N + " · " + Math.round(st.shown) + " pts", s2 = "Blocks left: " + Math.max(0, st.left);
      if (s1 + s2 !== lastHud){ lastHud = s1 + s2; K.hudSet(hud, s1, s2); }
    }
    /** In-canvas overlays: balls left, multiplier meter, power-up timers, the loaded ball's name, hints, level stars. */
    function ui(ctx, W, H){
      const r = canvas.getBoundingClientRect(), d = canvas.width / (r.width || 1), u = d * clamp(r.height / 480, .75, 1.25), font = "700 " + Math.round(13 * u) + "px 'Plus Jakarta Sans',sans-serif";
      const pill = (text, x, y, col, align) => { ctx.font = font; const w = ctx.measureText(text).width + 20 * u, h = 26 * u, x0 = align === "left" ? x : x - w / 2; ctx.fillStyle = "rgba(10,6,30,.72)"; rr(ctx, x0, y - h / 2, w, h, 8 * u); ctx.fill(); ctx.fillStyle = col || "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(text, x0 + 10 * u, y + 1); return w; };
      // status row, top-right under the Pause/Restart buttons (the HUD tags on the left can wrap on phones)
      const left = sc.queue.length + (sc.loaded ? 1 : 0), bigText = "Giant ball" + (st.big > 1 ? " x" + st.big : "");
      ctx.font = font; const bigW = st.big > 0 ? ctx.measureText(bigText).width + 20 * u : 0;
      const total = Math.max(1, left) * 18 * u + 16 * u + 94 * u + (st.dbl > 0 ? 32 * u : 0) + bigW + (bigW ? 6 * u : 0);
      let x = W - 10 * d - total + 6 * u; const y = 60 * d + 13 * u;
      // balls left (the stakes)
      ctx.fillStyle = "rgba(10,6,30,.6)"; rr(ctx, x - 6 * u, y - 13 * u, Math.max(1, left) * 18 * u + 12 * u, 26 * u, 8 * u); ctx.fill();
      for (let i = 0; i < left; i++){ const k = i === 0 && sc.loaded ? sc.loaded : sc.queue[i - (sc.loaded ? 1 : 0)]; ctx.fillStyle = BALLS[k].col; ctx.beginPath(); ctx.arc(x + 9 * u + i * 18 * u, y, 7 * u, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.5 * u; ctx.stroke(); }
      if (!left){ ctx.fillStyle = "rgba(255,255,255,.4)"; ctx.beginPath(); ctx.arc(x + 9 * u, y, 7 * u, 0, 7); ctx.stroke(); }
      x += Math.max(1, left) * 18 * u + 16 * u;
      // multiplier and its meter (chain of knocked blocks)
      ctx.font = Math.round(16 * u) + "px " + K.FONT; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      ctx.fillStyle = "rgba(10,6,30,.6)"; rr(ctx, x - 6 * u, y - 13 * u, 92 * u, 26 * u, 8 * u); ctx.fill();
      ctx.fillStyle = st.mult > 1 ? th.neon2 : "rgba(255,255,255,.75)"; ctx.fillText("x" + st.mult, x, y + 1);
      const mw = 50 * u, mx = x + 30 * u, prog = st.mult >= 4 ? 1 : (st.chain % 3) / 3; ctx.fillStyle = "rgba(255,255,255,.18)"; rr(ctx, mx, y - 4 * u, mw, 8 * u, 4 * u); ctx.fill();
      st.meter = (st.meter || 0) + (prog - (st.meter || 0)) * .2; ctx.fillStyle = th.neon2; rr(ctx, mx, y - 4 * u, Math.max(.01, mw * st.meter), 8 * u, 4 * u); ctx.fill();
      x += 100 * u;
      // active pickups with timer ring
      if (st.dbl > 0){ ctx.strokeStyle = "rgba(255,255,255,.2)"; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(x + 12 * u, y, 12 * u, 0, 7); ctx.stroke(); ctx.strokeStyle = PICKS.x2.col; ctx.beginPath(); ctx.arc(x + 12 * u, y, 12 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * st.dbl / 12); ctx.stroke(); ctx.fillStyle = PICKS.x2.col; ctx.font = Math.round(10 * u) + "px " + K.FONT; ctx.textAlign = "center"; ctx.fillText("x2", x + 12 * u, y + 1); x += 32 * u; }
      if (st.big > 0){ ctx.textAlign = "left"; pill(bigText, x - 6 * u, y, PICKS.big.col, "left"); }
      // loaded ball name above the launcher
      if (sc.loaded && st.state === "aim"){ const v = sc.view; ctx.globalAlpha = easeOut(labelT / .3); pill(BALLS[sc.loaded].name, v.ox + PX * v.S, v.oy + Y(6.4) * v.S, BALLS[sc.loaded].col); ctx.globalAlpha = 1; }
      // hints
      if (hintT > 0){ ctx.globalAlpha = clamp(hintT, 0, 1) * easeOut((5 - hintT) / .4 + .01); pill(hint, W / 2, Math.max(112 * d, H * .24), "#FFE45C"); ctx.globalAlpha = 1; }
      // ball above the top edge: a small arrow
      const lead = sc.main && !sc.main.gone ? sc.main : null; if (lead){ const sy = sc.view.oy + Y(lead.y) * sc.view.S, sx = sc.view.ox + X(lead.x) * sc.view.S; if (sy < 90 * u){ ctx.fillStyle = BALLS[lead.kind].col; ctx.beginPath(); ctx.moveTo(sx, 92 * u); ctx.lineTo(sx - 8 * u, 106 * u); ctx.lineTo(sx + 8 * u, 106 * u); ctx.fill(); } }
      // star rating after a level
      if (st.state === "bonus" || st.state === "finale"){ for (let i = 0; i < 3; i++){ const k = easeOut((st.starT - .25 - i * .22) / .45), sx = W / 2 + (i - 1) * 58 * u, sy = H * .66, rad = 24 * u * (.6 + .4 * k); if (k <= 0) continue; ctx.globalAlpha = k; star(ctx, sx, sy, rad, 0); ctx.fillStyle = i < st.stars ? "#FFD23F" : "rgba(10,6,30,.55)"; ctx.fill(); ctx.strokeStyle = i < st.stars ? "#fff" : "rgba(255,255,255,.5)"; ctx.lineWidth = 2.5 * u; ctx.stroke(); ctx.globalAlpha = 1; } }
    }
    function frame(now){
      if (stopped) return; raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      if (!st.paused) update(dt);
      drawScene(ctx, sc, canvas.width, canvas.height, ui);
    }
    startLevel(L0);
    hint = "Drag back from the ball, then let go!"; hintT = 99;
    K.countdown(hud.root, () => { if (stopped) return; if (L0 > 1) setTimeout(() => { if (!stopped) levelIntro(); }, 650); else loadNext(); });   // a later start: "Level n" banner after "Go!"
    K.hudSet(hud, "Level " + L0 + "/" + N + " · 0 pts", "Blocks left: " + st.left);
    raf = requestAnimationFrame(frame);
    return {
      st,
      stop(){ stopped = true; cancelAnimationFrame(raf); keys.dispose(); fit.dispose(); canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); },
      pause(p){ st.paused = !!p; drag = null; last = performance.now(); },
    };
  }

  /* ---------- 7. Snapshot: the launcher with a ball pulled back and a block structure ---------- */
  function snapshot(canvas, c){
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round((r.width || 320) * d); canvas.height = Math.round((r.height || 200) * d);
    const sc = makeScene(c); sc.t = 2;
    buildLevel(sc, 2, false, false, "twin2");
    sc.queue = ["classic", "pop", "zoom"]; sc.loaded = "split";
    sc.aim = { vx:15, vy:11.5 }; sc.aimBall = { x:POUCH.x - 1.5, y:POUCH.y - 1.15 };
    drawScene(canvas.getContext("2d"), sc, canvas.width, canvas.height, null);
  }

  AGM.games.knock = { run, snapshot, supports:{ startAt:true, big:true } };
})();

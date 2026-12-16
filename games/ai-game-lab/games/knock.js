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

  /** Points the scene at one world: its config, theme (palette) and block colours. Used at the start and, on a world
      tour (c.tour), at every level change. */
  function applyWorld(sc, c){
    const w = MATCOL[c.world] ? c.world : "space", f = sc.f, mats = {};
    for (const k in MATCOL[w]) mats[k] = MATCOL[w][k].map((x) => c.plain ? gray(x, .3) : f.calm ? gray(x, .8) : x);
    mats.gold = c.plain ? ["#D8D0B0", "#A8A080"] : ["#FFD94A", "#E0A800"];
    sc.c = c; sc.th = K.theme(c); sc.w = w; sc.mats = mats;
  }
  function makeScene(c){
    const sc = { f:K.fx(c), plain:!!c.plain, E:makeEngine(), blocks:[], balls:[], ledges:[], pickups:[], bumpers:[], queue:[], loaded:null,
      cam:{ cx:680, z:1, lift:0, shake:0 }, parts:K.particles(), pops:K.popups(), bigPops:K.popups(), shards:[], rings:[], stars:[], t:0, simT:0, wind:0,
      ballR:.42 * clamp(c.size || 1, .8, 1.3), view:{ S:1, ox:0, oy:0, W:1, H:1, u:1 } };
    applyWorld(sc, c);
    return sc;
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
  function pickMat(L){ const r = Math.random(), s = L <= 1 ? 0 : L === 2 ? .15 : L >= 6 ? .34 : .28;   /* level 6 (world tours only) has a little more stone */ return r < s ? "stone" : r < s + .35 ? "ice" : "light"; }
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

  /* ---------- 4. Drawing: deep, layered worlds ----------
     Each world is painted ONCE per screen size into offscreen canvases, in world units: a sky (sun glow), a far layer
     (a painted backdrop image when it has loaded, else procedural scenery washed toward the world's haze color, so
     farther things are lighter and bluer), a mid layer, a near layer (parallax .3 / .6 / .85), the ground strip, light
     rays and a front layer (bokeh, blurred leaves, vignette). Depth of field is baked in when a layer is built: far very
     soft, mid a little soft, the play plane sharp, the front strongly out of focus. No blur filter is ever set per frame.
     Platforms and block pictures are cached the same way; each frame only blits them and draws a few small moving
     things (motes, clouds, pinwheels, water glints). Plain mode keeps the original flat, grey drawing. */
  const RAINBOW = ["#FF6B6B", "#FFB15C", "#FFE45C", "#7BD15C", "#5CC8FF", "#9C7BFF"];
  const tint = (c, k) => mix(c, "#ffffff", k), shade = (c, k) => mix(c, "#000000", k);
  function canvas2(w, h){ const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  /** A small least-recently-used cache: get(key, make). */
  function lru(max){ const m = new Map(), get = (key, make) => { let v = m.get(key); if (v){ m.delete(key); m.set(key, v); return v; } v = make(); m.set(key, v); while (m.size > max) m.delete(m.keys().next().value); return v; };
    get.drop = (test) => { for (const k of [...m.keys()]) if (test(k)) m.delete(k); };   /* let go of entries (a world tour leaving a world) */
    return get; }
  const bgCache = lru(8), platCache = lru(8), spriteCache = lru(240), propCache = lru(16);
  const canBlur = (() => { try { const c = canvas2(1, 1).getContext("2d"); c.filter = "blur(2px)"; return c.filter === "blur(2px)"; } catch (e){ return false; } })();
  function linG(ctx, x0, y0, x1, y1, st){ const g = ctx.createLinearGradient(x0, y0, x1, y1); for (const s of st) g.addColorStop(s[0], s[1]); return g; }
  function radG(ctx, x, y, r0, r1, st){ const g = ctx.createRadialGradient(x, y, r0, x, y, r1); for (const s of st) g.addColorStop(s[0], s[1]); return g; }
  function disc(ctx, x, y, r){ ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  function poly(ctx, pts){ ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); }

  /* Painted art (loaded once each; until an image has loaded, or if it is missing, the drawn-in-code version is used):
     knock-<world>.webp far backdrop, knock-<world>-base.webp tower pedestal, the block/plank pictures and the slingshot. */
  const ART = {}, artWait = new Set(); let artT = 0;
  function art(name){
    let o = ART[name];
    if (!o){
      o = ART[name] = { ok:false, done:false, img:null };
      try { const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async"; im.onload = () => { o.ok = im.naturalWidth > 0; o.done = true; artLoaded(); }; im.onerror = () => { o.done = true; artLoaded(); }; im.src = "/assets/games/arcade-bg/knock-" + name + ".webp"; o.img = im; } catch (e){ o.done = true; /* no images here: keep the drawn versions */ }
    }
    return o.ok ? o.img : null;
  }
  /** Calls the waiting redraws (snapshots) shortly after art arrives; batched so a burst of loads gives one redraw. */
  function artLoaded(){ if (artT) return; artT = setTimeout(() => { artT = 0; const l = [...artWait]; artWait.clear(); l.forEach((f) => f()); }, 40); }
  const PIECES = ["block-wood", "block-glass", "block-stone", "block-gold", "plank-wood", "plank-glass", "slingshot"];
  /** Starts loading everything a world uses; true while some of it is still on its way. */
  function artPending(world){ let p = false; for (const n of [world, world + "-base", ...PIECES]){ art(n); if (!ART[n].done) p = true; } return p; }
  const bgImage = (world) => art(world);
  /* Where each painting's open ground begins (source row of 752), and the world y it is lined up with: just behind the
     game's ground line, so the slingshot and the tower stand on the painted ground with the scenery right behind them. */
  const MEADOW = { space:565, sky:565, river:522, hills:555, treehouse:555, pinwheel:508 }, MEADOW_Y = 716;
  /** Scales the painting so its ground edge sits at MEADOW_Y and it still covers the layer (pans, zoom and the camera lift).
      On very tall screens the scale is capped; above the painting goes a soft fill made from the colours along its top
      edge (squeezed to 16 x 1 px, so it is smooth), faded into the painting's top so no join shows. */
  function paintBackdrop(ctx, e, img, world){
    const iw = img.naturalWidth, ih = img.naturalHeight, m = (MEADOW[world] || 560) * ih / 752, w = e.x1 - e.x0;
    let k = Math.max(w / iw, (MEADOW_Y - e.y0) / m, (812 - MEADOW_Y) / (ih - m));
    k = Math.min(k, Math.max(w / iw, 2.4));
    const dw = iw * k, dx = e.x0 + (w - dw) / 2, top = MEADOW_Y - m * k;
    ctx.drawImage(img, dx, top, dw, ih * k);
    if (top > e.y0){
      const F = Math.min(60, ih * k * .12), cv = canvas2(16, 32), c2 = cv.getContext("2d");
      c2.drawImage(img, 0, 0, iw, Math.max(2, ih * .04), 0, 0, 16, 1); c2.drawImage(cv, 0, 0, 16, 1, 0, 1, 16, 31);
      c2.globalCompositeOperation = "destination-in"; c2.fillStyle = linG(c2, 0, 16, 0, 32, [[0, "#000"], [1, "rgba(0,0,0,0)"]]); c2.fillRect(0, 0, 16, 32);
      ctx.drawImage(cv, 0, 0, 16, 16, dx, e.y0 - 2, dw, top - e.y0 + 2.5); ctx.drawImage(cv, 0, 16, 16, 16, dx, top, dw, F);
    }
  }

  /** A small grain texture (light and dark specks), made once; laid over cached art so no surface is a flat fill. */
  let grainCv = null;
  function grain(ctx, a){
    if (!grainCv){ grainCv = canvas2(96, 96); const g = grainCv.getContext("2d"), r = lcg(4242); for (let i = 0; i < 1500; i++){ g.fillStyle = r() < .5 ? "rgba(0,0,0," + (.25 + r() * .5).toFixed(2) + ")" : "rgba(255,255,255," + (.2 + r() * .45).toFixed(2) + ")"; g.fillRect(r() * 96 | 0, r() * 96 | 0, r() < .25 ? 2 : 1, 1); } }
    const c = ctx.canvas; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-atop"; ctx.globalAlpha = a; ctx.fillStyle = ctx.createPattern(grainCv, "repeat"); ctx.fillRect(0, 0, c.width, c.height); ctx.restore();
  }
  /* ----- scenery pieces (used while building the cached layers) ----- */
  /** A tree trunk lit from the left: round shading, bark ridges, curved bark marks, roots flaring at the base. */
  function trunk(ctx, x, w, y0, y1, c, r, marks){
    ctx.beginPath(); ctx.moveTo(x - w / 2, y0); ctx.lineTo(x + w / 2, y0); ctx.lineTo(x + w / 2, y1 - w * .7);
    ctx.quadraticCurveTo(x + w * .56, y1 - w * .1, x + w * 1.05, y1); ctx.lineTo(x - w * 1.05, y1); ctx.quadraticCurveTo(x - w * .56, y1 - w * .1, x - w / 2, y1 - w * .7); ctx.closePath();
    ctx.fillStyle = linG(ctx, x - w * .6, 0, x + w * .6, 0, [[0, shade(c, .3)], [.22, tint(c, .22)], [.5, c], [.85, shade(c, .4)], [1, shade(c, .55)]]); ctx.fill();
    ctx.save(); ctx.clip(); ctx.lineCap = "round";
    for (let i = 0, n = Math.max(2, w / 8 | 0); i < n; i++){ const xx = x - w / 2 + (i + .5) * w / n + (r() - .5) * 3, ph = r() * 6; ctx.strokeStyle = K.hexA(shade(c, .5), .3 + r() * .25); ctx.lineWidth = 1 + r() * 2; ctx.beginPath(); for (let yy = y0; yy <= y1 + 40; yy += 36) ctx.lineTo(xx + Math.sin(yy * .018 + ph) * 2.5, yy); ctx.stroke(); }
    if (marks){ ctx.strokeStyle = K.hexA(shade(c, .55), .55); ctx.lineWidth = 2.6; for (let yy = y0 + r() * 80; yy < y1 - 30; yy += 60 + r() * 70){ const xx = x + (r() - .5) * w * .45, s = 7 + r() * 9; ctx.beginPath(); ctx.arc(xx, yy - s, s, .5, Math.PI - .5); ctx.stroke(); } }
    ctx.restore();
  }
  /** A leafy clump: dark core, sunlit puffs up and to the left, bright leaf specks. */
  function leaves(ctx, x, y, R, c, r, n){
    n = n || 9; const d = shade(c, .35), l = tint(c, .28), hi = tint(c, .55);
    ctx.fillStyle = d; ctx.beginPath(); for (let i = 0; i < n; i++){ const a = r() * 6.28, k = r() * R * .6; disc(ctx, x + Math.cos(a) * k, y + Math.sin(a) * k * .6, R * (.38 + r() * .25)); } ctx.fill();
    ctx.fillStyle = c; ctx.beginPath(); for (let i = 0; i < n; i++){ const a = r() * 6.28, k = r() * R * .5; disc(ctx, x - R * .1 + Math.cos(a) * k, y - R * .12 + Math.sin(a) * k * .55, R * (.28 + r() * .2)); } ctx.fill();
    ctx.fillStyle = l; ctx.beginPath(); for (let i = 0; i < n - 3; i++){ const a = r() * 6.28, k = r() * R * .4; disc(ctx, x - R * .22 + Math.cos(a) * k, y - R * .26 + Math.sin(a) * k * .5, R * (.15 + r() * .13)); } ctx.fill();
    ctx.fillStyle = K.hexA(hi, .75); ctx.beginPath(); for (let i = 0; i < n; i++){ const a = r() * 6.28, k = r() * R * .5; disc(ctx, x - R * .3 + Math.cos(a) * k, y - R * .32 + Math.sin(a) * k * .5, R * .045 + .8); } ctx.fill();
  }
  function rock(ctx, x, y, w, h, c){
    ctx.fillStyle = radG(ctx, x - w * .22, y - h * .8, h * .05, w * .8, [[0, tint(c, .38)], [.5, c], [1, shade(c, .45)]]);
    ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.bezierCurveTo(x - w * .56, y - h * .7, x - w * .22, y - h * 1.04, x + w * .06, y - h); ctx.bezierCurveTo(x + w * .44, y - h * .96, x + w * .56, y - h * .4, x + w / 2, y); ctx.closePath(); ctx.fill();
  }
  /** A ridge line of summed sines (sharp = peaky mountains). Returns y for x; .base and .amp size its gradient. */
  function ridgeF(base, amp, k, ph, sharp){ const f = (x) => base - amp * (.55 * Math.sin(x * k + ph) + .3 * Math.sin(x * k * 2.3 + ph * 1.7) + .15 * (sharp ? 2 * Math.abs(Math.sin(x * k * 5.3 + ph)) - 1 : Math.sin(x * k * 4.7 + ph * .3))); f.base = base; f.amp = amp; return f; }
  function ridge(ctx, e, f, top, bot, rim){
    ctx.beginPath(); ctx.moveTo(e.x0 - 20, e.y1 + 10); for (let x = e.x0 - 20; x <= e.x1 + 30; x += 10) ctx.lineTo(x, f(x)); ctx.lineTo(e.x1 + 30, e.y1 + 10); ctx.closePath();
    ctx.fillStyle = linG(ctx, 0, f.base - f.amp, 0, f.base + 150, [[0, top], [1, bot]]); ctx.fill();
    if (rim){ ctx.strokeStyle = rim; ctx.lineWidth = 2.5; ctx.beginPath(); for (let x = e.x0 - 20; x <= e.x1 + 30; x += 10) ctx.lineTo(x, f(x) + 1.5); ctx.stroke(); }
  }
  const PUFF = [[0, 0, 1], [-.95, .25, .7], [.95, .25, .75], [-.45, -.4, .75], [.5, -.35, .68], [-1.6, .45, .45], [1.6, .45, .5]];
  /** A puffy cloud lit from above: soft blue-grey underside, bright rims on top. */
  function puffs(ctx, x, y, s, top, bot){
    ctx.fillStyle = linG(ctx, 0, y - s * 1.2, 0, y + s * .95, [[0, top], [.5, top], [1, bot]]);
    ctx.beginPath(); for (const [dx, dy, r] of PUFF) disc(ctx, x + dx * s, y + dy * s, r * s); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); for (const [dx, dy, r] of PUFF.slice(0, 5)) disc(ctx, x + dx * s - r * s * .1, y + dy * s - r * s * .18, r * s * .7); ctx.fill();
  }
  function blades(ctx, x0, x1, y, h, cols, r, step){
    for (let x = x0; x < x1; x += step * (.4 + r() * .9)){
      const hh = h * (.45 + r() * .75), l = (r() - .5) * hh * .6, w = 1.4 + r() * 1.8;
      ctx.fillStyle = cols[r() * cols.length | 0]; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * .2 + l * .25, y - hh * .55, x + l, y - hh); ctx.quadraticCurveTo(x + w * .3 + l * .3, y - hh * .5, x + w, y); ctx.fill();
    }
  }
  function shroom(ctx, x, y, s, cap){
    ctx.fillStyle = linG(ctx, x - s * .22, 0, x + s * .22, 0, [[0, "#FFF8EC"], [1, "#CDBDA4"]]); ctx.beginPath(); ctx.moveTo(x - s * .22, y); ctx.lineTo(x - s * .15, y - s * .82); ctx.lineTo(x + s * .15, y - s * .82); ctx.lineTo(x + s * .22, y); ctx.fill();
    ctx.fillStyle = radG(ctx, x - s * .25, y - s * 1.15, s * .04, s * .85, [[0, tint(cap, .4)], [.55, cap], [1, shade(cap, .35)]]); ctx.beginPath(); ctx.ellipse(x, y - s * .78, s * .62, s * .5, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.beginPath(); for (const [dx, dy, q] of [[-.3, -.98, .09], [.08, -1.14, .1], [.36, -.92, .07]]) disc(ctx, x + dx * s, y + dy * s, q * s); ctx.fill();
  }
  function pine(ctx, x, y, h, c){
    const w = h * .4; ctx.fillStyle = shade(c, .5); ctx.fillRect(x - h * .03, y - h * .1, h * .06, h * .14);
    for (let k = 0; k < 4; k++){ const yy = y - h * .08 - h * k * .2, ww = w * (1 - k * .2); ctx.fillStyle = linG(ctx, x - ww, 0, x + ww, 0, [[0, tint(c, .2)], [.45, c], [1, shade(c, .32)]]); poly(ctx, [x - ww, yy, x, yy - h * .42, x + ww, yy]); ctx.fill(); }
  }
  function daisies(ctx, x0, x1, y, n, cols, r, s){
    for (let i = 0; i < n; i++){ const x = x0 + r() * (x1 - x0), yy = y + r() * 10, z = (s || 3) * (.7 + r() * .6); ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); for (let k = 0; k < 5; k++){ const a = k * 1.2566; disc(ctx, x + Math.cos(a) * z, yy + Math.sin(a) * z * .7, z * .62); } ctx.fill(); ctx.fillStyle = "#FFC93C"; ctx.beginPath(); disc(ctx, x, yy, z * .45); ctx.fill(); }
  }
  function crystal(ctx, x, y, h, w, ang, c){
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = tint(c, .35); poly(ctx, [-w / 2, 0, -w / 2, -h * .75, 0, -h, 0, 0]); ctx.fill();
    ctx.fillStyle = shade(c, .25); poly(ctx, [0, 0, 0, -h, w / 2, -h * .75, w / 2, 0]); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.6)"; poly(ctx, [-w * .32, -h * .1, -w * .32, -h * .7, -w * .12, -h * .86, -w * .12, -h * .1]); ctx.fill();
    ctx.restore();
  }
  function crystals(ctx, x, y, s, c, r){
    ctx.fillStyle = radG(ctx, x, y - s, 0, s * 2.2, [[0, K.hexA(c, .35)], [1, K.hexA(c, 0)]]); ctx.fillRect(x - s * 2.2, y - s * 3.2, s * 4.4, s * 4.4);
    for (let i = 0; i < 5; i++) crystal(ctx, x + (i - 2) * s * .32 + (r() - .5) * s * .2, y, s * (.6 + r() * .7) * (i === 2 ? 1.5 : 1), s * .3, (i - 2) * .22 + (r() - .5) * .1, c);
  }
  function crater(ctx, x, y, rx, ry, c){
    ctx.fillStyle = K.hexA(tint(c, .3), .55); ctx.beginPath(); ctx.ellipse(x, y + ry * .12, rx * 1.08, ry * 1.08, 0, 0, 7); ctx.fill();
    ctx.fillStyle = K.hexA(shade(c, .45), .85); ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = K.hexA(tint(c, .2), .55); ctx.beginPath(); ctx.ellipse(x + rx * .08, y + ry * .3, rx * .82, ry * .55, 0, 0, Math.PI); ctx.fill();
  }
  function planet(ctx, x, y, R, c, ring){
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = K.hexA(ring, .5); ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(0, 0, R * 1.8, R * .4, -.3, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = radG(ctx, -R * .4, -R * .45, R * .05, R * 1.5, [[0, tint(c, .55)], [.45, c], [1, shade(c, .75)]]); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.clip(); ctx.rotate(-.3);
    for (const [dy, h, a] of [[-.45, .12, .18], [-.1, .18, .14], [.3, .1, .2], [.55, .14, .12]]){ ctx.fillStyle = "rgba(255,255,255," + a + ")"; ctx.fillRect(-R, dy * R, 2 * R, h * R); }
    ctx.restore();
    ctx.strokeStyle = K.hexA(ring, .8); ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(0, 0, R * 1.8, R * .4, -.3, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, R * 1.62, R * .34, -.3, 0, Math.PI); ctx.stroke();
    ctx.restore();
  }
  function island(ctx, x, y, s, rockC, grassC, r){
    ctx.fillStyle = linG(ctx, 0, y, 0, y + s * 1.6, [[0, rockC], [1, shade(rockC, .3)]]); ctx.beginPath(); ctx.moveTo(x - s * 1.4, y); ctx.quadraticCurveTo(x - s * .6, y + s * .6, x - s * .1, y + s * 1.6); ctx.quadraticCurveTo(x + s * .5, y + s * .8, x + s * 1.4, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = grassC; ctx.beginPath(); ctx.ellipse(x, y, s * 1.45, s * .22, 0, 0, 7); ctx.fill();
    leaves(ctx, x - s * .5, y - s * .35, s * .45, grassC, r, 6); leaves(ctx, x + s * .45, y - s * .25, s * .35, grassC, r, 6);
  }
  function lolly(ctx, x, y, h, c){
    ctx.fillStyle = linG(ctx, x - 3, 0, x + 3, 0, [[0, "#FFFFFF"], [1, "#CFC2B0"]]); ctx.fillRect(x - 2.5, y - h, 5, h);
    const R = h * .38, cy = y - h - R * .7;
    ctx.fillStyle = radG(ctx, x - R * .3, cy - R * .35, R * .05, R * 1.4, [[0, tint(c, .5)], [.5, c], [1, shade(c, .35)]]); ctx.beginPath(); ctx.arc(x, cy, R, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = R * .13; ctx.lineCap = "round"; ctx.beginPath(); for (let a = 0; a < 12; a += .3) ctx.lineTo(x + Math.cos(a) * a / 12 * R * .85, cy + Math.sin(a) * a / 12 * R * .85); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.ellipse(x - R * .42, cy - R * .45, R * .22, R * .11, -.7, 0, 7); ctx.fill();
  }
  function plank(ctx, x, y, w, h, c, r){
    rr(ctx, x, y, w, h, 3); ctx.fillStyle = linG(ctx, 0, y, 0, y + h, [[0, tint(c, .38)], [.2, tint(c, .1)], [.8, c], [1, shade(c, .35)]]); ctx.fill();
    ctx.save(); ctx.clip(); ctx.lineWidth = 1;
    for (let i = 0; i < h / 3; i++){ const yy = y + 2 + i * 3 + r() * 2; ctx.strokeStyle = K.hexA(shade(c, .45), .2 + r() * .25); ctx.beginPath(); ctx.moveTo(x, yy); for (let xx = x; xx <= x + w + 16; xx += 16) ctx.lineTo(xx, yy + Math.sin(xx * .05 + i * 2) * .9); ctx.stroke(); }
    ctx.strokeStyle = K.hexA(shade(c, .5), .55); ctx.lineWidth = 1.5; for (let xx = x + 30 + r() * 30; xx < x + w - 10; xx += 46 + r() * 40){ ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); ctx.stroke(); }
    ctx.restore(); ctx.strokeStyle = K.hexA(shade(c, .62), .75); ctx.lineWidth = 1.5; rr(ctx, x, y, w, h, 3); ctx.stroke();
  }
  /** Moss hanging over an edge: a wavy green band with a few drips and sunlit specks. */
  function moss(ctx, x0, x1, y, r){
    ctx.beginPath(); ctx.moveTo(x0, y); for (let x = x0; x <= x1; x += 5) ctx.lineTo(x, y + 3 + r() * 4 + (r() < .1 ? 7 + r() * 12 : 0)); ctx.lineTo(x1, y); ctx.closePath();
    ctx.fillStyle = linG(ctx, 0, y, 0, y + 16, [[0, "#86CC52"], [1, "#3A8028"]]); ctx.fill();
    ctx.fillStyle = "rgba(210,255,150,.55)"; ctx.beginPath(); for (let x = x0 + 3; x < x1; x += 7 + r() * 9) disc(ctx, x, y + 2 + r() * 3, .8 + r() * 1.2); ctx.fill();
  }
  function slab(ctx, x, y, w, h, c){ rr(ctx, x, y, w, h, 4); ctx.fillStyle = linG(ctx, 0, y, 0, y + h, [[0, tint(c, .45)], [.3, c], [1, shade(c, .35)]]); ctx.fill(); ctx.strokeStyle = K.hexA(shade(c, .6), .7); ctx.lineWidth = 1.5; ctx.stroke(); }
  function bricks(ctx, x0, x1, y0, y1, bw, bh, c, mortar, r){
    ctx.fillStyle = mortar; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    for (let y = y0, row = 0; y < y1; y += bh, row++) for (let x = x0 - (row % 2) * bw / 2; x < x1; x += bw){
      const a = Math.max(x0, x) + 1, b = Math.min(x1, x + bw) - 1, cc = mix(c, r() < .5 ? "#ffffff" : "#000000", r() * .12); if (b - a < 3) continue;
      rr(ctx, a, y + 1, b - a, bh - 2, 2.5); ctx.fillStyle = linG(ctx, 0, y + 1, 0, y + bh - 1, [[0, tint(cc, .2)], [1, shade(cc, .14)]]); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fillRect(a + 1, y + 1.5, b - a - 2, 1.5); ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(a + 1, y + bh - 3, b - a - 2, 1.5);
    }
  }
  function falls(ctx, x, y0, y1, w, r){
    ctx.fillStyle = linG(ctx, x - w / 2, 0, x + w / 2, 0, [[0, "#B5E2EE"], [.45, "#FFFFFF"], [1, "#94CDE0"]]); ctx.fillRect(x - w / 2, y0, w, y1 - y0);
    ctx.strokeStyle = "rgba(110,180,210,.55)"; ctx.lineWidth = 2; for (let i = 0; i < 6; i++){ const xx = x - w / 2 + 6 + i * (w - 12) / 5; ctx.beginPath(); ctx.moveTo(xx, y0); ctx.lineTo(xx + (r() - .5) * 4, y1); ctx.stroke(); }
    for (const [rx, ry, rw, rh] of [[x - w / 2 - 26, y0 + 40, 70, 70], [x + w / 2 + 24, y0 + 50, 64, 76], [x - w / 2 - 34, y1, 84, 64], [x + w / 2 + 30, y1, 80, 56], [x - w / 2 - 10, y0 + 2, 60, 34], [x + w / 2 + 8, y0 + 4, 56, 30]]){ rock(ctx, rx, ry, rw, rh, "#8C8E82"); leaves(ctx, rx - rw * .1, ry - rh * .9, rw * .18, "#5DA83A", r, 4); }
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.beginPath(); for (let i = 0; i < 7; i++) disc(ctx, x - w / 2 + i * w / 6, y1 - 6, 7 + r() * 5); ctx.fill();
  }
  function hut(ctx, x, y, r){
    const W = 120, H = 78, rl = x - W / 2 - 20, rrx = x + W / 2 + 20, ry = y - H + 10, ax = x - 6, ay = y - H - 52;
    ctx.strokeStyle = "#5A3A20"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x - 60, y + 12); ctx.lineTo(x - 22, y + 64); ctx.moveTo(x + 60, y + 12); ctx.lineTo(x + 22, y + 64); ctx.stroke();
    ctx.fillStyle = linG(ctx, x - W / 2, 0, x + W / 2, 0, [[0, "#C08A58"], [.6, "#A47040"], [1, "#7A5030"]]); ctx.fillRect(x - W / 2, y - H, W, H);
    ctx.strokeStyle = "rgba(70,40,18,.5)"; ctx.lineWidth = 1.6; for (let yy = y - H + 13; yy < y; yy += 13){ ctx.beginPath(); ctx.moveTo(x - W / 2, yy); ctx.lineTo(x + W / 2, yy); ctx.stroke(); }
    ctx.fillStyle = "#3A2212"; ctx.fillRect(x - 42, y - 58, 28, 26); ctx.fillRect(x + 12, y - 60, 28, 60);
    ctx.fillStyle = "rgba(255,214,140,.5)"; ctx.fillRect(x - 40, y - 56, 24, 22);
    ctx.strokeStyle = "#7A5030"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 28, y - 58); ctx.lineTo(x - 28, y - 32); ctx.moveTo(x - 42, y - 45); ctx.lineTo(x - 14, y - 45); ctx.stroke();
    ctx.fillStyle = linG(ctx, 0, ay, 0, ry, [[0, "#B0744A"], [1, "#6A3E22"]]); poly(ctx, [rl, ry, ax, ay, rrx, ry]); ctx.fill();
    ctx.strokeStyle = "rgba(60,30,12,.45)"; ctx.lineWidth = 1.5; for (let k = 1; k < 5; k++){ const f = k / 5.2; ctx.beginPath(); ctx.moveTo(rl + (ax - rl) * f, ry + (ay - ry) * f); ctx.lineTo(rrx + (ax - rrx) * f, ry + (ay - ry) * f); ctx.stroke(); }
    plank(ctx, x - W / 2 - 24, y, W + 48, 12, "#A87448", r);
    ctx.strokeStyle = "#7A5030"; ctx.lineWidth = 3; ctx.beginPath(); for (let xx = x - W / 2 - 20; xx <= x + W / 2 + 20; xx += 18){ ctx.moveTo(xx, y); ctx.lineTo(xx, y - 22); } ctx.moveTo(x - W / 2 - 22, y - 22); ctx.lineTo(x + W / 2 + 22, y - 22); ctx.stroke();
  }
  function bridge(ctx, xa, ya, xb, yb, c){
    const pt = (u) => [xa + (xb - xa) * u, ya + (yb - ya) * u + Math.sin(u * Math.PI) * 34];
    ctx.strokeStyle = "#5A3A20"; ctx.lineWidth = 2; ctx.beginPath(); for (let u = 0; u <= 1.001; u += .05){ const [x, y] = pt(u); ctx.lineTo(x, y - 24); } ctx.stroke();
    for (let u = .04; u < 1; u += .07){ const [x, y] = pt(u); ctx.fillStyle = linG(ctx, 0, y - 3, 0, y + 6, [[0, tint(c, .3)], [1, shade(c, .3)]]); ctx.fillRect(x - 6, y - 3, 12, 8); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - 3); ctx.lineTo(x, y - 24); ctx.stroke(); }
  }
  function wheel(ctx, x, y, r, ang, cols){ ctx.save(); ctx.translate(x, y); ctx.rotate(ang); for (let i = 0; i < 4; i++){ ctx.rotate(Math.PI / 2); ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.lineTo(r * .78, -r * .32); ctx.closePath(); ctx.fill(); } ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * .14, 0, 7); ctx.fill(); ctx.restore(); }
  /** A pinwheel with folded, shaded blades and a round pin. */
  function wheel3d(ctx, x, y, r, ang, cols){
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    for (let i = 0; i < 4; i++){ ctx.rotate(Math.PI / 2); const c = cols[i % cols.length]; ctx.fillStyle = tint(c, .18); poly(ctx, [0, 0, 0, -r, r * .78, -r * .32]); ctx.fill(); ctx.fillStyle = shade(c, .2); poly(ctx, [0, 0, r * .78, -r * .32, r * .3, -r * .52]); ctx.fill(); }
    ctx.fillStyle = radG(ctx, -r * .04, -r * .05, 0, r * .17, [[0, "#FFFFFF"], [1, "#B8B0A8"]]); ctx.beginPath(); ctx.arc(0, 0, r * .15, 0, 7); ctx.fill();
    ctx.restore();
  }
  function balloon(ctx, x, y, c1, c2){
    ctx.strokeStyle = "rgba(90,60,40,.6)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 14, y + 30); ctx.lineTo(x - 8, y + 52); ctx.moveTo(x + 14, y + 30); ctx.lineTo(x + 8, y + 52); ctx.stroke();
    ctx.fillStyle = radG(ctx, x - 11, y - 15, 3, 50, [[0, tint(c1, .5)], [.55, c1], [1, shade(c1, .4)]]); ctx.beginPath(); ctx.ellipse(x, y, 32, 38, 0, 0, 7); ctx.fill();
    ctx.fillStyle = radG(ctx, x - 4, y - 15, 2, 42, [[0, tint(c2, .45)], [.6, c2], [1, shade(c2, .35)]]); ctx.beginPath(); ctx.ellipse(x, y, 12, 38, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.ellipse(x - 17, y - 16, 5, 11, -.35, 0, 7); ctx.fill();
    ctx.fillStyle = linG(ctx, 0, y + 50, 0, y + 62, [[0, "#C08A55"], [1, "#7A5030"]]); ctx.fillRect(x - 9, y + 50, 18, 12);
  }
  function sparkle(ctx, x, y, s){ ctx.fillStyle = "rgba(255,255,255,.9)"; poly(ctx, [x, y - s, x + s * .22, y - s * .22, x + s, y, x + s * .22, y + s * .22, x, y + s, x - s * .22, y + s * .22, x - s, y, x - s * .22, y - s * .22]); ctx.fill(); }
  /** A blurred foreground leaf (front layer). */
  function frontLeaf(ctx, x, y, L, a, c, m){
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = linG(ctx, 0, -L * .3, 0, L * .3, [[0, tint(c, .22)], [1, shade(c, .35)]]);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(L * .5, -L * .34, L, 0); ctx.quadraticCurveTo(L * .5, L * .34, 0, 0); ctx.fill();
    ctx.strokeStyle = K.hexA(tint(c, .45), .5); ctx.lineWidth = m * .003; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * .95, 0); ctx.stroke(); ctx.restore();
  }
  /** Front layer: tall grass blades and flowers rising from the bottom edge (kept low on the launcher side). */
  function frontGrass(ctx, W, H, r, m, cols, flowers){
    const tuft = (x0, x1, h, n) => { for (let i = 0; i < n; i++){ const x = x0 + r() * (x1 - x0), hh = h * (.5 + r() * .6), l = (r() - .5) * hh * .7, w = m * (.006 + r() * .008); ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.moveTo(x - w, H + 4); ctx.quadraticCurveTo(x + l * .3, H - hh * .55, x + l, H - hh); ctx.quadraticCurveTo(x + l * .35 + w * .4, H - hh * .5, x + w, H + 4); ctx.fill(); } };
    tuft(W * .8, W * 1.02, H * .2, 26); tuft(W * .9, W * 1.02, H * .3, 10); tuft(-W * .02, W * .05, H * .07, 10); tuft(W * .3, W * .78, H * .045, 24);
    if (flowers) for (let i = 0; i < 4; i++){ const x = W * (.84 + r() * .15), y = H * (.86 + r() * .1), z = m * (.012 + r() * .01); ctx.fillStyle = flowers[i % flowers.length]; ctx.beginPath(); for (let k = 0; k < 5; k++){ const a = k * 1.2566; disc(ctx, x + Math.cos(a) * z, y + Math.sin(a) * z * .8, z * .65); } ctx.fill(); ctx.fillStyle = "#FFC93C"; ctx.beginPath(); disc(ctx, x, y, z * .45); ctx.fill(); }
  }

  /* ----- the six worlds: palette, cached layers (far / mid / near / ground / platform / front) and small per-frame motion ----- */
  const spaceRidge = ridgeF(690, 60, .006, 4, true);   // the mid crater ridge in space (the antenna beacons sit on it)
  const WORLDS = {
    space:{
      band:(th) => th.neon,
      P:{ sky:[[0, "#05021A"], [.45, "#140840"], [.8, "#2C1062"], [1, "#4A1E80"]], sun:[.84, .1], sunCol:"#BFA8FF", sunR:.4, rayCol:"#9FE6FF", rayA:.05, rays:7, rayDir:2.3, spread:.14, haze:"#5A40B0", mist:"#7A5CD0", vig:"#02010C", bokehCols:["#5CF2FF", "#FF5CD6", "#FFFFFF"] },
      sky(ctx, W, H, r){ const m = Math.max(W, H);
        for (const [x, y, s, c, a] of [[.22, .28, .42, "#FF5CD6", .2], [.68, .18, .38, "#5CF2FF", .13], [.48, .5, .55, "#7B4DFF", .22], [.9, .55, .3, "#FF5CD6", .12], [.1, .62, .3, "#5CF2FF", .1]]){ ctx.fillStyle = radG(ctx, x * W, y * H, 0, s * m, [[0, K.hexA(c, a)], [.5, K.hexA(c, a * .45)], [1, K.hexA(c, 0)]]); ctx.fillRect(0, 0, W, H); }
        ctx.save(); ctx.translate(W * .5, H * .35); ctx.rotate(-.35); ctx.scale(1, .16); ctx.fillStyle = radG(ctx, 0, 0, 0, m * .7, [[0, "rgba(230,210,255,.22)"], [1, "rgba(230,210,255,0)"]]); ctx.fillRect(-m, -m, 2 * m, 2 * m); ctx.restore();
        const z = m / 900; for (let i = 0; i < 220; i++){ ctx.fillStyle = "rgba(255,255,255," + (.15 + r() * .45) + ")"; ctx.beginPath(); ctx.arc(r() * W, r() * H * .85, (.3 + r() * .9) * z, 0, 7); ctx.fill(); }
      },
      far(ctx, e, r){
        planet(ctx, 950, 110, 66, "#8E6BFF", "#FFB0EC");
        ctx.fillStyle = radG(ctx, 162, 82, 2, 34, [[0, "#F4F0FF"], [.7, "#C8BEEA"], [1, "#8C80C0"]]); ctx.beginPath(); ctx.arc(170, 90, 30, 0, 7); ctx.fill();
        for (const [dx, dy, q] of [[-9, -6, 7], [10, 8, 5], [5, -15, 4]]) crater(ctx, 170 + dx, 90 + dy, q, q * .8, "#B8AEE0");
        ridge(ctx, e, ridgeF(600, 90, .0042, 1.3, true), "#5A48A8", "#2E2470", "rgba(200,180,255,.5)");
        ridge(ctx, e, ridgeF(650, 50, .0063, 2.6, true), "#4A3A98", "#261C60", "rgba(190,170,255,.45)");
      },
      mid(ctx, e, r){
        ridge(ctx, e, spaceRidge, "#3A2C84", "#1E1650", "rgba(170,150,255,.6)");
        for (const [x, s, c] of [[70, 34, "#5CF2FF"], [430, 26, "#FF5CD6"], [800, 30, "#5CF2FF"], [1120, 38, "#FF5CD6"], [1480, 32, "#5CF2FF"], [-260, 30, "#FF5CD6"]]) crystals(ctx, x, spaceRidge(x) + 8, s, c, r);
        for (const x of [560, 1240]){ const y = spaceRidge(x) + 6; ctx.strokeStyle = "#1E1648"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 84); ctx.stroke(); ctx.strokeStyle = "#7A6CC8"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 2, y); ctx.lineTo(x - 2, y - 84); ctx.stroke(); ctx.fillStyle = linG(ctx, x - 20, 0, x + 10, 0, [[0, "#B8B0E8"], [1, "#4A3E90"]]); ctx.beginPath(); ctx.ellipse(x - 6, y - 60, 18, 7, -.5, 0, Math.PI); ctx.fill(); }
      },
      near(ctx, e, r){ for (const [x, w, h] of [[340, 80, 40], [700, 110, 50], [1210, 90, 44], [-80, 100, 50]]) rock(ctx, x, 764, w, h, "#4A3C96"); for (const x of [620, 1160]) crystals(ctx, x, 762, 16, "#5CF2FF", r); },
      ground(ctx, e, r){
        ctx.beginPath(); ctx.moveTo(e.x0, 840); for (let x = e.x0; x <= e.x1 + 20; x += 20) ctx.lineTo(x, GY - 1 + Math.sin(x * .021) * 1.6); ctx.lineTo(e.x1 + 20, 840); ctx.closePath();
        ctx.fillStyle = linG(ctx, 0, GY - 2, 0, 830, [[0, "#6A5CC0"], [.12, "#3E3290"], [1, "#160F40"]]); ctx.fill();
        for (let i = 0; i < 38; i++){ const s = 6 + r() * 20; crater(ctx, e.x0 + r() * (e.x1 - e.x0), GY + 10 + r() * 50, s, s * .28, "#3E3290"); }
        for (let i = 0; i < 160; i++){ ctx.fillStyle = r() < .5 ? "rgba(200,190,255,.25)" : "rgba(10,5,40,.3)"; ctx.fillRect(e.x0 + r() * (e.x1 - e.x0), GY + 3 + r() * 70, 1.5, 1.5); }
        ctx.save(); ctx.shadowColor = "#5CF2FF"; ctx.shadowBlur = 8; ctx.strokeStyle = "rgba(140,250,255,.8)"; ctx.lineWidth = 2; ctx.beginPath(); for (let x = e.x0; x <= e.x1 + 20; x += 20) ctx.lineTo(x, GY - 1 + Math.sin(x * .021) * 1.6); ctx.stroke(); ctx.restore();
      },
      plat(ctx, x0, x1, top, r){
        const w = x1 - x0, bot = GY + 26;
        ctx.beginPath(); ctx.moveTo(x0, top + 10); ctx.lineTo(x1, top + 10); for (let y = top + 22; y < bot; y += 16) ctx.lineTo(x1 + 2 + r() * 8, y); ctx.lineTo(x1 + 12, bot); ctx.lineTo(x0 - 12, bot); for (let y = bot - 10; y > top + 16; y -= 16) ctx.lineTo(x0 - 2 - r() * 8, y); ctx.closePath();
        ctx.fillStyle = linG(ctx, x0 - 10, 0, x1 + 10, 0, [[0, "#3C3088"], [.22, "#7464CC"], [.5, "#4A3C9C"], [1, "#1A1450"]]); ctx.fill();
        ctx.save(); ctx.clip();
        for (let i = 0; i < 12; i++){ const cx = x0 + r() * w, cy = top + 20 + r() * (bot - top - 20), s = 10 + r() * 18; ctx.fillStyle = r() < .5 ? "rgba(255,255,255,.08)" : "rgba(0,0,20,.2)"; poly(ctx, [cx - s, cy, cx - s * .2, cy - s * .8, cx + s, cy - s * .3, cx + s * .4, cy + s * .7]); ctx.fill(); }
        for (let i = 0; i < 4; i++){ const s = 6 + r() * 8; crater(ctx, x0 + 20 + r() * (w - 40), top + 30 + r() * (bot - top - 50), s, s * .7, "#4A3C9C"); }
        ctx.shadowColor = "#5CF2FF"; ctx.shadowBlur = 10; ctx.strokeStyle = "#9FF8FF"; ctx.lineWidth = 2; ctx.lineJoin = "round";
        for (let i = 0; i < 3; i++){ let vx = x0 + (i + .5) * w / 3, vy = top + 16; ctx.beginPath(); ctx.moveTo(vx, vy); while (vy < bot){ vx += (r() - .5) * 18; vy += 10 + r() * 12; ctx.lineTo(vx, vy); } ctx.stroke(); }
        ctx.restore();
        rr(ctx, x0 - 6, top, w + 12, 14, 4); ctx.fillStyle = linG(ctx, 0, top, 0, top + 14, [[0, "#DCD6FA"], [.3, "#9C92DA"], [1, "#4A4090"]]); ctx.fill();
        ctx.fillStyle = "#3A3080"; for (let x = x0 + 10; x < x1; x += 30){ ctx.beginPath(); ctx.arc(x, top + 7, 2, 0, 7); ctx.fill(); }
        ctx.save(); ctx.shadowColor = "#5CF2FF"; ctx.shadowBlur = 8; ctx.strokeStyle = "#8FF8FF"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 - 4, top + 14); ctx.lineTo(x1 + 4, top + 14); ctx.stroke(); ctx.restore();
      },
      ledge:"#9C92DA",
      anim:{
        far(ctx, sc, t){ const ph = (t * .07) % 1; if (ph < .25){ const k = ph / .25, x = -200 + k * 1800, y = 50 + k * 170, g = linG(ctx, x - 140, y - 20, x, y, [[0, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,.8)"]]); ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 140, y - 20); ctx.lineTo(x, y); ctx.stroke(); } },
        mid(ctx, sc, t){ [560, 1240].forEach((x, i) => blob(ctx, x, spaceRidge(x) - 80, 18, i ? "#FF5CD6" : "#5CF2FF", .5 + .3 * Math.sin(t * 1.4 + i))); },
        near(ctx, sc, t){ ctx.fillStyle = "rgba(180,240,255,.5)"; ctx.beginPath(); for (let i = 0; i < 12; i++){ const k = (t * .015 + i / 12) % 1; disc(ctx, (i * 211) % 1400 - 60 + Math.sin(t * .3 + i) * 20, 740 - k * 600, 1.6); } ctx.fill(); },
      },
      fronds(ctx, W, H, r, m){ for (let i = 0; i < 5; i++) rock(ctx, W * (.86 + r() * .16), H * 1.03, m * (.12 + r() * .1), m * (.06 + r() * .06), "#2A2068"); for (let i = 0; i < 2; i++) crystal(ctx, W * (.92 + r() * .06), H * 1.01, m * .12, m * .04, (r() - .5) * .5, "#5CF2FF"); },
    },
    sky:{
      band:(th) => th.accent, grainK:.25,   // soft clouds take only a whisper of grain
      P:{ sky:[[0, "#2468D8"], [.45, "#5FAEF6"], [.8, "#B6E0FF"], [1, "#E6F5FF"]], sun:[.86, .08], sunCol:"#FFF8D8", sunR:.55, rayCol:"#FFF8DC", rayA:.17, rays:10, rayDir:2.25, spread:.12, haze:"#CFE6FF", mist:"#F0F8FF", vig:"#0A3070", bokehCols:["#FFFFFF", "#FFF3C8"] },
      far(ctx, e, r){
        ctx.lineWidth = 14; RAINBOW.forEach((c, i) => { ctx.strokeStyle = K.hexA(c, .28); ctx.beginPath(); ctx.arc(880, 880, 600 - i * 14, Math.PI, Math.PI * 2); ctx.stroke(); });
        for (const [x, y, s] of [[160, 300, 56], [760, 230, 40], [1200, 330, 66]]) island(ctx, x, y, s, "#8AA6CC", "#7BC28A", r);
        for (let x = e.x0; x < e.x1 + 60; x += 70 + r() * 50) puffs(ctx, x, 610 + r() * 50, 46 + r() * 28, "#FFFFFF", "#BFD6F2");
      },
      mid(ctx, e, r){
        for (const [x, y, s] of [[-120, 460, 64], [380, 520, 48], [1020, 450, 70], [1420, 500, 60]]) puffs(ctx, x, y, s, "#FFFFFF", "#B4CDEE");
        for (let x = e.x0; x < e.x1 + 60; x += 60 + r() * 30) puffs(ctx, x, 730 + r() * 22, 34 + r() * 18, "#FFFFFF", "#B6CFEF");
      },
      near(ctx, e, r){ for (let x = e.x0; x < e.x1 + 40; x += 46 + r() * 30) puffs(ctx, x, 770 + r() * 8, 26 + r() * 12, "#FFFFFF", "#C2D8F2"); },
      ground(ctx, e, r){
        ctx.fillStyle = linG(ctx, 0, GY, 0, 830, [[0, "#EAF4FF"], [1, "#B6CDEB"]]); ctx.fillRect(e.x0, GY + 4, e.x1 - e.x0, 840 - GY);
        for (let x = e.x0 - 20; x < e.x1 + 40; x += 40 + r() * 14) puffs(ctx, x, GY + 12 + r() * 6, 17 + r() * 8, "#FFFFFF", "#CADCF4");
        for (let x = e.x0; x < e.x1 + 40; x += 52 + r() * 20) puffs(ctx, x, GY + 40 + r() * 10, 18 + r() * 8, "#F4F9FF", "#BFD3EE");
      },
      plat(ctx, x0, x1, top, r){
        const w = x1 - x0;
        rr(ctx, x0 + 10, top + 8, w - 20, GY + 30 - top, 10); ctx.fillStyle = linG(ctx, x0, 0, x1, 0, [[0, "#D8E6F8"], [.28, "#FFFFFF"], [.7, "#E2ECF8"], [1, "#AFC3E2"]]); ctx.fill();
        ctx.strokeStyle = "rgba(150,175,215,.5)"; ctx.lineWidth = 2; for (let x = x0 + 24; x < x1 - 16; x += 22){ ctx.beginPath(); ctx.moveTo(x, top + 30); ctx.lineTo(x, GY); ctx.stroke(); }
        for (let x = x0; x <= x1; x += 30) puffs(ctx, x + r() * 10, top + 36 + r() * 8, 12 + r() * 5, "#FFFFFF", "#C6DAF3");
        for (let x = x0 - 30; x <= x1 + 30; x += 36) puffs(ctx, x, GY + 4, 18 + r() * 6, "#FFFFFF", "#C8DCF4");
        plank(ctx, x0 - 4, top, w + 8, 13, "#EFCB98", r); ctx.fillStyle = "#FF7AB6"; ctx.fillRect(x0 - 4, top + 10, w + 8, 3);
      },
      ledge:"#EFCB98",
      anim:{
        far(ctx, sc, t){ const s = cloudSprite(sc); ctx.globalAlpha = .6; for (let i = 0; i < 6; i++){ const x = ((i * 400 + t * 5) % 2400) - 500, y = 140 + (i % 3) * 70, k = 26 / 50; ctx.drawImage(s.cv, x - s.ox * k, y - s.oy * k, s.w * k, s.h * k); } ctx.globalAlpha = 1; },
        mid(ctx, sc, t){ const s = cloudSprite(sc); ctx.globalAlpha = .82; for (let i = 0; i < 4; i++){ const x = ((i * 620 + t * 11) % 2500) - 500, y = 250 + (i % 2) * 120, k = 44 / 50; ctx.drawImage(s.cv, x - s.ox * k, y - s.oy * k, s.w * k, s.h * k); } ctx.globalAlpha = 1;
          balloon(ctx, 330 + Math.sin(t * .25) * 50, 250 + Math.sin(t * .4) * 16, sc.th.accent, sc.th.neon2); },
      },
      fronds(ctx, W, H, r, m){ for (let i = 0; i < 4; i++) puffs(ctx, W * (.86 + r() * .16), H * (1.0 + r() * .04), m * (.06 + r() * .04), "#FFFFFF", "#D4E4F8"); for (let i = 0; i < 3; i++) puffs(ctx, W * (.2 + r() * .4), H * 1.06, m * .045, "#FFFFFF", "#D4E4F8"); },
    },
    river:{
      band:() => "#E8D9A0",
      P:{ sky:[[0, "#2A7AAE"], [.45, "#6DBFD6"], [.8, "#C6E9DE"], [1, "#E8F6E6"]], sun:[.12, .04], sunCol:"#FFF3D0", sunR:.6, rayCol:"#FFF2CC", rayA:.13, rays:8, rayDir:.9, spread:.12, haze:"#B4DCDF", mist:"#E2F3EE", vig:"#052436", bokehCols:["#FFFFFF", "#C8FFF2", "#FFF2C0"] },
      far(ctx, e, r){
        const f1 = ridgeF(470, 120, .0035, 2, true); ridge(ctx, e, f1, "#86B4C8", "#A2CCD2", "rgba(255,255,255,.6)");
        ctx.fillStyle = linG(ctx, 0, f1(1015), 0, 620, [[0, "rgba(255,255,255,.85)"], [1, "rgba(255,255,255,.3)"]]); ctx.fillRect(1009, f1(1015) + 6, 11, 620 - f1(1015));
        const f2 = ridgeF(585, 60, .005, 5, false); ridge(ctx, e, f2, "#6AA2B4", "#8CC0C6", "rgba(255,255,255,.45)");
        for (let x = e.x0; x < e.x1 + 30; x += 18 + r() * 16) pine(ctx, x, 672 + r() * 10, 36 + r() * 30, "#4E8C86");
      },
      mid(ctx, e, r){
        const f = ridgeF(704, 20, .008, 1, false); ridge(ctx, e, f, "#76B270", "#3E7E58", "rgba(220,255,200,.55)");
        for (let x = e.x0; x < e.x1 + 30; x += 30 + r() * 40){ const y = f(x) + 8; if (r() < .45) pine(ctx, x, y, 60 + r() * 50, "#2E7464"); else leaves(ctx, x, y - 26 - r() * 20, 30 + r() * 22, "#3A8A62", r, 8); }
        for (let x = e.x0; x < e.x1; x += 120 + r() * 120) rock(ctx, x, 750, 40 + r() * 40, 18 + r() * 14, "#86978F");
      },
      near(ctx, e, r){
        blades(ctx, e.x0, 350, 764, 50, ["#3F8F4A", "#5FAE58", "#2E7A3E", "#7CC46A"], r, 5);
        for (let i = 0; i < 6; i++){ const x = 40 + r() * 290, h = 60 + r() * 30; ctx.strokeStyle = "#3E7A3A"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 766); ctx.lineTo(x + 2, 766 - h); ctx.stroke(); ctx.fillStyle = linG(ctx, x - 4, 0, x + 6, 0, [[0, "#A8743F"], [1, "#5A3A1E"]]); rr(ctx, x - 3, 766 - h - 4, 7, 20, 3.5); ctx.fill(); }
        rock(ctx, 1180, 768, 90, 40, "#7E9490"); rock(ctx, 1250, 770, 60, 30, "#6E8480");
      },
      ground(ctx, e, r){
        ctx.fillStyle = linG(ctx, 0, GY - 4, 0, 830, [[0, "#86DCE8"], [.18, "#3FAFC8"], [1, "#14587A"]]); ctx.fillRect(360, GY - 4, e.x1 - 360, 846 - GY);
        for (let i = 0; i < 50; i++){ ctx.fillStyle = "rgba(255,255,255," + (.06 + r() * .16) + ")"; ctx.fillRect(380 + r() * (e.x1 - 380), GY + 3 + r() * 60, 20 + r() * 60, 1.5); }
        ctx.fillStyle = linG(ctx, 0, GY - 8, 0, 830, [[0, "#E8D49C"], [.3, "#CDB27A"], [1, "#8E7448"]]); ctx.beginPath(); ctx.moveTo(e.x0, GY - 6); ctx.lineTo(350, GY - 6); ctx.quadraticCurveTo(394, GY + 18, 374, 846); ctx.lineTo(e.x0, 846); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.65)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(350, GY - 5); ctx.quadraticCurveTo(394, GY + 18, 376, 846); ctx.stroke();
        for (let i = 0; i < 40; i++){ ctx.fillStyle = r() < .5 ? "rgba(120,90,50,.35)" : "rgba(255,245,210,.4)"; ctx.beginPath(); ctx.ellipse(e.x0 + r() * (350 - e.x0), GY + 6 + r() * 50, 2 + r() * 3, 1 + r() * 2, 0, 0, 7); ctx.fill(); }
        blades(ctx, e.x0, 340, GY - 2, 16, ["#4FA04A", "#6FC060", "#3A8A3E"], r, 4);
      },
      plat(ctx, x0, x1, top, r){
        const bot = GY + 40;
        bricks(ctx, x0, x1, top + 12, bot, 44, 22, "#7E989A", "#2E4448", r);
        ctx.fillStyle = linG(ctx, x0, 0, x1, 0, [[0, "rgba(255,255,255,.14)"], [.3, "rgba(255,255,255,0)"], [.8, "rgba(0,0,0,.1)"], [1, "rgba(0,0,0,.32)"]]); ctx.fillRect(x0, top + 12, x1 - x0, bot - top - 12);
        ctx.fillStyle = linG(ctx, 0, top + 12, 0, top + 30, [[0, "rgba(0,0,0,.35)"], [1, "rgba(0,0,0,0)"]]); ctx.fillRect(x0, top + 12, x1 - x0, 18);
        slab(ctx, x0 - 6, top, x1 - x0 + 12, 13, "#C2CEC8");
        for (let i = 0; i < 9; i++) leaves(ctx, x0 + r() * (x1 - x0), top + 16 + r() * 8, 5 + r() * 6, "#5E9E48", r, 4);
        ctx.fillStyle = linG(ctx, 0, GY - 4, 0, bot, [[0, "rgba(90,210,235,.55)"], [1, "rgba(20,90,120,.8)"]]); ctx.fillRect(x0 - 2, GY - 4, x1 - x0 + 4, bot - GY + 4);
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2.5; ctx.beginPath(); for (let x = x0 - 8; x <= x1 + 8; x += 6) ctx.lineTo(x, GY - 4 + Math.sin(x * .3) * 1.5); ctx.stroke();
      },
      ledge:"#B8C6C0",
      anim:{
        far(ctx, sc, t){ for (let i = 0; i < 2; i++){ ctx.strokeStyle = K.hexA(i ? sc.th.neon : sc.th.neon2, .22); ctx.lineWidth = 10; ctx.beginPath(); for (let x = -600; x <= 1900; x += 30) ctx.lineTo(x, 170 + i * 80 + Math.sin(x * .006 + t * .5 + i * 2) * 24); ctx.stroke(); } },
        ground(ctx, sc, t){ const th = sc.th;
          ctx.strokeStyle = "rgba(220,255,250,.55)"; ctx.lineWidth = 1.6; for (let k = 0; k < 3; k++){ ctx.beginPath(); for (let x = 390; x < 1340; x += 12) ctx.lineTo(x, GY + 6 + k * 14 + Math.sin(x * .05 + t * 1.4 + k) * 2.2); ctx.stroke(); }
          [540, 720, 1150].forEach((x, i) => { const y = GY + 8 + Math.sin(t * 1.1 + i) * 1.5; ctx.fillStyle = "rgba(10,60,70,.3)"; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, 23, 7, 0, 0, 7); ctx.fill(); ctx.fillStyle = linG(ctx, 0, y - 7, 0, y + 7, [[0, "#7CDA7E"], [1, "#2F9A4E"]]); ctx.beginPath(); ctx.ellipse(x, y, 22, 7, 0, .3, Math.PI * 2 - .1); ctx.lineTo(x, y); ctx.fill(); if (i === 1){ ctx.fillStyle = radG(ctx, x + 2, y - 8, 1, 8, [[0, "#FFFFFF"], [1, th.neon2]]); ctx.beginPath(); ctx.arc(x + 4, y - 5, 6, 0, 7); ctx.fill(); } });
        },
      },
      fronds(ctx, W, H, r, m){ frontGrass(ctx, W, H, r, m, ["#2E6E3A", "#3F8A46", "#24582E"]); },
    },
    hills:{
      band:(th) => th.neon2,
      P:{ sky:[[0, "#38206E"], [.35, "#7E44A0"], [.68, "#F08AB0"], [1, "#FFD49C"]], sun:[.72, .56], sunCol:"#FFE6B0", sunR:.5, rayCol:"#FFE0B0", rayA:.08, rays:14, rayDir:-1.57, spread:.2, haze:"#EBA6C8", mist:"#FFD0D6", vig:"#250A3A", bokehCols:["#FFE45C", "#FF9FC0", "#FFFFFF"] },
      far(ctx, e, r){
        ctx.lineWidth = 16; RAINBOW.forEach((c, i) => { ctx.strokeStyle = K.hexA(c, .32); ctx.beginPath(); ctx.arc(700, 760, 560 - i * 16, Math.PI, Math.PI * 2); ctx.stroke(); });
        ridge(ctx, e, ridgeF(560, 70, .0035, 2, false), "#B57CC6", "#C893C4", "rgba(255,220,240,.6)");
        ridge(ctx, e, ridgeF(625, 55, .005, .7, false), "#9E6CB8", "#B886BE", "rgba(255,220,240,.5)");
      },
      mid(ctx, e, r){
        const f = ridgeF(684, 48, .006, .5, false); ridge(ctx, e, f, "#86D464", "#4E9A44", "rgba(240,255,200,.75)");
        for (let i = 0; i < 300; i++){ const x = e.x0 + r() * (e.x1 - e.x0), y = f(x) + 6 + r() * 70; ctx.fillStyle = K.hexA(RAINBOW[i % 6], .75); ctx.beginPath(); ctx.arc(x, y, 1.4 + r() * 1.6, 0, 7); ctx.fill(); }
        [-200, 120, 470, 860, 1230, 1500].forEach((x, i) => lolly(ctx, x, f(x) + 14, 58 + (i % 3) * 10, RAINBOW[(i + 2) % 6]));
      },
      near(ctx, e, r){ for (let x = e.x0; x < e.x1; x += 70 + r() * 80){ leaves(ctx, x, 756 + r() * 8, 24 + r() * 20, "#4FA83E", r, 7); daisies(ctx, x - 20, x + 20, 742, 3, RAINBOW, r, 2.6); } },
      ground(ctx, e, r){
        ctx.fillStyle = linG(ctx, 0, GY - 2, 0, 830, [[0, "#8ADB62"], [.25, "#5CB040"], [1, "#2E6E28"]]); ctx.fillRect(e.x0, GY - 2, e.x1 - e.x0, 842 - GY);
        blades(ctx, e.x0, e.x1, GY + 4, 18, ["#6BC24A", "#8ADB62", "#4E9E3A"], r, 3.4);
        daisies(ctx, e.x0, e.x1, GY + 6, 70, RAINBOW, r, 3);
        blades(ctx, e.x0, e.x1, GY + 24, 14, ["#4E9E3A", "#6BC24A"], r, 4.5);
      },
      plat(ctx, x0, x1, top, r){
        const bot = GY + 30, w = x1 - x0;
        ctx.save(); rr(ctx, x0, top + 4, w, bot - top, 18); ctx.clip();
        ctx.fillStyle = linG(ctx, 0, top, 0, bot, [[0, "#8A5A3A"], [1, "#5A3620"]]); ctx.fillRect(x0, top, w, bot - top);
        RAINBOW.forEach((c, i) => { const y = top + 12 + i * 12; ctx.fillStyle = linG(ctx, 0, y, 0, y + 12, [[0, tint(c, .28)], [1, shade(c, .12)]]); ctx.fillRect(x0, y, w, 12.5); });
        ctx.fillStyle = linG(ctx, x0, 0, x1, 0, [[0, "rgba(255,255,255,.18)"], [.3, "rgba(255,255,255,0)"], [.75, "rgba(0,0,0,.08)"], [1, "rgba(0,0,0,.32)"]]); ctx.fillRect(x0, top, w, bot - top);
        ctx.restore();
        ctx.fillStyle = linG(ctx, 0, top, 0, top + 18, [[0, "#A6E87A"], [1, "#4E9A3A"]]); ctx.beginPath(); ctx.moveTo(x0 - 4, top); ctx.lineTo(x1 + 4, top); for (let x = x1 + 4; x >= x0 - 4; x -= 10) ctx.lineTo(x, top + 13 + Math.sin(x * .45) * 4); ctx.closePath(); ctx.fill();
        daisies(ctx, x0, x1, top + 10, Math.max(2, w / 50 | 0), RAINBOW, r, 2.4);
        blades(ctx, x0 - 30, x1 + 30, GY + 8, 16, ["#6BC24A", "#8ADB62", "#4E9E3A"], r, 4);
      },
      ledge:"#C98A4B",
      anim:{ mid(ctx, sc, t){ for (let i = 0; i < 14; i++){ const k = (t * .02 + i / 14) % 1, x = (i * 173) % 1400 - 60 + Math.sin(t * .35 + i) * 30, y = 700 - k * 520; ctx.fillStyle = "rgba(255,245,200," + (.6 * Math.sin(k * Math.PI)).toFixed(3) + ")"; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill(); } } },
      fronds(ctx, W, H, r, m){ frontGrass(ctx, W, H, r, m, ["#3E8A34", "#5CB040", "#2E6E28"], ["#FF6B6B", "#FFE45C", "#9C7BFF"]); },
    },
    treehouse:{
      band:() => "#8BD24A",
      P:{ sky:[[0, "#4F8E4E"], [.35, "#A9D48A"], [.62, "#CFE7A4"], [1, "#6FA95C"]], sun:[.08, -.02], sunCol:"#FFF5C8", sunR:.75, rayCol:"#FFF0B0", rayA:.21, rays:9, rayDir:.85, spread:.12, haze:"#CBE5BC", mist:"#E8F4D2", vig:"#0C2410", bokehCols:["#FFF3B0", "#D8F59A", "#FFFFFF"] },
      far(ctx, e, r){
        for (let i = 0; i < 16; i++){ const x = e.x0 + (i + r() * .7) * (e.x1 - e.x0) / 16; trunk(ctx, x, 20 + r() * 30, -900, 690 + r() * 30, "#6E8A64", r, false); }
        for (let i = 0; i < 26; i++) leaves(ctx, e.x0 + r() * (e.x1 - e.x0), -220 + r() * 240, 110 + r() * 90, "#78A46A", r, 9);
        for (let x = e.x0; x < e.x1 + 40; x += 40 + r() * 50) leaves(ctx, x, 690 + r() * 40, 36 + r() * 40, "#84B072", r, 7);
      },
      mid(ctx, e, r){
        falls(ctx, 470, 588, 748, 54, r);
        for (const [x, w] of [[-150, 120], [250, 96], [640, 64], [1010, 150], [1450, 140]]) trunk(ctx, x, w, -900, 745, "#7C5236", r, true);
        bridge(ctx, 334, 214, 606, 238, "#8E623C");
        hut(ctx, 250, 220, r);
        for (let i = 0; i < 20; i++) leaves(ctx, e.x0 + r() * (e.x1 - e.x0), -250 + r() * 250, 100 + r() * 80, "#3D8638", r, 11);
        for (let x = e.x0; x < e.x1 + 40; x += 60 + r() * 60) leaves(ctx, x, 726 + r() * 16, 40 + r() * 30, "#3C8A36", r, 8);
      },
      near(ctx, e, r){
        for (let x = e.x0; x < e.x1 + 40; x += 46 + r() * 60) leaves(ctx, x, 758 + r() * 10, 24 + r() * 24, "#2F7A2C", r, 7);
        for (const [x, w, h] of [[380, 80, 44], [690, 96, 50], [1200, 84, 46]]){ rock(ctx, x, 764, w, h, "#8D8F80"); leaves(ctx, x - w * .15, 764 - h * .9, w * .14, "#6DB844", r, 5); }
        shroom(ctx, 640, 762, 18, "#E2463A"); shroom(ctx, 664, 764, 12, "#E2463A"); shroom(ctx, 1150, 762, 15, "#E2463A");
      },
      ground(ctx, e, r){
        ctx.fillStyle = linG(ctx, 0, GY - 4, 0, 830, [[0, "#62B23E"], [.3, "#3F8A2C"], [1, "#22521A"]]); ctx.fillRect(e.x0, GY - 2, e.x1 - e.x0, 842 - GY);
        for (let i = 0; i < 90; i++){ ctx.fillStyle = r() < .5 ? "rgba(20,60,15,.25)" : "rgba(170,230,110,.18)"; ctx.beginPath(); ctx.ellipse(e.x0 + r() * (e.x1 - e.x0), GY + 8 + r() * 50, 10 + r() * 30, 2 + r() * 3, 0, 0, 7); ctx.fill(); }
        blades(ctx, e.x0, e.x1, GY + 4, 20, ["#4E9E34", "#6BBE44", "#3A7F2A", "#8FD45C"], r, 3.2);
        daisies(ctx, e.x0, e.x1, GY + 6, 40, ["#FFFFFF", "#FFF3A0"], r, 2.6);
        blades(ctx, e.x0, e.x1, GY + 24, 16, ["#3A8A2A", "#5CB03C", "#2F7424"], r, 4);
      },
      plat(ctx, x0, x1, top, r){
        const bx0 = x0 + 10, bx1 = x1 - 10, bot = GY + 10, w = bx1 - bx0;
        ctx.fillStyle = linG(ctx, 0, GY - 40, 0, GY + 10, [[0, "#7A4E2E"], [1, "#3E2614"]]);
        ctx.beginPath(); ctx.moveTo(bx0 + 14, GY - 46); ctx.quadraticCurveTo(bx0 - 8, GY - 8, bx0 - 50, GY + 6); ctx.lineTo(bx0 + 34, GY + 8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(bx1 - 14, GY - 46); ctx.quadraticCurveTo(bx1 + 8, GY - 8, bx1 + 54, GY + 6); ctx.lineTo(bx1 - 34, GY + 8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(bx0, top + 10); ctx.lineTo(bx1, top + 10); ctx.quadraticCurveTo(bx1 + 2, bot - 30, bx1 + 16, bot); ctx.lineTo(bx0 - 16, bot); ctx.quadraticCurveTo(bx0 - 2, bot - 30, bx0, top + 10); ctx.closePath();
        ctx.fillStyle = linG(ctx, bx0 - 16, 0, bx1 + 16, 0, [[0, "#5A3A22"], [.14, "#AE7A4C"], [.34, "#8A5A36"], [.75, "#5E3C22"], [1, "#3A2414"]]); ctx.fill();
        ctx.save(); ctx.clip(); ctx.lineCap = "round";
        for (let x = bx0 - 14; x < bx1 + 16; x += 8 + r() * 6){ ctx.strokeStyle = r() < .28 ? "rgba(235,190,130,.22)" : "rgba(40,22,10,.5)"; ctx.lineWidth = 1.4 + r() * 2.6; ctx.beginPath(); for (let y = top + 10; y <= bot + 12; y += 10) ctx.lineTo(x + Math.sin(y * .08 + x) * 2.4 + (x - (bx0 + bx1) / 2) * (y - top) * .0018, y); ctx.stroke(); }
        ctx.strokeStyle = "rgba(40,22,10,.55)"; ctx.lineWidth = 2.2; for (let i = 0; i < w / 40; i++){ const xx = bx0 + 12 + r() * (w - 24), yy = top + 34 + r() * 40, s = 5 + r() * 5; ctx.beginPath(); ctx.arc(xx, yy - s, s, .5, Math.PI - .5); ctx.stroke(); }
        ctx.fillStyle = linG(ctx, 0, top + 10, 0, top + 34, [[0, "rgba(20,10,4,.6)"], [1, "rgba(20,10,4,0)"]]); ctx.fillRect(bx0 - 20, top + 10, w + 40, 24);
        ctx.restore();
        // a cut branch stub showing its growth rings
        const kx = bx0 + w * .26, ky = top + 52; ctx.fillStyle = "#5A3820"; ctx.beginPath(); ctx.ellipse(kx - 3, ky, 15, 12, 0, 0, 7); ctx.fill();
        ctx.fillStyle = radG(ctx, kx - 3, ky - 3, 1, 13, [[0, "#E8B87A"], [1, "#B07A48"]]); ctx.beginPath(); ctx.ellipse(kx, ky, 12, 10, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = "rgba(110,62,28,.6)"; ctx.lineWidth = 1; for (const q of [2.5, 5, 7.5, 10]){ ctx.beginPath(); ctx.ellipse(kx + (r() - .5), ky, q * 1.15, q, 0, 0, 7); ctx.stroke(); }
        ctx.strokeStyle = "rgba(90,50,20,.5)"; ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + 9, ky - 4); ctx.stroke();
        moss(ctx, bx0 - 2, bx1 + 2, top + 12, r);
        plank(ctx, x0 - 4, top, x1 - x0 + 8, 14, "#C98A4B", r);
        blades(ctx, bx0 - 50, bx1 + 50, GY + 8, 18, ["#4E9E34", "#6BBE44", "#3A7F2A"], r, 4);
        shroom(ctx, bx1 + 22, GY + 6, 15, "#E2463A"); shroom(ctx, bx1 + 38, GY + 8, 10, "#E2463A");
      },
      ledge:"#C98A4B",
      anim:{
        mid(ctx, sc, t){
          ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i < 7; i++){ const k = (t * .45 + i / 7) % 1, y = 596 + k * 140, x = 450 + (i * 7) % 40; ctx.moveTo(x, y); ctx.lineTo(x, y + 14); } ctx.stroke();
          for (let i = 0; i < 12; i++) blob(ctx, 640 + Math.sin(t * .2 + i * 2.1) * 620, 380 + Math.sin(t * .27 + i * 1.3) * 230, 9, "#FFE98A", .4 + .3 * Math.sin(t * 1.4 + i));
          // hanging vines (part of the drawn canopy, so they go when the painted backdrop is shown)
          [[330, 230], [720, 170], [1090, 210], [-40, 280]].forEach(([x, len], i) => {
            const sw = Math.sin(t * .5 + i * 1.7) * 6, y0 = -700;
            ctx.strokeStyle = "#3F7F2E"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + sw * .3, len * .4, x + sw, len); ctx.stroke();
            for (let k = 0; k < 8; k++){ const yy = len - k * 30, u = (yy - y0) / (len - y0), xx = x + sw * u * u, s = k % 2 ? 1 : -1; ctx.fillStyle = k % 3 ? "#5DAE3E" : "#86CC56"; ctx.beginPath(); ctx.ellipse(xx + s * 7, yy, 8, 4, s * .6, 0, 7); ctx.fill(); }
          });
        },
      },
      fronds(ctx, W, H, r, m){
        for (let i = 0; i < 7; i++) frontLeaf(ctx, W * (1.03 - r() * .1), H * (1.04 - r() * .06), m * (.13 + r() * .1), Math.PI + (r() - .3) * 1.1, i % 2 ? "#2F7A2A" : "#4E9A36", m);
        for (let i = 0; i < 5; i++) frontLeaf(ctx, W * (-.02 + r() * .06), -H * .02, m * (.1 + r() * .08), .3 + r() * 1.1, i % 2 ? "#2F6A28" : "#3E8A32", m);
        frontGrass(ctx, W, H, r, m, ["#2F6E24", "#3E8A2C", "#24561C"]);
      },
    },
    pinwheel:{
      band:(th) => th.neon2,
      P:{ sky:[[0, "#1A55A4"], [.45, "#58AEE2"], [.82, "#B2E8DA"], [1, "#E0F8EA"]], sun:[.84, .08], sunCol:"#FFF7D0", sunR:.55, rayCol:"#FFF6C8", rayA:.14, rays:9, rayDir:2.3, spread:.12, haze:"#C0E6E0", mist:"#EAF9F2", vig:"#08304A", bokehCols:["#FFFFFF", "#FFF35C", "#FF9FC0"] },
      far(ctx, e, r){ ridge(ctx, e, ridgeF(560, 60, .004, 4, false), "#8EC6B4", "#A6D6C0", "rgba(255,255,255,.55)"); ridge(ctx, e, ridgeF(620, 45, .0055, 1.2, false), "#78B8A0", "#94CCB2", "rgba(255,255,255,.45)"); },
      mid(ctx, e, r){
        const f = ridgeF(690, 45, .005, 2.2, false); ridge(ctx, e, f, "#7BD67A", "#3E9A52", "rgba(240,255,200,.7)");
        const cols = ["#FF5C8A", "#FFF35C", "#FFFFFF", "#FF9F43"]; for (let i = 0; i < 320; i++){ const x = e.x0 + r() * (e.x1 - e.x0), y = f(x) + 6 + r() * 70; ctx.fillStyle = K.hexA(cols[i % 4], .8); ctx.beginPath(); ctx.arc(x, y, 1.3 + r() * 1.7, 0, 7); ctx.fill(); }
        for (let x = e.x0; x < e.x1; x += 140 + r() * 160) leaves(ctx, x, f(x) + 4, 22 + r() * 16, "#4FA85A", r, 7);
      },
      near(ctx, e, r){ blades(ctx, e.x0, e.x1, 766, 30, ["#4FB05E", "#6CC874", "#3A9A4E"], r, 9); daisies(ctx, e.x0, e.x1, 744, 26, ["#FF5C8A", "#FFFFFF", "#FFF35C"], r, 2.6); },
      ground(ctx, e, r){
        ctx.fillStyle = linG(ctx, 0, GY - 2, 0, 830, [[0, "#78D274"], [.25, "#4EAE58"], [1, "#2A6E38"]]); ctx.fillRect(e.x0, GY - 2, e.x1 - e.x0, 842 - GY);
        blades(ctx, e.x0, e.x1, GY + 4, 18, ["#5CC46B", "#78D274", "#3E9A52"], r, 3.4);
        daisies(ctx, e.x0, e.x1, GY + 6, 70, ["#FF5C8A", "#FFFFFF", "#FFF35C", "#FF9F43"], r, 3);
        blades(ctx, e.x0, e.x1, GY + 24, 14, ["#3E9A52", "#5CC46B"], r, 4.5);
      },
      plat(ctx, x0, x1, top, r){
        bricks(ctx, x0, x1, top + 12, GY + 30, 36, 18, "#D9763A", "#6E3418", r);
        ctx.fillStyle = linG(ctx, x0, 0, x1, 0, [[0, "rgba(255,255,255,.16)"], [.3, "rgba(255,255,255,0)"], [.8, "rgba(0,0,0,.1)"], [1, "rgba(0,0,0,.32)"]]); ctx.fillRect(x0, top + 12, x1 - x0, GY + 18 - top);
        ctx.fillStyle = linG(ctx, 0, top + 12, 0, top + 30, [[0, "rgba(0,0,0,.35)"], [1, "rgba(0,0,0,0)"]]); ctx.fillRect(x0, top + 12, x1 - x0, 18);
        slab(ctx, x0 - 5, top, x1 - x0 + 10, 14, "#F3D9B8");
        blades(ctx, x0 - 30, x1 + 30, GY + 8, 16, ["#5CC46B", "#78D274", "#3E9A52"], r, 4);
      },
      ledge:"#D9894B",
      anim:{
        far(ctx, sc, t){ [[250, 470], [760, 440], [1500, 480]].forEach(([x, y], i) => { ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 140); ctx.stroke(); wheel(ctx, x, y, 22, t * .6 + i, ["rgba(255,255,255,.7)", K.hexA(sc.th.neon, .6)]); }); },
        mid(ctx, sc, t){ const th = sc.th, spin = sc.wind ? 2 : 1.1, cols = [th.neon2, th.neon, th.accent, th.wall];
          [[90, 470], [380, 520], [1180, 430], [1500, 500]].forEach(([x, y], i) => { ctx.strokeStyle = "#B8A890"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x + 1, y); ctx.lineTo(x + 1, GY); ctx.stroke(); ctx.strokeStyle = "#FFF6E8"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 1.5, y); ctx.lineTo(x - 1.5, GY); ctx.stroke(); wheel3d(ctx, x, y, 46, t * spin * (i % 2 ? -1 : 1) + i, cols); });
          for (let i = 0; i < 10; i++){ const x = ((i * 190 + t * 30) % 2200) - 400, y = 250 + Math.sin(t * .7 + i * 1.7) * 120 + i * 12; ctx.fillStyle = K.hexA(cols[i % 4], .75); ctx.beginPath(); ctx.ellipse(x, y, 7, 4, t * .7 + i, 0, 7); ctx.fill(); }
        },
      },
      fronds(ctx, W, H, r, m){ frontGrass(ctx, W, H, r, m, ["#2E8A44", "#4EAE58", "#24703A"], ["#FF5C8A", "#FFFFFF", "#FFF35C"]); },
    },
  };
  /** One cached cloud picture (drifting clouds in Cotton Sky). */
  function cloudSprite(sc){ const rs = Math.min(2, sc.rs); return propCache("cloud|" + rs, () => { const ox = 115, oy = 64, cv = canvas2(230 * rs, 120 * rs), c2 = cv.getContext("2d"); c2.setTransform(rs, 0, 0, rs, ox * rs, oy * rs); puffs(c2, 0, 0, 50, "#FFFFFF", "#C6DAF3"); return { cv, ox, oy, w:230, h:120 }; }); }

  /* ----- building the cached layers ----- */
  /** An offscreen canvas for one parallax layer, in world units: just big enough for every camera pan/zoom/lift on this screen. */
  function layerCanvas(V, p, q, yMin, blurW, paint){
    const xL = (V.half0 >= 640 ? 640 - V.half0 : (640 - V.half0) * (1 - p)) - 40, xR = 1280 - xL;
    const yT = Math.max(yMin, Math.floor(800 - V.H / V.S0 - 500 * p - 40)), yB = 832;
    const s = Math.min(V.S0 * 1.1 * q, 4096 / (xR - xL), 4096 / (yB - yT)), e = { x0:xL, x1:xR, y0:yT, y1:yB };
    const make = () => { const cv = canvas2((xR - xL) * s, (yB - yT) * s), c2 = cv.getContext("2d"); c2.setTransform(s, 0, 0, s, -xL * s, -yT * s); return { cv, c2 }; };
    let out = make();
    paint(out.c2, e);
    const px = blurW * s;
    if (px >= .4 && canBlur){ const sharp = out.cv; out = make(); out.c2.setTransform(1, 0, 0, 1, 0, 0); out.c2.filter = "blur(" + px.toFixed(1) + "px)"; out.c2.drawImage(sharp, 0, 0); out.c2.filter = "none"; }   // depth of field, baked once
    return { cv:out.cv, x0:xL, y0:yT, w:xR - xL, h:yB - yT };
  }
  /** Atmospheric perspective: wash a layer toward the haze color, with mist pooling at its foot. */
  function wash(ctx, e, P, a, mistA, baseA){
    ctx.save(); ctx.globalCompositeOperation = "source-atop"; ctx.fillStyle = K.hexA(P.haze, a); ctx.fillRect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0);
    ctx.fillStyle = linG(ctx, 0, 500, 0, 790, [[0, K.hexA(P.mist, 0)], [1, K.hexA(P.mist, mistA)]]); ctx.fillRect(e.x0, 500, e.x1 - e.x0, e.y1 - 500); ctx.restore();
    if (baseA){ ctx.fillStyle = linG(ctx, 0, 560, 0, 800, [[0, K.hexA(P.mist, 0)], [1, K.hexA(P.mist, baseA)]]); ctx.fillRect(e.x0, 560, e.x1 - e.x0, e.y1 - 560); }
  }
  function farLayer(world, V, img){
    const WD = WORLDS[world], P = WD.P;
    return layerCanvas(V, .3, img ? .7 : .55, -900, img ? V.H / 260 / (V.S0 * 1.1 * .7) : 4.5, (ctx, e) => { if (img){ paintBackdrop(ctx, e, img, world); ctx.fillStyle = linG(ctx, 0, 600, 0, 810, [[0, K.hexA(P.mist, 0)], [1, K.hexA(P.mist, .25)]]); ctx.fillRect(e.x0, 600, e.x1 - e.x0, e.y1 - 600); } else { WD.far(ctx, e, lcg(101)); wash(ctx, e, P, .5, .45, .45); } });
  }
  function skyCanvas(W, H, WD, P){
    const cv = canvas2(W, H), ctx = cv.getContext("2d");
    ctx.fillStyle = linG(ctx, 0, 0, 0, H, P.sky); ctx.fillRect(0, 0, W, H);
    const sx = P.sun[0] * W, sy = P.sun[1] * H, R = Math.max(W, H) * P.sunR;
    ctx.fillStyle = radG(ctx, sx, sy, 0, R, [[0, K.hexA(P.sunCol, .95)], [.12, K.hexA(P.sunCol, .6)], [.4, K.hexA(P.sunCol, .18)], [1, K.hexA(P.sunCol, 0)]]); ctx.fillRect(0, 0, W, H);
    if (WD.sky) WD.sky(ctx, W, H, lcg(55));
    return cv;
  }
  /** God rays from the sun (half resolution, softened once), added on top of the far/mid scenery. */
  function raysCanvas(W, H, P){
    const s = .5, cv = canvas2(W * s, H * s), ctx = cv.getContext("2d"), r = lcg(31), sx = P.sun[0] * W, sy = P.sun[1] * H, L = Math.hypot(W, H) * 1.2;
    ctx.scale(s, s); if (canBlur) ctx.filter = "blur(" + Math.max(1, Math.round(Math.min(W, H) * .006)) + "px)";
    for (let i = 0; i < P.rays; i++){
      const a = P.rayDir + (i - (P.rays - 1) / 2) * P.spread + (r() - .5) * .05, wd = .018 + r() * .035, al = P.rayA * (.5 + r() * .7);
      ctx.fillStyle = linG(ctx, sx, sy, sx + Math.cos(a) * L, sy + Math.sin(a) * L, [[0, K.hexA(P.rayCol, al)], [.5, K.hexA(P.rayCol, al * .4)], [1, K.hexA(P.rayCol, 0)]]);
      poly(ctx, [sx, sy, sx + Math.cos(a - wd) * L, sy + Math.sin(a - wd) * L, sx + Math.cos(a + wd) * L, sy + Math.sin(a + wd) * L]); ctx.fill();
    }
    ctx.filter = "none"; ctx.fillStyle = radG(ctx, sx, sy, 0, Math.max(W, H) * .4, [[0, K.hexA(P.rayCol, P.rayA * 1.8)], [1, K.hexA(P.rayCol, 0)]]); ctx.fillRect(0, 0, W, H);
    return cv;
  }
  /** The front layer: out-of-focus foreground (leaves, grass, flowers) and bokeh, plus a soft vignette in the world's dark color.
      Kept off the launcher corner so nothing hides the aim. */
  function frontCanvas(W, H, WD, P){
    const s = .5, cv = canvas2(W * s, H * s), ctx = cv.getContext("2d"), r = lcg(77), m = Math.min(W, H);
    ctx.scale(s, s);
    for (let i = 0; i < 16; i++){
      const right = i % 3 !== 0, x = right ? W * (.74 + r() * .3) : W * r() * .34, y = right ? (r() < .55 ? H * r() * .32 : H * (.8 + r() * .2)) : H * r() * .3, rad = m * (.02 + r() * .05), c = P.bokehCols[i % P.bokehCols.length];
      ctx.fillStyle = radG(ctx, x, y, 0, rad, [[0, K.hexA(c, .17)], [.72, K.hexA(c, .13)], [.9, K.hexA(c, .07)], [1, K.hexA(c, 0)]]); ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    if (WD.fronds){ if (canBlur) ctx.filter = "blur(" + Math.max(2, Math.round(m * .011)) + "px)"; WD.fronds(ctx, W, H, r, m); ctx.filter = "none"; }
    ctx.fillStyle = radG(ctx, W / 2, H * .46, m * .42, Math.hypot(W, H) * .62, [[0, K.hexA(P.vig, 0)], [1, K.hexA(P.vig, .42)]]); ctx.fillRect(0, 0, W, H);
    return cv;
  }
  /** Every cached layer of a world for one canvas size (built on first use; the far layer is rebuilt once its painted backdrop loads). */
  function backdrop(sc, W, H, S0){
    const B = bgCache(sc.w + "|" + W + "x" + H, () => {
      const WD = WORLDS[sc.w], P = WD.P, V = { half0:W / (2 * S0), H, S0 }, img = bgImage(sc.w);
      const lay = (p, q, yMin, blurW, fn, seed, wa, gr) => layerCanvas(V, p, q, yMin, blurW, (ctx, e) => { fn(ctx, e, lcg(seed)); if (wa) wash(ctx, e, P, wa[0], wa[1], 0); if (gr) grain(ctx, gr); });
      return { V, img:!!img, sky:skyCanvas(W, H, WD, P), far:farLayer(sc.w, V, img),
        mid:img ? null : lay(.6, .8, -900, 1.6, WD.mid, 202, [.2, .3]), near:lay(.85, 1, 560, .7, WD.near, 303, [.05, .12], .22 * (WD.grainK || 1)),
        ground:lay(1, 1, 690, 0, WD.ground, 404, null, .4 * (WD.grainK || 1)), light:raysCanvas(W, H, P), front:frontCanvas(W, H, WD, P) };
    });
    if (!B.img){ const img = bgImage(sc.w); if (img){ B.img = true; B.far = farLayer(sc.w, B.V, img); B.mid = null; } }   // the painted backdrop already holds the middle distance
    return B;
  }
  function twinkles(ctx, W, H, t){ let x = 7; const r = () => (x = (x * 16807) % 2147483647) / 2147483647, z = Math.min(W, H) / 400; for (let i = 0; i < 70; i++){ const px = r() * W, py = r() * H * .8, s = (r() * 1.4 + .5) * z, tw = .5 + .5 * Math.sin(t * 1.4 + i * 1.3); ctx.fillStyle = "rgba(255,255,255," + (.2 + .7 * tw).toFixed(3) + ")"; ctx.beginPath(); ctx.arc(px, py, s, 0, 7); ctx.fill(); } }
  /* The painted pedestal: blocks stand a little way into its top face (the face is seen in perspective), given as a
     share of the picture's height below its painted top edge, which is found from the alpha. */
  const STAND = { treehouse:.082, river:.046, space:.13, sky:.066, hills:.08, pinwheel:.03 }, baseFit = {};
  /** Reads a pedestal picture's alpha once: its top edge (middle columns) and its left/right edge on the standing row. */
  function baseMeasure(img, w){
    const key = w + "|" + img.naturalWidth; if (baseFit[key]) return baseFit[key];
    const iw = img.naturalWidth, ih = img.naturalHeight, out = { top:0, L:0, R:iw, stand:ih * (STAND[w] || .06) };
    try {
      const s = Math.min(1, 640 / iw), cw = Math.round(iw * s), ch = Math.round(ih * s), cv = canvas2(cw, ch), c2 = cv.getContext("2d", { willReadFrequently:true });
      c2.drawImage(img, 0, 0, cw, ch); const a = c2.getImageData(0, 0, cw, ch).data, A = (x, y) => a[(y * cw + x) * 4 + 3];
      const tops = [.4, .5, .6].map((f) => { const x = Math.round(cw * f); let y = 0; while (y < ch - 1 && A(x, y) < 128) y++; return y; }).sort((p, q) => p - q);
      out.top = tops[1] / s; out.stand = out.top + ih * (STAND[w] || .06);
      const row = Math.min(ch - 1, Math.round(out.stand * s)); let l = 0, r = cw - 1; while (l < r && A(l, row) < 128) l++; while (r > l && A(r, row) < 128) r--;
      if (r - l > cw * .3){ out.L = l / s; out.R = (r + 1) / s; }
    } catch (e){ /* unreadable: use the whole width */ }
    return (baseFit[key] = out);
  }
  /** The world's painted pedestal fitted to the platform: its edge-to-edge width on the standing row = the platform's width,
      and the standing row exactly on the collision top. If it is short it is stretched a little to reach the ground; if it is
      tall it is squashed a little and the rest goes below the ground line (mostly off the bottom of the screen). */
  function platArt(sc, img, x0, x1, top, rs){
    const f = baseMeasure(img, sc.w), iw = img.naturalWidth, ih = img.naturalHeight, kx = (x1 - x0) / (f.R - f.L);
    const ky = clamp((GY + 10 - top) / (ih - f.stand), kx * .85, kx * 1.5);
    const dx0 = x0 - f.L * kx, dy0 = top - f.stand * ky, dw = iw * kx, dh = ih * ky;
    const ex0 = dx0 - 20, ex1 = dx0 + dw + 20, ey0 = dy0 - 4, ey1 = dy0 + dh + 12, cv = canvas2((ex1 - ex0) * rs, (ey1 - ey0) * rs), c2 = cv.getContext("2d");
    c2.setTransform(rs, 0, 0, rs, -ex0 * rs, -ey0 * rs);
    const by = dy0 + dh, cx = dx0 + dw / 2;   // a soft contact shadow where it meets the ground
    c2.fillStyle = radG(c2, cx, by - 4, 0, dw * .55, [[0, "rgba(0,0,0,.32)"], [1, "rgba(0,0,0,0)"]]); c2.save(); c2.translate(cx, by - 4); c2.scale(1, .12); c2.translate(-cx, -(by - 4)); c2.beginPath(); c2.arc(cx, by - 4, dw * .55, 0, 7); c2.fill(); c2.restore();
    c2.imageSmoothingQuality = "high"; if (sc.f.calm && canBlur) c2.filter = "saturate(.25)";
    c2.drawImage(img, dx0, dy0, dw, dh); c2.filter = "none";
    return { cv, x:ex0, y:ey0, w:ex1 - ex0, h:ey1 - ey0 };
  }
  function drawPlat(ctx, sc){
    const p = sc.plat, x0 = X(p.x0), x1 = X(p.x1), top = Y(p.top), rs = sc.rs, img = art(sc.w + "-base");
    if (img){ const S = platCache("img|" + sc.w + "|" + x0.toFixed(1) + "|" + x1.toFixed(1) + "|" + rs + "|" + !!sc.f.calm, () => platArt(sc, img, x0, x1, top, rs)); ctx.drawImage(S.cv, S.x, S.y, S.w, S.h); if (sc.f.glow) edgeLine(ctx, sc, x0 - 4, x1 + 4, top, sc.th.neon); return; }
    const S = platCache(sc.w + "|" + x0.toFixed(1) + "|" + x1.toFixed(1) + "|" + rs, () => {
      const ex0 = x0 - 80, ex1 = x1 + 80, ey0 = top - 30, ey1 = 832, cv = canvas2((ex1 - ex0) * rs, (ey1 - ey0) * rs), c2 = cv.getContext("2d");
      c2.setTransform(rs, 0, 0, rs, -ex0 * rs, -ey0 * rs); WORLDS[sc.w].plat(c2, x0, x1, top, lcg(9 + (x0 | 0))); grain(c2, .38 * (WORLDS[sc.w].grainK || 1));
      return { cv, x:ex0, y:ey0, w:ex1 - ex0, h:ey1 - ey0 };
    });
    ctx.drawImage(S.cv, S.x, S.y, S.w, S.h);
    if (sc.f.glow) edgeLine(ctx, sc, x0 - 4, x1 + 4, top, sc.th.neon);
  }

  /* ----- plain mode (the original flat drawing) ----- */
  function groundFill(ctx, col){ ctx.fillStyle = col; ctx.fillRect(-700, GY, 2700, 1000); }
  function edgeLine(ctx, sc, x0, x1, y, col){ if (sc.f.glow || !sc.plain) K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); }, col, 2.5); }
  function plainGround(ctx, sc){ groundFill(ctx, sc.th.ground); edgeLine(ctx, sc, -700, 2000, GY, sc.th.neon); }
  function plainPlat(ctx, sc, x0, x1, top){ ctx.fillStyle = mix(sc.th.wall, "#000000", .35); ctx.fillRect(x0, top, x1 - x0, GY + 60 - top); ctx.fillStyle = sc.th.wall; ctx.fillRect(x0, top, x1 - x0, 12); edgeLine(ctx, sc, x0, x1, top, sc.th.neon); }

  function drawLedge(ctx, sc, g){
    const th = sc.th, x0 = X(g.x0), x1 = X(g.x1), top = Y(g.top);
    if (sc.plain){ ctx.fillStyle = mix(th.wall, "#000000", .2); rr(ctx, x0, top, x1 - x0, 16, 6); ctx.fill(); edgeLine(ctx, sc, x0, x1, top, th.neon); return; }
    blob(ctx, (x0 + x1) / 2, top + 26, (x1 - x0) * .6, th.neon, .18);
    if (sc.w === "sky"){ puffs(ctx, (x0 + x1) / 2, top + 20, 18, "#FFFFFF", "#C6DAF3"); puffs(ctx, x0 + 18, top + 16, 11, "#FFFFFF", "#C6DAF3"); puffs(ctx, x1 - 18, top + 16, 11, "#FFFFFF", "#C6DAF3"); }
    const c = WORLDS[sc.w].ledge || "#C98A4B";
    rr(ctx, x0, top, x1 - x0, 16, 5); ctx.fillStyle = linG(ctx, 0, top, 0, top + 16, [[0, tint(c, .42)], [.25, c], [1, shade(c, .4)]]); ctx.fill();
    ctx.strokeStyle = K.hexA(shade(c, .45), .4); ctx.lineWidth = 1; for (const k of [6, 10]){ ctx.beginPath(); ctx.moveTo(x0 + 4, top + k); ctx.quadraticCurveTo((x0 + x1) / 2, top + k + 1.5, x1 - 4, top + k); ctx.stroke(); }
    ctx.strokeStyle = K.hexA(shade(c, .62), .8); ctx.lineWidth = 1.5; rr(ctx, x0, top, x1 - x0, 16, 5); ctx.stroke();
    if (sc.w === "space") [x0 + 20, x1 - 20].forEach((x) => blob(ctx, x, top + 24, 14, th.neon2, .6 + .2 * Math.sin(sc.t * 3 + x)));
    if (sc.f.glow) edgeLine(ctx, sc, x0, x1, top, th.neon);
  }
  function tips(sc){ return sc.w === "space" && !sc.plain && !art("slingshot") ? [{ x:PX - 30, y:PY }, { x:PX + 30, y:PY }] : [{ x:X(4.05), y:Y(4.7) }, { x:X(5.15), y:Y(4.7) }]; }
  /* The painted slingshot (421 x 736): prong-top centres at x 50 / 369, the band ties on 30 rows down. It is scaled so the
     prongs land on the band tips; to reach the ground the fork's neck (rows 190-345) is lengthened and the wrapped grip
     (345-end) a little, the prongs themselves keep their shape. */
  const SLING = { lx:50, rx:369, tie:30, neck:190, grip:345, gripK:1.3 };
  function slingArt(sc, img, tl, tr, rs){
    const iw = img.naturalWidth, ih = img.naturalHeight, q = iw / 421, k = (tr.x - tl.x) / ((SLING.rx - SLING.lx) * q);
    const r0 = SLING.neck * q, r1 = SLING.grip * q, y0 = tl.y - SLING.tie * q * k, x0 = tl.x - SLING.lx * q * k, bot = GY + 5;
    const hTop = r0 * k, hGrip = (ih - r1) * k * SLING.gripK, hNeck = Math.max((r1 - r0) * k, bot - y0 - hTop - hGrip);
    const ex0 = x0 - 30, ex1 = x0 + iw * k + 30, ey0 = y0 - 6, ey1 = bot + 12, cv = canvas2((ex1 - ex0) * rs, (ey1 - ey0) * rs), c2 = cv.getContext("2d");
    c2.setTransform(rs, 0, 0, rs, -ex0 * rs, -ey0 * rs);
    const cx = x0 + 215 * q * k;   // contact shadow under the grip
    c2.fillStyle = radG(c2, cx, bot - 2, 1, 30, [[0, "rgba(0,0,0,.38)"], [1, "rgba(0,0,0,0)"]]); c2.beginPath(); c2.ellipse(cx, bot - 2, 30, 7, 0, 0, 7); c2.fill();
    c2.imageSmoothingQuality = "high"; if (sc.f.calm && canBlur) c2.filter = "saturate(.25)";
    // three strips, each a hair taller so no seam shows between them
    c2.drawImage(img, 0, 0, iw, r0, x0, y0, iw * k, hTop + .4);
    c2.drawImage(img, 0, r0, iw, r1 - r0, x0, y0 + hTop, iw * k, hNeck + .4);
    c2.drawImage(img, 0, r1, iw, ih - r1, x0, y0 + hTop + hNeck, iw * k, hGrip);
    c2.filter = "none";
    const bc = WORLDS[sc.w].band(sc.th);   // the band's ends wrapped round each prong
    for (const p of [tl, tr]) for (let i = 0; i < 3; i++){ c2.strokeStyle = i % 2 ? shade(bc, .3) : bc; c2.lineWidth = 2.4; c2.lineCap = "round"; c2.beginPath(); c2.moveTo(p.x - 6.5, p.y - 1 + i * 3.2); c2.lineTo(p.x + 6.5, p.y - 2.4 + i * 3.2); c2.stroke(); }
    return { cv, x:ex0, y:ey0, w:ex1 - ex0, h:ey1 - ey0 };
  }
  /** The slingshot fork, painted once per world and size (round shading, wood grain, cut tips, band wraps). */
  function paintFork(ctx, sc, w, bx, tl, tr){
    const th = sc.th, col = FORK[w], path = () => { ctx.beginPath(); ctx.moveTo(bx, GY + 4); ctx.lineTo(bx, PY + 28); ctx.moveTo(bx, PY + 30); ctx.quadraticCurveTo(bx - 4, PY + 6, tl.x, tl.y); ctx.moveTo(bx, PY + 30); ctx.quadraticCurveTo(bx + 4, PY + 6, tr.x, tr.y); };
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.fillStyle = radG(ctx, bx, GY + 2, 2, 32, [[0, "rgba(0,0,0,.38)"], [1, "rgba(0,0,0,0)"]]); ctx.beginPath(); ctx.ellipse(bx, GY + 2, 32, 8, 0, 0, 7); ctx.fill();   // contact shadow on the ground
    ctx.strokeStyle = shade(col, .58); ctx.lineWidth = 17; path(); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 13; path(); ctx.stroke();
    if (w === "hills"){ ctx.setLineDash([7, 7]); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 13; path(); ctx.stroke(); ctx.setLineDash([]); }
    if (w === "river"){ ctx.strokeStyle = "#3F7F3A"; ctx.lineWidth = 2.5; for (let y = GY - 20; y > PY + 30; y -= 22){ ctx.beginPath(); ctx.moveTo(bx - 6, y); ctx.lineTo(bx + 6, y); ctx.stroke(); } }
    // round shading: a shadow side on the right, a lit edge on the left
    ctx.save(); ctx.translate(3, .5); ctx.strokeStyle = K.hexA(shade(col, .4), .55); ctx.lineWidth = 6; path(); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.translate(-3.2, -.6); ctx.strokeStyle = K.hexA(tint(col, .5), .8); ctx.lineWidth = 3.2; path(); ctx.stroke(); ctx.restore();
    if (w === "treehouse" || w === "pinwheel" || w === "sky"){ const g = lcg(5); ctx.lineWidth = .9; for (let k = -4.5; k <= 4.5; k += 1.5){ ctx.strokeStyle = K.hexA(shade(col, .62), .28 + g() * .3); ctx.setLineDash([5 + g() * 16, 2 + g() * 7, 2 + g() * 5, 3 + g() * 6]); ctx.lineDashOffset = g() * 20; ctx.save(); ctx.translate(k, 0); path(); ctx.stroke(); ctx.restore(); } ctx.setLineDash([]); }   // wood grain along the branch
    for (const p of [tl, tr]){ ctx.fillStyle = tint(col, .32); ctx.beginPath(); ctx.ellipse(p.x, p.y, 6, 4.6, 0, 0, 7); ctx.fill(); ctx.strokeStyle = K.hexA(shade(col, .45), .7); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, 3, 2.2, 0, 0, 7); ctx.stroke(); }
    const bc = WORLDS[sc.w].band(th); for (const p of [tl, tr]) for (let i = 0; i < 3; i++){ ctx.strokeStyle = i % 2 ? shade(bc, .3) : bc; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(p.x - 7, p.y + 8 + i * 4); ctx.lineTo(p.x + 7, p.y + 6 + i * 4); ctx.stroke(); }
    if (w === "treehouse"){ ctx.fillStyle = linG(ctx, tr.x, tr.y - 10, tr.x + 16, tr.y, [[0, "#8CD65E"], [1, "#3E8A2C"]]); ctx.beginPath(); ctx.ellipse(tr.x + 9, tr.y - 5, 11, 5, -.6, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.4)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tr.x + 1, tr.y); ctx.lineTo(tr.x + 17, tr.y - 10); ctx.stroke(); }
  }
  const FORK = { sky:"#EEF3FF", river:"#7CC46A", hills:"#FF8FB1", treehouse:"#8A5A34", pinwheel:"#C98A4B" };
  /** The launcher: the painted wooden slingshot once it has loaded (with each world's pinwheels / balloon);
      until then a neon ring on a metal pylon in space and a round, shaded slingshot fork everywhere else. */
  function drawLauncher(ctx, sc){
    const th = sc.th, w = sc.plain ? "plain" : sc.w, bx = PX, [tl, tr] = tips(sc);
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    const simg = w === "plain" ? null : art("slingshot");
    if (simg){ const S = propCache("sling|" + w + "|" + sc.rs + "|" + !!sc.f.calm, () => slingArt(sc, simg, tl, tr, sc.rs)); ctx.drawImage(S.cv, S.x, S.y, S.w, S.h); }
    else if (w === "space"){
      ctx.fillStyle = radG(ctx, bx, GY + 2, 2, 34, [[0, "rgba(0,0,0,.4)"], [1, "rgba(0,0,0,0)"]]); ctx.beginPath(); ctx.ellipse(bx, GY + 2, 34, 8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = linG(ctx, bx - 18, 0, bx + 18, 0, [[0, "#2A2260"], [.3, "#9A90D8"], [.55, "#5A4FA0"], [1, "#1A1446"]]); poly(ctx, [bx - 18, GY + 4, bx + 18, GY + 4, bx + 6, PY + 30, bx - 6, PY + 30]); ctx.fill();
      ctx.fillStyle = "rgba(140,250,255,.8)"; for (let y = GY - 14; y > PY + 40; y -= 18) ctx.fillRect(bx - 1, y, 2, 7);
      blob(ctx, PX, PY, 46, th.neon, .25); K.neon(ctx, () => { ctx.beginPath(); ctx.arc(PX, PY, 30, 0, 7); }, th.neon, 4);
      ctx.restore(); return;
    }
    const path = () => { ctx.beginPath(); ctx.moveTo(bx, GY + 4); ctx.lineTo(bx, PY + 28); ctx.moveTo(bx, PY + 30); ctx.quadraticCurveTo(bx - 4, PY + 6, tl.x, tl.y); ctx.moveTo(bx, PY + 30); ctx.quadraticCurveTo(bx + 4, PY + 6, tr.x, tr.y); };
    if (w === "plain"){ ctx.strokeStyle = "rgba(16,8,36,.55)"; ctx.lineWidth = 17; path(); ctx.stroke(); ctx.strokeStyle = mix(th.wall, "#000000", .2); ctx.lineWidth = 12; path(); ctx.stroke(); ctx.restore(); return; }
    if (!simg){ const S = propCache("fork|" + w + "|" + sc.rs, () => { const rs = sc.rs, x0 = bx - 44, x1 = tr.x + 34, y0 = tl.y - 24, y1 = GY + 14, cv = canvas2((x1 - x0) * rs, (y1 - y0) * rs), c2 = cv.getContext("2d"); c2.setTransform(rs, 0, 0, rs, -x0 * rs, -y0 * rs); paintFork(c2, sc, w, bx, tl, tr); grain(c2, .3); return { cv, x:x0, y:y0, w:x1 - x0, h:y1 - y0 }; });
      ctx.drawImage(S.cv, S.x, S.y, S.w, S.h); }
    if (w === "pinwheel"){ wheel3d(ctx, tl.x, tl.y - 8, 11, sc.t * 2.2, [th.neon2, th.neon]); wheel3d(ctx, tr.x, tr.y - 8, 11, -sc.t * 2.2, [th.accent, th.neon]); }
    if (w === "sky"){ const by = tl.y - 50 + Math.sin(sc.t * 1.2) * 4; ctx.strokeStyle = "rgba(60,60,90,.5)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tl.x, tl.y); ctx.lineTo(tl.x - 6, by + 14); ctx.stroke(); ctx.fillStyle = radG(ctx, tl.x - 10, by - 5, 1, 16, [[0, tint(th.accent, .5)], [.6, th.accent], [1, shade(th.accent, .3)]]); ctx.beginPath(); ctx.ellipse(tl.x - 6, by, 11, 14, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function drawBand(ctx, sc, tip, bx, by){
    const col = sc.plain ? "#DDDDDD" : WORLDS[sc.w].band(sc.th); ctx.save(); ctx.lineCap = "round";
    ctx.strokeStyle = sc.plain ? "rgba(16,8,36,.45)" : K.hexA(shade(col, .55), .85); ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(bx, by); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.stroke();
    if (!sc.plain){ ctx.strokeStyle = K.hexA(tint(col, .6), .8); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tip.x, tip.y - 1.2); ctx.lineTo(bx, by - 1.2); ctx.stroke(); }
    if (sc.f.glow){ ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(bx, by); ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.stroke(); }
    ctx.restore();
  }

  /* ---------- 5. Drawing blocks, balls, pickups and effects ---------- */
  /** Four bevel facets between the outer edge and an inset face: lit top/left, shaded right/bottom. */
  function facets(ctx, x, y, w, h, b, cT, cL, cR, cB){
    const X2 = x + w, Y2 = y + h, ix = x + b, iy = y + b, iX = X2 - b, iY = Y2 - b;
    ctx.fillStyle = cT; poly(ctx, [x, y, X2, y, iX, iy, ix, iy]); ctx.fill(); ctx.fillStyle = cL; poly(ctx, [x, y, ix, iy, ix, iY, x, Y2]); ctx.fill();
    ctx.fillStyle = cR; poly(ctx, [X2, y, X2, Y2, iX, iY, iX, iy]); ctx.fill(); ctx.fillStyle = cB; poly(ctx, [x, Y2, ix, iY, iX, iY, X2, Y2]); ctx.fill();
  }
  function woodBlock(ctx, x, y, w, h, f, s, r){
    const horiz = w >= h, b = clamp(Math.min(w, h) * .12, 1.5, 4);
    rr(ctx, x, y, w, h, 3.5); ctx.save(); ctx.clip();
    ctx.fillStyle = linG(ctx, x, y, x + w * .3, y + h, [[0, tint(f, .16)], [.55, f], [1, mix(f, s, .6)]]); ctx.fillRect(x, y, w, h);
    const L = horiz ? w : h, A = horiz ? h : w, n = Math.max(3, Math.round(A / 3.2)); ctx.lineCap = "round";
    for (let i = 0; i < n; i++){
      const o = (i + .5) / n * A + (r() - .5) * 1.5, amp = .5 + r() * 1.4, ph = r() * 6, k = .04 + r() * .05;
      ctx.strokeStyle = K.hexA(shade(s, .25), .2 + r() * .3); ctx.lineWidth = .6 + r() * .9; ctx.beginPath();
      for (let u = -2; u <= L + 3; u += 3){ const d = Math.sin(u * k + ph) * amp; if (horiz) ctx.lineTo(x + u, y + o + d); else ctx.lineTo(x + o + d, y + u); }
      ctx.stroke();
    }
    if (L > 30 && r() < .7){ const u = L * (.25 + r() * .5), o = A * (.3 + r() * .4), kx = horiz ? x + u : x + o, ky = horiz ? y + o : y + u; ctx.strokeStyle = K.hexA(shade(s, .3), .45); ctx.lineWidth = .9; for (const q of [1, 2.2, 3.5]){ ctx.beginPath(); ctx.ellipse(kx, ky, (horiz ? 2.2 : 1.2) * q, (horiz ? 1.2 : 2.2) * q, 0, 0, 7); ctx.stroke(); } ctx.fillStyle = K.hexA(shade(s, .4), .55); ctx.beginPath(); ctx.ellipse(kx, ky, horiz ? 2 : 1.1, horiz ? 1.1 : 2, 0, 0, 7); ctx.fill(); }
    if (w > 24 && h > 24 && Math.abs(w - h) < 8) for (const k of [1 / 3, 2 / 3]){ ctx.fillStyle = K.hexA(shade(s, .45), .55); ctx.fillRect(x, y + h * k - 1, w, 1.6); ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fillRect(x, y + h * k + .6, w, 1.2); }
    facets(ctx, x, y, w, h, b, "rgba(255,255,255,.32)", "rgba(255,255,255,.15)", K.hexA(shade(s, .3), .35), K.hexA(shade(s, .45), .5));
    ctx.fillStyle = linG(ctx, 0, y, 0, y + h, [[0, "rgba(255,255,255,.14)"], [.45, "rgba(255,255,255,0)"], [1, "rgba(0,0,0,.1)"]]); ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.strokeStyle = K.hexA(shade(s, .62), .85); ctx.lineWidth = 1.6; rr(ctx, x + .5, y + .5, w - 1, h - 1, 3.5); ctx.stroke();
  }
  function glassBlock(ctx, x, y, w, h, f, s){
    const b = clamp(Math.min(w, h) * .2, 2, 7), d = Math.min(w, h);
    rr(ctx, x, y, w, h, 3); ctx.save(); ctx.clip();
    ctx.fillStyle = linG(ctx, x, y, x + w, y + h, [[0, K.hexA(tint(f, .45), .92)], [.5, K.hexA(f, .8)], [1, K.hexA(s, .9)]]); ctx.fillRect(x, y, w, h);
    facets(ctx, x, y, w, h, b, "rgba(255,255,255,.55)", "rgba(255,255,255,.28)", K.hexA(shade(s, .2), .4), K.hexA(shade(s, .35), .5));
    ctx.fillStyle = linG(ctx, 0, y + b, 0, y + h - b, [[0, K.hexA(tint(f, .3), .5)], [1, K.hexA(s, .35)]]); ctx.fillRect(x + b, y + b, w - 2 * b, h - 2 * b);
    ctx.fillStyle = "rgba(255,255,255,.45)"; poly(ctx, [x + d * .25, y, x + d * .5, y, x, y + d * .5, x, y + d * .25]); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.28)"; poly(ctx, [x + d * .62, y, x + d * .7, y, x, y + d * .7, x, y + d * .62]); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.65)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + b, y + h - b); ctx.lineTo(x + b, y + b); ctx.lineTo(x + w - b, y + b); ctx.stroke();
    ctx.restore();
    if (d > 18) sparkle(ctx, x + w - b - 3, y + b + 3, 3.6);
    ctx.strokeStyle = K.hexA(shade(s, .45), .9); ctx.lineWidth = 1.5; rr(ctx, x + .5, y + .5, w - 1, h - 1, 3); ctx.stroke();
  }
  function stoneBlock(ctx, x, y, w, h, f, s, r, gold, world){
    const b = clamp(Math.min(w, h) * .2, 2, 7), rad = gold ? 3 : clamp(Math.min(w, h) * .15, 2, 6), m = Math.min(w, h);
    rr(ctx, x, y, w, h, rad); ctx.save(); ctx.clip();
    facets(ctx, x, y, w, h, b, tint(f, gold ? .5 : .3), tint(f, gold ? .22 : .1), mix(f, s, .75), shade(s, .2));
    ctx.fillStyle = linG(ctx, x, y, x + w * .4, y + h, [[0, tint(f, gold ? .3 : .08)], [1, mix(f, s, .45)]]); rr(ctx, x + b, y + b, w - 2 * b, h - 2 * b, Math.max(1, rad - b * .5)); ctx.fill();
    if (gold){ ctx.fillStyle = K.hexA(shade(s, .2), .55); star(ctx, .8, 1, m * .3, 0); ctx.fill(); ctx.fillStyle = "rgba(255,255,240,.8)"; star(ctx, 0, 0, m * .3, 0); ctx.fill(); }
    else {
      for (let i = 0, n = w * h / 28; i < n; i++){ ctx.fillStyle = r() < .5 ? K.hexA(shade(s, .3), .35) : K.hexA(tint(f, .4), .3); ctx.beginPath(); ctx.arc(x + b + r() * (w - 2 * b), y + b + r() * (h - 2 * b), .5 + r() * 1.1, 0, 7); ctx.fill(); }
      if (m > 20){ ctx.strokeStyle = K.hexA(shade(s, .35), .5); ctx.lineWidth = 1; ctx.beginPath(); const cx = x + b + r() * (w - 2 * b); ctx.moveTo(cx, y + b); ctx.lineTo(cx + (r() - .5) * 6, y + b + 5); ctx.lineTo(cx + (r() - .5) * 8, y + b + 9); ctx.stroke(); }
      if (world === "treehouse" || world === "river"){ for (let i = 0; i < w / 8; i++){ const mx = x + r() * w, mr = 1.5 + r() * 2.4; ctx.fillStyle = "#5E9E3A"; ctx.beginPath(); ctx.arc(mx, y + mr * .4, mr, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(190,240,130,.55)"; ctx.beginPath(); ctx.arc(mx - mr * .3, y + mr * .1, mr * .45, 0, 7); ctx.fill(); } }
    }
    ctx.restore();
    if (gold && m > 14) sparkle(ctx, x + w - 5, y + 5, 3.5);
    ctx.strokeStyle = K.hexA(shade(s, .55), .9); ctx.lineWidth = 1.6; rr(ctx, x + .5, y + .5, w - 1, h - 1, rad); ctx.stroke();
  }
  /** A block picture (wood, glass, stone or gold), drawn once per size and look and kept, with 3 px of padding. */
  function blockSprite(world, mat, cols, w, h, v, rs){
    const P = 3, cv = canvas2((w + 2 * P) * rs, (h + 2 * P) * rs), ctx = cv.getContext("2d");
    ctx.setTransform(rs, 0, 0, rs, (w / 2 + P) * rs, (h / 2 + P) * rs);
    const x = -w / 2, y = -h / 2, r = lcg(17 + v * 97 + Math.round(w * 7 + h * 13));
    if (mat === "light") woodBlock(ctx, x, y, w, h, cols[0], cols[1], r);
    else if (mat === "ice") glassBlock(ctx, x, y, w, h, cols[0], cols[1]);
    else stoneBlock(ctx, x, y, w, h, cols[0], cols[1], r, mat === "gold", world);
    if (mat !== "ice") grain(ctx, mat === "stone" ? .5 : mat === "gold" ? .18 : .32);
    return cv;
  }
  /* Painted block pictures. Squares use the block picture, long thin pieces (2:1 or longer) the plank picture (stone and
     gold have no plank, so their block is 9-sliced). Insets (in source pixels) keep the bevelled rims and corners unstretched. */
  const MATART = { light:["block-wood", "plank-wood"], ice:["block-glass", "plank-glass"], stone:["block-stone", "block-stone"], gold:["block-gold", "block-gold"] };
  const SLICE = { "block-wood":[.19, .19], "block-glass":[.13, .13], "block-stone":[.16, .16], "block-gold":[.13, .13], "plank-wood":[.09, .2], "plank-glass":[.08, .24] };   // [share of width, share of height]
  /** Nine-slice draw in device pixels (rounded, so the nine pieces meet without hairline seams). k = device px per source px for the rims. */
  function nine(c2, img, x, y, w, h, fx, fy, k){
    const iw = img.naturalWidth, ih = img.naturalHeight, L = Math.round(iw * fx), T = Math.round(ih * fy);
    let dl = L * k, dt = T * k; dl = Math.min(dl, w / 2); dt = Math.min(dt, h / 2);
    const sx = [0, L, iw - L, iw], sy = [0, T, ih - T, ih], dx = [x, Math.round(x + dl), Math.round(x + w - dl), x + w], dy = [y, Math.round(y + dt), Math.round(y + h - dt), y + h];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++){ const ww = dx[i + 1] - dx[i], hh = dy[j + 1] - dy[j]; if (ww > 0 && hh > 0) c2.drawImage(img, sx[i], sy[j], sx[i + 1] - sx[i], sy[j + 1] - sy[j], dx[i], dy[j], ww, hh); }
  }
  /** The picture for a block of w x h world units, or null while the art is not ready. Vertical planks are the plank turned on its side. */
  function blockArt(mat, w, h, rs, calm){
    const long = Math.max(w, h) / Math.min(w, h) >= 1.8, name = (MATART[mat] || MATART.light)[long ? 1 : 0], img = art(name);
    if (!img) return null;
    return spriteCache(["art", name, w.toFixed(1), h.toFixed(1), rs, !!calm].join("|"), () => {
      const P = 3, cw = Math.round((w + 2 * P) * rs), ch = Math.round((h + 2 * P) * rs), cv = canvas2(cw, ch), c2 = cv.getContext("2d");
      c2.imageSmoothingQuality = "high"; if (calm && canBlur) c2.filter = "saturate(.25)";
      const turn = long && h > w, bw = Math.round((turn ? h : w) * rs), bh = Math.round((turn ? w : h) * rs), f = SLICE[name];
      const k = long ? bh / img.naturalHeight : Math.min(bw / img.naturalWidth, bh / img.naturalHeight);   // rims keep the picture's own proportions
      c2.translate(Math.round(cw / 2), Math.round(ch / 2)); if (turn) c2.rotate(-Math.PI / 2);
      nine(c2, img, -Math.round(bw / 2), -Math.round(bh / 2), bw, bh, f[0], f[1], k);
      return cv;
    });
  }
  function drawBlockFlat(ctx, sc, b){
    const cols = sc.mats[b.mat], w = b.hx * 2 * PPM, h = b.hy * 2 * PPM, x = -w / 2, y = -h / 2, a0 = b.down ? clamp(b.fadeT / .9, 0, 1) : 1;
    ctx.save(); ctx.translate(X(b.x), Y(b.y)); ctx.rotate(-b.a);
    const rad = b.mat === "stone" ? 7 : 4;
    ctx.globalAlpha = a0 * (b.mat === "ice" ? .86 : 1); rr(ctx, x, y, w, h, rad); ctx.fillStyle = cols[0]; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = cols[1]; ctx.fillRect(x, y + h * .72, w, h * .28); ctx.globalAlpha = a0;
    if (b.mat === "light"){
      ctx.strokeStyle = K.hexA(cols[1], .7); ctx.lineWidth = 1.6;
      if (w >= h){ for (const k of [.34, .6]){ ctx.beginPath(); ctx.moveTo(x + 3, y + h * k); ctx.quadraticCurveTo(0, y + h * k + 3, x + w - 3, y + h * k); ctx.stroke(); } }
      else { for (const k of [.34, .64]){ ctx.beginPath(); ctx.moveTo(x + w * k, y + 3); ctx.quadraticCurveTo(x + w * k + 3, 0, x + w * k, y + h - 3); ctx.stroke(); } }
    } else if (b.mat === "ice"){
      ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(x + w * .15, y); ctx.lineTo(x + w * .38, y); ctx.lineTo(x, y + h * .5); ctx.lineTo(x, y + h * .2); ctx.fill();
    } else if (b.mat === "stone"){
      ctx.fillStyle = cols[1]; const r = lcg(1 + (b.seed * 1e6 | 0)); for (let i = 0; i < 4; i++){ ctx.beginPath(); ctx.arc(x + r() * w, y + r() * h * .7, 1.5 + r() * 2.5, 0, 7); ctx.fill(); }
    } else { ctx.fillStyle = "rgba(255,255,255,.6)"; star(ctx, 0, 0, Math.min(w, h) * .3, 0); ctx.fill(); }
    drawDamage(ctx, b, w, h, false);
    ctx.restore();
    rr(ctx, x, y, w, h, rad); ctx.strokeStyle = "rgba(16,8,36,.6)"; ctx.lineWidth = 2.5; ctx.stroke();
    if (sc.f.glow) K.neon(ctx, () => rr(ctx, x + 1, y + 1, w - 2, h - 2, rad), b.gold ? "#FFD23F" : sc.th.neon, 2);
    ctx.restore();
  }
  function drawDamage(ctx, b, w, h, rich){
    const dmg = 1 - b.hp / b.hp0;
    if (dmg > .28){ const list = b.cracks.slice(0, dmg > .58 ? 2 : 1), line = () => list.forEach((pts) => { ctx.beginPath(); pts.forEach(([u, v], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, u * w / 2, v * h / 2)); ctx.stroke(); });
      if (rich){ ctx.save(); ctx.translate(.8, .8); ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1.2; line(); ctx.restore(); }
      ctx.strokeStyle = "rgba(30,15,40,.7)"; ctx.lineWidth = 2; line(); }
    if (b.pulse > 0){ ctx.fillStyle = "rgba(255,255,255," + (.35 * b.pulse) + ")"; if (rich){ rr(ctx, -w / 2, -h / 2, w, h, 4); ctx.fill(); } else ctx.fillRect(-w / 2, -h / 2, w, h); }
  }
  function drawBlock(ctx, sc, b){
    if (sc.plain) return drawBlockFlat(ctx, sc, b);
    const w = b.hx * 2 * PPM, h = b.hy * 2 * PPM, a0 = b.down ? clamp(b.fadeT / .9, 0, 1) : 1, cols = sc.mats[b.mat], v = b.seed * 3 | 0;
    ctx.save(); ctx.translate(X(b.x), Y(b.y)); ctx.rotate(-b.a);
    if (b.gold) blob(ctx, 0, 0, w * 1.4, "#FFD23F", .45 + .2 * Math.sin(sc.t * 3));
    const spr = blockArt(b.mat, w, h, sc.rs, sc.f.calm) || spriteCache([sc.w, b.mat, cols[0], cols[1], w.toFixed(1), h.toFixed(1), v, sc.rs].join("|"), () => blockSprite(sc.w, b.mat, cols, w, h, v, sc.rs));
    ctx.globalAlpha = a0; ctx.drawImage(spr, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6);
    drawDamage(ctx, b, w, h, true);
    if (sc.f.glow) K.neon(ctx, () => rr(ctx, -w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 4), b.gold ? "#FFD23F" : sc.th.neon, 2);
    ctx.restore();
  }
  /** A glossy ball with its own color, a marking (turns as it rolls) and two eyes that look where it is going and blink. */
  function drawBall(ctx, sc, kind, x, y, r, ang, lx, ly, sq, sqA, blink){
    const k = BALLS[kind]; ctx.save(); ctx.translate(x, y);
    if (sq > 0){ ctx.rotate(sqA); ctx.scale(1 - .22 * sq, 1 + .16 * sq); ctx.rotate(-sqA); }
    if (sc.f.glow) blob(ctx, 0, 0, r * 2, k.col, .5);
    const g = ctx.createRadialGradient(-r * .38, -r * .42, r * .04, -r * .1, -r * .1, r * 1.15); g.addColorStop(0, mix(k.col, "#ffffff", .6)); g.addColorStop(.3, mix(k.col, "#ffffff", .15)); g.addColorStop(.72, k.col); g.addColorStop(1, k.dark);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
    ctx.fillStyle = radG(ctx, r * .35, r * .6, 0, r * .7, [[0, K.hexA(mix(k.col, "#ffffff", .35), .45)], [1, K.hexA(k.col, 0)]]); ctx.fillRect(-r, -r, 2 * r, 2 * r);   // bounce light from below
    ctx.rotate(-ang); ctx.strokeStyle = ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = r * .13; ctx.lineCap = "round";
    if (kind === "classic"){ ctx.beginPath(); ctx.arc(-r * 1.25, 0, r * .95, -.7, .7); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 1.25, 0, r * .95, Math.PI - .7, Math.PI + .7); ctx.stroke(); }
    else if (kind === "split"){ for (let i = 0; i < 3; i++){ const a = i * 2.094 + Math.PI / 2; ctx.beginPath(); ctx.arc(Math.cos(a) * r * .55, Math.sin(a) * r * .55, r * .15, 0, 7); ctx.fill(); } }
    else if (kind === "zoom"){ for (const dx of [-.3, .12]){ ctx.beginPath(); ctx.moveTo((dx - .18) * r, r * .55); ctx.lineTo((dx + .12) * r, r * .25); ctx.lineTo((dx - .18) * r, -r * .05); ctx.stroke(); } }
    else if (kind === "heavy"){ ctx.fillStyle = "rgba(20,16,40,.55)"; ctx.fillRect(-r, r * .2, 2 * r, r * .32); ctx.fillStyle = "rgba(255,255,255,.7)"; [-.5, .5].forEach((dx) => { ctx.beginPath(); ctx.arc(dx * r, r * .36, r * .08, 0, 7); ctx.fill(); }); }
    else if (kind === "pop"){ ctx.beginPath(); ctx.arc(0, r * .15, r * .62, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, r * .15, r * .3, 0, 7); ctx.stroke(); }
    else { ctx.beginPath(); for (let i = 0; i <= 5; i++) ctx.lineTo(-r * .75 + i * r * .3, r * .42 + (i % 2 ? -1 : 1) * r * .16); ctx.stroke(); }
    ctx.restore();
    // eyes stay upright
    const ex = clamp(lx, -1, 1) * r * .08, ey = clamp(ly, -1, 1) * r * .08;
    for (const s of [-1, 1]){ ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(s * r * .3, -r * .22, r * .2, blink ? r * .04 : r * .24, 0, 0, 7); ctx.fill(); if (!blink){ ctx.fillStyle = "#1A0B45"; ctx.beginPath(); ctx.arc(s * r * .3 + ex, -r * .2 + ey, r * .11, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.arc(s * r * .3 + ex - r * .04, -r * .25 + ey, r * .035, 0, 7); ctx.fill(); } }
    if (kind === "heavy"){ ctx.strokeStyle = "#1A0B45"; ctx.lineWidth = r * .08; for (const s of [-1, 1]){ ctx.beginPath(); ctx.moveTo(s * r * .12, -r * .44); ctx.lineTo(s * r * .48, -r * .52); ctx.stroke(); } }
    // glossy highlight on top
    ctx.fillStyle = radG(ctx, -r * .5, -r * .56, 0, r * .3, [[0, "rgba(255,255,255,.95)"], [1, "rgba(255,255,255,0)"]]); ctx.beginPath(); ctx.ellipse(-r * .5, -r * .56, r * .26, r * .13, -.75, 0, 7); ctx.fill();
    ctx.strokeStyle = sc.plain ? "rgba(16,8,36,.65)" : K.hexA(shade(k.dark, .4), .85); ctx.lineWidth = Math.max(1.6, r * .075); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    if (sc.f.glow) K.neon(ctx, () => { ctx.beginPath(); ctx.arc(0, 0, r + 2, 0, 7); }, sc.th.neon, 2);
    ctx.restore();
  }
  /** A floating glass orb holding its power-up symbol. */
  function drawPickup(ctx, sc, p){
    const k = PICKS[p.kind], x = X(p.x), y = Y(p.y) + Math.sin(sc.t * 2 + p.ph) * 8, r = 20, pulse = .5 + .5 * Math.sin(sc.t * 3 + p.ph);
    blob(ctx, x, y, r * 2.4, k.col, .35 + .25 * pulse);
    const g = ctx.createRadialGradient(x - r * .3, y - r * .35, r * .1, x, y, r); g.addColorStop(0, K.hexA(mix(k.col, "#0A0620", .35), .9)); g.addColorStop(.7, K.hexA(mix(k.col, "#0A0620", .72), .92)); g.addColorStop(1, K.hexA(mix(k.col, "#0A0620", .5), .95));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    K.neon(ctx, () => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); }, k.col, 3);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(sc.t * 1.5 + p.ph) * .15); ctx.fillStyle = k.col; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = (p.kind === "big" ? 13 : 16) + "px " + K.FONT; ctx.fillText(k.sym, 0, 1); ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); ctx.ellipse(x - r * .42, y - r * .5, r * .3, r * .13, -.7, 0, 7); ctx.fill();
  }
  function drawBumper(ctx, sc, b){
    const x = X(b.x), y = Y(b.y), w = b.hx * 2 * PPM, h = b.hy * 2 * PPM, th = sc.th;
    blob(ctx, x, y, h * .9, th.neon2, .3);
    rr(ctx, x - w / 2, y - h / 2, w, h, 10); ctx.fillStyle = sc.plain ? "rgba(16,8,36,.85)" : linG(ctx, x - w / 2, 0, x + w / 2, 0, [[0, "#140A30"], [.35, mix(th.neon2, "#1A1036", .55)], [.6, "#241A48"], [1, "#0C0620"]]); ctx.fill();
    if (!sc.plain){ ctx.fillStyle = "rgba(255,255,255,.28)"; rr(ctx, x - w / 2 + 4, y - h / 2 + 8, 3, h - 16, 1.5); ctx.fill(); }
    K.neon(ctx, () => rr(ctx, x - w / 2, y - h / 2, w, h, 10), th.neon2, 3);
    ctx.strokeStyle = K.hexA(th.neon2, .8); ctx.lineWidth = 2.5; for (let i = -1; i <= 1; i++){ ctx.beginPath(); ctx.moveTo(x - 6, y + i * 26 - 4); ctx.lineTo(x, y + i * 26 + 3); ctx.lineTo(x + 6, y + i * 26 - 4); ctx.stroke(); }
  }

  /** Draws one whole frame of the scene. ui = the in-play overlays (only while running). */
  function drawScene(ctx, sc, W, H, ui){
    const cam = sc.cam, t = sc.t, th = sc.th, rich = !sc.plain, WD = WORLDS[sc.w];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const S0 = Math.min(W / 1160, H / 725), S = S0 * cam.z, half = W / (2 * S), cx = half * 2 >= 1280 ? 640 : clamp(cam.cx, half, 1280 - half);   // rest view: 29 x 18 m
    let jx = 0, jy = 0; if (cam.shake > .3){ jx = (Math.random() - .5) * cam.shake; jy = (Math.random() - .5) * cam.shake; }
    const layer = (p) => ctx.setTransform(S, 0, 0, S, W / 2 - (640 + (cx - 640) * p) * S + jx * S * p, H - 800 * S + cam.lift * S * p + jy * S * p);
    sc.view.S = S; sc.view.ox = W / 2 - cx * S + jx * S; sc.view.oy = H - 800 * S + cam.lift * S + jy * S; sc.view.W = W; sc.view.H = H;
    sc.rs = Math.min(4, Math.ceil(S0 * 1.15 * 4) / 4);
    const B = rich ? backdrop(sc, W, H, S0) : null, blit = (L) => { if (L) ctx.drawImage(L.cv, L.x0, L.y0, L.w, L.h); }, A = WD.anim || {};
    if (rich){
      ctx.drawImage(B.sky, 0, 0, W, H);
      if (sc.w === "space" || sc.f.starry) twinkles(ctx, W, H, t);
      layer(.3); blit(B.far); if (A.far && !B.img) A.far(ctx, sc, t);
      layer(.6); blit(B.mid); if (A.mid && !B.img) A.mid(ctx, sc, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = .88 + .12 * Math.sin(t * .3); ctx.drawImage(B.light, 0, 0, W, H); ctx.restore();
      layer(.85); blit(B.near); if (A.near) A.near(ctx, sc, t);
      layer(1); blit(B.ground); if (A.ground) A.ground(ctx, sc, t);
      if (sc.plat) drawPlat(ctx, sc);
    } else {
      K.paintSky(ctx, W, H, sc.c, t * 1000);
      layer(1); plainGround(ctx, sc);
      if (sc.plat) plainPlat(ctx, sc, X(sc.plat.x0), X(sc.plat.x1), Y(sc.plat.top));
    }
    sc.ledges.forEach((g) => drawLedge(ctx, sc, g));
    if (sc.wind){ ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 2; for (let i = 0; i < 9; i++){ const x = (((i * 173 + t * 160 * Math.sign(sc.wind)) % 1700) + 1700) % 1700 - 200, y = 120 + (i * 97) % 520; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 50 * Math.sign(sc.wind), y); ctx.stroke(); } }
    sc.bumpers.forEach((b) => drawBumper(ctx, sc, b));
    sc.pickups.forEach((p) => { if (!p.got) drawPickup(ctx, sc, p); });
    // launcher, back band, waiting balls
    const [tl, tr] = tips(sc); drawLauncher(ctx, sc);
    const n = sc.queue.length, sp = n > 1 ? Math.min(.5, 1 / (n - 1)) : 0;
    sc.queue.forEach((k, i) => { const r = i === 0 ? .32 : .23, qx = X(3.75 - i * sp); if (rich){ ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.ellipse(qx + 2, GY + 1, r * PPM * 1.05, r * PPM * .3, 0, 0, 7); ctx.fill(); } drawBall(ctx, sc, k, qx, Y(GROUND + r), r * PPM, 0, 1, 0, 0, 0, false); });
    const lb = sc.loaded ? sc.aimBall || { x:POUCH.x, y:POUCH.y } : null;
    if (lb) drawBand(ctx, sc, tr, X(lb.x), Y(lb.y));
    else { drawBand(ctx, sc, tr, (tl.x + tr.x) / 2, Math.max(tl.y, tr.y) + 6); }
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
    if (lb){ drawBall(ctx, sc, sc.loaded, X(lb.x), Y(lb.y), sc.ballR * (sc.bigNext ? 1.5 : 1) * PPM, 0, 1, -.3, 0, 0, (t % 3.2) < .12); drawBand(ctx, sc, tl, X(lb.x), Y(lb.y)); }
    // dotted aim arc (first ~0.6 s of flight)
    if (sc.aim){ const { vx, vy } = sc.aim; for (let i = 1; i <= 15; i++){ const tt = i * .04, x = POUCH.x + vx * tt, y = POUCH.y + vy * tt + .5 * GRAV * tt * tt; if (rich){ ctx.fillStyle = "rgba(20,10,40," + (.35 - i * .018) + ")"; ctx.beginPath(); ctx.arc(X(x), Y(y), 7 - i * .22, 0, 7); ctx.fill(); } ctx.fillStyle = "rgba(255,255,255," + (.9 - i * .045) + ")"; ctx.beginPath(); ctx.arc(X(x), Y(y), 5.5 - i * .22, 0, 7); ctx.fill(); } }
    // effects: shards, sparkles, pop rings, star shower
    for (const s of sc.shards){ ctx.save(); ctx.globalAlpha = clamp(s.life, 0, 1); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.fillStyle = s.col; ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h); if (rich){ ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fillRect(-s.w / 2, -s.h / 2, s.w, Math.max(1, s.h * .3)); } ctx.restore(); }
    sc.parts.draw(ctx, 1);
    for (const r of sc.rings){ const k = r.t / .5; ctx.strokeStyle = K.hexA(BALLS.pop.col, .8 * (1 - k)); ctx.lineWidth = 8 * (1 - k) + 2; ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), r.R * PPM * easeOut(k), 0, 7); ctx.stroke(); }
    for (const s of sc.stars){ ctx.fillStyle = s.col; ctx.globalAlpha = clamp(s.life, 0, 1); star(ctx, s.x, s.y, s.r, s.a); ctx.fill(); ctx.globalAlpha = 1; }
    // the out-of-focus front layer, then the pop-ups stay crisp on top
    if (rich){ ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(B.front, 0, 0, W, H); layer(1); }
    sc.pops.draw(ctx, 24); sc.bigPops.draw(ctx, 40);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ui) ui(ctx, W, H, S);
    if (!rich) K.finish(ctx, W, H);
  }

  /* ---------- 6. The game ---------- */
  function run(c, canvas, hud, onEnd){
    /* c.tour = a list of worlds: level n is played in c.tour[(n - 1) % length] (c.world is then not used for play), and a
       tour of six worlds may have six levels */
    const tour = Array.isArray(c.tour) ? c.tour.filter((w) => MATCOL[w]) : [], touring = tour.length > 0;
    const worldAt = (L) => touring ? tour[(L - 1) % tour.length] : c.world, cfgAt = (L) => touring ? Object.assign({}, c, { world:worldAt(L) }) : c;
    const N = clamp(Math.round(c.levels || 3), 1, touring ? Math.max(5, Math.min(6, tour.length)) : 5), NB = clamp(Math.round(c.count == null ? 4 : c.count), 2, 8) + (c.big ? 1 : 0);   // bigger towers: one more ball
    const L0 = clamp(Math.round(+c.startAt || 0), 0, N - 1) + 1;   // c.startAt is 0-based; levels here are 1-based
    const sc = makeScene(cfgAt(L0)), f = sc.f, ctx = canvas.getContext("2d");
    let th = sc.th;   // changes with the world on a tour
    SNAPS.set(canvas, {}); if (!sc.plain) artPending(sc.w);   // no late still redraws over the game; start loading the painted art
    const FADE = .45; let fade = null;   // the old world's last frame, fading out over the new one (ease-out)
    const tScale = (1 + (K.speedMult(c) - 1) * .55) * (f.calm ? .9 : 1);
    const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const st = { paused:false, level:1, levels:N, score:0, shown:0, left:0, state:"ready", timer:0, chain:0, mult:1, shotKnocks:0, dbl:0, big:0, stars:0, starT:0, used:0, calmT:0 };
    const keys = K.keys(canvas), fit = K.fitCanvas(canvas), kb = { ang:38, pow:.75, used:false }, breakQ = [];
    let raf = 0, last = performance.now(), stopped = false, ended = false, acc = 0, drag = null, hintSeen = false, grp = 1, hint = "", hintT = 0, labelT = 0, lastHud = "";
    sc.wind = f.wind ? (Math.random() < .5 ? -1 : 1) * 1.5 : 0;

    /** World tour: switch the whole look to level L's world (palette, sky, painted backdrop, pedestal, slingshot, block colours),
        fading from the last frame of the old world; the old world's cached layers are let go. */
    function setWorld(L){
      const old = sc.w;
      if (canvas.width > 1 && canvas.height > 1){ const cv = canvas2(canvas.width, canvas.height); cv.getContext("2d").drawImage(canvas, 0, 0); fade = { cv, t:0 }; }
      applyWorld(sc, cfgAt(L)); th = sc.th;
      if (old !== sc.w){ const has = (k) => k.split("|").includes(old); bgCache.drop(has); platCache.drop(has); spriteCache.drop((k) => k.split("|")[0] === old); propCache.drop(has); }
      if (!sc.plain) artPending(sc.w);
    }
    function startLevel(L){
      if (touring){ if (sc.c.world !== worldAt(L)) setWorld(L); if (!sc.plain && L < N) artPending(worldAt(L + 1)); }   // the next world's pictures load during this level
      st.level = L; buildLevel(sc, L, L === N, true); sc.queue = makeQueue(L, NB + (L === N && L >= 3 ? 1 : 0)); sc.loaded = null;   /* the big finale fortress gets one extra ball */ st.left = sc.blocks.length; st.used = 0; st.chain = 0; st.mult = 1; }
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
      K.banner(hud.root, "Level " + st.level + (touring ? " · " + (K.THEMES[sc.w] || K.THEMES.space).name : ""), st.level === N ? "Final tower! Knock it all down." : "Knock down every block!", 1600);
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
      onEnd({ won, level:st.level - 1, text:(won ? (N > 1 ? "You knocked down every block " + where + " with " + st.score + " points!" : "You knocked down every block with " + st.score + " points!")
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
      if (fade){ if (!st.paused) fade.t += dt; const k = fade.t / FADE;
        if (k >= 1) fade = null; else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - easeOut(k); ctx.drawImage(fade.cv, 0, 0, canvas.width, canvas.height); ctx.globalAlpha = 1; } }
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
    const draw = () => drawScene(canvas.getContext("2d"), sc, canvas.width, canvas.height, null);
    draw();
    // the painted art may still be loading: draw the same still again when it arrives (unless this canvas has a newer snapshot)
    const token = {}; SNAPS.set(canvas, token);
    if (!sc.plain && artPending(sc.w)){ const again = () => { if (SNAPS.get(canvas) !== token || canvas.isConnected === false) return; draw(); if (artPending(sc.w)) artWait.add(again); }; artWait.add(again); }
  }
  const SNAPS = new WeakMap();

  AGM.games.knock = { run, snapshot, supports:{ startAt:true, big:true } };
})();

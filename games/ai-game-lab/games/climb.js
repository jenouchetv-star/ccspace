/* AI Game Maker: "Summit Climb" (type "climb"), a 2D rock-climbing route-planning game (draft).
   The kid climbs a tall wall peg by peg: tap a glowing peg to reach for it, toss a grappling hook to
   far anchor rings, swing on ropes and let go to fly to the next peg, and rest on ledges to refill
   stamina. Each wall is generated route-first, so it can always be climbed with the hooks given.
   c.count = hooks per wall (default 3, 1-8). c.levels = walls (default 3, 1-5). c.seconds = optional limit.
   Optional: c.startAt = 0-based wall to start on (default 0); c.big = every wall 40% taller.
   World units: the wall area is 100 units wide, y grows upward (0 = the ground). Silent (house rule). */
(function(){
  "use strict";
  const K = AGM.kit;

  /* ---------- tuning ---------- */
  const CHUTE_AT = .18;   // how far into a fall his parachute opens
  const REACH = 20, HOOK_R = 38, CATCH = 6.5, MAGNET = 13, G = 70, MAX_AMP = 1.3;
  const WALL_L = 12, WALL_R = 88;

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIO = (t) => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const lp = (A, B, t) => ({ x:lerp(A.x, B.x, t), y:lerp(A.y, B.y, t) });
  const hash = (i, k) => { const x = Math.sin(i * 127.1 + (k || 0) * 311.7) * 43758.5453; return x - Math.floor(x); };
  function rng(seed){ let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function gray(hex){ const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, l = .3 * r + .59 * g + .11 * b, m = (x) => Math.round(l + (x - l) * .3); return "#" + ((1 << 24) + (m(r) << 16) + (m(g) << 8) + m(b)).toString(16).slice(1); }
  const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };

  /* ---------- level generator: route first, then decoys and shortcuts ----------
     Every route step is checked against the rules the climber plays by: plain steps stay inside REACH,
     hook steps sit between REACH and HOOK_R (at most hooks-1 of them, so one hook is spare), and rope
     steps place the landing peg on a simulated release arc from a swing the kid can pump up to. */
  function ropeFlight(ax, ay, L, dir){
    const A = 1.25, th = dir * .85, w = dir * Math.sqrt(2 * G / L * (Math.cos(.85) - Math.cos(A)));
    let x = ax + L * Math.sin(th), y = ay - L * Math.cos(th), vx = L * w * Math.cos(th), vy = L * w * Math.sin(th);
    for (let i = 0; i < 90; i++){ const dt = 1 / 60; vy -= G * dt; x += vx * dt; y += vy * dt; if (vy < -5) return { x, y }; }
    return null;
  }
  function genLevel(li, hooks, seed, tall){
    const r = rng(seed), top = Math.round((115 + li * 50) * (tall || 1)), holds = [], ropes = [];   // tall: c.big height factor
    const add = (o) => { o.crack = -1; o.gone = false; o.fall = 0; holds.push(o); return o; };
    function step(cur, dMin, dMax, spread){
      for (let i = 0; i < 30; i++){
        const d = lerp(dMin, dMax, r()), a = (r() * 2 - 1) * spread + (50 - cur.x) / 50 * .45;
        const x = clamp(cur.x + Math.sin(a) * d, 18, 82), dx = x - cur.x;
        if (Math.abs(dx) > d * .9) continue;
        const y = cur.y + Math.sqrt(d * d - dx * dx);
        if (holds.some((h) => dist(h.x, h.y, x, y) < 6)) continue;
        return { x, y };
      }
      return { x:cur.x, y:cur.y + dMin };
    }
    add({ kind:"ledge", x:50, y:5, w:30, route:true });
    let cur = { x:50, y:5 }, since = 0, limit = REACH * .85, prevMover = false, guard = 0;
    const nHook = Math.max(0, Math.min(hooks - 1, 1 + li)), nRope = li >= 2 ? 2 : 1, hookAt = [], ropeAt = [];
    for (let i = 0; i < nHook; i++) hookAt.push(top * (.3 + .45 * i / Math.max(1, nHook)));
    for (let i = 0; i < nRope; i++) ropeAt.push(top * (.18 + .4 * i / nRope));
    while (cur.y < top - REACH * .8 && guard++ < 300){
      // a gap only a grappling hook can cross
      if (hookAt.length && cur.y >= hookAt[0] && !prevMover){
        hookAt.shift();
        if (cur.y < top - HOOK_R){ const p = step(cur, REACH * 1.35, HOOK_R * .85, .5); add({ kind:"anchor", x:p.x, y:p.y, route:true }); cur = p; since++; limit = REACH * .85; continue; }
      }
      // a rope swing: the landing peg sits on the release arc
      if (ropeAt.length && cur.y >= ropeAt[0] && !prevMover){
        ropeAt.shift();
        if (cur.y < top - 32){
          const L = 15 + r() * 4, bx = clamp(cur.x + (r() * 2 - 1) * 5, 24, 76), by = cur.y + 4 + r() * 4;
          let done = false;
          for (const dir of (bx < 50 ? [1, -1] : [-1, 1])){
            const f = ropeFlight(bx, by + L, L, dir);
            if (!f || f.x < 16 || f.x > 84 || f.y > top - 8 || f.y < cur.y + 4) continue;
            ropes.push({ ax:bx, ay:by + L, len:L, ph:r() * 6 });
            add({ kind:"peg", x:f.x, y:f.y, route:true, gem:r() < .5 }); cur = { x:f.x, y:f.y }; done = true; break;
          }
          if (done){ since++; limit = REACH * .85; continue; }
        }
      }
      since++;
      if (since >= 5){   // a rest ledge every few moves
        const p = step(cur, REACH * .5, Math.min(limit, REACH * .8), .6);
        add({ kind:"ledge", x:p.x, y:p.y, w:16, route:true }); cur = p; since = 0; prevMover = false; limit = REACH * .85; continue;
      }
      const mover = li >= 2 && !prevMover && r() < .28, crumb = !mover && li >= 1 && r() < .22;
      const p = step(cur, REACH * .5, mover ? REACH * .55 : limit, .75);
      if (mover) add({ kind:"mover", x:p.x, y:p.y, bx:p.x, amp:Math.max(2, Math.min(6, p.x - 15, 85 - p.x)), ph:r() * 6, route:true });
      else add({ kind:crumb ? "crumbly" : "peg", x:p.x, y:p.y, route:true });
      cur = p; prevMover = mover; limit = mover ? REACH * .5 : REACH * .85;
    }
    add({ kind:"summit", x:50, y:top, w:76, route:true });
    // decoys, shortcuts and gems on hard-to-reach edge holds
    const n = Math.round(top / 8);
    for (let i = 0, tries = 0; i < n && tries < 500; tries++){
      let x = 18 + r() * 64; const y = 14 + r() * (top - 22), k = r();
      let kind = "peg", gem = false;
      if (k < .16){ gem = true; x = r() < .5 ? 16 + r() * 5 : 79 + r() * 5; }
      else if (k < .27) kind = "anchor";
      else if (k < .42 && li >= 1) kind = "crumbly";
      else if (k < .5 && li >= 2) kind = "mover";
      if (holds.some((h) => dist(h.x, h.y, x, y) < (h.kind === "ledge" ? 12 : 7.5))) continue;
      if (ropes.some((rp) => Math.abs(rp.ax - x) < 8 && y < rp.ay + 3 && y > rp.ay - rp.len - 5)) continue;
      const o = add({ kind, x, y, gem });
      if (kind === "mover"){ o.bx = x; o.amp = Math.max(2, Math.min(6, x - 15, 85 - x)); o.ph = r() * 6; }
      i++;
    }
    // power-ups: chalk (no tiring), star (double points), extra hook
    const pick = (list) => list.length ? list[Math.floor(r() * list.length)] : null;
    const routePegs = holds.filter((h) => h.route && h.kind === "peg" && !h.gem && h.y > 20 && h.y < top - 20);
    const sidePegs = holds.filter((h) => !h.route && h.kind === "peg" && !h.gem);
    const give = (h, pu) => { if (h && !h.pu) h.pu = pu; };
    give(pick(routePegs.filter((h) => h.y > top * .3)), "chalk");
    give(pick(sidePegs.filter((h) => !h.pu)), "star");
    if (li >= 1) give(pick(sidePegs.filter((h) => !h.pu)), "hook");
    if (li >= 2) give(pick(routePegs.filter((h) => !h.pu && h.y > top * .6)), "star");
    return { holds, ropes, top };
  }

  /* ---------- hold and rope positions ---------- */
  function holdPt(S, h){
    if (h.kind === "mover") return { x:h.bx + h.amp * Math.sin(S.tm * 1.5 + h.ph), y:h.y };
    return { x:h.x, y:h.y };
  }
  function ropeAng(S, rp){ return .06 * Math.sin(S.tm * 1.2 + rp.ph) + (S.f.wind ? .1 + .07 * Math.sin(S.tm * .7 + rp.ph) : 0); }
  function ropeEnd(S, rp, L){ const a = ropeAng(S, rp); L = L == null ? rp.len : L; return { x:rp.ax + L * Math.sin(a), y:rp.ay - L * Math.cos(a) }; }
  /** nearest grabbable point on the lower part of a rope */
  function ropeNear(S, rp, P){
    const a = ropeAng(S, rp), dx = Math.sin(a), dy = -Math.cos(a);
    const tt = clamp((P.x - rp.ax) * dx + (P.y - rp.ay) * dy, rp.len * .4, rp.len);
    const x = rp.ax + dx * tt, y = rp.ay + dy * tt;
    return { x, y, f:tt / rp.len, d:dist(P.x, P.y, x, y) };
  }

  /* ---------- per-world art colors ---------- */
  const ART = {
    space:     { rock:["#4B3B9E", "#241A5C"], rim:"#8E7BFF", hold:"#5CF2FF", deco:"#FF5CD6", rope:"#FFD23F" },
    sky:       { rock:["#E4F0FF", "#8DB4EC"], rim:"#FFFFFF", hold:"#FFC93C", deco:"#FF7AB6", rope:"#FF8FB1" },
    river:     { rock:["#E0925C", "#93462A"], rim:"#FFC58A", hold:"#7DFFEA", deco:"#3FB8AF", rope:"#FFE08A" },
    hills:     { rock:["#FF9EC0", "#9C6CF0"], rim:"#FFE45C", hold:"#FFFFFF", deco:"#5CF2FF", rope:"#FFE45C" },
    treehouse: { rock:["#8E5C34", "#4E2F16"], rim:"#C98A4B", hold:"#B6FF5C", deco:"#FFD23F", rope:"#5DBB4A" },
    pinwheel:  { rock:["#B3B3C8", "#6A6A84"], rim:"#EDEDF7", hold:"#FFF35C", deco:"#FF5C8A", rope:"#FFB347" },
  };
  /** the kit theme; the sky world's white neon would vanish on its pale cloud wall, so its glow is pink there */
  function themeFor(c){ const t = K.theme(c); if (c.world === "sky" && !c.plain) t.neon = "#FF4FA3"; return t; }
  function artFor(c){
    const a = Object.assign({}, ART[c.world] || ART.space);
    if (c.plain){ a.rock = a.rock.map(gray); ["rim", "hold", "deco", "rope"].forEach((k) => { a[k] = gray(a[k]); }); }
    return a;
  }

  /* ---------- the view: world units to canvas pixels ---------- */
  function makeView(W, H){
    const s = Math.min(W / 100, H / 62.5), V = { W, H, s, ox:(W - 100 * s) / 2, vh:H / s, cam:0 };
    V.sx = (x) => V.ox + x * V.s; V.sy = (y) => V.H - (y - V.cam) * V.s;
    return V;
  }
  /** calls fn(k, screenY) for props repeated every `sp` units on a parallax layer */
  function layer(V, par, sp, fn){
    const lo = V.cam * par - 20, hi = V.cam * par + V.vh + 20;
    for (let k = Math.floor(lo / sp); k <= Math.ceil(hi / sp); k++) fn(k, V.H - (k * sp - V.cam * par) * V.s);
  }

  /* ---------- background (sky + far parallax props, distinct per world) ---------- */
  function drawBack(ctx, V, S){
    const { W, H, s } = V, w = S.c.world, tm = S.tm;
    K.paintSky(ctx, W, H, S.c, tm * 1000);
    if (S.c.plain) return;
    ctx.save();
    if (w === "space"){
      layer(V, .12, 80, (k, y) => {
        const x = W * (.1 + .8 * hash(k, 1)), r = s * (4 + 5 * hash(k, 2)), col = ["#FF8FD8", "#FFD23F", "#7DFFEA", "#B48CFF"][Math.floor(hash(k, 3) * 4)];
        const g = ctx.createRadialGradient(x - r * .4, y - r * .4, r * .1, x, y, r); g.addColorStop(0, "#fff"); g.addColorStop(.25, col); g.addColorStop(1, "#2A0E5C");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        if (hash(k, 4) < .6){ ctx.strokeStyle = K.hexA(col, .7); ctx.lineWidth = s * .5; ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * .45, -.3, 0, 7); ctx.stroke(); }
      });
      layer(V, .3, 11, (k, y) => { const x = W * hash(k, 5), r = s * (.6 + hash(k, 6) * 1.2); ctx.fillStyle = "rgba(120,100,200,.45)"; ctx.beginPath(); ctx.ellipse(x, y, r * 1.3, r, hash(k, 7) * 3, 0, 7); ctx.fill(); });
    } else if (w === "sky"){
      layer(V, .25, 18, (k, y) => { const x = W * hash(k, 1); ctx.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 4; i++){ ctx.beginPath(); ctx.arc(x + (i - 1.5) * s * 3.2, y - (i % 2) * s * 1.6, s * (2.6 + (i % 2)), 0, 7); ctx.fill(); } });
      layer(V, .5, 26, (k, y) => {   // balloons drifting up slowly
        const x = W * (.04 + .92 * hash(k, 2)), by = y - ((tm * 3 + k * 7) % 26) * s * .3, col = ["#FF7AB6", "#FFD23F", "#5CF2FF", "#9B7BFF"][Math.floor(hash(k, 3) * 4)];
        ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = s * .15; ctx.beginPath(); ctx.moveTo(x, by + s * 2.2); ctx.lineTo(x + Math.sin(tm + k) * s * .5, by + s * 5); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, by, s * 1.7, s * 2.1, 0, 0, 7); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.ellipse(x - s * .6, by - s * .7, s * .4, s * .6, -.4, 0, 7); ctx.fill();
      });
    } else if (w === "river"){
      ["#0A3F55", "#125A6A"].forEach((col, j) => {   // far canyon walls on both sides
        const par = .2 + j * .15; ctx.fillStyle = col;
        [0, 1].forEach((side) => { ctx.beginPath(); ctx.moveTo(side ? W : 0, 0); for (let py = 0; py <= H + 10; py += 10){ const wy = (H - py) / s + V.cam * par, off = (6 + j * 5 + 3 * Math.sin(wy * .09 + side * 2) + 2 * Math.sin(wy * .23)) * s; ctx.lineTo(side ? W - off : off, py); } ctx.lineTo(side ? W : 0, H); ctx.closePath(); ctx.fill(); });
      });
    } else if (w === "hills"){
      const cy = H - (-10 - V.cam * .06) * s;   // a big soft rainbow arc
      ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CF2FF", "#B48CFF"].forEach((col, i) => { ctx.strokeStyle = K.hexA(col, .35); ctx.lineWidth = s * 2.2; ctx.beginPath(); ctx.arc(W * .5, cy, s * (70 - i * 2.2), Math.PI, 0); ctx.stroke(); });
      layer(V, .3, 1000, (k, y) => { if (k !== 0) return; ["#7A4FC9", "#9C6CF0"].forEach((col, j) => { ctx.fillStyle = col; for (let i = -1; i < 6; i++){ ctx.beginPath(); ctx.ellipse(W * (i * .22 + j * .11), y + s * (4 - j * 2), s * 16, s * (12 + j * 3), 0, Math.PI, 0); ctx.fill(); } }); });
    } else if (w === "treehouse"){
      [[.06, .35, "#0C2E20"], [.94, .3, "#0E3524"], [.2, .18, "#13402B"]].forEach(([fx, par, col]) => {
        const x = W * fx; ctx.fillStyle = col; ctx.fillRect(x - s * 3, 0, s * 6, H);
        layer(V, par, 24, (k, y) => { ctx.fillStyle = "#1B5A35"; ctx.beginPath(); ctx.ellipse(x + (hash(k, fx * 9) - .5) * s * 10, y, s * 6, s * 3.5, 0, 0, 7); ctx.fill(); });
      });
      layer(V, .6, 9, (k, y) => { const x = W * hash(k, 3) + Math.sin(tm + k) * s; ctx.fillStyle = "rgba(220,255,140," + (.3 + .4 * Math.sin(tm * 2 + k) ** 2) + ")"; ctx.beginPath(); ctx.arc(x, y, s * .35, 0, 7); ctx.fill(); });
    } else if (w === "pinwheel"){
      ctx.fillStyle = "rgba(255,240,170,.85)"; ctx.beginPath(); ctx.arc(W * .84, H * .22 + V.cam * s * .05, s * 6, 0, 7); ctx.fill();
      layer(V, .2, 1000, (k, y) => { if (k !== 0) return; ctx.fillStyle = "#3E9E78"; for (let i = -1; i < 6; i++){ ctx.beginPath(); ctx.ellipse(W * i * .24, y + s * 3, s * 18, s * 10, 0, Math.PI, 0); ctx.fill(); }
        for (let i = 0; i < 5; i++){ const x = W * (.08 + i * .21), py = y - s * 4; ctx.strokeStyle = "#fff"; ctx.lineWidth = s * .3; ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py + s * 5); ctx.stroke(); pinwheel(ctx, x, py, s * 1.6, tm * 1.6 + i); } });
    }
    ctx.restore();
  }
  function pinwheel(ctx, x, y, r, a){
    const cols = ["#FF5C8A", "#FFF35C", "#5CF2FF", "#9B7BFF"];
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    for (let i = 0; i < 4; i++){ ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, -r * .2); ctx.quadraticCurveTo(r * .9, r * .8, 0, 0); ctx.fill(); ctx.rotate(Math.PI / 2); }
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * .16, 0, 7); ctx.fill(); ctx.restore();
  }

  /* ---------- ground below the wall ---------- */
  function drawGround(ctx, V, S){
    const { W, H, s } = V, y0 = V.sy(0), w = S.c.world, tm = S.tm, th = S.th;
    if (y0 > H + 4) return;
    ctx.save();
    if (S.c.plain){ ctx.fillStyle = th.ground; ctx.fillRect(0, y0, W, H - y0); ctx.restore(); return; }
    if (w === "river"){
      const g = ctx.createLinearGradient(0, y0, 0, H); g.addColorStop(0, "#2AA7C9"); g.addColorStop(1, "#0E4D6E"); ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);
      ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = s * .3;
      for (let j = 0; j < 4; j++){ ctx.beginPath(); for (let x = 0; x <= W; x += 8){ const yy = y0 + s * (1.2 + j * 2.2) + Math.sin(x / (s * 4) + tm * 2 + j) * s * .4; x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); } ctx.stroke(); }
    } else if (w === "sky"){
      ctx.fillStyle = "#FFFFFF"; for (let i = 0; i < 14; i++){ ctx.beginPath(); ctx.arc(W * i / 13, y0 + s * (2 + (i % 3)), s * (5 + (i % 2) * 2), 0, 7); ctx.fill(); }
      ctx.fillRect(0, y0 + s * 4, W, H);
    } else if (w === "space"){
      ctx.fillStyle = "#1E1550"; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += s * 4) ctx.lineTo(x, y0 + s * (1 + Math.sin(x / s * .3) * 1.2)); ctx.lineTo(W, H); ctx.fill();
      for (let i = 0; i < 9; i++){ const x = W * hash(i, 9); crystal(ctx, x, y0 + s * 1.2, s * (1.5 + hash(i, 8) * 2), i % 2 ? "#5CF2FF" : "#FF5CD6"); }
    } else {
      const col = { hills:"#7BD15C", treehouse:"#2E6B2F", pinwheel:"#5CC46B" }[w] || th.ground;
      ctx.fillStyle = col; ctx.fillRect(0, y0, W, H - y0);
      ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(0, y0, W, s * .8);
      for (let i = 0; i < 26; i++){
        const x = W * hash(i, 4), yy = y0 + s * (1.5 + hash(i, 5) * 5);
        if (w === "treehouse"){ ctx.fillStyle = "#E8DCC8"; ctx.fillRect(x - s * .2, yy - s * .9, s * .4, s * .9); ctx.fillStyle = i % 2 ? "#FF6B6B" : "#FFB347"; ctx.beginPath(); ctx.arc(x, yy - s * .9, s * .8, Math.PI, 0); ctx.fill(); }
        else { ctx.fillStyle = ["#FF6B6B", "#FFE45C", "#5CF2FF", "#FF8FD8", "#B48CFF"][i % 5]; ctx.beginPath(); ctx.arc(x, yy, s * .45, 0, 7); ctx.fill(); }
      }
      if (w === "pinwheel") for (let i = 0; i < 4; i++){ const x = W * (.07 + i * .29), yy = y0 + s * 2; ctx.strokeStyle = "#fff"; ctx.lineWidth = s * .35; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x, yy - s * 6); ctx.stroke(); pinwheel(ctx, x, yy - s * 6, s * 2.2, tm * 2 + i); }
    }
    ctx.restore();
  }
  function crystal(ctx, x, y, r, col){
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x + r * .6, y - r * .3); ctx.lineTo(x + r * .4, y + r * .5); ctx.lineTo(x - r * .4, y + r * .5); ctx.lineTo(x - r * .6, y - r * .3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x + r * .2, y - r * .2); ctx.lineTo(x - r * .3, y - r * .3); ctx.closePath(); ctx.fill();
  }

  /* ---------- the climbing wall (shape, texture and edge props per world) ---------- */
  const edgeOff = (y, side) => 2 * Math.sin(y * .13 + side * 3) + 1.2 * Math.sin(y * .41 + side * 1.7);
  function wallPath(ctx, V, y0, y1){
    ctx.beginPath();
    for (let y = y0; y < y1; y += 2) ctx.lineTo(V.sx(WALL_L + edgeOff(y, 0)), V.sy(y));
    ctx.lineTo(V.sx(WALL_L + edgeOff(y1, 0)), V.sy(y1)); ctx.lineTo(V.sx(WALL_R - edgeOff(y1, 1)), V.sy(y1));
    for (let y = Math.floor(y1 / 2) * 2; y >= y0; y -= 2) ctx.lineTo(V.sx(WALL_R - edgeOff(y, 1)), V.sy(y));
    ctx.closePath();
  }
  /** wavy horizontal bands (river strata, rainbow stripes) */
  function bands(ctx, V, y0, y1, sp, cols, alpha){
    ctx.globalAlpha = alpha;
    for (let k = Math.floor(y0 / sp); k <= Math.ceil(y1 / sp); k++){
      const yb = (x, kk) => kk * sp + 1.3 * Math.sin(x * .09 + kk * 1.7);
      ctx.fillStyle = cols[((k % cols.length) + cols.length) % cols.length]; ctx.beginPath();
      for (let x = 0; x <= 100; x += 5) ctx.lineTo(V.sx(x), V.sy(yb(x, k)));
      for (let x = 100; x >= 0; x -= 5) ctx.lineTo(V.sx(x), V.sy(yb(x, k + 1)));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawWall(ctx, V, S){
    const { s } = V, A = S.art, w = S.c.world, plain = S.c.plain, tm = S.tm;
    const y0 = Math.max(-4, V.cam - 4), y1 = Math.min(S.top, V.cam + V.vh + 4);
    if (y1 <= y0) return;
    ctx.save();
    if (!plain && w === "river"){   // waterfalls on both sides of the canyon wall
      [5, 95].forEach((x, j) => {
        const X = V.sx(x), top = V.sy(Math.min(S.top * .85, y1)), bot = V.sy(-2), wd = s * 4.5;
        const g = ctx.createLinearGradient(X - wd / 2, 0, X + wd / 2, 0); g.addColorStop(0, "rgba(125,255,234,.15)"); g.addColorStop(.5, "rgba(220,255,250,.75)"); g.addColorStop(1, "rgba(125,255,234,.15)");
        ctx.fillStyle = g; ctx.fillRect(X - wd / 2, top, wd, bot - top);
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = s * .25;
        for (let i = 0; i < 26; i++){ const yy = top + ((tm * 90 * s * .4 + i * 37 * s + j * 50) % Math.max(1, bot - top)); const xx = X + (hash(i, j) - .5) * wd * .8; ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, yy + s * 2.5); ctx.stroke(); }
        ctx.fillStyle = "rgba(255,255,255,.6)"; for (let i = 0; i < 5; i++){ ctx.beginPath(); ctx.arc(X + (i - 2) * s * 1.3, bot - s * .4 + Math.sin(tm * 4 + i) * s * .3, s * 1.1, 0, 7); ctx.fill(); }
      });
    }
    if (!plain && w === "treehouse"){   // side branches with swaying leaf clusters
      for (let k = Math.floor(y0 / 30); k <= Math.ceil(y1 / 30); k++){
        if (k < 1 || k * 30 > S.top - 6) continue;
        const side = k % 2, y = k * 30 + 8 * hash(k, 2), ex = side ? WALL_R - 1 : WALL_L + 1, tx = side ? 99 : 1, sway = Math.sin(tm * 1.2 + k) * .8;
        ctx.strokeStyle = A.rock[1]; ctx.lineWidth = s * 2.2; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(V.sx(ex), V.sy(y)); ctx.quadraticCurveTo(V.sx((ex + tx) / 2), V.sy(y + 3), V.sx(tx), V.sy(y + 5 + sway)); ctx.stroke();
        ctx.fillStyle = "#3E9B5A"; for (let i = 0; i < 4; i++){ ctx.beginPath(); ctx.ellipse(V.sx(tx + (side ? -2 : 2) * i * .7), V.sy(y + 6 + sway + i % 2 * 2), s * 3.2, s * 2.2, 0, 0, 7); ctx.fill(); }
      }
    }
    // the wall body
    wallPath(ctx, V, y0, y1);
    const g = ctx.createLinearGradient(V.sx(WALL_L), 0, V.sx(WALL_R), 0);
    g.addColorStop(0, A.rock[1]); g.addColorStop(.45, A.rock[0]); g.addColorStop(1, A.rock[1]);
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    if (!plain){
      if (w === "space"){   // craters and tiny crystals
        for (let k = Math.floor(y0 / 8); k <= Math.ceil(y1 / 8); k++) for (let i = 0; i < 2; i++){
          const x = 18 + 64 * hash(k, i + 1), y = k * 8 + 8 * hash(k, i + 3), r = (1.2 + 2.6 * hash(k, i + 5)) * s;
          ctx.fillStyle = "rgba(18,8,60,.45)"; ctx.beginPath(); ctx.arc(V.sx(x), V.sy(y), r, 0, 7); ctx.fill();
          ctx.strokeStyle = "rgba(190,170,255,.35)"; ctx.lineWidth = s * .35; ctx.beginPath(); ctx.arc(V.sx(x), V.sy(y), r, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
          if (hash(k, i + 7) < .25) crystal(ctx, V.sx(x + 5), V.sy(y + 2), s * .9, i ? "#5CF2FF" : "#FF5CD6");
        }
      } else if (w === "sky"){
        for (let k = Math.floor(y0 / 10); k <= Math.ceil(y1 / 10); k++){ ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.ellipse(V.sx(20 + 60 * hash(k, 1)), V.sy(k * 10), s * 7, s * 2.4, 0, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(120,160,230,.18)"; ctx.beginPath(); ctx.ellipse(V.sx(25 + 50 * hash(k, 2)), V.sy(k * 10 + 5), s * 6, s * 1.6, 0, 0, 7); ctx.fill(); }
      } else if (w === "river"){
        bands(ctx, V, y0, y1, 6, ["#E9A46C", "#C9693F", "#F2BE86", "#B5582F", "#D88452"], .75);
      } else if (w === "hills"){
        bands(ctx, V, y0, y1, 8, ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CC8FF", "#B48CFF"], .62);
      } else if (w === "treehouse"){
        ctx.strokeStyle = "rgba(40,20,5,.45)"; ctx.lineWidth = s * .55;
        for (let x = 18; x <= 82; x += 7){ ctx.beginPath(); for (let y = y0; y <= y1; y += 3) ctx.lineTo(V.sx(x + 1.4 * Math.sin(y * .12 + x)), V.sy(y)); ctx.stroke(); }
        for (let k = Math.floor(y0 / 22); k <= Math.ceil(y1 / 22); k++){ const x = V.sx(22 + 56 * hash(k, 4)), y = V.sy(k * 22); ctx.strokeStyle = "rgba(40,20,5,.5)"; ctx.lineWidth = s * .6; ctx.beginPath(); ctx.ellipse(x, y, s * 2.2, s * 1.4, 0, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y, s * 1, s * .6, 0, 0, 7); ctx.stroke(); }
      } else if (w === "pinwheel"){
        ctx.strokeStyle = "rgba(60,60,85,.55)"; ctx.lineWidth = s * .35;
        for (let k = Math.floor(y0 / 4); k <= Math.ceil(y1 / 4); k++){
          const y = V.sy(k * 4); ctx.beginPath(); ctx.moveTo(V.sx(0), y); ctx.lineTo(V.sx(100), y); ctx.stroke();
          for (let x = (k % 2) * 5; x <= 100; x += 10){ ctx.beginPath(); ctx.moveTo(V.sx(x), y); ctx.lineTo(V.sx(x), V.sy(k * 4 + 4)); ctx.stroke(); if (hash(k, x) < .18){ ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fillRect(V.sx(x), V.sy(k * 4 + 4), s * 10, s * 4); } }
        }
        for (let k = Math.max(1, Math.floor(y0 / 34)); k <= Math.ceil(y1 / 34); k++){ if (k * 34 > S.top - 8) continue; const x = V.sx(k % 2 ? 30 : 70), y = V.sy(k * 34); ctx.fillStyle = "#3A3550"; ctx.beginPath(); ctx.moveTo(x - s * 2, y); ctx.lineTo(x - s * 2, y - s * 4); ctx.arc(x, y - s * 4, s * 2, Math.PI, 0); ctx.lineTo(x + s * 2, y); ctx.fill(); }
      }
    } else {
      ctx.fillStyle = "rgba(255,255,255,.06)"; for (let k = Math.floor(y0 / 12); k <= Math.ceil(y1 / 12); k++) ctx.fillRect(V.sx(14), V.sy(k * 12), s * 72, s * .4);
    }
    ctx.restore();
    // neon rim
    ctx.lineJoin = "round"; ctx.strokeStyle = A.rim; ctx.lineWidth = s * .45;
    if (S.f.glow){ ctx.shadowColor = S.th.neon; ctx.shadowBlur = s * 2; }
    wallPath(ctx, V, y0, y1); ctx.stroke(); ctx.shadowBlur = 0;
    if (!plain && w === "pinwheel"){   // pinwheels on poles sticking out of the tower, turning in the breeze
      for (let k = Math.max(1, Math.floor(y0 / 26)); k <= Math.ceil(y1 / 26); k++){
        const y = k * 26 + 6, side = k % 2; if (y > S.top - 6) continue;
        const ex = side ? WALL_R - edgeOff(y, 1) : WALL_L + edgeOff(y, 0), tx = side ? 97 : 3;
        ctx.strokeStyle = "#F4F4FA"; ctx.lineWidth = s * .45; ctx.beginPath(); ctx.moveTo(V.sx(ex), V.sy(y)); ctx.lineTo(V.sx(tx), V.sy(y + 4)); ctx.stroke();
        pinwheel(ctx, V.sx(tx), V.sy(y + 4), s * 2.6, tm * (S.f.wind ? 3 : 1.8) + k);
      }
    }
    if (!plain && w === "sky"){   // puffy cloud edges
      ctx.fillStyle = "#FFFFFF";
      for (let k = Math.floor(y0 / 5); k <= Math.ceil(y1 / 5); k++){ const y = k * 5; if (y > S.top) continue; [0, 1].forEach((side) => { const x = side ? WALL_R - edgeOff(y, 1) : WALL_L + edgeOff(y, 0); ctx.beginPath(); ctx.arc(V.sx(x), V.sy(y), s * (2.2 + hash(k, side) * 1.4), 0, 7); ctx.fill(); }); }
    }
    ctx.restore();
  }

  /* ---------- the summit: a cap on the wall and the flag ---------- */
  function flagPos(S){ return { x:70, y:S.top }; }
  function drawSummit(ctx, V, S){
    const { s } = V, y = V.sy(S.top), w = S.c.world, tm = S.tm, plain = S.c.plain;
    if (y < -s * 30 || y > V.H + s * 6) return;
    const L = V.sx(WALL_L + edgeOff(S.top, 0)) - s, R = V.sx(WALL_R - edgeOff(S.top, 1)) + s;
    ctx.save();
    if (plain){ ctx.fillStyle = S.th.ground; rr(ctx, L, y - s * 1.2, R - L, s * 2.4, s); ctx.fill(); }
    else if (w === "pinwheel"){ ctx.fillStyle = "#8E8EA8"; ctx.fillRect(L, y - s * 1.2, R - L, s * 2.4); for (let x = L; x < R - s * 3; x += s * 7) ctx.fillRect(x, y - s * 4.2, s * 4, s * 3.2); }
    else if (w === "treehouse"){ ctx.fillStyle = "#2F7A3E"; for (let i = 0; i < 9; i++){ ctx.beginPath(); ctx.ellipse(lerp(L, R, i / 8), y - s * (1 + (i % 2) * 2.5) + Math.sin(tm + i) * s * .3, s * 7, s * 4.5, 0, 0, 7); ctx.fill(); } ctx.fillStyle = "#C98A4B"; rr(ctx, L + s * 6, y - s * 1.5, R - L - s * 12, s * 2.2, s * .6); ctx.fill(); }
    else if (w === "sky"){ ctx.fillStyle = "#fff"; for (let i = 0; i < 9; i++){ ctx.beginPath(); ctx.arc(lerp(L, R, i / 8), y - s * (i % 2), s * 3.2, 0, 7); ctx.fill(); } }
    else if (w === "space"){ ctx.fillStyle = "#6B58D6"; rr(ctx, L, y - s * 1.2, R - L, s * 2.4, s); ctx.fill(); for (let i = 0; i < 7; i++) crystal(ctx, lerp(L + s * 3, R - s * 3, i / 6), y - s * 1.2, s * (1 + hash(i, 3)), i % 2 ? "#5CF2FF" : "#FF5CD6"); }
    else if (w === "hills"){ ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CC8FF"].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(L, y - s * (2 - i * .6), R - L, s * .6); }); }
    else { ctx.fillStyle = "#4FA84A"; rr(ctx, L, y - s * 1.4, R - L, s * 2.6, s); ctx.fill(); for (let i = 0; i < 14; i++){ ctx.strokeStyle = "#7BD15C"; ctx.lineWidth = s * .3; const x = lerp(L, R, i / 13); ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * .5, y - s * 2.6); ctx.stroke(); } }
    // flag pole and a waving flag
    const F = flagPos(S), fx = V.sx(F.x), base = V.sy(F.y), topY = base - s * 13;
    ctx.strokeStyle = "#E8EEF8"; ctx.lineWidth = s * .55; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(fx, base); ctx.lineTo(fx, topY); ctx.stroke();
    ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.arc(fx, topY, s * .7, 0, 7); ctx.fill();
    ctx.fillStyle = S.th.accent; if (S.f.glow){ ctx.shadowColor = S.th.accent; ctx.shadowBlur = s * 2; }
    ctx.beginPath(); ctx.moveTo(fx, topY + s * .6);
    for (let i = 0; i <= 8; i++){ const u = i / 8; ctx.lineTo(fx + u * s * 8, topY + s * .6 + u * s * 1.2 + Math.sin(tm * 4 - u * 4) * s * .6 * u); }
    for (let i = 8; i >= 0; i--){ const u = i / 8; ctx.lineTo(fx + u * s * 8, topY + s * 5.4 - u * s * 1.2 + Math.sin(tm * 4 - u * 4) * s * .6 * u); }
    ctx.fill(); ctx.shadowBlur = 0;
    star(ctx, fx + s * 3.6, topY + s * 3.1 + Math.sin(tm * 4 - 1.8) * s * .25, s * 1.2, "#FFFFFF");
    ctx.restore();
  }
  function star(ctx, x, y, r, col){
    ctx.fillStyle = col; ctx.beginPath();
    for (let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
    ctx.closePath(); ctx.fill();
  }

  /* ---------- holds, pickups and ropes ---------- */
  const PU = { chalk:{ col:"#FFFFFF", name:"Chalk up!", sub:"no tiring" }, star:{ col:"#FFD23F", name:"Double points!" }, hook:{ col:"#5CF2FF", name:"+1 hook" } };
  function puIcon(ctx, kind, x, y, r){
    if (kind === "star") return star(ctx, x, y, r, "#FFD23F");
    if (kind === "chalk"){ ctx.fillStyle = "#7A5CFF"; rr(ctx, x - r * .6, y - r * .3, r * 1.2, r * 1.1, r * .3); ctx.fill(); ctx.fillStyle = "#fff"; for (let i = 0; i < 3; i++){ ctx.beginPath(); ctx.arc(x + (i - 1) * r * .4, y - r * .45 - (i % 2) * r * .25, r * .32, 0, 7); ctx.fill(); } return; }
    if (kind === "hook") return hookIcon(ctx, x, y, r, "#E8EEF8");
    // gem
    ctx.fillStyle = "#FF5CD6"; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * .8, y - r * .2); ctx.lineTo(x, y + r); ctx.lineTo(x - r * .8, y - r * .2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * .3, y - r * .2); ctx.lineTo(x - r * .3, y - r * .2); ctx.closePath(); ctx.fill();
  }
  function hookIcon(ctx, x, y, r, col){
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = r * .28; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r * .5); ctx.stroke();
    [-1, 0, 1].forEach((d) => { ctx.beginPath(); ctx.moveTo(x, y + r * .5); ctx.quadraticCurveTo(x + d * r * .9, y + r * .7, x + d * r * .8 + (d ? 0 : 0), y - (d ? r * .05 : -r * .9)); ctx.stroke(); });
    ctx.beginPath(); ctx.arc(x, y - r * 1.15, r * .22, 0, 7); ctx.stroke(); ctx.restore();
  }
  function drawHold(ctx, V, S, h, mark, sel){
    const { s } = V, q = holdPt(S, h), tm = S.tm, w = S.c.world, A = S.art;
    let X = V.sx(q.x), Y = V.sy(q.y);
    const r = s * 1.7, pulse = .55 + .45 * Math.sin(tm * 4 + h.x);
    if (h.kind === "summit") return;
    ctx.save();
    if (h.gone){   // a crumbly peg that broke: pieces drift down and fade, then it grows back
      if (h.fall < 1.2){ ctx.globalAlpha = 1 - h.fall / 1.2; ctx.fillStyle = "#C9A27A"; for (let i = 0; i < 4; i++){ ctx.beginPath(); ctx.arc(X + (i - 1.5) * r * .6, Y + h.fall * h.fall * s * 30 + i * s * .6, r * .35, 0, 7); ctx.fill(); } }
      ctx.restore(); return;
    }
    if (h.kind === "crumbly" && h.crack >= 0) X += Math.sin(tm * 40) * s * .15 * h.crack;
    if (h.kind === "mover"){ ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = s * .5; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(V.sx(h.bx - h.amp), Y); ctx.lineTo(V.sx(h.bx + h.amp), Y); ctx.stroke(); }
    // reach / hook glow
    if (mark === "reach" || mark === "rope"){ ctx.globalAlpha = .55 + .45 * pulse; K.neon(ctx, () => { ctx.beginPath(); if (h.kind === "ledge") rr(ctx, V.sx(q.x - h.w / 2) - s * .8, Y - s * 1.6, h.w * s + s * 1.6, s * 3.4, s * 1.2); else ctx.arc(X, Y, r * 1.7, 0, 7); }, S.th.neon, s * .35); ctx.globalAlpha = 1; }
    if (mark === "hook"){ ctx.save(); ctx.setLineDash([s * .9, s * .7]); ctx.lineDashOffset = -tm * s * 3; ctx.globalAlpha = .6 + .4 * pulse; K.neon(ctx, () => { ctx.beginPath(); ctx.arc(X, Y, r * 2.1, 0, 7); }, S.th.neon2, s * .35); ctx.restore(); }
    if (sel){ ctx.strokeStyle = S.th.accent; ctx.lineWidth = s * .5; ctx.setLineDash([s * 1.2, s * .8]); ctx.lineDashOffset = tm * s * 4; ctx.beginPath(); ctx.arc(X, Y, r * 2.6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    const lit = !!mark;
    if (S.f.glow && lit){ ctx.shadowColor = S.th.neon; ctx.shadowBlur = s * 2; }
    if (h.kind === "ledge"){
      const L = V.sx(q.x - h.w / 2);
      ctx.fillStyle = S.c.plain ? S.th.ground : ({ space:"#6B58D6", sky:"#FFFFFF", river:"#4FA84A", hills:"#7BD15C", treehouse:"#C98A4B", pinwheel:"#8E8EA8" })[w] || S.th.ground;
      rr(ctx, L, Y - s * .3, h.w * s, s * 2, s * .8); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(0,0,0,.18)"; rr(ctx, L, Y + s * 1, h.w * s, s * .7, s * .3); ctx.fill();
      ctx.strokeStyle = lit ? S.th.neon : "rgba(255,255,255,.5)"; ctx.lineWidth = s * .3; rr(ctx, L, Y - s * .3, h.w * s, s * 2, s * .8); ctx.stroke();
    } else if (h.kind === "anchor"){
      ctx.strokeStyle = "#D8E2F0"; ctx.lineWidth = s * .7; ctx.beginPath(); ctx.arc(X, Y, r * .95, 0, 7); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = S.th.neon2; ctx.lineWidth = s * .25; ctx.beginPath(); ctx.arc(X, Y, r * .95, 0, 7); ctx.stroke();
      ctx.fillStyle = "#8A93A8"; ctx.beginPath(); ctx.arc(X, Y - r * .95, r * .35, 0, 7); ctx.fill();
    } else {
      const crumb = h.kind === "crumbly";
      if (crumb){ ctx.fillStyle = "#D9B48A"; ctx.beginPath(); ctx.ellipse(X, Y, r * 1.1, r * .85, 0, 0, 7); ctx.fill(); }
      else if (w === "space" && !S.c.plain){ crystal(ctx, X, Y + r * .4, r * .9, A.hold); }
      else if (w === "sky" && !S.c.plain){ ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(X - r * .6, Y + r * .3, r * .6, 0, 7); ctx.arc(X + r * .6, Y + r * .3, r * .6, 0, 7); ctx.fill(); ctx.fillStyle = A.hold; ctx.beginPath(); ctx.arc(X, Y, r * .75, 0, 7); ctx.fill(); }
      else if (w === "river" && !S.c.plain){ ctx.fillStyle = "#6E8F92"; ctx.beginPath(); ctx.ellipse(X, Y, r * 1.05, r * .8, .2, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.ellipse(X - r * .3, Y - r * .3, r * .4, r * .22, .2, 0, 7); ctx.fill(); }
      else if (w === "hills" && !S.c.plain){ ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(X, Y, r * .9, 0, 7); ctx.fill(); ctx.save(); ctx.clip(); ctx.strokeStyle = "#FF5C8A"; ctx.lineWidth = r * .35; for (let i = -2; i <= 2; i++){ ctx.beginPath(); ctx.moveTo(X + i * r * .7 - r, Y + r); ctx.lineTo(X + i * r * .7 + r, Y - r); ctx.stroke(); } ctx.restore(); }
      else if (w === "treehouse" && !S.c.plain){ ctx.fillStyle = "#E8B878"; rr(ctx, X - r * 1.1, Y - r * .45, r * 2.2, r * .9, r * .45); ctx.fill(); ctx.strokeStyle = "#4A2A10"; ctx.lineWidth = s * .25; ctx.stroke(); ctx.fillStyle = "#C98A4B"; ctx.beginPath(); ctx.ellipse(X - r * .8, Y, r * .25, r * .35, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#7BD15C"; ctx.beginPath(); ctx.ellipse(X + r * 1.1, Y - r * .5, r * .55, r * .3, -.5, 0, 7); ctx.fill(); }
      else { ctx.fillStyle = S.c.plain ? A.hold : "#3A3550"; ctx.beginPath(); ctx.arc(X, Y, r * .85, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.beginPath(); ctx.arc(X - r * .25, Y - r * .25, r * .3, 0, 7); ctx.fill(); }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = lit ? S.th.neon : "rgba(255,255,255,.45)"; ctx.lineWidth = s * .28; ctx.beginPath(); ctx.arc(X, Y, r * 1.05, 0, 7); ctx.stroke();
      if (crumb){ ctx.strokeStyle = "#6B4A2A"; ctx.lineWidth = s * .25; const n = 1 + Math.floor(Math.max(0, h.crack) * 2.5); for (let i = 0; i < n; i++){ const a = i * 2.1 + .4; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(a) * r * .6, Y + Math.sin(a) * r * .6); ctx.lineTo(X + Math.cos(a + .4) * r * 1.05, Y + Math.sin(a + .4) * r * 1.05); ctx.stroke(); } }
    }
    // bonus gem or power-up floating above the hold
    if ((h.gem || h.pu) && !h.got){
      const fy = Y - s * 3.6 + Math.sin(tm * 2.5 + h.y) * s * .4, col = h.pu ? PU[h.pu].col : "#FF5CD6";
      const g = ctx.createRadialGradient(X, fy, 0, X, fy, s * 2.6); g.addColorStop(0, K.hexA(col, .45 * pulse + .2)); g.addColorStop(1, K.hexA(col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, fy, s * 2.6, 0, 7); ctx.fill();
      if (h.pu){ ctx.fillStyle = "rgba(10,6,30,.6)"; ctx.beginPath(); ctx.arc(X, fy, s * 1.5, 0, 7); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = s * .25; ctx.stroke(); }
      puIcon(ctx, h.pu || "gem", X, fy, s * (h.pu ? 1 : 1.2));
    }
    ctx.restore();
  }
  function drawRope(ctx, V, S, rp, mark){
    const { s } = V, vine = S.c.world === "treehouse" && !S.c.plain, A = { x:V.sx(rp.ax), y:V.sy(rp.ay) };
    let pts;
    const held = S.swing && S.swing.rp === rp;
    if (held){ const sw = S.swing, P = S.p; pts = [A, { x:V.sx(P.x), y:V.sy(P.y) }, { x:V.sx(P.x + Math.sin(sw.th) * (rp.len - sw.L)), y:V.sy(P.y - Math.cos(sw.th) * (rp.len - sw.L)) }]; }
    else { const E = ropeEnd(S, rp), a = ropeAng(S, rp); pts = [A, { x:V.sx(rp.ax + Math.sin(a * .5) * rp.len * .5), y:V.sy(rp.ay - rp.len * .5) }, { x:V.sx(E.x), y:V.sy(E.y) }]; }
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (mark){ ctx.globalAlpha = .7; K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y); }, S.th.neon, s * .9); ctx.globalAlpha = 1; }
    ctx.strokeStyle = S.art.rope; ctx.lineWidth = s * (vine ? .8 : .55);
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); if (held){ ctx.lineTo(pts[1].x, pts[1].y); ctx.lineTo(pts[2].x, pts[2].y); } else ctx.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y); ctx.stroke();
    if (vine){ ctx.fillStyle = "#7BD15C"; for (let i = 1; i < 6; i++){ const u = i / 6, x = lerp(lerp(pts[0].x, pts[1].x, u), lerp(pts[1].x, pts[2].x, u), u), y = lerp(lerp(pts[0].y, pts[1].y, u), lerp(pts[1].y, pts[2].y, u), u); ctx.beginPath(); ctx.ellipse(x + (i % 2 ? s : -s) * .6, y, s * .8, s * .4, i % 2 ? .5 : -.5, 0, 7); ctx.fill(); } }
    else { ctx.fillStyle = S.art.rope; ctx.beginPath(); ctx.arc(pts[2].x, pts[2].y, s * .65, 0, 7); ctx.fill(); }
    if (mark && (S.sel === rp || S.hover === rp)){ ctx.strokeStyle = S.th.accent; ctx.lineWidth = s * .5; ctx.setLineDash([s * 1.2, s * .8]); ctx.lineDashOffset = S.tm * s * 4; ctx.beginPath(); ctx.arc(pts[2].x, pts[2].y, s * 3.2, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = "#8A93A8"; ctx.beginPath(); ctx.arc(A.x, A.y, s * .8, 0, 7); ctx.fill(); ctx.strokeStyle = "#D8E2F0"; ctx.lineWidth = s * .25; ctx.stroke();
    ctx.restore();
  }

  /* ---------- the climber: an original kid climber (helmet, backpack, harness, chalk bag) ----------
     pose() places hands, shoulders, hips and feet in world units for each move; drawClimber() draws
     the limbs with two-bone bends so reaching, hanging, swinging and tossing all animate smoothly. */
  const SKIN = "#B9794F", HAIR = "#3B2416", SHIRT = "#2EC4B6", PANTS = "#3D4C8C", SHOE = "#2B2B3A", HELMET = "#FF6B3D", PACK = "#FFC93C", HARNESS = "#FF4F9A", CHALK = "#7A5CFF";
  /** where the tossed hook is right now (an arc from the hand to the anchor ring) */
  function hookPos(S){
    const A = S.from, B = S.target ? holdPt(S, S.target) : S.hookTo, k = easeOut(clamp(S.t, 0, 1)), C = { x:(A.x + B.x) / 2, y:Math.max(A.y, B.y) + 8 };
    return { x:lerp(lerp(A.x, C.x, k), lerp(C.x, B.x, k), k), y:lerp(lerp(A.y, C.y, k), lerp(C.y, B.y, k), k) };
  }
  function pose(S){
    const U = S.sz * 1.15, P = S.p, t = S.tm, m = S.mode;
    const dn = (a, L) => ({ x:Math.sin(a) * L, y:-Math.cos(a) * L }), add = (A, v) => ({ x:A.x + v.x, y:A.y + v.y });
    let h1 = null, h2 = null, M = P, ang = (S.f.wind ? Math.sin(t * 1.1) * .1 : 0) + .05 * Math.sin(t * 1.4), legAng = 0, kick = .18 * Math.sin(t * 2.1);
    if (S.at && (S.at.kind === "ledge" || S.at.kind === "summit") && (m === "hang" || m === "summit" || m === "finale" || m === "miss")){
      const cheer = m !== "hang", hip = { x:P.x, y:P.y + 3.9 * U }, sh = { x:P.x, y:hip.y + 3.4 * U }, wave = Math.sin(t * 5) * .5 * U;
      return { sh, hip, f1:{ x:P.x - .9 * U, y:P.y }, f2:{ x:P.x + .9 * U, y:P.y },
        h1:cheer ? { x:sh.x - 2 * U, y:sh.y + 3 * U + wave } : { x:sh.x - 1.6 * U, y:sh.y - 3 * U },
        h2:cheer ? { x:sh.x + 2 * U, y:sh.y + 3 * U - wave } : { x:sh.x + 1.6 * U, y:sh.y - 3 * U } };
    }
    if (m === "reach"){
      const k = Math.min(1, S.t);
      h1 = lp(S.from, S.tgt, easeOut(Math.min(1, k * 1.8))); h2 = lp(S.from, S.tgt, easeIO(clamp((k - .35) / .65, 0, 1)));
      M = lp(h1, h2, .5); ang = clamp((S.tgt.x - S.from.x) * .015, -.3, .3); kick = .5 * Math.sin(k * Math.PI);
    } else if (m === "pull"){
      const B = holdPt(S, S.target), d = Math.hypot(P.x - B.x, P.y - B.y) || 1; ang = clamp(Math.atan2((P.x - B.x) / d, -(P.y - B.y) / d), -.8, .8); kick = .4;
    } else if (m === "swing"){ ang = S.swing.th; legAng = -S.swing.w * .15; kick *= .4; }
    else if (m === "fly"){ ang = clamp(Math.atan2(-S.fly.vx, Math.abs(S.fly.vy) + 6), -.9, .9); kick = .45; }
    else if (m === "slide"){ const open = S.t >= CHUTE_AT; ang = open ? .12 * Math.sin(S.t * 9) * (1 - Math.min(1, S.t)) : .08 * Math.sin(t * 9); kick = open ? .12 * Math.sin(t * 3) : .5; }
    const perp = { x:Math.cos(ang), y:Math.sin(ang) };
    if (!h1){ h1 = { x:M.x - perp.x * 1.5 * U, y:M.y - perp.y * 1.5 * U }; h2 = { x:M.x + perp.x * 1.5 * U, y:M.y + perp.y * 1.5 * U }; }
    const sh = add(M, dn(ang, 3.5 * U)), hip = add(sh, dn(ang, 3.4 * U));
    if (m === "toss" || m === "reel"){ const H = hookPos(S), d = Math.hypot(H.x - sh.x, H.y - sh.y) || 1; h2 = { x:sh.x + (H.x - sh.x) / d * 4.1 * U, y:sh.y + (H.y - sh.y) / d * 4.1 * U }; }
    if (m === "aim" && S.aim){ const a = S.aim.a0 + S.aim.A * Math.sin(S.aim.ph); h2 = { x:sh.x + Math.sin(a) * 4.1 * U, y:sh.y + Math.cos(a) * 4.1 * U }; }
    if (m === "miss"){ h2 = lp(h2, S.tgt, Math.sin(Math.PI * clamp(S.t, 0, 1))); }
    if (m === "slide"){ h1 = { x:sh.x - 1.5 * U, y:sh.y + 3.3 * U }; h2 = { x:sh.x + 1.5 * U, y:sh.y + 3.3 * U }; }   // hands up: flailing, then holding the parachute lines
    return { sh, hip, h1, h2, f1:add(hip, dn(ang + legAng - .18 + kick, 3.7 * U)), f2:add(hip, dn(ang + legAng + .18 - kick * .7, 3.7 * U)) };
  }
  /** a two-bone limb from a to b, bending to the `bend` side */
  function limb(ctx, a, b, L, bend, c1, c2, w1, w2){
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, L * L - d * d / 4));
    const e = { x:(a.x + b.x) / 2 - dy / d * h * bend, y:(a.y + b.y) / 2 + dx / d * h * bend };
    ctx.strokeStyle = c1; ctx.lineWidth = w1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    ctx.strokeStyle = c2; ctx.lineWidth = w2; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  /** the parachute: it pops open (easing out, no bounce) above his hands, striped red and white with a theme-color top */
  function drawChute(ctx, V, S, pz, u, X){
    const k = (Math.min(1, S.t) - CHUTE_AT) / .14; if (k <= 0) return;
    const open = 1 - Math.pow(1 - Math.min(1, k), 3), h1 = X(pz.h1), h2 = X(pz.h2), mid = { x:(h1.x + h2.x) / 2, y:(h1.y + h2.y) / 2 };
    const tilt = .12 * Math.sin(S.t * 9) * (1 - Math.min(1, S.t)), R = 6.2 * u * (.35 + .65 * open), H = 3.6 * u * open + .6 * u, up = 7.5 * u * (.5 + .5 * open);
    ctx.save(); ctx.translate(mid.x, mid.y); ctx.rotate(tilt);
    const cy = -up;   // the canopy's bottom edge, above the hands
    ctx.lineCap = "round"; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(1, .18 * u);
    for (let i = 0; i <= 4; i++){ const ex = -R + i * R / 2; ctx.beginPath(); ctx.moveTo(i < 2 ? h1.x - mid.x : i > 2 ? h2.x - mid.x : 0, i === 2 ? h1.y - mid.y - .4 * u : (i < 2 ? h1.y : h2.y) - mid.y); ctx.lineTo(ex, cy); ctx.stroke(); }
    const panels = 6;
    for (let i = 0; i < panels; i++){
      const a0 = Math.PI + i * Math.PI / panels, a1 = a0 + Math.PI / panels;
      ctx.fillStyle = i % 2 ? "#FFFFFF" : "#E8553D";
      ctx.beginPath(); ctx.moveTo(0, cy);
      ctx.ellipse(0, cy, R, H, 0, a0, a1);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = S.th.neon2 || S.th.neon; ctx.beginPath(); ctx.ellipse(0, cy - H * .82, R * .22, H * .2, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(30,20,50,.35)"; ctx.lineWidth = Math.max(1, .14 * u); ctx.beginPath(); ctx.ellipse(0, cy, R, H, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(30,20,50,.18)";   // the scalloped hem
    for (let i = 0; i < panels; i++){ const x0 = -R + i * 2 * R / panels; ctx.beginPath(); ctx.ellipse(x0 + R / panels, cy, R / panels, .5 * u * open, 0, 0, Math.PI); ctx.fill(); }
    ctx.restore();
  }
  function drawClimber(ctx, V, S){
    const pz = pose(S), u = V.s * S.sz * 1.15, X = (p) => ({ x:V.sx(p.x), y:V.sy(p.y) });
    if (S.mode === "slide") drawChute(ctx, V, S, pz, u, X);
    let sh = X(pz.sh), hp = X(pz.hip);
    const wob = S.wobble > 0 ? Math.sin(S.tm * 30) * u * .5 * S.wobble : 0;
    ctx.save(); ctx.translate(wob, 0);
    if (S.squash > 0){ const q = S.squash * .12; ctx.translate(sh.x, sh.y); ctx.scale(1 + q, 1 - q); ctx.translate(-sh.x, -sh.y); }
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const ax = hp.x - sh.x, ay = hp.y - sh.y, al = Math.hypot(ax, ay) || 1, ux = ax / al, uy = ay / al, px = -uy, py = ux, phi = Math.atan2(-ux, uy);
    const glow = S.f.glow ? () => { ctx.shadowColor = S.th.neon; ctx.shadowBlur = u * 1.6; } : () => {};
    // backpack (behind the body)
    ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(phi); glow();
    ctx.fillStyle = PACK; rr(ctx, -1.65 * u, -.75 * u, 3.3 * u, 3.4 * u, .8 * u); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#E8553D"; rr(ctx, -1.5 * u, -1.35 * u, 3 * u, .85 * u, .42 * u); ctx.fill();
    ctx.restore();
    // legs and shoes
    [-1, 1].forEach((sd, i) => {
      const a = { x:hp.x + px * sd * .55 * u, y:hp.y + py * sd * .55 * u }, f = X(i ? pz.f2 : pz.f1);
      limb(ctx, a, f, 1.95 * u, sd * .6, PANTS, PANTS, 1.3 * u, 1.15 * u);
      ctx.fillStyle = SHOE; ctx.beginPath(); ctx.ellipse(f.x + sd * u * .25, f.y + u * .1, u * .75, u * .48, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(f.x + sd * u * .25 - u * .7, f.y + u * .35, u * 1.4, u * .18);
    });
    // torso with straps, harness and chalk bag
    ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(phi); glow();
    ctx.fillStyle = SHIRT; rr(ctx, -1.3 * u, -.35 * u, 2.6 * u, 3.9 * u, 1 * u); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#D99A1E"; ctx.fillRect(-1 * u, -.3 * u, .35 * u, 2.6 * u); ctx.fillRect(.65 * u, -.3 * u, .35 * u, 2.6 * u);
    ctx.fillStyle = HARNESS; rr(ctx, -1.4 * u, 2.75 * u, 2.8 * u, .65 * u, .3 * u); ctx.fill();
    ctx.strokeStyle = HARNESS; ctx.lineWidth = .35 * u; ctx.beginPath(); ctx.arc(-.6 * u, 3.7 * u, .55 * u, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.beginPath(); ctx.arc(.6 * u, 3.7 * u, .55 * u, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.fillStyle = "#C9D2E2"; rr(ctx, -.25 * u, 3.3 * u, .5 * u, .55 * u, .2 * u); ctx.fill();
    ctx.fillStyle = CHALK; rr(ctx, 1.05 * u, 2.5 * u, 1.05 * u, 1.25 * u, .4 * u); ctx.fill();
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.ellipse(1.57 * u, 2.5 * u, .5 * u, .2 * u, 0, 0, 7); ctx.fill();
    ctx.restore();
    // arms (behind the head): sleeve, forearm, hands; elbows bend outward
    [-1, 1].forEach((sd, i) => {
      const a = { x:sh.x + px * sd * 1.05 * u + ux * .2 * u, y:sh.y + py * sd * 1.05 * u + uy * .2 * u }, hnd = X(i ? pz.h2 : pz.h1);
      limb(ctx, a, hnd, 2.3 * u, sd * .9, SHIRT, SKIN, 1.05 * u, .85 * u);
      ctx.fillStyle = SKIN; ctx.beginPath(); ctx.arc(hnd.x, hnd.y, .6 * u, 0, 7); ctx.fill();
    });
    // head, face and helmet
    const hd = { x:sh.x - ux * 1.75 * u, y:sh.y - uy * 1.75 * u };
    ctx.save(); ctx.translate(hd.x, hd.y); ctx.rotate(phi);
    ctx.fillStyle = HAIR; ctx.beginPath(); ctx.arc(-1.15 * u, .15 * u, .45 * u, 0, 7); ctx.arc(1.15 * u, .15 * u, .45 * u, 0, 7); ctx.fill();
    ctx.fillStyle = SKIN; ctx.beginPath(); ctx.arc(0, 0, 1.35 * u, 0, 7); ctx.fill();
    ctx.fillStyle = "#1A1030"; const blink = (S.tm % 3.4) < .12 ? .12 : 1;
    ctx.beginPath(); ctx.ellipse(-.48 * u, .1 * u, .2 * u, .24 * u * blink, 0, 0, 7); ctx.ellipse(.48 * u, .1 * u, .2 * u, .24 * u * blink, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,120,140,.45)"; ctx.beginPath(); ctx.arc(-.85 * u, .5 * u, .25 * u, 0, 7); ctx.arc(.85 * u, .5 * u, .25 * u, 0, 7); ctx.fill();
    ctx.strokeStyle = "#5A2A1A"; ctx.lineWidth = .16 * u; ctx.beginPath(); ctx.arc(0, .45 * u, .42 * u, .2, Math.PI - .2); ctx.stroke();
    glow(); ctx.fillStyle = HELMET; ctx.beginPath(); ctx.arc(0, -.15 * u, 1.55 * u, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#E0552E"; rr(ctx, -1.7 * u, -.35 * u, 3.4 * u, .4 * u, .2 * u); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.ellipse(-.6 * u, -1.05 * u, .45 * u, .22 * u, -.4, 0, 7); ctx.fill();
    ctx.fillStyle = "#FFE45C"; ctx.beginPath(); ctx.arc(0, -.85 * u, .3 * u, 0, 7); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  /* ---------- one full picture of the game (used by run() and snapshot()) ---------- */
  function render(ctx, V, S, cands){
    const { s } = V;
    drawBack(ctx, V, S); drawGround(ctx, V, S); drawWall(ctx, V, S); drawSummit(ctx, V, S);
    const marks = new Map(); (cands || []).forEach((cd) => marks.set(cd.ref, cd.type));
    // soft reach ring (and the dashed hook-range ring)
    if (S.mode === "hang" && S.live){
      const X = V.sx(S.p.x), Y = V.sy(S.p.y), ry = S.at && S.at.kind === "ledge" ? 0 : 0;
      ctx.save(); ctx.fillStyle = K.hexA(S.th.neon, .07); ctx.strokeStyle = K.hexA(S.th.neon, .35); ctx.lineWidth = s * .25;
      ctx.beginPath(); ctx.arc(X, Y - ry, REACH * s, 0, 7); ctx.fill(); ctx.stroke();
      if (S.hooks > 0 && (cands || []).some((cd) => cd.type === "hook")){ ctx.setLineDash([s * 1.4, s * 1.1]); ctx.strokeStyle = K.hexA(S.th.neon2, .45); ctx.beginPath(); ctx.arc(X, Y, HOOK_R * s, 0, 7); ctx.stroke(); }
      ctx.restore();
    }
    const lo = V.cam - 8, hi = V.cam + V.vh + 8;
    S.ropes.forEach((rp) => { if (rp.ay > lo && rp.ay - rp.len < hi) drawRope(ctx, V, S, rp, marks.get(rp)); });
    S.holds.forEach((h) => { if (h.y > lo && h.y < hi) drawHold(ctx, V, S, h, marks.get(h), (S.sel === h || S.hover === h) && marks.has(h)); });
    // the hook line while tossing or pulling
    if (S.mode === "toss" || S.mode === "reel" || S.mode === "pull"){
      const flying = S.mode !== "pull", H = flying ? hookPos(S) : holdPt(S, S.target), hand = flying ? pose(S).h2 : S.p;
      ctx.save(); ctx.strokeStyle = S.art.rope; ctx.lineWidth = s * .45; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(V.sx(hand.x), V.sy(hand.y)); ctx.lineTo(V.sx(H.x), V.sy(H.y)); ctx.stroke();
      if (flying) hookIcon(ctx, V.sx(H.x), V.sy(H.y), s * 1.3, "#E8EEF8"); ctx.restore();
    }
    // the aim needle: sweeps side to side; the hook flies along it when Up (or the finger) lets go
    if (S.mode === "aim" && S.aim){
      const A = S.aim, a = A.a0 + A.A * Math.sin(A.ph), X = V.sx(S.p.x), Y = V.sy(S.p.y), L = (A.d + 5) * s;
      ctx.save();
      ctx.strokeStyle = K.hexA(S.th.neon2, .25); ctx.lineWidth = s * .5;
      ctx.beginPath(); ctx.arc(X, Y, s * 9, -Math.PI / 2 + A.a0 - A.A, -Math.PI / 2 + A.a0 + A.A); ctx.stroke();
      ctx.setLineDash([s * 1.4, s * .9]); ctx.lineDashOffset = -S.tm * s * 6;
      K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.sin(a) * L, Y - Math.cos(a) * L); }, S.th.neon2, s * .4);
      ctx.setLineDash([]); hookIcon(ctx, X + Math.sin(a) * s * 5, Y - Math.cos(a) * s * 5, s * 1.1, "#E8EEF8");
      ctx.restore();
    }
    drawClimber(ctx, V, S);
  }

  /* ---------- the game ---------- */
  AGM.games.climb = {
    run(c, canvas, hud, onEnd){
      const ctx = canvas.getContext("2d"), th = themeFor(c), f = K.fx(c), dpr = Math.min(2, devicePixelRatio || 1);
      const sm = K.speedMult(c) * (f.calm ? .85 : 1), drainK = .7 + .3 * sm;
      const levels = clamp(Math.round(+c.levels || 3), 1, 5), hookMax = clamp(Math.round(+c.count || 3), 1, 8);
      const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
      const seed = (Math.random() * 1e9) | 0;
      // optional: start on a later wall (c.startAt, 0-based) and/or taller walls (c.big); the time limit grows with the walls
      const startAt = clamp(Math.round(+c.startAt || 0), 0, levels - 1), tall = c.big ? 1.4 : 1, limit = c.seconds ? c.seconds * tall : 0;
      const st = { paused:false, c, th, f, art:artFor(c), sz:clamp(+c.size || 1, .75, 1.35), tm:0, live:false, ended:false,
        li:startAt, score:0, shown:0, hearts:3, combo:0, mult:1, hooks:hookMax, cpHooks:hookMax, stamina:100,
        holds:[], ropes:[], top:100, p:{ x:50, y:5 }, mode:"hang", at:null, sel:null, hover:null, cands:[], aim:null, rest:false, upPress:false, upT:0, downT:-9, hookCool:0, hookTo:null, backTo:null, lastPump:0, pumpGlow:0,
        swing:null, fly:null, from:null, tgt:null, target:null, tgtFrac:1, t:0, dur:.5, via:"", catching:null, lastLedge:null, maxY:0,
        pu:{ chalk:0, star:0 }, squash:0, wobble:0, shake:0, hintQ:[], hint:null, seen:{}, timers:[], clock:0, slips:0, levelStart:0,
        rating:null, stars:[], finaleT:0, pumpDir:0, timeUp:false };
      let V = makeView(1, 1), dead = false, raf = 0, last = performance.now(), hudTxt = "";
      const box = K.fitCanvas(canvas, (W, H) => { const cam = V.cam; V = makeView(W, H); V.cam = cam; });
      const keys = K.keys(canvas), sparks = K.particles(), pops = K.popups();
      const later = (sec, fn) => st.timers.push({ t:sec, fn });
      const ui = () => clamp(V.H / 560, .6, 2.2);
      const popAt = (wx, wy, text, col) => pops.add(V.sx(wx), V.sy(wy) - V.s * 5, text, col);

      // the Release button for rope swings (touch friendly, bottom-right)
      const relBtn = document.createElement("button");
      relBtn.type = "button"; relBtn.textContent = "Release";
      relBtn.style.cssText = "position:absolute;right:12px;bottom:12px;z-index:3;min-width:104px;height:58px;padding:0 16px;border-radius:12px;border:2px solid " + th.neon + ";background:rgba(10,6,30,.62);color:#fff;font:400 17px/1 " + K.FONT + ";cursor:pointer;display:none;touch-action:none;box-shadow:0 0 14px " + K.hexA(th.neon, .45);
      relBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); if (!st.paused && st.mode === "swing") release(); canvas.focus({ preventScroll:true }); });
      hud.root.appendChild(relBtn);

      /* --- hints: a short tip the first time each new thing shows up --- */
      function hint(key, text){ if (key && st.seen[key]) return; if (key) st.seen[key] = true; if (!st.hintQ.some((q) => q.text === text) && (!st.hint || st.hint.text !== text)) st.hintQ.push({ text, at:st.clock }); }

      /* --- levels --- */
      function buildLevel(){
        const lv = genLevel(st.li, hookMax, seed + st.li * 977, tall);
        Object.assign(st, { holds:lv.holds, ropes:lv.ropes, top:lv.top, hooks:hookMax, cpHooks:hookMax, stamina:100, mode:"hang", swing:null, fly:null, sel:null, hover:null, aim:null, rest:false, upPress:false, slips:0, levelStart:st.clock, rating:null, combo:0, mult:1 });
        st.at = st.lastLedge = lv.holds[0]; st.p = holdPt(st, st.at); st.maxY = st.p.y; V.cam = -8;
      }
      function wallBanner(){ K.banner(hud.root, "Wall " + (st.li + 1), ["", "Crumbly pegs ahead!", "Moving pegs too!", "Higher and trickier!", "The biggest wall yet!"][st.li] || "Climb to the flag!", 1500); }
      function nextLevel(){
        st.li++; buildLevel();
        if (st.hearts < 3){ st.hearts++; later(.9, () => popAt(st.p.x, st.p.y + 6, "+1 heart", "#FF7AB6")); }
        wallBanner();
        later(.9, () => { st.live = true; st.levelStart = st.clock; });
      }
      function levelClear(){
        st.live = false; st.mode = "summit"; st.hintQ = []; st.hint = null;
        const slow = st.clock - st.levelStart > (45 + st.li * 25) * tall;
        const n = clamp(3 - Math.min(2, st.slips) - (slow && st.slips === 0 ? 1 : 0), 1, 3);
        const bonus = 100 * (st.li + 1) + st.hooks * 30 + Math.floor(Math.max(0, st.stamina) / 2) + n * 50;
        st.score += bonus; st.rating = { n, t:0 };
        popAt(st.p.x, st.p.y + 12, "+" + bonus + " bonus", th.accent);
        const F = flagPos(st); sparks.burst(V.sx(F.x), V.sy(F.y + 10), th.accent, 40, 1.6); sparks.burst(V.sx(F.x), V.sy(F.y + 10), th.neon, 30, 1.2);
        const lastWall = st.li >= levels - 1;
        K.banner(hud.root, "Summit!", lastWall ? "Star shower!" : "Next wall!", 1600);
        later(2.6, () => lastWall ? startFinale() : nextLevel());
      }
      /* finale: a star shower over the summit. Tap the falling stars (stars near the climber are caught too). */
      function startFinale(){ st.mode = "finale"; st.finaleT = 6; st.stars = []; st.rating = null; hint("finale", "Tap the falling stars!"); }
      function finish(won){
        if (st.ended) return; st.ended = true; st.live = false;
        const b = K.best("climb", st.score), nb = b.isNew ? " New best!" : "";
        const walls = startAt > 0 ? (startAt === levels - 1 ? "wall " + levels : "walls " + (startAt + 1) + " to " + levels)   // started later: name the walls climbed
          : (levels > 1 ? "all " : "") + levels + (levels > 1 ? " walls" : " wall");
        const text = won ? "You climbed " + walls + " with " + st.score + " points!" + nb
          : st.timeUp ? "So close! Time ran out on wall " + (st.li + 1) + " with " + st.score + " points." + nb
          : "So close! You reached wall " + (st.li + 1) + " with " + st.score + " points." + nb;
        onEnd({ won, text });
      }

      /* --- what the climber can grab from here --- */
      function candidates(){
        const out = [], P = st.p;
        for (const h of st.holds){
          if (h === st.at || h.gone) continue;
          if (h.kind === "summit"){ const nx = clamp(P.x, h.x - h.w / 2, h.x + h.w / 2), d = dist(P.x, P.y, nx, h.y); if (d <= REACH) out.push({ ref:h, type:"reach", x:nx, y:h.y, d }); continue; }
          const q = holdPt(st, h), d = dist(P.x, P.y, q.x, q.y);
          if (d <= REACH + (h.kind === "ledge" ? 4 : 0)) out.push({ ref:h, type:"reach", x:q.x, y:q.y, d });
          else if (h.kind === "anchor" && d <= HOOK_R && st.hooks > 0) out.push({ ref:h, type:"hook", x:q.x, y:q.y, d });
        }
        for (const rp of st.ropes){ const q = ropeNear(st, rp, P); if (q.d <= REACH) out.push({ ref:rp, type:"rope", x:q.x, y:q.y, d:q.d, frac:q.f }); }
        return out;
      }
      /* --- keyboard: the arrows steer the climber's free hand (WASD too, via K.keys) ---
         Up/Left/Right/Down reach for the best hold in that direction (a cone about 60 degrees wide each
         side). Nothing that way = the hand grabs at air (a little stamina, the combo breaks, no heart).
         Tap Up = reach up; hold Up when an anchor ring is out of reach above = aim the hook.
         Down twice on a ledge = rest and chalk up. Enter does nothing on the wall. */
      function inDir(dx, dy, types){
        let best = null, bs = 1e9;
        for (const cd of st.cands){
          if (!types.includes(cd.type)) continue;
          const vx = cd.x - st.p.x, vy = cd.y - st.p.y, d = Math.hypot(vx, vy) || 1, cos = (vx * dx + vy * dy) / d;
          if (cos < .45) continue;
          const sc = d * (1.7 - cos); if (sc < bs){ bs = sc; best = cd; }
        }
        return best;
      }
      function reachDir(dx, dy){
        const cd = inDir(dx, dy, ["reach", "rope"]);
        if (cd) return commit(cd);
        st.mode = "miss"; st.t = 0; st.rest = false; st.tgt = { x:st.p.x + dx * 6, y:st.p.y + dy * 6 + (dy < 0 ? 0 : 2) };
        if (st.pu.chalk <= 0) st.stamina -= 4;
        st.wobble = .4; st.combo = 0; st.mult = 1;
        popAt(st.p.x, st.p.y + 4, "No hold there", "#FFFFFF"); hint("miss", "No hold that way. Try another arrow");
      }
      function handleKeys(dt){
        keys.take("enter"); keys.take("act");
        if (keys.take("u")){
          st.upPress = true; st.upT = 0;
          if (!inDir(0, 1, ["hook"]) || st.hookCool > 0){ st.upPress = false; reachDir(0, 1); return; }
        }
        if (st.upPress){
          if (keys.u){ st.upT += dt; if (st.upT > .2){ const cd = inDir(0, 1, ["hook"]); if (cd) startAim(cd.ref, "key"); else st.upPress = false; } }
          else { st.upPress = false; reachDir(0, 1); }
          return;
        }
        if (keys.take("l")) return reachDir(-1, 0);
        if (keys.take("r")) return reachDir(1, 0);
        if (keys.take("d")){
          if (st.at.kind === "ledge"){
            if (st.clock - st.downT < .6){ startRest(); st.downT = -9; }
            else { st.downT = st.clock; if (!st.rest && st.stamina < 99) popAt(st.p.x, st.p.y + 12, "Down again to rest", "#FFFFFF"); }
          } else reachDir(0, -1);
        }
      }
      function startRest(){ if (st.at && st.at.kind === "ledge" && st.stamina < 99.5){ st.rest = true; popAt(st.p.x, st.p.y + 12, "Resting", th.neon); } }

      /* --- the hook: hold to aim (a needle sweeps side to side), let go to shoot --- */
      function startAim(h, src){
        const q = holdPt(st, h);
        st.aim = { h, src, a0:Math.atan2(q.x - st.p.x, q.y - st.p.y), ph:-Math.PI / 2, A:.6, d:dist(st.p.x, st.p.y, q.x, q.y) };
        st.mode = "aim"; st.upPress = false; st.rest = false;
        hint("aim", "Let go when the needle points at the ring");
      }
      const needleA = () => st.aim.a0 + st.aim.A * Math.sin(st.aim.ph);
      function shoot(){
        const a = needleA(), ux = Math.sin(a), uy = Math.cos(a);
        let hit = null, best = st.li === 0 ? 4.6 : 3.9;   // how close the line must pass to a ring (wall 1 is the kindest)
        for (const cd of st.cands){
          if (cd.type !== "hook") continue;
          const vx = cd.x - st.p.x, vy = cd.y - st.p.y; if (vx * ux + vy * uy <= 0) continue;
          const perp = Math.abs(vx * uy - vy * ux); if (perp < best){ best = perp; hit = cd; }
        }
        st.backTo = st.at; st.from = { x:st.p.x, y:st.p.y }; st.t = 0; st.mode = "toss"; st.aim = null;
        if (st.pu.chalk <= 0) st.stamina -= 6;
        if (hit){ st.hooks--; st.target = hit.ref; st.hookTo = null; st.at = null; }
        else { st.target = null; st.hookTo = { x:st.p.x + ux * HOOK_R * .8, y:st.p.y + uy * HOOK_R * .8 }; }
      }

      /* --- rope swings: press the arrow the climber is swinging toward, left, right, left, right --- */
      const ampOf = (sw) => Math.acos(clamp(Math.cos(sw.th) - sw.w * sw.w * sw.L / (2 * G), -1, 1));
      function pumpPress(dir){
        const sw = st.swing, moving = Math.sign(sw.w) || dir, good = dir === moving && dir !== st.lastPump;
        if (ampOf(sw) < MAX_AMP) sw.w += dir * (good ? .6 : .05);   // mistimed presses add almost nothing
        st.lastPump = dir;
        if (good){ st.pumpGlow = 1; sparks.burst(V.sx(st.p.x), V.sy(st.p.y), th.neon2, 6, .5); }
      }

      /* --- moves --- */
      function commit(cd){
        st.sel = null; st.hover = null; st.rest = false; st.upPress = false;
        if (cd.type === "hook") return startAim(cd.ref, "ptr");
        st.from = { x:st.p.x, y:st.p.y }; st.target = cd.ref; st.t = 0;
        if (st.pu.chalk <= 0) st.stamina -= 3 + cd.d * .25;
        st.mode = "reach"; st.tgt = { x:cd.x, y:cd.y }; st.tgtFrac = cd.frac || 1; st.dur = .36 + cd.d * .012; st.at = null; st.via = cd.type;
      }
      function addPoints(base, wx, wy, label, col){
        const pts = Math.round(base * st.mult * (st.pu.star > 0 ? 2 : 1)); st.score += pts;
        popAt(wx, wy, label || "+" + pts, col); return pts;
      }
      function arrive(h){
        if (h.ax !== undefined) return startSwing(h);
        const caught = st.catching; st.catching = null;
        st.mode = "hang"; st.at = h; st.sel = null; st.squash = 1;
        st.p = h.kind === "summit" ? { x:st.tgt.x, y:st.tgt.y } : holdPt(st, h);
        // a clean move to a new hold keeps the combo going (going back to a used hold scores nothing)
        if (!h.v){
          h.v = true; st.combo++;
          const nm = Math.min(4, 1 + Math.floor(st.combo / 3));
          if (nm > st.mult){ st.mult = nm; popAt(st.p.x, st.p.y + 9, "Combo x" + nm + "!", th.neon2); }
          const gain = Math.max(0, st.p.y - st.maxY); st.maxY = Math.max(st.maxY, st.p.y);
          addPoints(10 + Math.round(gain) + (caught ? 25 : 0) + (st.via === "hook" ? 10 : 0), st.p.x, st.p.y);
          if (caught){ popAt(st.p.x, st.p.y + 14, caught === "perfect" ? "Perfect!" : "Nice swing!", th.accent); sparks.burst(V.sx(st.p.x), V.sy(st.p.y), th.neon, 18); }
        }
        st.via = "";
        if (h.gem && !h.got){ h.got = true; addPoints(50, h.x, h.y + 4, null, "#FF5CD6"); sparks.burst(V.sx(st.p.x), V.sy(st.p.y + 3.6), "#FF5CD6", 22); }
        if (h.pu && !h.got){
          h.got = true; sparks.burst(V.sx(st.p.x), V.sy(st.p.y + 3.6), PU[h.pu].col, 24);
          if (h.pu === "hook"){ st.hooks++; st.cpHooks++; } else st.pu[h.pu] = 10;
          if (h.pu === "chalk") st.stamina = 100;
          popAt(st.p.x, st.p.y + 12, PU[h.pu].name, PU[h.pu].col);
        }
        if (h.kind === "ledge"){ st.lastLedge = h; st.cpHooks = st.hooks; if (h !== st.holds[0]) hint("ledge", "Down twice to rest and chalk up"); }
        if (h.kind === "crumbly" && h.crack < 0){ h.crack = 0; hint("crumbly", "Crumbly peg! Keep moving"); }
        if (h.kind === "mover") hint("mover", "Moving pegs slide. Time your reach!");
        if (h.kind === "summit") levelClear();
      }
      function startSwing(rp){
        const a = ropeAng(st, rp);
        st.swing = { rp, L:rp.len * clamp(st.tgtFrac, .4, 1), th:a, w:(rp.ax > st.from.x ? 1 : -1) * .9 };
        st.mode = "swing"; st.at = null; st.squash = .6; st.lastPump = 0; if (st.pu.chalk <= 0) st.stamina -= 3;
        hint("swing", "Left, right, left, right to swing, Space to let go");
      }
      function release(){
        const sw = st.swing;
        st.fly = { vx:sw.L * sw.w * Math.cos(sw.th), vy:sw.L * sw.w * Math.sin(sw.th), y0:st.p.y, t:0, perfect:Math.abs(sw.th) > .55 && sw.th * sw.w > 0 };
        st.swing = null; st.mode = "fly"; st.pumpDir = 0;
      }
      /** out of stamina, a missed swing or a crumbled peg: he drops, his parachute opens, and he floats back to the last ledge */
      function slip(msg){
        if (st.mode === "slide" || st.ended) return;
        st.hearts--; st.slips++; st.combo = 0; st.mult = 1; st.score = Math.max(0, st.score - 20);
        popAt(st.p.x, st.p.y + 6, "So close!", "#FFFFFF");
        st.mode = "slide"; st.chutePop = false; st.from = { x:st.p.x, y:st.p.y }; st.t = 0; st.at = null; st.swing = null; st.fly = null; st.pumpDir = 0; st.sel = null; st.aim = null; st.upPress = false; st.rest = false;
        st.wobble = 1; st.shake = reduce ? 0 : .5;
        if (msg && st.hearts > 0) hint(null, msg);
      }

      /* --- simulation --- */
      function update(dt){
        const d = dt * sm; st.tm += d;
        st.timers.slice().forEach((tmr) => { tmr.t -= dt; if (tmr.t <= 0){ st.timers.splice(st.timers.indexOf(tmr), 1); if (!dead) tmr.fn(); } });
        if (dead) return;
        if (st.live){
          st.clock += dt;
          if (limit && st.clock >= limit){ st.timeUp = true; finish(false); }
        }
        st.pu.chalk = Math.max(0, st.pu.chalk - dt); st.pu.star = Math.max(0, st.pu.star - dt);
        st.squash = Math.max(0, st.squash - dt * 4); st.wobble = Math.max(0, st.wobble - dt * 1.5); st.shake = Math.max(0, st.shake - dt * 2);
        // crumbly pegs crack, fall and grow back
        st.holds.forEach((h) => {
          if (h.kind !== "crumbly") return;
          if (h.gone){ h.fall += dt; h.regrow -= dt; if (h.regrow <= 0){ h.gone = false; h.crack = -1; h.fall = 0; } }
          else if (h.crack >= 0){ h.crack += d / 1.15; if (h.crack >= 1){ h.gone = true; h.fall = 0; h.regrow = 5; if (st.at === h && st.mode !== "slide") slip("Crumbly pegs fall. Move on quickly!"); } }
        });
        const tired = 2 * drainK * (1 + st.li * .12);
        st.hookCool = Math.max(0, (st.hookCool || 0) - dt); st.pumpGlow = Math.max(0, (st.pumpGlow || 0) - dt * 3);
        if ((st.mode === "hang" || st.mode === "aim") && st.at){
          if (st.at.kind !== "summit") st.p = holdPt(st, st.at);
          if (st.at.kind === "ledge"){   // ledges stop the tiring; resting (Down, Down) refills
            if (st.rest){ st.stamina = Math.min(100, st.stamina + 50 * dt); if (Math.random() < dt * 8) sparks.trail(V.sx(st.p.x + (Math.random() - .5) * 3), V.sy(st.p.y + 7), "#FFFFFF"); if (st.stamina >= 100){ st.rest = false; popAt(st.p.x, st.p.y + 12, "Ready!", th.neon); } }
          }
          else if (st.live && st.pu.chalk <= 0){ st.stamina -= tired * dt; if (st.stamina < 30) hint("tired", "Low stamina! Rest on a ledge: Down, Down"); if (st.stamina <= 0){ st.stamina = 0; slip("Out of stamina! Rest on ledges: Down, Down"); } }
          st.cands = st.live ? candidates() : [];
          if (st.live && st.mode === "hang"){
            handleKeys(dt);
            if (st.cands.some((cd) => cd.type === "hook")) hint("hook", "Hold Up to aim the hook, let go to shoot");
            if (st.cands.some((cd) => cd.type === "rope")) hint("rope", "Reach for the rope to swing");
          }
          if (st.mode === "aim"){   // the needle sweeps; letting go of Up (or the finger) shoots
            if (!st.aim.h || st.aim.h.gone){ st.mode = "hang"; st.aim = null; }
            else {
              st.aim.ph += d * (1.5 + .4 * st.li);
              if (st.aim.src === "key" && !keys.u) shoot();
            }
          }
        } else st.cands = [];
        if (st.mode === "miss"){   // grabbing at air, then back to the hold
          st.t += d / .35; if (st.t >= 1){ st.mode = "hang"; }
        } else if (st.mode === "reel"){   // a missed hook comes back
          st.t -= d / .4; if (st.t <= 0){ st.mode = "hang"; st.at = st.backTo; st.hookCool = .5; }
        }
        if (st.mode === "reach"){
          st.t += d / st.dur;
          if (st.target.kind === "mover") st.tgt = holdPt(st, st.target);
          else if (st.target.ax !== undefined) st.tgt = ropeEnd(st, st.target, st.target.len * st.tgtFrac);
          st.p = lp(st.from, st.tgt, easeIO(Math.min(1, st.t)));
          if (st.t >= 1) arrive(st.target);
        } else if (st.mode === "toss"){
          st.t += d / .45;
          if (st.t >= 1){
            if (st.target){ const B = holdPt(st, st.target); sparks.burst(V.sx(B.x), V.sy(B.y), th.neon2, 14); popAt(B.x, B.y, "Hooked!", th.neon2); st.mode = "pull"; st.t = 0; st.from = { x:st.p.x, y:st.p.y }; st.dur = .45 + dist(st.p.x, st.p.y, B.x, B.y) * .008; }
            else { st.mode = "reel"; st.t = 1; st.combo = 0; st.mult = 1; popAt(st.hookTo.x, st.hookTo.y, "Missed!", "#FFFFFF"); hint("hookmiss", "Wait for the needle to point at the ring"); }
          }
        } else if (st.mode === "pull"){
          st.t += d / st.dur; st.p = lp(st.from, holdPt(st, st.target), easeIO(Math.min(1, st.t)));
          if (st.t >= 1){ st.via = "hook"; arrive(st.target); }
        } else if (st.mode === "swing"){
          const sw = st.swing; sw.L = Math.min(sw.rp.len, sw.L + 8 * d);
          if (keys.take("l")) pumpPress(-1);
          if (keys.take("r")) pumpPress(1);
          keys.take("enter"); keys.take("d");
          let acc = -(G / sw.L) * Math.sin(sw.th) - .05 * sw.w + (f.wind ? .3 * Math.sin(st.tm * .8) : 0);
          if (ampOf(sw) > MAX_AMP + .05) acc -= .9 * sw.w;
          sw.w += acc * d; sw.th += sw.w * d;
          st.p = { x:sw.rp.ax + sw.L * Math.sin(sw.th), y:sw.rp.ay - sw.L * Math.cos(sw.th) };
          if (st.live && st.pu.chalk <= 0){ st.stamina -= tired * .6 * dt; if (st.stamina <= 0){ st.stamina = 0; slip("Out of stamina! Rest on ledges."); } }
          if (st.mode === "swing" && (keys.take("act") | keys.take("u"))) release();
        } else if (st.mode === "fly"){
          const fl = st.fly; fl.t += d; fl.vy -= G * d;
          let best = null, bd = MAGNET * [1, .78, .65][Math.min(2, st.li)], bq = null;   // the catch pull gets smaller on later walls
          if (fl.t > .1) for (const h of st.holds){
            if (h.gone) continue;
            const q = h.kind === "summit" ? { x:clamp(st.p.x, h.x - h.w / 2, h.x + h.w / 2), y:h.y } : holdPt(st, h), dd = dist(st.p.x, st.p.y, q.x, q.y);
            if (dd < bd){ bd = dd; best = h; bq = q; }
          }
          if (best){
            fl.vx += (bq.x - st.p.x) / bd * 120 * d; fl.vy += (bq.y - st.p.y) / bd * 120 * d;
            if (bd < CATCH){ st.catching = fl.perfect ? "perfect" : "nice"; st.from = { x:st.p.x, y:st.p.y }; st.target = best; st.tgt = bq; st.t = 0; st.dur = .15; st.mode = "reach"; st.fly = null; }
          }
          if (st.mode === "fly"){
            st.p = { x:st.p.x + fl.vx * d, y:st.p.y + fl.vy * d };
            if (st.p.y < fl.y0 - 24 || st.p.x < 3 || st.p.x > 97 || fl.t > 3) slip("Let go near the top of the swing!");
          }
        } else if (st.mode === "slide"){
          const L = st.lastLedge, tgt = holdPt(st, L);
          st.t += d / (1.6 + dist(st.from.x, st.from.y, tgt.x, tgt.y) * .012);
          const k = Math.min(1, st.t), q = (k - CHUTE_AT) / (1 - CHUTE_AT);
          /* a quick drop first, then the parachute opens and slows him down; he sways a little and lands softly */
          const fy = k < CHUTE_AT ? .22 * (k / CHUTE_AT) * (k / CHUTE_AT) : .22 + .78 * (1 - (1 - q) * (1 - q));
          const sway = reduce ? 0 : Math.sin(st.t * 9) * 2.2 * (1 - k) * Math.min(1, Math.max(0, q) * 4);
          st.p = { x:st.from.x + (tgt.x - st.from.x) * easeIO(k) + sway, y:st.from.y + (tgt.y - st.from.y) * fy };
          if (k >= CHUTE_AT && !st.chutePop){ st.chutePop = true; popAt(st.p.x, st.p.y + 12, "Parachute!", "#FFFFFF"); }
          if (st.t >= 1){
            st.stamina = 100; st.hooks = st.cpHooks; st.at = L; st.mode = "hang"; st.squash = 1;
            st.holds.forEach((h) => { if (h.kind === "crumbly"){ h.gone = false; h.crack = -1; h.fall = 0; } });
            if (st.hearts <= 0) finish(false);
          }
        } else if (st.mode === "finale"){
          st.finaleT -= dt;
          if (st.finaleT > 1.2 && Math.random() < dt * 7) st.stars.push({ x:V.W * (.08 + Math.random() * .84), y:-20 * dpr, vy:V.H * (.22 + Math.random() * .18), r:(10 + Math.random() * 8) * dpr * ui(), rot:Math.random() * 6, got:0 });
          const cx = V.sx(st.p.x), cy = V.sy(st.p.y + 6);
          st.stars.forEach((s) => { if (s.got) { s.got += dt; return; } s.y += s.vy * dt; s.rot += dt; if (Math.hypot(s.x - cx, s.y - cy) < V.s * 7) catchStar(s); });
          st.stars = st.stars.filter((s) => s.y < V.H + 40 && s.got < .5);
          if (st.finaleT <= 0) finish(true);
        }
        // camera follows the climber, with the summit flag in view at the top
        const hudU = 56 * dpr / V.s, tgt = clamp(st.p.y - V.vh * .38, -8, Math.max(-8, st.top + 16 + hudU - V.vh));
        V.cam += (tgt - V.cam) * (1 - Math.exp(-dt * 4));
        if (f.magic && st.mode !== "hang" && st.mode !== "summit" && st.mode !== "finale") sparks.trail(V.sx(st.p.x), V.sy(st.p.y - 5 * st.sz), Math.random() < .5 ? th.neon2 : th.accent);
        sparks.update(dt); pops.update(dt);
        if (st.rating) st.rating.t += dt;
        while (!st.hint && st.hintQ.length){ const q = st.hintQ.shift(); if (st.clock - q.at < 5) st.hint = { text:q.text, t:0 }; }   // stale tips are dropped
        if (st.hint){ st.hint.t += dt; if (st.hint.t > 3.4) st.hint = null; }
        st.shown += (st.score - st.shown) * Math.min(1, dt * 7); if (Math.abs(st.score - st.shown) < 1) st.shown = st.score;
        const txt = "Wall " + (st.li + 1) + "/" + levels + " · " + Math.round(st.shown) + " pts|" + (limit ? K.clock(limit - st.clock) : K.clock(st.clock)) + " · " + st.hooks + (st.hooks === 1 ? " hook" : " hooks");
        if (txt !== hudTxt){ hudTxt = txt; const [a, b] = txt.split("|"); K.hudSet(hud, a, b); }
      }
      function catchStar(s){ if (s.got) return; s.got = .001; st.score += 25 * st.mult; pops.add(s.x, s.y, "+" + 25 * st.mult, "#FFE45C"); sparks.burst(s.x, s.y, "#FFE45C", 12); }

      /* --- drawing --- */
      function heart(x, y, r, full){
        ctx.beginPath(); ctx.moveTo(x, y + r * .9);
        ctx.bezierCurveTo(x - r * 1.6, y - r * .2, x - r * .7, y - r * 1.3, x, y - r * .45);
        ctx.bezierCurveTo(x + r * .7, y - r * 1.3, x + r * 1.6, y - r * .2, x, y + r * .9);
        ctx.fillStyle = full ? "#FF5C8A" : "rgba(255,255,255,.18)"; ctx.fill();
        if (full){ ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.beginPath(); ctx.arc(x - r * .45, y - r * .35, r * .22, 0, 7); ctx.fill(); }
      }
      function drawUI(){
        const W = V.W, H = V.H, k = ui(), pad = 14 * k, F = (n) => Math.round(n * k) + "px " + K.FONT;
        ctx.save(); ctx.textBaseline = "middle";
        // bottom-left panel: hearts, hooks, stamina, power-up timers
        const bw = Math.min(W * .3, 210 * k), bh = 16 * k, by = H - pad - bh, rowY = by - 18 * k;
        ctx.fillStyle = "rgba(10,6,30,.55)"; rr(ctx, pad - 8 * k, rowY - 16 * k, bw + 16 * k, bh + 42 * k, 12 * k); ctx.fill();
        for (let i = 0; i < 3; i++) heart(pad + 10 * k + i * 24 * k, rowY, 9 * k, i < st.hearts);
        const hx = pad + 84 * k;
        if (st.hooks <= 5) for (let i = 0; i < st.hooks; i++) hookIcon(ctx, hx + i * 16 * k, rowY + 1 * k, 7 * k, "#E8EEF8");
        else { hookIcon(ctx, hx, rowY + k, 7 * k, "#E8EEF8"); ctx.fillStyle = "#fff"; ctx.font = F(13); ctx.fillText("x" + st.hooks, hx + 12 * k, rowY + k); }
        const sp = clamp(st.stamina / 100, 0, 1), low = sp < .3 && st.pu.chalk <= 0;
        ctx.fillStyle = "rgba(255,255,255,.14)"; rr(ctx, pad, by, bw, bh, bh / 2.5); ctx.fill();
        ctx.fillStyle = st.pu.chalk > 0 ? "#FFFFFF" : low ? K.hexA("#FF8A3D", .75 + .25 * Math.sin(st.tm * 6)) : th.neon;
        if (sp > 0){ rr(ctx, pad, by, Math.max(bh * .8, bw * sp), bh, bh / 2.5); ctx.fill(); }
        ctx.fillStyle = "#1A0B45"; ctx.font = "800 " + Math.round(11 * k) + "px 'Plus Jakarta Sans',sans-serif"; ctx.fillText(st.pu.chalk > 0 ? "Chalk: no tiring" : "Stamina", pad + 6 * k, by + bh / 2 + k * .5);
        let px = pad + bw + 30 * k;
        ["chalk", "star"].forEach((kind) => {
          const left = st.pu[kind]; if (left <= 0) return;
          const cy = by - 2 * k, r = 14 * k;
          ctx.fillStyle = "rgba(10,6,30,.62)"; ctx.beginPath(); ctx.arc(px, cy, r, 0, 7); ctx.fill();
          ctx.strokeStyle = PU[kind].col; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.arc(px, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left / 10); ctx.stroke();
          puIcon(ctx, kind, px, cy + (kind === "chalk" ? 2 * k : 0), 8 * k); px += 36 * k;
        });
        // combo meter under the HUD row
        if (st.mult > 1 || st.combo > 0){
          const cx = W / 2, cy = 70 * dpr, filled = st.mult >= 4 ? 3 : st.combo % 3;
          ctx.textAlign = "center"; ctx.font = F(st.mult > 1 ? 22 : 16);
          ctx.lineWidth = 4 * k; ctx.strokeStyle = "rgba(10,6,30,.8)"; const label = st.mult > 1 ? "x" + st.mult : "Clean moves";
          ctx.strokeText(label, cx, cy); ctx.fillStyle = st.mult > 1 ? th.neon2 : "#fff"; ctx.fillText(label, cx, cy);
          for (let i = 0; i < 3; i++){ ctx.fillStyle = i < filled ? th.accent : "rgba(255,255,255,.25)"; rr(ctx, cx - 30 * k + i * 21 * k, cy + 15 * k, 18 * k, 6 * k, 3 * k); ctx.fill(); }
          if (st.pu.star > 0){ ctx.font = F(13); ctx.fillStyle = "#FFD23F"; ctx.fillText("Double points", cx, cy + 34 * k); }
          ctx.textAlign = "left";
        }
        // star rating after each summit (eases in, never bounces)
        if (st.rating){
          for (let i = 0; i < 3; i++){
            const tt = clamp((st.rating.t - .3 - i * .22) / .4, 0, 1), sc = easeOut(tt), x = W / 2 + (i - 1) * 46 * k, y = H * .66;
            star(ctx, x, y, 20 * k, "rgba(10,6,30,.55)");
            if (i < st.rating.n && sc > 0){ ctx.save(); ctx.globalAlpha = sc; ctx.translate(x, y); ctx.scale(.6 + .4 * sc, .6 + .4 * sc); star(ctx, 0, 0, 18 * k, "#FFD23F"); ctx.restore(); }
          }
        }
        // hint bubble
        if (st.hint){
          const a = Math.min(1, st.hint.t * 4, (3.4 - st.hint.t) * 3);
          ctx.globalAlpha = clamp(a, 0, 1); ctx.font = "800 " + Math.round(16 * k) + "px 'Plus Jakarta Sans',sans-serif"; ctx.textAlign = "center";
          const tw = ctx.measureText(st.hint.text).width + 28 * k, hy = H - pad - 78 * k - (1 - easeOut(clamp(st.hint.t * 3, 0, 1))) * 10 * k;
          ctx.fillStyle = "rgba(10,6,30,.8)"; rr(ctx, W / 2 - tw / 2, hy - 18 * k, tw, 36 * k, 12 * k); ctx.fill();
          ctx.strokeStyle = th.neon; ctx.lineWidth = 2 * k; ctx.stroke();
          ctx.fillStyle = "#fff"; ctx.fillText(st.hint.text, W / 2, hy + k);
        }
        ctx.restore();
      }
      function draw(){
        const W = V.W, H = V.H;
        ctx.save();
        if (st.shake > 0 && !reduce) ctx.translate(Math.sin(st.tm * 50) * st.shake * V.s * .6, 0);
        render(ctx, V, st, st.cands);
        // swing rhythm arrows: the lit arrow is the one to press next (the way the climber is swinging)
        if (st.mode === "swing"){
          const sw = st.swing, next = Math.sign(sw.w) || 1, ready = next !== st.lastPump, X = V.sx(st.p.x), Y = V.sy(st.p.y - 6 * st.sz), r = V.s * 1.6;
          [-1, 1].forEach((dir) => {
            const on = dir === next && ready, x = X + dir * V.s * 7;
            ctx.globalAlpha = on ? .95 : .3; ctx.fillStyle = on ? th.neon2 : "#FFFFFF";
            if (on){ ctx.shadowColor = th.neon2; ctx.shadowBlur = r * (1 + st.pumpGlow); }
            ctx.beginPath(); ctx.moveTo(x + dir * r, Y); ctx.lineTo(x - dir * r * .6, Y - r); ctx.lineTo(x - dir * r * .6, Y + r); ctx.closePath(); ctx.fill();
            ctx.shadowBlur = 0;
          });
          ctx.globalAlpha = 1;
        }
        if (f.wind){ ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = V.s * .25; for (let i = 0; i < 10; i++){ const x = ((st.tm * 40 * V.s + i * 137 * V.s) % (W + 200)) - 100, y = H * hash(i, 11); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + V.s * 5, y - V.s, x + V.s * 10, y); ctx.stroke(); } }
        sparks.draw(ctx, dpr); pops.draw(ctx, 20 * ui());
        st.stars.forEach((s) => { ctx.save(); ctx.globalAlpha = s.got ? 1 - s.got * 2 : 1; ctx.translate(s.x, s.y); ctx.rotate(s.rot); ctx.shadowColor = "#FFE45C"; ctx.shadowBlur = s.r; star(ctx, 0, 0, s.r * (1 + s.got), "#FFE45C"); ctx.restore(); });
        ctx.restore();
        if (f.calm){ ctx.fillStyle = "rgba(255,235,250,.06)"; ctx.fillRect(0, 0, W, H); }
        K.finish(ctx, W, H);
        drawUI();
      }
      function frame(now){
        raf = requestAnimationFrame(frame);
        const dt = Math.min(.05, (now - last) / 1000); last = now;
        if (!st.paused) update(dt);
        if (dead) return;
        const show = st.mode === "swing" && !st.paused && !st.ended;
        if ((relBtn.style.display !== "none") !== show) relBtn.style.display = show ? "block" : "none";
        draw();
      }

      /* --- pointer: tap a glowing hold, tap a side to pump a swing, tap falling stars --- */
      function toWorld(e){
        const r = canvas.getBoundingClientRect(), px = (e.clientX - r.left) * V.W / r.width, py = (e.clientY - r.top) * V.H / r.height;
        return { px, py, x:(px - V.ox) / V.s, y:V.cam + (V.H - py) / V.s };
      }
      function pickAt(pt){
        const tol = Math.max(5, 34 * dpr / V.s); let best = null, bd = tol;
        for (const cd of st.cands){
          let dd;
          if (cd.type === "rope") dd = ropeNear(st, cd.ref, pt).d;
          else if (cd.ref.kind === "ledge" || cd.ref.kind === "summit"){ const q = holdPt(st, cd.ref); dd = Math.abs(pt.x - q.x) <= cd.ref.w / 2 + 2 && pt.y > q.y - 4 && pt.y < q.y + (cd.ref.kind === "summit" ? 16 : 4) ? 1 : 99; }
          else { dd = dist(pt.x, pt.y, cd.x, cd.y); if ((cd.ref.gem || cd.ref.pu) && !cd.ref.got) dd = Math.min(dd, dist(pt.x, pt.y, cd.x, cd.y + 3.6)); }
          if (dd < bd){ bd = dd; best = cd; }
        }
        return best;
      }
      const onDown = (e) => {
        canvas.focus({ preventScroll:true });
        if (st.paused || dead) return;
        const pt = toWorld(e);
        if (st.mode === "finale"){ st.stars.forEach((s) => { if (Math.hypot(s.x - pt.px, s.y - pt.py) < s.r + 26 * dpr) catchStar(s); }); return; }
        if (!st.live) return;
        if (st.mode === "swing"){ pumpPress(pt.x < st.swing.rp.ax ? -1 : 1); return; }   // tap the side you're swinging toward
        if (st.mode !== "hang") return;
        // on a ledge, tapping the climber rests and chalks up
        if (st.at && st.at.kind === "ledge" && Math.abs(pt.x - st.p.x) < 4.5 && pt.y > st.p.y - 1 && pt.y < st.p.y + 13){ startRest(); return; }
        const cd = pickAt(pt);
        if (cd){ if (cd.type === "hook" && st.hookCool > 0) return; commit(cd); return; }   // a hook spot: press and hold to aim
        const far = st.holds.find((h) => !h.gone && h.kind !== "summit" && dist(pt.x, pt.y, holdPt(st, h).x, holdPt(st, h).y) < 4.5);
        if (far){ pops.add(pt.px, pt.py, far.kind === "anchor" && st.hooks <= 0 ? "No hooks left" : "Too far!", "#FFFFFF"); st.wobble = .5; }
      };
      const onUp = () => { st.pumpDir = 0; if (!st.paused && st.mode === "aim" && st.aim.src === "ptr") shoot(); };
      const onMove = (e) => { if (e.pointerType !== "mouse" || st.mode !== "hang" || !st.live) { st.hover = null; return; } const cd = pickAt(toWorld(e)); st.hover = cd ? cd.ref : null; canvas.style.cursor = cd ? "pointer" : ""; };
      canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove);
      addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);

      /* --- start --- */
      buildLevel();
      K.countdown(hud.root, () => { if (dead) return; st.live = true; st.levelStart = st.clock; hint("start", "Arrows to climb, or tap a glowing peg"); });
      if (startAt > 0) later(1.4, () => { if (!st.ended) wallBanner(); });   // a later start still gets its "Wall N" banner
      raf = requestAnimationFrame(frame);
      /** test helper: jump the climber to this wall's summit */
      st.skip = () => { const s = st.holds.find((h) => h.kind === "summit"); st.from = { x:st.p.x, y:st.p.y }; st.target = s; st.tgt = { x:clamp(st.p.x, 16, 84), y:s.y }; st.t = 0; st.dur = .3; st.mode = "reach"; st.at = null; };
      return {
        st,
        stop(){
          dead = true; cancelAnimationFrame(raf); keys.dispose(); box.dispose();
          canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
          removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
          relBtn.remove(); st.timers = [];
        },
        pause(p){ st.paused = !!p; st.pumpDir = 0; },
      };
    },

    /* the gallery picture: mid-swing on a rope beside glowing pegs, the summit flag above */
    snapshot(canvas, c){
      const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round((r.width || 320) * d)); canvas.height = Math.max(1, Math.round((r.height || 200) * d));
      const ctx = canvas.getContext("2d"), V = makeView(canvas.width, canvas.height);
      const S = { c, th:themeFor(c), f:K.fx(c), art:artFor(c), sz:clamp(+c.size || 1, .75, 1.35), tm:1.3, top:70, live:false, mode:"swing", hooks:3, holds:[], ropes:[] };
      const mk = (kind, x, y, o) => Object.assign({ kind, x, y, crack:-1, gone:false, fall:0 }, o || {});
      S.holds = [mk("summit", 50, 70, { w:76 }), mk("peg", 67, 49, { gem:true }), mk("peg", 77, 38), mk("anchor", 56, 62), mk("peg", 22, 40), mk("ledge", 30, 29, { w:16 }), mk("peg", 84, 56, { pu:"star" }), mk("crumbly", 46, 31)];
      const rp = { ax:40, ay:59, len:18, ph:0 }; S.ropes = [rp];
      S.swing = { rp, L:18, th:.62, w:1.1 }; S.p = { x:rp.ax + 18 * Math.sin(.62), y:rp.ay - 18 * Math.cos(.62) };
      V.cam = 70 + 17 - V.vh;
      const cands = S.holds.filter((h) => h.kind === "peg" && dist(h.x, h.y, S.p.x, S.p.y) < REACH + 8).map((h) => ({ ref:h, type:"reach" }));
      cands.push({ ref:S.holds[3], type:"hook" });
      render(ctx, V, S, cands); K.finish(ctx, V.W, V.H);
    },
    supports:{ startAt:true, big:true },   // optional config fields this game understands
  };
})();

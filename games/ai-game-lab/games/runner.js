/* AI Game Maker: "Golden Door Dash" (type "runner"), a 2D canvas side-scrolling obstacle course.
   Run and jump through a themed course, grab the world's collectibles (stars, gems, pearls, drops, acorns, petals),
   chain them into combos, pick up power-ups, and walk into the glowing golden door to clear each level.
   Hazards and gaps send the hero back to the last checkpoint flag and cost a heart (3 hearts; level 1 is easy).
   The last level ends with a "Final sprint" star shower. Hero: "Zippy", a round explorer robot drawn with paths.
   c.count = collectibles per level (default 20, 5-40), c.seconds = optional time limit per level. Silent.
   Optional: c.startAt = first level (0-based), c.big = courses about 40% longer (same collectible count). */
(function(){
  "use strict";
  const K = AGM.kit;
  const TYPE = "runner";
  const TAU = Math.PI * 2;
  const STEP = 1 / 120;                       // fixed physics step (seconds)
  const GRAV = 2100, JUMP = 700, SPRING = 1000, MAXFALL = 950;
  const PIT_Y = 250;                          // falling below this = back to the checkpoint
  const CAM_BOTTOM = 225;                     // the camera never looks deeper than this
  const HEARTS = 3;

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (k, dt) => 1 - Math.exp(-k * dt);
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const approach = (v, to, d) => v < to ? Math.min(to, v + d) : Math.max(to, v - d);
  function rng(seed){ let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hashStr(str){ let h = 2166136261; for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const toHex = (a) => "#" + a.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, k) => { const A = rgb(a), B = rgb(b); return toHex(A.map((v, i) => v + (B[i] - v) * k)); };
  const gray = (hex) => { const [r, g, b] = rgb(hex), l = .3 * r + .59 * g + .11 * b; return toHex([r, g, b].map((x) => l + (x - l) * .3)); };
  const A = K.hexA;
  function rrect(ctx, x, y, w, h, r){ r = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function starPath(ctx, x, y, R, r, n, rot){ ctx.beginPath(); for (let i = 0; i < n * 2; i++){ const a = (rot || 0) + i * Math.PI / n - Math.PI / 2, d = i % 2 ? r : R; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } ctx.closePath(); }
  function circle(ctx, x, y, r, fill){ ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
  const reducedMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ---------- per-world look: what the collectible, hazard, roller and blocks are ---------- */
  const WORLDS = {
    space:     { word:"Stars",  orb:"star",  haz:"crystal", roll:"meteor", block:"rock",  hz:[44, 30] },
    sky:       { word:"Gems",   orb:"gem",   haz:"storm",   roll:"puff",   block:"cloud", hz:[50, 28] },
    river:     { word:"Pearls", orb:"pearl", haz:"goo",     roll:"log",    block:"dock",  hz:[64, 12] },
    hills:     { word:"Drops",  orb:"drop",  haz:"bush",    roll:"log",    block:"grass", hz:[46, 30] },
    treehouse: { word:"Acorns", orb:"acorn", haz:"bramble", roll:"cone",   block:"wood",  hz:[48, 28] },
    pinwheel:  { word:"Petals", orb:"petal", haz:"thistle", roll:"hay",    block:"field", hz:[40, 34] },
  };
  const RAINBOW = ["#FF7A8A", "#FFB36B", "#FFE66B", "#86E07A", "#6FC7FF", "#B497FF"];
  /* Power-ups: each has a glowing bubble icon and a timer ring in the corner. */
  const POWERS = {
    magnet: { color:"#FF5C7A", secs:8,  label:"Magnet!" },
    shield: { color:"#5CE1FF", secs:14, label:"Shield!" },
    double: { color:"#FFD23F", secs:9,  label:"Double points!" },
    boots:  { color:"#7CFF6B", secs:9,  label:"Super jump!" },
  };
  /* Zippy's colors never change between worlds (glow only adds a neon rim). */
  const HC = { body:"#F7F5FF", shade:"#CFC8EE", line:"#241D4A", visor:"#16123A", eye:"#7DF9FF", scarf:"#FF5A5F", stripe:"#FFC94A", shoe:"#2F7DF6", sole:"#FFFFFF", ear:"#2EC4B6", bulb:"#FFD23F", leg:"#3B3566" };

  function makeGame(c){
    const th = K.theme(c), F = K.fx(c), plain = !!c.plain, pc = plain ? gray : (x) => x;
    const world = WORLDS[c.world] ? c.world : "space";
    const sm = K.speedMult(c) * (F.calm ? .85 : 1), levels = clamp(Math.round(c.levels || 3), 1, 5);
    return { c, world, ws:WORLDS[world], fx:F, plain, sm, RUN:250 * sm,
      start:clamp(Math.round(+c.startAt || 0), 0, levels - 1),   /* c.startAt: begin on this level (0-based) */
      big:!!c.big,                                                /* c.big: every course about 40% longer */
      P:{ th, pc, edge:world === "sky" ? th.neon2 : th.neon, wood:pc("#C08A52"), woodD:pc("#6E4526"), leaf:pc("#46B45E"), leafD:pc("#2A7A3C"),
        dirt:pc("#9C6B3C"), dirt2:pc("#B07C48"), rainbow:RAINBOW.map(pc), power:(k) => pc(POWERS[k].color) },
      levels, count:clamp(Math.round(c.count || 20), 5, 40),
      seconds:c.seconds ? clamp(Math.round(c.seconds), 15, 900) : null, s:clamp(+c.size || 1, .8, 1.3),
      time:0, lt:0, cam:{ x:0, y:0, look:0, ty:0, shake:0 }, W:640, H:400, dpr:1, sc:1, viewW:640, viewH:420, baseCamY:-300,
      parts:K.particles(), pops:K.popups(), rain:[] };
  }
  /* World units: the view is ~420 units tall in landscape; a phone in portrait shows 560 units across. */
  function setView(G){ const port = G.H > G.W; G.sc = Math.min(G.H / 380, G.W / (port ? 520 : 600)); G.viewW = G.W / G.sc; G.viewH = G.H / G.sc; G.baseCamY = Math.min(-G.viewH * .66, CAM_BOTTOM - G.viewH); }

  /* ---------- level building: a recipe of course pieces, laid out left to right with a seed ---------- */
  const RECIPES = [
    ["run", "gap", "stairs", "cp", "hazard", "floats", "cp", "spring", "gap"],
    ["run", "gap", "mover", "cp", "crumble", "hazard", "stairs", "cp", "log", "floats", "spring", "gap"],
    ["run", "floats", "mover", "cp", "log", "crumble", "gap", "cp", "spring", "moverV", "hazard", "stairs", "cp", "crumble", "gap"],
  ];
  const NEWS = ["Arrows or A/D to run, Up/W/Space to jump", "New: moving rafts and wobbly ledges!", "New: elevators! Ride them up.", "Longer course, bigger gaps!", "The last and trickiest course!"];
  const POOL = ["gap", "stairs", "hazard", "floats", "spring", "mover", "moverV", "crumble", "log"];
  function recipe(li, R){
    if (RECIPES[li]) return RECIPES[li];
    const out = ["run"]; let last = "";
    for (let i = 1, n = 14 + li * 2; i < n; i++){
      if (i % 4 === 0){ out.push("cp"); continue; }
      let p; do { p = POOL[Math.floor(R() * POOL.length)]; } while (p === last);
      out.push(p); last = p;
    }
    out.push("gap"); return out;
  }
  function buildLevel(G, li){
    const R = rng(hashStr(G.world + ":" + li) + li * 977), d = li, reach = G.RUN * .66, hz = G.ws.hz, wide = Math.max(1, G.sm);   /* faster runs get wider ledges */
    const L = { plats:[], pads:[], haz:[], rolls:[], cands:[], gems:[], powSpots:[], flags:[], orbs:[], powers:[], w:0, door:null, sprintX:0 };
    let x = 0, id = 0;
    const ground = (x0, w, top) => L.plats.push({ id:id++, x:x0, y:top || 0, w, h:700, solid:true, kind:"ground" });
    const plat = (x0, y, w, kind, extra) => { const p = Object.assign({ id:id++, x:x0, y, w, h:16, solid:false, kind:kind || "float", dx:0, dy:0 }, extra); L.plats.push(p); return p; };
    const cand = (cx, cy) => L.cands.push({ x:cx, y:cy });
    const arc = (x0, x1, y0, ht, n) => { for (let i = 0; i < n; i++){ const u = (i + .5) / n; cand(lerp(x0, x1, u), y0 - Math.sin(u * Math.PI) * ht); } };
    const line = (x0, x1, y, n) => { for (let i = 0; i < n; i++) cand(lerp(x0, x1, (i + .5) / n), y); };
    const P = {
      run(){ const w = 260 + R() * 120; ground(x, w); line(x + 40, x + w - 40, -30, 3); x += w; },
      gap(){ const g = reach * Math.min(.72, .42 + .1 * d) * (.92 + R() * .16); arc(x - 10, x + g + 10, -40, 60, 3); x += g; ground(x, 200); line(x + 60, x + 160, -30, 2); x += 200; },
      stairs(){ const n = d < 1 ? 3 : 4, sw = 66, rise = 36;
        for (let i = 0; i < n; i++){ ground(x + i * sw, sw + (i === n - 1 ? 90 : 0), -(i + 1) * rise); cand(x + i * sw + sw / 2, -(i + 1) * rise - 28); }
        const ex = x + n * sw + 90; L.gems.push({ x:ex - 45, y:-n * rise - 85 }); ground(ex, 320); line(ex + 80, ex + 260, -30, 2); x = ex + 320; },
      hazard(){ const w = 360; ground(x, w); L.haz.push({ x:x + w / 2 - hz[0] / 2, y:-hz[1], w:hz[0], h:hz[1], nm:0 }); arc(x + w / 2 - 80, x + w / 2 + 80, -40, 55, 3); x += w; },
      floats(){ const n = 3 + (d >= 2 ? 1 : 0), pw = (100 - d * 5) * wide, hs = [-50, -95, -60, -105]; let px = x, hi = null;
        for (let i = 0; i < n; i++){ px += reach * (.34 + .05 * d) * (.9 + R() * .2); plat(px, hs[i], pw); cand(px + pw / 2 - 18, hs[i] - 28); cand(px + pw / 2 + 18, hs[i] - 28); if (!hi || hs[i] < hi.y) hi = { x:px + pw / 2, y:hs[i] }; px += pw; }
        L.gems.push({ x:hi.x, y:hi.y - 100 }); px += reach * .2; ground(px, 220); x = px + 220; },   /* a short last hop: overshooting the last ledge still lands */
      mover(){ const pw = 100, Pw = 300 + 30 * d; plat(x + Pw / 2 - pw / 2, -20, pw, "move", { bx:x + Pw / 2 - pw / 2, by:-20, ax:(Pw - pw) / 2 - 8, ay:0, sp:.9 + .06 * d, ph:-Math.PI / 2 });
        line(x + 50, x + Pw - 50, -75, 3); x += Pw; ground(x, 200); x += 200; },
      moverV(){ const pw = 100, Pw = 230; plat(x + Pw / 2 - pw / 2, -80, pw, "move", { bx:x + Pw / 2 - pw / 2, by:-80, ax:0, ay:70, sp:1 + .06 * d, ph:Math.PI / 2 });
        ground(x + Pw, 200, -120); line(x + Pw + 40, x + Pw + 160, -150, 3); L.powSpots.push({ x:x + Pw / 2, y:-235 }); x += Pw + 200; ground(x, 300); x += 300; },
      crumble(){ const n = d < 2 ? 3 : 4, pw = 96 * wide; let px = x;   /* spaced so a full jump lands on the next one */
        for (let i = 0; i < n; i++){ px += reach * (.42 + .04 * d); const y = -30 - (d >= 3 ? (i % 2) * 25 : 0); plat(px, y, pw, "crumble", { st:0, tm:0, oy:0, vy:0, fade:0 }); cand(px + pw / 2, y - 30); px += pw; }
        px += reach * .25; ground(px, 200); x = px + 200; },
      spring(){ ground(x, 150); L.pads.push({ x:x + 98, y:0, w:48, sq:0 }); arc(x + 40, x + 120, -50, 30, 2);   /* the pad sits against the ledge wall */ const lx = x + 150; ground(lx, 240, -175); line(lx + 40, lx + 200, -205, 3);
        L.powSpots.push({ x:lx + 120, y:-270 }); x = lx + 240; ground(x, 380); line(x + 200, x + 320, -30, 2); x += 380; },   /* long landing after the high ledge */
      log(){ const w = 480; ground(x, w); L.rolls.push({ x0:x + 90, x1:x + w - 60, x:x + w - 60, y:-16, r:16, dir:-1, rot:0, nm:0 }); arc(x + 120, x + w - 80, -45, 50, 3); x += w; },
      cp(){ ground(x, 170); L.flags.push({ x:x + 85, y:0, on:false }); L.powSpots.push({ x:x + 85, y:-95 }); x += 170; },
    };
    ground(-240, 540); x = 300;
    const rec = recipe(li, R);
    rec.slice(0, -1).forEach((k) => P[k]());
    /* c.big: keep adding pieces from this level's own mix (a checkpoint first, then one every 4) until the course is ~40% longer */
    if (G.big){ const mixIn = rec.filter((k) => k !== "run" && k !== "cp"), goal = x * 1.4 + 340; let last   /* +340: the last gap and door run (~860) grow too */ = rec[rec.length - 2];
      for (let i = 0; x < goal; i++){
        if (i % 4 === 0){ P.cp(); continue; }
        let p; do { p = mixIn[Math.floor(R() * mixIn.length)]; } while (p === last && mixIn.length > 1);
        P[p](); last = p;
      } }
    P[rec[rec.length - 1]]();
    L.sprintX = x - 200;                                       // the final sprint starts near the end
    ground(x, 560); L.door = { x:x + 300, y:-128, w:88, h:128, open:0 }; L.w = x + 560;
    /* pick exactly c.count collectibles spread evenly along the course */
    const C = L.cands.sort((a, b) => a.x - b.x), N = G.count;
    for (let k = 0, n0 = C.length; C.length < N; k++){ const b = C[k % n0]; C.push({ x:b.x + (k % 2 ? 12 : -12), y:b.y - 34 }); }
    C.sort((a, b) => a.x - b.x);
    for (let i = 0; i < N; i++){ const o = C[Math.floor((i + .5) * C.length / N)]; L.orbs.push({ x:o.x, y:o.y, got:false, vx:0, vy:0 }); }
    L.gems.forEach((g) => { g.got = false; });
    /* power-ups in hard spots: 2 on level 1, more later */
    const kinds = ["shield", "magnet", "double", "boots"], np = Math.min(L.powSpots.length, 2 + Math.floor(li / 2));
    for (let i = 0; i < np; i++){ const s = L.powSpots[Math.floor((i + .5) * L.powSpots.length / np)]; L.powers.push({ x:s.x, y:s.y, kind:kinds[(i + li) % 4], got:false }); }
    return L;
  }

  /* ---------- the hero: "Zippy", a round explorer robot with a visor, scarf and sneakers ---------- */
  function makeHero(G){
    const s = G.s, h = { s, w:24 * s, h:34 * s, x:0, y:0, vx:0, vy:0, face:1, onGround:true, ref:null, coyote:0, buffer:0, springing:false,
      state:"ready", stT:0, inv:0, wob:0, alpha:1, appear:0, phase:0, landT:0, blinkT:2.5, blink:0, ant:0, antV:0, scarf:[], trailT:0, shrink:1 };
    for (let i = 0; i < 5; i++) h.scarf.push({ x:0, y:0, px:0, py:0 });
    return h;
  }
  function placeHero(h, x, feetY){ h.x = x - h.w / 2; h.y = feetY - h.h; h.vx = h.vy = 0; h.onGround = false; h.ref = null; resetScarf(h); }
  const scarfAnchor = (h) => ({ x:h.x + h.w / 2 - h.face * 9 * h.s, y:h.y + h.h - 14 * h.s });
  function resetScarf(h){ const a = scarfAnchor(h); h.scarf.forEach((p, i) => { p.x = p.px = a.x - h.face * i * 4.5 * h.s; p.y = p.py = a.y + i * 1.5 * h.s; }); }
  /* the scarf tail is a tiny rope (verlet) so it trails behind with motion */
  function updScarf(G, h, dt){
    const a = scarfAnchor(h), seg = 3.8 * h.s, pts = h.scarf, run = clamp(Math.abs(h.vx) / 150, 0, 1), ax = -h.face * (90 + 260 * run) + (G.fx.wind ? 160 : 0), dt2 = dt * dt, floor = h.y + h.h - 3 * h.s;
    pts[0].x = a.x; pts[0].y = a.y;
    for (let i = 1; i < pts.length; i++){
      const p = pts[i], vx = (p.x - p.px) * .9, vy = (p.y - p.py) * .9; p.px = p.x; p.py = p.y;
      p.x += vx + ax * dt2; p.y += vy + (260 - 180 * run) * dt2 + Math.sin(G.time * 13 + i * 1.3) * .05 * run;
    }
    for (let k = 0; k < 3; k++) for (let i = 1; i < pts.length; i++){ const p = pts[i], q = pts[i - 1], dx = p.x - q.x, dy = p.y - q.y, dd = Math.hypot(dx, dy) || 1, f = (dd - seg) / dd; p.x -= dx * f; p.y -= dy * f; if (p.y > floor) p.y = floor; }
  }
  function drawScarfTail(ctx, h){
    const pts = h.scarf, path = () => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2); const e = pts[pts.length - 1]; ctx.lineTo(e.x, e.y); };
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = HC.line; ctx.lineWidth = 6.4 * h.s; path(); ctx.stroke();
    ctx.strokeStyle = HC.scarf; ctx.lineWidth = 4.4 * h.s; path(); ctx.stroke();
    ctx.strokeStyle = HC.stripe; ctx.lineWidth = 1.4 * h.s; ctx.setLineDash([2 * h.s, 4 * h.s]); path(); ctx.stroke();
    ctx.restore();
  }
  function drawHero(ctx, G, h){
    const t = G.time, s = h.s, th = G.P.th, air = !h.onGround && (h.state === "play" || h.state === "fall");
    const moving = h.onGround && Math.abs(h.vx) > 25, sad = h.state === "oops" || h.state === "out";
    let sx = 1, sy = 1;
    if (h.landT > 0){ const k = h.landT / .14; sy -= .11 * k; sx += .09 * k; }
    else if (air && h.vy < 0){ sy += .05; sx -= .04; }
    else if (!moving && h.onGround) sy += .02 * Math.sin(t * 2.6);
    sx *= h.shrink; sy *= h.shrink;
    /* pose: feet positions, arm angles (0 = hanging, + = forward), body bob and lean */
    let f0 = [4, 0], f1 = [-4, 0], a0 = .25, a1 = -.25, bob = 0, lean = 0;
    if (air){
      if (h.vy < 0){ f0 = [6, -7]; f1 = [-5, -1]; a0 = 2.7; a1 = -1.2; }
      else { const fl = Math.sin(t * 16) * .22; f0 = [3, 1]; f1 = [-3, 1]; a0 = 2.4 + fl; a1 = -2.4 - fl; }
    } else if (moving || h.state === "door"){
      const p = h.phase; f0 = [Math.sin(p) * 6.5, -Math.max(0, Math.cos(p)) * 5]; f1 = [Math.sin(p + Math.PI) * 6.5, -Math.max(0, Math.cos(p + Math.PI)) * 5];
      a0 = -Math.sin(p) * .9; a1 = Math.sin(p) * .9; bob = -Math.abs(Math.sin(p)) * 1.6; lean = .1 * clamp(Math.abs(h.vx) / G.RUN, 0, 1);
    } else if (sad){ const fl = Math.sin(t * 22) * .5; a0 = 2 + fl; a1 = -2 - fl; }
    ctx.save();
    ctx.globalAlpha *= h.alpha * (h.appear > 0 ? 1 - h.appear / .35 : 1);
    drawScarfTail(ctx, h);
    ctx.translate(h.x + h.w / 2, h.y + h.h);
    if (h.wob > 0) ctx.rotate(Math.sin(h.wob * 26) * .22);
    ctx.scale(h.face * s * sx, s * sy); ctx.rotate(lean);
    const arm = (x0, y0, a, back) => { const ex = x0 + Math.sin(a) * 7.5, ey = y0 + Math.cos(a) * 7.5; ctx.lineCap = "round"; ctx.strokeStyle = HC.line; ctx.lineWidth = 4.4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ex, ey); ctx.stroke(); ctx.strokeStyle = back ? "#1E8F86" : HC.ear; ctx.lineWidth = 2.6; ctx.stroke(); ctx.beginPath(); ctx.arc(ex, ey, 2.8, 0, TAU); ctx.fillStyle = back ? HC.shade : HC.body; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = HC.line; ctx.stroke(); };
    const leg = (hx, hy, f) => { ctx.lineCap = "round"; ctx.strokeStyle = HC.leg; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(f[0], f[1] - 2); ctx.stroke(); rrect(ctx, f[0] - 3.5, f[1] - 4.6, 9, 4.6, 2.3); ctx.fillStyle = HC.shoe; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = HC.line; ctx.stroke(); ctx.fillStyle = HC.sole; ctx.fillRect(f[0] - 3.2, f[1] - 1.5, 8.4, 1.4); circle(ctx, f[0] + 3.3, f[1] - 3.2, .9, "rgba(255,255,255,.7)"); };
    arm(-2, -17 + bob, a1, true);
    leg(-3.5, -9 + bob, f1); leg(3.5, -9 + bob, f0);
    ctx.save(); ctx.translate(0, bob);
    /* round body with a soft light */
    const g = ctx.createRadialGradient(-4, -28, 2, 0, -22, 17); g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, "#D9D3F2");
    ctx.beginPath(); ctx.ellipse(0, -22, 13, 13.5, 0, 0, TAU);
    if (G.fx.glow){ ctx.shadowColor = th.neon; ctx.shadowBlur = 16 * G.sc; }
    ctx.fillStyle = g; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6; ctx.strokeStyle = HC.line; ctx.stroke();
    if (G.fx.glow){ ctx.beginPath(); ctx.ellipse(0, -22, 14.4, 14.9, 0, 0, TAU); ctx.strokeStyle = A(th.neon, .9); ctx.lineWidth = 1.3; ctx.stroke(); }
    /* scarf band and knot */
    ctx.save(); ctx.beginPath(); ctx.ellipse(0, -22, 13, 13.5, 0, 0, TAU); ctx.clip();
    ctx.fillStyle = HC.scarf; ctx.fillRect(-14, -15.5, 28, 6); ctx.fillStyle = HC.stripe; ctx.fillRect(-14, -13.4, 28, 1.4); ctx.restore();
    /* side ear disc */
    circle(ctx, -10.6, -24.5, 3.7, HC.ear); ctx.lineWidth = 1.2; ctx.stroke(); circle(ctx, -10.6, -24.5, 1.3, "#FFFFFF");
    /* visor with big friendly eyes */
    rrect(ctx, -6.5, -32.5, 18.5, 14, 6.5); ctx.fillStyle = HC.visor; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = HC.line; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-1.5, -29.5, 3.6, 1.6, -.3, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.fill();
    ctx.strokeStyle = HC.eye; ctx.fillStyle = HC.eye; ctx.lineWidth = 1.4; ctx.lineCap = "round";
    ctx.shadowColor = HC.eye; ctx.shadowBlur = 6 * G.sc;
    const happy = h.state === "door" || h.state === "won";
    [[.8, -25.4], [7.8, -25.4]].forEach(([ex, ey], i) => {
      if (sad){ ctx.beginPath(); const k = i ? -1 : 1; ctx.moveTo(ex - 1.8 * k, ey - 2); ctx.lineTo(ex + 1.4 * k, ey); ctx.lineTo(ex - 1.8 * k, ey + 2); ctx.stroke(); }
      else if (happy){ ctx.beginPath(); ctx.arc(ex, ey + 1, 2.2, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
      else { const ry = (air && h.vy > 0 ? 3.8 : 3.3) * (1 - h.blink * .85); ctx.beginPath(); ctx.ellipse(ex, ey, 2.3, Math.max(.4, ry), 0, 0, TAU); ctx.fill(); }
    });
    ctx.shadowBlur = 0;
    if (!sad && !happy && h.blink < .5){ circle(ctx, 1.5, -26.6, .9, "#FFFFFF"); circle(ctx, 8.5, -26.6, .9, "#FFFFFF"); }
    ctx.beginPath(); if (air && h.vy > 200) ctx.arc(4.4, -20.6, 1.2, 0, TAU); else ctx.arc(4.4, -21.6, 2.2, Math.PI * .15, Math.PI * .85); ctx.lineWidth = 1.1; ctx.stroke();
    /* springy antenna with a glowing bulb */
    const bx = -1, by = -35, tx = bx + Math.sin(h.ant) * 8, ty = by - Math.cos(h.ant) * 8;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx, by - 4, tx, ty); ctx.strokeStyle = HC.line; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.shadowColor = HC.bulb; ctx.shadowBlur = 8 * G.sc; circle(ctx, tx, ty, 2.7, HC.bulb); ctx.shadowBlur = 0; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    arm(2, -17 + bob, a0, false);
    ctx.restore();
    /* shield bubble / respawn ring */
    const cx = h.x + h.w / 2, cy = h.y + h.h / 2;
    if (G.pow && G.pow.shield > 0){ const p = .5 + .5 * Math.sin(t * 3); ctx.save(); ctx.globalAlpha = .55 + .15 * p; ctx.beginPath(); ctx.arc(cx, cy - 2, 27 * s, 0, TAU); const sg = ctx.createRadialGradient(cx - 8, cy - 12, 2, cx, cy, 27 * s); sg.addColorStop(0, "rgba(255,255,255,.35)"); sg.addColorStop(1, A(G.P.power("shield"), .28)); ctx.fillStyle = sg; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = G.P.power("shield"); ctx.stroke(); ctx.restore(); }
    if (h.inv > 0){ ctx.save(); ctx.globalAlpha = clamp(h.inv, 0, 1) * .6; ctx.beginPath(); ctx.arc(cx, cy, (22 + (1.2 - h.inv) * 18) * s, 0, TAU); ctx.strokeStyle = th.neon; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
  }

  /* ---------- world blocks: ground runs and floating platforms, themed per world, with neon top edges ---------- */
  function edge(ctx, G, x, y, w){ K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(x + 5, y + .5); ctx.lineTo(x + w - 5, y + .5); }, G.P.edge, G.fx.calm ? 1.4 : 2); }
  const BOT = 300;
  const GROUND = {
    rock(ctx, G, p, x, y, w){ const th = G.P.th, g = ctx.createLinearGradient(0, y, 0, y + 220); g.addColorStop(0, mix(th.ground, th.wall, .45)); g.addColorStop(.2, th.ground); g.addColorStop(1, mix(th.ground, "#000000", .55));
      ctx.fillStyle = g; rrect(ctx, x, y, w, BOT - y, 7); ctx.fill();
      if (!G.plain){ const r = rng(p.id * 977 + 3); for (let i = 0; i < w / 55; i++){ const cx = x + 12 + r() * (w - 24), cy = y + 18 + r() * 60, rr = 4 + r() * 9; ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * .5, 0, 0, TAU); ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fill(); ctx.beginPath(); ctx.ellipse(cx, cy + 1.5, rr, rr * .4, 0, 0, Math.PI); ctx.strokeStyle = A(th.wall, .6); ctx.lineWidth = 1; ctx.stroke(); } }
      ctx.fillStyle = mix(th.wall, "#FFFFFF", .15); rrect(ctx, x, y, w, 6, 4); ctx.fill(); edge(ctx, G, x, y, w); },
    cloud(ctx, G, p, x, y, w){ const th = G.P.th, g = ctx.createLinearGradient(0, y, 0, y + 170); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.5, mix("#FFFFFF", th.wall, .45)); g.addColorStop(1, A(th.wall, 0));
      ctx.fillStyle = g; ctx.fillRect(x, y + 5, w, 170);
      if (!G.plain){ const r = rng(p.id * 53 + 1); for (let cx = x + 20; cx < x + w - 10; cx += 38){ const cy = y + 34 + r() * 40, rr = 16 + r() * 10;   /* soft puffs inside the cloud */
        circle(ctx, cx, cy, rr, A(th.wall, .16)); circle(ctx, cx - rr * .3, cy - rr * .35, rr * .55, "rgba(255,255,255,.5)"); } }
      ctx.fillStyle = "#FFFFFF"; for (let cx = x + 10; cx < x + w - 4; cx += 22) { ctx.beginPath(); ctx.arc(cx, y + 9, 12, Math.PI, TAU); ctx.fill(); }
      [x, x + w].forEach((ex) => { for (let k = 0; k < 4; k++) circle(ctx, ex, y + 14 + k * 22, 11 - k * 1.5, A("#FFFFFF", .9 - k * .2)); });
      edge(ctx, G, x, y, w); },
    dock(ctx, G, p, x, y, w){ const P = G.P;
      ctx.fillStyle = P.woodD; for (let px = x + 8; px < x + w - 6; px += 56) ctx.fillRect(px, y + 12, 9, BOT - y);
      if (y < -2){ ctx.fillStyle = P.wood; ctx.fillRect(x, y + 12, w, -y); ctx.strokeStyle = P.woodD; ctx.lineWidth = 2;
        for (let cy = y + 12; cy < 10; cy += 36) for (let cx = x; cx < x + w - 4; cx += 36){ const cw = Math.min(36, x + w - cx), ch = Math.min(36, 12 - cy); ctx.strokeRect(cx + 1, cy + 1, cw - 2, ch - 2); if (!G.plain && cw > 20 && ch > 20){ ctx.beginPath(); ctx.moveTo(cx + 4, cy + 4); ctx.lineTo(cx + cw - 4, cy + ch - 4); ctx.moveTo(cx + cw - 4, cy + 4); ctx.lineTo(cx + 4, cy + ch - 4); ctx.stroke(); } } }
      rrect(ctx, x, y, w, 13, 4); ctx.fillStyle = mix(P.wood, "#FFFFFF", .15); ctx.fill(); ctx.fillStyle = P.woodD; ctx.fillRect(x + 2, y + 11, w - 4, 3);
      ctx.strokeStyle = A(P.woodD, .7); ctx.lineWidth = 1.2; ctx.beginPath(); for (let sx = x + 24; sx < x + w - 4; sx += 24){ ctx.moveTo(sx, y + 2); ctx.lineTo(sx, y + 11); } ctx.stroke();
      edge(ctx, G, x, y, w); },
    grass(ctx, G, p, x, y, w){ const th = G.P.th, rb = G.P.rainbow;
      ctx.save(); rrect(ctx, x, y, w, BOT - y, 9); ctx.clip();
      for (let k = 0; y + 8 + k * 16 < BOT; k++){ ctx.fillStyle = mix(rb[k % 6], th.fog, .25 + Math.min(.5, k * .06)); ctx.fillRect(x, y + 8 + k * 16, w, 16); }
      ctx.restore();
      ctx.fillStyle = th.ground; rrect(ctx, x, y, w, 11, 6); ctx.fill(); for (let cx = x + 8; cx < x + w - 4; cx += 14){ ctx.beginPath(); ctx.arc(cx, y + 10, 5.5, 0, Math.PI); ctx.fill(); }
      edge(ctx, G, x, y, w); },
    wood(ctx, G, p, x, y, w){ const th = G.P.th, P = G.P;
      ctx.fillStyle = mix(th.ground, "#000000", .38); ctx.fillRect(x + 6, y + 12, w - 12, BOT - y);
      if (!G.plain){ ctx.strokeStyle = A("#000000", .25); ctx.lineWidth = 2; ctx.beginPath(); for (let bx = x + 16; bx < x + w - 10; bx += 18){ ctx.moveTo(bx, y + 16); ctx.bezierCurveTo(bx + 4, y + 60, bx - 4, y + 110, bx + 2, BOT); } ctx.stroke(); }
      rrect(ctx, x, y, w, 14, 5); ctx.fillStyle = th.wall; ctx.fill(); ctx.strokeStyle = th.ground; ctx.lineWidth = 1.4; ctx.beginPath(); for (let sx = x + 30; sx < x + w - 6; sx += 30){ ctx.moveTo(sx, y + 1); ctx.lineTo(sx, y + 13); } ctx.stroke();
      if (!G.plain) [x + 4, x + w - 4].forEach((lx, i) => { for (let k = 0; k < 3; k++){ ctx.beginPath(); ctx.ellipse(lx + (i ? -1 : 1) * k * 6, y + 2 - k * 2, 7, 4, (i ? -.5 : .5) + k * .3, 0, TAU); ctx.fillStyle = k % 2 ? P.leafD : P.leaf; ctx.fill(); } });
      edge(ctx, G, x, y, w); },
    field(ctx, G, p, x, y, w){ const th = G.P.th, P = G.P;
      ctx.fillStyle = P.dirt; rrect(ctx, x, y, w, BOT - y, 6); ctx.fill();
      if (!G.plain){ ctx.fillStyle = P.dirt2; for (let gy = 0; gy < 5; gy++) for (let gx = (gy % 2) * 20; gx < w - 10; gx += 40) ctx.fillRect(x + gx + 4, y + 16 + gy * 20, 16, 16); }
      ctx.fillStyle = th.ground; rrect(ctx, x, y, w, 12, 5); ctx.fill();
      ctx.fillStyle = mix(th.ground, "#000000", .2); ctx.beginPath(); for (let gx = x + 4; gx < x + w - 6; gx += 9){ ctx.moveTo(gx, y + 12); ctx.lineTo(gx + 3, y + 18 + (gx % 3) * 2); ctx.lineTo(gx + 6, y + 12); } ctx.fill();
      edge(ctx, G, x, y, w); },
  };
  const FLOAT = {
    rock(ctx, G, p, x, y, w){ const th = G.P.th, r = rng(p.id * 131 + 7), n = Math.max(3, Math.round(w / 20));
      ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + w - 6, y); ctx.quadraticCurveTo(x + w, y, x + w, y + 6);
      for (let i = n - 1; i >= 1; i--) ctx.lineTo(x + w * i / n, y + 14 + r() * 16);
      ctx.lineTo(x, y + 6); ctx.quadraticCurveTo(x, y, x + 6, y); ctx.closePath();
      const g = ctx.createLinearGradient(0, y, 0, y + 30); g.addColorStop(0, th.wall); g.addColorStop(1, mix(th.ground, "#000000", .3)); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = A("#000000", .3); ctx.lineWidth = 1.2; ctx.stroke();
      if (!G.plain){ circle(ctx, x + w * .3, y + 10, 3.5, "rgba(0,0,0,.25)"); circle(ctx, x + w * .7, y + 13, 2.5, "rgba(0,0,0,.25)"); }
      edge(ctx, G, x, y, w); },
    cloud(ctx, G, p, x, y, w){ const th = G.P.th;
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + 16, w / 2, 7, 0, 0, TAU); ctx.fillStyle = A(th.wall, .55); ctx.fill();
      rrect(ctx, x, y + 2, w, 14, 7); ctx.fillStyle = "#FFFFFF"; ctx.fill();
      const n = Math.max(2, Math.round(w / 26)); for (let i = 0; i < n; i++) circle(ctx, x + 12 + i * (w - 24) / (n - 1), y + 5, 9 + (i % 2) * 3, "#FFFFFF");
      edge(ctx, G, x, y, w); },
    dock(ctx, G, p, x, y, w){ const P = G.P, cx = x + w / 2, cy = y + 6, bobY = Math.sin(G.time * 2 + p.id) * .8;
      ctx.beginPath(); ctx.ellipse(cx, cy + 6, w / 2 + 6, 5, 0, 0, TAU); ctx.strokeStyle = A("#FFFFFF", .3); ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy + bobY); ctx.ellipse(cx, cy + bobY, w / 2 + 4, 8.5, 0, .25, TAU - .25); ctx.closePath();
      ctx.fillStyle = p.kind === "crumble" ? mix(P.leaf, "#E8D35A", .45) : P.leaf; ctx.fill(); ctx.strokeStyle = P.leafD; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = A(P.leafD, .6); ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < 5; k++){ const a = .7 + k * 1.15; ctx.moveTo(cx, cy + bobY); ctx.lineTo(cx + Math.cos(a) * (w / 2 - 2), cy + bobY + Math.sin(a) * 6); } ctx.stroke();
      if (!G.plain && p.id % 3 === 0){ for (let k = 0; k < 5; k++){ ctx.beginPath(); ctx.ellipse(cx - w * .25 + Math.cos(k * 1.26) * 3, cy - 3 + bobY + Math.sin(k * 1.26) * 2, 3, 2, k * 1.26, 0, TAU); ctx.fillStyle = G.P.pc("#FF9EC4"); ctx.fill(); } circle(ctx, cx - w * .25, cy - 3 + bobY, 1.6, G.P.pc("#FFE45C")); }
      K.neon(ctx, () => { ctx.beginPath(); ctx.ellipse(cx, cy + bobY, w / 2 + 4, 8.5, 0, Math.PI + .3, TAU - .3); }, G.P.edge, 1.6); },
    grass(ctx, G, p, x, y, w){ const th = G.P.th, col = G.P.rainbow[p.id % 6];
      rrect(ctx, x, y, w, 22, 8); ctx.fillStyle = mix(col, th.fog, .2); ctx.fill(); ctx.fillStyle = A("#000000", .15); ctx.fillRect(x + 4, y + 16, w - 8, 4);
      ctx.fillStyle = th.ground; rrect(ctx, x, y, w, 9, 5); ctx.fill(); for (let cx = x + 7; cx < x + w - 4; cx += 13){ ctx.beginPath(); ctx.arc(cx, y + 8, 4.5, 0, Math.PI); ctx.fill(); }
      edge(ctx, G, x, y, w); },
    wood(ctx, G, p, x, y, w){ const P = G.P;
      if (p.kind === "crumble"){ /* an old rope-bridge plank run */
        ctx.strokeStyle = P.pc("#D9C08A"); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 4, y - 12); ctx.quadraticCurveTo(x + w / 2, y - 4, x + w + 4, y - 12); ctx.stroke();
        for (let px = x; px < x + w - 2; px += 14){ rrect(ctx, px + 1, y, 12, 9, 2); ctx.fillStyle = P.wood; ctx.fill(); ctx.strokeStyle = P.woodD; ctx.lineWidth = 1; ctx.stroke(); }
      } else {
        rrect(ctx, x, y + 1, w, 15, 7.5); const g = ctx.createLinearGradient(0, y, 0, y + 16); g.addColorStop(0, mix(P.wood, "#FFFFFF", .15)); g.addColorStop(1, P.woodD); ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = A(P.woodD, .8); ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < w / 30; k++){ const lx = x + 10 + k * 30; ctx.moveTo(lx, y + 6); ctx.lineTo(lx + 14, y + 6); ctx.moveTo(lx + 8, y + 11); ctx.lineTo(lx + 22, y + 11); } ctx.stroke();
        if (!G.plain) [x + 2, x + w - 2].forEach((lx, i) => { for (let k = 0; k < 3; k++){ ctx.beginPath(); ctx.ellipse(lx + (i ? 1 : -1) * k * 5, y + 4 + k * 3, 7, 3.8, (i ? .6 : -.6) + k * .4, 0, TAU); ctx.fillStyle = k % 2 ? P.leafD : P.leaf; ctx.fill(); } });
      }
      edge(ctx, G, x, y, w); },
    field(ctx, G, p, x, y, w){ const th = G.P.th, P = G.P;
      rrect(ctx, x, y, w, 24, 6); ctx.fillStyle = P.dirt; ctx.fill(); ctx.fillStyle = P.dirt2; for (let gx = 4; gx < w - 16; gx += 24) ctx.fillRect(x + gx, y + 12, 12, 8);
      ctx.fillStyle = th.ground; rrect(ctx, x, y, w, 10, 5); ctx.fill();
      if (!G.plain && p.id % 2 === 0){ ctx.strokeStyle = P.leafD; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x + w - 14, y); ctx.lineTo(x + w - 14, y - 8); ctx.stroke(); circle(ctx, x + w - 14, y - 9, 3, th.neon2); circle(ctx, x + w - 14, y - 9, 1.2, th.neon); }
      edge(ctx, G, x, y, w); },
  };
  function drawPlat(ctx, G, p){
    let x = p.x, y = p.y, alpha = 1;
    if (p.kind === "crumble"){ if (p.st === 3) return; if (p.st === 1) x += Math.sin(G.time * 60) * 1.3; if (p.st === 2){ y += p.oy; alpha = clamp(1 - p.oy / 160, 0, 1); } if (p.fade > 0) alpha = 1 - p.fade; }
    ctx.save(); ctx.globalAlpha *= alpha;
    (p.kind === "ground" ? GROUND : FLOAT)[G.ws.block](ctx, G, p, x, y, p.w);
    if (p.kind === "crumble"){ ctx.strokeStyle = A("#1A0B30", .65); ctx.lineWidth = 1.4; ctx.beginPath(); for (let k = 1; k < 3; k++){ const cx = x + p.w * k / 3; ctx.moveTo(cx, y + 1); ctx.lineTo(cx - 4, y + 5); ctx.lineTo(cx + 3, y + 9); ctx.lineTo(cx - 2, y + 13); } ctx.stroke(); }
    if (p.kind === "move"){ ctx.fillStyle = A(G.P.th.neon2, .75); const cx = x + p.w / 2, cy = y + 26;
      ctx.beginPath(); if (p.ay){ ctx.moveTo(cx - 5, cy); ctx.lineTo(cx, cy - 6); ctx.lineTo(cx + 5, cy); ctx.moveTo(cx - 5, cy + 4); ctx.lineTo(cx, cy + 10); ctx.lineTo(cx + 5, cy + 4); } else { ctx.moveTo(cx - 8, cy - 5); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 8, cy + 5); ctx.moveTo(cx + 8, cy - 5); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 8, cy + 5); } ctx.fill(); }
    ctx.restore();
  }

  /* ---------- hazards (gentle and silly, themed per world) and rollers ---------- */
  const HAZ = {
    crystal(ctx, G, x, y, w, h){ const th = G.P.th, base = y + h;
      [[.22, .62, .3], [.5, 1, .34], [.78, .75, .3]].forEach(([fx, fh, fw], i) => { const cx = x + w * fx, cw = w * fw, top = base - h * fh, col = i % 2 ? th.neon : th.neon2;
        ctx.beginPath(); ctx.moveTo(cx - cw / 2, base); ctx.lineTo(cx - cw / 2, top + cw * .5); ctx.lineTo(cx, top); ctx.lineTo(cx + cw / 2, top + cw * .5); ctx.lineTo(cx + cw / 2, base); ctx.closePath();
        const g = ctx.createLinearGradient(0, top, 0, base); g.addColorStop(0, mix(col, "#FFFFFF", .4)); g.addColorStop(1, mix(col, "#000000", .45)); ctx.fillStyle = g;
        ctx.shadowColor = col; ctx.shadowBlur = (6 + 4 * Math.sin(G.time * 3 + i)) * G.sc; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1; ctx.stroke(); });
      ctx.beginPath(); ctx.ellipse(x + w / 2, base, w / 2 + 2, 4, 0, 0, TAU); ctx.fillStyle = mix(th.ground, "#000000", .3); ctx.fill(); },
    storm(ctx, G, x, y, w, h){ const c = G.P.pc("#6B7896"), t = G.time;
      ctx.strokeStyle = G.P.pc("#8FD3FF"); ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.beginPath(); for (let i = 0; i < 4; i++){ const rx = x + 10 + i * (w - 20) / 3, ry = y + h * .62 + ((t * 1.4 + i * .27) % 1) * h * .4; ctx.moveTo(rx, ry); ctx.lineTo(rx - 1, ry + 4); } ctx.stroke();
      [[.3, .45, 10], [.55, .3, 13], [.78, .5, 9], [.5, .55, 12]].forEach(([fx, fy, r]) => { const g = ctx.createRadialGradient(x + w * fx - 3, y + h * fy - 4, 1, x + w * fx, y + h * fy, r); g.addColorStop(0, mix(c, "#FFFFFF", .3)); g.addColorStop(1, c); circle(ctx, x + w * fx, y + h * fy, r, g); });
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x + w * .44, y + h * .42, 2.2, .2, Math.PI - .2); ctx.moveTo(x + w * .66 + 2.2, y + h * .42); ctx.arc(x + w * .66, y + h * .42, 2.2, .2, Math.PI - .2); ctx.stroke(); },
    goo(ctx, G, x, y, w, h){ const t = G.time, c = G.P.pc("#8BE04E");
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * .7, w / 2, h * .7, 0, 0, TAU); const g = ctx.createLinearGradient(0, y, 0, y + h * 1.4); g.addColorStop(0, mix(c, "#FFFFFF", .3)); g.addColorStop(1, mix(c, "#000000", .35)); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = mix(c, "#000000", .4); ctx.lineWidth = 1.2; ctx.stroke();
      for (let i = 0; i < 3; i++){ const k = (t * .8 + i * .33) % 1, bx = x + w * (.25 + i * .25); ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.arc(bx, y + h * .5 - k * 12, 2 + k * 3, 0, TAU); ctx.strokeStyle = mix(c, "#FFFFFF", .5); ctx.stroke(); } ctx.globalAlpha = 1; },
    bush(ctx, G, x, y, w, h){ const P = G.P, cx = x + w / 2, cy = y + h * .58;
      ctx.fillStyle = P.pc("#D8F57A"); for (let i = 0; i < 11; i++){ const a = Math.PI + i * Math.PI / 10, px = cx + Math.cos(a) * w * .52, py = cy + Math.sin(a) * h * .62; ctx.beginPath(); ctx.moveTo(px + Math.cos(a) * 5, py + Math.sin(a) * 5); ctx.lineTo(px + Math.cos(a + 1.6) * 3, py + Math.sin(a + 1.6) * 3); ctx.lineTo(px + Math.cos(a - 1.6) * 3, py + Math.sin(a - 1.6) * 3); ctx.fill(); }
      [[.28, .62, .42], [.55, .45, .55], [.8, .64, .4]].forEach(([fx, fy, fr]) => { const g = ctx.createRadialGradient(x + w * fx - 3, y + h * fy - 4, 1, x + w * fx, y + h * fy, h * fr); g.addColorStop(0, mix(P.leaf, "#FFFFFF", .25)); g.addColorStop(1, P.leafD); circle(ctx, x + w * fx, y + h * fy, h * fr, g); });
      [[.35, .45], [.6, .3], [.72, .6]].forEach(([fx, fy]) => circle(ctx, x + w * fx, y + h * fy, 2.6, G.P.th.accent)); },
    bramble(ctx, G, x, y, w, h){ const P = G.P;
      ctx.strokeStyle = P.leafD; ctx.lineWidth = 3; ctx.lineCap = "round";
      for (let i = 0; i < 5; i++){ ctx.beginPath(); ctx.ellipse(x + w * (.15 + i * .18), y + h * (.55 + (i % 2) * .15), w * .16, h * .38, i * .7, 0, TAU); ctx.stroke(); }
      ctx.strokeStyle = P.pc("#C9F27A"); ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = 0; i < 9; i++){ const px = x + 4 + i * (w - 8) / 8, py = y + h * (.2 + (i % 3) * .18); ctx.moveTo(px, py); ctx.lineTo(px + 3, py - 4); } ctx.stroke();
      [[.2, .3], [.62, .18], [.85, .45]].forEach(([fx, fy], i) => { ctx.beginPath(); ctx.ellipse(x + w * fx, y + h * fy, 5, 2.8, i - .5, 0, TAU); ctx.fillStyle = P.leaf; ctx.fill(); }); },
    thistle(ctx, G, x, y, w, h){ const P = G.P, cx = x + w / 2, base = y + h;
      ctx.fillStyle = P.leaf; for (let i = -2; i <= 2; i++){ ctx.beginPath(); ctx.moveTo(cx + i * 6, base); ctx.lineTo(cx + i * 12, base - 14 + Math.abs(i) * 3); ctx.lineTo(cx + i * 6 + 4, base - 3); ctx.fill(); }
      ctx.strokeStyle = P.leafD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(cx, base); ctx.lineTo(cx, y + h * .45); ctx.stroke();
      const hy = y + h * .3; ctx.strokeStyle = P.pc("#E0A8FF"); ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 9; i++){ const a = Math.PI * (1.1 + i * .1); ctx.moveTo(cx, hy); ctx.lineTo(cx + Math.cos(a) * 12, hy + Math.sin(a) * 12); } ctx.stroke();
      circle(ctx, cx, hy, 8, P.pc("#B06AE8")); ctx.beginPath(); ctx.arc(cx, hy + 6, 7, 0, Math.PI); ctx.fillStyle = P.leaf; ctx.fill(); },
  };
  const ROLL = {
    meteor(ctx, G, r, o){ const th = G.P.th; ctx.beginPath(); ctx.ellipse(-o.dir * r * 1.2, 0, r * 1.4, r * .55, 0, 0, TAU); ctx.fillStyle = A(th.neon2, .18); ctx.fill(); ctx.rotate(o.rot);
      const g = ctx.createRadialGradient(-r * .4, -r * .4, 2, 0, 0, r); g.addColorStop(0, mix(th.wall, "#FFFFFF", .25)); g.addColorStop(1, mix(th.ground, "#000000", .3)); circle(ctx, 0, 0, r, g);
      circle(ctx, r * .35, -r * .2, r * .25, "rgba(0,0,0,.28)"); circle(ctx, -r * .3, r * .35, r * .18, "rgba(0,0,0,.28)"); },
    puff(ctx, G, r, o){ ctx.rotate(o.rot); const c = G.P.pc("#7A86A6"); for (let i = 0; i < 5; i++){ const a = i * TAU / 5; circle(ctx, Math.cos(a) * r * .45, Math.sin(a) * r * .45, r * .6, i % 2 ? c : mix(c, "#FFFFFF", .2)); } circle(ctx, 0, 0, r * .55, mix(c, "#FFFFFF", .3)); },
    log(ctx, G, r, o){ const P = G.P; circle(ctx, 0, 0, r, P.woodD); circle(ctx, 0, 0, r * .8, P.wood); ctx.strokeStyle = A(P.woodD, .7); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r * .55, 0, TAU); ctx.moveTo(r * .28, 0); ctx.arc(0, 0, r * .28, 0, TAU); ctx.stroke();
      ctx.rotate(o.rot); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * .78, 0); ctx.lineWidth = 1.6; ctx.stroke(); },
    cone(ctx, G, r, o){ const P = G.P; ctx.rotate(o.rot); ctx.beginPath(); ctx.ellipse(0, 0, r * .85, r, 0, 0, TAU); ctx.fillStyle = mix(P.wood, P.woodD, .4); ctx.fill();
      ctx.strokeStyle = P.woodD; ctx.lineWidth = 1.3; ctx.beginPath(); for (let k = -2; k <= 2; k++){ ctx.moveTo(-r * .7, k * r * .35); ctx.quadraticCurveTo(0, k * r * .35 + 5, r * .7, k * r * .35); } ctx.stroke(); },
    hay(ctx, G, r, o){ const c = G.P.pc("#E9C45A"); circle(ctx, 0, 0, r, c); ctx.rotate(o.rot); ctx.strokeStyle = G.P.pc("#B88A2A"); ctx.lineWidth = 1.4; ctx.beginPath(); for (let a = 0; a < 12; a += .3){ const d = a / 12 * r * .9; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); } ctx.stroke(); },
  };

  /* ---------- collectibles, bonus gems, power-up bubbles ---------- */
  function drawOrb(ctx, G, x, y, kind, seed){
    const th = G.P.th, t = G.time, pc = G.P.pc, pulse = .5 + .5 * Math.sin(t * 4 + seed);
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 18 + pulse * 4); halo.addColorStop(0, A(th.accent, .45)); halo.addColorStop(1, A(th.accent, 0)); circle(ctx, x, y, 22, halo);
    if (G.fx.glow){ ctx.shadowColor = th.accent; ctx.shadowBlur = 14 * G.sc; }
    ctx.lineWidth = 1.3; ctx.strokeStyle = "#241D4A";
    if (kind === "star"){ starPath(ctx, x, y, 11, 5, 5, Math.sin(t * 2 + seed) * .25); const g = ctx.createRadialGradient(x, y - 2, 1, x, y, 11); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.45, th.accent); g.addColorStop(1, mix(th.accent, "#FF8A00", .4)); ctx.fillStyle = g; ctx.fill(); ctx.stroke(); }
    else if (kind === "gem"){ ctx.beginPath(); ctx.moveTo(x - 8, y - 3); ctx.lineTo(x - 4, y - 9); ctx.lineTo(x + 4, y - 9); ctx.lineTo(x + 8, y - 3); ctx.lineTo(x, y + 10); ctx.closePath(); ctx.fillStyle = th.accent; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 8, y - 3); ctx.lineTo(x + 8, y - 3); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x, y + 9); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x, y + 9); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1; ctx.stroke(); }
    else if (kind === "pearl"){ const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 9); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.6, pc("#EEE6FF")); g.addColorStop(1, pc("#FF9EC4")); circle(ctx, x, y, 8.5, g); ctx.stroke(); circle(ctx, x - 3, y - 3, 2, "#FFFFFF"); }
    else if (kind === "drop"){ ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.bezierCurveTo(x + 4, y - 6, x + 8.5, y - 1, x + 8.5, y + 3); ctx.arc(x, y + 3, 8.5, 0, Math.PI); ctx.bezierCurveTo(x - 8.5, y - 1, x - 4, y - 6, x, y - 12); const g = ctx.createLinearGradient(0, y - 12, 0, y + 12); G.P.rainbow.forEach((c, i) => g.addColorStop(i / 5, c)); ctx.fillStyle = g; ctx.fill(); ctx.stroke(); circle(ctx, x - 3, y + 1, 2, "rgba(255,255,255,.8)"); }
    else if (kind === "acorn"){ ctx.beginPath(); ctx.ellipse(x, y + 3, 7, 8, 0, 0, TAU); ctx.fillStyle = pc("#D08A45"); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y - 2, 9, 5, 0, Math.PI, TAU); ctx.lineTo(x + 9, y - 1); ctx.lineTo(x - 9, y - 1); ctx.closePath(); ctx.fillStyle = pc("#7A4A22"); ctx.fill(); ctx.stroke(); ctx.fillRect(x - 1, y - 10, 2, 4); circle(ctx, x - 3, y + 2, 1.6, "rgba(255,255,255,.6)"); }
    else { ctx.save(); ctx.translate(x, y); ctx.rotate(t * 1.5 + seed); ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(9, 0, 0, 11); ctx.quadraticCurveTo(-9, 0, 0, -11); const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 11); g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, th.neon2); ctx.fillStyle = g; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, 7); ctx.strokeStyle = A(th.neon2, .9); ctx.stroke(); ctx.restore(); }
    ctx.shadowBlur = 0;
  }
  function drawGem(ctx, G, x, y){
    const th = G.P.th, t = G.time, r = 14;
    ctx.save(); ctx.translate(x, y + Math.sin(t * 2.4 + x) * 3);
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30); halo.addColorStop(0, A(th.neon, .5)); halo.addColorStop(1, A(th.neon, 0)); circle(ctx, 0, 0, 30, halo);
    ctx.shadowColor = th.neon; ctx.shadowBlur = (G.fx.glow ? 20 : 10) * G.sc;
    ctx.beginPath(); ctx.moveTo(-r, -4); ctx.lineTo(-r * .55, -r); ctx.lineTo(r * .55, -r); ctx.lineTo(r, -4); ctx.lineTo(0, r * 1.1); ctx.closePath();
    const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, mix(th.neon, "#FFFFFF", .4)); g.addColorStop(.5, th.neon2); g.addColorStop(1, mix(th.neon2, "#000000", .3)); ctx.fillStyle = g; ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r, -4); ctx.lineTo(r, -4); ctx.moveTo(-r * .3, -4); ctx.lineTo(0, r); ctx.moveTo(r * .3, -4); ctx.lineTo(0, r); ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 1; ctx.stroke();
    for (let i = 0; i < 4; i++){ const a = t * 1.6 + i * TAU / 4; starPath(ctx, Math.cos(a) * 22, Math.sin(a) * 22, 3.5, 1.2, 4, 0); ctx.fillStyle = "#FFFFFF"; ctx.fill(); }
    ctx.restore();
  }
  function powerIcon(ctx, kind, x, y, r, col){
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = "#FFFFFF"; ctx.fillStyle = "#FFFFFF"; ctx.lineWidth = r * .2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (kind === "magnet"){ ctx.lineCap = "butt"; ctx.beginPath(); ctx.moveTo(-r * .4, -r * .5); ctx.lineTo(-r * .4, 0); ctx.arc(0, 0, r * .4, Math.PI, 0, true); ctx.lineTo(r * .4, -r * .5); ctx.lineWidth = r * .26; ctx.stroke();
      ctx.fillStyle = "#241D4A"; ctx.fillRect(-r * .53, -r * .62, r * .26, r * .2); ctx.fillRect(r * .27, -r * .62, r * .26, r * .2); }
    else if (kind === "shield"){ ctx.beginPath(); ctx.moveTo(0, -r * .55); ctx.lineTo(r * .45, -r * .35); ctx.quadraticCurveTo(r * .4, r * .3, 0, r * .55); ctx.quadraticCurveTo(-r * .4, r * .3, -r * .45, -r * .35); ctx.closePath(); ctx.fill(); }
    else if (kind === "double"){ ctx.font = Math.round(r * .78) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("x2", 0, r * .06); }
    else { ctx.beginPath(); ctx.moveTo(-r * .35, r * .4); ctx.lineTo(-r * .35, -r * .1); ctx.lineTo(r * .05, -r * .1); ctx.lineTo(r * .45, r * .25); ctx.lineTo(r * .45, r * .4); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(-r * .3, -r * .2); ctx.lineTo(-r * .55, -r * .55); ctx.moveTo(-r * .1, -r * .22); ctx.lineTo(-r * .2, -r * .6); ctx.stroke(); }
    ctx.restore();
  }
  function drawPowerBubble(ctx, G, pw){
    const col = G.P.power(pw.kind), t = G.time, y = pw.y + Math.sin(t * 2.2 + pw.x) * 4, r = 15 + Math.sin(t * 4) * .8;
    const halo = ctx.createRadialGradient(pw.x, y, 3, pw.x, y, 30); halo.addColorStop(0, A(col, .55)); halo.addColorStop(1, A(col, 0)); circle(ctx, pw.x, y, 30, halo);
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 12 * G.sc; circle(ctx, pw.x, y, r, col); ctx.restore();
    ctx.beginPath(); ctx.arc(pw.x, y, r, 0, TAU); ctx.lineWidth = 2; ctx.strokeStyle = "#FFFFFF"; ctx.stroke();
    circle(ctx, pw.x - r * .4, y - r * .45, r * .22, "rgba(255,255,255,.55)");
    powerIcon(ctx, pw.kind, pw.x, y, r, col);
  }

  /* ---------- checkpoint flags, spring pads, the golden door ---------- */
  function drawFlag(ctx, G, f){
    const x = f.x, y = f.y, t = G.time, th = G.P.th, col = f.on ? th.neon2 : G.P.pc("#9A98B5"), wv = f.on ? Math.sin(t * 5) * 3 : 0;
    ctx.beginPath(); ctx.ellipse(x, y, 9, 3, 0, 0, TAU); ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fill();
    rrect(ctx, x - 2, y - 68, 4, 68, 2); ctx.fillStyle = "#ECEAF8"; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 2, y - 66); ctx.quadraticCurveTo(x + 16, y - 70 - wv, x + 32, y - 60 + wv * .5); ctx.quadraticCurveTo(x + 18, y - 52 + wv, x + 2, y - 44); ctx.closePath();
    if (f.on){ ctx.shadowColor = col; ctx.shadowBlur = 10 * G.sc; } ctx.fillStyle = col; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = "#241D4A"; ctx.lineWidth = 1.2; ctx.stroke();
    if (f.on){ starPath(ctx, x + 14, y - 57, 4.5, 2, 5, 0); ctx.fillStyle = "#FFFFFF"; ctx.fill(); }
    circle(ctx, x, y - 69, 3.5, f.on ? th.accent : "#C9C6DD");
  }
  function drawPad(ctx, G, pd){
    const th = G.P.th, x = pd.x, w = pd.w, y = pd.y, coil = 8 * (1 - pd.sq * .6);
    rrect(ctx, x + 3, y - 4, w - 6, 4, 2); ctx.fillStyle = "#3A3560"; ctx.fill();
    ctx.strokeStyle = "#D0CCE8"; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i <= 4; i++) ctx.lineTo(x + w / 2 + (i % 2 ? 9 : -9), y - 4 - coil * i / 4); ctx.stroke();
    const ty = y - 4 - coil - 6; rrect(ctx, x, ty, w, 6, 3); ctx.fillStyle = th.accent; ctx.shadowColor = th.accent; ctx.shadowBlur = (8 + 6 * Math.sin(G.time * 4)) * G.sc; ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); ctx.moveTo(x + w / 2 - 6, ty - 3); ctx.lineTo(x + w / 2, ty - 9); ctx.lineTo(x + w / 2 + 6, ty - 3); ctx.fill();
  }
  function drawDoor(ctx, G, D, finale){
    const t = G.time, x = D.x, y = D.y, w = D.w, h = D.h, cx = x + w / 2, open = D.open;
    const arch = (k) => { const ax = x + k, aw = w - 2 * k, ay = y + k, ah = h - k, r = aw / 2; ctx.beginPath(); ctx.moveTo(ax, ay + ah); ctx.lineTo(ax, ay + r); ctx.arc(ax + r, ay + r, r, Math.PI, 0); ctx.lineTo(ax + aw, ay + ah); ctx.closePath(); };
    const pulse = .5 + .5 * Math.sin(t * 1.8), big = finale ? 1.5 : 1;
    const ag = ctx.createRadialGradient(cx, y + h * .55, 10, cx, y + h * .55, h * 1.1 * big); ag.addColorStop(0, "rgba(255,214,80," + (.42 + .14 * pulse + open * .3) + ")"); ag.addColorStop(1, "rgba(255,214,80,0)"); ctx.fillStyle = ag; ctx.fillRect(cx - h * 1.6, y - h * .8, h * 3.2, h * 2);
    rrect(ctx, x - 10, y + h - 4, w + 20, 8, 4); ctx.fillStyle = "#C98A00"; ctx.fill();
    arch(0); const fg = ctx.createLinearGradient(x, y, x + w, y + h); fg.addColorStop(0, "#FFF2B0"); fg.addColorStop(.45, "#F5B700"); fg.addColorStop(1, "#B87400"); ctx.fillStyle = fg; ctx.shadowColor = "#FFD23F"; ctx.shadowBlur = 18 * G.sc; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = "#6B3F00"; ctx.lineWidth = 2; ctx.stroke();
    arch(9); const lg = ctx.createRadialGradient(cx, y + h * .6, 4, cx, y + h * .6, h * .7); lg.addColorStop(0, "#FFFFFF"); lg.addColorStop(1, "#FFE680"); ctx.fillStyle = lg; ctx.fill();
    ctx.save(); arch(9); ctx.clip(); ctx.translate(x + 9, 0); ctx.scale(1 - easeOut(open) * .88, 1); ctx.translate(-(x + 9), 0);
    arch(9); const dg = ctx.createLinearGradient(x, y, x + w, y); dg.addColorStop(0, "#F7C23A"); dg.addColorStop(1, "#D18C00"); ctx.fillStyle = dg; ctx.fill();
    ctx.strokeStyle = "#9A5F00"; ctx.lineWidth = 2; rrect(ctx, x + 18, y + 48, w - 36, 30, 5); ctx.stroke(); rrect(ctx, x + 18, y + 86, w - 36, 30, 5); ctx.stroke();
    starPath(ctx, cx, y + 30, 10, 4.5, 5, 0); ctx.fillStyle = "#FFF6C9"; ctx.fill(); ctx.stroke();
    circle(ctx, x + w - 22, y + 84, 4, "#FFF2B0"); ctx.stroke();
    const sx = x - 40 + ((t * .45) % 1.4) / 1.4 * (w + 90); ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + 16, y); ctx.lineTo(sx - 24, y + h); ctx.lineTo(sx - 40, y + h); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.38)"; ctx.fill();
    ctx.restore();
    if (open > 0){ ctx.save(); ctx.globalCompositeOperation = "lighter"; for (let i = 0; i < 9; i++){ const a = -Math.PI * .95 + i * Math.PI * .9 / 8, L = (70 + 30 * Math.sin(t * 3 + i)) * open; ctx.beginPath(); ctx.moveTo(cx, y + h * .55); ctx.lineTo(cx + Math.cos(a - .06) * L * 1.6, y + h * .55 + Math.sin(a - .06) * L); ctx.lineTo(cx + Math.cos(a + .06) * L * 1.6, y + h * .55 + Math.sin(a + .06) * L); ctx.closePath(); ctx.fillStyle = "rgba(255,230,140,.16)"; ctx.fill(); } ctx.restore(); }
    for (let i = 0; i < 5; i++){ const a = t * .7 + i * TAU / 5, k = .5 + .5 * Math.sin(t * 2.5 + i * 2); starPath(ctx, cx + Math.cos(a) * (w * .7), y + h * .45 + Math.sin(a) * h * .55, 3 + k * 3, 1.2, 4, 0); ctx.fillStyle = "rgba(255,246,200," + (.3 + .6 * k) + ")"; ctx.fill(); }
  }

  /* ---------- parallax backgrounds: 2-3 layers per world with animated props ---------- */
  function layer(ctx, G, f, fn){ const by = G.baseCamY, cy = by + (G.cam.y - by) * f, ox = G.cam.x * f; ctx.save(); ctx.translate(-ox, -cy); fn(ox, ox + G.viewW); ctx.restore(); }
  function each(a, b, P, seed, fn){ for (let i = Math.floor(a / P) - 1, e = Math.floor(b / P) + 1; i <= e; i++) fn(i * P, rng(seed * 7919 + i * 104729 + 99991), i); }
  function ridge(ctx, a, b, P, seed, base, amp, fill, smooth, rim){
    const hAt = (i) => { const r = rng(seed * 7919 + i * 104729 + 5); return base - amp * (.35 + .65 * r()); };
    const i0 = Math.floor(a / P) - 1, i1 = Math.floor(b / P) + 2;
    ctx.beginPath(); ctx.moveTo(i0 * P, 900); ctx.lineTo(i0 * P, hAt(i0));
    for (let i = i0; i < i1; i++){ const x0 = i * P, x1 = x0 + P, y0 = hAt(i), y1 = hAt(i + 1);
      if (smooth) ctx.bezierCurveTo(x0 + P * .5, y0, x0 + P * .5, y1, x1, y1);
      else { const r = rng(seed * 31 + i * 977); ctx.lineTo(x0 + P * (.3 + .4 * r()), Math.min(y0, y1) - amp * .3 * r()); ctx.lineTo(x1, y1); } }
    ctx.lineTo(i1 * P, 900); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    if (rim){ ctx.save(); ctx.globalAlpha = .35; ctx.strokeStyle = rim; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
  }
  function puffCloud(ctx, x, y, s, col){ ctx.fillStyle = col; [[0, 0, 22], [24, -10, 26], [52, -2, 20], [30, 8, 22], [-18, 8, 16]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU); ctx.fill(); }); }
  function balloon(ctx, x, y, R, c1, c2){
    ctx.save(); ctx.beginPath(); ctx.moveTo(x, y + R * 1.3); ctx.bezierCurveTo(x - R * 1.3, y + R * .5, x - R * 1.1, y - R * 1.1, x, y - R * 1.05); ctx.bezierCurveTo(x + R * 1.1, y - R * 1.1, x + R * 1.3, y + R * .5, x, y + R * 1.3); ctx.closePath();
    ctx.fillStyle = c1; ctx.fill(); ctx.clip(); ctx.fillStyle = c2; for (let k = -2; k <= 2; k += 2){ ctx.beginPath(); ctx.ellipse(x + k * R * .32, y, R * .16, R * 1.3, 0, 0, TAU); ctx.fill(); } ctx.restore();
    ctx.strokeStyle = "rgba(60,40,30,.6)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - R * .3, y + R * 1.15); ctx.lineTo(x - R * .22, y + R * 1.6); ctx.moveTo(x + R * .3, y + R * 1.15); ctx.lineTo(x + R * .22, y + R * 1.6); ctx.stroke();
    rrect(ctx, x - R * .26, y + R * 1.58, R * .52, R * .36, 3); ctx.fillStyle = "#9A6A3C"; ctx.fill();
  }
  function pinwheel(ctx, x, y, r, rot, cols){ ctx.save(); ctx.translate(x, y); ctx.rotate(rot); for (let i = 0; i < 4; i++){ ctx.rotate(TAU / 4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, -r * .1); ctx.quadraticCurveTo(r * .7, -r * .7, 0, -r); ctx.closePath(); ctx.fillStyle = cols[i % cols.length]; ctx.fill(); } circle(ctx, 0, 0, r * .14, "#FFFFFF"); ctx.restore(); }
  const BACK = {
    space(ctx, G, t){ const th = G.P.th;
      layer(ctx, G, .04, (a, b) => each(a, b, 1300, 1, (x, r) => { const px = x + r() * 500, py = -330 + r() * 90, R = 48 + r() * 34, c1 = r() < .5 ? th.neon2 : th.neon, ring = r() < .7;
        if (ring){ ctx.beginPath(); ctx.ellipse(px, py, R * 1.7, R * .38, -.25, Math.PI, TAU); ctx.strokeStyle = A(th.accent, .6); ctx.lineWidth = 5; ctx.stroke(); }
        const g = ctx.createRadialGradient(px - R * .4, py - R * .4, R * .1, px, py, R); g.addColorStop(0, mix(c1, "#FFFFFF", .35)); g.addColorStop(.6, mix(c1, th.wall, .4)); g.addColorStop(1, mix(th.wall, "#000000", .5)); circle(ctx, px, py, R, g);
        if (ring){ ctx.beginPath(); ctx.ellipse(px, py, R * 1.7, R * .38, -.25, 0, Math.PI); ctx.strokeStyle = A(th.accent, .75); ctx.lineWidth = 5; ctx.stroke(); }
        circle(ctx, px + R * 2.4, py - R * .9, R * .22, mix(th.wall, "#FFFFFF", .3)); }));
      if (!G.plain) layer(ctx, G, .16, (a, b) => each(a, b, 240, 2, (x, r) => { if (r() < .75){ const bx = x + r() * 200, by = -320 + r() * 260 + Math.sin(t * .5 + x) * 6, s = 5 + r() * 12; ctx.save(); ctx.translate(bx, by); ctx.rotate(t * .2 + x); ctx.beginPath(); ctx.ellipse(0, 0, s, s * .75, 0, 0, TAU); ctx.fillStyle = mix(th.wall, th.fog, .45); ctx.fill(); circle(ctx, s * .3, -s * .1, s * .22, A("#000000", .25)); ctx.restore(); } }));
      layer(ctx, G, .4, (a, b) => ridge(ctx, a, b, 150, 3, -40, 70, mix(th.fog, "#000000", .2), false, th.neon2)); },
    sky(ctx, G, t){ const th = G.P.th;
      layer(ctx, G, .02, (a) => { const sx = a + G.viewW * .8, sy = G.baseCamY + 80, g = ctx.createRadialGradient(sx, sy, 10, sx, sy, 170); g.addColorStop(0, "rgba(255,250,210,.9)"); g.addColorStop(.25, "rgba(255,240,170,.45)"); g.addColorStop(1, "rgba(255,240,170,0)"); ctx.fillStyle = g; ctx.fillRect(sx - 180, sy - 180, 360, 360); });
      layer(ctx, G, .1, (a, b) => each(a - t * 4, b, 420, 4, (x, r) => puffCloud(ctx, x + t * 4 + r() * 200, -300 + r() * 160, .9 + r() * .9, "rgba(255,255,255,.45)")));
      if (!G.plain){ const cols = [th.accent, th.neon2, G.P.pc("#7FDBFF"), th.wall]; layer(ctx, G, .25, (a, b) => each(a, b, 560, 5, (x, r, i) => { if (r() < .8){ const c1 = cols[Math.floor(r() * 4)], c2 = cols[Math.floor(r() * 4)]; balloon(ctx, x + r() * 300, -250 + r() * 120 + Math.sin(t * .6 + i) * 8, 22 + r() * 16, c1, c2 === c1 ? "#FFFFFF" : c2); } })); }
      layer(ctx, G, .5, (a, b) => { ctx.fillStyle = mix("#FFFFFF", th.wall, .25); ctx.fillRect(a - 100, 90, b - a + 200, 900); each(a, b, 60, 6, (x, r) => circle(ctx, x, 90 + r() * 10, 36 + r() * 22, mix("#FFFFFF", th.wall, .15 + r() * .15))); }); },
    river(ctx, G, t){ const th = G.P.th, P = G.P;
      layer(ctx, G, .05, (a, b) => ridge(ctx, a, b, 260, 7, -100, 110, mix(th.fog, th.sky[1], .35), true));
      layer(ctx, G, .2, (a, b) => { ridge(ctx, a, b, 200, 8, -10, 30, mix(th.ground, "#000000", .3), true);
        each(a, b, 150, 9, (x, r, i) => { const tx = x + r() * 60, ht = 90 + r() * 60, sway = Math.sin(t * .8 + i) * 3; ctx.fillStyle = mix(P.woodD, "#000000", .3); ctx.fillRect(tx - 4, -ht * .5, 8, ht * .5 + 20); [[0, -ht, 34], [-22, -ht * .75, 26], [22, -ht * .72, 26]].forEach(([dx, dy, rr]) => circle(ctx, tx + dx + sway, dy, rr, mix(th.ground, "#000000", .35)));
          if (!G.plain && i % 2 === 0){ ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx, -ht * .8); ctx.quadraticCurveTo(tx + 75, -ht * .55, tx + 150, -ht * .8); ctx.stroke(); for (let k = 1; k < 8; k++){ const fx = tx + k * 150 / 8, fy = -ht * .8 + Math.sin(k / 8 * Math.PI) * ht * .12 + 1, wv = Math.sin(t * 3 + k) * 2; ctx.beginPath(); ctx.moveTo(fx - 4, fy); ctx.lineTo(fx + 4, fy); ctx.lineTo(fx + wv, fy + 9); ctx.fillStyle = [th.accent, th.neon2, th.neon][k % 3]; ctx.fill(); } } }); });
      layer(ctx, G, .45, (a, b) => { ctx.fillStyle = mix(th.wall, th.fog, .45); ctx.fillRect(a - 50, 30, b - a + 100, 900);
        ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1.5; ctx.beginPath(); each(a, b, 90, 10, (x, r) => { const yy = 45 + r() * 40, ox = Math.sin(t + x) * 6; ctx.moveTo(x + ox, yy); ctx.lineTo(x + ox + 26, yy); }); ctx.stroke();
        if (!G.plain) each(a, b, 70, 11, (x, r, i) => { const rx = x + r() * 40, sw = Math.sin(t * 1.2 + i) * 3; ctx.strokeStyle = P.leafD; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(rx, 34); ctx.quadraticCurveTo(rx + sw * .5, 10, rx + sw, -20); ctx.stroke(); rrect(ctx, rx + sw - 3, -30, 6, 14, 3); ctx.fillStyle = P.woodD; ctx.fill(); }); }); },
    hills(ctx, G, t){ const th = G.P.th, P = G.P;
      layer(ctx, G, .03, (a) => { const cx = a + G.viewW * .5, cy = 60; P.rainbow.forEach((c, i) => { ctx.beginPath(); ctx.arc(cx, cy, 360 - i * 14, Math.PI, TAU); ctx.strokeStyle = A(c, .3); ctx.lineWidth = 14; ctx.stroke(); }); });
      layer(ctx, G, .15, (a, b) => { for (let k = 0; k < 5; k++) ridge(ctx, a, b, 240, 12, -90 + k * 16, 80, mix(P.rainbow[k], th.fog, .5), true); });
      layer(ctx, G, .4, (a, b) => { ridge(ctx, a, b, 180, 13, -20, 60, mix(th.ground, th.fog, .35), true);
        if (!G.plain) each(a, b, 80, 14, (x, r, i) => { const fx = x + r() * 40, fy = 20 + r() * 30, sw = Math.sin(t * 1.3 + i) * .12, col = [th.accent, th.neon, th.neon2, P.pc("#FF9ECF")][i & 3];
          ctx.save(); ctx.translate(fx, fy); ctx.rotate(sw); ctx.strokeStyle = P.leafD; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -22); ctx.stroke();
          for (let k = 0; k < 6; k++) circle(ctx, Math.cos(k * 1.05) * 6, -26 + Math.sin(k * 1.05) * 6, 4, col); circle(ctx, 0, -26, 5, "#FFFFFF"); for (let k = 0; k < 4; k++) circle(ctx, (k % 2 ? 1.6 : -1.6), -26 + (k < 2 ? -1.6 : 1.6), .9, mix(col, "#000000", .4)); ctx.restore(); }); }); },
    treehouse(ctx, G, t){ const th = G.P.th, P = G.P;
      layer(ctx, G, .05, (a, b) => { each(a, b, 170, 15, (x, r) => { const w = 40 + r() * 30; ctx.fillStyle = mix(th.fog, th.sky[0], .3); ctx.fillRect(x + r() * 80, -700, w, 1600); });
        each(a, b, 120, 16, (x, r) => circle(ctx, x + r() * 60, -380 + r() * 60, 70 + r() * 30, mix(th.fog, th.sky[1], .25))); });
      if (!G.plain) layer(ctx, G, .22, (a, b) => each(a, b, 520, 17, (x, r) => { if (r() < .85){ const hx = x + r() * 300, hy = -190 + r() * 40;
        ctx.fillStyle = mix(P.woodD, th.fog, .35); ctx.fillRect(hx - 24, -700, 48, 1600);
        ctx.fillStyle = mix(P.wood, th.fog, .3); ctx.fillRect(hx - 50, hy, 100, 54); ctx.beginPath(); ctx.moveTo(hx - 60, hy + 2); ctx.lineTo(hx, hy - 40); ctx.lineTo(hx + 60, hy + 2); ctx.fillStyle = mix(th.accent, th.fog, .35); ctx.fill();
        const glow = .7 + .3 * Math.sin(t * 1.5 + hx); rrect(ctx, hx - 14, hy + 14, 28, 22, 4); ctx.fillStyle = A(th.neon2, glow); ctx.fill();
        ctx.strokeStyle = mix(P.wood, th.fog, .2); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(hx + 30, hy + 54); ctx.lineTo(hx + 30, 0); ctx.moveTo(hx + 42, hy + 54); ctx.lineTo(hx + 42, 0); for (let ry = hy + 64; ry < 0; ry += 14){ ctx.moveTo(hx + 30, ry); ctx.lineTo(hx + 42, ry); } ctx.stroke(); } }));
      layer(ctx, G, .5, (a, b) => { ctx.fillStyle = mix(th.fog, "#000000", .25); ctx.fillRect(a - 50, 70, b - a + 100, 900);
        if (!G.plain) each(a, b, 110, 18, (x, r, i) => { const vx = x + r() * 60, end = -260 + r() * 140, sw = Math.sin(t * .9 + i) * 6; ctx.strokeStyle = P.leafD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(vx, -800); ctx.quadraticCurveTo(vx + sw, (end - 800) / 2, vx + sw, end); ctx.stroke();
          for (let ly = end; ly > end - 200; ly -= 34){ ctx.beginPath(); ctx.ellipse(vx + sw + 5, ly, 6, 3, .5, 0, TAU); ctx.fillStyle = P.leaf; ctx.fill(); } }); }); },
    pinwheel(ctx, G, t){ const th = G.P.th, P = G.P, cols = [th.neon2, th.neon, th.accent, th.wall];
      layer(ctx, G, .05, (a, b) => { ridge(ctx, a, b, 280, 19, -70, 80, mix(th.fog, th.sky[1], .45), true);
        each(a, b, 900, 20, (x, r) => { const wx = x + r() * 400, wy = -150; ctx.fillStyle = mix(th.fog, th.sky[1], .2); ctx.beginPath(); ctx.moveTo(wx - 14, wy + 140); ctx.lineTo(wx - 6, wy); ctx.lineTo(wx + 6, wy); ctx.lineTo(wx + 14, wy + 140); ctx.fill(); pinwheel(ctx, wx, wy, 50, t * .6, [mix(th.fog, "#FFFFFF", .5)]); }); });
      if (!G.plain) layer(ctx, G, .22, (a, b) => { ctx.strokeStyle = mix(P.wood, th.fog, .3); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a - 50, -26); ctx.lineTo(b + 50, -26); ctx.moveTo(a - 50, -12); ctx.lineTo(b + 50, -12); ctx.stroke();
        each(a, b, 46, 21, (x) => { rrect(ctx, x, -40, 8, 44, 3); ctx.fillStyle = mix(P.wood, "#FFFFFF", .2); ctx.fill(); });
        each(a, b, 230, 22, (x, r, i) => { const px = x + r() * 120, ph = 90 + r() * 40; ctx.fillStyle = "#EDE8F5"; ctx.fillRect(px - 2, -ph, 4, ph); pinwheel(ctx, px, -ph, 22, t * (2 + (i % 3) * .6) * (i % 2 ? 1 : -1), cols); }); });
      layer(ctx, G, .5, (a, b) => { ctx.fillStyle = mix(th.ground, th.fog, .3); ctx.fillRect(a - 50, 30, b - a + 100, 900);
        if (!G.plain) each(a, b, 40, 23, (x, r, i) => { const gx = x + r() * 30, sw = Math.sin(t * 1.4 + i * .7) * 3; ctx.strokeStyle = mix(th.ground, "#000000", .15); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(gx, 34); ctx.quadraticCurveTo(gx + sw * .5, 22, gx + sw, 12); ctx.moveTo(gx + 6, 34); ctx.quadraticCurveTo(gx + 6 + sw * .5, 24, gx + 8 + sw, 16); ctx.stroke(); if (r() < .35) circle(ctx, gx + sw, 11, 3, cols[i % 4]); }); }); },
  };

  /* ---------- drawing one whole frame ---------- */
  function render(ctx, G){
    const W = G.W, H = G.H, sc = G.sc, t = G.time, L = G.L, cam = G.cam, th = G.P.th, h = G.hero;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    K.paintSky(ctx, W, H, G.c, t * 1000);
    ctx.save(); ctx.scale(sc, sc); BACK[G.world](ctx, G, t); ctx.restore();
    const sh = cam.shake > 0 && !reducedMotion() ? cam.shake * 5 : 0;
    ctx.save(); ctx.scale(sc, sc); ctx.translate(-cam.x + (sh ? Math.sin(t * 61) * sh : 0), -cam.y + (sh ? Math.cos(t * 47) * sh : 0));
    const x0 = cam.x - 90, x1 = cam.x + G.viewW + 90, vis = (a, w) => a + w > x0 && a < x1;
    L.flags.forEach((f) => { if (vis(f.x - 10, 50)) drawFlag(ctx, G, f); });
    L.plats.forEach((p) => { if (vis(p.x - 12, p.w + 24)) drawPlat(ctx, G, p); });
    L.pads.forEach((p) => { if (vis(p.x, p.w)) drawPad(ctx, G, p); });
    L.haz.forEach((z) => { if (vis(z.x, z.w)) HAZ[G.ws.haz](ctx, G, z.x, z.y, z.w, z.h); });
    L.rolls.forEach((o) => { if (vis(o.x - o.r, o.r * 2)){ ctx.save(); ctx.translate(o.x, o.y); ROLL[G.ws.roll](ctx, G, o.r, o); ctx.restore(); } });
    if (vis(L.door.x - 60, L.door.w + 120)) drawDoor(ctx, G, L.door, G.li === G.levels - 1);
    L.orbs.forEach((o, i) => { if (!o.got && vis(o.x - 20, 40)) drawOrb(ctx, G, o.x, o.y + Math.sin(t * 3 + o.x * .05) * 3, G.ws.orb, i); });
    G.rain.forEach((o, i) => { if (!o.got) drawOrb(ctx, G, o.x, o.y, G.ws.orb, i + 7); });
    L.gems.forEach((g) => { if (!g.got && vis(g.x - 30, 60)) drawGem(ctx, G, g.x, g.y); });
    L.powers.forEach((p) => { if (!p.got && vis(p.x - 30, 60)) drawPowerBubble(ctx, G, p); });
    G.parts.draw(ctx, 1);
    if (h && h.state !== "gone") drawHero(ctx, G, h);
    /* water (river) or a soft fog in the pits */
    if (G.world === "river"){ ctx.beginPath(); ctx.moveTo(x0, 400); for (let x = x0; x <= x1; x += 16) ctx.lineTo(x, 48 + Math.sin(x * .04 + t * 2) * 2.5); ctx.lineTo(x1, 400); ctx.closePath();
      const wg = ctx.createLinearGradient(0, 46, 0, 260); wg.addColorStop(0, A(th.neon, .55)); wg.addColorStop(.12, A(th.wall, .85)); wg.addColorStop(1, th.fog); ctx.fillStyle = wg; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1.5; ctx.beginPath(); for (let x = Math.floor(x0 / 70) * 70; x < x1; x += 70){ const yy = 62 + ((x / 70) % 4) * 12, ox = Math.sin(t * 1.3 + x) * 8; ctx.moveTo(x + ox, yy); ctx.lineTo(x + ox + 22, yy); } ctx.stroke(); }
    else { const fg = ctx.createLinearGradient(0, 30, 0, 230); fg.addColorStop(0, A(th.fog, 0)); fg.addColorStop(1, A(th.fog, .92)); ctx.fillStyle = fg; ctx.fillRect(x0, 30, x1 - x0, 400); }
    G.pops.draw(ctx, 17);
    ctx.restore();
    /* screen-space touches: wind streaks, fireflies, calm wash */
    ctx.save(); ctx.scale(sc, sc);
    if (G.fx.wind){ ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.beginPath(); for (let i = 0; i < 12; i++){ const wx = ((i * 137 + t * 170) % (G.viewW + 200)) - 100, wy = (i * 83) % G.viewH; ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 20, wy - 4, wx + 46, wy); } ctx.stroke(); }
    if (G.world === "treehouse" && !G.plain) for (let i = 0; i < 14; i++){ const fx = (i * 173 + Math.sin(t * .4 + i) * 40) % G.viewW, fy = G.viewH * (.2 + (i * 37 % 60) / 100) + Math.sin(t * .7 + i * 2) * 20, k = .5 + .5 * Math.sin(t * 1.5 + i); circle(ctx, fx, fy, 6, A(th.neon, .15 * k)); circle(ctx, fx, fy, 1.8, A(th.neon, .5 + .4 * k)); }
    ctx.restore();
    if (G.fx.calm){ ctx.fillStyle = A(th.fog, .14); ctx.fillRect(0, 0, W, H); }
    if (G.hudDraw) G.hudDraw(ctx);
    K.finish(ctx, W, H);
  }

  /* ---------- the game ---------- */
  function run(c, canvas, hud, onEnd){
    const G = makeGame(c), ctx = canvas.getContext("2d"), th = G.P.th;
    const st = { paused:false, level:1, score:0, hearts:HEARTS, hero:null, get G(){ return G; } };
    let alive = true, ended = false, raf = 0, last = performance.now(), acc = 0, hudA = "", hudB = "", shown = 0;
    const fit = K.fitCanvas(canvas, (W, H) => { G.W = W; G.H = H; G.dpr = W / Math.max(1, canvas.clientWidth || W); setView(G); });
    const keys = K.keys(canvas);
    G.pow = { magnet:0, shield:0, double:0, boots:0 };
    G.combo = 0; G.comboT = 0; G.hearts = HEARTS; G.elapsed = 0; G.orbsTotal = 0; G.stars = [];

    /* on-screen touch buttons (also work with a mouse) */
    const held = { l:new Set(), r:new Set(), j:new Set(), cv:new Set() };
    let jumpEdge = false;
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:absolute;left:0;right:0;bottom:0;height:0;z-index:2;pointer-events:none;";
    const base = "position:absolute;bottom:12px;display:grid;place-items:center;border-radius:14px;background:rgba(12,8,36,.4);border:2px solid rgba(255,255,255,.42);color:#fff;pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;transition:background .15s ease-out;box-sizing:border-box;";
    const arrow = (d) => '<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
    [["l", arrow("M15 5 L7 12 L15 19 Z"), "left:12px;width:64px;height:64px;", "Run left"], ["r", arrow("M9 5 L17 12 L9 19 Z"), "left:84px;width:64px;height:64px;", "Run right"],
     ["j", "Jump", "right:12px;width:104px;height:72px;font:400 18px/1 " + K.FONT + ";", "Jump"]].forEach(([k, html, css, label]) => {
      const b = document.createElement("div"); b.innerHTML = html; b.setAttribute("role", "button"); b.setAttribute("aria-label", label); b.style.cssText = base + css; wrap.appendChild(b);
      const paint = () => { b.style.background = held[k].size ? "rgba(255,255,255,.3)" : "rgba(12,8,36,.4)"; };
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); held[k].add(e.pointerId); if (k === "j") jumpEdge = true; try { b.setPointerCapture(e.pointerId); } catch(err){} paint(); canvas.focus({ preventScroll:true }); });
      const up = (e) => { held[k].delete(e.pointerId); paint(); canvas.focus({ preventScroll:true }); };
      ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => b.addEventListener(ev, up));
    });
    hud.root.appendChild(wrap);
    /* tapping the right half of the game = jump */
    const cvDown = (e) => { canvas.focus({ preventScroll:true }); const r = canvas.getBoundingClientRect(); if (e.clientX - r.left > r.width / 2){ held.cv.add(e.pointerId); jumpEdge = true; try { canvas.setPointerCapture(e.pointerId); } catch(err){} } };
    const cvUp = (e) => held.cv.delete(e.pointerId);
    canvas.addEventListener("pointerdown", cvDown); ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => canvas.addEventListener(ev, cvUp));
    const input = () => ({ l:keys.l || held.l.size > 0, r:keys.r || held.r.size > 0, held:keys.u || keys.act || held.j.size > 0 || held.cv.size > 0 });

    /* ----- level flow ----- */
    function loadLevel(li){
      G.li = li; st.level = li + 1; G.L = buildLevel(G, li); G.lt = 0; G.levelT = 0; G.cp = { x:70, y:0 }; G.got = 0; G.lostHeart = false; G.rain = []; G.sprint = false;
      G.left = G.seconds ? Math.max(G.seconds, Math.ceil(G.L.w / G.RUN * 1.8)) : null;   /* a time limit never makes a level impossible */
      if (!G.hero){ G.hero = makeHero(G); st.hero = G.hero; }
      const h = G.hero; placeHero(h, 70, 0); h.face = 1; h.alpha = 1; h.shrink = 1; h.state = "wait"; h.inv = 0; h.wob = 0; h.landT = 0;
      G.L.door.open = 0; G.combo = 0; G.comboT = 0;
      snapCam();
    }
    function snapCam(){ const h = G.hero; G.cam.look = G.viewW * .16; G.cam.x = clamp(h.x + h.w / 2 - G.viewW * .42 + G.cam.look, -120, G.L.w - G.viewW + 40); G.cam.ty = G.cam.y = Math.min(h.y + h.h - G.viewH * .66, CAM_BOTTOM - G.viewH); }
    function wait(t, fn){ G.wait = { t, fn }; }
    function respawn(){
      const h = G.hero; placeHero(h, G.cp.x, G.cp.y - 2); h.state = "play"; h.inv = 1.2; h.appear = .35; h.wob = 0;
      G.parts.burst(G.cp.x, G.cp.y - 20, th.neon, 16, .5);
    }
    /* a hazard bump or a fall: shield saves you; otherwise lose a heart and go back to the flag */
    function ouch(fell){
      const h = G.hero, cx = h.x + h.w / 2;
      G.combo = 0; G.comboT = 0;
      if (G.pow.shield > 0){ G.pow.shield = 0; G.pops.add(cx, h.y - 12, "Shield saved you!", G.P.power("shield")); G.parts.burst(cx, h.y + h.h / 2, G.P.power("shield"), 20, .6);
        if (fell){ respawn(); } else { h.inv = 1.2; h.vy = -420; h.vx = -h.face * 120; } return; }
      G.hearts--; st.hearts = G.hearts; G.lostHeart = true; G.cam.shake = .35;
      if (fell){ st.score = Math.max(0, st.score - 10); h.state = "fall"; h.stT = .3; if (G.world === "river") G.parts.burst(cx, 48, "#FFFFFF", 18, .6); }
      else { h.state = "oops"; h.stT = .6; h.vx = 0; h.vy = 0; G.pops.add(cx, h.y - 12, "Oops!", "#FFFFFF"); }
    }
    function afterOuch(){ if (G.hearts <= 0){ G.hero.state = "out"; K.banner(hud.root, "So close!", "Out of hearts"); wait(1.3, () => finish(false, "out")); } else respawn(); }
    function enterDoor(){ const h = G.hero; h.state = "door"; h.stT = 0; h.vx = 0; h.face = 1; G.parts.burst(G.L.door.x + G.L.door.w / 2, G.L.door.y + 60, "#FFE680", 26, .8); }
    function levelClear(){
      const D = G.L.door, cx = D.x + D.w / 2, N = G.count;
      const par = G.L.w / G.RUN * 1.9, speedy = Math.max(0, Math.round((par - G.levelT) * 4));
      const all = G.got >= N, stars = all && !G.lostHeart ? 3 : G.got >= N * .6 ? 2 : 1;
      G.stars.push(stars);
      const bonus = 100 + speedy + (all ? 200 : 0); st.score += bonus; G.orbsTotal += G.got;
      G.pops.add(cx, D.y - 10, "+" + bonus, "#FFE45C"); if (all) G.pops.add(cx, D.y - 38, "Perfect!", th.neon);
      const starTxt = "★".repeat(stars) + "☆".repeat(3 - stars), sub = starTxt + "  " + G.got + "/" + N + " " + G.ws.word.toLowerCase();
      if (G.li + 1 >= G.levels){ G.hero.state = "won"; K.banner(hud.root, "You did it!", sub, 1600); wait(1.7, () => finish(true)); return; }
      K.banner(hud.root, "Level " + (G.li + 1) + " clear!", sub, 1500);
      G.hearts = Math.min(HEARTS, G.hearts + 1); st.hearts = G.hearts;
      G.hero.state = "gone";
      wait(1.6, () => { loadLevel(G.li + 1); K.banner(hud.root, "Level " + (G.li + 1), NEWS[G.li] || NEWS[1], 1500); wait(1.3, () => { G.hero.state = "play"; }); });
    }
    function finish(won, why){
      if (ended) return; ended = true;
      const b = K.best(TYPE, st.score), nb = b.isNew ? " New best!" : "";
      const total = G.orbsTotal, rating = G.stars.map((n) => "★".repeat(n) + "☆".repeat(3 - n)).join(" ");
      /* started part-way (c.startAt)? name the levels actually played */
      const cleared = !G.start ? "all " + G.levels + " level" + (G.levels > 1 ? "s" : "") : G.start + 1 === G.levels ? "level " + G.levels : "levels " + (G.start + 1) + " to " + G.levels;
      const text = won ? "You cleared " + cleared + " with " + st.score + " points and " + total + " " + G.ws.word.toLowerCase() + "! Level ratings: " + rating + "." + nb
        : (why === "time" ? "So close! Time ran out on level " + (G.li + 1) + " with " + st.score + " points." : "So close! You reached level " + (G.li + 1) + " with " + st.score + " points. Try again!") + nb;
      onEnd({ won, text });
    }
    /* combo: chain pickups and near misses; the multiplier grows x2 / x3 / x4 */
    const mult = () => 1 + Math.min(3, Math.floor(G.combo / 4));
    function chain(x, y, base, color){
      const before = mult(); G.combo++; G.comboT = 2.2; const m = mult(), pts = base * m * (G.pow.double > 0 ? 2 : 1);
      st.score += pts; G.pops.add(x, y - 14, "+" + pts, color || th.accent);
      if (m > before) G.pops.add(x, y - 40, "Combo x" + m + "!", th.neon);
    }

    /* ----- the hero's physics and everything it touches ----- */
    const overlapY = (h, p, top) => h.y + h.h > top + .01 && h.y < p.y + p.h;
    function stepHero(dt){
      const h = G.hero, L = G.L, I = input();
      h.inv = Math.max(0, h.inv - dt); h.appear = Math.max(0, h.appear - dt); h.landT = Math.max(0, h.landT - dt);
      if (h.state === "oops"){ h.stT -= dt; h.wob = h.stT; if (h.stT <= 0){ h.wob = 0; afterOuch(); } return; }
      if (h.state === "fall"){ h.vy = Math.min(MAXFALL, h.vy + GRAV * dt); h.y += h.vy * dt; h.stT -= dt; if (h.stT <= 0) afterOuch(); return; }
      if (h.state === "door"){ const D = L.door; h.stT += dt; D.open = clamp(h.stT / .5, 0, 1);
        if (h.stT > .3){ const tx = D.x + D.w / 2 - h.w / 2; h.vx = h.x < tx - 1 ? 90 : 0; h.x = approach(h.x, tx, 90 * dt); h.phase += Math.abs(h.vx) * dt * .075; }
        h.alpha = 1 - clamp((h.stT - .75) / .5, 0, 1); h.shrink = 1 - clamp((h.stT - .75) / .5, 0, 1) * .4;
        if (h.stT >= 1.35 && !h.cleared){ h.cleared = true; levelClear(); } return; }
      if (h.state !== "play") return;
      h.cleared = false;
      /* run and jump (coyote time + jump buffer; hold to jump higher) */
      const dir = (I.r ? 1 : 0) - (I.l ? 1 : 0);
      if (dir) h.face = dir;
      h.vx = approach(h.vx, dir * G.RUN, (dir ? (h.onGround ? 2600 : 1700) : (h.onGround ? 3000 : 700)) * dt);
      const pressed = keys.take("u") | keys.take("act");   /* both taken, so neither lingers */
      if (jumpEdge || pressed){ h.buffer = .14; jumpEdge = false; } else h.buffer = Math.max(0, h.buffer - dt);
      h.coyote = h.onGround ? .1 : Math.max(0, h.coyote - dt);
      if (h.buffer > 0 && h.coyote > 0){ h.vy = -JUMP * (G.pow.boots > 0 ? 1.22 : 1); h.onGround = false; h.ref = null; h.coyote = 0; h.buffer = 0; h.springing = false; G.parts.burst(h.x + h.w / 2, h.y + h.h, "rgba(255,255,255,.8)", 5, .3); }
      let g = GRAV; if (h.vy < 0 && !I.held && !h.springing) g *= 2.6;
      h.vy = Math.min(MAXFALL, h.vy + g * dt); if (h.vy >= 0) h.springing = false;
      if (h.ref && h.ref.kind === "move"){ h.x += h.ref.dx; h.y += h.ref.dy; }
      if (G.fx.wind && !h.onGround) h.x += (26 + 18 * Math.sin(G.time * .7)) * dt;
      /* move across, stopping at block sides */
      const ox = h.x; h.x = clamp(h.x + h.vx * dt, -200, L.w - h.w - 10);
      for (const p of L.plats){ if (!p.solid || h.x + h.w <= p.x || h.x >= p.x + p.w || !overlapY(h, p, p.y)) continue;
        if (ox + h.w <= p.x + .5) h.x = p.x - h.w; else if (ox >= p.x + p.w - .5) h.x = p.x + p.w; else h.x = (h.x + h.w / 2 < p.x + p.w / 2) ? p.x - h.w : p.x + p.w; h.vx = 0; }
      /* move up/down: land on tops (one-way for floating platforms), bump heads on blocks */
      const prevB = h.y + h.h, prevT = h.y, was = h.onGround, vyIn = h.vy; h.y += h.vy * dt; h.onGround = false; h.ref = null;
      for (const p of L.plats){
        if (p.kind === "crumble" && p.st >= 2) continue;
        const grace = p.solid ? -1 : 6;   /* floating ledges are a little wider to land on (kid-friendly) */
        if (h.x + h.w <= p.x - grace || h.x >= p.x + p.w + grace) continue;
        const top = p.y;
        if (p.solid){ if (!overlapY(h, p, top)) continue;
          if (prevB <= top + 2){ land(p, top, was, vyIn); } else if (prevT >= p.y + p.h - 2){ h.y = p.y + p.h; h.vy = Math.max(0, h.vy); } }
        else if (h.vy >= 0 && prevB <= Math.max(top, top - p.dy) + 2 && h.y + h.h >= top) land(p, top, was, vyIn);
      }
      /* spring pads */
      const cx = h.x + h.w / 2;
      if (h.onGround && h.ref && h.ref.kind === "ground") for (const pd of L.pads) if (cx > pd.x - 2 && cx < pd.x + pd.w + 2 && Math.abs(h.y + h.h - pd.y) < 2){ h.vy = -SPRING * (G.pow.boots > 0 ? 1.1 : 1); h.springing = true; h.onGround = false; h.ref = null; pd.sq = 1; G.parts.burst(cx, pd.y - 10, th.accent, 12, .5); G.pops.add(cx, pd.y - 50, "Boing!", th.accent); }
      if (h.y > PIT_Y){ ouch(true); return; }
      /* hazards and rollers (forgiving hitboxes) plus near misses */
      const hx0 = h.x + 4, hx1 = h.x + h.w - 4, hy0 = h.y + 5, hy1 = h.y + h.h;
      if (h.inv <= 0){
        for (const z of L.haz){ if (hx1 > z.x + 4 && hx0 < z.x + z.w - 4 && hy1 > z.y + 3 && hy0 < z.y + z.h){ ouch(false); return; }
          if (hx1 > z.x && hx0 < z.x + z.w && hy1 <= z.y + 3 && z.y - hy1 < 18 && G.lt - z.nm > 2){ z.nm = G.lt; G.pops.add(cx, h.y - 30, "Near miss!", th.neon2); chain(cx, h.y, 5, th.neon2); } }
        for (const o of L.rolls){ const nx = clamp(o.x, hx0, hx1), ny = clamp(o.y, hy0, hy1), d = Math.hypot(o.x - nx, o.y - ny);
          if (d < o.r - 3){ ouch(false); return; }
          if (d < o.r + 14 && hy1 < o.y - o.r + 2 && G.lt - o.nm > 2){ o.nm = G.lt; G.pops.add(cx, h.y - 30, "Near miss!", th.neon2); chain(cx, h.y, 5, th.neon2); } }
      }
      /* pickups: collectibles, bonus gems, power-ups, flags */
      const cy = h.y + h.h / 2, R = 26 * h.s, mag = G.pow.magnet > 0;
      const grab = (o, r) => (o.x - cx) * (o.x - cx) + (o.y - cy) * (o.y - cy) < r * r;
      L.orbs.forEach((o) => { if (o.got) return;
        if (mag){ const dx = cx - o.x, dy = cy - o.y, d = Math.hypot(dx, dy); if (d < 170){ const sp = 420 * dt / Math.max(d, 1); o.x += dx * Math.min(1, sp); o.y += dy * Math.min(1, sp); } }
        if (grab(o, R)){ o.got = true; G.got++; G.parts.burst(o.x, o.y, th.accent, 12, .45); chain(o.x, o.y, 10); } });
      G.rain.forEach((o) => { if (!o.got && grab(o, R + 6)){ o.got = true; G.parts.burst(o.x, o.y, th.neon2, 8, .4); chain(o.x, o.y, 15, th.neon2); } });
      L.gems.forEach((g) => { if (!g.got && grab(g, R + 6)){ g.got = true; G.parts.burst(g.x, g.y, th.neon, 22, .7); G.pops.add(g.x, g.y - 34, "Bonus gem!", th.neon); chain(g.x, g.y, 50, th.neon); } });
      L.powers.forEach((p) => { if (!p.got && grab(p, R + 8)){ p.got = true; G.pow[p.kind] = POWERS[p.kind].secs; G.parts.burst(p.x, p.y, G.P.power(p.kind), 22, .7); G.pops.add(p.x, p.y - 30, POWERS[p.kind].label, G.P.power(p.kind)); } });
      L.flags.forEach((f) => { if (!f.on && cx > f.x){ f.on = true; G.cp = { x:f.x, y:0 }; G.parts.burst(f.x + 14, f.y - 56, th.neon2, 16, .5); G.pops.add(f.x, f.y - 84, "Checkpoint!", th.neon2); } });
      /* the final sprint (last level): a star shower near the door */
      if (G.li === G.levels - 1 && !G.sprint && cx > L.sprintX){ G.sprint = true; G.sprintT = 6; K.banner(hud.root, "Final sprint!", "Catch the shower!", 1200); }
      const D = L.door; if (h.onGround && cx > D.x + 18 && cx < D.x + D.w - 18) enterDoor();
    }
    function land(p, top, was, vyIn){
      const h = G.hero; h.y = top - h.h; h.vy = 0; h.onGround = true; h.ref = p;
      if (!was && vyIn > 250){ h.landT = .14; if (vyIn > 600) G.parts.burst(h.x + h.w / 2, top, "rgba(255,255,255,.7)", 6, .3); }
      if (p.kind === "crumble" && p.st === 0){ p.st = 1; p.tm = .9 / Math.min(1, G.sm); }
    }
    /* moving platforms, crumbly ledges, rollers, pads, falling shower */
    function stepWorld(dt){
      const L = G.L; G.lt += dt;
      for (const p of L.plats){
        if (p.kind === "move"){ const k = G.lt * p.sp * G.sm + p.ph, nx = p.bx + p.ax * Math.sin(k), ny = p.by + p.ay * Math.sin(k); p.dx = nx - p.x; p.dy = ny - p.y; p.x = nx; p.y = ny; }
        else if (p.kind === "crumble"){ if (p.st === 1){ p.tm -= dt; if (p.tm <= 0){ p.st = 2; p.vy = 0; } } else if (p.st === 2){ p.vy += 1400 * dt; p.oy += p.vy * dt; if (p.oy > 300){ p.st = 3; p.tm = 2.6; } } else if (p.st === 3){ p.tm -= dt; if (p.tm <= 0){ p.st = 0; p.oy = 0; p.fade = 1; } } if (p.fade > 0) p.fade = Math.max(0, p.fade - dt * 2.5); }
      }
      for (const o of L.rolls){ const sp = 78 * G.sm * (1 + .06 * G.li) * clamp(Math.min(o.x - o.x0, o.x1 - o.x) / 40, .3, 1); o.x += o.dir * sp * dt; o.rot += o.dir * sp * dt / o.r; if (o.x <= o.x0){ o.x = o.x0; o.dir = 1; } if (o.x >= o.x1){ o.x = o.x1; o.dir = -1; } }
      for (const pd of L.pads) pd.sq = Math.max(0, pd.sq - dt * 4);
      if (G.sprint && G.sprintT > 0){ G.sprintT -= dt; G.rainT = (G.rainT || 0) - dt; if (G.rainT <= 0){ G.rainT = .16; const h = G.hero; G.rain.push({ x:h.x + 40 + Math.random() * G.viewW * .5, y:G.cam.y - 20, vy:120 + Math.random() * 60, got:false }); } }
      G.rain.forEach((o) => { if (o.y < -16) o.y = Math.min(-16, o.y + o.vy * dt); });   /* shower drops settle just above the floor */
      if (G.rain.some((o) => o.got)) G.rain = G.rain.filter((o) => !o.got);
      if (G.rain.length > 60) G.rain.shift();
    }
    /* smooth camera with look-ahead; vertical follow uses a calm band */
    function stepCam(dt){
      const h = G.hero, cam = G.cam, vw = G.viewW, vh = G.viewH;
      cam.look = lerp(cam.look, h.face * vw * .16, ease(2.2, dt));
      const tx = clamp(h.x + h.w / 2 - vw * .42 + cam.look, -120, G.L.w - vw + 40), feet = h.y + h.h;
      if (h.state === "play" || h.state === "door"){
        if (h.onGround) cam.ty = feet - vh * .66;
        else { if (h.y < cam.ty + vh * .2) cam.ty = h.y - vh * .2; if (feet > cam.ty + vh * .85) cam.ty = feet - vh * .85; }
      }
      cam.ty = clamp(cam.ty, -900, CAM_BOTTOM - vh);
      cam.x = lerp(cam.x, tx, ease(6, dt)); cam.y = lerp(cam.y, cam.ty, ease(4, dt));
      cam.shake = Math.max(0, cam.shake - dt);
    }
    function stepAnim(dt){
      const h = G.hero;
      if (h.onGround) h.phase += Math.abs(h.vx) * dt * .075;
      h.blinkT -= dt; if (h.blinkT <= 0){ h.blink = 1; if (h.blinkT < -.12){ h.blinkT = 2.5 + Math.random() * 2.5; h.blink = 0; } } else h.blink = 0;
      const target = -(h.vx * h.face) / Math.max(1, G.RUN) * .45 + clamp(h.vy * .0005, -.3, .3);
      h.antV += (target - h.ant) * 140 * dt - h.antV * 9 * dt; h.ant += h.antV * dt;
      updScarf(G, h, dt);
      if (G.fx.magic && h.state === "play" && (Math.abs(h.vx) > 30 || !h.onGround)){ h.trailT -= dt; if (h.trailT <= 0){ h.trailT = .022; G.parts.trail(h.x + h.w / 2 + (Math.random() - .5) * 10, h.y + h.h * .6 + (Math.random() - .5) * 10, [th.neon, th.neon2, th.accent][Math.floor(Math.random() * 3)]); } }
    }
    function update(dt){
      if (G.wait){ G.wait.t -= dt; if (G.wait.t <= 0){ const f = G.wait.fn; G.wait = null; f(); } }
      if (G.go){ G.go = false; G.hero.state = "play"; }
      stepWorld(dt); stepHero(dt); stepAnim(dt); stepCam(dt);
      const s = G.hero.state;
      if (s === "play" || s === "oops" || s === "fall"){
        G.levelT += dt; G.elapsed += dt;
        Object.keys(G.pow).forEach((k) => { G.pow[k] = Math.max(0, G.pow[k] - dt); });
        if (G.comboT > 0){ G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
        if (G.seconds){ G.left -= dt; if (G.left <= 0 && !ended){ G.left = 0; G.hero.state = "out"; K.banner(hud.root, "Time's up!", "So close!"); wait(1.2, () => finish(false, "time")); } }
      }
      G.parts.update(dt); G.pops.update(dt);
    }

    /* in-canvas status under the HUD row: hearts, combo meter, active power-ups with timer rings */
    G.hudDraw = (c2) => {
      const d = G.dpr, x0 = 12 * d, y0 = (G.hudY || 64) * d, hs = 9 * d;
      c2.save();
      for (let i = 0; i < HEARTS; i++){ const x = x0 + hs + i * hs * 2.5, y = y0 + hs, on = i < G.hearts;
        c2.beginPath(); c2.moveTo(x, y + hs * .9); c2.bezierCurveTo(x - hs * 1.4, y - hs * .1, x - hs * .7, y - hs * 1.1, x, y - hs * .35); c2.bezierCurveTo(x + hs * .7, y - hs * 1.1, x + hs * 1.4, y - hs * .1, x, y + hs * .9);
        c2.fillStyle = on ? "#FF5C7A" : "rgba(255,255,255,.18)"; if (on){ c2.shadowColor = "#FF5C7A"; c2.shadowBlur = 8 * d; } c2.fill(); c2.shadowBlur = 0; c2.lineWidth = 1.5 * d; c2.strokeStyle = "rgba(10,6,30,.8)"; c2.stroke(); }
      const m = mult(), my = y0 + hs * 2 + 7 * d, mw = 74 * d;
      if (G.combo > 0){ rrect(c2, x0, my, mw, 7 * d, 3.5 * d); c2.fillStyle = "rgba(10,6,30,.6)"; c2.fill(); const fill = m >= 4 ? 1 : (G.combo % 4) / 4 + .05;
        rrect(c2, x0, my, mw * fill * clamp(G.comboT / 2.2 + .25, .25, 1), 7 * d, 3.5 * d); c2.fillStyle = th.neon; c2.shadowColor = th.neon; c2.shadowBlur = 8 * d; c2.fill(); c2.shadowBlur = 0;
        if (m > 1){ c2.font = Math.round(14 * d) + "px " + K.FONT; c2.textBaseline = "middle"; c2.lineWidth = 3 * d; c2.strokeStyle = "rgba(10,6,30,.85)"; c2.strokeText("x" + m, x0 + mw + 6 * d, my + 4 * d); c2.fillStyle = "#FFE45C"; c2.fillText("x" + m, x0 + mw + 6 * d, my + 4 * d); } }
      let px = x0 + HEARTS * hs * 2.5 + 8 * d;
      Object.keys(POWERS).forEach((k) => { const left = G.pow[k]; if (left <= 0) return; const col = G.P.power(k), r = 11 * d, x = px + r, y = y0 + hs;
        circle(c2, x, y, r, col); c2.beginPath(); c2.arc(x, y, r + 3 * d, -Math.PI / 2, -Math.PI / 2 + TAU * left / POWERS[k].secs); c2.strokeStyle = "#FFFFFF"; c2.lineWidth = 2.5 * d; c2.lineCap = "round"; c2.stroke();
        powerIcon(c2, k, x, y, r, col); px += r * 2 + 10 * d; });
      c2.restore();
    };

    /* keep the hearts row just under the HUD tags (they wrap onto more rows in a narrow box) */
    function measureHud(){ try { const rb = hud.root.getBoundingClientRect(), tb = Math.max(hud.score ? hud.score.getBoundingClientRect().bottom : 0, hud.time ? hud.time.getBoundingClientRect().bottom : 0) - rb.top; G.hudY = Math.max(64, Math.round(tb + 8)); } catch(e){ G.hudY = 64; } }
    addEventListener("resize", measureHud);

    /* the loop: fixed-step simulation, one draw per frame */
    function frame(now){
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = clamp((now - last) / 1000, 0, .05); last = now;
      if (!st.paused){ acc += dt; let n = 0; while (acc >= STEP && n < 8){ update(STEP); acc -= STEP; n++; } if (n >= 8) acc = 0; G.time += dt; }
      shown = st.score < shown ? st.score : Math.min(st.score, shown + Math.max(1, (st.score - shown) * .15));
      const a = "Level " + (G.li + 1) + "/" + G.levels + " · " + Math.round(shown) + " pts", b = G.ws.word + " " + G.got + "/" + G.count + " · " + K.clock(G.seconds ? G.left : G.levelT);
      if (a !== hudA || b !== hudB){ hudA = a; hudB = b; K.hudSet(hud, a, b); measureHud(); }
      render(ctx, G);
    }

    loadLevel(G.start);   /* c.startAt jumps straight to a later level (same banner as reaching it) */
    K.countdown(hud.root, () => { if (alive){ G.go = true; setTimeout(() => { if (alive){ if (G.start) K.banner(hud.root, "Level " + (G.li + 1), NEWS[G.li] || NEWS[1], 2000); else K.banner(hud.root, "Find the golden door!", NEWS[0], 2600); } }, 650); } });
    raf = requestAnimationFrame(frame);
    return {
      st,
      stop(){ if (!alive) return; alive = false; cancelAnimationFrame(raf); keys.dispose(); fit.dispose(); wrap.remove(); removeEventListener("resize", measureHud);
        canvas.removeEventListener("pointerdown", cvDown); ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => canvas.removeEventListener(ev, cvUp)); },
      pause(p){ st.paused = !!p; if (!p){ keys.take("u"); keys.take("act"); jumpEdge = false; last = performance.now(); } },
    };
  }

  /* ---------- a still picture: the hero mid-jump over a gap, orbs ahead and the golden door ---------- */
  function snapshot(canvas, c){
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    const W = canvas.width = Math.max(1, Math.round((r.width || 320) * d)), H = canvas.height = Math.max(1, Math.round((r.height || 200) * d));
    const G = makeGame(c); G.W = W; G.H = H; G.dpr = d; setView(G); G.time = 1.3; G.li = 0;
    const plats = [{ id:1, x:-300, y:0, w:500, h:700, solid:true, kind:"ground" }, { id:2, x:320, y:0, w:640, h:700, solid:true, kind:"ground" }, { id:3, x:370, y:-150, w:92, h:16, solid:false, kind:"float" }];
    G.L = { plats, pads:[], haz:[], rolls:[], flags:[{ x:110, y:0, on:true }], rain:[], gems:[{ x:416, y:-200, got:false }], powers:[{ x:60, y:-110, kind:"magnet", got:false }],
      orbs:[{ x:296, y:-140 }, { x:332, y:-118 }, { x:364, y:-86 }, { x:520, y:-30 }, { x:556, y:-30 }].map((o) => Object.assign(o, { got:false })),
      door:{ x:610, y:-128, w:88, h:128, open:0 }, w:960 };
    const h = G.hero = makeHero(G); h.state = "play"; h.onGround = false; h.vx = G.RUN; h.vy = -160; h.face = 1; h.x = 252 - h.w / 2; h.y = -118; h.ant = -.35;
    const a = scarfAnchor(h); h.scarf.forEach((p, i) => { p.x = a.x - i * 4.3 * h.s; p.y = a.y + i * 1.6 * h.s; });
    G.cam.x = Math.max(h.x - G.viewW * .3, G.L.door.x + G.L.door.w + 30 - G.viewW); G.cam.y = Math.min(-G.viewH * .66, CAM_BOTTOM - G.viewH);
    if (G.fx.magic) for (let i = 0; i < 18; i++) G.parts.trail(h.x - i * 7, h.y + 22 + i * 2.6 + (Math.random() - .5) * 6, [G.P.th.neon, G.P.th.neon2, G.P.th.accent][i % 3]);
    G.pops.add(214, -120, "+10", G.P.th.accent);
    render(canvas.getContext("2d"), G);
  }

  AGM.games.runner = { run, snapshot, supports:{ startAt:true, big:true } };
})();

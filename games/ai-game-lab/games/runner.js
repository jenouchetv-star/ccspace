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

  /* c.tour = a list of worlds: level n (0-based li) is played in c.tour[li % length] and c.world is then not used for
     play; a tour of six worlds may have six levels. Stills (noTour) always draw c.world. */
  function makeGame(c, noTour){
    const F = K.fx(c), plain = !!c.plain, pc = plain ? gray : (x) => x;
    const tour = !noTour && Array.isArray(c.tour) ? c.tour.filter((w) => WORLDS[w]) : [];
    const sm = K.speedMult(c) * (F.calm ? .85 : 1), levels = clamp(Math.round(c.levels || 3), 1, tour.length ? Math.max(5, Math.min(6, tour.length)) : 5);
    const G = { c, tour:tour.length ? tour : null, fx:F, plain, pc, sm, RUN:250 * sm,
      start:clamp(Math.round(+c.startAt || 0), 0, levels - 1),   /* c.startAt: begin on this level (0-based) */
      big:!!c.big,                                                /* c.big: every course about 40% longer */
      levels, count:clamp(Math.round(c.count || 20), 5, 40),
      seconds:c.seconds ? clamp(Math.round(c.seconds), 15, 900) : null, s:clamp(+c.size || 1, .8, 1.3),
      time:0, lt:0, cam:{ x:0, y:0, look:0, ty:0, shake:0 }, W:640, H:400, dpr:1, sc:1, viewW:640, viewH:420, baseCamY:-300,
      parts:K.particles(), pops:K.popups(), rain:[] };
    setWorld(G, worldAt(G, G.start));
    return G;
  }
  const worldAt = (G, li) => G.tour ? G.tour[li % G.tour.length] : G.c.world;
  /** Points the game at one world: its collectible/hazard/block kinds and its palette. */
  function setWorld(G, w){
    const world = WORLDS[w] ? w : "space", th = K.theme(G.tour ? Object.assign({}, G.c, { world }) : G.c), pc = G.pc;
    G.world = world; G.ws = WORLDS[world]; G._gk = null;
    G.P = { th, pc, edge:world === "sky" ? th.neon2 : th.neon, wood:pc("#C08A52"), woodD:pc("#6E4526"), leaf:pc("#46B45E"), leafD:pc("#2A7A3C"),
      dirt:pc("#9C6B3C"), dirt2:pc("#B07C48"), rainbow:RAINBOW.map(pc), power:(k) => pc(POWERS[k].color) };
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
  /* the line under "Level n": level 5 is the last one except on a six-world tour, where level 6 is */
  const news = (G, li) => li >= 4 ? (li === G.levels - 1 ? NEWS[4] : "Even longer, even trickier!") : NEWS[li] || NEWS[1];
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
    const g = ctx.createRadialGradient(-3, -29, 1.5, 0, -22, 16); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.5, "#F1EEFF"); g.addColorStop(1, "#BDB3E6");
    ctx.beginPath(); ctx.ellipse(0, -22, 13, 13.5, 0, 0, TAU);
    if (G.fx.glow){ ctx.shadowColor = th.neon; ctx.shadowBlur = 16 * G.sc; }
    ctx.fillStyle = g; ctx.fill(); ctx.shadowBlur = 0;
    /* gloss: soft shade low on the body, a warm sunset rim light, a sharp highlight up top */
    ctx.save(); ctx.clip();
    const ao = ctx.createLinearGradient(0, -24, 0, -8.5); ao.addColorStop(0, "rgba(70,50,140,0)"); ao.addColorStop(1, "rgba(70,50,140,.3)"); ctx.fillStyle = ao; ctx.fillRect(-14, -24, 28, 16);
    ctx.beginPath(); ctx.ellipse(0, -22, 12.1, 12.6, 0, -.9, .9); ctx.strokeStyle = "rgba(255,190,130,.8)"; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(-8.4, -30.4, 2.6, 1.3, -.8, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -22, 13, 13.5, 0, 0, TAU);
    ctx.lineWidth = 1.6; ctx.strokeStyle = HC.line; ctx.stroke();
    if (G.fx.glow){ ctx.beginPath(); ctx.ellipse(0, -22, 14.4, 14.9, 0, 0, TAU); ctx.strokeStyle = A(th.neon, .9); ctx.lineWidth = 1.3; ctx.stroke(); }
    /* scarf band and knot */
    ctx.save(); ctx.beginPath(); ctx.ellipse(0, -22, 13, 13.5, 0, 0, TAU); ctx.clip();
    ctx.fillStyle = HC.scarf; ctx.fillRect(-14, -15.5, 28, 6); ctx.fillStyle = HC.stripe; ctx.fillRect(-14, -13.4, 28, 1.4); ctx.restore();
    /* side ear disc */
    circle(ctx, -10.6, -24.5, 3.7, HC.ear); ctx.lineWidth = 1.2; ctx.stroke(); circle(ctx, -10.6, -24.5, 1.3, "#FFFFFF");
    /* visor with big friendly eyes */
    rrect(ctx, -6.5, -32.5, 18.5, 14, 6.5); ctx.fillStyle = HC.visor; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = HC.line; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-1.5, -29.5, 3.6, 1.6, -.3, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.36)"; ctx.fill();
    ctx.save(); rrect(ctx, -6.5, -32.5, 18.5, 14, 6.5); ctx.clip(); const vg = ctx.createLinearGradient(0, -32.5, 0, -18.5); vg.addColorStop(0, "rgba(125,249,255,0)"); vg.addColorStop(1, "rgba(125,249,255,.18)"); ctx.fillStyle = vg; ctx.fillRect(-7, -27, 20, 9);
    ctx.beginPath(); ctx.moveTo(6, -32.5); ctx.lineTo(9, -32.5); ctx.lineTo(4, -18.5); ctx.lineTo(1, -18.5); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.07)"; ctx.fill(); ctx.restore();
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

  /* ---------- world blocks: chunky 3D ledges (textured side, lit grass/stone/cloud/deck top, bevel, underside shade) ----------
     The side and top textures are painted once per world (see buildWorld) and tiled here. Collision is unchanged:
     floating ledges are drawn a little deeper than they collide, which only looks chunkier. */
  function edge(ctx, G, x, y, w){ K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(x + 5, y + .5); ctx.lineTo(x + w - 5, y + .5); }, G.P.edge, G.fx.calm ? 1.2 : 1.6); }
  function blockPath(ctx, x, y, w, D, r, jag){
    if (!jag){ rrect(ctx, x, y, w, D, r); return; }
    const R = rng(jag * 131 + 7), n = Math.max(3, Math.round(w / 22));   /* rocky underside for space ledges */
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w - 2, y + D * .62);
    for (let i = n - 1; i >= 1; i--) ctx.lineTo(x + w * i / n, y + D * (.7 + R() * .45));
    ctx.lineTo(x + 2, y + D * .62); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function drawBlock(ctx, G, p, x, y, w, ground){
    const S = G.gfx, B = LOOK[G.world].block, D = ground ? Math.min(330, G.cam.y + G.viewH + 16 - y) : B.floatD;
    if (D <= 0) return;
    const LS = S.ledge && S.ledge[ground ? "ground" : "float"];
    if (LS){ paintedLedge(ctx, G, LS, p, x, y, w, ground ? D : 0); return; }   /* the painted ledge; the drawn one below is the fallback */
    const tex = S.side.cv, ky = tex.height / 330, hpx = Math.min(tex.height, Math.ceil((D + 1) * ky)), dh = hpx / ky;
    blockPath(ctx, x, y, w, D, ground ? 9 : 10, B.jag && !ground ? p.id + 1 : 0);
    ctx.save(); ctx.clip();
    for (let tx = Math.floor(x / 256) * 256; tx < x + w; tx += 256) ctx.drawImage(tex, 0, 0, tex.width, hpx, tx, y, 256.6, dh);
    ctx.drawImage(S.eL, x, y, 14, D); ctx.drawImage(S.eR, x + w - 9, y, 9, D);   /* shade on the left, warm sun rim on the right */
    if (!ground) ctx.drawImage(S.eB, x, y + D * .45, w, D * .55 + 2);             /* the underside falls into shadow */
    ctx.restore();
    ctx.lineWidth = 1.2; ctx.strokeStyle = S.line; ctx.stroke();
    if (S.puff){ const r = ground ? 13 : 10; ctx.drawImage(S.puff, x - r * .9, y + 3 - r * .4, r * 2, r * 2); ctx.drawImage(S.puff, x + w - r * 1.1, y + 3 - r * .4, r * 2, r * 2); }
    /* the top: tiled cap texture with a little overhang past both ends */
    ctx.save(); rrect(ctx, x - 3, y - 10, w + 6, 44, 9); ctx.clip();
    const cv = S.cap.cv; for (let tx = Math.floor((x - 3) / 256) * 256; tx < x + w + 3; tx += 256) ctx.drawImage(cv, tx, y - 10, 256.6, 40);
    ctx.restore();
    if (B.endLeaves && !ground && !G.plain) [x + 2, x + w - 2].forEach((lx, i) => { for (let k = 0; k < 3; k++){ ctx.beginPath(); ctx.ellipse(lx + (i ? 1 : -1) * k * 5, y + 4 + k * 3, 7, 3.8, (i ? .6 : -.6) + k * .4, 0, TAU); ctx.fillStyle = k % 2 ? G.P.leafD : G.P.leaf; ctx.fill(); } });
    if (S.deco && !G.plain){ const R = rng(p.id * 97 + 3), n = Math.floor(w / 70); for (let i = 0; i < n; i++){ const fx = x + 10 + R() * (w - 20); ctx.drawImage(S.deco[Math.floor(R() * S.deco.length)], fx - 5, y - 10, 10, 10); } }
    if (B.neon) edge(ctx, G, x, y, w);
  }
  /* river ledges: glossy lily pads on the water */
  function lilyPad(ctx, G, p, x, y, w){ const P = G.P, cx = x + w / 2, cy = y + 6, b = Math.sin(G.time * 2 + p.id) * .8, leaf = p.kind === "crumble" ? mix(P.leaf, "#E8D35A", .45) : P.leaf;
    ctx.beginPath(); ctx.ellipse(cx, cy + 6, w / 2 + 6, 5, 0, 0, TAU); ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, cy + 5 + b, w / 2 + 3, 6, 0, 0, TAU); ctx.fillStyle = "rgba(10,50,60,.3)"; ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, cy + b); ctx.ellipse(cx, cy + b, w / 2 + 4, 8.5, 0, .25, TAU - .25); ctx.closePath();
    const g = ctx.createRadialGradient(cx - w * .15, cy - 3 + b, 2, cx, cy + b, w / 2 + 4); g.addColorStop(0, mix(leaf, "#FFFFFF", .35)); g.addColorStop(.6, leaf); g.addColorStop(1, P.leafD); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = P.leafD; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = A(P.leafD, .55); ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < 5; k++){ const a = .7 + k * 1.15; ctx.moveTo(cx, cy + b); ctx.lineTo(cx + Math.cos(a) * (w / 2 - 2), cy + b + Math.sin(a) * 6); } ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx - w * .2, cy - 3 + b, w * .16, 1.6, 0, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.4)"; ctx.fill();
    if (!G.plain && p.id % 3 === 0){ for (let k = 0; k < 5; k++){ ctx.beginPath(); ctx.ellipse(cx - w * .25 + Math.cos(k * 1.26) * 3, cy - 3 + b + Math.sin(k * 1.26) * 2, 3, 2, k * 1.26, 0, TAU); ctx.fillStyle = P.pc("#FF9EC4"); ctx.fill(); } circle(ctx, cx - w * .25, cy - 3 + b, 1.6, P.pc("#FFE45C")); }
    ctx.beginPath(); ctx.ellipse(cx, cy + b, w / 2 + 4, 8.5, 0, Math.PI + .3, TAU - .3); ctx.strokeStyle = "rgba(255,255,220,.55)"; ctx.lineWidth = 1.3; ctx.stroke(); }
  /* treehouse wobbly ledges: an old rope bridge */
  function ropeBridge(ctx, G, p, x, y, w){ const P = G.P;
    ctx.strokeStyle = P.pc("#D9C08A"); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 4, y - 12); ctx.quadraticCurveTo(x + w / 2, y - 4, x + w + 4, y - 12); ctx.stroke();
    for (let px = x; px < x + w - 2; px += 14){ rrect(ctx, px + 1, y, 12, 9, 2); const g = ctx.createLinearGradient(0, y, 0, y + 9); g.addColorStop(0, mix(P.wood, "#FFFFFF", .2)); g.addColorStop(1, P.woodD); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = P.woodD; ctx.lineWidth = 1; ctx.stroke(); } }
  function drawPlat(ctx, G, p){
    let x = p.x, y = p.y, alpha = 1;
    if (p.kind === "crumble"){ if (p.st === 3) return; if (p.st === 1) x += Math.sin(G.time * 60) * 1.3; if (p.st === 2){ y += p.oy; alpha = clamp(1 - p.oy / 160, 0, 1); } if (p.fade > 0) alpha = 1 - p.fade; }
    ctx.save(); ctx.globalAlpha *= alpha;
    const ground = p.kind === "ground", blk = G.ws.block;
    if (!ground && blk === "dock") lilyPad(ctx, G, p, x, y, p.w);
    else if (!ground && blk === "wood" && p.kind === "crumble") ropeBridge(ctx, G, p, x, y, p.w);
    else drawBlock(ctx, G, p, x, y, p.w, ground);
    if (p.kind === "crumble"){ ctx.strokeStyle = A("#1A0B30", .65); ctx.lineWidth = 1.4; ctx.beginPath(); for (let k = 1; k < 3; k++){ const cx = x + p.w * k / 3; ctx.moveTo(cx, y + 1); ctx.lineTo(cx - 4, y + 5); ctx.lineTo(cx + 3, y + 9); ctx.lineTo(cx - 2, y + 13); } ctx.stroke(); }
    if (p.kind === "move"){ ctx.fillStyle = A(G.P.th.neon2, .85); const cx = x + p.w / 2, cy = y + 20;
      ctx.beginPath(); if (p.ay){ ctx.moveTo(cx - 5, cy); ctx.lineTo(cx, cy - 6); ctx.lineTo(cx + 5, cy); ctx.moveTo(cx - 5, cy + 4); ctx.lineTo(cx, cy + 10); ctx.lineTo(cx + 5, cy + 4); } else { ctx.moveTo(cx - 8, cy - 5); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 8, cy + 5); ctx.moveTo(cx + 8, cy - 5); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 8, cy + 5); } ctx.fill(); }
    ctx.restore();
  }
  /* a soft shadow on whatever ledge is under x (the hero's contact shadow) */
  function contactShadow(ctx, G, x, feet, w){
    let top = Infinity; for (const p of G.L.plats){ if (p.kind === "crumble" && p.st >= 2) continue; if (x > p.x - 2 && x < p.x + p.w + 2 && p.y >= feet - 3 && p.y < top) top = p.y; }
    const d = top - feet; if (!(d < 230)) return; const k = 1 - Math.max(0, d) / 230, rw = w * (.55 + .45 * k);
    ctx.save(); ctx.globalAlpha *= .85 * k; ctx.drawImage(G.gfx.shadow, x - rw, top - 3.5, rw * 2, 7); ctx.restore();
  }
  /* how each end of a ground run meets its neighbours: 0 = open end or a lower run (s[2] / s[3] = that lower run's top,
     if any), 1 = a run at the same height continues it, 2 = a taller run stands against it (reach a little under it) */
  const SIDES = new WeakMap();
  function groundSides(G, p){
    let s = SIDES.get(p); if (s) return s; s = [0, 0, null, null];
    for (const q of G.L.plats){ if (q === p || q.kind !== "ground") continue;
      const k = Math.abs(q.y - p.y) < 1 ? 1 : q.y < p.y ? 2 : 0;
      if (Math.abs(q.x + q.w - p.x) < 1.5){ s[0] = Math.max(s[0], k); if (!k) s[2] = s[2] == null ? q.y : Math.min(s[2], q.y); }
      if (Math.abs(p.x + p.w - q.x) < 1.5){ s[1] = Math.max(s[1], k); if (!k) s[3] = s[3] == null ? q.y : Math.min(s[3], q.y); } }
    SIDES.set(p, s); return s;
  }
  /* ground runs are drawn lowest first, so a taller step always covers the edge of the one below it */
  const ORDER = new WeakMap();
  function platOrder(L){
    let o = ORDER.get(L.plats); if (o && o.n === L.plats.length) return o.list;
    const list = L.plats.filter((p) => p.kind === "ground").sort((a, b) => b.y - a.y).concat(L.plats.filter((p) => p.kind !== "ground"));
    ORDER.set(L.plats, { n:L.plats.length, list }); return list;
  }
  /* a painted ledge of any width: end pieces (inner edge feathered) over the looping middle. The middle is tiled from
     world x = 0, so runs that touch at the same height join without a seam. Grass line = walkable top (y). Ground runs
     use the deep cut (soil carried on to the bottom of the view); D = how deep to draw them. Raised runs are cliffs. */
  function paintedLedge(ctx, G, LS, p, x, y, w, D){
    const sc = G.sc, ground = D > 0;
    if (ground && LS.mat && y < -1){ paintedCliff(ctx, G, LS, p, x, y, w, D); return; }
    const sd = ground ? groundSides(G, p) : [0, 0], ov = 2 / sc;
    if (sd[0] === 2){ x -= ov; w += ov; } if (sd[1] === 2) w += ov; else if (sd[1] === 1) w += 1 / sc;
    const capL = !sd[0], capR = !sd[1], top = y - LS.g, hh = ground ? Math.min(LS.h, LS.g + D) : LS.h, shp = hh * sc, cw = LS.cw;
    if (capL && capR && w < cw * 2 - LS.fz){   /* short ledge: the two ends crossfaded into one piece (cached per width) */
      const cv = narrowLedge(LS, Math.max(2, Math.round(w * sc))); ctx.drawImage(cv, 0, 0, cv.width, Math.min(cv.height, shp), x, top, cv.width / sc, Math.min(cv.height, shp) / sc); return;
    }
    const a = x + (capL ? cw - LS.fz : 0), b = x + w - (capR ? cw - LS.fz : 0), T = LS.T, st = T - 1 / sc;
    if (b > a) for (let tx = Math.floor(a / st) * st; tx < b; tx += st){ const v0 = Math.max(a, tx), v1 = Math.min(b, tx + T); if (v1 > v0) ctx.drawImage(LS.M, (v0 - tx) * sc, 0, (v1 - v0) * sc, shp, v0, top, v1 - v0, hh); }
    if (capL){ const vw = Math.min(cw, w); ctx.drawImage(LS.L, 0, 0, vw * sc, shp, x, top, vw, hh); }
    if (capR){ const vw = Math.min(cw, w); ctx.drawImage(LS.R, (cw - vw) * sc, 0, vw * sc, shp, x + w - vw, top, vw, hh); }
  }
  /* world-aligned tiling of a canvas over a box (tiles start at world x = 0 and at world y = oy; 1px overlap, no seams) */
  function tileBox(ctx, cv, sc, x0, x1, y0, y1, oy){
    const TW = cv.width / sc, TH = cv.height / sc, sx = TW - 1 / sc, sy = TH - 1 / sc;
    for (let tx = Math.floor(x0 / sx) * sx; tx < x1; tx += sx){ const a = Math.max(x0, tx), b = Math.min(x1, tx + TW); if (b <= a) continue;
      for (let ty = oy + Math.floor((y0 - oy) / sy) * sy; ty < y1; ty += sy){ const c = Math.max(y0, ty), d = Math.min(y1, ty + TH); if (d > c) ctx.drawImage(cv, (a - tx) * sc, (c - ty) * sc, (b - a) * sc, (d - c) * sc, a, c, b - a, d - c); } }
  }
  /* a raised ground run (stairs, high ledges): the painted top cut straight at both sides, and below it the painting's
     own soil (rock, cloud, rainbow, log) as one solid cliff the full width of the walkable top, tiled from the world grid
     so it carries on across neighbouring steps, sinking into the same gentle shade as every other run. A thin shade
     strip marks only the side faces that are open to the air. */
  function paintedCliff(ctx, G, LS, p, x, y, w, D){
    const sc = G.sc, sd = groundSides(G, p), e = 2 / sc, sh = LS.shade;
    const x0 = x - (sd[0] ? e : 0), x1 = x + w + (sd[1] ? e : 0), top = y - LS.g, yA = top + LS.topU - LS.fadeU, yB = y + D;
    if (yB > yA) tileBox(ctx, LS.mat, sc, x0, x1, yA, yB, LS.matY);
    tileBox(ctx, LS.Mtop, sc, x0, x1, top, top + LS.topU, top);
    const s0 = Math.max(SHADE_Y, y); if (yB > s0){ const gr = ctx.createLinearGradient(0, SHADE_Y, 0, SHADE_Y + 240); gr.addColorStop(0, A(sh.col, 0)); gr.addColorStop(1, A(sh.col, sh.max)); ctx.fillStyle = gr; ctx.fillRect(x0, s0, x1 - x0, yB - s0); }
    const sw = 4 / sc;
    [[0, x, x + sw], [1, x + w, x + w - sw]].forEach(([i, a, b]) => { if (sd[i]) return; const bot = sd[2 + i] != null ? Math.min(yB, sd[2 + i]) : yB; if (bot <= y) return;
      const hg = ctx.createLinearGradient(a, 0, b, 0); hg.addColorStop(0, A(sh.side, sh.mist ? .28 : .45)); hg.addColorStop(1, A(sh.side, 0)); ctx.fillStyle = hg; ctx.fillRect(Math.min(a, b), y + 1, sw, bot - y - 1); });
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
  /* glossy collectible art, painted once into a sprite (see buildWorld); light comes from the upper left */
  function orbArt(c, kind, G, P, ko){
    const th = G.P.th, pc = G.P.pc, line = "rgba(36,29,74,.55)";
    const glow = () => { if (G.fx.glow){ c.shadowColor = th.accent; c.shadowBlur = 14 * ko; } }, spec = (x, y, rx, ry, a) => { c.fillStyle = "rgba(255,255,255,.95)"; c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, TAU); c.fill(); };
    const shade = (path, cx, cy, r, tint) => { c.save(); path(); c.clip(); const g = c.createRadialGradient(cx - r * .3, cy - r * .35, 1, cx, cy, r * 1.15); g.addColorStop(0, "rgba(255,255,255,.35)"); g.addColorStop(.55, "rgba(255,255,255,0)"); g.addColorStop(1, tint || "rgba(50,20,110,.45)"); c.fillStyle = g; c.fillRect(cx - r * 1.3, cy - r * 1.3, r * 2.6, r * 2.6); c.restore(); };
    if (kind === "drop"){
      const path = () => { c.beginPath(); c.moveTo(0, -13); c.bezierCurveTo(4.5, -6.5, 9.5, -1, 9.5, 3.5); c.arc(0, 3.5, 9.5, 0, Math.PI); c.bezierCurveTo(-9.5, -1, -4.5, -6.5, 0, -13); c.closePath(); };
      path(); const g = c.createLinearGradient(-7, -12, 7, 13); P.rb.forEach((col, i) => g.addColorStop(i / 5, col)); c.fillStyle = g; glow(); c.fill(); c.shadowBlur = 0;
      shade(path, 0, 1, 11); c.save(); path(); c.clip(); c.fillStyle = "rgba(255,255,255,.42)"; c.beginPath(); c.ellipse(2.5, 9, 4.8, 2.2, -.2, 0, TAU); c.fill(); c.restore();
      path(); c.lineWidth = 1; c.strokeStyle = line; c.stroke(); spec(-3.6, -1, 1.9, 3.9, .35); spec(-1, -7, .9, .9, 0);
    } else if (kind === "star"){
      const path = () => starPath(c, 0, 0, 12.5, 5.8, 5, 0);
      path(); const g = c.createRadialGradient(-2, -3, 1, 0, 0, 12.5); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.35, th.accent); g.addColorStop(1, mix(th.accent, "#FF8A00", .45)); c.fillStyle = g; glow(); c.fill(); c.shadowBlur = 0;
      c.save(); path(); c.clip(); for (let i = 0; i < 10; i++){ const a0 = i * Math.PI / 5 - Math.PI / 2, a1 = a0 + Math.PI / 5, d0 = i % 2 ? 5.8 : 12.5, d1 = i % 2 ? 12.5 : 5.8, b = Math.cos((a0 + a1) / 2 + Math.PI * .75);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a0) * d0, Math.sin(a0) * d0); c.lineTo(Math.cos(a1) * d1, Math.sin(a1) * d1); c.closePath(); c.fillStyle = b > 0 ? "rgba(255,255,255," + (.32 * b).toFixed(3) + ")" : "rgba(150,60,0," + (-.28 * b).toFixed(3) + ")"; c.fill(); } c.restore();
      path(); c.lineWidth = 1.1; c.strokeStyle = "rgba(140,70,0,.7)"; c.stroke(); spec(-3, -4.5, 1.6, 1, -.5);
    } else if (kind === "gem"){
      const path = () => { c.beginPath(); c.moveTo(-9, -3); c.lineTo(-4.5, -9.5); c.lineTo(4.5, -9.5); c.lineTo(9, -3); c.lineTo(0, 11); c.closePath(); };
      path(); c.fillStyle = th.accent; glow(); c.fill(); c.shadowBlur = 0;
      const facet = (pts, col) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = col; c.fill(); };
      facet([[-9, -3], [-4.5, -9.5], [-2, -3]], "rgba(255,255,255,.55)"); facet([[-4.5, -9.5], [4.5, -9.5], [2, -3], [-2, -3]], "rgba(255,255,255,.3)"); facet([[4.5, -9.5], [9, -3], [2, -3]], "rgba(0,0,0,.08)");
      facet([[-9, -3], [-2, -3], [0, 11]], "rgba(255,255,255,.18)"); facet([[2, -3], [9, -3], [0, 11]], "rgba(60,0,60,.3)");
      path(); c.lineWidth = 1; c.strokeStyle = line; c.stroke(); spec(-4.5, -6.5, 1.3, 2.2, .6);
    } else if (kind === "pearl"){
      const path = () => { c.beginPath(); c.arc(0, 0, 9, 0, TAU); };
      path(); const g = c.createRadialGradient(-3, -3, 1, 0, 0, 9.5); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.55, pc("#EEE6FF")); g.addColorStop(1, pc("#FF9EC4")); c.fillStyle = g; glow(); c.fill(); c.shadowBlur = 0;
      c.save(); path(); c.clip(); c.fillStyle = A(pc("#7DFFEA"), .22); c.beginPath(); c.ellipse(3, 4, 7, 4, -.5, 0, TAU); c.fill(); c.restore();
      shade(path, 0, 0, 9, "rgba(120,40,110,.35)"); path(); c.lineWidth = 1; c.strokeStyle = line; c.stroke(); spec(-3.2, -3.4, 2.4, 1.6, -.6); spec(3.5, 4.5, .9, .9, 0);
    } else if (kind === "acorn"){
      c.beginPath(); c.ellipse(0, 3, 7.5, 8.5, 0, 0, TAU); const g = c.createRadialGradient(-2.5, 0, 1, 0, 3, 9); g.addColorStop(0, pc("#F2B072")); g.addColorStop(.6, pc("#D08A45")); g.addColorStop(1, pc("#8E5524")); c.fillStyle = g; glow(); c.fill(); c.shadowBlur = 0; c.lineWidth = 1; c.strokeStyle = line; c.stroke();
      c.beginPath(); c.ellipse(0, -2, 9.5, 5.5, 0, Math.PI, TAU); c.lineTo(9.5, -1); c.lineTo(-9.5, -1); c.closePath(); const g2 = c.createLinearGradient(0, -8, 0, -1); g2.addColorStop(0, pc("#A06A3A")); g2.addColorStop(1, pc("#5E3616")); c.fillStyle = g2; c.fill(); c.stroke();
      c.strokeStyle = "rgba(255,220,170,.35)"; c.beginPath(); for (let i = -2; i <= 2; i++){ c.moveTo(i * 3.2 - 1.5, -6 + Math.abs(i)); c.lineTo(i * 3.2 + 1.5, -2); } c.stroke();
      c.fillStyle = pc("#5E3616"); c.fillRect(-1, -11, 2, 4); spec(-3.2, 2.5, 1.5, 2.6, .2);
    } else {
      const path = () => { c.beginPath(); c.moveTo(0, -12); c.quadraticCurveTo(10, 0, 0, 12); c.quadraticCurveTo(-10, 0, 0, -12); };
      path(); const g = c.createRadialGradient(-2, -3, 1, 0, 0, 12); g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, th.neon2); c.fillStyle = g; glow(); c.fill(); c.shadowBlur = 0;
      shade(path, 0, 0, 10); path(); c.lineWidth = 1; c.strokeStyle = line; c.stroke();
      c.beginPath(); c.moveTo(0, -8); c.lineTo(0, 8); c.strokeStyle = A(th.neon2, .9); c.stroke(); spec(-2.6, -4, 1.1, 2.6, .3);
    }
  }
  function drawOrb(ctx, G, x, y, kind, seed){
    const S = G.gfx, t = G.time, pulse = .5 + .5 * Math.sin(t * 4 + seed), hr = 21 + pulse * 4;
    ctx.drawImage(S.halo, x - hr, y - hr, hr * 2, hr * 2);
    if (kind === "star" || kind === "petal"){ ctx.save(); ctx.translate(x, y); ctx.rotate(kind === "star" ? Math.sin(t * 2 + seed) * .25 : t * 1.5 + seed); ctx.drawImage(S.orb, -24, -24, 48, 48); ctx.restore(); }
    else ctx.drawImage(S.orb, x - 24, y - 24, 48, 48);
    const tw = Math.pow(Math.max(0, Math.sin(t * 1.3 + seed * 2.1)), 12);   /* now and then a slow glint */
    if (tw > .05){ starPath(ctx, x - 4, y - 7, 4.5 * tw, 1, 4, 0); ctx.fillStyle = "rgba(255,255,255," + (.9 * tw).toFixed(3) + ")"; ctx.fill(); }
  }
  function drawGem(ctx, G, x, y){
    const th = G.P.th, t = G.time, r = 14;
    ctx.save(); ctx.translate(x, y + Math.sin(t * 2.4 + x) * 3);
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30); halo.addColorStop(0, A(th.neon, .5)); halo.addColorStop(1, A(th.neon, 0)); circle(ctx, 0, 0, 30, halo);
    ctx.shadowColor = th.neon; ctx.shadowBlur = (G.fx.glow ? 20 : 10) * G.sc;
    ctx.beginPath(); ctx.moveTo(-r, -4); ctx.lineTo(-r * .55, -r); ctx.lineTo(r * .55, -r); ctx.lineTo(r, -4); ctx.lineTo(0, r * 1.1); ctx.closePath();
    const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, mix(th.neon, "#FFFFFF", .4)); g.addColorStop(.5, th.neon2); g.addColorStop(1, mix(th.neon2, "#000000", .3)); ctx.fillStyle = g; ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.6; ctx.stroke();
    const fac = (pts, col) => { ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
    fac([[-r, -4], [-r * .55, -r], [-r * .3, -4]], "rgba(255,255,255,.5)"); fac([[-r * .55, -r], [r * .55, -r], [r * .3, -4], [-r * .3, -4]], "rgba(255,255,255,.28)"); fac([[r * .3, -4], [r, -4], [0, r * 1.1]], "rgba(30,0,60,.28)"); fac([[-r, -4], [-r * .3, -4], [0, r * 1.1]], "rgba(255,255,255,.16)");
    ctx.beginPath(); ctx.moveTo(-r, -4); ctx.lineTo(r, -4); ctx.moveTo(-r * .3, -4); ctx.lineTo(0, r); ctx.moveTo(r * .3, -4); ctx.lineTo(0, r); ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-r * .45, -r * .62, 2.2, 1.2, -.5, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fill();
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
    ctx.save(); ctx.beginPath(); ctx.arc(pw.x, y, r, 0, TAU); ctx.clip(); const bs = ctx.createRadialGradient(pw.x - r * .3, y - r * .4, 1, pw.x, y, r * 1.1); bs.addColorStop(0, "rgba(255,255,255,.35)"); bs.addColorStop(.6, "rgba(255,255,255,0)"); bs.addColorStop(1, "rgba(0,0,40,.3)"); ctx.fillStyle = bs; ctx.fillRect(pw.x - r, y - r, r * 2, r * 2); ctx.restore();
    ctx.beginPath(); ctx.arc(pw.x, y, r * .72, Math.PI * 1.1, Math.PI * 1.45); ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.stroke();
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
  /* the painted door: light in the doorway, the leaf swinging open on its left hinge (same easing as the drawn one),
     the golden frame, then the leaf in the doorway with a soft sheen passing over it; fitted to the door's height, centred */
  function paintedDoor(ctx, G, PD, D, t){
    const x = D.x, y = D.y, h = D.h, cx = x + D.w / 2, fw = h * PD.ar, fx = cx - fw / 2, H = PD.hole;
    const hl = fx + fw * H[0], hw = fw * (H[2] - H[0]), ht = y + h * H[1], hb = y + h * H[3], r = hw / 2;
    const hole = () => { ctx.beginPath(); ctx.moveTo(hl, hb); ctx.lineTo(hl, ht + r); ctx.arc(hl + r, ht + r, r, Math.PI, 0); ctx.lineTo(hl + hw, hb); ctx.closePath(); };
    hole(); const lg = ctx.createRadialGradient(cx, y + h * .6, 4, cx, y + h * .6, h * .7); lg.addColorStop(0, "#FFFFFF"); lg.addColorStop(1, "#FFE680"); ctx.fillStyle = lg; ctx.fill();
    const lx = hl - hw * .01, ly = ht - (hb - ht) * .01, lw = hw * 1.02, lh = (hb - ht) * 1.02;
    ctx.drawImage(PD.frame, fx, y, fw, h);   /* the frame's own glow shows round the leaf as it opens */
    ctx.save(); hole(); ctx.clip(); ctx.translate(lx, 0); ctx.scale(1 - easeOut(D.open) * .88, 1); ctx.translate(-lx, 0);
    ctx.drawImage(PD.leaf, lx, ly, lw, lh);
    const sx = hl - 40 + ((t * .45) % 1.4) / 1.4 * (hw + 90); ctx.beginPath(); ctx.moveTo(sx, ht); ctx.lineTo(sx + 14, ht); ctx.lineTo(sx - 22, hb); ctx.lineTo(sx - 36, hb); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fill();
    ctx.restore();
  }
  function drawDoor(ctx, G, D, finale){
    const t = G.time, x = D.x, y = D.y, w = D.w, h = D.h, cx = x + w / 2, open = D.open;
    const arch = (k) => { const ax = x + k, aw = w - 2 * k, ay = y + k, ah = h - k, r = aw / 2; ctx.beginPath(); ctx.moveTo(ax, ay + ah); ctx.lineTo(ax, ay + r); ctx.arc(ax + r, ay + r, r, Math.PI, 0); ctx.lineTo(ax + aw, ay + ah); ctx.closePath(); };
    const pulse = .5 + .5 * Math.sin(t * 1.8), big = finale ? 1.5 : 1;
    const ag = ctx.createRadialGradient(cx, y + h * .55, 10, cx, y + h * .55, h * 1.1 * big); ag.addColorStop(0, "rgba(255,214,80," + (.42 + .14 * pulse + open * .3) + ")"); ag.addColorStop(1, "rgba(255,214,80,0)"); ctx.fillStyle = ag; ctx.fillRect(cx - h * 1.6, y - h * .8, h * 3.2, h * 2);
    const S = G.gfx;
    if (S && S.doorRays){ const R = h * 1.15 * big; ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .1 + .05 * pulse + open * .3; ctx.translate(cx, y + h * .5); ctx.rotate(t * .05); ctx.drawImage(S.doorRays, -R, -R, R * 2, R * 2); ctx.restore(); }
    if (S && S.shadow) ctx.drawImage(S.shadow, x - 26, y + h - 4, w + 52, 12);
    if (S && S.door) paintedDoor(ctx, G, S.door, D, t);
    else {   /* the drawn door: fallback while loading, if missing, grey theme */
    rrect(ctx, x - 10, y + h - 4, w + 20, 8, 4); const bg = ctx.createLinearGradient(0, y + h - 4, 0, y + h + 4); bg.addColorStop(0, "#FFD866"); bg.addColorStop(.4, "#C98A00"); bg.addColorStop(1, "#7A4E00"); ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = "rgba(90,50,0,.7)"; ctx.lineWidth = 1; ctx.stroke();
    arch(0); const fg = ctx.createLinearGradient(x, y, x + w, y + h); fg.addColorStop(0, "#FFF2B0"); fg.addColorStop(.45, "#F5B700"); fg.addColorStop(1, "#B87400"); ctx.fillStyle = fg; ctx.shadowColor = "#FFD23F"; ctx.shadowBlur = 18 * G.sc; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = "#6B3F00"; ctx.lineWidth = 2; ctx.stroke();
    /* frame bevel: a bright upper-left edge, a shaded inner lip, brushed-metal streaks and rivets */
    if (S && S.doorGrain){ ctx.save(); arch(0); ctx.clip(); ctx.globalAlpha = .5; ctx.drawImage(S.doorGrain, x, y, w, h); ctx.restore(); }
    arch(2.5); const bv = ctx.createLinearGradient(x, y, x + w, y + h); bv.addColorStop(0, "rgba(255,255,240,.85)"); bv.addColorStop(.5, "rgba(255,255,240,.15)"); bv.addColorStop(1, "rgba(255,255,240,0)"); ctx.strokeStyle = bv; ctx.lineWidth = 1.6; ctx.stroke();
    arch(8.2); ctx.strokeStyle = "rgba(110,60,0,.55)"; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 11; i++){ const u = i / 10, r0 = w / 2 - 4.5; let px, py; if (u < .3){ px = x + 4.5; py = y + h - 10 - (u / .3) * (h - 10 - r0 - 4.5); } else if (u > .7){ px = x + w - 4.5; py = y + r0 + 4.5 + ((u - .7) / .3) * (h - 10 - r0 - 4.5); } else { const a = Math.PI + (u - .3) / .4 * Math.PI; px = cx + Math.cos(a) * r0; py = y + 4.5 + r0 + Math.sin(a) * r0; }
      circle(ctx, px, py, 1.7, "#A86A00"); circle(ctx, px - .5, py - .5, .8, "rgba(255,250,210,.9)"); }
    arch(9); const lg = ctx.createRadialGradient(cx, y + h * .6, 4, cx, y + h * .6, h * .7); lg.addColorStop(0, "#FFFFFF"); lg.addColorStop(1, "#FFE680"); ctx.fillStyle = lg; ctx.fill();
    ctx.save(); arch(9); ctx.clip(); ctx.translate(x + 9, 0); ctx.scale(1 - easeOut(open) * .88, 1); ctx.translate(-(x + 9), 0);
    arch(9); const dg = ctx.createLinearGradient(x, y, x + w, y); dg.addColorStop(0, "#F7C23A"); dg.addColorStop(1, "#D18C00"); ctx.fillStyle = dg; ctx.fill();
    if (S && S.doorGrain) ctx.drawImage(S.doorGrain, x + 9, y + 9, w - 18, h - 9);   /* wood grain under the gold */
    [y + 48, y + 86].forEach((py) => { rrect(ctx, x + 18, py, w - 36, 30, 5); const pg = ctx.createLinearGradient(0, py, 0, py + 30); pg.addColorStop(0, "rgba(150,90,0,.3)"); pg.addColorStop(1, "rgba(255,240,170,.25)"); ctx.fillStyle = pg; ctx.fill();
      ctx.strokeStyle = "rgba(255,244,190,.8)"; ctx.lineWidth = 1.4; rrect(ctx, x + 19, py + 1, w - 36, 30, 5); ctx.stroke(); ctx.strokeStyle = "#9A5F00"; ctx.lineWidth = 2; rrect(ctx, x + 18, py, w - 36, 30, 5); ctx.stroke(); });
    starPath(ctx, cx, y + 30, 10, 4.5, 5, 0); ctx.fillStyle = "#FFF6C9"; ctx.fill(); ctx.stroke();
    circle(ctx, x + w - 22, y + 84, 4, "#FFF2B0"); ctx.stroke();
    const sx = x - 40 + ((t * .45) % 1.4) / 1.4 * (w + 90); ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + 16, y); ctx.lineTo(sx - 24, y + h); ctx.lineTo(sx - 40, y + h); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.38)"; ctx.fill();
    ctx.restore();
    }
    if (open > 0){ ctx.save(); ctx.globalCompositeOperation = "lighter"; for (let i = 0; i < 9; i++){ const a = -Math.PI * .95 + i * Math.PI * .9 / 8, L = (70 + 30 * Math.sin(t * 3 + i)) * open; ctx.beginPath(); ctx.moveTo(cx, y + h * .55); ctx.lineTo(cx + Math.cos(a - .06) * L * 1.6, y + h * .55 + Math.sin(a - .06) * L); ctx.lineTo(cx + Math.cos(a + .06) * L * 1.6, y + h * .55 + Math.sin(a + .06) * L); ctx.closePath(); ctx.fillStyle = "rgba(255,230,140,.16)"; ctx.fill(); } ctx.restore(); }
    for (let i = 0; i < 5; i++){ const a = t * .7 + i * TAU / 5, k = .5 + .5 * Math.sin(t * 2.5 + i * 2); starPath(ctx, cx + Math.cos(a) * (w * .7), y + h * .45 + Math.sin(a) * h * .55, 3 + k * 3, 1.2, 4, 0); ctx.fillStyle = "rgba(255,246,200," + (.3 + .6 * k) + ")"; ctx.fill(); }
  }

  /* ---------- parallax backgrounds: 2-3 layers per world with animated props ---------- */
  function layer(ctx, G, f, fn){ const by = G.baseCamY, cy = by + (G.cam.y - by) * f, ox = G.cam.x * f; ctx.save(); ctx.translate(-ox, -cy); fn(ox, ox + G.viewW); ctx.restore(); }
  function each(a, b, P, seed, fn){ for (let i = Math.floor(a / P) - 1, e = Math.floor(b / P) + 1; i <= e; i++) fn(i * P, rng(seed * 7919 + i * 104729 + 99991), i); }
  function balloon(ctx, x, y, R, c1, c2){
    ctx.save(); ctx.beginPath(); ctx.moveTo(x, y + R * 1.3); ctx.bezierCurveTo(x - R * 1.3, y + R * .5, x - R * 1.1, y - R * 1.1, x, y - R * 1.05); ctx.bezierCurveTo(x + R * 1.1, y - R * 1.1, x + R * 1.3, y + R * .5, x, y + R * 1.3); ctx.closePath();
    const g = ctx.createRadialGradient(x - R * .35, y - R * .5, R * .1, x, y, R * 1.3); g.addColorStop(0, mix(c1, "#FFFFFF", .45)); g.addColorStop(.6, c1); g.addColorStop(1, mix(c1, "#000000", .25));
    ctx.fillStyle = g; ctx.fill(); ctx.clip(); ctx.fillStyle = A(c2, .85); for (let k = -2; k <= 2; k += 2){ ctx.beginPath(); ctx.ellipse(x + k * R * .32, y, R * .16, R * 1.3, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.ellipse(x - R * .45, y - R * .45, R * .18, R * .35, .5, 0, TAU); ctx.fill(); ctx.restore();
    ctx.strokeStyle = "rgba(60,40,30,.6)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - R * .3, y + R * 1.15); ctx.lineTo(x - R * .22, y + R * 1.6); ctx.moveTo(x + R * .3, y + R * 1.15); ctx.lineTo(x + R * .22, y + R * 1.6); ctx.stroke();
    rrect(ctx, x - R * .26, y + R * 1.58, R * .52, R * .36, 3); ctx.fillStyle = "#9A6A3C"; ctx.fill();
  }
  function pinwheel(ctx, x, y, r, rot, cols){ ctx.save(); ctx.translate(x, y); ctx.rotate(rot); for (let i = 0; i < 4; i++){ ctx.rotate(TAU / 4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, -r * .1); ctx.quadraticCurveTo(r * .7, -r * .7, 0, -r); ctx.closePath(); ctx.fillStyle = cols[i % cols.length]; ctx.fill(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * .55, -r * .5); ctx.lineTo(0, -r); ctx.closePath(); ctx.fillStyle = "rgba(0,0,0,.12)"; ctx.fill(); } circle(ctx, 0, 0, r * .14, "#FFFFFF"); ctx.restore(); }
  const tiles = (a, b, TW, fn) => { for (let i = Math.floor(a / TW) - 1, e = Math.floor(b / TW) + 1; i <= e; i++) fn(i * TW); };

  /* ---------- painted scenery: sunset light, deep parallax, depth of field ----------
     Each world = a far backdrop (the painted picture assets/games/arcade-bg/runner-<world>.jpg once it has loaded,
     otherwise a painted-in-code sky + far hills), then mid / near / below-the-gaps strips that tile sideways, the sharp
     gameplay plane, and a soft-focus foreground with bokeh. Everything is painted ONCE per world and size into offscreen
     canvases (blur included); a frame only blits them, so phones stay smooth. */
  const CACHE = { world:new Map(), screen:new Map(), paint:new Map(), ledge:new Map(), door:new Map() };
  function cached(map, key, max, make){ let v = map.get(key); if (v){ map.delete(key); map.set(key, v); return v; } v = make(); map.set(key, v); while (map.size > max) map.delete(map.keys().next().value); return v; }
  function mkCanvas(w, h){ const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); return cv; }
  const canFilter = (() => { try { const c = mkCanvas(1, 1).getContext("2d"); return !!c && typeof c.filter === "string"; } catch (e){ return false; } })();
  /* a strip TW units wide (it tiles sideways) from y0 to y1, at k pixels per unit; blur = soft focus in pixels */
  function strip(TW, y0, y1, k, draw, blur){
    const cv = mkCanvas(TW * k, (y1 - y0) * k), c = cv.getContext("2d"); c.scale(cv.width / TW, cv.height / (y1 - y0)); c.translate(0, -y0); draw(c, TW);
    if (blur && canFilter){ const t = mkCanvas(cv.width, cv.height), tc = t.getContext("2d");   /* blur with the tile's own wrap-around so there's no seam */
      tc.filter = "blur(" + blur + "px)"; tc.drawImage(cv, -cv.width, 0); tc.drawImage(cv, 0, 0); tc.drawImage(cv, cv.width, 0); return { cv:t, TW, y0, y1 }; }
    return { cv, TW, y0, y1 };
  }
  const wrapX = (TW, x, r, fn) => { fn(x); if (x - r < 0) fn(x + TW); if (x + r > TW) fn(x - TW); };
  /* a round puff lit from the upper right (the sun side) */
  function puff(c, x, y, r, hi, mid, lo){ const g = c.createRadialGradient(x + r * .32, y - r * .45, r * .05, x, y, r); g.addColorStop(0, hi); g.addColorStop(.5, mid); g.addColorStop(1, lo); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function fluff(c, x, y, r, hi, mid, lo){ const g = c.createRadialGradient(x + r * .25, y - r * .35, r * .05, x, y, r); g.addColorStop(0, hi); g.addColorStop(.62, mid); g.addColorStop(1, lo); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function cloud(c, TW, x, y, w, h, cols, R){
    const n = 3 + Math.round(w / 30), ps = [];
    for (let i = 0; i < n; i++){ const u = (i + .5) / n, r = h * (.35 + .65 * Math.sin(Math.PI * u)) * (.8 + .3 * R()); ps.push([x - w / 2 + u * w + (R() - .5) * 8, y - r * .5, r]); }
    wrapX(TW, x, w / 2 + h, (cx) => ps.forEach(([px, py, r]) => fluff(c, px + cx - x, py, r, cols[0], cols[1], cols[2])));
  }
  /* a soft sea of clouds (what you see below the gaps) */
  function cloudBank(c, TW, R, cols, y){
    const soft = mix(cols[1], cols[2], .4); c.fillStyle = soft; c.fillRect(0, y + 130, TW, 400);
    [[y, 16, 28, 30], [y + 30, 22, 36, 24], [y + 66, 28, 44, 19], [y + 108, 34, 52, 16]].forEach(([ry, r0, r1, n], row) => { const hi = row ? cols[0] : mix(cols[0], cols[1], .3);
      for (let i = 0; i < n; i++){ const x = (i + R() * .8) * TW / n, r = r0 + R() * (r1 - r0), py = ry + (R() - .5) * 12; wrapX(TW, x, r, (px) => fluff(c, px, py, r, hi, cols[1], soft)); } });
  }
  /* a rounded hill, lit from the right, with a sunny rim; stripes = soft colored bands following its shape */
  function hill(c, x, base, w, h, col, sun, stripes){
    const dome = (k) => { c.moveTo(x - w / 2 * k, base + (k < 1 ? 6 : 0)); c.bezierCurveTo(x - w / 2 * k, base - h * k * 1.33, x + w / 2 * k, base - h * k * 1.33, x + w / 2 * k, base + (k < 1 ? 6 : 0)); };
    c.save(); c.beginPath(); c.moveTo(x - w / 2, base + 330); dome(1); c.lineTo(x + w / 2, base + 330); c.closePath();
    const g = c.createLinearGradient(0, base - h, 0, base + h); g.addColorStop(0, mix(col, "#FFFFFF", .2)); g.addColorStop(1, mix(col, "#000000", .14)); c.fillStyle = g; c.fill(); c.clip();
    if (stripes) stripes.forEach((sc2, i) => { c.beginPath(); dome(.76 - i * .24); c.lineWidth = h * .16; c.strokeStyle = A(sc2, .6); c.stroke(); });
    const s = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0); s.addColorStop(0, "rgba(40,20,90,.16)"); s.addColorStop(.5, "rgba(255,255,255,0)"); s.addColorStop(1, A(sun, .3)); c.fillStyle = s; c.fillRect(x - w / 2, base - h * 1.2, w, h * 1.2 + 330);
    c.beginPath(); c.moveTo(x, base - h); c.bezierCurveTo(x + w / 4, base - h, x + w / 2, base - h * .665, x + w / 2, base); c.lineWidth = 3; c.strokeStyle = A(sun, .55); c.stroke();
    c.restore();
  }
  /* a seamless ridge line (sum of waves that fit the tile exactly); jag = rocky */
  function pridge(c, TW, base, amp, R, fill, jag){
    const w = [[2 + Math.floor(R() * 2), R() * TAU, 1], [5 + Math.floor(R() * 3), R() * TAU, .45], [11 + Math.floor(R() * 4), R() * TAU, .2]], N = 128;
    c.beginPath(); c.moveTo(0, 400);
    for (let i = 0; i <= N; i++){ const u = i / N; let v = 0; w.forEach(([n, ph, a]) => { v += a * (.5 + .5 * Math.sin(TAU * n * u + ph)); }); if (jag && i % 2) v += .12; c.lineTo(u * TW, base - amp * v / 1.65); }
    c.lineTo(TW, 400); c.closePath(); c.fillStyle = fill; c.fill();
  }
  function tree(c, x, base, s, leaf, trunk){ c.fillStyle = trunk; c.fillRect(x - 1.5 * s, base - 10 * s, 3 * s, 10 * s + 6); const hi = mix(leaf, "#FFFFFF", .35), lo = mix(leaf, "#000000", .3); [[-4, -12, 5.5], [4, -12, 5.5], [0, -17, 6.5]].forEach(([dx, dy, r]) => puff(c, x + dx * s, base + dy * s, r * s, hi, leaf, lo)); }
  function flower(c, x, y, r, col, mid){ c.fillStyle = col; for (let k = 0; k < 5; k++){ c.beginPath(); c.arc(x + Math.cos(k * 1.257) * r, y + Math.sin(k * 1.257) * r, r * .72, 0, TAU); c.fill(); } c.fillStyle = mid; c.beginPath(); c.arc(x, y, r * .55, 0, TAU); c.fill(); }
  function crystal(c, x, base, w, h, lean, col){
    const L = lean * h, path = () => { c.beginPath(); c.moveTo(x - w / 2, base); c.lineTo(x - w / 2 + L * .8, base - h * .78); c.lineTo(x + L, base - h); c.lineTo(x + w / 2 + L * .8, base - h * .78); c.lineTo(x + w / 2, base); c.closePath(); };
    path(); const g = c.createLinearGradient(0, base - h, 0, base); g.addColorStop(0, mix(col, "#FFFFFF", .6)); g.addColorStop(.5, col); g.addColorStop(1, mix(col, "#000000", .5));
    c.save(); c.shadowColor = col; c.shadowBlur = 14; c.fillStyle = g; c.fill(); c.restore();
    c.save(); path(); c.clip(); c.fillStyle = "rgba(20,0,50,.28)"; c.fillRect(x + L * .5, base - h, w, h); c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(x - w / 2 + L * .5 + w * .12, base - h, w * .12, h); c.restore();
  }
  function rock(c, x, y, r, P, dark){ puff(c, x, y, r, P.C(dark ? "#4A3A8A" : "#9A8AD8"), P.C(dark ? "#2A1E5A" : "#5A4A9A"), P.C(dark ? "#0E0628" : "#241A50")); [[-.3, .1, .22], [.25, .35, .16]].forEach(([dx, dy, k]) => { c.beginPath(); c.arc(x + dx * r, y + dy * r, r * k, 0, TAU); c.fillStyle = "rgba(10,4,30,.3)"; c.fill(); }); }
  /* soft bokeh light circles for the out-of-focus foreground */
  function bokeh(c, TW, R, n, y0, y1, col){ for (let i = 0; i < n; i++){ const x = R() * TW, y = y0 + R() * (y1 - y0), r = 7 + R() * 11, a = .18 + R() * .2;
    wrapX(TW, x, r, (px) => { const g = c.createRadialGradient(px, y, 0, px, y, r); g.addColorStop(0, A(col, a)); g.addColorStop(.75, A(col, a * .8)); g.addColorStop(1, A(col, 0)); c.fillStyle = g; c.beginPath(); c.arc(px, y, r, 0, TAU); c.fill(); }); } }
  /* block textures: layered bands with wavy seams, fine grain, top shade and darkening toward the deep */
  function band(c, TW, y, col, amp, n, ph){ const Y = (i) => y + Math.sin(TAU * n * i / 64 + ph) * amp + Math.sin(TAU * (2 * n + 1) * i / 64) * amp * .4;
    c.beginPath(); c.moveTo(0, 400); for (let i = 0; i <= 64; i++) c.lineTo(TW * i / 64, Y(i)); c.lineTo(TW, 400); c.closePath(); c.fillStyle = col; c.fill();
    const seam = (dy, st, lw) => { c.beginPath(); for (let i = 0; i <= 64; i++) c[i ? "lineTo" : "moveTo"](TW * i / 64, Y(i) + dy); c.strokeStyle = st; c.lineWidth = lw; c.stroke(); };
    seam(.6, "rgba(40,10,40,.2)", 1.4); seam(2, "rgba(255,255,255,.16)", 1); }
  function pebbles(c, TW, R, n, y0, y1, cols){ for (let i = 0; i < n; i++){ const x = R() * TW, y = y0 + R() * (y1 - y0), rx = 2 + R() * 3.5, col = cols[i % cols.length]; wrapX(TW, x, rx, (px) => { c.beginPath(); c.ellipse(px, y + 1, rx, rx * .7, 0, 0, TAU); c.fillStyle = "rgba(40,15,30,.3)"; c.fill(); c.beginPath(); c.ellipse(px, y, rx, rx * .7, 0, 0, TAU); c.fillStyle = col; c.fill(); circle(c, px - rx * .35, y - rx * .25, rx * .3, "rgba(255,255,255,.4)"); }); } }
  function grain(c, TW, H, n, R, a){ for (let i = 0; i < n * 1.6; i++){ const s = .6 + R() * 1.6; c.fillStyle = R() < .5 ? "rgba(255,255,255," + (a * R()).toFixed(3) + ")" : "rgba(40,10,40," + (a * R()).toFixed(3) + ")"; c.fillRect(R() * TW, R() * H, s, s); } }
  function shadeTex(c, TW, dark, a){ let g = c.createLinearGradient(0, 0, 0, 26); g.addColorStop(0, A(dark, .45)); g.addColorStop(1, A(dark, 0)); c.fillStyle = g; c.fillRect(0, 0, TW, 26);
    g = c.createLinearGradient(0, 30, 0, 330); g.addColorStop(0, A(dark, 0)); g.addColorStop(1, A(dark, a)); c.fillStyle = g; c.fillRect(0, 30, TW, 300); }
  const CAPS = {
    /* grass / moss: a lit band, round tufts hanging over the side, blades on top */
    grass(c, TW, R, P, B){ const [hi, mid, lo] = B.capCols.map(P.C);
      let g = c.createLinearGradient(0, 16, 0, 36); g.addColorStop(0, "rgba(20,30,10,.42)"); g.addColorStop(1, "rgba(20,30,10,0)"); c.fillStyle = g; c.fillRect(0, 16, TW, 20);
      g = c.createLinearGradient(0, 9, 0, 29); g.addColorStop(0, mid); g.addColorStop(1, lo); c.fillStyle = g;
      const n = 30; for (let i = 0; i < n; i++){ const x = (i + .5) * TW / n + (R() - .5) * 3, r = 4.5 + R() * 3, y = 18 + R() * 4; wrapX(TW, x, r, (px) => { c.beginPath(); c.arc(px, y, r, 0, TAU); c.fill(); }); }
      c.fillRect(0, 9, TW, 11);
      for (let i = 0; i < n; i++){ const x = (i + .5) * TW / n + (R() - .5) * 4; c.fillStyle = A(hi, .35); wrapX(TW, x, 4, (px) => { c.beginPath(); c.ellipse(px - 1, 19, 2.6, 1.4, 0, 0, TAU); c.fill(); }); }
      g = c.createLinearGradient(0, 8, 0, 18); g.addColorStop(0, hi); g.addColorStop(1, A(mid, 0)); c.fillStyle = g; c.fillRect(0, 9, TW, 9);
      for (let i = 0; i < 110; i++){ const x = R() * TW, h = 2.5 + R() * 4.5, lean = (R() - .5) * 3; c.fillStyle = R() < .5 ? hi : mix(hi, mid, .5); wrapX(TW, x, 4, (px) => { c.beginPath(); c.moveTo(px - 1.5, 11); c.lineTo(px + lean, 11 - h); c.lineTo(px + 1.5, 11); c.fill(); }); }
      if (B.leaves) for (let i = 0; i < 16; i++){ const x = R() * TW, y = 14 + R() * 8, a = R() * TAU; c.fillStyle = R() < .5 ? hi : mid; wrapX(TW, x, 6, (px) => { c.beginPath(); c.ellipse(px, y, 5, 2.4, a, 0, TAU); c.fill(); }); }
      c.fillStyle = A(P.sun, .5); c.fillRect(0, 9, TW, 1.2); },
    /* space: a lilac stone rim with a jagged lower edge and little crystals */
    stone(c, TW, R, P){ const n = 32; c.beginPath(); c.moveTo(0, 18); for (let i = 0; i <= n; i++) c.lineTo(TW * i / n, i % 2 ? 23 + R() * 4 : 18); c.lineTo(TW, 9); c.lineTo(0, 9); c.closePath();
      const g = c.createLinearGradient(0, 9, 0, 26); g.addColorStop(0, P.C("#B7A6FF")); g.addColorStop(.4, P.C("#7C68DC")); g.addColorStop(1, P.C("#3F2F96")); c.fillStyle = g; c.fill();
      for (let i = 0; i < 7; i++){ const x = (i + R()) * TW / 7, h = 4 + R() * 5, ln = (R() - .5) * .3; wrapX(TW, x, 4, (px) => crystal(c, px, 11, 3.6, h, ln, P.C(i % 2 ? "#5CF2FF" : "#FF7AE0"))); }
      c.fillStyle = "rgba(255,255,255,.55)"; c.fillRect(0, 9, TW, 1.2); },
    /* sky: bright puffy cloud tops */
    puffs(c, TW, R, P){ c.fillStyle = "#FFFFFF"; c.fillRect(0, 14, TW, 12);
      [[9, 7, 13, P.C("#E4EAF8")], [12, 5, 9, P.C("#EEF2FC")]].forEach(([n, r0, r1, lo], row) => { for (let i = 0; i < n; i++){ const x = (i + R() * .9) * TW / n, r = r0 + R() * (r1 - r0); wrapX(TW, x, r, (px) => fluff(c, px, 6 + row * 4 + r, r, "#FFFFFF", "#FFFFFF", lo)); } });
      const g = c.createLinearGradient(0, 4, 0, 22); g.addColorStop(0, A(P.sun, .28)); g.addColorStop(1, A(P.sun, 0)); c.globalCompositeOperation = "source-atop"; c.fillStyle = g; c.fillRect(0, 0, TW, 30); c.globalCompositeOperation = "source-over";
      c.fillStyle = A(P.sun, .3); c.fillRect(0, 9.5, TW, 1); },
    /* river: a plank deck with seams and nails */
    deck(c, TW, R, P){ c.fillStyle = "rgba(30,15,5,.4)"; c.fillRect(0, 19, TW, 5);
      const g = c.createLinearGradient(0, 9, 0, 20); g.addColorStop(0, P.C("#EDC491")); g.addColorStop(.3, P.C("#D29A62")); g.addColorStop(1, P.C("#9E6A3C")); c.fillStyle = g; c.fillRect(0, 9, TW, 11);
      c.strokeStyle = "rgba(70,35,10,.55)"; c.lineWidth = 1; c.beginPath(); for (let x = 0; x < TW; x += 32){ c.moveTo(x + .5, 10); c.lineTo(x + .5, 19); } c.stroke();
      c.strokeStyle = "rgba(90,50,20,.25)"; c.beginPath(); for (let i = 0; i < 14; i++){ const x = R() * TW, y = 12 + R() * 6; c.moveTo(x, y); c.lineTo(x + 10 + R() * 12, y + (R() - .5)); } c.stroke();
      c.fillStyle = "rgba(60,30,10,.6)"; for (let x = 0; x < TW; x += 32){ c.fillRect(x + 4, 13, 1.4, 1.4); c.fillRect(x + 27, 13, 1.4, 1.4); }
      c.fillStyle = "rgba(255,240,210,.6)"; c.fillRect(0, 9, TW, 1.2); },
  };

  /* ---------- the six worlds ---------- */
  const LOOK = {
    space:{ haze:"#5A3492", horizon:-20, sun:[.8, -150, 9, "#FFF0FA", "#FF7AD8"], rays:.25, stars:true,
      sky:[[0, "#060322"], [.45, "#170A44"], [.72, "#3B1670"], [.9, "#7A2C8E"], [1, "#B04A9A"]],
      skyArt(c, W, H, s, P, sx, sy, hy, R){ for (let i = 0; i < 6; i++){ const x = R() * W, y = R() * hy * .9, r = (120 + R() * 160) * s, col = P.C(["#FF5CD6", "#5CF2FF", "#8A5CFF"][i % 3]), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, A(col, .2)); g.addColorStop(1, A(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); } },
      layers:[
        { f:.05, q:.5, TW:1500, y0:-340, y1:240, draw(c, TW, R, P){
          const px = TW * .3, py = -215, pr = 62, ring = (front) => { c.beginPath(); c.ellipse(px, py, pr * 1.8, pr * .42, -.22, front ? 0 : Math.PI, front ? Math.PI : TAU); c.strokeStyle = P.hz("#FFD9A0", .35); c.lineWidth = 7; c.stroke(); c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 1.5; c.stroke(); };
          ring(false);
          const g = c.createRadialGradient(px + pr * .35, py - pr * .4, pr * .1, px, py, pr); g.addColorStop(0, P.hz("#B8F6FF", .2)); g.addColorStop(.5, P.hz("#6E6BE0", .25)); g.addColorStop(1, P.hz("#24105A", .2)); c.fillStyle = g; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
          c.save(); c.clip(); c.fillStyle = "rgba(255,255,255,.14)"; for (let i = 0; i < 4; i++) c.fillRect(px - pr, py - pr * .6 + i * pr * .38, pr * 2, pr * .12); c.restore();
          ring(true);
          puff(c, TW * .76, -268, 20, P.hz("#F4ECFF", .25), P.hz("#B7A8E0", .3), P.hz("#4A3A88", .3));
          pridge(c, TW, -25, 55, R, P.hz("#3B2580", .45), true); } },
        { f:.15, q:.6, TW:1100, y0:-200, y1:240, blur:.8, draw(c, TW, R, P){
          pridge(c, TW, -5, 95, R, P.hz("#33246E", .3), true);
          for (let i = 0; i < 7; i++){ const x = TW * (i + R() * .6) / 7, h = 40 + R() * 55, col = P.C(i % 2 ? "#5CF2FF" : "#FF7AE0"), lean = (R() - .5) * .3, ws = 8 + R() * 5; wrapX(TW, x, 30, (cx) => crystal(c, cx, 14, ws, h, lean, col)); } } },
        { f:.32, q:.8, TW:950, y0:-180, y1:240, draw(c, TW, R, P){
          pridge(c, TW, 30, 42, R, P.C("#291C5C"), true);
          for (let i = 0; i < 9; i++){ const x = R() * TW, y = 30 + R() * 80, rx = 8 + R() * 14; wrapX(TW, x, rx, (cx) => { c.beginPath(); c.ellipse(cx, y, rx, rx * .38, 0, 0, TAU); c.fillStyle = "rgba(10,4,30,.4)"; c.fill(); c.beginPath(); c.ellipse(cx, y + 1, rx, rx * .38, 0, .15, Math.PI - .15); c.strokeStyle = A(P.C("#B49BFF"), .4); c.lineWidth = 1.2; c.stroke(); }); }
          for (let i = 0; i < 4; i++){ const x = TW * (i + R() * .5) / 4, y = -150 + R() * 70, r = 7 + R() * 10; wrapX(TW, x, r, (cx) => rock(c, cx, y, r, P)); } } },
        { f:.84, q:.65, TW:1000, y0:0, y1:240, draw(c, TW, R, P){ cloudBank(c, TW, R, [P.C("#F0B6FF"), P.C("#8E58D0"), P.C("#2E1462")], 70); } },
      ],
      fg(c, TW, R, P){ for (let i = 0; i < 2; i++){ const x = TW * (i + .25 + R() * .5) / 2, rs = []; for (let j = 0; j < 4; j++) rs.push([x + (R() - .5) * 160, 95 + R() * 40, 30 + R() * 26]);
        const cr = [R() * 60 - 30, 18 + R() * 20]; wrapX(TW, x, 200, (cx) => { rs.forEach(([rx, ry, r]) => rock(c, rx + cx - x, ry, r, P, true)); crystal(c, cx + cr[0], 85, 12, 46 + cr[1], .1, P.C("#5CF2FF")); }); }
        bokeh(c, TW, R, 7, 30, 120, P.C("#9FF6FF")); },
      block:{ cap:"stone", floatD:30, jag:true, dark:"#0A0420", line:"rgba(12,4,40,.45)", neon:true,
        side(c, TW, R, P){ c.fillStyle = P.C("#4A3A9C"); c.fillRect(0, 0, TW, 330); ["#3E2F8A", "#5545AE", "#3A2B80", "#4A3A9C", "#33267A", "#4E3EA4"].forEach((col, i) => band(c, TW, 14 + i * 24, P.C(col), 3, 1 + (i % 3), R() * TAU));
          for (let i = 0; i < 16; i++){ const x = R() * TW, y = 14 + R() * 200, rx = 4 + R() * 7; wrapX(TW, x, rx, (cx) => { c.beginPath(); c.ellipse(cx, y, rx, rx * .5, 0, 0, TAU); c.fillStyle = "rgba(15,5,40,.35)"; c.fill(); c.beginPath(); c.ellipse(cx, y + .8, rx, rx * .5, 0, .2, Math.PI - .2); c.strokeStyle = "rgba(190,170,255,.35)"; c.lineWidth = 1; c.stroke(); }); }
          for (let i = 0; i < 9; i++){ const x = R() * TW, y = 30 + R() * 150, h = 6 + R() * 7, ln = (R() - .5) * .6; wrapX(TW, x, 6, (cx) => crystal(c, cx, y, 4, h, ln, P.C(i % 2 ? "#5CF2FF" : "#FF7AE0"))); }
          grain(c, TW, 330, 900, R, .25); shadeTex(c, TW, P.C("#0A0420"), .7); } },
    },
    sky:{ haze:"#E2F0FF", horizon:-20, sun:[.78, -95, 22, "#FFF6D8", "#FFD58A"], rays:.5,
      sky:[[0, "#2F6CDD"], [.42, "#69AEF7"], [.72, "#BFE2FF"], [.9, "#FFE7C6"], [1, "#FFF1D8"]],
      skyArt(c, W, H, s, P, sx, sy, hy, R){ const cols = ["rgba(255,255,255,.9)", "rgba(255,246,240,.55)", "rgba(220,232,255,0)"]; [[.14, .16, 300], [.55, .1, 220], [.36, .3, 180]].forEach(([u, v, w]) => cloud(c, 1e9, W * u, H * v, w * s, w * .22 * s, cols, R)); },
      layers:[
        { f:.04, q:.45, TW:1500, y0:-290, y1:240, drift:2, draw(c, TW, R, P){
          for (let i = 0; i < 4; i++){ const x = TW * (i + R() * .5) / 4, w = 300 + R() * 140, h = 110 + R() * 60; cloud(c, TW, x, -10, w, h, ["#FFFFFF", P.hz("#EEF3FF", .3), P.hz("#CBD8F2", .45)], R); }
          const g = c.createLinearGradient(0, -20, 0, 120); g.addColorStop(0, A(P.hz("#DCE9FF", .3), 0)); g.addColorStop(.3, P.hz("#DCE9FF", .3)); g.addColorStop(1, P.hz("#C9DAF8", .3)); c.fillStyle = g; c.fillRect(0, -20, TW, 260); } },
        { f:.15, q:.6, TW:1100, y0:-200, y1:240, blur:.8, draw(c, TW, R, P){
          for (let i = 0; i < 5; i++){ const x = TW * (i + R() * .5) / 5, w = 130 + R() * 90; cloud(c, TW, x, -50 - R() * 50, w, 45 + R() * 25, ["#FFFFFF", P.hz("#F2F5FF", .2), P.hz("#C6D3F0", .3)], R); }
          for (let i = 0; i < 14; i++){ const x = (i + R() * .6) * TW / 14, r = 38 + R() * 20, y = 40 + R() * 12; wrapX(TW, x, r, (px) => fluff(c, px, y, r, "#FFFFFF", P.hz("#EEF3FF", .2), P.hz("#C9D6F2", .3))); }
          c.fillStyle = P.hz("#C9D8F6", .3); c.fillRect(0, 70, TW, 200); } },
        { f:.33, q:.8, TW:950, y0:-130, y1:240, draw(c, TW, R, P){
          for (let i = 0; i < 2; i++){ const x = TW * (i + .3 + R() * .4) / 2; cloud(c, TW, x, -70 - R() * 30, 110 + R() * 50, 36, ["#FFFFFF", P.C("#FFF2E6"), P.C("#CCD6F2")], R); }
          for (let i = 0; i < 12; i++){ const x = (i + R() * .6) * TW / 12, r = 44 + R() * 24, y = 66 + R() * 14; wrapX(TW, x, r, (px) => fluff(c, px, y, r, "#FFFFFF", P.C("#FFF1E4"), P.C("#C4D0EE"))); }
          c.fillStyle = P.C("#C2D0F2"); c.fillRect(0, 100, TW, 200); } },
        { f:.84, q:.65, TW:1000, y0:0, y1:240, draw(c, TW, R, P){ cloudBank(c, TW, R, ["#FFFFFF", P.C("#EEF4FF"), P.C("#BFCDF0")], 60); } },
      ],
      live(ctx, G, t, i, P){ if (i !== 1 || G.plain) return; const th = G.P.th, cols = [th.accent, th.neon2, G.P.pc("#7FDBFF"), th.wall];
        layer(ctx, G, .22, (a, b) => each(a, b, 560, 5, (x, r, k) => { if (r() < .8){ const c1 = cols[Math.floor(r() * 4)], c2 = cols[Math.floor(r() * 4)]; balloon(ctx, x + r() * 300, -250 + r() * 120 + Math.sin(t * .5 + k) * 6, 20 + r() * 14, c1, c2 === c1 ? "#FFFFFF" : c2); } })); },
      fg(c, TW, R, P){ for (let i = 0; i < 2; i++){ const x = TW * (i + .25 + R() * .5) / 2, n = 5, ps = []; for (let j = 0; j < n; j++) ps.push([x + (R() - .5) * 200, 100 + R() * 40, 36 + R() * 24]);
        wrapX(TW, x, 230, (cx) => ps.forEach(([px, py, r]) => puff(c, px + cx - x, py, r, "#FFFFFF", P.C("#F4F7FF"), P.C("#C9D5F2")))); }
        bokeh(c, TW, R, 8, 20, 120, P.C("#FFF4D6")); },
      block:{ cap:"puffs", floatD:22, dark:"#5868A8", line:"rgba(90,110,170,.35)", puffSides:true,
        side(c, TW, R, P){ const g = c.createLinearGradient(0, 0, 0, 330); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.2, P.C("#E8EEFF")); g.addColorStop(1, P.C("#B4C2EE")); c.fillStyle = g; c.fillRect(0, 0, TW, 330);
          for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++){ const x = (i + (j % 2) * .5 + R() * .5) * TW / 5, y = 30 + j * 44 + R() * 14, r = 24 + R() * 14; wrapX(TW, x, r, (px) => fluff(c, px, y, r, "rgba(255,255,255,.5)", "rgba(240,244,255,.18)", "rgba(170,186,235,0)")); }
          c.strokeStyle = "rgba(160,176,230,.18)"; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 14; i++){ const x = R() * TW, y = 30 + R() * 260; c.moveTo(x, y); c.quadraticCurveTo(x + 20, y - 3, x + 40 + R() * 30, y); } c.stroke();
          shadeTex(c, TW, P.C("#5868A8"), .35); } },
    },
    river:{ haze:"#CBEAE4", horizon:-25, sun:[.76, -78, 20, "#FFF3D0", "#FFC88A"], rays:.45,
      sky:[[0, "#2A679A"], [.45, "#58ADC8"], [.72, "#BDE2D2"], [.88, "#FFD6AC"], [1, "#FFE6C2"]],
      skyArt(c, W, H, s, P, sx, sy, hy, R){ const cols = ["rgba(255,244,236,.85)", "rgba(255,214,196,.5)", "rgba(200,220,230,0)"]; [[.18, .14, 240], [.6, .2, 200]].forEach(([u, v, w]) => cloud(c, 1e9, W * u, H * v, w * s * .8, w * .17 * s, cols, R)); },
      layers:[
        { f:.05, q:.45, TW:1400, y0:-250, y1:240, draw(c, TW, R, P){
          pridge(c, TW, -30, 150, R, P.hz("#7EA6C8", .55)); pridge(c, TW, -20, 80, R, P.hz("#5F98B0", .45));
          const g = c.createLinearGradient(0, -22, 0, 240); g.addColorStop(0, P.hz("#D8F4EE", .15)); g.addColorStop(1, P.hz("#6CB9C2", .3)); c.fillStyle = g; c.fillRect(0, -22, TW, 262);
          c.strokeStyle = "rgba(255,255,255,.45)"; c.lineWidth = 1.2; c.beginPath(); for (let i = 0; i < 40; i++){ const x = R() * TW, y = -14 + R() * 90; c.moveTo(x, y); c.lineTo(x + 10 + R() * 20, y); } c.stroke(); } },
        { f:.17, q:.6, TW:1100, y0:-170, y1:240, blur:.8, draw(c, TW, R, P){
          pridge(c, TW, 12, 36, R, P.hz("#4FA97A", .3));
          for (let i = 0; i < 10; i++){ const x = R() * TW, s = 2.4 + R() * 1.6, ty = 4 + R() * 6, col = P.hz(i % 2 ? "#3E9A6A" : "#5BB46C", .25); wrapX(TW, x, 20 * s, (px) => tree(c, px, ty, s, col, P.hz("#6E4526", .3))); }
          const g = c.createLinearGradient(0, 14, 0, 240); g.addColorStop(0, P.hz("#A6E2DA", .15)); g.addColorStop(1, P.hz("#5BB5BC", .25)); c.fillStyle = g; c.fillRect(0, 14, TW, 230);
          c.strokeStyle = "rgba(255,255,255,.4)"; c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i < 30; i++){ const x = R() * TW, y = 20 + R() * 80; c.moveTo(x, y); c.lineTo(x + 14 + R() * 20, y); } c.stroke(); } },
        { f:.35, q:.8, TW:950, y0:-170, y1:240, draw(c, TW, R, P){
          pridge(c, TW, 34, 30, R, P.C("#4DB26C"));
          for (let i = 0; i < 2; i++){ const x = TW * (i + .3 + R() * .4) / 2, h = 110 + R() * 30; wrapX(TW, x, 80, (px) => { c.fillStyle = P.C("#5A3A22"); c.fillRect(px - 5, 40 - h * .55, 10, h * .55); [[-22, -.62, 26], [20, -.64, 28], [0, -.8, 32], [-8, -.56, 24], [12, -.55, 22]].forEach(([dx, dy, r]) => puff(c, px + dx, 40 + h * dy, r, P.C("#B5E57E"), P.C("#5DB058"), P.C("#2E7A3E")));
            c.strokeStyle = A(P.C("#3E8E48"), .8); c.lineWidth = 2; c.beginPath(); for (let k = -6; k <= 6; k++){ const sx = px + k * 7; c.moveTo(sx, 40 - h * .7 + 20); c.quadraticCurveTo(sx + 3, 40 - h * .4, sx + 1, 40 - h * .7 + 50 + Math.abs(k) * -3); } c.stroke(); }); }
          for (let i = 0; i < 9; i++){ const x = R() * TW, n = 4 + Math.floor(R() * 4); wrapX(TW, x, 20, (px) => { for (let k = 0; k < n; k++){ const rx = px + k * 4 - n * 2, ht = 20 + (k * 7 % 13); c.strokeStyle = P.C("#2F7A44"); c.lineWidth = 1.6; c.beginPath(); c.moveTo(rx, 46); c.quadraticCurveTo(rx + 2, 46 - ht * .5, rx + (k % 2 ? 3 : -2), 46 - ht); c.stroke(); if (k % 3 === 0){ rrect(c, rx - 1.8 + (k % 2 ? 3 : -2), 40 - ht, 3.6, 10, 1.8); c.fillStyle = P.C("#7A4A22"); c.fill(); } } }); }
          const g = c.createLinearGradient(0, 44, 0, 240); g.addColorStop(0, P.C("#86D8D0")); g.addColorStop(1, P.C("#3E9EA8")); c.fillStyle = g; c.fillRect(0, 44, TW, 200); } },
        { f:.84, q:.65, TW:1000, y0:0, y1:240, draw(c, TW, R, P){
          const g = c.createLinearGradient(0, 30, 0, 240); g.addColorStop(0, P.C("#92DDD5")); g.addColorStop(1, P.C("#2C7F93")); c.fillStyle = g; c.fillRect(0, 30, TW, 210);
          c.strokeStyle = "rgba(255,255,255,.45)"; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < 40; i++){ const x = R() * TW, y = 40 + R() * 120; c.moveTo(x, y); c.lineTo(x + 16 + R() * 24, y); } c.stroke();
          for (let i = 0; i < 6; i++){ const x = R() * TW, y = 60 + R() * 90, r = 10 + R() * 6; wrapX(TW, x, r, (px) => { c.beginPath(); c.ellipse(px, y, r, r * .35, 0, .3, TAU - .3); c.lineTo(px, y); c.closePath(); c.fillStyle = P.C("#4FB05A"); c.fill(); }); } } },
      ],
      fg(c, TW, R, P){ for (let i = 0; i < 2; i++){ const x = TW * (i + .25 + R() * .5) / 2, n = 9 + Math.floor(R() * 5), rs = []; for (let k = 0; k < n; k++) rs.push([x + (R() - .5) * 150, 40 + R() * 50, R()]);
        wrapX(TW, x, 160, (cx) => rs.forEach(([rx, top, u]) => { const px = rx + cx - x; c.strokeStyle = P.C(u < .5 ? "#2F7A44" : "#3F9450"); c.lineWidth = 5; c.lineCap = "round"; c.beginPath(); c.moveTo(px, 160); c.quadraticCurveTo(px + 6, (top + 160) / 2, px + (u - .5) * 20, top); c.stroke(); if (u > .55){ rrect(c, px + (u - .5) * 20 - 4, top + 4, 8, 22, 4); c.fillStyle = P.C("#6A3E1E"); c.fill(); } })); }
        bokeh(c, TW, R, 8, 20, 120, P.C("#FFF0C8")); },
      block:{ cap:"deck", floatD:22, dark:"#2A1608", line:"rgba(50,25,8,.45)",
        side(c, TW, R, P){ for (let y = 4, i = 0; y < 330; y += 15, i++){ c.fillStyle = P.C(["#B98252", "#A8734A", "#B07B4E"][i % 3]); c.fillRect(0, y, TW, 15); c.fillStyle = "rgba(50,25,8,.5)"; c.fillRect(0, y, TW, 1.4);
            c.strokeStyle = "rgba(90,50,20,.22)"; c.lineWidth = 1; c.beginPath(); for (let k = 0; k < 6; k++){ const x = R() * TW, yy = y + 4 + R() * 8; c.moveTo(x, yy); c.quadraticCurveTo(x + 15, yy + (R() - .5) * 2, x + 30 + R() * 30, yy); } c.stroke(); }
          c.fillStyle = P.C("#C99868"); c.fillRect(0, 0, TW, 4);
          [24, 152].forEach((px) => { const g = c.createLinearGradient(px, 0, px + 16, 0); g.addColorStop(0, P.C("#5E3A1E")); g.addColorStop(.6, P.C("#8A5A34")); g.addColorStop(1, P.C("#6E4526")); c.fillStyle = g; c.fillRect(px, 4, 16, 330); c.fillStyle = "rgba(255,230,190,.25)"; c.fillRect(px + 10, 4, 2, 330); });
          grain(c, TW, 330, 500, R, .2); shadeTex(c, TW, P.C("#2A1608"), .6); } },
    },
    hills:{ haze:"#F4C4D8", horizon:-40, sun:[.8, -98, 21, "#FFF4C8", "#FFBE78"], rays:.6,
      sky:[[0, "#5A6BD2"], [.4, "#9A8AE2"], [.68, "#F1A6C4"], [.86, "#FFC59C"], [1, "#FFE2AE"]],
      skyArt(c, W, H, s, P, sx, sy, hy, R){
        const cx = W * .42, cy = hy + 60 * s, r0 = Math.max(W * .44, 300 * s);
        c.save(); c.globalAlpha = .36; P.rb.forEach((col, i) => { c.beginPath(); c.arc(cx, cy, r0 - i * 10 * s, Math.PI, TAU); c.strokeStyle = col; c.lineWidth = 10.5 * s; c.stroke(); }); c.restore();
        const cols = [P.C("#FFEEF0"), A(P.C("#F5B8CF"), .85), A(P.C("#B994DA"), 0)]; [[.1, .1, 200], [.6, .08, 170], [.95, .3, 140]].forEach(([u, v, w]) => cloud(c, 1e9, W * u, H * v, w * s, w * .22 * s, cols, R)); },
      layers:[
        { f:.05, q:.45, TW:1400, y0:-240, y1:240, draw(c, TW, R, P){
          for (let i = 0; i < 4; i++){ const x = TW * (i + R() * .6) / 4, h = 60 + R() * 60, w = 22 + R() * 16, col = P.hz(["#F29BC0", "#B99CF0", "#8FC8F0"][i % 3], .5);
            wrapX(TW, x, w, (px) => { rrect(c, px - w / 2, -70 - h, w, h + 80, w / 2); c.fillStyle = col; c.fill(); rrect(c, px + w * .1, -70 - h + w * .35, w * .22, h, w * .11); c.fillStyle = A(P.sun, .35); c.fill(); }); }
          [["#C3A4EC", "#A8B6F2", "#EFA9D2"], ["#9FD6B8", "#B0A6F0", "#8CC9EC"]].forEach((cols, row) => { const n = 6 + row, base = -62 + row * 30;
            for (let i = 0; i < n; i++){ const x = TW * (i + R() * .5) / n, w = 230 + R() * 140, h = 45 + R() * 40 - row * 6, col = P.hz(cols[i % 3], .5 - row * .1); wrapX(TW, x, w / 2, (px) => hill(c, px, base, w, h, col, P.sun)); } }); } },
        { f:.16, q:.6, TW:1150, y0:-180, y1:240, blur:.8, draw(c, TW, R, P){
          for (let i = 0; i < 6; i++){ const x = TW * (i + R() * .4) / 6, w = 280 + R() * 120, h = 75 + R() * 45, j = (i * 2 + 1) % 6, col = P.hz(P.rb[j], .38), stripes = [P.hz(P.rb[(j + 1) % 6], .3), P.hz(P.rb[(j + 2) % 6], .3)];
            const tr = []; for (let k = 0; k < 4; k++) tr.push([(R() - .5) * .9, .75 + R() * .5]);
            wrapX(TW, x, w / 2, (px) => { hill(c, px, 8, w, h, col, P.sun, stripes); tr.forEach(([d, s]) => tree(c, px + d * w / 2, 8 - h * (1 - Math.pow(Math.abs(d), 2.2)) + 3, s, P.hz("#3E9A5A", .3), P.hz("#6E4526", .3))); }); } } },
        { f:.34, q:.8, TW:960, y0:-130, y1:240, draw(c, TW, R, P){ const cols = ["#6FCB6B", "#56BC7C", "#7CD48C", "#4DB39A"], fl = [P.C("#FF8FB8"), "#FFFFFF", P.C("#FFE36B")];
          for (let i = 0; i < 5; i++){ const x = TW * (i + R() * .4) / 5, w = 260 + R() * 120, h = 55 + R() * 35, col = P.hz(cols[i % 4], .12), bs = [], fs = [];
            for (let k = 0; k < 3; k++) bs.push([(R() - .5) * .8, 9 + R() * 7]); for (let k = 0; k < 8; k++) fs.push([(R() - .5) * .9, R() * 10]);
            wrapX(TW, x, w / 2, (px) => { hill(c, px, 34, w, h, col, P.sun); const yAt = (d) => 34 - h * (1 - Math.pow(Math.abs(d), 2.2));
              bs.forEach(([d, r]) => puff(c, px + d * w / 2, yAt(d) + 2, r, P.C("#9BE07A"), P.C("#3E9E4E"), P.C("#22603A")));
              fs.forEach(([d, dy], k) => flower(c, px + d * w / 2, yAt(d) + 4 + dy, 1.8, fl[k % 3], P.C("#FFE45C"))); }); } } },
        { f:.84, q:.65, TW:1000, y0:0, y1:240, draw(c, TW, R, P){ cloudBank(c, TW, R, [P.C("#FFF3EE"), P.C("#F6CFE2"), P.C("#C6A3DE")], 60); } },
      ],
      fg(c, TW, R, P){ const fl = [P.C("#FF8FB8"), "#FFFFFF", P.C("#FFB0D0")];
        for (let i = 0; i < 2; i++){ const x = TW * (i + .25 + R() * .5) / 2, pf = [], fs = []; for (let j = 0; j < 6; j++) pf.push([x + (R() - .5) * 220, 95 + R() * 40, 32 + R() * 24]); for (let j = 0; j < 7; j++) fs.push([x + (R() - .5) * 200, 70 + R() * 50, 6 + R() * 4, fl[j % 3]]);
          wrapX(TW, x, 240, (cx) => { pf.forEach(([px, py, r]) => puff(c, px + cx - x, py, r, P.C("#9DE58A"), P.C("#3E9E4E"), P.C("#1F5A34"))); fs.forEach(([px, py, r, col]) => flower(c, px + cx - x, py, r, col, P.C("#FFE45C"))); }); }
        bokeh(c, TW, R, 9, 15, 120, P.C("#FFE6B8")); },
      block:{ cap:"grass", capCols:["#C2F57E", "#6CCF4E", "#3C953E"], floatD:34, dark:"#3A1450", line:"rgba(60,20,70,.4)", deco:"flowers",
        side(c, TW, R, P){ c.fillStyle = P.rb[0]; c.fillRect(0, 0, TW, 330); for (let i = 0; i < 18; i++) band(c, TW, 8 + i * 18, mix(P.rb[i % 6], "#3A1A5A", Math.min(.4, i * .025)), 1.8, 2 + i % 3, R() * TAU);
          pebbles(c, TW, R, 16, 20, 240, [mix(P.rb[0], "#FFFFFF", .4), mix(P.rb[4], "#FFFFFF", .4), mix(P.rb[2], "#FFFFFF", .3)]); grain(c, TW, 330, 1400, R, .32); shadeTex(c, TW, P.C("#3A1450"), .55); } },
    },
    treehouse:{ haze:"#A8D69A", horizon:-70, sun:[.7, -150, 18, "#FFFBD8", "#E8F59A"], rays:.8,
      sky:[[0, "#0D3326"], [.42, "#22664A"], [.7, "#69B36A"], [.88, "#C6E48C"], [1, "#F0F2AE"]],
      skyArt(c, W, H, s, P, sx, sy, hy, R){ for (let i = 0; i < 16; i++){ const x = (i + R() * .5) * W / 14, r = (50 + R() * 50) * s; puff(c, x, (R() * 30 - 20) * s, r, P.C("#3E8A4E"), P.C("#1F5A36"), A(P.C("#0D3326"), 0)); } },
      layers:[
        { f:.05, q:.45, TW:1300, y0:-560, y1:240, draw(c, TW, R, P){
          for (let i = 0; i < 7; i++){ const x = TW * (i + R() * .6) / 7, w = 28 + R() * 28, col = P.hz("#5E8A62", .55); wrapX(TW, x, w, (px) => { const g = c.createLinearGradient(px - w / 2, 0, px + w / 2, 0); g.addColorStop(0, mix(col, "#000000", .12)); g.addColorStop(1, mix(col, "#FFFFFF", .15)); c.fillStyle = g; c.fillRect(px - w / 2, -560, w, 800); }); }
          for (let i = 0; i < 12; i++){ const x = (i + R() * .5) * TW / 12, r = 60 + R() * 40, py = -470 + R() * 40; wrapX(TW, x, r, (px) => puff(c, px, py, r, P.hz("#6FB27A", .5), P.hz("#3E7A50", .5), P.hz("#2C5E3E", .5))); }
          pridge(c, TW, 10, 40, R, P.hz("#5FA06A", .5)); } },
        { f:.18, q:.6, TW:1100, y0:-560, y1:240, blur:.8, draw(c, TW, R, P){
          for (let i = 0; i < 3; i++){ const x = TW * (i + .2 + R() * .5) / 3, w = 50 + R() * 20, house = i < 2, hy = -190 - R() * 40; wrapX(TW, x, 90, (px) => {
            const g = c.createLinearGradient(px - w / 2, 0, px + w / 2, 0); g.addColorStop(0, P.hz("#4A3426", .3)); g.addColorStop(1, P.hz("#8A6448", .3)); c.fillStyle = g; c.fillRect(px - w / 2, -560, w, 800);
            if (house){ c.fillStyle = P.hz("#B9844E", .25); c.fillRect(px - 52, hy, 104, 56); c.fillStyle = P.hz("#7A5233", .25); c.fillRect(px - 60, hy + 54, 120, 6); c.beginPath(); c.moveTo(px - 64, hy + 4); c.lineTo(px, hy - 40); c.lineTo(px + 64, hy + 4); c.closePath(); c.fillStyle = P.hz("#E0703A", .25); c.fill();
              c.save(); c.shadowColor = P.C("#FFD86B"); c.shadowBlur = 16; rrect(c, px - 16, hy + 14, 32, 24, 4); c.fillStyle = P.C("#FFE08A"); c.fill(); c.restore(); c.fillStyle = P.hz("#7A5233", .25); c.fillRect(px - 1, hy + 14, 2, 24); } }); }
          for (let i = 0; i < 10; i++){ const x = (i + R() * .5) * TW / 10, r = 70 + R() * 40, py = -500 + R() * 50; wrapX(TW, x, r, (px) => puff(c, px, py, r, P.hz("#4E9A56", .3), P.hz("#2A6A3E", .3), P.hz("#1C4A2E", .3))); }
          for (let i = 0; i < 12; i++){ const x = (i + R() * .5) * TW / 12, r = 26 + R() * 16, py = 30 + R() * 10; wrapX(TW, x, r, (px) => puff(c, px, py, r, P.hz("#7CC46A", .25), P.hz("#3F8A4A", .25), P.hz("#24603A", .25))); }
          c.fillStyle = P.hz("#2E6A3E", .25); c.fillRect(0, 50, TW, 200); } },
        { f:.36, q:.8, TW:950, y0:-600, y1:240, draw(c, TW, R, P){
          for (let i = 0; i < 2; i++){ const x = TW * (i + .3 + R() * .4) / 2, w = 90 + R() * 30; wrapX(TW, x, w, (px) => { const g = c.createLinearGradient(px - w / 2, 0, px + w / 2, 0); g.addColorStop(0, P.C("#2E1E14")); g.addColorStop(.7, P.C("#5A3C26")); g.addColorStop(1, P.C("#8A6040")); c.fillStyle = g; c.fillRect(px - w / 2, -600, w, 840);
            c.strokeStyle = "rgba(20,10,4,.35)"; c.lineWidth = 2; c.beginPath(); for (let k = 1; k < 6; k++){ const bx = px - w / 2 + k * w / 6; c.moveTo(bx, -600); c.bezierCurveTo(bx + 4, -300, bx - 4, -100, bx + 2, 240); } c.stroke(); }); }
          for (let i = 0; i < 6; i++){ const x = R() * TW, end = -330 + R() * 160; wrapX(TW, x, 10, (px) => { c.strokeStyle = P.C("#2F6E34"); c.lineWidth = 2.5; c.beginPath(); c.moveTo(px, -600); c.quadraticCurveTo(px + 8, (end - 600) / 2, px + 4, end); c.stroke(); for (let ly = end; ly > end - 220; ly -= 26){ c.beginPath(); c.ellipse(px + 9, ly, 7, 3.4, .5, 0, TAU); c.fillStyle = P.C("#5DB04E"); c.fill(); c.beginPath(); c.ellipse(px - 2, ly - 12, 6, 3, -.5, 0, TAU); c.fillStyle = P.C("#3E8A3E"); c.fill(); } }); }
          for (let i = 0; i < 10; i++){ const x = (i + R() * .5) * TW / 10, r = 28 + R() * 16, py = 46 + R() * 8; wrapX(TW, x, r, (px) => puff(c, px, py, r, P.C("#8AD072"), P.C("#3E8A48"), P.C("#1E4E2E"))); }
          c.fillStyle = P.C("#1E4E2E"); c.fillRect(0, 60, TW, 200); } },
        { f:.84, q:.65, TW:1000, y0:0, y1:240, draw(c, TW, R, P){
          c.fillStyle = P.C("#2A5A34"); c.fillRect(0, 50, TW, 200);
          for (let i = 0; i < 16; i++){ const x = (i + R() * .6) * TW / 16, r = 24 + R() * 18, py = 60 + R() * 20; wrapX(TW, x, r, (px) => puff(c, px, py, r, P.C("#6FBA62"), P.C("#2F7A3E"), P.C("#1A4A2A"))); }
          for (let i = 0; i < 7; i++){ const x = R() * TW, y = 70 + R() * 50; wrapX(TW, x, 10, (px) => { c.fillStyle = P.C("#F4E6D0"); c.fillRect(px - 2, y - 8, 4, 9); c.beginPath(); c.ellipse(px, y - 8, 8, 5, 0, Math.PI, TAU); c.fillStyle = P.C("#E8503A"); c.fill(); circle(c, px - 3, y - 10, 1.2, "#FFFFFF"); circle(c, px + 2.5, y - 11, 1, "#FFFFFF"); }); }
          const g = c.createLinearGradient(0, 20, 0, 160); g.addColorStop(0, A(P.C("#CDEBB0"), .55)); g.addColorStop(1, A(P.C("#CDEBB0"), 0)); c.fillStyle = g; c.fillRect(0, 20, TW, 140); } },
      ],
      fg(c, TW, R, P){ for (let i = 0; i < 2; i++){ const x = TW * (i + .25 + R() * .5) / 2, ls = []; for (let j = 0; j < 7; j++) ls.push([x + (R() - .5) * 200, 70 + R() * 70, 30 + R() * 22, -1.2 + R() * 2.4, R()]);
        wrapX(TW, x, 240, (cx) => ls.forEach(([lx, ly, len, a, u]) => { c.save(); c.translate(lx + cx - x, ly); c.rotate(a); c.beginPath(); c.ellipse(0, -len * .5, len * .32, len * .6, 0, 0, TAU); c.fillStyle = P.C(u < .5 ? "#2F7A3A" : "#4E9E48"); c.fill(); c.strokeStyle = "rgba(200,240,160,.35)"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -len); c.stroke(); c.restore(); })); }
        bokeh(c, TW, R, 9, 10, 120, P.C("#E8FFB0")); },
      block:{ cap:"grass", capCols:["#C0EA82", "#6DAE48", "#3C7A2E"], leaves:true, floatD:18, dark:"#1E0E04", line:"rgba(40,20,6,.45)", endLeaves:true,
        side(c, TW, R, P){ for (let i = 0; i < 8; i++){ const x = i * 32; c.fillStyle = P.C(i % 2 ? "#A56B3B" : "#96602F"); c.fillRect(x, 0, 32, 330);
            c.strokeStyle = "rgba(70,35,10,.32)"; c.lineWidth = 1; c.beginPath(); for (let k = 0; k < 4; k++){ const gx = x + 5 + k * 7 + R() * 3; c.moveTo(gx, 0); c.bezierCurveTo(gx + 3, 110, gx - 3, 220, gx + 1, 330); } c.stroke();
            c.fillStyle = "rgba(40,18,4,.6)"; c.fillRect(x, 0, 1.6, 330); c.fillStyle = "rgba(255,220,170,.2)"; c.fillRect(x + 1.6, 0, 1.2, 330); }
          for (let i = 0; i < 6; i++){ const x = R() * TW, y = 20 + R() * 260; c.beginPath(); c.ellipse(x, y, 3.5, 5.5, 0, 0, TAU); c.fillStyle = "rgba(60,28,8,.5)"; c.fill(); c.strokeStyle = "rgba(255,210,150,.25)"; c.stroke(); }
          grain(c, TW, 330, 500, R, .2); shadeTex(c, TW, P.C("#1E0E04"), .6); } },
    },
    pinwheel:{ haze:"#D3EFE4", horizon:-35, sun:[.82, -100, 20, "#FFF6D2", "#FFD08A"], rays:.5,
      sky:[[0, "#2963BD"], [.44, "#62B2E4"], [.72, "#B6E7D9"], [.88, "#FFE5B2"], [1, "#FFF0CA"]],
      skyArt(c, W, H, s, P, sx, sy, hy, R){ const cols = ["rgba(255,255,255,.9)", "rgba(255,240,226,.5)", "rgba(210,236,240,0)"]; [[.15, .12, 210], [.55, .16, 160]].forEach(([u, v, w]) => cloud(c, 1e9, W * u, H * v, w * s, w * .2 * s, cols, R)); },
      layers:[
        { f:.05, q:.45, TW:1400, y0:-260, y1:240, draw(c, TW, R, P){
          pridge(c, TW, -35, 60, R, P.hz("#93CFA0", .55));
          [.22, .68].forEach((u) => { const x = TW * u; c.beginPath(); c.moveTo(x - 13, -30); c.lineTo(x - 7, -140); c.lineTo(x + 7, -140); c.lineTo(x + 13, -30); c.closePath(); c.fillStyle = P.hz("#F3EEE8", .45); c.fill(); c.fillStyle = A(P.sun, .3); c.fillRect(x + 2, -138, 5, 108); c.beginPath(); c.moveTo(x - 10, -138); c.lineTo(x, -152); c.lineTo(x + 10, -138); c.closePath(); c.fillStyle = P.hz("#D9694A", .45); c.fill(); });
          pridge(c, TW, -10, 34, R, P.hz("#7EC48E", .45)); } },
        { f:.17, q:.6, TW:1100, y0:-180, y1:240, blur:.8, draw(c, TW, R, P){ const st = ["#FF7AA8", "#FFE066", "#FF6B5A", "#B48CFF", "#FFFFFF"];
          for (let i = 0; i < 5; i++){ const x = TW * (i + R() * .4) / 5, w = 320 + R() * 120, h = 70 + R() * 25, a = st[i % 5], b = st[(i + 2) % 5]; wrapX(TW, x, w / 2, (px) => hill(c, px, 20, w, h, P.hz("#6CC46E", .3), P.sun, [P.hz(a, .25), P.hz(b, .25), P.hz(a, .25)])); } } },
        { f:.35, q:.8, TW:950, y0:-140, y1:240, draw(c, TW, R, P){
          pridge(c, TW, 30, 22, R, P.C("#5CC46B"));
          c.fillStyle = P.C("#D9B88A"); c.fillRect(0, -10, TW, 4); c.fillRect(0, 4, TW, 4); c.fillStyle = "rgba(90,60,30,.3)"; c.fillRect(0, -6, TW, 1.2); c.fillRect(0, 8, TW, 1.2);
          for (let x = 10; x < TW; x += 950 / 20){ rrect(c, x, -20, 7, 44, 3); c.fillStyle = P.C("#EAD3AE"); c.fill(); c.fillStyle = "rgba(90,60,30,.25)"; c.fillRect(x, -20, 2, 44); }
          for (let i = 0; i < 8; i++){ const x = R() * TW, r = 12 + R() * 8; wrapX(TW, x, r, (px) => puff(c, px, 30, r, P.C("#9BE38A"), P.C("#44A852"), P.C("#22703A"))); }
          c.fillStyle = P.C("#4CAE5C"); c.fillRect(0, 40, TW, 200); } },
        { f:.84, q:.65, TW:1000, y0:0, y1:240, draw(c, TW, R, P){ cloudBank(c, TW, R, ["#FFFFFF", P.C("#E4F6EE"), P.C("#A9D6CF")], 60); } },
      ],
      live(ctx, G, t, i, P){ const th = G.P.th, cols = [th.neon2, th.neon, th.accent, th.wall];
        if (i === 0 && !G.paintFar) layer(ctx, G, .05, (a, b) => tiles(a, b, 1400, (x0) => [.22, .68].forEach((u, k) => pinwheel(ctx, x0 + 1400 * u, -140, 30, t * .4 * (k ? 1 : -1), [P.hz("#F6F2EC", .5)]))));
        if (i === 2 && !G.plain) layer(ctx, G, .35, (a, b) => each(a, b, 230, 22, (x, r, k) => { const px = x + r() * 120, ph = 80 + r() * 40; ctx.fillStyle = "#EDE8F5"; ctx.fillRect(px - 2, 30 - ph, 4, ph); pinwheel(ctx, px, 30 - ph, 20, t * (1.2 + (k % 3) * .3) * (k % 2 ? 1 : -1), cols); })); },
      fg(c, TW, R, P){ const tc = [P.C("#FF6B8A"), P.C("#FFD84A"), P.C("#FF8A3D")];
        for (let i = 0; i < 2; i++){ const x = TW * (i + .25 + R() * .5) / 2, bl = [], tu = []; for (let j = 0; j < 22; j++) bl.push([x + (R() - .5) * 220, 60 + R() * 50, (R() - .5) * 30]); for (let j = 0; j < 5; j++) tu.push([x + (R() - .5) * 180, 60 + R() * 40, tc[j % 3]]);
          wrapX(TW, x, 240, (cx) => { bl.forEach(([bx, top, lean], k) => { const px = bx + cx - x; c.strokeStyle = P.C(k % 2 ? "#2E8A3E" : "#4FB052"); c.lineWidth = 6; c.lineCap = "round"; c.beginPath(); c.moveTo(px, 160); c.quadraticCurveTo(px, (top + 160) / 2, px + lean, top); c.stroke(); });
            tu.forEach(([tx, ty, col]) => { const px = tx + cx - x; c.strokeStyle = P.C("#2E8A3E"); c.lineWidth = 4; c.beginPath(); c.moveTo(px, 160); c.lineTo(px, ty); c.stroke(); c.beginPath(); c.moveTo(px - 9, ty - 14); c.lineTo(px - 9, ty); c.quadraticCurveTo(px, ty + 8, px + 9, ty); c.lineTo(px + 9, ty - 14); c.lineTo(px + 4, ty - 8); c.lineTo(px, ty - 16); c.lineTo(px - 4, ty - 8); c.closePath(); c.fillStyle = col; c.fill(); }); }); }
        bokeh(c, TW, R, 9, 15, 120, P.C("#FFF2C0")); },
      block:{ cap:"grass", capCols:["#CBF78E", "#62C658", "#358F40"], floatD:30, dark:"#2A1606", line:"rgba(50,28,10,.45)", deco:"flowers",
        side(c, TW, R, P){ c.fillStyle = P.C("#9A6A3E"); c.fillRect(0, 0, TW, 330); ["#A8774A", "#8E6038", "#9C6C40", "#83582F", "#946438", "#7A5230"].forEach((col, i) => band(c, TW, 26 + i * 40, P.C(col), 3, 1 + (i % 3), R() * TAU));
          for (let i = 0; i < 30; i++){ const x = R() * TW, y = 16 + R() * 250, rx = 2.5 + R() * 3.5; wrapX(TW, x, rx, (px) => { c.beginPath(); c.ellipse(px, y + 1, rx, rx * .7, 0, 0, TAU); c.fillStyle = "rgba(50,25,8,.35)"; c.fill(); c.beginPath(); c.ellipse(px, y, rx, rx * .7, 0, 0, TAU); c.fillStyle = P.C(i % 2 ? "#C9A47E" : "#B38C68"); c.fill(); circle(c, px - rx * .35, y - rx * .25, rx * .3, "rgba(255,255,255,.35)"); }); }
          c.strokeStyle = "rgba(60,35,15,.45)"; c.lineWidth = 1.2; c.beginPath(); for (let i = 0; i < 6; i++){ const x = R() * TW; c.moveTo(x, 8); c.bezierCurveTo(x + 6, 16, x - 4, 24, x + 3, 30 + R() * 14); } c.stroke();
          grain(c, TW, 330, 900, R, .25); shadeTex(c, TW, P.C("#2A1606"), .6); } },
    },
  };

  function palette(G){ const look = LOOK[G.world], C = G.P.pc, haze = C(look.haze); return { C, haze, hz:(col, k) => mix(C(col), haze, k), sun:C(look.sun[4]), rb:G.P.rainbow }; }
  /* the painted backdrops: one Image per file, loaded once and shared; onReady callbacks redraw stills */
  const IMGS = {};
  function paintImg(url){ let e = IMGS[url]; if (!e){ e = IMGS[url] = { img:new Image(), ok:false, bad:false, wait:[] }; e.img.crossOrigin = "anonymous"; e.img.decoding = "async"; e.img.onload = () => { e.ok = true; e.wait.splice(0).forEach((f) => { try { f(); } catch (err){} }); }; e.img.onerror = () => { e.bad = true; e.wait.length = 0; }; e.img.src = url; } return e; }
  /* a painted layer made into a seamless loop WITHOUT mirroring: trim 4px off each side, crossfade the last 22% over the
     first 22% (two gradient-masked copies added together), tile width = w - overlap. Blur (if any) runs ONCE over three
     copies side by side and keeps the middle one, so the loop point has no dark line. Grey theme = a grayscale filter. */
  function prepLayer(img, h, blur, grey){
    const sx = 4, sw = img.naturalWidth - sx * 2, w = Math.max(8, Math.round(sw * h / img.naturalHeight)), o = Math.round(w * .22), T = w - o;
    const full = mkCanvas(w, h); full.getContext("2d").drawImage(img, sx, 0, sw, img.naturalHeight, 0, 0, w, h);
    const masked = (from, fadeOut) => { const cv = mkCanvas(o, h), g = cv.getContext("2d"); g.drawImage(full, from, 0, o, h, 0, 0, o, h); const r = g.createLinearGradient(0, 0, o, 0); r.addColorStop(0, fadeOut ? "rgba(0,0,0,1)" : "rgba(0,0,0,0)"); r.addColorStop(1, fadeOut ? "rgba(0,0,0,0)" : "rgba(0,0,0,1)"); g.globalCompositeOperation = "destination-in"; g.fillStyle = r; g.fillRect(0, 0, o, h); return cv; };
    const tile = mkCanvas(T, h), g = tile.getContext("2d");
    g.drawImage(full, o, 0, T - o, h, o, 0, T - o, h);
    g.globalCompositeOperation = "lighter"; g.drawImage(masked(T, true), 0, 0); g.drawImage(masked(0, false), 0, 0); g.globalCompositeOperation = "source-over";
    const f = []; if (blur) f.push("blur(" + blur + "px)"); if (grey) f.push("grayscale(.72)");
    if (!f.length || !canFilter) return tile;
    const wide = mkCanvas(T * 3, h), wg = wide.getContext("2d"); for (let k = 0; k < 3; k++) wg.drawImage(tile, k * T, 0);
    const out = mkCanvas(T, h), b = out.getContext("2d"); b.filter = f.join(" "); b.drawImage(wide, -T, 0); return out;
  }
  /* the three painted layers (far opaque, mid and near transparent); each one falls back to the code-painted layers on its own */
  const PAINT = { far:{ ext:"", f:.12, h:1, blur:260, y:0 }, mid:{ ext:"-mid", f:.4, h:.78, blur:900, y:.04 }, near:{ ext:"-near", f:1.6, h:.62, blur:0, y:.06 } };
  function paintLayers(G){
    const out = {}; if (G.plain && !canFilter) return out;
    Object.keys(PAINT).forEach((k) => { const L = PAINT[k], e = paintImg("/assets/games/arcade-bg/runner-" + G.world + L.ext + ".webp"); if (!e.ok) return;
      const h = Math.round(G.H * L.h); out[k] = { e, L, cv:cached(CACHE.paint, G.world + k + (G.plain ? ":p" : "") + ":" + G.H, 6, () => prepLayer(e.img, h, L.blur ? Math.max(1, Math.round(G.H / L.blur)) : 0, G.plain)) }; });
    return out;
  }
  /* blit a painted loop: speed x camera, bottom-anchored (sinks a little when the camera climbs) */
  function blitTile(ctx, G, P){ const cv = P.cv, T = cv.width, climb = clamp((G.baseCamY - G.cam.y) * P.L.f * .25 * G.sc, 0, G.H * .08), y = G.H - cv.height + G.H * P.L.y + climb;
    let o = -((G.cam.x * G.sc * P.L.f) % T); if (o > 0) o -= T; for (let p = o; p < G.W; p += T) ctx.drawImage(cv, Math.round(p), y); }

  /* ---------- painted ledges and the painted golden door (transparent webp pieces) ----------
     Cut and scaled ONCE per world and screen scale, never per frame. Until a file loads, if it is missing, and in the
     grey theme, the drawn ledges and door are used. */
  const ART = "/assets/games/arcade-bg/", DOOR = { frame:ART + "runner-door-frame.webp", leaf:ART + "runner-door-leaf.webp" };
  const ledgeUrl = (world) => ART + "runner-" + world + "-ledge.webp";
  /* how deep the painted body is drawn (grass line to the bottom of the solid soil), in world units */
  const LEDGE_T = { float:46, ground:92 };
  /* a loop without mirroring (same idea as prepLayer): crossfade the last 22% over the first 22%, across or down */
  function loopCut(src, sx, sy, sw, sh, vert){
    const L = vert ? sh : sw, o = Math.max(1, Math.round(L * .22)), T = L - o, ow = vert ? sw : o, oh = vert ? o : sh;
    const full = mkCanvas(sw, sh); full.getContext("2d").drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    const masked = (from, fadeOut) => { const cv = mkCanvas(ow, oh), g = cv.getContext("2d"); g.drawImage(full, vert ? 0 : from, vert ? from : 0, ow, oh, 0, 0, ow, oh);
      const r = vert ? g.createLinearGradient(0, 0, 0, o) : g.createLinearGradient(0, 0, o, 0); r.addColorStop(0, fadeOut ? "#000" : "rgba(0,0,0,0)"); r.addColorStop(1, fadeOut ? "rgba(0,0,0,0)" : "#000");
      g.globalCompositeOperation = "destination-in"; g.fillStyle = r; g.fillRect(0, 0, ow, oh); return cv; };
    const tile = mkCanvas(vert ? sw : T, vert ? T : sh), g = tile.getContext("2d");
    if (vert) g.drawImage(full, 0, o, sw, T - o, 0, o, sw, T - o); else g.drawImage(full, o, 0, T - o, sh, o, 0, T - o, sh);
    g.globalCompositeOperation = "lighter"; g.drawImage(masked(T, true), 0, 0); g.drawImage(masked(0, false), 0, 0); g.globalCompositeOperation = "source-over";
    return { cv:tile, o, T };
  }
  /* smooth downscale (halving steps) so the painted pieces stay crisp instead of shimmering */
  function scaleCv(cv, q){
    const tw = Math.max(1, Math.round(cv.width * q)), th = Math.max(1, Math.round(cv.height * q)); let cur = cv, w = cv.width, h = cv.height;
    while (w * .5 > tw){ w = Math.ceil(w * .5); h = Math.ceil(h * .5); const n = mkCanvas(w, h), g = n.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(cur, 0, 0, w, h); cur = n; }
    const out = mkCanvas(tw, th), g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(cur, 0, 0, tw, th); return out;
  }
  /* measure a ledge once: its opaque box, the grass line (first row mostly opaque across the middle half) and the last
     row that is solid across the middle (below it the rocky, rooty underside hangs) */
  const LEDGE_SRC = {};
  function ledgeSrc(world){
    if (LEDGE_SRC[world]) return LEDGE_SRC[world];
    const e = paintImg(ledgeUrl(world)); if (!e.ok) return null;
    const img = e.img, W = img.naturalWidth, H = img.naturalHeight, c = mkCanvas(W, H), g = c.getContext("2d"); g.drawImage(img, 0, 0);
    let a; try { a = g.getImageData(0, 0, W, H).data; } catch (err){ return LEDGE_SRC[world] = { bad:true }; }
    const op = (px, py) => a[(py * W + px) * 4 + 3] > 128;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let py = 0; py < H; py += 2) for (let px = 0; px < W; px += 2) if (op(px, py)){ if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
    if (x1 - x0 < 40 || y1 - y0 < 20) return LEDGE_SRC[world] = { bad:true };
    x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
    const m0 = Math.round(x0 + (x1 - x0) * .25), m1 = Math.round(x0 + (x1 - x0) * .75), n = Math.ceil((m1 - m0) / 3);
    const cov = (py) => { let k = 0; for (let px = m0; px < m1; px += 3) if (op(px, py)) k++; return k / n; };
    let gy = y0; while (gy < y1 && cov(gy) < .7) gy++;
    let sy = y1; while (sy > gy + 8 && cov(sy) < .95) sy--;
    if (sy - gy < 16) sy = Math.min(y1, gy + 16);
    /* where the soil band (just above the underside) is mostly solid, so a ground run's cliff goes straight down */
    const r0 = Math.round(sy - (sy - gy) * .3), colCov = (px) => { let k = 0, t = 0; for (let py = r0; py <= sy; py += 2, t++) if (op(px, py)) k++; return k / t; };
    let ex0 = x0; while (ex0 < x1 && colCov(ex0) < .6) ex0++; let ex1 = x1; while (ex1 > ex0 && colCov(ex1) < .6) ex1--;
    return LEDGE_SRC[world] = { img, x0, y0, w:x1 - x0 + 1, h:y1 - y0 + 1, g:gy - y0, s:sy - y0, ex0:ex0 - x0, ex1:ex1 - x0 + 1 };
  }
  /* the cut for one world, kind (float / ground) and screen scale: left end, looping middle, right end (+ raw ends for
     short ledges). Ground runs keep the top of the painting and carry a band of its own soil straight down (looped the
     same crossfade way, built in whole screen pixels so every run's soil lines up). Raised runs also get the top alone
     (fading out at its foot) and a block of plain soil bands, so their cliffs are the painting's own material. */
  const SHADE_Y = 50;   /* soil starts to sink into gentle shade below this world height, the same for every run */
  function shadeOf(G){ const B = LOOK[G.world].block, mist = B.cap === "puffs"; return { mist, col:mist ? "#E8EEFF" : G.P.pc(B.dark), max:mist ? .5 : .22, side:G.P.pc(B.dark) }; }
  function buildLedge(G, src, kind){
    const ground = kind === "ground", s = LEDGE_T[kind] / (src.s - src.g), q = s * G.sc, sc = G.sc, gU = src.g * s;
    const crop = mkCanvas(src.w, src.h); crop.getContext("2d").drawImage(src.img, src.x0, src.y0, src.w, src.h, 0, 0, src.w, src.h);
    let S, M0, extra = {};
    if (!ground){ S = scaleCv(crop, q); }
    else {
      const hb = Math.max(12, Math.round((src.s - src.g) * .55)), band = loopCut(crop, 0, src.s - hb, src.w, hb, true), keep = src.s - band.o;
      const topC = mkCanvas(src.w, keep); topC.getContext("2d").drawImage(crop, 0, 0, src.w, keep, 0, 0, src.w, keep);
      const topS = scaleCv(topC, q), bandS = scaleCv(band.cv, q), Ws = topS.width, kS = topS.height, bS = bandS.height;
      const n = Math.max(1, Math.ceil(((src.g + 345 / s) * q - kS) / bS)), Hs = kS + n * bS, E = mkCanvas(Ws, Hs), eg = E.getContext("2d");
      eg.drawImage(topS, 0, 0); for (let k = 0; k < n; k++) eg.drawImage(bandS, 0, kS + k * bS, Ws, bS);
      const sh = shadeOf(G), dk = sh.col, ex0 = Math.round(src.ex0 * q), ex1 = Math.round(src.ex1 * q), ew = ex1 - ex0;   /* straight sides: fill the gaps (deep soil, or mist under clouds), trim the ragged ends */
      eg.globalCompositeOperation = "destination-over"; eg.fillStyle = sh.mist ? "#DDE5FA" : mix(dk, "#000000", .2); eg.fillRect(ex0, kS, ew, Hs - kS);
      eg.globalCompositeOperation = "destination-out"; eg.fillStyle = "#000"; eg.fillRect(0, kS, ex0, Hs - kS); eg.fillRect(ex1, kS, Ws - ex1, Hs - kS);
      eg.globalCompositeOperation = "source-atop"; const ez = Math.max(3, ew * .05);
      [[ex0, ex0 + ez], [ex1, ex1 - ez]].forEach(([a, b]) => { const hg = eg.createLinearGradient(a, 0, b, 0); hg.addColorStop(0, A(dk, sh.mist ? .3 : .55)); hg.addColorStop(1, A(dk, 0)); eg.fillStyle = hg; eg.fillRect(Math.min(a, b), kS, ez, Hs - kS); });
      eg.globalCompositeOperation = "source-over";
      const cwp = Math.max(4, Math.round(Ws * .2)); M0 = loopCut(E, cwp, 0, Ws - cwp * 2, Hs, false);
      /* raised runs: only the grassy lip comes from the top of the painting, so the world-aligned soil starts right under it */
      const mw = M0.cv.width, kT = Math.min(kS, Math.round((gU + 28) * sc)), fp = Math.max(2, Math.min(Math.round(12 * sc), Math.round(kT * .35)));
      const Mtop = mkCanvas(mw, kT), tg = Mtop.getContext("2d"); tg.drawImage(M0.cv, 0, 0, mw, kT, 0, 0, mw, kT);
      const fg = tg.createLinearGradient(0, kT - fp, 0, kT); fg.addColorStop(0, "#000"); fg.addColorStop(1, "rgba(0,0,0,0)"); tg.globalCompositeOperation = "destination-in"; tg.fillStyle = fg; tg.fillRect(0, 0, mw, kT);
      const nm = Math.max(1, Math.ceil(110 * sc / bS)), mat = mkCanvas(mw, nm * bS), mg = mat.getContext("2d"); for (let k = 0; k < nm; k++) mg.drawImage(M0.cv, 0, kS, mw, bS, 0, k * bS, mw, bS);
      /* ground runs at the base keep the shade baked in, by world height (row r sits at world y = r / sc - gU) */
      const dark = (cv) => { const k = mkCanvas(cv.width, cv.height), g = k.getContext("2d"); g.drawImage(cv, 0, 0); const y0 = (SHADE_Y + gU) * sc, gr = g.createLinearGradient(0, y0, 0, y0 + 240 * sc);
        gr.addColorStop(0, A(dk, 0)); gr.addColorStop(1, A(dk, sh.max)); g.globalCompositeOperation = "source-atop"; g.fillStyle = gr; g.fillRect(0, y0, k.width, Math.max(0, k.height - y0)); return k; };
      S = dark(E); M0 = { cv:dark(M0.cv), T:M0.T };
      extra = { Mtop, mat, topU:kT / sc, fadeU:fp / sc, matW:mw / sc, matH:mat.height / sc, matY:kS / sc - gU, shade:sh };
    }
    const Ws = S.width, Hs = S.height, cwp = Math.max(4, Math.round(Ws * .2)), fzp = Math.max(2, Math.round(cwp * .35));
    if (!ground) M0 = loopCut(S, cwp, 0, Ws - cwp * 2, Hs, false);
    const piece = (sx, sw) => { const k = mkCanvas(sw, Hs); k.getContext("2d").drawImage(S, sx, 0, sw, Hs, 0, 0, sw, Hs); return k; };
    const feather = (cv, left) => { const k = mkCanvas(cv.width, Hs), g = k.getContext("2d"); g.drawImage(cv, 0, 0); const r = left ? g.createLinearGradient(cv.width - fzp, 0, cv.width, 0) : g.createLinearGradient(fzp, 0, 0, 0);
      r.addColorStop(0, "#000"); r.addColorStop(1, "rgba(0,0,0,0)"); g.globalCompositeOperation = "destination-in"; g.fillStyle = r; g.fillRect(0, 0, cv.width, Hs); return k; };
    const rawL = piece(0, cwp), rawR = piece(Ws - cwp, cwp);
    return Object.assign({ L:feather(rawL, true), R:feather(rawR, false), rawL, rawR, M:M0.cv, cwp, fzp, cw:cwp / sc, fz:fzp / sc, T:M0.T / sc, g:gU, h:Hs / sc, narrow:new Map() }, extra);
  }
  /* one new cut per frame while playing (the rest follow on the next frames, drawn ledges meanwhile); a still builds all */
  function lazy(map, key, max, make, st){ if (!map.has(key)){ if (!st.free){ st.pend = true; return null; } if (!st.all) st.free = false; } return cached(map, key, max, make); }
  function ledgeSets(G, st){
    if (!LEDGE_SRC[G.world] && paintImg(ledgeUrl(G.world)).ok){ if (!st.free){ st.pend = true; return null; } if (!st.all) st.free = false; }
    const src = ledgeSrc(G.world); if (!src || src.bad) return null;
    const k = Math.round(G.sc * 1000), get = (kind) => lazy(CACHE.ledge, G.world + ":" + kind + ":" + k, 4, () => buildLedge(G, src, kind), st);
    const f = get("float"), g = get("ground"); return f || g ? { float:f, ground:g } : null;
  }
  /* a ledge shorter than its two ends: the ends crossfaded into one piece, cached per width */
  function narrowLedge(LS, wp){
    let cv = LS.narrow.get(wp); if (cv) return cv;
    const H = LS.rawL.height, z = Math.max(2, Math.min(LS.fzp, Math.round(wp * .3))), lw = Math.min(LS.cwp, Math.ceil((wp + z) / 2)), rw = lw, ov = lw + rw - wp;
    cv = mkCanvas(wp, H); const g = cv.getContext("2d"); g.drawImage(LS.rawL, 0, 0, lw, H, 0, 0, lw, H);
    const t = mkCanvas(rw, H), tg = t.getContext("2d"); tg.drawImage(LS.rawR, LS.cwp - rw, 0, rw, H, 0, 0, rw, H);
    if (ov > 0){ const r = tg.createLinearGradient(ov, 0, 0, 0); r.addColorStop(0, "#000"); r.addColorStop(1, "rgba(0,0,0,0)"); tg.globalCompositeOperation = "destination-in"; tg.fillStyle = r; tg.fillRect(0, 0, rw, H); }
    g.drawImage(t, wp - rw, 0);
    LS.narrow.set(wp, cv); if (LS.narrow.size > 12) LS.narrow.delete(LS.narrow.keys().next().value);
    return cv;
  }
  /* the painted door: frame (with a see-through doorway) and the closed leaf, found and scaled once per screen scale */
  function doorSet(G, st){
    const ef = paintImg(DOOR.frame), el = paintImg(DOOR.leaf); if (!ef.ok || !el.ok) return null;
    return lazy(CACHE.door, "d" + Math.round(G.sc * 1000), 2, () => {
      const fi = ef.img, W = fi.naturalWidth, H = fi.naturalHeight, c = mkCanvas(W, H), g = c.getContext("2d"); g.drawImage(fi, 0, 0);
      let hole = [.26, .21, .74, .87];
      try { const a = g.getImageData(0, 0, W, H).data, al = (px, py) => a[(py * W + px) * 4 + 3], cx = W >> 1, cy = Math.round(H * .5);
        let l = cx, r = cx, t = cy, b = cy;
        while (l > 0 && al(l, cy) < 200) l--; while (r < W - 1 && al(r, cy) < 200) r++; while (t > 0 && al(cx, t) < 200) t--; while (b < H - 1 && al(cx, b) < 200) b++;
        if (r - l > W * .2 && b - t > H * .3) hole = [l / W, t / H, r / W, b / H];
      } catch (err){}
      const q = 128 * G.sc / H, lw = (hole[2] - hole[0]) * W * q * 1.02;
      return { frame:scaleCv(fi, q), leaf:scaleCv(el.img, lw / el.img.naturalWidth), ar:W / H, hole };
    }, st);
  }
  function gfx(G){
    const k = Math.max(.5, Math.round(G.sc * 4) / 4), key = G.world + (G.plain ? ":p" : "") + (G.fx.starry ? ":s" : "") + (G.fx.glow ? ":g" : "") + ":" + k, sk = key + ":" + G.W + "x" + G.H;
    const pl = ["", "-mid", "-near"].map((x) => paintImg("/assets/games/arcade-bg/runner-" + G.world + x + ".webp").ok ? 1 : 0).join(""),
      pe = G.plain ? "" : [ledgeUrl(G.world), DOOR.frame, DOOR.leaf].map((u) => paintImg(u).ok ? 1 : 0).join(""), pk = sk + ":" + pl + pe;
    if (G._gk === pk && G._g) return G._g;
    const base = cached(CACHE.world, key, 2, () => buildWorld(G, k)), scr = cached(CACHE.screen, sk, 3, () => buildScreen(G)), paint = paintLayers(G);
    const st = { free:true, all:!!G.still || !!G.buildAll, pend:false }; G.buildAll = false;   /* buildAll: a new tour world builds every cut at once, under the fade */
    G._g = Object.assign({}, base, scr, { paint, ledge:G.plain ? null : ledgeSets(G, st), door:G.plain ? null : doorSet(G, st) }); G.paintFar = !!paint.far;
    G._gk = st.pend ? null : pk;
    return G._g;
  }
  function buildWorld(G, k){
    const look = LOOK[G.world], P = palette(G), seed = hashStr(G.world), B = look.block;
    const layers = look.layers.map((L, i) => { const s = strip(L.TW, L.y0, L.y1, clamp(k * L.q, .3, 2.4), (c, TW) => L.draw(c, TW, rng(seed + i * 101), P), L.blur ? L.blur * clamp(k * L.q, .3, 2.4) : 0); s.f = L.f; s.drift = L.drift || 0; return s; });
    const kf = clamp(k * .3, .2, .8), fg = strip(1200, 0, 160, kf, (c, TW) => look.fg(c, TW, rng(seed + 999), P), 2.2);   /* low-res + blur = strongly out of focus */
    const kb = clamp(k, 1, 2.5), side = strip(256, 0, 330, kb, (c, TW) => B.side(c, TW, rng(seed + 7), P)), cap = strip(256, 0, 40, kb, (c, TW) => CAPS[B.cap](c, TW, rng(seed + 8), P, B));
    const grad = (w, h, vert, a, b) => { const cv = mkCanvas(w, h), c = cv.getContext("2d"), g = vert ? c.createLinearGradient(0, 0, 0, h) : c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); return cv; };
    const dark = P.C(B.dark), out = { k, P, layers, fg, side, cap,
      eL:grad(32, 1, false, A(dark, .42), A(dark, 0)), eR:grad(32, 1, false, A(P.sun, 0), A(P.sun, .55)), eB:grad(1, 32, true, A(dark, 0), A(dark, .55)), line:B.line };
    /* soft contact shadow */
    const sh = mkCanvas(64, 16), shc = sh.getContext("2d"); shc.scale(1, .25); const sg = shc.createRadialGradient(32, 32, 0, 32, 32, 32); sg.addColorStop(0, "rgba(25,10,45,.55)"); sg.addColorStop(1, "rgba(25,10,45,0)"); shc.fillStyle = sg; shc.fillRect(0, 0, 64, 64); out.shadow = sh;
    /* little flowers on grassy tops */
    if (B.deco){ const cols = [P.C("#FF8FB8"), "#FFFFFF", P.C("#FFE36B"), P.C("#B497FF")]; out.deco = cols.map((col) => { const cv = mkCanvas(12 * kb, 12 * kb), c = cv.getContext("2d"); c.scale(kb, kb); c.strokeStyle = P.C("#3C953E"); c.lineWidth = 1; c.beginPath(); c.moveTo(6, 12); c.lineTo(6, 6); c.stroke(); flower(c, 6, 5, 1.7, col, P.C("#FFC23A")); return cv; }); }
    if (B.puffSides){ const cv = mkCanvas(24 * kb, 24 * kb), c = cv.getContext("2d"); c.scale(kb, kb); fluff(c, 12, 12, 11.5, "#FFFFFF", P.C("#F2F5FF"), P.C("#CBD5F2")); out.puff = cv; }
    /* collectibles: one glossy sprite, drawn crisp at this size */
    const ko = clamp(k * 1.5, 1.5, 4), orb = mkCanvas(48 * ko, 48 * ko), oc = orb.getContext("2d"); oc.scale(ko, ko); oc.translate(24, 24); orbArt(oc, G.ws.orb, G, P, ko); out.orb = orb;
    const th = G.P.th, halo = mkCanvas(64, 64), hc = halo.getContext("2d"), hg = hc.createRadialGradient(32, 32, 2, 32, 32, 32); hg.addColorStop(0, A(th.accent, .5)); hg.addColorStop(.45, A(th.accent, .18)); hg.addColorStop(1, A(th.accent, 0)); hc.fillStyle = hg; hc.fillRect(0, 0, 64, 64); out.halo = halo;
    /* golden door: wood grain and brushed streaks, painted once */
    const gd = mkCanvas(88 * kb, 128 * kb), gc = gd.getContext("2d"), gr = rng(4242); gc.scale(kb, kb);
    gc.lineWidth = 1; for (let i = 0; i < 26; i++){ const gx = 2 + i * 3.4 + gr() * 2; gc.strokeStyle = i % 3 ? "rgba(140,80,0,.22)" : "rgba(255,240,180,.28)"; gc.beginPath(); gc.moveTo(gx, 0); gc.bezierCurveTo(gx + 3 * (gr() - .5), 40, gx + 4 * (gr() - .5), 90, gx + 2 * (gr() - .5), 128); gc.stroke(); }
    for (let i = 0; i < 3; i++){ const kx = 14 + gr() * 60, ky = 20 + gr() * 90; gc.strokeStyle = "rgba(130,70,0,.25)"; gc.beginPath(); gc.ellipse(kx, ky, 2.5, 6, 0, 0, TAU); gc.stroke(); gc.beginPath(); gc.ellipse(kx, ky, 4.5, 10, 0, 0, TAU); gc.stroke(); }
    out.doorGrain = gd;
    /* golden door light rays */
    const dr = mkCanvas(256, 256), dc = dr.getContext("2d"), dg = dc.createRadialGradient(128, 128, 10, 128, 128, 128); dg.addColorStop(0, "rgba(255,228,140,.9)"); dg.addColorStop(1, "rgba(255,228,140,0)"); dc.fillStyle = dg;
    for (let i = 0; i < 14; i++){ const a = i * TAU / 14, w = .07 + (i % 3) * .03; dc.beginPath(); dc.moveTo(128, 128); dc.lineTo(128 + Math.cos(a - w) * 128, 128 + Math.sin(a - w) * 128); dc.lineTo(128 + Math.cos(a + w) * 128, 128 + Math.sin(a + w) * 128); dc.closePath(); dc.fill(); } out.doorRays = dr;
    /* optional painted mid / near layers (transparent PNGs), same fallback rules as the backdrop */
    return out;
  }
  /* the screen-sized sky: gradient, sun and its glow, clouds/rainbow/nebula, plus soft rays and a vignette */
  function buildScreen(G){
    const W = G.W, H = G.H, s = G.sc, look = LOOK[G.world], P = palette(G), R = rng(hashStr(G.world) + 17);
    const cv = mkCanvas(W, H), c = cv.getContext("2d"), yAt = (wy) => (wy - G.baseCamY) * s, hy = clamp(yAt(look.horizon), H * .25, H * .92);
    const g = c.createLinearGradient(0, 0, 0, hy); look.sky.forEach(([o, col]) => g.addColorStop(o, P.C(col))); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const sr = look.sun[2] * s, sx = W * look.sun[0], sy = Math.min(yAt(look.sun[1]), hy - sr * 1.5), glow = P.C(look.sun[4]), core = P.C(look.sun[3]);
    const gl = c.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, H) * .55); gl.addColorStop(0, A(glow, .75)); gl.addColorStop(.18, A(glow, .3)); gl.addColorStop(1, A(glow, 0)); c.fillStyle = gl; c.fillRect(0, 0, W, H);
    if (look.stars || G.fx.starry) for (let i = 0; i < 140; i++){ const x = R() * W, y = R() * hy, r = (R() * 1.2 + .4) * s * .8; c.fillStyle = "rgba(255,255,255," + (.3 + R() * .6).toFixed(2) + ")"; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    if (look.skyArt) look.skyArt(c, W, H, s, P, sx, sy, hy, R);
    const sg = c.createRadialGradient(sx, sy, 0, sx, sy, sr * 1.15); sg.addColorStop(0, "#FFFFFF"); sg.addColorStop(.6, core); sg.addColorStop(1, A(core, 0)); c.fillStyle = sg; c.beginPath(); c.arc(sx, sy, sr * 1.15, 0, TAU); c.fill();
    const rays = mkCanvas(W / 2, H / 2), rc = rays.getContext("2d"), q = rays.width / W, L2 = Math.max(W, H) * q, rg = rc.createRadialGradient(sx * q, sy * q, 0, sx * q, sy * q, L2); rg.addColorStop(0, A(core, .3 * look.rays)); rg.addColorStop(1, A(core, 0)); rc.fillStyle = rg;
    for (let i = 0; i < 11; i++){ const a = Math.PI * (.1 + i * .08) + (R() - .5) * .05, w = .02 + R() * .03; rc.beginPath(); rc.moveTo(sx * q, sy * q); rc.lineTo(sx * q + Math.cos(a - w) * L2, sy * q + Math.sin(a - w) * L2); rc.lineTo(sx * q + Math.cos(a + w) * L2, sy * q + Math.sin(a + w) * L2); rc.closePath(); rc.fill(); }
    const vig = mkCanvas(W / 4, H / 4), vc = vig.getContext("2d"), vw = vig.width, vh = vig.height, v = vc.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * .4, vw / 2, vh / 2, Math.max(vw, vh) * .78); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(20,8,40,.34)"); vc.fillStyle = v; vc.fillRect(0, 0, vw, vh);
    return { sky:cv, rays, vig };
  }
  /* blit a tiling strip at parallax factor f (same mapping as layer()) */
  function blit(ctx, G, S, f, drift, top){
    const sc = G.sc, by = G.baseCamY, cy = by + (G.cam.y - by) * f, ox = G.cam.x * f + (drift || 0), h = (S.y1 - S.y0) * sc, sy = top != null ? top : (S.y0 - cy) * sc;
    if (sy >= G.H || sy + h <= 0) return;
    for (let i = Math.floor(ox / S.TW); ; i++){ const a = Math.round((i * S.TW - ox) * sc), b = Math.round(((i + 1) * S.TW - ox) * sc); if (a >= G.W) break; if (b > 0) ctx.drawImage(S.cv, a, sy, b - a, h); }
  }
  /* ---------- drawing one whole frame ----------
     back to front: far backdrop (painting or painted-in-code sky + far hills, soft) -> mid (slightly soft) -> near ->
     the clouds/water below the gaps -> the sharp gameplay plane -> haze in the pits -> soft-focus foreground. */
  function render(ctx, G){
    const W = G.W, H = G.H, sc = G.sc, t = G.time, L = G.L, cam = G.cam, th = G.P.th, h = G.hero, S = G.gfx = gfx(G), look = LOOK[G.world], P = S.P;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const PL = S.paint;
    if (PL.far) blitTile(ctx, G, PL.far);
    else {
      ctx.drawImage(S.sky, 0, 0, W, H);
      if (look.stars && !G.plain){ const R = rng(5); for (let i = 0; i < 26; i++){ const x = R() * W, y = R() * H * .6, k = .5 + .5 * Math.sin(t * .6 + i * 1.7); ctx.fillStyle = "rgba(255,255,255," + (.15 + .55 * k).toFixed(3) + ")"; ctx.beginPath(); ctx.arc(x, y, (1 + R()) * sc * .7, 0, TAU); ctx.fill(); } }
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .6 + .4 * Math.sin(t * .25); ctx.drawImage(S.rays, 0, 0, W, H); ctx.restore();
    }
    /* the painted mid layer stands in for the code-painted mid, near and below-the-gaps strips */
    S.layers.forEach((Ly, i) => { if ((i === 0 && PL.far) || (i && PL.mid)) return; blit(ctx, G, Ly, Ly.f, Ly.drift * t); if (look.live){ ctx.save(); ctx.scale(sc, sc); look.live(ctx, G, t, i, P); ctx.restore(); } });
    if (PL.mid) blitTile(ctx, G, PL.mid);
    const sh = cam.shake > 0 && !reducedMotion() ? cam.shake * 5 : 0, tx = -cam.x + (sh ? Math.sin(t * 61) * sh : 0), ty = -cam.y + (sh ? Math.cos(t * 47) * sh : 0);
    ctx.save(); ctx.scale(sc, sc); ctx.translate(tx, ty);
    const x0 = cam.x - 90, x1 = cam.x + G.viewW + 90, vis = (a, w) => a + w > x0 && a < x1;
    L.flags.forEach((f) => { if (vis(f.x - 10, 50)) drawFlag(ctx, G, f); });
    platOrder(L).forEach((p) => { if (vis(p.x - 12, p.w + 24)) drawPlat(ctx, G, p); });   /* ground lowest first, then the rest */
    L.pads.forEach((p) => { if (vis(p.x, p.w)) drawPad(ctx, G, p); });
    L.haz.forEach((z) => { if (vis(z.x, z.w)) HAZ[G.ws.haz](ctx, G, z.x, z.y, z.w, z.h); });
    L.rolls.forEach((o) => { if (vis(o.x - o.r, o.r * 2)){ ctx.save(); ctx.translate(o.x, o.y); ROLL[G.ws.roll](ctx, G, o.r, o); ctx.restore(); } });
    if (vis(L.door.x - 60, L.door.w + 120)) drawDoor(ctx, G, L.door, G.li === G.levels - 1);
    L.orbs.forEach((o, i) => { if (!o.got && vis(o.x - 20, 40)) drawOrb(ctx, G, o.x, o.y + Math.sin(t * 3 + o.x * .05) * 3, G.ws.orb, i); });
    G.rain.forEach((o, i) => { if (!o.got) drawOrb(ctx, G, o.x, o.y, G.ws.orb, i + 7); });
    L.gems.forEach((g) => { if (!g.got && vis(g.x - 30, 60)) drawGem(ctx, G, g.x, g.y); });
    L.powers.forEach((p) => { if (!p.got && vis(p.x - 30, 60)) drawPowerBubble(ctx, G, p); });
    if (h && h.state !== "gone" && h.state !== "fall"){ ctx.save(); ctx.globalAlpha *= h.alpha; contactShadow(ctx, G, h.x + h.w / 2, h.y + h.h, 13 * h.s * h.shrink); ctx.restore(); }
    G.parts.draw(ctx, 1);
    if (h && h.state !== "gone") drawHero(ctx, G, h);
    /* water (river) or a soft haze in the pits */
    if (G.world === "river"){ ctx.beginPath(); ctx.moveTo(x0, 400); for (let x = x0; x <= x1; x += 16) ctx.lineTo(x, 48 + Math.sin(x * .04 + t * 1.6) * 2.5); ctx.lineTo(x1, 400); ctx.closePath();
      const wg = ctx.createLinearGradient(0, 46, 0, 260); wg.addColorStop(0, A(P.C("#C9FFF4"), .7)); wg.addColorStop(.1, A(P.C("#4FC2C0"), .78)); wg.addColorStop(1, P.C("#14506A")); ctx.fillStyle = wg; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.strokeStyle = A(P.sun, .45); ctx.lineWidth = 1.5; ctx.beginPath(); for (let x = Math.floor(x0 / 70) * 70; x < x1; x += 70){ const yy = 62 + ((x / 70) % 4) * 12, ox = Math.sin(t * 1.1 + x) * 8; ctx.moveTo(x + ox, yy); ctx.lineTo(x + ox + 22, yy); } ctx.stroke(); }
    else { const fg = ctx.createLinearGradient(0, 40, 0, 240); fg.addColorStop(0, A(P.haze, 0)); fg.addColorStop(1, A(P.haze, .72)); ctx.fillStyle = fg; ctx.fillRect(x0, 40, x1 - x0, 400); }
    ctx.restore();
    /* the soft-focus foreground: scrolls fastest, sits on the bottom edge, sinks away when the camera climbs */
    if (PL.near) blitTile(ctx, G, PL.near);
    else blit(ctx, G, S.fg, 1.3, 0, H - 112 * sc + clamp((G.baseCamY - cam.y) * .35, 0, 120) * sc);
    ctx.save(); ctx.scale(sc, sc); ctx.translate(tx, ty); G.pops.draw(ctx, 17); ctx.restore();
    /* screen-space touches: wind streaks, fireflies, calm wash */
    ctx.save(); ctx.scale(sc, sc);
    if (G.fx.wind){ ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.beginPath(); for (let i = 0; i < 12; i++){ const wx = ((i * 137 + t * 170) % (G.viewW + 200)) - 100, wy = (i * 83) % G.viewH; ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 20, wy - 4, wx + 46, wy); } ctx.stroke(); }
    if (G.world === "treehouse" && !G.plain) for (let i = 0; i < 14; i++){ const fx = (i * 173 + Math.sin(t * .4 + i) * 40) % G.viewW, fy = G.viewH * (.2 + (i * 37 % 60) / 100) + Math.sin(t * .7 + i * 2) * 20, k = .5 + .5 * Math.sin(t * 1.5 + i); circle(ctx, fx, fy, 6, A(th.neon, .15 * k)); circle(ctx, fx, fy, 1.8, A(th.neon, .5 + .4 * k)); }
    ctx.restore();
    if (G.fx.calm){ ctx.fillStyle = A(th.fog, .14); ctx.fillRect(0, 0, W, H); }
    ctx.drawImage(S.vig, 0, 0, W, H);   /* a soft vignette (the glossy look has no scanlines) */
    if (G.hudDraw) G.hudDraw(ctx);
  }

  /* ---------- the game ---------- */
  function run(c, canvas, hud, onEnd){
    const G = makeGame(c), ctx = canvas.getContext("2d");
    let th = G.P.th;   /* changes with the world on a tour */
    const FADE = .45;  /* the old world's last frame fades out over the new one (ease-out) */
    const worldName = () => G.tour ? " · " + (K.THEMES[G.world] || K.THEMES.space).name : "";
    /* the next world's pictures start loading during the current level, so the switch never shows the drawn fallback */
    function preload(w){ ["", "-mid", "-near"].forEach((x) => paintImg(ART + "runner-" + w + x + ".webp")); if (!G.plain) paintImg(ledgeUrl(w)); }
    function switchWorld(w){
      if (canvas.width > 1 && canvas.height > 1){ const cv = mkCanvas(canvas.width, canvas.height); cv.getContext("2d").drawImage(canvas, 0, 0); G.fade = { cv, t:0 }; }
      setWorld(G, w); th = G.P.th; G.buildAll = true; preload(w);
    }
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
      if (G.tour){ if (worldAt(G, li) !== G.world) switchWorld(worldAt(G, li)); if (li + 1 < G.levels) preload(worldAt(G, li + 1)); }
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
      wait(1.6, () => { loadLevel(G.li + 1); K.banner(hud.root, "Level " + (G.li + 1) + worldName(), news(G, G.li), 1500); wait(1.3, () => { G.hero.state = "play"; }); });
    }
    function finish(won, why){
      if (ended) return; ended = true;
      const b = K.best(TYPE, st.score), nb = b.isNew ? " New best!" : "";
      const total = G.orbsTotal, rating = G.stars.map((n) => "★".repeat(n) + "☆".repeat(3 - n)).join(" ");
      /* started part-way (c.startAt)? name the levels actually played */
      const cleared = !G.start ? "all " + G.levels + " level" + (G.levels > 1 ? "s" : "") : G.start + 1 === G.levels ? "level " + G.levels : "levels " + (G.start + 1) + " to " + G.levels;
      const text = won ? "You cleared " + cleared + " with " + st.score + " points and " + total + " " + (G.tour ? "treasures" : G.ws.word.toLowerCase()) + "! Level ratings: " + rating + "." + nb
        : (why === "time" ? "So close! Time ran out on level " + (G.li + 1) + " with " + st.score + " points." : "So close! You reached level " + (G.li + 1) + " with " + st.score + " points. Try again!") + nb;
      onEnd({ won, text, level:G.li });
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
      if (G.fade){ if (!st.paused) G.fade.t += dt; const k = G.fade.t / FADE;
        if (k >= 1) G.fade = null; else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - easeOut(k); ctx.drawImage(G.fade.cv, 0, 0, G.W, G.H); ctx.globalAlpha = 1; } }
    }

    loadLevel(G.start);   /* c.startAt jumps straight to a later level (same banner as reaching it) */
    K.countdown(hud.root, () => { if (alive){ G.go = true; setTimeout(() => { if (alive){ if (G.start) K.banner(hud.root, "Level " + (G.li + 1) + worldName(), news(G, G.li), 2000); else K.banner(hud.root, "Find the golden door!", NEWS[0], 2600); } }, 650); } });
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
    const G = makeGame(c, true); G.W = W; G.H = H; G.dpr = d; setView(G); G.time = 1.3; G.li = 0; G.still = true;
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
    /* the painted backdrop still loading? draw this still once more when it arrives */
    const wait = ["", "-mid", "-near"].map((x) => "/assets/games/arcade-bg/runner-" + G.world + x + ".webp").concat(G.plain ? [] : [ledgeUrl(G.world), DOOR.frame, DOOR.leaf]).map(paintImg).filter((e) => !e.ok && !e.bad);
    if (wait.length && !canvas._rdWait){ canvas._rdWait = true; wait[0].wait.push(() => { canvas._rdWait = false; if (canvas.isConnected) snapshot(canvas, c); }); }
  }

  AGM.games.runner = { run, snapshot, supports:{ startAt:true, big:true } };
})();

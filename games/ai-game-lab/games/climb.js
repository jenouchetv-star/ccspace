/* AI Game Maker: "Summit Climb" (type "climb"), a 2D rock-climbing route-planning game (draft).
   The kid climbs a tall wall peg by peg: tap a glowing peg to reach for it, toss a grappling hook to
   far anchor rings, swing on ropes and let go to fly to the next peg, and rest on ledges to refill
   stamina. Each wall is generated route-first, so it can always be climbed with the hooks given.
   c.count = hooks per wall (default 3, 1-8). c.levels = walls (default 3, 1-5). c.seconds = optional limit.
   Optional: c.startAt = 0-based wall to start on (default 0); c.big = every wall 40% taller.
   Optional: c.tour = world ids, one per wall (wall n climbs in c.tour[(n - 1) % length]; c.world is then ignored for
   play). Each wall is a whole new tower, so the world switches when the next wall starts: the last frame of the old
   world fades into the new one (0.45 s, ease-out) and the "Wall N" banner names the world. Touring allows 6 walls.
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

  /* ---------- texture cache: costly art (sky, land, wall stone, sprites) is painted ONCE per world and
     size into offscreen canvases; each frame only blits them, so the game stays smooth on phones ---------- */
  const BIG = new Map(), SMALL = new Map();
  const mkCanvas = (w, h) => { const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); return cv; };
  function cached(store, max, key, w, h, paint){
    let cv = store.get(key); if (cv) return cv;
    if (store.size >= max) store.clear();
    cv = mkCanvas(w, h); paint(cv.getContext("2d"), cv.width, cv.height); store.set(key, cv); return cv;
  }
  const bigC = (key, w, h, paint) => cached(BIG, 28, key, w, h, paint);
  const sprC = (key, w, h, paint) => cached(SMALL, 160, key, w, h, paint);
  /** canvas blur support (Safari may lack ctx.filter: then a downscale-upscale blur stands in) */
  const HAS_FILTER = (() => { try { const g = mkCanvas(2, 2).getContext("2d"); g.filter = "blur(2px)"; return g.filter === "blur(2px)"; } catch (e){ return false; } })();
  /** draws src into g blurred by px (depth of field); a sharp copy underneath keeps the edges solid */
  function softInto(g, src, px, under){
    const w = g.canvas.width, h = g.canvas.height;
    if (under !== false) g.drawImage(src, 0, 0, w, h);
    if (px < .6){ g.drawImage(src, 0, 0, w, h); return; }
    if (HAS_FILTER){ g.save(); g.filter = "blur(" + px.toFixed(1) + "px)"; g.drawImage(src, 0, 0, w, h); g.restore(); return; }
    const k = Math.max(1.5, px / 1.2), t = mkCanvas(w / k, h / k);
    t.getContext("2d").drawImage(src, 0, 0, t.width, t.height); g.imageSmoothingEnabled = true; g.drawImage(t, 0, 0, w, h);
  }
  /** a cached canvas painted at full size, then softened by px */
  const softC = (key, w, h, px, paint, under) => bigC(key, w, h, (g, cw, ch) => { const t = mkCanvas(cw, ch); paint(t.getContext("2d"), cw, ch); softInto(g, t, px, under); });
  /** full-screen layers use a capped resolution (a very big screen gets a cheaper copy, scaled up) */
  const resQ = (W, H) => Math.min(1, 1400 / Math.max(W, H));
  const RGB = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const css = (c, a) => "rgba(" + Math.round(clamp(c[0], 0, 255)) + "," + Math.round(clamp(c[1], 0, 255)) + "," + Math.round(clamp(c[2], 0, 255)) + "," + (a == null ? 1 : +(+a).toFixed(3)) + ")";
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  /* ---------- painted backdrops (far layer) and an optional mid cloud layer, loaded once per world ----------
     /assets/games/arcade-bg/climb-<world>.webp is a tall picture: open sky at the top, the land far below at
     the bottom. Until it loads (or if it is missing) the procedural scene below is drawn instead. */
  const IMGS = {};
  function artImg(url){
    let e = IMGS[url];
    if (!e){ e = IMGS[url] = { ok:false, t:0, wait:[] }; const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async"; im.onload = () => { if (im.naturalWidth > 0){ e.img = im; e.ok = true; e.t = performance.now(); e.wait.splice(0).forEach((fn) => fn()); } }; im.onerror = () => { e.failed = true; e.wait = []; }; im.src = url; }
    return e;
  }
  const backImg = (w) => artImg("/assets/games/arcade-bg/climb-" + w + ".webp");
  /** the backdrop scaled to cover the canvas width (or height), pre-blurred once for depth of field */
  function backCanvas(w, e, W, H){
    const im = e.img, sc = Math.max(W / im.naturalWidth, H / im.naturalHeight), dw = im.naturalWidth * sc, dh = im.naturalHeight * sc, q = Math.min(.5, 900 / Math.max(dw, dh));
    return softC("bgimg|" + w + "|" + W + "|" + H, dw * q, dh * q, Math.max(1, H / 260 * q), (g, cw, ch) => g.drawImage(im, 0, 0, cw, ch));
  }

  /** a clump of small shaded leaves (tone 0 = shady back leaves, 1 = sunny front leaves), painted once */
  function leafClump(tone){
    return sprC("leaves|" + tone, 200, 140, (g0, cw, ch) => {
      const t = mkCanvas(cw, ch), g = t.getContext("2d"), r = rng(77 + tone * 9), base = tone ? [[40, 100, 48], [78, 150, 70], [140, 205, 100]] : [[18, 54, 28], [32, 86, 42], [56, 124, 62]], L = [];
      for (let i = 0; i < 150; i++){ const a = r() * 6.283, d = Math.sqrt(r()), x = cw / 2 + Math.cos(a) * d * cw * .42, y = ch / 2 + Math.sin(a) * d * ch * .4; L.push([x, y, clamp(.5 - (x - cw / 2) / cw - (y - ch / 2) / ch + (r() - .5) * .4, 0, 1), r() * 6.3, 8 + r() * 6]); }
      L.sort((p, q) => p[2] - q[2]).forEach(([x, y, lit, rot, sz]) => { g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = css(lit < .5 ? mix(base[0], base[1], lit * 2) : mix(base[1], base[2], lit * 2 - 1)); g.beginPath(); g.ellipse(0, 0, sz, sz * .55, 0, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,220,.2)"; g.fillRect(-sz * .7, -.5, sz * 1.4, 1); g.restore(); });
      softInto(g0, t, .7, false);
    });
  }
  /** a soft, shaded cloud puff (cloud world edges, ledges and ground), painted once */
  function puffSprite(){
    return sprC("puff", 120, 120, (g0, cw) => {
      const t = mkCanvas(cw, cw), g = t.getContext("2d"), c = cw / 2;
      g.fillStyle = "#BCD0EC"; g.beginPath(); g.arc(c + 4, c + 6, c * .8, 0, 7); g.fill();
      const gr = g.createRadialGradient(c - c * .35, c - c * .4, c * .1, c, c, c * .82); gr.addColorStop(0, "#FFFFFF"); gr.addColorStop(.65, "#F3F7FF"); gr.addColorStop(1, "#D2E0F4");
      g.fillStyle = gr; g.beginPath(); g.arc(c, c, c * .78, 0, 7); g.fill();
      softInto(g0, t, 1.4, false);
    });
  }
  const puff = (ctx, x, y, rad) => ctx.drawImage(puffSprite(), x - rad * 1.28, y - rad * 1.28, rad * 2.56, rad * 2.56);

  /* ---------- per-world scenery: sky, sunlight, land, ridges, props and clouds ---------- */
  const SCENE = {
    space:     { sky:["#06031C", "#1C0C48", "#5A2F96"], sun:"#B48CFF", sunAt:[.12, .14], haze:"#6A48B8", warm:"#A8ECFF", shade:"#07041C", land:"moon",
                 ground:["#3C2F7A", "#2A2060"], ridges:[{ z:.016, h:700, col:"#3A2C7E", kind:"rock" }, { z:.03, h:380, col:"#2E2368", kind:"rock" }, { z:.05, h:160, col:"#251C58", kind:"rock" }],
                 props:[["rock", .6], ["crystal", .4]], tree:null, cloud:"#C98CFF", cloudShade:"#5B2FA0", nebula:true, bokeh:["#5CF2FF", "#FF5CD6", "#FFFFFF"], fore:"bokeh" },
    sky:       { sky:["#2B78E8", "#7CC0F8", "#EAF7FF"], sun:"#FFF6D8", sunAt:[.1, .1], haze:"#E4F3FF", warm:"#FFF4D6", shade:"#41609E", land:"clouds",
                 ground:["#F4F9FF", "#DCEBFB"], ridges:[{ z:.02, h:420, col:"#FFFFFF", kind:"cloud" }, { z:.04, h:220, col:"#F4F8FF", kind:"cloud" }],
                 props:[], isles:true, cloud:"#FFFFFF", cloudShade:"#B5CBEA", bokeh:["#FFFFFF", "#FFF1C4"], fore:"cloud" },
    river:     { sky:["#1C6A94", "#5DB6CC", "#F4E4C4"], sun:"#FFEBC2", sunAt:[.1, .12], haze:"#E9DAC4", warm:"#FFDDA6", shade:"#3A1C12", land:"fields",
                 ground:["#8FB96A", "#5E9A50"], fields:["#79B05A", "#93C162", "#C8A860", "#62A052", "#A9C46E", "#D2B676"], hedge:"#3F7235", water:"#3FB8C9", river:16,
                 ridges:[{ z:.016, h:620, col:"#C58B66", kind:"mesa" }, { z:.028, h:380, col:"#C0703F", kind:"mesa" }, { z:.05, h:170, col:"#A85A33", kind:"mesa" }],
                 props:[["pine", .75], ["bush", .25]], tree:["#5FA05A", "#3E7E45", "#24552F"], cloud:"#FFF8EE", cloudShade:"#D2BBA6", bokeh:["#FFF4D8", "#BFF6EE"], fore:"cloud" },
    hills:     { sky:["#4A2C8E", "#C772B6", "#FFD6BE"], sun:"#FFE3B0", sunAt:[.1, .3], haze:"#F7CADB", warm:"#FFD2BC", shade:"#3A2160", land:"fields",
                 ground:["#8ED36A", "#6CC055"], fields:["#FF9A9A", "#FFC685", "#FFE88A", "#A6E38A", "#8FD6FF", "#C4AEFF"], rainbow:true, hedge:"#5FA548",
                 ridges:[{ z:.016, h:520, col:"#B89BE6", kind:"round" }, { z:.028, h:330, col:"#E99CCB", kind:"round" }, { z:.05, h:170, col:"#86CF8E", kind:"round" }],
                 props:[["candy", .55], ["bush", .3], ["tower", .15]], tree:["#FFB6D5", "#FF7FB0", "#C9548A"], cloud:"#FFF4FA", cloudShade:"#E7AFCB", bokeh:["#FFE3F0", "#FFF4C8"], fore:"cloud" },
    treehouse: { sky:["#0F3826", "#3C8A52", "#DDEBA4"], sun:"#F6F2B0", sunAt:[.12, .1], haze:"#BCD58E", warm:"#F4F0A8", shade:"#0C180A", land:"canopy",
                 ground:["#2F6B34", "#1F4E27"], ridges:[{ z:.016, h:420, col:"#4F8A55", kind:"forest" }, { z:.03, h:260, col:"#3A7442", kind:"forest" }, { z:.05, h:140, col:"#2C5E35", kind:"forest" }],
                 props:[["bigtree", 1]], tree:["#5DAA4E", "#357A3A", "#1C4A24"], cloud:"#EEF6D8", cloudShade:"#A9C48C", mist:true, bokeh:["#F4F7B0", "#D8FF9A"], fore:"leaf" },
    pinwheel:  { sky:["#2A6FCB", "#69AEEC", "#DDF0FB"], sun:"#FFF3C8", sunAt:[.1, .12], haze:"#D4E8F4", warm:"#FFE2AE", shade:"#232A48", land:"fields",
                 ground:["#79B850", "#5BA348"], fields:["#7CBB4E", "#97C957", "#62A548", "#C4CE62", "#86BE52", "#D9C35C", "#A6D06C", "#5A9C4A"], hedge:"#3C7432", water:"#5AB2E0", river:6,
                 ridges:[{ z:.016, h:760, col:"#8EAFD0", kind:"mount" }, { z:.028, h:420, col:"#6F9F92", kind:"forest" }, { z:.05, h:200, col:"#55934F", kind:"forest" }],
                 props:[["tree", .55], ["pinwheel", .3], ["tower", .15]], tree:["#8ED062", "#5FA845", "#3B7A33"], cloud:"#FFFFFF", cloudShade:"#B9CBE3", bokeh:["#FFF6D8", "#FFFFFF"], fore:"blade" },
  };
  /* the wall material per world: castle stone, pastel stone, sandstone, cloud marble, moon rock, tree bark */
  const MAT = {
    pinwheel:  { kind:"block",  stones:["#A8A39A", "#9A958D", "#B5AFA4", "#8E8A84", "#A39E97", "#BDB7AC"], mortar:"#5F5A54", moss:["#5E8A2E", "#7BA83E", "#94BF4E"], vine:"ivy", seed:1 },
    hills:     { kind:"block",  stones:["#E8B4C8", "#F2CDB0", "#F3E3A8", "#BFE0B4", "#B4D4EC", "#D2C2EE"], mortar:"#8C7096", moss:["#6FB04A", "#8ACB5A", "#A6DB6A"], vine:"flower", seed:2 },
    river:     { kind:"sand",   stones:["#D99A62", "#C98550", "#E4AE78", "#BE7646", "#D5925C", "#E8BB86"], mortar:"#7C4629", moss:["#5E8F3E", "#79A84A", "#8FBF55"], vine:"fern", seed:3 },
    sky:       { kind:"marble", stones:["#F6F8FF", "#ECF1FD", "#E2EAFB", "#F1F5FF", "#E8EEFC"], mortar:"#A8BCE4", vein:"#B8C7EA", seed:4 },
    space:     { kind:"cobble", stones:["#5C4BA3", "#4E3F92", "#6858B2", "#43377F", "#574899"], mortar:"#241A52", seed:5 },
    treehouse: { kind:"bark",   stones:["#7C5030", "#6E4527", "#8A5C38", "#62401F", "#805432"], mortar:"#2A170A", moss:["#4E8A34", "#68A440", "#82BD4E"], vine:"ivy", seed:6 },
  };
  const PLAIN_MAT = { kind:"block", stones:["#9A9AA2", "#8C8C94", "#A6A6AE", "#93939B", "#B0B0B8"], mortar:"#5E5E66", seed:7 };
  const matFor = (c) => c.plain ? PLAIN_MAT : MAT[c.world] || MAT.space;
  const lightFor = (c) => c.plain ? { warm:"#FFFFFF", shade:"#1C1C24" } : SCENE[c.world] || SCENE.space;

  /* the tower is a cylinder: world x maps to an angle around it, so stones narrow toward the edges and
     the sun (up and to the left) lights the left side while the right side falls into shade */
  const TR = 42, TX0 = 8, TX1 = 92, TILE = 48;
  const thX = (th) => 50 + TR * Math.sin(th);
  const xTh = (x) => Math.asin(clamp((x - 50) / TR, -1, 1));
  const lightAt = (th) => (.4 + .68 * Math.max(0, Math.cos(th + .55))) * (.8 + .2 * Math.cos(th));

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

  /* ---------- the procedural far scene (fallback while the painted backdrop loads) ----------
     The horizon stays at eye level. The land is painted in "depth space" (rows by 1/distance) and
     stretched by the climber's height, so as the camera rises the fields drop away, shrink and fade into
     haze. Ridges, props and clouds sit at fixed depths, so they slide at different speeds (parallax). */
  const HZ = .44, E0 = 55, ZS = .16;
  function persp(V){ const Hy = Math.round(V.H * HZ); return { Hy, pk:(V.H - Hy) / E0, E:E0 + Math.max(0, V.cam + 8) * .9 }; }
  function skyCanvas(w, SC, W, H, Hy){
    const q = resQ(W, H);
    return bigC("sky|" + w + "|" + W + "|" + H, W * q, H * q, (g) => {
      g.scale(q, q);
      const gr = g.createLinearGradient(0, 0, 0, Hy); gr.addColorStop(0, SC.sky[0]); gr.addColorStop(.62, SC.sky[1]); gr.addColorStop(1, SC.sky[2]);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const sx = W * SC.sunAt[0], sy = H * SC.sunAt[1], R = Math.max(W, H), sun = RGB(SC.sun), r = rng(17 + w.length);
      if (w === "space"){
        for (let i = 0; i < 7; i++){ const nx = W * r(), ny = Hy * (.1 + r() * .8), nr = R * (.12 + r() * .22), col = RGB(["#B44CFF", "#FF5CD6", "#4C7BFF", "#5CF2FF"][i % 4]), ng = g.createRadialGradient(nx, ny, 0, nx, ny, nr); ng.addColorStop(0, css(col, .2)); ng.addColorStop(1, css(col, 0)); g.fillStyle = ng; g.fillRect(0, 0, W, H); }
        for (let i = 0; i < 260; i++){ g.fillStyle = css([255, 255, 255], .2 + r() * .6); const z = (r() * 1.3 + .4) * Math.min(W, H) / 500; g.fillRect(W * r(), Hy * r(), z, z); }
      }
      let rg = g.createRadialGradient(sx, sy, 0, sx, sy, R * .7); rg.addColorStop(0, css(sun, .6)); rg.addColorStop(.18, css(sun, .22)); rg.addColorStop(1, css(sun, 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H);
      if (w !== "space"){ const sr = Math.min(W, H) * (w === "hills" ? .06 : .035); rg = g.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.2); rg.addColorStop(0, "#FFFFFF"); rg.addColorStop(.42, "rgba(255,253,240,.95)"); rg.addColorStop(.5, css(sun, .5)); rg.addColorStop(1, css(sun, 0)); g.fillStyle = rg; g.beginPath(); g.arc(sx, sy, sr * 2.2, 0, 7); g.fill(); }
      if (w === "treehouse"){ g.fillStyle = "rgba(255,250,200,.07)"; for (let i = 0; i < 6; i++){ const x0 = W * (.02 + i * .17 + r() * .05), wd = W * (.03 + r() * .05); g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + wd, 0); g.lineTo(x0 + wd + H * .45, H); g.lineTo(x0 + H * .45 - wd * .5, H); g.closePath(); g.fill(); } }
      if (w !== "space" && w !== "treehouse") for (let i = 0; i < 7; i++){ g.fillStyle = css([255, 255, 255], .08 + r() * .12); g.beginPath(); g.ellipse(W * r(), Hy * (.08 + r() * .5), W * (.08 + r() * .14), H * (.006 + r() * .008), -.05 + r() * .1, 0, 7); g.fill(); }
      const hz = RGB(SC.sky[2]), hg = g.createLinearGradient(0, Hy - H * .2, 0, Hy + 2); hg.addColorStop(0, css(hz, 0)); hg.addColorStop(1, css(hz, .85)); g.fillStyle = hg; g.fillRect(0, Hy - H * .2, W, H * .2 + 2);
    });
  }
  /** rows of land from near (1 unit away) to far (420), each with its own seed; returned far first */
  function depthRows(seed, step){ const r = rng(seed), out = []; let d = 1; for (let i = 0; i < 600 && d < 420; i++){ const dd = step(d, r); out.push([d, d + dd, seed * 31 + i * 977, i]); d += dd; } return out.reverse(); }
  function landCanvas(w, SC, W, H, pk, z0, z1, h){
    const q = resQ(W, H);
    return softC("land|" + w + "|" + W + "|" + H + "|" + z0, W * q, h * q, Math.max(1, H / 450) * q, (g) => { g.scale(q, q); paintLand(g, W, h, SC, pk, z0, z1); });
  }
  function paintLand(g, cw, ch, SC, pk, z0, z1){
    const zy = (z) => (z - z0) / (z1 - z0) * ch, hz = RGB(SC.haze), fog = (c, z) => mix(c, hz, clamp(.85 - z * 6, 0, .8));
    const g0 = RGB(SC.ground[0]), g1 = RGB(SC.ground[1]), bg = g.createLinearGradient(0, 0, 0, ch);
    for (let i = 0; i <= 8; i++){ const z = lerp(z0, z1, i / 8); bg.addColorStop(i / 8, css(fog(mix(g0, g1, Math.min(1, z * 1.5)), z))); }
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    const inView = (dn, df) => zy(1 / dn) > -4 && zy(1 / df) < ch + 4;
    if (SC.land === "fields"){
      depthRows(11, (d, r) => d < 5 ? 2.5 + r() * 2 : 4 + r() * 6 + d * .09).forEach(([dn, df, sd, i]) => {
        if (!inView(dn, df)) return;
        const r = rng(sd), zn = 1 / dn, zf = 1 / df, yT = zy(zf), yB = zy(zn), hh = yB - yT + .8;
        let x = -r() * 150;
        while (x < cw){
          const fw = Math.max(3, (16 + r() * 32) * pk * zn), pal = SC.fields, base = RGB(SC.rainbow ? pal[(i + (r() < .25 ? 1 : 0)) % pal.length] : pal[Math.floor(r() * pal.length)]);
          const c = fog(mul(base, .9 + r() * .16), zn);
          g.fillStyle = css(c); g.fillRect(x, yT, fw + .8, hh);
          if (hh > 4 && r() < .5){ g.fillStyle = css(mul(c, .88), .55); const st = Math.max(1.5, hh / (5 + r() * 6)); for (let yy = yT + st; yy < yB; yy += st * 2) g.fillRect(x, yy, fw, st * .7); }
          x += fw;
        }
        const hc = fog(RGB(SC.hedge), zf), hr = 1.2 * pk * zf;
        if (hr > .35){
          g.fillStyle = css(hc); g.fillRect(0, yT - hr * .3, cw, Math.max(.8, hr * .5));
          if (hr > .8) for (let x2 = r() * hr * 4; x2 < cw; x2 += hr * (1.6 + r() * 6)){ g.fillStyle = css(mul(hc, .85 + r() * .35)); g.beginPath(); g.arc(x2, yT - hr * .5, hr * (.6 + r() * .7), 0, 7); g.fill(); }
        }
      });
      if (SC.river){   // a river winding away toward the horizon
        const L = [], Rt = [];
        for (let d = 1; d < 420; d += d < 20 ? .5 : 2){
          const z = 1 / d, y = zy(z); if (y > ch + 30) continue; if (y < -10) break;
          const cx = cw * (.5 + .3 * Math.sin(d * .028 + 1.9) + .1 * Math.sin(d * .09 + .4)), hw = SC.river * .5 * pk * z;
          L.push([cx - hw, y, hw]); Rt.push([cx + hw, y, hw]);
        }
        if (L.length > 1){
          const poly = (k) => { g.beginPath(); L.forEach(([x, y, hw], i) => i ? g.lineTo(x - hw * k, y) : g.moveTo(x - hw * k, y)); for (let i = Rt.length - 1; i >= 0; i--) g.lineTo(Rt[i][0] + Rt[i][2] * k, Rt[i][1]); g.closePath(); };
          g.fillStyle = css(fog(mul(RGB(SC.hedge), .9), .3), .8); poly(.45); g.fill();
          const wg = g.createLinearGradient(0, 0, 0, ch), wc = RGB(SC.water); wg.addColorStop(0, css(fog(mix(wc, [255, 255, 255], .4), z0))); wg.addColorStop(1, css(fog(wc, z1))); g.fillStyle = wg; poly(0); g.fill();
          g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1; for (let i = 3; i < L.length; i += 7){ const [x, y, hw] = L[i]; g.beginPath(); g.moveTo(x + hw * .5, y); g.lineTo(x + hw * 1.2, y); g.stroke(); }
        }
      }
    } else if (SC.land === "clouds" || SC.land === "canopy"){
      const sea = SC.land === "clouds", greens = SC.tree && SC.tree.map(RGB), shd = RGB(SC.cloudShade);
      depthRows(12, (d) => 1.2 + d * .16).forEach(([dn, , sd]) => {
        const z = 1 / dn, y = zy(z); if (y < -30 || y > ch + 30) return;
        const r = rng(sd), rad0 = (sea ? 3.5 : 2.4) * pk * z; if (rad0 < .7) return;
        for (let x = -r() * rad0 * 2; x < cw + rad0; x += rad0 * (.9 + r() * .9)){
          const rd = rad0 * (.7 + r() * .7), yy = y + (r() - .5) * rad0 * .5;
          if (sea){ g.fillStyle = css(fog(shd, z)); g.beginPath(); g.arc(x + rd * .12, yy + rd * .28, rd, 0, 7); g.fill(); g.fillStyle = css(fog([255, 255, 255], z)); g.beginPath(); g.arc(x, yy, rd * .9, 0, 7); g.fill(); }
          else { const c = greens[1 + Math.floor(r() * 2)]; g.fillStyle = css(fog(mul(c, .7), z)); g.beginPath(); g.arc(x + rd * .15, yy + rd * .2, rd, 0, 7); g.fill(); g.fillStyle = css(fog(mul(c, .95 + r() * .2), z)); g.beginPath(); g.arc(x, yy, rd * .85, 0, 7); g.fill(); g.fillStyle = css(fog(greens[0], z), .7); g.beginPath(); g.arc(x - rd * .3, yy - rd * .3, rd * .35, 0, 7); g.fill(); }
        }
      });
    } else if (SC.land === "moon"){
      depthRows(13, (d) => 2 + d * .2).forEach(([dn, , sd]) => {
        const z = 1 / dn, y = zy(z); if (y < -30 || y > ch + 30) return;
        const r = rng(sd), n = Math.round(cw / Math.max(20, 30 * pk * z));
        for (let i = 0; i < n; i++){
          if (r() > .45) continue; const x = r() * cw, rx = (1.5 + r() * 5) * pk * z, ry = rx * .32; if (rx < .8) continue;
          g.fillStyle = css(fog([20, 12, 60], z), .55); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
          g.strokeStyle = css(fog([190, 170, 255], z), .45); g.lineWidth = Math.max(.6, ry * .25); g.beginPath(); g.ellipse(x, y, rx, ry, 0, .1, Math.PI - .1); g.stroke();
        }
      });
    }
  }
  /** a distant ridge (mountains, mesas, rainbow hills, cloud banks, forest), lit on its sunny slopes, hazy and soft */
  function ridgeCanvas(w, SC, rd, idx, W, H, pk){
    const q = resQ(W, H), hp = Math.max(4, Math.round(pk * rd.h * rd.z));
    return softC("ridge|" + w + "|" + idx + "|" + W + "|" + hp, W * q, (hp + 2) * q, Math.max(.8, H / 700) * q, (g) => {
      g.scale(q, q);
      const cw = W, ch = hp + 2, sd = idx * 2.3 + 1, col = RGB(rd.col), hz = RGB(SC.haze), wm = RGB(SC.warm), sh = RGB(SC.shade), fogA = clamp(.62 - rd.z * 9, .08, .62);
      const f = (x) => { const u = x / cw * 6.283; let v;
        if (rd.kind === "mesa") v = Math.min(.82, .45 + .5 * Math.sin(u * 1.3 + sd) + .2 * Math.sin(u * 3.1 + sd * 2));
        else if (rd.kind === "round" || rd.kind === "cloud") v = .55 + .3 * Math.sin(u * 1.6 + sd) + .15 * Math.sin(u * 3.7 + sd * 1.7);
        else if (rd.kind === "rock") v = .5 + .28 * Math.sin(u * 1.4 + sd) + .14 * Math.abs(Math.sin(u * 5.3 + sd)) + .06 * Math.sin(u * 17 + sd);
        else v = .5 + .3 * Math.sin(u * 1.2 + sd) + .13 * Math.sin(u * 3.3 + sd * 1.9) + .05 * Math.sin(u * 9.1 + sd);
        return clamp(v, .08, 1); };
      for (let x = 0; x < cw; x += 2){
        const fx = f(x), y = ch * (1 - fx), sl = (f(x + 3) - f(x - 3)) * ch / 6;   // rising to the right = facing the sun
        const c = sl > 0 ? mix(col, wm, Math.min(.35, sl * .25)) : mix(col, sh, Math.min(.3, -sl * .2));
        g.fillStyle = css(c); g.fillRect(x, y, 2.5, ch - y);
        if (rd.kind === "mount" && fx > .72){ g.fillStyle = css(mix(c, [255, 255, 255], .45)); g.fillRect(x, y, 2.5, (fx - .72) * ch * .7); }
      }
      const r = rng(70 + idx), tr = Math.max(1, pk * rd.z * 3);
      if (rd.kind === "forest" || rd.kind === "cloud" || rd.kind === "round"){
        for (let x = 0; x < cw; x += tr * (rd.kind === "forest" ? 1.1 : 2.4)){
          const y = ch * (1 - f(x)), rad = tr * (rd.kind === "forest" ? .8 + r() * .5 : 1.6 + r());
          g.fillStyle = css(rd.kind === "cloud" ? mix(col, [255, 255, 255], .3) : mul(col, .85 + r() * .3)); g.beginPath(); g.arc(x, y + rad * .4, rad, 0, 7); g.fill();
        }
      }
      if (rd.kind === "forest") for (let i = 0; i < cw * ch / (tr * tr * 6); i++){ const x = r() * cw, top = ch * (1 - f(x)), y = top + r() * (ch - top); g.fillStyle = css(mul(col, r() < .5 ? .78 : 1.15), .7); g.beginPath(); g.arc(x, y, tr * (.5 + r() * .5), 0, 7); g.fill(); }
      if (rd.kind === "mesa"){ g.globalCompositeOperation = "source-atop"; for (let k = 1; k < 6; k++){ g.fillStyle = css(mul(col, k % 2 ? .85 : 1.12), .5); g.fillRect(0, ch * (.18 + k * .13), cw, Math.max(1, ch * .03)); } g.globalCompositeOperation = "source-over"; }
      g.globalCompositeOperation = "source-atop";
      const hg = g.createLinearGradient(0, 0, 0, ch); hg.addColorStop(0, css(hz, fogA * .7)); hg.addColorStop(1, css(hz, Math.min(.9, fogA * 1.4 + .15))); g.fillStyle = hg; g.fillRect(0, 0, cw, ch);
      g.globalCompositeOperation = "source-over";
    });
  }
  /* upright props on the land far below, painted once at a reference size (and softened) */
  const PROP_H = { tree:9, pine:12, tower:30, bush:4, candy:9, rock:4, crystal:6, bigtree:18 };
  const PROP_AR = { tree:.85, pine:.55, tower:.45, bush:1.6, candy:.8, rock:1.4, crystal:.8, bigtree:1.25, island:1.7 };
  function propSprite(w, SC, kind, v){
    const RH = 96, cw = Math.ceil(RH * (PROP_AR[kind] || 1));
    return sprC("prop|" + w + "|" + kind + "|" + v, cw, RH, (g, cw2, ch) => { const t = mkCanvas(cw2, ch); paintProp(t.getContext("2d"), cw2, ch, kind, v, SC, w); softInto(g, t, 1.4, false); });
  }
  function paintProp(g, cw, ch, kind, v, SC, w){
    const T = (SC.tree || ["#8ED062", "#5FA845", "#3B7A33"]).map(RGB), r = rng(500 + v * 13 + kind.length * 7);
    const blob = (x, y, rad, c) => { const gr = g.createRadialGradient(x - rad * .4, y - rad * .45, rad * .1, x, y, rad); gr.addColorStop(0, css(mix(c, [255, 255, 230], .25))); gr.addColorStop(.6, css(c)); gr.addColorStop(1, css(mul(c, .62))); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); };
    if (kind === "tree" || kind === "candy"){
      g.fillStyle = kind === "candy" ? "#F4E6EE" : "#6B4A2E"; g.fillRect(cw * .44, ch * .55, cw * .12, ch * .45);
      const c = kind === "candy" ? T[v % T.length] : mul(T[1], .9 + v * .08);
      [[.5, .3, .3], [.3, .48, .24], [.7, .48, .24], [.5, .52, .28]].forEach(([x, y, rad]) => blob(cw * x, ch * y, ch * rad, c));
    } else if (kind === "pine"){
      g.fillStyle = "#5A3E26"; g.fillRect(cw * .44, ch * .8, cw * .12, ch * .2);
      for (let i = 0; i < 3; i++){ const top = ch * (.02 + i * .22), bot = ch * (.42 + i * .2), hw = cw * (.3 + i * .1), gr = g.createLinearGradient(cw / 2 - hw, 0, cw / 2 + hw, 0); gr.addColorStop(0, css(T[0])); gr.addColorStop(.5, css(T[1])); gr.addColorStop(1, css(T[2])); g.fillStyle = gr; g.beginPath(); g.moveTo(cw / 2, top); g.lineTo(cw / 2 + hw, bot); g.lineTo(cw / 2 - hw, bot); g.closePath(); g.fill(); }
    } else if (kind === "bush"){
      [[.25, .7, .26], [.5, .58, .34], [.75, .7, .26]].forEach(([x, y, rad]) => blob(cw * x, ch * y, ch * rad, T[1])); g.clearRect(0, ch * .96, cw, ch);
    } else if (kind === "bigtree"){
      for (let i = 0; i < 9; i++) blob(cw * (.18 + r() * .64), ch * (.25 + r() * .5), ch * (.16 + r() * .14), mul(T[1], .85 + r() * .3));
    } else if (kind === "tower"){
      const roof = (w === "hills" ? ["#FF7FB0", "#B48CFF", "#7FD3FF"] : ["#C8473A", "#3E6FB8", "#8A5CC8"])[v % 3], x0 = cw * .16, x1 = cw * .84, top = ch * .34;
      const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, "#EFEBE2"); gr.addColorStop(.4, "#CFC9BD"); gr.addColorStop(1, "#7E786F");
      g.fillStyle = gr; g.fillRect(x0, top, x1 - x0, ch - top);
      g.fillStyle = "rgba(0,0,0,.12)"; for (let y = top + ch * .06; y < ch; y += ch * .06) g.fillRect(x0, y, x1 - x0, 1);
      g.fillStyle = "#3A3240"; rr(g, cw * .44, ch * .5, cw * .12, ch * .1, cw * .06); g.fill();
      if (v === 0){ g.fillStyle = gr; for (let i = 0; i < 4; i++) g.fillRect(x0 + i * (x1 - x0) / 3.5, top - ch * .06, (x1 - x0) / 7, ch * .06 + 1); g.fillRect(x0 - cw * .04, top - ch * .01, x1 - x0 + cw * .08, ch * .04); }
      else { const rg = g.createLinearGradient(x0, 0, x1, 0); rg.addColorStop(0, css(mix(RGB(roof), [255, 255, 255], .3))); rg.addColorStop(1, css(mul(RGB(roof), .6))); g.fillStyle = rg; g.beginPath(); g.moveTo(cw / 2, ch * .02); g.lineTo(x1 + cw * .06, top); g.lineTo(x0 - cw * .06, top); g.closePath(); g.fill(); }
    } else if (kind === "rock"){
      const gr = g.createRadialGradient(cw * .38, ch * .45, ch * .05, cw * .5, ch * .7, ch * .6); gr.addColorStop(0, "#8C7AE0"); gr.addColorStop(.6, "#4E3F96"); gr.addColorStop(1, "#231A55");
      g.fillStyle = gr; g.beginPath(); g.moveTo(cw * .05, ch); g.quadraticCurveTo(cw * .1, ch * .4, cw * .45, ch * .3); g.quadraticCurveTo(cw * .9, ch * .32, cw * .95, ch); g.closePath(); g.fill();
    } else if (kind === "crystal"){
      crystal(g, cw * .3, ch * .85, ch * .3, "#FF5CD6"); crystal(g, cw * .68, ch * .88, ch * .26, "#7DFFEA"); crystal(g, cw * .5, ch * .8, ch * .42, "#5CF2FF");
    } else if (kind === "island"){
      const gr = g.createLinearGradient(0, ch * .35, 0, ch); gr.addColorStop(0, "#B98A5E"); gr.addColorStop(1, "#6E4A2E");
      g.fillStyle = gr; g.beginPath(); g.moveTo(cw * .06, ch * .45); g.quadraticCurveTo(cw * .3, ch * .8, cw * .52, ch * .98); g.quadraticCurveTo(cw * .72, ch * .75, cw * .94, ch * .45); g.closePath(); g.fill();
      g.fillStyle = "#7BC95A"; g.beginPath(); g.ellipse(cw * .5, ch * .45, cw * .45, ch * .1, 0, 0, 7); g.fill();
      g.fillStyle = "#A6E07A"; g.beginPath(); g.ellipse(cw * .44, ch * .42, cw * .3, ch * .05, 0, 0, 7); g.fill();
      g.fillStyle = "#6B4A2E"; g.fillRect(cw * .66, ch * .2, cw * .03, ch * .22); blob(cw * .675, ch * .2, ch * .13, [95, 168, 69]);
    }
  }
  /** a puffy cloud (or a nebula wisp in space), lit from above, slightly soft (mid depth) */
  function cloudSprite(w, SC, v){
    return sprC("cloud|" + w + "|" + v, 320, 150, (g0, cw, ch) => {
      const t = mkCanvas(cw, ch), g = t.getContext("2d"), r = rng(300 + v * 41), n = 6 + Math.floor(r() * 3), P = [];
      for (let i = 0; i < n; i++){ const u = (i + .5) / n, rad = (30 + r() * 26) * (1 - Math.abs(u - .5) * 1.1); P.push([28 + u * 264, 122 - rad * (.5 + r() * .35), rad]); }
      if (SC.nebula){ P.forEach(([x, y, rad], i) => { const c = RGB(i % 2 ? SC.cloud : SC.cloudShade), gr = g.createRadialGradient(x, y, 0, x, y, rad * 1.6); gr.addColorStop(0, css(c, .3)); gr.addColorStop(1, css(c, 0)); g.fillStyle = gr; g.fillRect(0, 0, cw, ch); }); g0.drawImage(t, 0, 0); return; }
      const shd = RGB(SC.cloudShade), cl = RGB(SC.cloud);
      g.fillStyle = css(shd); P.forEach(([x, y, rad]) => { g.beginPath(); g.arc(x + 3, y + rad * .16, rad, 0, 7); g.fill(); });
      const gr = g.createLinearGradient(0, 30, 0, 128); gr.addColorStop(0, "#FFFFFF"); gr.addColorStop(.55, css(cl)); gr.addColorStop(1, css(mix(cl, shd, .55)));
      g.fillStyle = gr; P.forEach(([x, y, rad]) => { g.beginPath(); g.arc(x - 2, y - rad * .06, rad * .93, 0, 7); g.fill(); });
      P.forEach(([x, y, rad]) => { const hg = g.createRadialGradient(x - rad * .3, y - rad * .4, 0, x - rad * .3, y - rad * .4, rad * .6); hg.addColorStop(0, "rgba(255,255,255,.6)"); hg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = hg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); });
      g.clearRect(0, 126, cw, ch);
      softInto(g0, t, 2.2, false);
    });
  }
  const ITEMS = new Map();
  /** everything upright in the far scene (ridges, props, clouds), sorted far to near */
  function sceneItems(w, SC, W, pk){
    const key = w + "|" + W + "|" + Math.round(pk * 100); let out = ITEMS.get(key); if (out) return out;
    if (ITEMS.size > 8) ITEMS.clear();
    out = []; const r = rng(4242 + w.length * 97 + w.charCodeAt(0));
    SC.ridges.forEach((rd, i) => out.push({ z:rd.z, type:"ridge", i }));
    if (SC.props.length) [.04, .055, .075, .1, .14, .2, .28, .4, .56, .8].forEach((z) => {
      const n = clamp(Math.round(W / (pk * z * 24)), 2, 18);
      for (let i = 0; i < n; i++){
        let q = r(), kind = SC.props[0][0]; for (const [k, p] of SC.props){ if (q < p){ kind = k; break; } q -= p; }
        if (kind === "tower" && z > .12) kind = SC.props[0][0];
        out.push({ z, type:"prop", kind, x:(i + .15 + r() * .7) / n, h:(PROP_H[kind] || 8) * (.8 + r() * .45), v:Math.floor(r() * 3), ph:r() * 6 });
      }
    });
    [.045, .08, .14, .24, .42].forEach((z) => { for (let a = 20 + r() * 60; a < 900; a += 70 + r() * 70) out.push({ z, type:SC.isles && r() < .3 ? "isle" : "cloud", alt:a, x:r(), wu:55 + r() * 70, v:Math.floor(r() * 3), sp:.5 + r() * .7 }); });
    out.sort((a, b) => a.z - b.z); ITEMS.set(key, out); return out;
  }
  function haze(ctx, V, SC, Hy, E){
    const hz = RGB(SC.haze), a = clamp((E - 60) / 520, 0, .4), y0 = Hy - V.H * .02, g = ctx.createLinearGradient(0, y0, 0, V.H);
    g.addColorStop(0, css(hz, .6)); g.addColorStop(.12, css(hz, .18 + a * .5)); g.addColorStop(1, css(hz, a * .8));
    ctx.fillStyle = g; ctx.fillRect(0, y0, V.W, V.H - y0);
  }

  /* ---------- background: painted backdrop (or the procedural scene), mid clouds and world extras ---------- */
  function drawBack(ctx, V, S){
    const { W, H, s } = V, w = S.c.world, tm = S.tm;
    if (S.c.plain){ K.paintSky(ctx, W, H, S.c, tm * 1000); return; }
    const SC = SCENE[w] || SCENE.space, { Hy, pk, E } = persp(V), bg = backImg(w);
    const fade = bg.ok ? clamp((performance.now() - bg.t) / 700, 0, 1) : 0;
    const wallL = V.sx(WALL_L + 2), wallR = V.sx(WALL_R - 2), wallTop = V.sy(S.top + 6);
    const hidden = (x0, x1, yTop) => x0 > wallL && x1 < wallR && yTop > wallTop;   // behind the tower: skip it
    ctx.save();
    if (fade < 1){
      ctx.drawImage(skyCanvas(w, SC, W, H, Hy), 0, 0, W, H);
      if (w === "space"){ for (let i = 0; i < 36; i++){ const a = .25 + .7 * Math.sin(tm * 1.3 + i * 2.1) ** 2, z = (1 + hash(i, 63)) * Math.min(W, H) / 420; ctx.fillStyle = "rgba(255,255,255," + a.toFixed(2) + ")"; ctx.fillRect(W * hash(i, 61), Hy * hash(i, 62), z, z); } }
      if (w === "space") layer(V, .12, 80, (k, y) => {
        const x = W * (.1 + .8 * hash(k, 1)), r = s * (4 + 5 * hash(k, 2)), col = ["#FF8FD8", "#FFD23F", "#7DFFEA", "#B48CFF"][Math.floor(hash(k, 3) * 4)];
        const g = ctx.createRadialGradient(x - r * .4, y - r * .4, r * .1, x, y, r); g.addColorStop(0, "#fff"); g.addColorStop(.25, col); g.addColorStop(1, "#2A0E5C");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        if (hash(k, 4) < .6){ ctx.strokeStyle = K.hexA(col, .7); ctx.lineWidth = s * .5; ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * .45, -.3, 0, 7); ctx.stroke(); }
      });
      if (w === "hills"){ const cy = H - (-10 - V.cam * .06) * s; ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CF2FF", "#B48CFF"].forEach((col, i) => { ctx.strokeStyle = K.hexA(col, .28); ctx.lineWidth = s * 2.2; ctx.beginPath(); ctx.arc(W * .5, cy, s * (70 - i * 2.2), Math.PI, 0); ctx.stroke(); }); }
      // the land far below: painted in depth space, stretched by the eye height (pre-blurred: far = soft)
      const far = landCanvas(w, SC, W, H, pk, 0, ZS, Math.round(H * .5)), yF = Hy + pk * E * ZS;
      ctx.drawImage(far, 0, Hy, W, yF - Hy);
      if (yF < H){
        const near = landCanvas(w, SC, W, H, pk, ZS, 1, Math.round(H * .9)), dh = pk * E * (1 - ZS), vis = Math.min(dh, H - yF + 2);
        ctx.drawImage(near, 0, 0, near.width, near.height * vis / dh, 0, yF, W, vis);
      }
    }
    if (fade > 0){   // the painted backdrop: slides from the land (bottom) to open sky as he climbs the wall
      const bc = backCanvas(w, bg, W, H), dh = bc.height * (W / bc.width) >= H ? bc.height * (W / bc.width) : H, dw = dh * bc.width / bc.height;
      const p = clamp((V.cam + 8) / Math.max(20, S.top + 24 - V.vh), 0, 1), top = -(dh - H) * (1 - p);
      ctx.globalAlpha = fade; ctx.drawImage(bc, (W - dw) / 2, top, dw, dh); ctx.globalAlpha = 1;
    }
    let hazed = fade >= 1;
    for (const it of sceneItems(w, SC, W, pk)){
      if (it.type === "ridge" || it.type === "prop"){ if (fade >= 1) continue; ctx.globalAlpha = 1 - fade; }
      else if (fade > 0 && it.z < .14) continue;   // with a painted backdrop only the mid and near clouds stay
      if (!hazed && it.z > .2){ ctx.globalAlpha = 1 - fade; haze(ctx, V, SC, Hy, E); hazed = true; }
      if (it.type === "ridge"){
        const rd = SC.ridges[it.i], c = ridgeCanvas(w, SC, rd, it.i, W, H, pk), hp = Math.max(4, Math.round(pk * rd.h * rd.z)), base = Hy + pk * E * rd.z;
        if (base - hp < H) ctx.drawImage(c, 0, Math.round(base - hp - 1), W, hp + 2);
      } else if (it.type === "prop"){
        const base = Hy + pk * E * it.z, hp = pk * it.h * it.z; if (hp < 1.5 || base - hp > H || base < 0) continue;
        const x = it.x * W, wp = hp * (PROP_AR[it.kind] || 1); if (hidden(x - wp / 2, x + wp / 2, base - hp)) continue;
        ctx.globalAlpha *= clamp(.45 + it.z * 3.5, .45, 1);
        if (it.kind === "pinwheel"){ ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = Math.max(1, hp * .05); ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, base - hp * .8); ctx.stroke(); if (hp > 6) pinwheel(ctx, x, base - hp * .8, hp * .22, tm * 1.6 + it.ph); }
        else ctx.drawImage(propSprite(w, SC, it.kind, it.v), x - wp / 2, base - hp, wp, hp);
      } else {
        const wp = pk * it.wu * it.z, hp = wp * (it.type === "isle" ? .6 : .47), y = Hy + pk * (E - it.alt) * it.z;
        if (y < 0 || y - hp > H) continue;
        const span = W + wp, x = ((it.x * span + tm * it.sp * pk * it.z * 4) % span) - wp / 2;
        if (hidden(x - wp / 2, x + wp / 2, y - hp)) continue;
        ctx.globalAlpha = SC.mist ? .5 : .92;
        ctx.drawImage(it.type === "isle" ? propSprite(w, SC, "island", it.v) : cloudSprite(w, SC, it.v), x - wp / 2, y - hp, wp, hp);
      }
      ctx.globalAlpha = 1;
    }
    if (!hazed){ ctx.globalAlpha = 1 - fade; haze(ctx, V, SC, Hy, E); ctx.globalAlpha = 1; }
    // world extras on top of the far scene
    if (w === "sky"){
      layer(V, .5, 26, (k, y) => {   // balloons drifting up slowly
        const x = W * (.04 + .92 * hash(k, 2)), by = y - ((tm * 3 + k * 7) % 26) * s * .3, col = ["#FF7AB6", "#FFD23F", "#5CF2FF", "#9B7BFF"][Math.floor(hash(k, 3) * 4)];
        if (hidden(x - s * 2, x + s * 2, by - s * 2)) return;
        ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = s * .15; ctx.beginPath(); ctx.moveTo(x, by + s * 2.2); ctx.lineTo(x + Math.sin(tm + k) * s * .5, by + s * 5); ctx.stroke();
        const g = ctx.createRadialGradient(x - s * .6, by - s * .8, s * .2, x, by, s * 2.2); g.addColorStop(0, css(mix(RGB(col), [255, 255, 255], .5))); g.addColorStop(.5, col); g.addColorStop(1, css(mul(RGB(col), .7)));
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, by, s * 1.7, s * 2.1, 0, 0, 7); ctx.fill();
      });
    } else if (w === "treehouse"){
      [[.06, .35, "#1C3A22"], [.94, .3, "#163420"], [.2, .18, "#1F4428"]].forEach(([fx, par, col]) => {
        const x = W * fx, g = ctx.createLinearGradient(x - s * 3, 0, x + s * 3, 0); g.addColorStop(0, "#4A6A3A"); g.addColorStop(.35, col); g.addColorStop(1, "#07140B");
        ctx.fillStyle = g; ctx.fillRect(x - s * 3, 0, s * 6, H);
        ctx.fillStyle = "rgba(0,0,0,.22)"; layer(V, par, 3, (k, y) => { ctx.fillRect(x - s * 3 + s * 6 * hash(k, 71), y, s * .25, s * (1.5 + 2 * hash(k, 72))); });
        layer(V, par, 24, (k, y) => { const lx = x + (hash(k, fx * 9) - .5) * s * 10; ctx.drawImage(leafClump(0), lx - s * 7, y - s * 4.5, s * 14, s * 9.8); });
      });
      layer(V, .6, 9, (k, y) => { const x = W * hash(k, 3) + Math.sin(tm + k) * s; ctx.fillStyle = "rgba(220,255,140," + (.3 + .4 * Math.sin(tm * 2 + k) ** 2).toFixed(2) + ")"; ctx.beginPath(); ctx.arc(x, y, s * .35, 0, 7); ctx.fill(); });
    }
    ctx.restore();
  }
  function pinwheel(ctx, x, y, r, a){
    const cols = ["#FF5C8A", "#FFF35C", "#5CF2FF", "#9B7BFF"];
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    for (let i = 0; i < 4; i++){ ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, -r * .2); ctx.quadraticCurveTo(r * .9, r * .8, 0, 0); ctx.fill(); ctx.rotate(Math.PI / 2); }
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * .16, 0, 7); ctx.fill(); ctx.restore();
  }

  /* ---------- depth of field: big, soft, out-of-focus things passing in front at the edges ----------
     Pre-blurred sprites (clouds, leaves, a pinwheel blade) and bokeh dots on a layer that moves faster
     than the wall, so they rush past as the camera rises. They stay at the screen edges, off the holds. */
  function foreSprite(w, SC, kind, v){
    const S0 = 220;
    return sprC("fore|" + w + "|" + kind + "|" + v, S0, S0, (g0, cw, ch) => {
      const t = mkCanvas(cw, ch), g = t.getContext("2d"), r = rng(900 + v * 31), c = cw / 2;
      if (kind === "bokeh"){   // a soft disc with a faint brighter rim
        const col = RGB(SC.bokeh[Math.abs(v) % SC.bokeh.length]), gr = g.createRadialGradient(c, c, 0, c, c, cw * .42); gr.addColorStop(0, css(col, .32)); gr.addColorStop(.8, css(col, .42)); gr.addColorStop(.92, css(col, .55)); gr.addColorStop(1, css(col, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(c, c, cw * .42, 0, 7); g.fill(); g0.drawImage(t, 0, 0); return;
      }
      if (kind === "cloud") g.drawImage(cloudSprite(w, SC, v), 0, cw * .25, cw, cw * .47);
      else if (kind === "leaf"){ for (let i = 0; i < 7; i++){ const a = r() * 6.3, x = c + Math.cos(a) * cw * .2, y = c + Math.sin(a) * cw * .2; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = css(mul(RGB(SC.tree[1]), .6 + r() * .5)); g.beginPath(); g.ellipse(0, 0, cw * .2, cw * .09, 0, 0, 7); g.fill(); g.restore(); } }
      else if (kind === "blade") pinwheel(g, c, c, cw * .4, v * 1.3);
      softInto(g0, t, kind === "cloud" ? 9 : 12, false);
    });
  }
  function drawFore(ctx, V, S){
    if (S.c.plain) return;
    const { W, s } = V, w = S.c.world, SC = SCENE[w] || SCENE.space, edge = Math.max(0, V.ox) + 11 * s;   // stay left of x = 11 and right of x = 89
    ctx.save();
    layer(V, 1.7, 46, (k, y) => {   // big blurred shapes
      if (hash(k, 81) > .55) return;
      const side = hash(k, 82) < .5 ? 0 : 1, kind = SC.fore === "bokeh" ? "bokeh" : SC.fore, sz = s * (kind === "cloud" ? 22 : 15) * (.8 + .4 * hash(k, 83));
      const cx = side ? W - edge * (.2 + .3 * hash(k, 84)) : edge * (.2 + .3 * hash(k, 84));
      ctx.globalAlpha = kind === "cloud" ? .6 : kind === "bokeh" ? .4 : .5;
      ctx.drawImage(foreSprite(w, SC, kind, k & 3), Math.min(cx - sz / 2, side ? W : edge - sz), y - sz / 2, sz, sz);
    });
    layer(V, 1.45, 13, (k, y) => {   // bokeh light dots
      if (hash(k, 85) > .6) return;
      const side = hash(k, 86) < .5 ? 0 : 1, sz = s * (2.5 + 4 * hash(k, 87)), cx = side ? W - edge * hash(k, 88) * .8 : edge * hash(k, 88) * .8;
      ctx.globalAlpha = .38; ctx.drawImage(foreSprite(w, SC, "bokeh", k & 3), cx - sz / 2, y - sz / 2, sz, sz);
    });
    ctx.restore();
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
      ctx.fillStyle = "#EAF2FC"; ctx.fillRect(0, y0 + s * 4, W, H);
      for (let i = 0; i < 14; i++) puff(ctx, W * i / 13, y0 + s * (2 + (i % 3)), s * (5 + (i % 2) * 2));
    } else if (w === "space"){
      const g = ctx.createLinearGradient(0, y0, 0, H); g.addColorStop(0, "#4A3A96"); g.addColorStop(1, "#16104A"); ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += s * 4) ctx.lineTo(x, y0 + s * (1 + Math.sin(x / s * .3) * 1.2)); ctx.lineTo(W, H); ctx.fill();
      for (let i = 0; i < 9; i++){ const x = W * hash(i, 9); crystal(ctx, x, y0 + s * 1.2, s * (1.5 + hash(i, 8) * 2), i % 2 ? "#5CF2FF" : "#FF5CD6"); }
    } else {
      const col = RGB({ hills:"#7BD15C", treehouse:"#2E6B2F", pinwheel:"#5CC46B" }[w] || th.ground), g = ctx.createLinearGradient(0, y0, 0, H);
      g.addColorStop(0, css(mix(col, [255, 255, 220], .18))); g.addColorStop(1, css(mul(col, .72))); ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);
      ctx.fillStyle = "rgba(0,0,0,.08)"; for (let i = 0; i < 40; i++) ctx.fillRect(W * hash(i, 14), y0 + s * (1 + hash(i, 15) * 7), s * (1 + hash(i, 16) * 3), s * .25);
      for (let i = 0; i < 26; i++){
        const x = W * hash(i, 4), yy = y0 + s * (1.5 + hash(i, 5) * 5);
        if (w === "treehouse"){ ctx.fillStyle = "#E8DCC8"; ctx.fillRect(x - s * .2, yy - s * .9, s * .4, s * .9); ctx.fillStyle = i % 2 ? "#FF6B6B" : "#FFB347"; ctx.beginPath(); ctx.arc(x, yy - s * .9, s * .8, Math.PI, 0); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.arc(x - s * .3, yy - s * 1.2, s * .15, 0, 7); ctx.fill(); }
        else { ctx.fillStyle = ["#FF6B6B", "#FFE45C", "#5CF2FF", "#FF8FD8", "#B48CFF"][i % 5]; ctx.beginPath(); ctx.arc(x, yy, s * .45, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); ctx.arc(x - s * .12, yy - s * .12, s * .15, 0, 7); ctx.fill(); }
      }
      if (w === "pinwheel") for (let i = 0; i < 4; i++){ const x = W * (.07 + i * .29), yy = y0 + s * 2; ctx.strokeStyle = "#fff"; ctx.lineWidth = s * .35; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x, yy - s * 6); ctx.stroke(); pinwheel(ctx, x, yy - s * 6, s * 2.2, tm * 2 + i); }
    }
    // the tower's soft shadow on the ground (the sun is to the left)
    const gx = V.sx(WALL_R + 4), sg = ctx.createRadialGradient(gx, y0 + s, 0, gx, y0 + s, s * 14);
    sg.addColorStop(0, "rgba(0,0,0,.25)"); sg.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = sg; ctx.fillRect(gx - s * 14, y0 - s * 2, s * 28, s * 6);
    ctx.restore();
  }
  function crystal(ctx, x, y, r, col){
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x + r * .6, y - r * .3); ctx.lineTo(x + r * .4, y + r * .5); ctx.lineTo(x - r * .4, y + r * .5); ctx.lineTo(x - r * .6, y - r * .3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(20,10,60,.3)"; ctx.beginPath(); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x + r * .6, y - r * .3); ctx.lineTo(x + r * .4, y + r * .5); ctx.lineTo(x, y + r * .5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x + r * .2, y - r * .2); ctx.lineTo(x - r * .3, y - r * .3); ctx.closePath(); ctx.fill();
  }

  /* ---------- the climbing wall: stone tiles painted once, blitted, lit like a round tower ---------- */
  const edgeOff = (y, side) => 2 * Math.sin(y * .13 + side * 3) + 1.2 * Math.sin(y * .41 + side * 1.7);
  /** stone towers have near-straight sides; moon rock and the tree trunk keep their rough outline */
  const edgeX = (S, y, side) => edgeOff(y, side) * (!S.c.plain && (S.c.world === "space" || S.c.world === "treehouse") ? 1 : .12);
  function wallPath(ctx, V, S, y0, y1){
    ctx.beginPath();
    for (let y = y0; y < y1; y += 2) ctx.lineTo(V.sx(WALL_L + edgeX(S, y, 0)), V.sy(y));
    ctx.lineTo(V.sx(WALL_L + edgeX(S, y1, 0)), V.sy(y1)); ctx.lineTo(V.sx(WALL_R - edgeX(S, y1, 1)), V.sy(y1));
    for (let y = Math.floor(y1 / 2) * 2; y >= y0; y -= 2) ctx.lineTo(V.sx(WALL_R - edgeX(S, y, 1)), V.sy(y));
    ctx.closePath();
  }
  function edgeLine(ctx, V, S, y0, y1, side){
    ctx.beginPath();
    for (let y = y0; y <= y1 + 1.9; y += 2){ const yy = Math.min(y, y1); ctx.lineTo(V.sx(side ? WALL_R - edgeX(S, yy, 1) : WALL_L + edgeX(S, yy, 0)), V.sy(yy)); }
  }
  /* painted wall surfaces (/assets/games/arcade-bg/climb-<world>-wall.webp) match the painted backdrops.
     Each is made to loop (its edges crossfaded over the opposite edges), then wrapped around the round
     tower once per size; the code-painted stone below stays as the stand-in while loading, if missing,
     and in plain mode. PERIOD = world units one repeat of the picture covers (bigger = bigger stones). */
  const wallImg = (w) => artImg("/assets/games/arcade-bg/climb-" + w + "-wall.webp");
  const PERIOD = { space:64, sky:60, river:60, hills:72, treehouse:64, pinwheel:66 };
  /** how far a picture is from looping on each axis: the edge rows (columns) compared with neighbouring
      rows (columns). About 1.5 = it already loops; edges that do not meet score about 3 to 7. */
  function edgeMismatch(im){
    try {
      const W0 = im.naturalWidth, H0 = im.naturalHeight, c = mkCanvas(W0, H0), g = c.getContext("2d"); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, W0, H0).data, px = (x, y, k) => d[(y * W0 + x) * 4 + k];
      let sv = 0, av = 0, sh = 0, ah = 0;
      for (let x = 0; x < W0; x += 2) for (let k = 0; k < 3; k++){ sv += Math.abs(px(x, 0, k) - px(x, H0 - 1, k)); av += Math.abs(px(x, 0, k) - px(x, 1, k)) + Math.abs(px(x, H0 - 1, k) - px(x, H0 - 2, k)); }
      for (let y = 0; y < H0; y += 2) for (let k = 0; k < 3; k++){ sh += Math.abs(px(0, y, k) - px(W0 - 1, y, k)); ah += Math.abs(px(0, y, k) - px(1, y, k)) + Math.abs(px(W0 - 1, y, k) - px(W0 - 2, y, k)); }
      return [sv / Math.max(1, av / 2), sh / Math.max(1, ah / 2)];
    } catch (e){ return [9, 9]; }   // pixels unreadable: treat it as not looping
  }
  /** the picture made seamless: a strip of the bottom edge fades over the top, then the right edge over the left.
      The strip grows with the mismatch: ~20% when the edges do not meet, a narrow 4% when the picture already
      loops (a wide blend there would only ghost its mortar lines). */
  function loopTex(w, im){
    return bigC("walltex|" + w, 1, 1, (g0) => {
      const W0 = im.naturalWidth, H0 = im.naturalHeight, mm = edgeMismatch(im), band = (m) => clamp(.04 + (m - 1.6) * .1, .04, .2), bh = Math.round(H0 * band(mm[0])), bw = Math.round(W0 * band(mm[1]));
      const fade = (src, sx, sy, sw, sh, vertical) => {   // a strip of src that fades out away from the join
        const t = mkCanvas(sw, sh), g = t.getContext("2d"); g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
        const gr = vertical ? g.createLinearGradient(0, 0, 0, sh) : g.createLinearGradient(0, 0, sw, 0); gr.addColorStop(0, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.globalCompositeOperation = "destination-in"; g.fillStyle = gr; g.fillRect(0, 0, sw, sh); return t;
      };
      const H1 = H0 - bh, a = mkCanvas(W0, H1), ga = a.getContext("2d");
      ga.drawImage(im, 0, 0, W0, H1, 0, 0, W0, H1); ga.drawImage(fade(im, 0, H1, W0, bh, true), 0, 0);
      const W1 = W0 - bw; g0.canvas.width = W1; g0.canvas.height = H1;
      g0.drawImage(a, 0, 0, W1, H1, 0, 0, W1, H1); g0.drawImage(fade(a, W1, 0, bw, H1, false), 0, 0);
    });
  }
  /** one tile (PERIOD tall) of the painted wall, wrapped around the tower: columns squeeze toward the sides */
  function paintedTile(S, ts){
    const w = S.c.world, e = wallImg(w), P = PERIOD[w] || 64;
    if (S.c.plain || !e.ok) return null;
    const tex = loopTex(w, e.img), tq = Math.min(ts, tex.height / P * 1.3);
    return bigC("pwall|" + w + "|" + tq, (TX1 - TX0) * tq, P * tq, (g, cw, ch) => {
      const tw = tex.width, strip = mkCanvas(tw * 2, tex.height), gs = strip.getContext("2d"); gs.drawImage(tex, 0, 0); gs.drawImage(tex, tw, 0);
      const step = Math.max(1, Math.round(tq / 4));
      for (let x = 0; x < cw; x += step){
        const th0 = xTh(TX0 + x / tq), th1 = xTh(TX0 + Math.min(cw, x + step) / tq), u0 = (((th0 * TR) / P) % 1 + 1) % 1, du = Math.max(.0005, (th1 - th0) * TR / P);
        g.drawImage(strip, u0 * tw, 0, du * tw, tex.height, x, 0, step + .6, ch);
      }
    });
  }
  const tileScale = (s) => Math.min(20, Math.max(3, Math.round(s * 2) / 2));
  function wallTile(S, ts, v){
    const M = matFor(S.c);
    return bigC("wall|" + S.c.world + "|" + (S.c.plain ? 1 : 0) + "|" + ts + "|" + v, (TX1 - TX0) * ts, TILE * ts, (g, cw, ch) => paintWall(g, cw, ch, ts, M, v));
  }
  function paintWall(g, cw, ch, ts, M, v){
    const r = rng(9001 + v * 7919 + M.seed * 131), PX = (x) => (x - TX0) * ts, cols = M.stones.map(RGB);
    g.fillStyle = M.mortar; g.fillRect(0, 0, cw, ch);
    const grit = Math.round(cw * ch / (ts * ts) * .6);
    for (let i = 0; i < grit; i++){ g.fillStyle = r() < .5 ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.14)"; g.fillRect(r() * cw, r() * ch, ts * .3, ts * .3); }
    if (M.kind === "bark") paintBark(g, ts, M, cols, r, PX);
    else if (M.kind === "cobble") paintCobble(g, ts, cols, r, PX);
    else paintBlocks(g, ts, M, cols, r, PX);
  }
  function paintBlocks(g, ts, M, cols, r, PX){
    const marble = M.kind === "marble", sand = M.kind === "sand", H2 = Math.PI / 2;
    let y = 0;
    while (y < TILE - .01){
      let hu = sand ? 3 + Math.floor(r() * 4) : marble ? 6 : 4;
      if (TILE - y - hu < 3) hu = TILE - y;
      const tone = .93 + r() * .14;
      let th = -H2 - r() * .3;
      while (th < H2){
        const t1 = th + (marble ? .3 + r() * .22 : sand ? .2 + r() * .2 : .17 + r() * .15), a = Math.max(-H2, th), b = Math.min(H2, t1), cm = Math.cos((a + b) / 2);
        const gx = Math.max(1, ts * .34 * (.3 + .7 * cm)), gy = Math.max(1, ts * .34), x0 = PX(thX(a)) + gx / 2, x1 = PX(thX(b)) - gx / 2;
        if (x1 - x0 > 1.5) blockStone(g, x0, y * ts + gy / 2, x1 - x0, hu * ts - gy, ts, mul(cols[Math.floor(r() * cols.length)], tone * (.92 + r() * .16)), r, M, cm);
        th = t1;
      }
      y += hu;
    }
  }
  function blockStone(g, x, y, w, h, ts, c, r, M, cm){
    const sand = M.kind === "sand", marble = M.kind === "marble", rad = Math.min(w, h) * (sand ? .25 : marble ? .06 : .15);
    g.fillStyle = "rgba(0,0,0,.32)"; rr(g, x + ts * .16, y + ts * .24, w, h, rad); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, css(mul(c, 1.12))); gr.addColorStop(.5, css(c)); gr.addColorStop(1, css(mul(c, .82)));
    g.fillStyle = gr; rr(g, x, y, w, h, rad); g.fill();
    g.save(); g.clip();
    for (let i = 0; i < 3; i++){ g.fillStyle = r() < .5 ? "rgba(255,255,255,.08)" : "rgba(0,0,0," + (marble ? .03 : .08) + ")"; g.beginPath(); g.ellipse(x + r() * w, y + r() * h, w * (.15 + r() * .3), h * (.2 + r() * .3), 0, 0, 7); g.fill(); }
    const n = Math.round(w * h / (ts * ts) * (marble ? .8 : 2.4));
    for (let i = 0; i < n; i++){ const lt = r() < .45, sz = ts * (.1 + r() * .28); g.fillStyle = lt ? css([255, 255, 255], .05 + r() * .12) : css([25, 18, 10], .06 + r() * .14); g.fillRect(x + r() * w, y + r() * h, sz, sz); }
    if (sand){ g.strokeStyle = css(mul(c, .84), .55); g.lineWidth = Math.max(1, ts * .14); for (let i = 0; i < 2; i++){ const yy = y + h * (.3 + r() * .5); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + w * .3, yy - ts * .3, x + w * .6, yy + ts * .3, x + w, yy); g.stroke(); } }
    if (marble && M.vein){ g.strokeStyle = css(RGB(M.vein), .6); g.lineWidth = Math.max(1, ts * .1); g.beginPath(); g.moveTo(x + r() * w, y); g.bezierCurveTo(x + r() * w, y + h * .4, x + r() * w, y + h * .6, x + r() * w, y + h); g.stroke(); }
    const bt = Math.max(1, ts * .22);
    g.fillStyle = "rgba(255,255,255,.32)"; g.fillRect(x, y, w, bt);
    g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(x, y, Math.max(1, bt * cm), h);
    g.fillStyle = "rgba(0,0,0,.26)"; g.fillRect(x, y + h - bt * 1.3, w, bt * 1.3);
    g.fillStyle = "rgba(0,0,0,.16)"; g.fillRect(x + w - bt * 1.2, y, bt * 1.2, h);
    if (r() < .13 && w > ts * 2){   // a crack with a lit lower lip
      const pts = []; let cx = x + w * (.2 + r() * .6), cy = y; pts.push([cx, cy]);
      const segs = 3 + Math.floor(r() * 3); for (let i = 0; i < segs; i++){ cx += (r() - .5) * ts * 1.6; cy += h / segs * (.6 + r() * .5); pts.push([cx, cy]); }
      const line = (dx, dy) => { g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy)); g.stroke(); };
      g.lineWidth = Math.max(1, ts * .1); g.strokeStyle = "rgba(255,255,255,.22)"; line(ts * .12, ts * .12);
      g.lineWidth = Math.max(1, ts * .16); g.strokeStyle = "rgba(35,25,18,.6)"; line(0, 0);
    }
    g.restore();
    if (r() < .1){ g.fillStyle = M.mortar; const cx = r() < .5 ? x : x + w, cy = r() < .5 ? y : y + h, k = ts * (.6 + r() * .6), sx = cx === x ? 1 : -1, sy = cy === y ? 1 : -1; g.beginPath(); g.moveTo(cx - sx, cy - sy); g.lineTo(cx + sx * k, cy - sy); g.lineTo(cx - sx, cy + sy * k * .8); g.closePath(); g.fill(); }
    if (M.moss && r() < (sand ? .05 : .07)) moss(g, x + r() * w * .5, y, w * (.25 + r() * .5), ts, M, r);
  }
  function moss(g, x, y, w, ts, M, r){
    const greens = M.moss, n = Math.max(3, Math.round(w / (ts * .55)));
    g.save(); g.globalAlpha = .85;
    for (let i = 0; i < n / 5; i++){ g.fillStyle = greens[0]; g.beginPath(); g.ellipse(x + r() * w, y + ts * (.5 + r() * .6), ts * .18, ts * (.3 + r() * .4), 0, 0, 7); g.fill(); }
    for (let i = 0; i < n; i++){ const rad = ts * (.25 + r() * .4); g.fillStyle = greens[Math.floor(r() * greens.length)]; g.beginPath(); g.ellipse(x + w * i / n + (r() - .5) * ts * .4, y + (r() - .3) * ts * .4, rad * 1.2, rad * .8, 0, 0, 7); g.fill(); }
    g.fillStyle = "rgba(230,255,170,.45)"; for (let i = 0; i < n; i++) g.fillRect(x + r() * w, y - ts * .3 + r() * ts * .3, ts * .22, ts * .22);
    if (M.vine === "flower") for (let i = 0; i < n / 3; i++){ g.fillStyle = ["#FF7FB0", "#FFE45C", "#FFFFFF"][Math.floor(r() * 3)]; g.beginPath(); g.arc(x + r() * w, y - ts * .15, ts * .22, 0, 7); g.fill(); }
    g.restore();
  }
  function paintCobble(g, ts, cols, r, PX){
    const H2 = Math.PI / 2, rows = TILE / 6, cw = g.canvas.width, ch = g.canvas.height;
    for (let i = 0; i < cw * ch / (ts * ts) * .5; i++){ const x = r() * cw, y = r() * ch, rad = ts * (.15 + r() * .35); g.fillStyle = r() < .5 ? "rgba(120,100,200,.35)" : "rgba(5,0,20,.4)"; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
    for (let row = 0; row < rows; row++){
      let th = -H2 - r() * .3; const edge = row === 0 || row === rows - 1;
      while (th < H2){
        const t1 = th + .2 + r() * .17, xa = PX(thX(Math.max(-H2, th))), xb = PX(thX(Math.min(H2, t1)));
        const cx = (xa + xb) / 2, rx = (xb - xa) / 2 * 1.02, cy = (row * 6 + 3 + (edge ? 0 : (r() - .5) * .5)) * ts, ry = ts * (edge ? 2.85 : 2.6 + r() * .5);
        if (rx > 1) cobble(g, cx, cy, rx, ry, ts, mul(cols[Math.floor(r() * cols.length)], .9 + r() * .2), r);
        th = t1;
      }
    }
  }
  function cobble(g, cx, cy, rx, ry, ts, c, r){
    const pts = []; for (let i = 0; i < 10; i++){ const a = i / 10 * Math.PI * 2, f = .74 + r() * .26; pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]); }
    const path = (dx, dy) => { const m = (i) => [(pts[i % 10][0] + pts[(i + 1) % 10][0]) / 2 + dx, (pts[i % 10][1] + pts[(i + 1) % 10][1]) / 2 + dy]; g.beginPath(); let p = m(0); g.moveTo(p[0], p[1]); for (let i = 1; i <= 10; i++){ const q = pts[i % 10]; p = m(i); g.quadraticCurveTo(q[0] + dx, q[1] + dy, p[0], p[1]); } g.closePath(); };
    g.fillStyle = "rgba(0,0,0,.4)"; path(ts * .2, ts * .3); g.fill();
    const gr = g.createRadialGradient(cx - rx * .35, cy - ry * .4, 0, cx, cy, Math.max(rx, ry) * 1.1); gr.addColorStop(0, css(mul(c, 1.45))); gr.addColorStop(.5, css(c)); gr.addColorStop(1, css(mul(c, .45)));
    g.fillStyle = gr; path(0, 0); g.fill();
    g.strokeStyle = "rgba(200,185,255,.28)"; g.lineWidth = Math.max(1, ts * .18); path(-ts * .08, -ts * .1); g.stroke();
    g.save(); g.clip();
    const n = Math.round(rx * ry / (ts * ts) * 4);
    for (let i = 0; i < n; i++){ const sz = ts * (.1 + r() * .25); g.fillStyle = r() < .45 ? css([220, 210, 255], .06 + r() * .1) : css([10, 5, 30], .08 + r() * .14); g.fillRect(cx + (r() - .5) * 2 * rx, cy + (r() - .5) * 2 * ry, sz, sz); }
    for (let i = 0; i < 3; i++){ g.fillStyle = r() < .5 ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.1)"; g.beginPath(); g.ellipse(cx + (r() - .5) * rx, cy + (r() - .5) * ry, rx * (.2 + r() * .3), ry * (.2 + r() * .3), r() * 3, 0, 7); g.fill(); }
    if (r() < .45){
      const kx = cx + (r() - .5) * rx, ky = cy + (r() - .5) * ry * .8, kr = ts * (.5 + r() * 1.1);
      g.fillStyle = "rgba(12,6,40,.45)"; g.beginPath(); g.ellipse(kx, ky, kr, kr * .8, 0, 0, 7); g.fill();
      g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(kx - kr * .15, ky - kr * .15, kr * .75, kr * .55, 0, 0, 7); g.fill();
      g.strokeStyle = "rgba(205,190,255,.4)"; g.lineWidth = Math.max(1, ts * .18); g.beginPath(); g.ellipse(kx, ky, kr, kr * .8, 0, -.3, Math.PI * .8); g.stroke();
    }
    g.restore();
    if (r() < .07){ const col = r() < .5 ? "#5CF2FF" : "#FF5CD6"; g.save(); g.shadowColor = col; g.shadowBlur = ts * 1.2; crystal(g, cx + (r() - .5) * rx, cy + ry * .55, ts * (.5 + r() * .4), col); g.restore(); }
  }
  function paintBark(g, ts, M, cols, r, PX){
    const H2 = Math.PI / 2, T = TILE * ts;
    let th = -H2 - r() * .1;
    while (th < H2){
      const t1 = th + .065 + r() * .06, a = Math.max(-H2, th), b = Math.min(H2, t1), cm = Math.cos((a + b) / 2);
      const x0 = PX(thX(a)) + ts * .3 * cm, x1 = PX(thX(b)) - ts * .3 * cm, start = -r() * 20;
      let y = start;
      while (y < start + TILE - .01){   // one column of plates repeats exactly every tile, so tiles join seamlessly
        const len = Math.min(10 + r() * 18, start + TILE - y), c = mul(cols[Math.floor(r() * cols.length)], .9 + r() * .2), knot = r() < .06, mossy = M.moss && r() < .12, sd = (r() * 1e6) | 0;
        for (const off of [0, -TILE, TILE]){ const yy = (y + off) * ts, hh = (len - .5) * ts; if (yy > T || yy + hh < 0) continue; barkPlate(g, x0, yy, x1 - x0, hh, ts, c, rng(sd), knot, mossy, M); }
        y += len;
      }
      th = t1;
    }
  }
  function barkPlate(g, x, y, w, h, ts, c, r, knot, mossy, M){
    if (w < 1 || h < 1) return;
    const rad = Math.min(w * .3, h * .3, ts * .7);
    g.fillStyle = "rgba(0,0,0,.35)"; rr(g, x + ts * .15, y + ts * .2, w, h, rad); g.fill();
    const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, css(mul(c, 1.18))); gr.addColorStop(.45, css(c)); gr.addColorStop(1, css(mul(c, .7)));
    g.fillStyle = gr; rr(g, x, y, w, h, rad); g.fill();
    g.save(); g.clip();
    g.strokeStyle = css(mul(c, .65), .6); g.lineWidth = Math.max(1, ts * .12);
    for (let i = 0; i < 5; i++){ const fx = x + w * (.1 + r() * .8); g.beginPath(); g.moveTo(fx, y); g.bezierCurveTo(fx + (r() - .5) * ts, y + h * .33, fx + (r() - .5) * ts, y + h * .66, fx + (r() - .5) * ts * .6, y + h); g.stroke(); }
    for (let i = 0; i < w * h / (ts * ts); i++){ g.fillStyle = r() < .5 ? "rgba(255,230,190,.08)" : "rgba(20,10,0,.14)"; g.fillRect(x + r() * w, y + r() * h, ts * .2, ts * (.3 + r() * .6)); }
    if (knot){ const kx = x + w / 2, ky = y + h * (.3 + r() * .4); g.strokeStyle = css(mul(c, .5), .8); g.lineWidth = Math.max(1, ts * .2); for (let i = 1; i <= 3; i++){ g.beginPath(); g.ellipse(kx, ky, w * .12 * i, ts * .55 * i, 0, 0, 7); g.stroke(); } g.fillStyle = css(mul(c, .4)); g.beginPath(); g.ellipse(kx, ky, w * .1, ts * .4, 0, 0, 7); g.fill(); }
    g.restore();
    g.fillStyle = "rgba(255,240,210,.14)"; g.fillRect(x + w * .15, y + ts * .1, w * .2, Math.max(0, h - ts * .2));
    if (mossy) moss(g, x, y + h * r(), w, ts, M, r);
  }
  /** a window per world: arched with candlelight (castle), arrow slit (canyon), glass (sky), porthole (space), round knot window (tree) */
  function windowSprite(S, s){
    const w = S.c.world, M = matFor(S.c);
    return sprC("win|" + w + "|" + Math.round(s * 10), 6 * s, 8 * s, (g, cw, ch) => {
      const u = s, cx = cw / 2, bot = ch - u * .6, st = RGB(M.stones[2]);
      const arch = (hw, h) => { g.beginPath(); g.moveTo(cx - hw, bot); g.lineTo(cx - hw, bot - h + hw); g.arc(cx, bot - h + hw, hw, Math.PI, 0); g.lineTo(cx + hw, bot); g.closePath(); };
      if (w === "space"){
        const cy = ch / 2, R = u * 2.3;
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(cx + u * .3, cy + u * .4, R, 0, 7); g.fill();
        let gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R); gr.addColorStop(0, "#D8D2FF"); gr.addColorStop(.5, "#7C70C8"); gr.addColorStop(1, "#2E2668"); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
        gr = g.createRadialGradient(cx - u * .5, cy - u * .5, 0, cx, cy, R * .72); gr.addColorStop(0, "#C8FBFF"); gr.addColorStop(.5, "#3FA8D0"); gr.addColorStop(1, "#0A1E40"); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * .72, 0, 7); g.fill();
        g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = u * .25; g.beginPath(); g.arc(cx, cy, R * .5, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
        g.fillStyle = "#2E2668"; for (let i = 0; i < 6; i++){ const a = i * Math.PI / 3; g.beginPath(); g.arc(cx + Math.cos(a) * R * .86, cy + Math.sin(a) * R * .86, u * .16, 0, 7); g.fill(); }
        return;
      }
      if (w === "treehouse"){
        const cy = ch / 2, R = u * 2.2;
        g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.arc(cx + u * .3, cy + u * .4, R, 0, 7); g.fill();
        let gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R); gr.addColorStop(0, "#E2B27A"); gr.addColorStop(1, "#7A4A22"); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
        gr = g.createRadialGradient(cx, cy + u * .6, 0, cx, cy, R * .74); gr.addColorStop(0, "#FFE29A"); gr.addColorStop(.6, "#E08A2E"); gr.addColorStop(1, "#5A2E10"); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * .72, 0, 7); g.fill();
        g.fillStyle = "#5A3418"; g.fillRect(cx - u * .15, cy - R * .72, u * .3, R * 1.44); g.fillRect(cx - R * .72, cy - u * .15, R * 1.44, u * .3);
        return;
      }
      if (w === "river"){
        g.fillStyle = "rgba(0,0,0,.3)"; rr(g, cx - u * 1.3, bot - u * 6.6, u * 2.9, u * 6.8, u * .4); g.fill();
        const gr = g.createLinearGradient(cx - u * 1.5, 0, cx + u * 1.5, 0); gr.addColorStop(0, css(mul(st, 1.15))); gr.addColorStop(1, css(mul(st, .8))); g.fillStyle = gr; rr(g, cx - u * 1.5, bot - u * 7, u * 3, u * 7, u * .4); g.fill();
        g.fillStyle = "#2A140A"; g.fillRect(cx - u * .35, bot - u * 6.2, u * .7, u * 5.4); g.fillRect(cx - u * 1.1, bot - u * 4.1, u * 2.2, u * .6);
        return;
      }
      // arched window (castle, pastel castle, cloud marble)
      g.fillStyle = "rgba(0,0,0,.3)"; arch(u * 2.5, u * 7); g.save(); g.translate(u * .3, u * .4); g.fill(); g.restore();
      let gr = g.createLinearGradient(cx - u * 2.5, 0, cx + u * 2.5, 0); gr.addColorStop(0, css(mul(st, 1.15))); gr.addColorStop(1, css(mul(st, .78))); g.fillStyle = gr; arch(u * 2.5, u * 7); g.fill();
      g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = Math.max(1, u * .14); for (let i = 1; i < 5; i++){ const a = Math.PI + i * Math.PI / 5; g.beginPath(); g.moveTo(cx + Math.cos(a) * u * 1.6, bot - u * 4.5 + Math.sin(a) * u * 1.6); g.lineTo(cx + Math.cos(a) * u * 2.5, bot - u * 4.5 + Math.sin(a) * u * 2.5); g.stroke(); }
      if (w === "sky"){ gr = g.createLinearGradient(0, bot - u * 5.6, 0, bot); gr.addColorStop(0, "#E6F4FF"); gr.addColorStop(1, "#6E9ED6"); }
      else { gr = g.createRadialGradient(cx, bot - u * .6, 0, cx, bot - u * 2, u * 4.2); gr.addColorStop(0, "#FFE7A0"); gr.addColorStop(.35, "#E8892E"); gr.addColorStop(1, "#24140C"); }
      g.fillStyle = gr; arch(u * 1.5, u * 5.6); g.fill();
      g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(cx - u * 1.5, bot - u * 4.1, u * .35, u * 4.1);
      if (w === "sky"){ g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = u * .25; g.beginPath(); g.moveTo(cx - u * .6, bot - u * 1.2); g.lineTo(cx + u * .5, bot - u * 3.4); g.stroke(); }
      g.fillStyle = css(mul(st, 1.2)); g.fillRect(cx - u * 2.7, bot - u * .1, u * 5.4, u * .6); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(cx - u * 2.7, bot + u * .45, u * 5.4, u * .15);
    });
  }
  /** a hanging vine of ivy (flowering on the pastel castle, ferny in the canyon) */
  function vineSprite(S, s, v){
    const M = matFor(S.c), len = [16, 24, 32][v];
    return sprC("vine|" + S.c.world + "|" + v + "|" + Math.round(s * 10), 7 * s, (len + 1) * s, (g, cw) => {
      const r = rng(55 + v * 17), greens = M.moss.map(RGB), cx = cw / 2, X = (t) => cx + Math.sin(t * .35 + v) * s * 1.1 + Math.sin(t * 1.1) * s * .3;
      g.strokeStyle = "#3E5A22"; g.lineWidth = Math.max(1, s * .28); g.lineCap = "round"; g.beginPath();
      for (let t = 0; t <= len; t += .5) t ? g.lineTo(X(t), t * s + s * .5) : g.moveTo(X(t), s * .5);
      g.stroke();
      for (let t = .4; t < len; t += .5 + r() * .4){
        const side = r() < .5 ? -1 : 1, fade = 1 - t / len * .55, lx = X(t) + side * s * (.5 + r() * .5), ly = t * s + s * .5, sz = s * (M.vine === "fern" ? .45 : .55 + r() * .35) * fade;
        const c = greens[Math.floor(r() * greens.length)], rot = side * .6 + (r() - .5) * .5;
        g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(lx + s * .2, ly + s * .25, sz * 1.1, sz * .8, rot, 0, 7); g.fill();
        g.fillStyle = css(mul(c, side < 0 ? 1.1 : .85)); g.beginPath(); g.ellipse(lx, ly, sz * (M.vine === "fern" ? 1.6 : 1.1), sz * .8, rot, 0, 7); g.fill();
        g.fillStyle = "rgba(255,255,220,.25)"; g.beginPath(); g.ellipse(lx - sz * .25, ly - sz * .2, sz * .4, sz * .22, rot, 0, 7); g.fill();
        if (M.vine === "flower" && r() < .18){ g.fillStyle = ["#FF7FB0", "#FFE45C", "#FFFFFF", "#B48CFF"][Math.floor(r() * 4)]; g.beginPath(); g.arc(lx, ly, s * .32, 0, 7); g.fill(); g.fillStyle = "#FFF6A8"; g.beginPath(); g.arc(lx, ly, s * .12, 0, 7); g.fill(); }
      }
    });
  }
  /** the round-tower light: a horizontal gradient over the wall (sunny left, shaded right), cached per size */
  const LIGHT = new WeakMap();
  function lightGrad(ctx, V, S){
    const key = V.ox + "|" + V.s + "|" + S.c.world + "|" + !!S.c.plain, hit = LIGHT.get(ctx);
    if (hit && hit.key === key) return hit.g;
    const Lc = lightFor(S.c), wm = RGB(Lc.warm), sh = RGB(Lc.shade), g = ctx.createLinearGradient(V.sx(TX0), 0, V.sx(TX1), 0);
    for (let i = 0; i <= 24; i++){ const th = -Math.PI / 2 + Math.PI * i / 24, L = lightAt(th); g.addColorStop(clamp((thX(th) - TX0) / (TX1 - TX0), 0, 1), L < 1 ? css(sh, Math.min(.72, (1 - L) * 1.15)) : css(wm, Math.min(.3, (L - 1) * 2.4))); }
    LIGHT.set(ctx, { key, g }); return g;
  }
  function drawWall(ctx, V, S){
    const { s } = V, A = S.art, w = S.c.world, plain = S.c.plain, tm = S.tm, M = matFor(S.c);
    const y0 = Math.max(plain ? -4 : -1.5, V.cam - 4), y1 = Math.min(S.top, V.cam + V.vh + 4);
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
        ctx.lineCap = "round";
        ctx.strokeStyle = "#3A2210"; ctx.lineWidth = s * 2.4; ctx.beginPath(); ctx.moveTo(V.sx(ex), V.sy(y)); ctx.quadraticCurveTo(V.sx((ex + tx) / 2), V.sy(y + 3), V.sx(tx), V.sy(y + 5 + sway)); ctx.stroke();
        ctx.strokeStyle = "rgba(220,170,110,.35)"; ctx.lineWidth = s * .6; ctx.beginPath(); ctx.moveTo(V.sx(ex), V.sy(y + .5)); ctx.quadraticCurveTo(V.sx((ex + tx) / 2), V.sy(y + 3.6), V.sx(tx), V.sy(y + 5.5 + sway)); ctx.stroke();
        for (let i = 0; i < 3; i++){ const lx = V.sx(tx + (side ? -2.4 : 2.4) * i * .7), ly = V.sy(y + 6.5 + sway + i % 2 * 2); ctx.drawImage(leafClump(i % 2), lx - s * 5, ly - s * 3.5, s * 10, s * 7); }
      }
    }
    // the wall body: stone tiles (two variants, mixed by height) clipped to the tower's outline
    wallPath(ctx, V, S, y0, y1);
    ctx.save(); ctx.clip();
    const ts = tileScale(s), X0 = V.sx(TX0), Wd = (TX1 - TX0) * s;
    const pe = !plain && wallImg(w), pt = pe && pe.ok ? paintedTile(S, ts) : null, pf = pt ? clamp((performance.now() - pe.t) / 700, 0, 1) : 0;
    if (pf < 1) for (let k = Math.floor(y0 / TILE); k * TILE < y1; k++){
      const top = Math.floor(V.sy((k + 1) * TILE));
      ctx.drawImage(wallTile(S, ts, hash(k, 77) < .5 ? 0 : 1), X0, top, Wd, Math.ceil(TILE * s) + 1);
    }
    if (pt){   // the painted surface fades in over the stand-in once it has loaded
      const P = PERIOD[w] || 64; ctx.globalAlpha = 1 - Math.pow(1 - pf, 3);
      for (let k = Math.floor(y0 / P); k * P < y1; k++) ctx.drawImage(pt, X0, Math.floor(V.sy((k + 1) * P)), Wd, Math.ceil(P * s) + 1);
      ctx.globalAlpha = 1;
    }
    if (!plain){
      const ws = windowSprite(S, s), ww = 6 * s, wh = 8 * s;
      for (let k = Math.max(0, Math.floor(y0 / 40) - 1); k <= Math.ceil(y1 / 40); k++){
        if (hash(k, 21) > .55) continue;
        const x = 26 + 48 * hash(k, 22), y = k * 40 + 14 + 12 * hash(k, 23); if (y > S.top - 12 || y < 10) continue;
        const cw = ww * Math.cos(xTh(x)); ctx.drawImage(ws, V.sx(x) - cw / 2, V.sy(y) - wh, cw, wh);
      }
      if (M.vine) for (let k = Math.max(0, Math.floor(y0 / 30) - 2); k <= Math.ceil(y1 / 30) + 1; k++){
        for (let side = 0; side < 2; side++){
          if (hash(k, 30 + side) > .5) continue;
          const v = Math.floor(hash(k, 34 + side) * 3), len = [16, 24, 32][v], top = Math.min(S.top - 1, k * 30 + 20 + 8 * hash(k, 36 + side));
          if (V.sy(top) > V.H + 10 || V.sy(top - len) < -10) continue;
          const x = side ? 83 + 2.5 * hash(k, 38) : 14.5 + 2.5 * hash(k, 39), sp = vineSprite(S, s, v), cw = sp.width * Math.max(.5, Math.cos(xTh(x)));
          ctx.drawImage(sp, V.sx(x) - cw / 2, V.sy(top), cw, sp.height);
        }
      }
    }
    ctx.fillStyle = lightGrad(ctx, V, S); ctx.fillRect(X0, V.sy(y1) - 2, Wd, V.sy(y0) - V.sy(y1) + 4);
    ctx.restore();
    // edges: a sunlit rim on the left, a shade line on the right (a neon rim with the glow effect)
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (S.f.glow){ ctx.strokeStyle = A.rim; ctx.lineWidth = s * .45; ctx.shadowColor = S.th.neon; ctx.shadowBlur = s * 2; wallPath(ctx, V, S, y0, y1); ctx.stroke(); ctx.shadowBlur = 0; }
    else if (plain){ ctx.strokeStyle = A.rim; ctx.lineWidth = s * .35; wallPath(ctx, V, S, y0, y1); ctx.stroke(); }
    else { ctx.strokeStyle = "rgba(255,244,214,.5)"; ctx.lineWidth = s * .35; edgeLine(ctx, V, S, y0, y1, 0); ctx.stroke(); ctx.strokeStyle = "rgba(10,8,30,.4)"; ctx.lineWidth = s * .5; edgeLine(ctx, V, S, y0, y1, 1); ctx.stroke(); }
    if (!plain && w === "pinwheel"){   // pinwheels on poles sticking out of the tower, turning in the breeze
      for (let k = Math.max(1, Math.floor(y0 / 26)); k <= Math.ceil(y1 / 26); k++){
        const y = k * 26 + 6, side = k % 2; if (y > S.top - 6) continue;
        const ex = side ? WALL_R - edgeX(S, y, 1) : WALL_L + edgeX(S, y, 0), tx = side ? 97 : 3;
        ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = s * .45; ctx.beginPath(); ctx.moveTo(V.sx(ex), V.sy(y) + s * .4); ctx.lineTo(V.sx(tx), V.sy(y + 4) + s * .4); ctx.stroke();
        ctx.strokeStyle = "#F4F4FA"; ctx.beginPath(); ctx.moveTo(V.sx(ex), V.sy(y)); ctx.lineTo(V.sx(tx), V.sy(y + 4)); ctx.stroke();
        pinwheel(ctx, V.sx(tx), V.sy(y + 4), s * 2.6, tm * (S.f.wind ? 3 : 1.8) + k);
      }
    }
    if (!plain && w === "sky"){   // puffy cloud edges
      for (let k = Math.floor(y0 / 4.5); k <= Math.ceil(y1 / 4.5); k++){ const y = k * 4.5; if (y > S.top) continue; [0, 1].forEach((side) => { const x = V.sx((side ? WALL_R - edgeX(S, y, 1) : WALL_L + edgeX(S, y, 0)) + (hash(k, side + 5) - .5) * 1.6), rad = s * (2 + hash(k, side) * 1.6); puff(ctx, x, V.sy(y), rad); }); }
    }
    if (!plain) drawBase(ctx, V, S);
    ctx.restore();
  }
  /** bushes (or clouds, or moon rocks) along the foot of the tower */
  function drawBase(ctx, V, S){
    const { s } = V, y = V.sy(0), w = S.c.world;
    if (y > V.H + s * 5 || y < -s * 5) return;
    const greens = { hills:["#4E9E3A", "#7BD15C", "#A8E68A"], treehouse:["#1E4E25", "#2F7A3E", "#5DAA4E"], river:["#3E7A3A", "#5E9A50", "#8CC46E"] }[w] || ["#3E8A3A", "#5FB04C", "#9AD970"];
    for (let i = 0; i < 18; i++){
      const x = V.sx(7 + i * 5 + hash(i, 41) * 2.5), rad = s * (1.8 + hash(i, 42) * 1.6), yy = y + s * .6;
      if (w === "sky"){ puff(ctx, x, yy, rad * 1.15); continue; }
      if (w === "space"){ ctx.fillStyle = "#2A1F5C"; ctx.beginPath(); ctx.ellipse(x, yy, rad * 1.1, rad * .6, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = "rgba(170,150,255,.35)"; ctx.beginPath(); ctx.ellipse(x - rad * .3, yy - rad * .35, rad * .5, rad * .15, 0, 0, 7); ctx.fill(); if (i % 3 === 0) crystal(ctx, x + rad * .4, yy - rad * .2, rad * .45, i % 2 ? "#5CF2FF" : "#FF5CD6"); continue; }
      ctx.fillStyle = greens[0]; ctx.beginPath(); ctx.ellipse(x + rad * .15, yy, rad * 1.15, rad * .85, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = greens[1]; ctx.beginPath(); ctx.ellipse(x, yy - rad * .05, rad, rad * .75, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = greens[2]; ctx.beginPath(); ctx.ellipse(x - rad * .35, yy - rad * .45, rad * .4, rad * .22, -.3, 0, 7); ctx.fill();
      if ((w === "pinwheel" || w === "hills") && i % 2){ ctx.fillStyle = ["#FF6B8A", "#FFE45C", "#FFFFFF"][i % 3]; ctx.beginPath(); ctx.arc(x + rad * .3, yy - rad * .55, s * .35, 0, 7); ctx.fill(); }
    }
  }

  /* ---------- the summit: castle battlements (or a canopy / rocky crown) and the flag ---------- */
  function flagPos(S){ return { x:70, y:S.top }; }
  /** a block with a lit top, shaded bottom and right side, and a little grain */
  function stoneRect(ctx, x, y, w, h, fill, s, split){
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fillRect(x, y, w, Math.max(1, s * .25));
    ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(x, y, Math.max(1, s * .2), h);
    ctx.fillStyle = "rgba(0,0,0,.26)"; ctx.fillRect(x, y + h - Math.max(1, s * .3), w, Math.max(1, s * .3));
    ctx.fillStyle = "rgba(0,0,0,.16)"; ctx.fillRect(x + w - Math.max(1, s * .25), y, Math.max(1, s * .25), h);
    if (split){ ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(x, y + h * .5, w, Math.max(1, s * .22)); }
    for (let i = 0; i < 6; i++){ ctx.fillStyle = i % 2 ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.14)"; ctx.fillRect(x + w * hash(x + i, 5), y + h * hash(y + i, 6), s * .3, s * .3); }
  }
  function battlements(ctx, V, S){
    const { s } = V, T = S.top, M = matFor(S.c), Lc = lightFor(S.c), cols = M.stones.map(RGB), wm = RGB(Lc.warm), sh = RGB(Lc.shade);
    const tone = (th, c, k) => { const Lt = lightAt(th) * (k || 1); return css(Lt < 1 ? mix(c, sh, (1 - Lt) * .95) : mix(c, wm, Math.min(.35, (Lt - 1) * 2.2))); };
    const TH = 1.13, xp = (th, R) => V.sx(50 + (R || 43.6) * Math.sin(th)), Y = (u) => V.sy(T + u);
    let g = ctx.createLinearGradient(0, Y(-1.4), 0, Y(-4.4)); g.addColorStop(0, "rgba(0,0,0,.4)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(V.sx(WALL_L), Y(-1.4), (WALL_R - WALL_L) * s, Y(-4.4) - Y(-1.4));
    // the far side's inner wall, seen between the merlons
    for (let i = 0, th = -TH; th < TH - .01; th += .2, i++){ const b = Math.min(TH, th + .2); ctx.fillStyle = tone(-(th + b) / 2, cols[i % cols.length], .6); ctx.fillRect(xp(th, 41), Y(3.8), xp(b, 41) - xp(th, 41) - 1, Y(1.2) - Y(3.8)); }
    // corbels under the walkway
    ctx.fillStyle = css(mul(RGB(M.mortar), .7)); ctx.fillRect(xp(-TH), Y(-.3), xp(TH) - xp(-TH), Y(-1.5) - Y(-.3));
    for (let i = 0, th = -TH; th < TH - .01; th += .1, i++){ const a = th + .015, b = Math.min(TH, th + .085); stoneRect(ctx, xp(a), Y(-.3), xp(b) - xp(a), Y(-1.5) - Y(-.3), tone((a + b) / 2, cols[(i * 2) % cols.length], .9), s); }
    // the walkway course
    for (let i = 0, th = -TH; th < TH - .01; th += .22, i++){ const b = Math.min(TH, th + .22); stoneRect(ctx, xp(th) + .5, Y(1.3), xp(b) - xp(th) - 1, Y(-.3) - Y(1.3), tone((th + b) / 2, cols[i % cols.length]), s); }
    // merlons
    for (let i = 0, n = 9; i < n; i++){ const c0 = -TH + (i + .5) * 2 * TH / n, a = c0 - .085, b = c0 + .085; stoneRect(ctx, xp(a), Y(4.9), xp(b) - xp(a), Y(1.3) - Y(4.9), tone(c0, cols[(i * 3) % cols.length]), s, true); }
  }
  function drawSummit(ctx, V, S){
    const { s } = V, y = V.sy(S.top), w = S.c.world, tm = S.tm, plain = S.c.plain;
    if (y < -s * 30 || y > V.H + s * 12) return;
    const L = V.sx(WALL_L + edgeX(S, S.top, 0)) - s, R = V.sx(WALL_R - edgeX(S, S.top, 1)) + s;
    ctx.save();
    if (plain){ ctx.fillStyle = S.th.ground; rr(ctx, L, y - s * 1.2, R - L, s * 2.4, s); ctx.fill(); }
    else if (w === "treehouse"){
      [0, 1].forEach((k) => { for (let i = 0; i < 9; i++){ const cx = lerp(L, R, i / 8) - k * s * .8, cy = y - s * (1.4 + (i % 2) * 2.4 - k * .6) + Math.sin(tm * .8 + i) * s * .25, wd = s * (k ? 12 : 15); ctx.drawImage(leafClump(k), cx - wd / 2, cy - wd * .35, wd, wd * .7); } });
      const g = ctx.createLinearGradient(0, y - s * 1.5, 0, y + s * .7); g.addColorStop(0, "#E8B070"); g.addColorStop(1, "#8A5A2B");
      ctx.fillStyle = g; rr(ctx, L + s * 6, y - s * 1.5, R - L - s * 12, s * 2.2, s * .6); ctx.fill(); ctx.strokeStyle = "rgba(60,30,10,.5)"; ctx.lineWidth = s * .2; ctx.stroke();
      ctx.strokeStyle = "rgba(90,50,20,.35)"; ctx.lineWidth = Math.max(1, s * .12); for (let i = 0; i < 2; i++){ ctx.beginPath(); for (let x = L + s * 7; x < R - s * 7; x += s * 2) ctx.lineTo(x, y - s * (.9 - i * .7) + Math.sin(x / s * .4 + i) * s * .12); ctx.stroke(); }
      ctx.fillStyle = "rgba(40,20,5,.45)"; for (let x = L + s * 14; x < R - s * 8; x += s * 16) ctx.fillRect(x, y - s * 1.5, Math.max(1, s * .2), s * 2.2);
    }
    else if (w === "space"){
      const g = ctx.createLinearGradient(0, y - s * 1.2, 0, y + s * 1.2); g.addColorStop(0, "#8A78F0"); g.addColorStop(1, "#3B2E84");
      ctx.fillStyle = g; rr(ctx, L, y - s * 1.2, R - L, s * 2.4, s); ctx.fill();
      for (let i = 0; i < 16; i++){ const x = lerp(L + s * 2, R - s * 2, (i + .5) / 16), rx = s * (2.2 + hash(i, 52) * 1.2), ry = s * (1.1 + hash(i, 53) * .4), lg = ctx.createRadialGradient(x - rx * .35, y - ry * .5, 0, x, y, rx); lg.addColorStop(0, "#A898F8"); lg.addColorStop(.6, "#6656B8"); lg.addColorStop(1, "#33287A"); ctx.fillStyle = lg; ctx.beginPath(); ctx.ellipse(x, y - s * .1, rx, ry, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = "rgba(15,8,50,.45)"; for (let i = 0; i < 9; i++){ ctx.beginPath(); ctx.ellipse(lerp(L + s * 2, R - s * 2, hash(i, 51)), y + s * .2, s * .6, s * .3, 0, 0, 7); ctx.fill(); }
      for (let i = 0; i < 7; i++) crystal(ctx, lerp(L + s * 3, R - s * 3, i / 6), y - s * 1.2, s * (1 + hash(i, 3)), i % 2 ? "#5CF2FF" : "#FF5CD6");
    }
    else {
      battlements(ctx, V, S);
      if (w === "sky") for (let i = 0; i < 6; i++){ const x = i < 3 ? L + s * i * 2.6 : R - s * (i - 3) * 2.6, rad = s * (2.4 + (i % 2)); puff(ctx, x, y + s * .1, rad); }
    }
    // flag pole and a waving flag
    const F = flagPos(S), fx = V.sx(F.x), base = V.sy(F.y), topY = base - s * 13;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#8A93A8"; ctx.lineWidth = s * .7; ctx.beginPath(); ctx.moveTo(fx, base); ctx.lineTo(fx, topY); ctx.stroke();
    ctx.strokeStyle = "#F2F6FC"; ctx.lineWidth = s * .28; ctx.beginPath(); ctx.moveTo(fx - s * .12, base); ctx.lineTo(fx - s * .12, topY); ctx.stroke();
    const kg = ctx.createRadialGradient(fx - s * .25, topY - s * .25, 0, fx, topY, s * .8); kg.addColorStop(0, "#FFF6C8"); kg.addColorStop(1, "#D9A010");
    ctx.fillStyle = kg; ctx.beginPath(); ctx.arc(fx, topY, s * .7, 0, 7); ctx.fill();
    ctx.fillStyle = S.th.accent; if (S.f.glow){ ctx.shadowColor = S.th.accent; ctx.shadowBlur = s * 2; }
    ctx.beginPath(); ctx.moveTo(fx, topY + s * .6);
    for (let i = 0; i <= 8; i++){ const u = i / 8; ctx.lineTo(fx + u * s * 8, topY + s * .6 + u * s * 1.2 + Math.sin(tm * 4 - u * 4) * s * .6 * u); }
    for (let i = 8; i >= 0; i--){ const u = i / 8; ctx.lineTo(fx + u * s * 8, topY + s * 5.4 - u * s * 1.2 + Math.sin(tm * 4 - u * 4) * s * .6 * u); }
    ctx.fill(); ctx.shadowBlur = 0;
    ctx.save(); ctx.clip();   // cloth folds that follow the wave, and a fine weave
    for (let i = 0; i < 8; i++){ const u = (i + .5) / 8, ph = Math.cos(tm * 4 - u * 4); ctx.fillStyle = ph > 0 ? "rgba(255,255,255," + (.12 * ph).toFixed(3) + ")" : "rgba(0,0,40," + (-.14 * ph).toFixed(3) + ")"; ctx.fillRect(fx + (u - .0625) * s * 8, topY, s * 1.01, s * 6.5); }
    ctx.restore();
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
  /** hold art, painted once per world and size: steel knob, crystal, gold knob on a cloud, river pebble, candy knob, wooden peg */
  function holdSprite(S, kind, s){
    const r = s * 1.7, sz = Math.ceil(r * 3.6);
    return sprC("hold|" + S.c.world + "|" + (S.c.plain ? "p" : "") + "|" + kind + "|" + Math.round(s * 20), sz, sz, (g, cw) => paintHold(g, cw / 2, r, kind, S.c.plain ? "plain" : S.c.world, S.art));
  }
  function paintHold(g, c, r, kind, w, A){
    const shadow = (rx, ry, dx, dy, a) => { const gr = g.createRadialGradient(c + dx, c + dy, 0, c + dx, c + dy, rx); gr.addColorStop(0, "rgba(0,0,0," + (a || .45) + ")"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.beginPath(); g.ellipse(c + dx, c + dy, rx, ry, 0, 0, 7); g.fill(); };
    const ball = (x, y, rad, cols) => { const gr = g.createRadialGradient(x - rad * .35, y - rad * .4, rad * .05, x, y, rad * 1.05); gr.addColorStop(0, cols[0]); gr.addColorStop(.45, cols[1]); gr.addColorStop(1, cols[2]); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); };
    const spec = (x, y, rad) => { g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.ellipse(x - rad * .36, y - rad * .4, rad * .26, rad * .15, -.6, 0, 7); g.fill(); };
    if (kind === "anchor"){
      shadow(r * 1.3, r * 1.2, r * .25, r * .3, .35);
      g.fillStyle = "#4A5060"; rr(g, c - r * .32, c - r * 1.4, r * .64, r * .6, r * .15); g.fill(); g.fillStyle = "#AEB6C6"; g.beginPath(); g.arc(c, c - r * 1.1, r * .14, 0, 7); g.fill();
      g.lineWidth = r * .42; g.strokeStyle = "#4E5666"; g.beginPath(); g.arc(c, c, r * .95, 0, 7); g.stroke();
      const gr = g.createLinearGradient(c - r, c - r, c + r, c + r); gr.addColorStop(0, "#FFFFFF"); gr.addColorStop(.45, "#C9D2E0"); gr.addColorStop(1, "#6E7788");
      g.lineWidth = r * .26; g.strokeStyle = gr; g.stroke();
      g.lineWidth = r * .08; g.strokeStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(c, c, r * .95, Math.PI * 1.05, Math.PI * 1.55); g.stroke();
      return;
    }
    if (kind === "crumbly"){
      shadow(r * 1.3, r, r * .2, r * .3);
      const gr = g.createRadialGradient(c - r * .4, c - r * .35, r * .05, c, c, r * 1.15); gr.addColorStop(0, "#F6E0BC"); gr.addColorStop(.5, "#D9B48A"); gr.addColorStop(1, "#9A7550");
      g.fillStyle = gr; g.beginPath(); g.ellipse(c, c, r * 1.1, r * .85, 0, 0, 7); g.fill();
      g.fillStyle = "rgba(90,60,30,.4)"; for (let i = 0; i < 7; i++){ g.beginPath(); g.arc(c + (hash(i, 91) - .5) * r * 1.4, c + (hash(i, 92) - .5) * r, r * .08, 0, 7); g.fill(); }
      return;
    }
    if (w === "space"){
      shadow(r * 1.1, r * .7, r * .3, r * .7);
      g.fillStyle = "#2A1F5C"; g.beginPath(); g.ellipse(c, c + r * .5, r * .85, r * .38, 0, 0, 7); g.fill();
      g.fillStyle = "rgba(160,140,255,.35)"; g.beginPath(); g.ellipse(c - r * .2, c + r * .38, r * .5, r * .14, 0, 0, 7); g.fill();
      crystal(g, c, c + r * .4, r * .9, A.hold); return;
    }
    if (w === "sky"){
      shadow(r * 1.4, r * .9, r * .25, r * .5, .25);
      const puff = (x, y, rad) => { g.fillStyle = "#C9DBF2"; g.beginPath(); g.arc(x + rad * .1, y + rad * .2, rad, 0, 7); g.fill(); g.fillStyle = "#FFFFFF"; g.beginPath(); g.arc(x, y, rad * .9, 0, 7); g.fill(); };
      puff(c - r * .6, c + r * .3, r * .6); puff(c + r * .6, c + r * .3, r * .6);
      ball(c, c, r * .72, ["#FFF8D0", "#FFC93C", "#B47A08"]); spec(c, c, r * .72); return;
    }
    if (w === "river"){
      shadow(r * 1.3, r, r * .25, r * .35);
      g.save(); g.translate(c, c); g.rotate(.2);
      const gr = g.createRadialGradient(-r * .35, -r * .3, r * .05, 0, 0, r * 1.1); gr.addColorStop(0, "#C4D8D6"); gr.addColorStop(.5, "#6E8F92"); gr.addColorStop(1, "#32474B");
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, r * 1.05, r * .8, 0, 0, 7); g.fill();
      g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.ellipse(-r * .35, -r * .32, r * .38, r * .18, 0, 0, 7); g.fill();
      g.fillStyle = "#6FA24A"; for (let i = 0; i < 5; i++){ g.beginPath(); g.ellipse(-r * .5 + i * r * .25, -r * .68 + (i % 2) * r * .06, r * .2, r * .12, 0, 0, 7); g.fill(); }
      g.restore(); return;
    }
    if (w === "hills"){
      shadow(r * 1.2, r * 1.1, r * .25, r * .35);
      g.save(); g.beginPath(); g.arc(c, c, r * .9, 0, 7); g.fillStyle = "#FFFFFF"; g.fill(); g.clip();
      g.strokeStyle = "#FF5C8A"; g.lineWidth = r * .35; for (let i = -2; i <= 2; i++){ g.beginPath(); g.moveTo(c + i * r * .7 - r, c + r); g.lineTo(c + i * r * .7 + r, c - r); g.stroke(); }
      const gr = g.createRadialGradient(c - r * .3, c - r * .35, r * .1, c, c, r * .95); gr.addColorStop(0, "rgba(255,255,255,.35)"); gr.addColorStop(.6, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(60,20,60,.4)");
      g.fillStyle = gr; g.fillRect(c - r, c - r, 2 * r, 2 * r); g.restore(); spec(c, c, r * .9); return;
    }
    if (w === "treehouse"){
      shadow(r * 1.5, r * .8, r * .3, r * .45);
      const gr = g.createLinearGradient(0, c - r * .45, 0, c + r * .45); gr.addColorStop(0, "#F6D49C"); gr.addColorStop(.5, "#D99E60"); gr.addColorStop(1, "#94602E");
      g.fillStyle = gr; rr(g, c - r * 1.1, c - r * .45, r * 2.2, r * .9, r * .45); g.fill(); g.strokeStyle = "#4A2A10"; g.lineWidth = r * .14; g.stroke();
      g.strokeStyle = "rgba(90,50,20,.45)"; g.lineWidth = r * .07; for (let i = 0; i < 2; i++){ const o = i * r * .25; g.beginPath(); g.moveTo(c - r * .6, c - r * .12 + o); g.bezierCurveTo(c - r * .1, c - r * .25 + o, c + r * .3, c + o, c + r * .9, c - r * .1 + o); g.stroke(); }
      g.fillStyle = "#B97A3E"; g.beginPath(); g.ellipse(c - r * .8, c, r * .25, r * .35, 0, 0, 7); g.fill(); g.strokeStyle = "rgba(74,42,16,.6)"; g.lineWidth = r * .05; g.beginPath(); g.ellipse(c - r * .8, c, r * .12, r * .18, 0, 0, 7); g.stroke();
      const lg = g.createLinearGradient(c + r * .6, c - r * .8, c + r * 1.5, c - r * .2); lg.addColorStop(0, "#A6E86A"); lg.addColorStop(1, "#4E9A3A"); g.fillStyle = lg; g.beginPath(); g.ellipse(c + r * 1.1, c - r * .5, r * .55, r * .3, -.5, 0, 7); g.fill();
      return;
    }
    // a steel knob on a round plate (the castle, and plain)
    shadow(r * 1.25, r * 1.15, r * .28, r * .34);
    const pg = g.createRadialGradient(c - r * .3, c - r * .35, 0, c, c, r); pg.addColorStop(0, "#F0F2F5"); pg.addColorStop(.6, "#AEB4BE"); pg.addColorStop(1, "#6A707C");
    g.fillStyle = pg; g.beginPath(); g.arc(c, c, r * .95, 0, 7); g.fill(); g.strokeStyle = "rgba(20,24,34,.45)"; g.lineWidth = r * .06; g.stroke();
    g.strokeStyle = "rgba(0,0,0,.22)"; g.beginPath(); g.arc(c, c, r * .74, 0, 7); g.stroke();
    if (w === "plain"){ const hc = RGB(A.hold); ball(c, c, r * .58, [css(mix(hc, [255, 255, 255], .5)), css(mul(hc, .7)), css(mul(hc, .35))]); }
    else ball(c, c, r * .58, ["#A7AFC0", "#3A3F4E", "#121419"]);
    spec(c, c, r * .58);
  }
  /** a rest ledge: stone slab, wooden plank, cloud or crystal rock, casting a soft shadow on the wall */
  function drawLedge(ctx, S, x, Y, wpx, s, glowOn){
    const w = S.c.plain ? "plain" : S.c.world, top = Y - s * .3, h = s * 2;
    let g = ctx.createLinearGradient(0, top + h - s * .2, 0, top + h + s * 2.2); g.addColorStop(0, "rgba(0,0,0,.38)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(x + s * .4, top + h - s * .2, wpx, s * 2.4);
    glowOn();
    if (w === "sky"){
      const n = Math.max(3, Math.round(wpx / (s * 2.2)));
      for (let i = 0; i < n; i++) puff(ctx, x + wpx * (i + .5) / n, Y + s * .7, s * 1.45);
      ctx.shadowBlur = 0;
      return;
    }
    if (w === "treehouse"){
      g = ctx.createLinearGradient(0, top, 0, top + h); g.addColorStop(0, "#F2C88E"); g.addColorStop(.3, "#D99E60"); g.addColorStop(1, "#7E4E24");
      ctx.fillStyle = g; rr(ctx, x, top, wpx, h, s * .5); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(90,50,20,.4)"; ctx.lineWidth = Math.max(1, s * .14); for (let i = 0; i < 2; i++){ ctx.beginPath(); ctx.moveTo(x + s, top + h * (.45 + i * .25)); ctx.bezierCurveTo(x + wpx * .3, top + h * (.35 + i * .25), x + wpx * .6, top + h * (.6 + i * .25), x + wpx - s, top + h * (.45 + i * .25)); ctx.stroke(); }
      ctx.fillStyle = "#5A6070"; [x + s * 1.2, x + wpx - s * 1.2].forEach((nx) => { ctx.beginPath(); ctx.arc(nx, top + h * .55, s * .25, 0, 7); ctx.fill(); });
      return;
    }
    if (w === "space"){
      g = ctx.createLinearGradient(0, top, 0, top + h); g.addColorStop(0, "#A898FF"); g.addColorStop(.3, "#7464D8"); g.addColorStop(1, "#33287A");
      ctx.fillStyle = g; rr(ctx, x, top, wpx, h, s * .6); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(92,242,255,.6)"; ctx.fillRect(x + s * .6, top + s * .15, wpx - s * 1.2, Math.max(1, s * .18));
      ctx.fillStyle = "rgba(20,10,60,.4)"; for (let i = 0; i < wpx / (s * 2.5); i++){ ctx.beginPath(); ctx.ellipse(x + s * 1.2 + i * s * 2.5 + hash(i, 54) * s, top + h * (.5 + hash(i, 55) * .3), s * (.3 + hash(i, 56) * .3), s * .2, 0, 0, 7); ctx.fill(); }
      return;
    }
    const c = RGB(w === "plain" ? S.th.ground : matFor(S.c).stones[2]);
    g = ctx.createLinearGradient(0, top, 0, top + h); g.addColorStop(0, css(mix(c, [255, 255, 255], .35))); g.addColorStop(.28, css(mix(c, [255, 255, 255], .12))); g.addColorStop(.32, css(c)); g.addColorStop(1, css(mul(c, .62)));
    ctx.fillStyle = g; rr(ctx, x, top, wpx, h, s * .5); ctx.fill(); ctx.shadowBlur = 0;
    if (w === "plain") return;
    ctx.fillStyle = "rgba(0,0,0,.22)"; for (let j = 1; j < wpx / (s * 5); j++) ctx.fillRect(x + j * s * 5, top + h * .32, Math.max(1, s * .2), h * .68);
    if (w === "pinwheel" || w === "hills"){ ctx.fillStyle = w === "hills" ? "#7BD15C" : "#6EAF3E"; for (let gx = x + s * .7; gx < x + wpx - s * .6; gx += s * 1.4){ ctx.beginPath(); ctx.ellipse(gx, top + s * .2, s * .8, s * .35, 0, Math.PI, 0); ctx.fill(); } }
  }
  function drawHold(ctx, V, S, h, mark, sel){
    const { s } = V, q = holdPt(S, h), tm = S.tm;
    let X = V.sx(q.x), Y = V.sy(q.y);
    const r = s * 1.7, pulse = .55 + .45 * Math.sin(tm * 4 + h.x);
    if (h.kind === "summit") return;
    ctx.save();
    if (h.gone){   // a crumbly peg that broke: pieces drift down and fade, then it grows back
      if (h.fall < 1.2){ ctx.globalAlpha = 1 - h.fall / 1.2; ctx.fillStyle = "#C9A27A"; for (let i = 0; i < 4; i++){ ctx.beginPath(); ctx.arc(X + (i - 1.5) * r * .6, Y + h.fall * h.fall * s * 30 + i * s * .6, r * .35, 0, 7); ctx.fill(); } }
      ctx.restore(); return;
    }
    if (h.kind === "crumbly" && h.crack >= 0) X += Math.sin(tm * 40) * s * .15 * h.crack;
    if (h.kind === "mover"){ ctx.strokeStyle = "rgba(0,0,0,.3)"; ctx.lineWidth = s * .7; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(V.sx(h.bx - h.amp), Y + s * .15); ctx.lineTo(V.sx(h.bx + h.amp), Y + s * .15); ctx.stroke(); ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = s * .5; ctx.beginPath(); ctx.moveTo(V.sx(h.bx - h.amp), Y); ctx.lineTo(V.sx(h.bx + h.amp), Y); ctx.stroke(); }
    // reach / hook glow
    if (mark === "reach" || mark === "rope"){ ctx.globalAlpha = .55 + .45 * pulse; K.neon(ctx, () => { ctx.beginPath(); if (h.kind === "ledge") rr(ctx, V.sx(q.x - h.w / 2) - s * .8, Y - s * 1.6, h.w * s + s * 1.6, s * 3.4, s * 1.2); else ctx.arc(X, Y, r * 1.7, 0, 7); }, S.th.neon, s * .35); ctx.globalAlpha = 1; }
    if (mark === "hook"){ ctx.save(); ctx.setLineDash([s * .9, s * .7]); ctx.lineDashOffset = -tm * s * 3; ctx.globalAlpha = .6 + .4 * pulse; K.neon(ctx, () => { ctx.beginPath(); ctx.arc(X, Y, r * 2.1, 0, 7); }, S.th.neon2, s * .35); ctx.restore(); }
    if (sel){ ctx.strokeStyle = S.th.accent; ctx.lineWidth = s * .5; ctx.setLineDash([s * 1.2, s * .8]); ctx.lineDashOffset = tm * s * 4; ctx.beginPath(); ctx.arc(X, Y, r * 2.6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    const lit = !!mark, glowOn = () => { if (S.f.glow && lit){ ctx.shadowColor = S.th.neon; ctx.shadowBlur = s * 2; } };
    if (h.kind === "ledge"){
      const L = V.sx(q.x - h.w / 2);
      drawLedge(ctx, S, L, Y, h.w * s, s, glowOn); ctx.shadowBlur = 0;
      ctx.strokeStyle = lit ? S.th.neon : "rgba(255,255,255,.32)"; ctx.lineWidth = s * .3; rr(ctx, L, Y - s * .3, h.w * s, s * 2, s * .8); ctx.stroke();
    } else if (h.kind === "anchor"){
      glowOn(); const sp = holdSprite(S, "anchor", s); ctx.drawImage(sp, X - sp.width / 2, Y - sp.height / 2); ctx.shadowBlur = 0;
      ctx.strokeStyle = S.th.neon2; ctx.globalAlpha = .85; ctx.lineWidth = s * .25; ctx.beginPath(); ctx.arc(X, Y, r * .95, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    } else {
      const crumb = h.kind === "crumbly";
      glowOn(); const sp = holdSprite(S, crumb ? "crumbly" : "peg", s); ctx.drawImage(sp, X - sp.width / 2, Y - sp.height / 2); ctx.shadowBlur = 0;
      ctx.strokeStyle = lit ? S.th.neon : "rgba(255,255,255,.3)"; ctx.lineWidth = s * .28; ctx.beginPath(); ctx.arc(X, Y, r * 1.05, 0, 7); ctx.stroke();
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
  function quadPts(p0, p1, p2, n){ const out = []; for (let i = 0; i <= n; i++){ const u = i / n; out.push({ x:lerp(lerp(p0.x, p1.x, u), lerp(p1.x, p2.x, u), u), y:lerp(lerp(p0.y, p1.y, u), lerp(p1.y, p2.y, u), u) }); } return out; }
  /** a twisted rope along a polyline: a shadow on the wall, a dark core, diagonal strands and a sunny highlight */
  function ropeLine(ctx, pts, wd, col){
    const c = RGB(col);
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    const path = (dx, dy) => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x + dx, p.y + dy) : ctx.moveTo(p.x + dx, p.y + dy)); };
    ctx.strokeStyle = "rgba(0,0,0,.22)"; ctx.lineWidth = wd; path(wd * .6, wd * .8); ctx.stroke();
    ctx.strokeStyle = css(mul(c, .6)); ctx.lineWidth = wd * 1.15; path(0, 0); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = wd * .8; ctx.stroke();
    ctx.strokeStyle = css(mul(c, .5), .75); ctx.lineWidth = Math.max(1, wd * .2); ctx.beginPath();
    const step = wd * .85, hw = wd * .48; let cum = 0, next = step * .5;
    for (let i = 1; i < pts.length; i++){
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (!L) continue;
      const tx = dx / L, ty = dy / L, nx = -ty, ny = tx;
      while (next <= cum + L){ const t = next - cum, px = a.x + tx * t, py = a.y + ty * t; ctx.moveTo(px + nx * hw - tx * hw * .7, py + ny * hw - ty * hw * .7); ctx.lineTo(px - nx * hw + tx * hw * .7, py - ny * hw + ty * hw * .7); next += step; }
      cum += L;
    }
    ctx.stroke();
    ctx.strokeStyle = css(mix(c, [255, 255, 255], .5), .7); ctx.lineWidth = Math.max(1, wd * .18); path(-wd * .2, -wd * .16); ctx.stroke();
    ctx.restore();
  }
  function drawRope(ctx, V, S, rp, mark){
    const { s } = V, vine = S.c.world === "treehouse" && !S.c.plain, A = { x:V.sx(rp.ax), y:V.sy(rp.ay) };
    let pts;
    const held = S.swing && S.swing.rp === rp;
    if (held){ const sw = S.swing, P = S.p; pts = [A, { x:V.sx(P.x), y:V.sy(P.y) }, { x:V.sx(P.x + Math.sin(sw.th) * (rp.len - sw.L)), y:V.sy(P.y - Math.cos(sw.th) * (rp.len - sw.L)) }]; }
    else { const E = ropeEnd(S, rp), a = ropeAng(S, rp); pts = [A, { x:V.sx(rp.ax + Math.sin(a * .5) * rp.len * .5), y:V.sy(rp.ay - rp.len * .5) }, { x:V.sx(E.x), y:V.sy(E.y) }]; }
    const line = held ? pts : quadPts(pts[0], pts[1], pts[2], 16);
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (mark){ ctx.globalAlpha = .7; K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y); }, S.th.neon, s * .9); ctx.globalAlpha = 1; }
    if (vine){
      const path = (dx, dy) => { ctx.beginPath(); line.forEach((p, i) => i ? ctx.lineTo(p.x + dx, p.y + dy) : ctx.moveTo(p.x + dx, p.y + dy)); };
      ctx.strokeStyle = "rgba(0,0,0,.22)"; ctx.lineWidth = s * .8; path(s * .5, s * .6); ctx.stroke();
      ctx.strokeStyle = "#2E6A2A"; ctx.lineWidth = s * .95; path(0, 0); ctx.stroke();
      ctx.strokeStyle = S.art.rope; ctx.lineWidth = s * .6; ctx.stroke();
      ctx.strokeStyle = "rgba(220,255,170,.5)"; ctx.lineWidth = s * .16; path(-s * .14, -s * .1); ctx.stroke();
      for (let i = 1; i < 6; i++){ const u = i / 6, x = lerp(lerp(pts[0].x, pts[1].x, u), lerp(pts[1].x, pts[2].x, u), u), y = lerp(lerp(pts[0].y, pts[1].y, u), lerp(pts[1].y, pts[2].y, u), u), dx = (i % 2 ? s : -s) * .6, rot = i % 2 ? .5 : -.5;
        ctx.fillStyle = "#3E8A34"; ctx.beginPath(); ctx.ellipse(x + dx + s * .15, y + s * .15, s * .85, s * .45, rot, 0, 7); ctx.fill();
        ctx.fillStyle = "#7BD15C"; ctx.beginPath(); ctx.ellipse(x + dx, y, s * .8, s * .4, rot, 0, 7); ctx.fill(); }
    } else {
      ropeLine(ctx, line, s * .62, S.art.rope);
      const E = pts[2], kg = ctx.createRadialGradient(E.x - s * .25, E.y - s * .25, 0, E.x, E.y, s * .8), kc = RGB(S.art.rope);
      kg.addColorStop(0, css(mix(kc, [255, 255, 255], .5))); kg.addColorStop(1, css(mul(kc, .55)));
      ctx.fillStyle = kg; ctx.beginPath(); ctx.arc(E.x, E.y, s * .75, 0, 7); ctx.fill();
    }
    if (mark && (S.sel === rp || S.hover === rp)){ ctx.strokeStyle = S.th.accent; ctx.lineWidth = s * .5; ctx.setLineDash([s * 1.2, s * .8]); ctx.lineDashOffset = S.tm * s * 4; ctx.beginPath(); ctx.arc(pts[2].x, pts[2].y, s * 3.2, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    const pg = ctx.createRadialGradient(A.x - s * .3, A.y - s * .3, 0, A.x, A.y, s * .9); pg.addColorStop(0, "#F2F5FA"); pg.addColorStop(.6, "#8A93A8"); pg.addColorStop(1, "#4A5266");
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(A.x, A.y, s * .8, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(20,24,34,.5)"; ctx.lineWidth = s * .15; ctx.stroke();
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
  /* ---------- the painted cut-out kid: the same climber as painted pieces (2D, outlined), placed on pose()'s bones.
     Each piece names its two joints in its own picture (x, y as fractions): top = the joint nearer the body,
     bottom = the far joint (hand palm, shoe). The bone's end points sit on those joints, so the rounded ends
     run ~10% past each joint and tuck under the neighbouring piece. The drawn kid is the stand-in while the
     pieces load, if any is missing, and in plain mode. */
  const KID = {
    front:{
      head:{ top:[.52, .93], bot:[.5, .05] },
      torso:{ top:[.5, .07], bot:[.5, .86] },
      "upperarm-l":{ top:[.62, .12], bot:[.38, .88] }, "upperarm-r":{ top:[.36, .12], bot:[.61, .88] },
      "forearm-l":{ top:[.68, .1], bot:[.48, .8] }, "forearm-r":{ top:[.33, .1], bot:[.52, .8] },
      "thigh-l":{ top:[.53, .12], bot:[.41, .88] }, "thigh-r":{ top:[.47, .12], bot:[.59, .88] },
      "shin-l":{ top:[.74, .1], bot:[.62, .86] }, "shin-r":{ top:[.26, .1], bot:[.38, .86] }
    },
    back:{   // seen from behind (facing the wall): his left limbs are on the screen's left
      head:{ top:[.49, .93], bot:[.5, .05] },
      torso:{ top:[.5, .07], bot:[.5, .88] },
      "upperarm-l":{ top:[.63, .12], bot:[.33, .88] }, "upperarm-r":{ top:[.37, .12], bot:[.67, .88] },
      "forearm-l":{ top:[.68, .1], bot:[.48, .8] }, "forearm-r":{ top:[.32, .1], bot:[.52, .8] },
      "thigh-l":{ top:[.54, .12], bot:[.41, .88] }, "thigh-r":{ top:[.46, .12], bot:[.58, .88] },
      "shin-l":{ top:[.65, .1], bot:[.5, .86] }, "shin-r":{ top:[.35, .1], bot:[.5, .86] }
    }
  };
  const kidImg = (v, k) => artImg("/assets/games/arcade-bg/climb-kid-" + (v === "back" ? "back-" : "") + k + ".webp");
  /** true when every piece of view v has loaded (asking also starts loading both sets, so a turn never waits) */
  function kidReady(S, v){
    if (S.c.plain) return false;
    let ok = true;
    for (const w in KID) for (const k in KID[w]){ const e = kidImg(w, k); if (w === v && !e.ok) ok = false; }
    return ok;
  }
  /** which way he faces: out toward us standing on a ledge or the summit and under the parachute; otherwise
      at the wall (hanging, reaching, pulling, swinging, tossing, the miss), seen from behind */
  const kidView = (S) => S.mode === "slide" || (S.at && (S.at.kind === "ledge" || S.at.kind === "summit") && (S.mode === "hang" || S.mode === "summit" || S.mode === "finale")) ? "front" : "back";
  /** a piece pre-scaled once to about the size it is drawn at (halving steps keep a big picture crisp) */
  function kidPiece(v, k, kA){
    const im = kidImg(v, k).img, q = Math.max(.02, Math.round(kA * 50) / 50), W = im.naturalWidth, H = im.naturalHeight;
    return sprC("kid|" + v + "|" + k + "|" + q, W * q, H * q, (g, cw, ch) => {
      let src = im, sw = W, sh = H;
      while (sw / 2 > cw * 1.4){ const h = mkCanvas(sw / 2, sh / 2), hg = h.getContext("2d"); hg.imageSmoothingQuality = "high"; hg.drawImage(src, 0, 0, h.width, h.height); src = h; sw = h.width; sh = h.height; }
      g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, cw, ch);
    });
  }
  /** where piece k goes so its top joint sits on A and its bottom joint points at B. Lengthwise it fits the
      A-B distance; across it keeps the width of the nominal bone length (a straightened limb doesn't fatten). */
  function kidPlace(v, k, A, B, nominal, across){
    const im = kidImg(v, k).img, W = im.naturalWidth, H = im.naturalHeight, P = KID[v][k];
    const vx = (P.bot[0] - P.top[0]) * W, vy = (P.bot[1] - P.top[1]) * H, li = Math.hypot(vx, vy), ai = Math.atan2(vy, vx);
    const dx = B.x - A.x, dy = B.y - A.y, lt = Math.max(1e-3, Math.hypot(dx, dy)), at = Math.atan2(dy, dx);
    const kL = lt / li, kA = nominal / li * across, ca = Math.cos(ai), sa = Math.sin(ai), ct = Math.cos(at), st = Math.sin(at);
    return { v, k, A, W, H, P, kL, kA, ai, at,
      /** a point of the piece's picture (fractions) on screen */
      pt:(ix, iy) => { const rx = (ix - P.top[0]) * W, ry = (iy - P.top[1]) * H, al = (rx * ca + ry * sa) * kL, pp = (-rx * sa + ry * ca) * kA; return { x:A.x + al * ct - pp * st, y:A.y + al * st + pp * ct }; } };
  }
  function kidDraw(ctx, p){
    const cv = kidPiece(p.v, p.k, p.kA);
    ctx.save(); ctx.translate(p.A.x, p.A.y); ctx.rotate(p.at); ctx.scale(p.kL, p.kA); ctx.rotate(-p.ai);
    ctx.drawImage(cv, -p.P.top[0] * p.W, -p.P.top[1] * p.H, p.W, p.H); ctx.restore();
  }
  /** elbow / knee: two bones of length L from a to b. Of the two places the joint can go it takes the one
      pointing out to its own side (side -1 = left, +1 = right); lift > 0 also favours a raised joint (knees),
      lift < 0 a lowered one (elbows), which settles arms held straight out sideways. */
  function joint(a, b, L, side, lift){
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, L * L - d * d / 4));
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ox = -dy / d * h, oy = dx / d * h, k = side * ox - lift * oy >= 0 ? 1 : -1;
    return { x:mx + ox * k, y:my + oy * k };
  }
  /** the painted kid in view v on pose() pz (screen points sh, hp; u = px per body unit) */
  function drawKid(ctx, v, pz, X, u, sh, hp, glow){
    const torso = kidPlace(v, "torso", sh, hp, Math.hypot(hp.x - sh.x, hp.y - sh.y) || 3.4 * u, 1.06);
    const shL = torso.pt(.25, .17), shR = torso.pt(.75, .17), hipL = torso.pt(.34, .86), hipR = torso.pt(.66, .86);
    const AL = 2.3 * u, LL = 1.95 * u;
    const leg = (side, hip, foot) => {
      const kn = joint(hip, foot, LL, side === "l" ? -1 : 1, .3);
      kidDraw(ctx, kidPlace(v, "shin-" + side, kn, foot, LL, 1.12));
      kidDraw(ctx, kidPlace(v, "thigh-" + side, hip, kn, LL, 1.12));
    };
    const arm = (side, s0, hand) => {
      const el = joint(s0, hand, AL, side === "l" ? -1 : 1, -.3);
      kidDraw(ctx, kidPlace(v, "forearm-" + side, el, hand, AL, 1.1));
      kidDraw(ctx, kidPlace(v, "upperarm-" + side, s0, el, AL, 1.12));
    };
    // the head sits on the neck and leans only part of the way with the body
    const ax = hp.x - sh.x, ay = hp.y - sh.y, al = Math.hypot(ax, ay) || 1, neck = { x:sh.x - ax / al * .3 * u, y:sh.y - ay / al * .3 * u };
    const ha = -Math.PI / 2 + (Math.atan2(ay, ax) - Math.PI / 2) * .6, HL = 3.35 * u;
    const head = () => { glow(); kidDraw(ctx, kidPlace(v, "head", neck, { x:neck.x + Math.cos(ha) * HL, y:neck.y + Math.sin(ha) * HL }, HL, 1)); ctx.shadowBlur = 0; };
    // each shoulder takes the hand on its own side of the screen, so the arms never cross (both hands
    // start a reach from the same hold, so the hand-over happens while they overlap and nothing jumps)
    const h1 = X(pz.h1), h2 = X(pz.h2), hL = h1.x <= h2.x ? h1 : h2, hR = hL === h1 ? h2 : h1;
    const f1 = X(pz.f1), f2 = X(pz.f2), fL = f1.x <= f2.x ? f1 : f2;   // feet the same way (a big kick can swap them)
    leg("l", hipL, fL); leg("r", hipR, fL === f1 ? f2 : f1);
    if (v === "back"){
      // from behind: backpack and head first, then the arms on top, hands on the holds
      glow(); kidDraw(ctx, torso); ctx.shadowBlur = 0; head();
      arm("l", shL, hL); arm("r", shR, hR);
      return;
    }
    // facing us: an arm reaching up goes behind the body and head; an arm held low comes in front
    const upL = hL.y < shL.y + u * .5, upR = hR.y < shR.y + u * .5;
    if (upL) arm("l", shL, hL);
    if (upR) arm("r", shR, hR);
    glow(); kidDraw(ctx, torso); ctx.shadowBlur = 0; head();
    if (!upL) arm("l", shL, hL);
    if (!upR) arm("r", shR, hR);
  }
  /** the turn between views: his width squashes to nothing (.12s), the view swaps, then it opens out again
      (.12s, easing out). No bounce, no sideways slide. Returns the view to draw and the width factor. */
  const TURN = .12;
  function kidTurn(S){
    const want = kidView(S);
    if (!S.kidV){ S.kidV = want; S.kidT = null; }
    if (S.kidT != null && S.tm < S.kidT) S.kidT = S.tm;   // the game clock restarted (the countdown ended)
    if (S.kidT == null && want !== S.kidV){ S.kidT = S.tm; S.kidTo = want; }
    if (S.kidT == null) return { v:S.kidV, w:1 };
    const e = (S.tm - S.kidT) / TURN;
    if (e < 1) return { v:S.kidV, w:Math.max(.04, 1 - e * e) };   // closing: speeds into the edge-on moment
    if (S.kidV !== S.kidTo) S.kidV = S.kidTo;
    if (e < 2){ const k = e - 1; return { v:S.kidV, w:Math.max(.04, 1 - (1 - k) * (1 - k) * (1 - k)) }; }   // opening: eases out
    S.kidT = null; return { v:S.kidV, w:1 };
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
    /** soft shading on a shape just filled: lit on the left (the sun), darker on the right */
    const shadeSide = (x, w) => { const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, "rgba(255,255,255,.18)"); g.addColorStop(.45, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(20,10,50,.28)"); ctx.fillStyle = g; ctx.fill(); };
    // his soft shadow on the wall (the sun is up and to the left)
    ctx.save(); ctx.translate((sh.x + hp.x) / 2 + u * 1.2, (sh.y + hp.y) / 2 + u * 1.5); ctx.rotate(phi); ctx.scale(.62, 1);
    const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, u * 6.5); sg.addColorStop(0, "rgba(10,8,30,.3)"); sg.addColorStop(1, "rgba(10,8,30,0)");
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, u * 6.5, 0, 7); ctx.fill(); ctx.restore();
    const turn = kidTurn(S);
    if (kidReady(S, turn.v)){
      if (turn.w < 1){ const cx = (sh.x + hp.x) / 2; ctx.translate(cx, 0); ctx.scale(turn.w, 1); ctx.translate(-cx, 0); }
      drawKid(ctx, turn.v, pz, X, u, sh, hp, glow); ctx.restore(); return;
    }
    // backpack (behind the body)
    ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(phi); glow();
    ctx.fillStyle = PACK; rr(ctx, -1.65 * u, -.75 * u, 3.3 * u, 3.4 * u, .8 * u); ctx.fill(); ctx.shadowBlur = 0; shadeSide(-1.65 * u, 3.3 * u);
    ctx.fillStyle = "#E8553D"; rr(ctx, -1.5 * u, -1.35 * u, 3 * u, .85 * u, .42 * u); ctx.fill(); shadeSide(-1.5 * u, 3 * u);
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
    ctx.fillStyle = SHIRT; rr(ctx, -1.3 * u, -.35 * u, 2.6 * u, 3.9 * u, 1 * u); ctx.fill(); ctx.shadowBlur = 0; shadeSide(-1.3 * u, 2.6 * u);
    ctx.strokeStyle = "rgba(10,60,60,.25)"; ctx.lineWidth = .14 * u; ctx.beginPath(); ctx.moveTo(-.2 * u, .6 * u); ctx.quadraticCurveTo(.2 * u, 1.4 * u, -.1 * u, 2.3 * u); ctx.stroke();   // a fold in the shirt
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
    glow(); ctx.fillStyle = HELMET; ctx.beginPath(); ctx.arc(0, -.15 * u, 1.55 * u, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; shadeSide(-1.55 * u, 3.1 * u);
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
      ctx.save(); ropeLine(ctx, [{ x:V.sx(hand.x), y:V.sy(hand.y) }, { x:V.sx(H.x), y:V.sy(H.y) }], s * .5, S.art.rope);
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
    drawFore(ctx, V, S);   // out-of-focus things passing in front at the edges (depth of field)
  }

  /* ---------- the game ---------- */
  AGM.games.climb = {
    run(c, canvas, hud, onEnd){
      const ctx = canvas.getContext("2d"), f = K.fx(c), dpr = Math.min(2, devicePixelRatio || 1);
      const sm = K.speedMult(c) * (f.calm ? .85 : 1), drainK = .7 + .3 * sm;
      // a world tour (c.tour): every wall is climbed in the next world of the list; touring allows a sixth wall
      const tour = Array.isArray(c.tour) ? c.tour.filter((w) => K.THEMES[w]) : [];
      const levels = clamp(Math.round(+c.levels || 3), 1, tour.length ? Math.max(5, Math.min(6, tour.length)) : 5), hookMax = clamp(Math.round(+c.count || 3), 1, 8);
      const worldAt = (li) => tour.length ? tour[li % tour.length] : c.world;
      const cFor = (w) => tour.length ? Object.assign({}, c, { world:w }) : c;
      const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
      const seed = (Math.random() * 1e9) | 0;
      // optional: start on a later wall (c.startAt, 0-based) and/or taller walls (c.big); the time limit grows with the walls
      const startAt = clamp(Math.round(+c.startAt || 0), 0, levels - 1), tall = c.big ? 1.4 : 1, limit = c.seconds && !c.noClock ? c.seconds * tall : 0, noClock = !!c.noClock;   // c.noClock: the page's No clock pill
      const c0 = cFor(worldAt(startAt));
      let th = themeFor(c0);
      const st = { paused:false, c:c0, th, f, art:artFor(c0), sz:clamp(+c.size || 1, .75, 1.35), tm:0, live:false, ended:false,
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
      function wallBanner(){
        // a sixth wall (tours only) is the biggest, so wall 5 then gets its own line
        const sub = levels > 5 && st.li === 4 ? "Even higher!" : levels > 5 && st.li === 5 ? "The biggest wall yet!" : ["", "Crumbly pegs ahead!", "Moving pegs too!", "Higher and trickier!", "The biggest wall yet!"][st.li];
        K.banner(hud.root, "Wall " + (st.li + 1) + (tour.length ? " · " + K.THEMES[st.c.world].name : ""), sub || "Climb to the flag!", 1500);
      }

      /* --- world tour: switch the whole look between walls, preload the next world's pictures --- */
      const FADE = .45;
      let fadeCv = null, fadeT = FADE;
      const artUrls = (w) => ["/assets/games/arcade-bg/climb-" + w + ".webp", "/assets/games/arcade-bg/climb-" + w + "-wall.webp"];
      /** starts loading the pictures of the wall after this one (plain mode draws no pictures) */
      function preloadNext(){ if (!tour.length || c.plain || st.li + 1 >= levels) return; const w = worldAt(st.li + 1); backImg(w); wallImg(w); }
      /** paints the next world's costly layers (blurred backdrop, wrapped wall) while the Summit banner is up */
      function prewarmNext(){
        if (!tour.length || c.plain || st.li + 1 >= levels) return;
        const w = worldAt(st.li + 1), bg = backImg(w), wl = wallImg(w);
        try { if (bg.ok) backCanvas(w, bg, V.W, V.H); if (wl.ok) paintedTile({ c:cFor(w) }, tileScale(V.s)); } catch (e){ /* drawn on first use instead */ }
      }
      /** the old world's cached canvases and pictures go once it is left (unless it comes straight back) */
      function dropWorld(w){
        if (w === st.c.world || w === worldAt(st.li + 1)) return;
        BIG.forEach((v, k) => { if (k.split("|")[1] === w) BIG.delete(k); });
        artUrls(w).forEach((u) => { const e = IMGS[u]; if (e && e.ok && !e.wait.length) delete IMGS[u]; });
      }
      function setWorld(w){
        const old = st.c.world;
        st.c = cFor(w); th = st.th = themeFor(st.c); st.art = artFor(st.c);
        relBtn.style.borderColor = th.neon; relBtn.style.boxShadow = "0 0 14px " + K.hexA(th.neon, .45);
        if (old !== w) dropWorld(old);
      }
      function nextLevel(){
        if (tour.length){   // keep the last frame of the old world to fade out over the new one
          try { if (!fadeCv) fadeCv = document.createElement("canvas"); fadeCv.width = canvas.width; fadeCv.height = canvas.height; fadeCv.getContext("2d").drawImage(canvas, 0, 0); fadeT = 0; } catch (e){ fadeT = FADE; }
        }
        st.li++;
        if (tour.length) setWorld(worldAt(st.li));
        buildLevel(); preloadNext();
        if (st.hearts < 3){ st.hearts++; later(.9, () => popAt(st.p.x, st.p.y + 6, "+1 heart", "#FF7AB6")); }
        wallBanner();
        later(.9, () => { st.live = true; st.levelStart = st.clock; });
      }
      function levelClear(){
        st.live = false; st.mode = "summit"; st.hintQ = []; st.hint = null;
        const slow = !noClock && st.clock - st.levelStart > (45 + st.li * 25) * tall;   // no time-based star without a clock
        const n = clamp(3 - Math.min(2, st.slips) - (slow && st.slips === 0 ? 1 : 0), 1, 3);
        const bonus = 100 * (st.li + 1) + st.hooks * 30 + Math.floor(Math.max(0, st.stamina) / 2) + n * 50;
        st.score += bonus; st.rating = { n, t:0 };
        popAt(st.p.x, st.p.y + 12, "+" + bonus + " bonus", th.accent);
        const F = flagPos(st); sparks.burst(V.sx(F.x), V.sy(F.y + 10), th.accent, 40, 1.6); sparks.burst(V.sx(F.x), V.sy(F.y + 10), th.neon, 30, 1.2);
        const lastWall = st.li >= levels - 1;
        K.banner(hud.root, "Summit!", lastWall ? "Star shower!" : "Next wall!", 1600);
        K.say(hud, "Wall " + (st.li + 1) + " done. " + n + " of 3 stars, " + st.score + " points.");
        later(2.6, () => lastWall ? startFinale() : nextLevel());
        if (!lastWall) later(1.2, prewarmNext);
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
        onEnd({ won, text, level:st.li });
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
        const txt = "Wall " + (st.li + 1) + "/" + levels + " · " + Math.round(st.shown) + " pts|" + (noClock ? "No clock" : limit ? K.clock(limit - st.clock) : K.clock(st.clock)) + " · " + st.hooks + (st.hooks === 1 ? " hook" : " hooks");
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
        if (fadeCv && fadeT < FADE){   // world tour: the old world's last frame fades out over the new one (decelerating)
          ctx.save(); ctx.globalAlpha = 1 - easeOut(fadeT / FADE); ctx.drawImage(fadeCv, 0, 0, W, H); ctx.restore();
        }
      }
      function frame(now){
        raf = requestAnimationFrame(frame);
        const dt = Math.min(.05, (now - last) / 1000); last = now;
        if (!st.paused) update(dt);
        if (dead) return;
        if (fadeT < FADE){ fadeT += dt; if (fadeT >= FADE && fadeCv){ fadeCv.width = fadeCv.height = 1; } }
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
      buildLevel(); preloadNext();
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
          relBtn.remove(); st.timers = []; fadeCv = null;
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
      // the painted backdrop may still be loading: draw the picture again once it arrives (only if this is still the latest snapshot)
      const bg = !c.plain && backImg(c.world), tok = canvas.__climbSnap = (canvas.__climbSnap || 0) + 1;
      const redraw = (e) => () => { if (canvas.__climbSnap === tok && canvas.isConnected){ e.t = 0; render(ctx, V, S, cands); K.finish(ctx, V.W, V.H); } };
      if (bg && !bg.ok && !bg.failed) bg.wait.push(redraw(bg));
      const wl = !c.plain && wallImg(c.world); if (wl && !wl.ok && !wl.failed) wl.wait.push(redraw(wl));
      if (!c.plain){ const v = kidView(S); Object.keys(KID[v]).forEach((k) => { const e = kidImg(v, k); if (!e.ok && !e.failed) e.wait.push(() => { if (kidReady(S, v)) redraw(e)(); }); }); }
    },
    supports:{ startAt:true, big:true },   // optional config fields this game understands
  };
})();

/* AI Game Maker: "race" game type, Kart Rally (draft).
   A 3D kart race in three.js r128 (global THREE). The player races three computer karts (Blue, Mint, Sunny)
   around closed-loop courses built from CatmullRom splines, one course per level. Each track adds something
   new: cones and hay bales, then puddles and bumpy patches, then sliding barrels and a jump ramp.
   Arcade layer: star coins, boost pads, near misses and big jumps build a combo multiplier (x2..x4) that a bump
   resets; power-ups on the road (Zoom = stored boost for Space / the Boost button, Shield = blocks bumps,
   Magnet = pulls coins in); place bonus + 1-3 stars per track; the last track's final lap is a "Star sprint"
   with big double-value stars and a star shower at the line.
   c.count = laps per race (default 2, 1-5), c.levels = tracks (default 3, 1-5), c.size = player kart size.
   Optional: c.startAt = 0-based track to start on (a new version jumps straight to its new track), c.big = 30% bigger loops.
   Any finish moves on (kids always progress); won:false only when c.seconds runs out before the finish. */
(function(){
  "use strict";
  const K = AGM.kit;
  const TYPE = "race";

  /* ---------- tuning ---------- */
  const HALF = 7, OUTER = 12.5, ROAD_Y = .12, TOP = 30;   // road half width, soft wall, road height, top speed
  const PLACE_BONUS = [500, 300, 200, 150], STARS = [3, 2, 1, 1];
  const PLAYER = { name:"You", color:"#FF4F6E", skin:3 };
  const RIVALS = [{ name:"Blue", color:"#3D8BFF", skin:0 }, { name:"Mint", color:"#2FD39B", skin:2 }, { name:"Sunny", color:"#FFC23D", skin:1 }];
  const SKINS = ["#8D5524", "#C68642", "#F1C27D", "#E0AC69"];
  const RAINBOW = ["#FF5C5C", "#FF9F43", "#FFE45C", "#5CD67A", "#4DA8FF", "#A879FF"];
  const POWER = { zoom:{ color:"#FF9F1C", label:"Zoom!" }, shield:{ color:"#5CF2FF", label:"Shield!" }, magnet:{ color:"#FF5CA8", label:"Magnet!" } };
  const BAD = { cone:1, bale:1, slider:1 };
  const riverX = (z) => 45 + 14 * Math.sin(z / 38);

  /* ---------- little helpers ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (k, dt) => 1 - Math.exp(-k * dt);
  const mod = (x, m) => ((x % m) + m) % m;
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const wrapS = (d, L) => d - L * Math.round(d / L);
  const ord = (n) => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");
  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  function rng(seed){ let x = (seed >>> 0) % 2147483647 || 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
  function shuffle(a, r){ for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* Everything three.js we create goes in a bin, so a track change or stop() can dispose it all. */
  function Bin(){ const list = []; return { add(x){ list.push(x); return x; }, dispose(){ list.forEach((x) => { try { x.dispose(); } catch(e){} }); list.length = 0; } }; }

  /* Colors through the world's mood: plain = toned-down grays, calm = softer. */
  function toner(c){
    const calm = K.fx(c).calm;
    return (hex) => {
      const col = new THREE.Color(hex);
      if (c.plain){ const l = col.r * .3 + col.g * .59 + col.b * .11; col.r = l + (col.r - l) * .3; col.g = l + (col.g - l) * .3; col.b = l + (col.b - l) * .3; }
      if (calm){ const h = {}; col.getHSL(h); col.setHSL(h.h, h.s * .72, Math.min(.92, h.l * .92 + .08)); }
      return col;
    };
  }

  /* Unit shapes that get stretched and merged into big static meshes. */
  function templates(){
    return {
      box:new THREE.BoxGeometry(1, 1, 1), sph:new THREE.SphereGeometry(1, 10, 7), hemi:new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      cyl:new THREE.CylinderGeometry(1, 1, 1, 10), cone:new THREE.ConeGeometry(1, 1, 8), tri:new THREE.ConeGeometry(1, 1, 3),
      ico:new THREE.IcosahedronGeometry(1, 0), oct:new THREE.OctahedronGeometry(1, 0), disc:new THREE.CylinderGeometry(1, 1, .1, 18),
      arc:new THREE.TorusGeometry(1, .045, 6, 30, Math.PI), hoop:new THREE.TorusGeometry(1, .03, 6, 48), ring:new THREE.TorusGeometry(1, .12, 4, 40),
      dispose(){ Object.keys(this).forEach((k) => { if (this[k] && this[k].isBufferGeometry) this[k].dispose(); }); },
    };
  }

  /* Geometry builder: merges many shapes/quads into one vertex-colored mesh (one draw call). */
  function Geo(){
    const P = [], N = [], C = [], I = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), sc = new THREE.Vector3(), tp = new THREE.Vector3();
    const vert = (p, n, col) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(col.r, col.g, col.b); };
    return {
      get size(){ return P.length / 3; },
      quad(a, b, c, d, col, n){ const i = P.length / 3; n = n || [0, 1, 0]; vert(a, n, col); vert(b, n, col); vert(c, n, col); vert(d, n, col); I.push(i, i + 1, i + 2, i, i + 2, i + 3); },
      tri(a, b, c, col, n){ const i = P.length / 3; n = n || [0, 0, 1]; vert(a, n, col); vert(b, n, col); vert(c, n, col); I.push(i, i + 1, i + 2); },
      /* adds a template scaled, then turned (x, then yaw), then moved */
      add(src, x, y, z, ry, sx, sy, sz, col, rx, rz){
        e.set(rx || 0, ry || 0, rz || 0, "YXZ"); q.setFromEuler(e); m.compose(tp.set(x, y, z), q, sc.set(sx, sy, sz)); nm.getNormalMatrix(m);
        const pa = src.attributes.position, na = src.attributes.normal, base = P.length / 3;
        for (let i = 0; i < pa.count; i++){ v.fromBufferAttribute(pa, i).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); C.push(col.r, col.g, col.b); }
        if (src.index){ const ix = src.index.array; for (let i = 0; i < ix.length; i++) I.push(base + ix[i]); } else for (let i = 0; i < pa.count; i++) I.push(base + i);
      },
      build(){ const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeBoundingSphere(); return g; },
    };
  }

  /* Small textures drawn in code. */
  function canvasTex(w, h, draw){ const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); return new THREE.CanvasTexture(cv); }
  const dotTex = () => canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.4, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const chevTex = () => { const t = canvasTex(64, 64, (x) => { x.strokeStyle = "#fff"; x.lineWidth = 10; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath(); x.moveTo(12, 46); x.lineTo(32, 22); x.lineTo(52, 46); x.stroke(); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2); return t; };
  const rippleTex = () => { const t = canvasTex(64, 64, (x) => { x.strokeStyle = "rgba(255,255,255,.9)"; x.lineWidth = 3; x.lineCap = "round"; [[10, 14], [40, 34], [18, 52]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 7, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); }); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

  /* ---------- the five course shapes (control points [x, y, z]) ---------- */
  const ring = (n, fn, a0) => { const out = []; for (let i = 0; i < n; i++) out.push(fn(a0 + i / n * Math.PI * 2)); return out; };
  const SHAPES = [
    { name:"Loop Lane", pts:() => ring(16, (a) => { const r = 1 + .08 * Math.sin(a * 2); return [Math.cos(a) * 84 * r, 0, Math.sin(a) * 54 * r]; }, Math.PI / 2) },
    { name:"Twisty Eight", pts:() => ring(22, (t) => [Math.sin(t) * 92, 7.5 * (1 + Math.cos(t)) / 2, Math.sin(t) * Math.cos(t) * 64], Math.PI + .4) },
    { name:"Wiggle Way", ramp:[0, -50], pts:() => ring(30, (a) => { const s = Math.sin(a); return [Math.cos(a) * 108, 0, s * 50 + Math.sin(a * 6) * 13 * s * s]; }, Math.PI / 2) },
    { name:"Bean Bend", ramp:[0, 58], pts:() => ring(20, (a) => [Math.cos(a) * 90 + 26 * Math.exp(-Math.pow(wrapA(a - Math.PI), 2) / .3), 0, Math.sin(a) * 58], -Math.PI / 2) },
    { name:"Clover Run", ramp:[-64, -30], pts:() => ring(30, (a) => { const r = 74 + 20 * Math.cos(3 * a); return [Math.cos(a) * r, 0, Math.sin(a) * r * .82]; }, Math.PI / 6) },
  ];

  /* Samples the spline into evenly spaced points with tangents (D) and right vectors (R), adds bridge humps
     and the jump ramp, and gives track-coordinate helpers: s = distance along the loop, off = sideways. */
  function makeTrack(level, c){
    const shape = SHAPES[level % SHAPES.length], grow = c.big ? 1.3 : 1;   // c.big: the loop is 30% wider and longer (heights stay)
    const curve = new THREE.CatmullRomCurve3(shape.pts().map((p) => new THREE.Vector3(p[0] * grow, p[1], p[2] * grow)), true, "centripetal");
    const n = Math.max(200, Math.round(curve.getLength() / 1.25));
    const P = curve.getSpacedPoints(n).slice(0, n);
    let L = 0; for (let i = 0; i < n; i++){ const a = P[i], b = P[(i + 1) % n]; L += Math.hypot(b.x - a.x, b.z - a.z); }
    const T = { shape, name:shape.name, n, L, step:L / n, P, D:[], R:[], humps:[], ramp:null, box:{ x0:1e9, x1:-1e9, z0:1e9, z1:-1e9 } };
    for (let i = 0; i < n; i++){
      const a = P[(i - 1 + n) % n], b = P[(i + 1) % n], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      T.D[i] = { x:dx / l, z:dz / l, h:Math.atan2(dx, dz) }; T.R[i] = { x:-dz / l, z:dx / l };
      const p = P[i]; T.box.x0 = Math.min(T.box.x0, p.x); T.box.x1 = Math.max(T.box.x1, p.x); T.box.z0 = Math.min(T.box.z0, p.z); T.box.z1 = Math.max(T.box.z1, p.z);
    }
    if (shape.ramp && level >= 2){   // jump ramp on the straightest bit near the target point
      let bi = 0, bd = 1e18; P.forEach((p, i) => { const d = (p.x - shape.ramp[0] * grow) ** 2 + (p.z - shape.ramp[1] * grow) ** 2; if (d < bd){ bd = d; bi = i; } });
      let ci = bi, cv = 9; for (let d = -20; d <= 20; d++){ const i = mod(bi + d, n), k = Math.abs(wrapA(T.D[mod(i - 5, n)].h - T.D[mod(i + 5, n)].h)); if (k < cv){ cv = k; ci = i; } }
      T.ramp = { s:mod(ci * T.step - 4, L), len:8, h:1.9 };
    }
    if (c.world === "river"){   // bridges where the road crosses the river
      const inR = (i) => Math.abs(P[i].x - riverX(P[i].z)) < 16;
      let i0 = 0; while (i0 < n && inR(i0)) i0++;
      for (let k = 0; k < n; k++){
        if (!inR((i0 + k) % n)) continue;
        let e = k; while (e < n && inR((i0 + e) % n)) e++;
        T.humps.push({ sc:mod((i0 + (k + e) / 2) * T.step, L), half:(e - k) * T.step / 2 + 8, h:1.8, kind:"bridge" });
        k = e;
      }
    }
    if (c.world === "treehouse") [.3, .7].forEach((fr) => { let sc = fr * L; if (T.ramp && Math.abs(wrapS(sc - T.ramp.s, L)) < 50) sc += 60; T.humps.push({ sc:mod(sc, L), half:17, h:2.6, kind:"rope" }); });
    T.humps.forEach((hp) => { for (let i = 0; i < n; i++){ const d = wrapS(i * T.step - hp.sc, L); if (Math.abs(d) < hp.half) P[i].y += hp.h * Math.pow(Math.cos(Math.PI * d / (2 * hp.half)), 2); } });

    T.loc = (s) => { const f = mod(s, L) / T.step, i = Math.floor(f) % n; return [i, f - Math.floor(f)]; };
    T.pt = (s, off, h, out) => {
      const [i, t] = T.loc(s), j = (i + 1) % n, A = P[i], B = P[j], ra = T.R[i], rb = T.R[j];
      const x = A.x + (B.x - A.x) * t + (ra.x + (rb.x - ra.x) * t) * off, y = A.y + (B.y - A.y) * t + ROAD_Y + (h || 0), z = A.z + (B.z - A.z) * t + (ra.z + (rb.z - ra.z) * t) * off;
      if (out){ out.set(x, y, z); return out; } return [x, y, z];
    };
    T.y = (s) => { const [i, t] = T.loc(s); return P[i].y + (P[(i + 1) % n].y - P[i].y) * t + ROAD_Y; };
    T.head = (s) => { const [i, t] = T.loc(s); return T.D[i].h + wrapA(T.D[(i + 1) % n].h - T.D[i].h) * t; };
    T.slope = (s) => { const [i] = T.loc(s); return (P[(i + 1) % n].y - P[i].y) / T.step; };
    T.lift = (s, off) => { if (!T.ramp || Math.abs(off) > HALF - .4) return 0; const d = mod(s - T.ramp.s, L); return d < T.ramp.len ? T.ramp.h * d / T.ramp.len : 0; };
    T.clear = (x, z, m) => { const r = (OUTER + m) ** 2; for (let i = 0; i < n; i += 3){ const p = P[i]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r) return false; } return true; };
    T.humpAt = (s) => T.humps.find((h) => Math.abs(wrapS(s - h.sc, L)) < h.half);
    return T;
  }

  /* ---------- what is on the road: hazards, pads, power-ups (more and newer kinds each track) ---------- */
  function planItems(T, level, rnd){
    const L = T.L, kinds = [];
    const add = (k, n) => { for (let i = 0; i < n; i++) kinds.push(k); };
    add("cones", 2 + level); add("bale", 1 + level);
    if (level >= 1){ add("puddle", Math.min(3, level + 1)); add("bumps", Math.min(2, level)); }
    if (level >= 2) add("slider", Math.min(3, level - 1));
    add("pad", 3 + (level >> 1)); add("powers", level >= 2 ? 3 : 2);
    shuffle(kinds, rnd);
    const blocked = (s) => s < 30 || s > L - 25 || T.humps.some((h) => Math.abs(wrapS(s - h.sc, L)) < h.half + 4) || (T.ramp && wrapS(s - T.ramp.s, L) > -14 && wrapS(s - T.ramp.s, L) < T.ramp.len + 28);
    const out = [], gap = (L - 60) / kinds.length;
    kinds.forEach((k, i) => {
      let s = 32 + gap * (i + .5) + (rnd() - .5) * gap * .4, tries = 0;
      while (blocked(s) && tries++ < 40) s += 3;
      if (blocked(s)) return;
      const side = rnd() < .5 ? -1 : 1;
      if (k === "cones"){ const o = side * (1 + rnd() * 3); out.push({ kind:"cone", s, off:o, r:.8 }, { kind:"cone", s:s + 1.6, off:o + side * 2.1, r:.8 }); if (level >= 2) out.push({ kind:"cone", s:s + 3.2, off:o - side * 2.1, r:.8 }); }
      else if (k === "bale") out.push({ kind:"bale", s, off:side * (1.5 + rnd() * 3), r:1.25 });
      else if (k === "puddle") out.push({ kind:"puddle", s, off:side * (1 + rnd() * 3.5), r:2.1 });
      else if (k === "bumps") out.push({ kind:"bumps", s, off:0, r:2.6 });
      else if (k === "slider") out.push({ kind:"slider", s, off:0, r:1.1, amp:HALF - 1.8, w:.9 + rnd() * .4 + level * .08, ph:rnd() * 6 });
      else if (k === "pad") out.push({ kind:"pad", s, off:(rnd() - .5) * 7, r:2 });
      else shuffle(["zoom", "shield", "magnet"], rnd).forEach((pw, j) => out.push({ kind:"power", pw, s, off:(j - 1) * 4.2, r:1.3 }));
    });
    return out;
  }
  /* Star coins in lines of five (some lines lead over pads or past hazards); finale lines only show in the Star sprint. */
  function planCoins(T, level, rnd, items){
    const L = T.L, out = [], lines = 8 + level * 2, extra = 7;
    const bad = (s) => s < 20 || s > L - 18 || (T.ramp && wrapS(s - T.ramp.s, L) > -6 && wrapS(s - T.ramp.s, L) < T.ramp.len + 24);
    for (let k = 0; k < lines + extra; k++){
      const finale = k >= lines, s0 = 28 + (L - 70) * ((finale ? (k - lines + .5) / extra : (k + .5) / lines)) + (rnd() - .5) * 10;
      let lane = (rnd() - .5) * 9; const drift = (rnd() - .5) * 3;
      for (let j = 0; j < 5; j++){
        const s = s0 + j * 3.2; if (bad(s)) continue;
        let off = clamp(lane + drift * j / 4, -(HALF - 1.2), HALF - 1.2);
        if (items.some((it) => BAD[it.kind] && it.kind !== "slider" && Math.abs(wrapS(it.s - s, L)) < 2.5 && Math.abs(it.off - off) < 2.2)) off = clamp(off + (off > 0 ? -3 : 3), -(HALF - 1.2), HALF - 1.2);
        out.push({ s, off, finale, got:false, fly:0 });
      }
    }
    return out;
  }

  /* ---------- world looks: road colors per world, then each world's own props ---------- */
  const STYLE = {
    space:     { road:"#2A1E63", dash:"#8C7BFF", shoulder:"#3A2A8C", under:"#1A1240", curb:["#5CF2FF", "#FF5CD6"], rail:"glow", ground:null, fog:[90, 520] },
    sky:       { road:"#8FA6EA", dash:"#FFFFFF", shoulder:"#F2F7FF", under:"#DDE8FF", curb:["#FFE25C", "#FF7AB6"], rail:null, ground:null, fog:[80, 460] },
    river:     { road:"#3B4A5E", dash:"#FFFFFF", shoulder:"#E3CB8A", under:"#6B5A44", curb:["#7DFFEA", "#FFFFFF"], rail:"#59D3C5", ground:"#4DB36F", fog:[70, 400] },
    hills:     { road:"#5A4C86", dash:"#FFE45C", shoulder:"#9BE07D", under:"#4E7A3A", curb:"rainbow", rail:"#B48CFF", ground:"#7BD15C", fog:[70, 420] },
    treehouse: { road:"#7A5232", dash:"#E9C48A", shoulder:"#4F7A3A", under:"#4A3220", curb:["#C98A4B", "#8A5A34"], rail:"#6B4A2E", ground:"#3F5F2E", fog:[50, 330] },
    pinwheel:  { road:"#566173", dash:"#FFFFFF", shoulder:"#8FE09A", under:"#4E8A55", curb:["#FF5C8A", "#FFFFFF"], rail:"#FF9F43", ground:"#5CC46B", fog:[70, 420] },
  };
  const tq = (G, T, s0, s1, o0, o1, h, col) => G.quad(T.pt(s0, o0, h), T.pt(s0, o1, h), T.pt(s1, o1, h), T.pt(s1, o0, h), col);
  const tw = (G, T, s0, s1, off, h0, h1, col) => { const R = T.R[T.loc(s0)[0]], sg = off < 0 ? -1 : 1; G.quad(T.pt(s0, off, h0), T.pt(s0, off, h1), T.pt(s1, off, h1), T.pt(s1, off, h0), col, [R.x * sg, 0, R.z * sg]); };

  const PROPS = {
    space(x){   // floating track on neon rails, planets, asteroids, beacons, hoops
      const { T, th, tone, rnd, put, glow, far, deco, spot, plain } = x;
      [[-330, 110, -360, 70, th.neon2, 1], [390, 70, 140, 44, th.accent, 0], [-80, 190, 480, 95, th.wall, 0], [250, -30, -430, 30, th.neon, 0], [-420, -60, 160, 38, "#FF8A5C", 1]].forEach(([px, py, pz, r, col, ringed]) => {
        far("sph", px, py, pz, r, r, r, tone(col)); if (ringed) far("ring", px, py, pz, r * 1.75, r * 1.75, r * .25, tone("#FFE8FA"), .3, 1.25);
      });
      for (let i = 0; i < 70 * deco; i++){ const p = spot(6, 130); if (!p) continue; const r = 1.2 + rnd() * 3.5; put("ico", p[0], -18 + rnd() * 40, p[1], r, r * .75, r, tone(i % 3 ? "#5B4FA0" : "#7A6AC8"), rnd() * 6, rnd() * 6); }
      for (let s = 8; s < T.L; s += 26) for (const sd of [-1, 1]){ const p = T.pt(s, sd * (OUTER + 1.4), 0); put("cyl", p[0], p[1] + 1.2, p[2], .16, 2.6, .16, tone("#3A2E7A")); glow("oct", p[0], p[1] + 2.8, p[2], .45, .6, .45, tone(sd < 0 ? th.neon : th.neon2)); }
      if (!plain) [.25, .55, .8].forEach((fr) => { const s = fr * T.L, p = T.pt(s, 0, 2.5); glow("hoop", p[0], p[1], p[2], OUTER + 2.5, OUTER + 2.5, OUTER + 2.5, tone(th.neon2), T.head(s)); });
    },
    sky(x){   // cloud road, cloud sea far below, rainbow arches, hot-air balloons
      const { T, th, tone, rnd, put, glow, far, deco, spot, plain } = x;
      const white = tone("#FFFFFF"), pale = tone("#DCEBFF");
      put("box", 0, -40, 0, 2000, 1, 2000, white);
      for (let s = 0; s < T.L; s += 3.2) for (const sd of [-1, 1]){ const r = 1.1 + rnd() * 1.2, p = T.pt(s + rnd(), sd * (OUTER + .2 + rnd() * .8), -.6); put("sph", p[0], p[1], p[2], r, r * .75, r, white.clone().lerp(pale, rnd() * .6)); }
      for (let s = 0; s < T.L; s += 8){ const r = 4.5 + rnd() * 3, p = T.pt(s, (rnd() - .5) * 10, -1.3 - r * .5); put("sph", p[0], p[1], p[2], r * 1.2, r * .5, r, white); }
      for (let i = 0; i < 34 * deco; i++){ const p = spot(8, 140); if (!p) continue; const y = -22 + rnd() * 40, k = 3 + Math.floor(rnd() * 3); for (let j = 0; j < k; j++){ const r = 4 + rnd() * 5; put("sph", p[0] + (rnd() - .5) * 14, y + rnd() * 3, p[1] + (rnd() - .5) * 10, r, r * .7, r, white.clone().lerp(pale, rnd() * .5)); } }
      if (!plain){
        [.2, .52, .8].forEach((fr) => { const s = fr * T.L, p = T.pt(s, 0, -.8), hd = T.head(s); RAINBOW.forEach((col, k) => { const r = OUTER + 4.5 - k * 1.05; glow("arc", p[0], p[1], p[2], r, r, r, tone(col), hd); }); });
        for (let i = 0; i < 9; i++){ const p = spot(14, 90); if (!p) continue; const y = 14 + rnd() * 22, col = tone(RAINBOW[i % 6]); put("sph", p[0], y, p[1], 4, 4.6, 4, col); put("cone", p[0], y - 4.4, p[1], 2.2, 3, 2.2, col, 0, Math.PI); put("box", p[0], y - 6.6, p[1], 1.6, 1.2, 1.6, tone("#A86B3C")); }
      }
      far("sph", 260, 220, -520, 40, 40, 40, tone("#FFF3B0"));
    },
    river(x){   // river with bridges, lily pads, floating buoys, reeds, round trees
      const { T, th, tone, rnd, put, glow, deco, spot, G, group, bin, anims } = x;
      const water = tone("#2F9FE3"), sand = tone("#E5CF8E"), stone = tone("#9AA3AE");
      for (let z = -700; z < 700; z += 8){ const a = riverX(z), b = riverX(z + 8); G.quad([a - 11, .05, z], [a + 11, .05, z], [b + 11, .05, z + 8], [b - 11, .05, z + 8], water); G.quad([a - 14, .04, z], [a - 11, .04, z], [b - 11, .04, z + 8], [b - 14, .04, z + 8], sand); G.quad([a + 11, .04, z], [a + 14, .04, z], [b + 14, .04, z + 8], [b + 11, .04, z + 8], sand); }
      // moving ripples on the water (one scrolling texture)
      const pos = [], uv = [], idx = []; let k = 0;
      for (let z = -700; z <= 700; z += 8, k++){ const a = riverX(z); pos.push(a - 10.5, .09, z, a + 10.5, .09, z); uv.push(0, z / 20, 2, z / 20); if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k + 1, 2 * k - 2, 2 * k + 1, 2 * k); }
      const rg = bin.add(new THREE.BufferGeometry()); rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx);
      const rt = bin.add(rippleTex()), rm = bin.add(new THREE.MeshBasicMaterial({ map:rt, transparent:true, opacity:.5, depthWrite:false, side:THREE.DoubleSide }));
      group.add(new THREE.Mesh(rg, rm)); anims.push((t, dt) => { rt.offset.y -= dt * .35; });
      T.humps.forEach((hp) => {   // bridge posts, glowing rails and stone supports
        for (let d = -hp.half + 1; d <= hp.half - 1; d += 2.5) for (const sd of [-1, 1]){ const p = T.pt(hp.sc + d, sd * (OUTER - .35), 0); put("box", p[0], p[1] + .7, p[2], .3, 1.4, .3, tone("#FFFFFF")); }
        for (let d = -hp.half; d < hp.half; d += T.step) for (const sd of [-1, 1]) tw(x.Gl, T, hp.sc + d, hp.sc + d + T.step, sd * (OUTER - .35), 1.2, 1.42, tone(th.neon2));
        for (const d of [-hp.half * .45, 0, hp.half * .45]) for (const sd of [-1, 1]){ const p = T.pt(hp.sc + d, sd * HALF, 0), h = p[1] - 1; if (h > .3) put("box", p[0], h / 2, p[2], 1.3, h, 1.3, stone, T.head(hp.sc + d)); }
      });
      for (let i = 0; i < 70 * deco; i++){ const z = -250 + rnd() * 500, xx = riverX(z) + (rnd() - .5) * 17; if (!T.clear(xx, z, 0)) continue; if (i % 4) put("disc", xx, .1, z, 1 + rnd(), 1, .8 + rnd() * .8, tone("#3FAE4F")); else { put("sph", xx, .4, z, .7, .7, .7, tone(i % 8 ? th.neon2 : th.accent)); glow("box", xx, 1.2, z, .12, .9, .12, tone(th.neon)); } }
      for (let i = 0; i < 50 * deco; i++){ const z = -200 + rnd() * 400, sd = rnd() < .5 ? -1 : 1, xx = riverX(z) + sd * (12 + rnd() * 2); if (!T.clear(xx, z, 1)) continue; for (let j = 0; j < 3; j++) put("cyl", xx + (rnd() - .5), .9, z + (rnd() - .5), .07, 1.8 + rnd(), .07, tone("#5E8F3A")); }
      for (let i = 0; i < 50 * deco; i++){ const p = spot(5, 110); if (!p || Math.abs(p[0] - riverX(p[1])) < 20) continue; const h = 3 + rnd() * 3, r = 2.4 + rnd() * 2; put("cyl", p[0], h / 2, p[1], .45, h, .45, tone("#7A5232")); put("sph", p[0], h + r * .6, p[1], r, r * .9, r, tone(i % 2 ? "#2E9E6B" : "#47C08A")); }
      for (let i = 0; i < 24 * deco; i++){ const z = -200 + rnd() * 400, xx = riverX(z) + (rnd() < .5 ? -1 : 1) * (14 + rnd() * 3); if (T.clear(xx, z, 1)) put("ico", xx, .3, z, 1 + rnd(), .7, 1 + rnd(), stone, rnd() * 6); }
    },
    hills(x){   // rainbow contour hills, flags along the road, round bushes
      const { T, tone, rnd, put, deco, spot, plain } = x;
      const white = tone("#FFFFFF");
      for (let i = 0; i < 44 * deco; i++){
        const r = 12 + rnd() * 26, p = spot(r * .9, 160); if (!p) continue;
        if (i % 2) put("hemi", p[0], -.5, p[1], r, r * (.45 + rnd() * .35), r, tone(RAINBOW[i % 6]).lerp(white, .3));
        else for (let k = 0; k < 5; k++) put("hemi", p[0], -.5, p[1], r * (1 - .19 * k), r * (.36 + .09 * k), r * (1 - .19 * k), tone(RAINBOW[(i + k) % 6]).lerp(white, .2));   // rainbow bands
      }
      for (let i = 0; i < 14; i++){ const a = i / 14 * Math.PI * 2, r = 70 + rnd() * 30; put("hemi", Math.cos(a) * 330, -1, Math.sin(a) * 260, r, r * .5, r, tone(RAINBOW[i % 6]).lerp(white, .4)); }
      if (!plain) for (let s = 10, i = 0; s < T.L - 6; s += 15, i++){ const sd = i % 2 ? 1 : -1, p = T.pt(s, sd * (OUTER + 1.4), 0); put("cyl", p[0], p[1] + 2.6, p[2], .1, 5.2, .1, white); put("tri", p[0], p[1] + 4.5, p[2], .08, 1.9, .9, tone(RAINBOW[i % 6]), T.head(s), -Math.PI / 2); }
      for (let i = 0; i < 40 * deco; i++){ const s = rnd() * T.L, sd = rnd() < .5 ? -1 : 1, p = T.pt(s, sd * (OUTER + 3 + rnd() * 6), -ROAD_Y), q = [p[0], p[2]]; if (!T.clear(q[0], q[1], 1.5)) continue; const r = 1 + rnd() * 1.3; put("sph", q[0], r * .6, q[1], r, r * .8, r, tone(RAINBOW[(i + 3) % 6]).lerp(white, .45)); }
    },
    treehouse(x){   // giant trees with treehouses, rope bridges, mushrooms, fireflies
      const { T, th, tone, rnd, put, glow, deco, spot, plain, group, bin, anims, f } = x;
      const bark = tone("#6E4428"), leaves = [tone("#2F7A3E"), tone("#3E9B5A"), tone("#246B36")], wood = tone("#C98A4B"), rope = tone("#E2C48E");
      const tree = (px, pz, tr, h, house) => {
        put("cyl", px, h / 2, pz, tr, h, tr, bark);
        for (let j = 0; j < 3; j++){ const cr = 8 + rnd() * 6; put("ico", px + (rnd() - .5) * 8, h + (rnd() - .2) * 6, pz + (rnd() - .5) * 8, cr, cr * .8, cr, leaves[j], rnd() * 3); }
        if (house){ const y = h * .42, w = tr * 2 + 3.5; put("disc", px, y, pz, tr + 3.4, 3, tr + 3.4, wood); put("box", px, y + 2, pz, w, 3.4, w, tone("#E0A86A")); put("cone", px, y + 5.2, pz, w * .82, 3, w * .82, tone(th.accent), Math.PI / 8);
          for (const sd of [-1, 1]) glow("box", px + sd * (w / 2 + .05), y + 2.2, pz, .1, 1.1, 1.1, tone(th.neon2)); put("box", px + w / 2 + .6, y / 2, pz, .15, y, .9, wood); }
      };
      for (let i = 0; i < 46 * deco + 6; i++){ const p = spot(8, 120); if (p) tree(p[0], p[1], 2 + rnd() * 2.2, 26 + rnd() * 20, !plain && i % 4 === 0); }
      for (let s = 6, i = 0; s < T.L; s += 22, i++){ const p = T.pt(s, (i % 2 ? 1 : -1) * (OUTER + 6 + rnd() * 4), 0); if (T.clear(p[0], p[2], 3)) tree(p[0], p[2], 1.6 + rnd(), 24 + rnd() * 10, false); }
      for (let i = 0; i < 50 * deco; i++){ const p = spot(1.5, 60); if (!p) continue; const s = .6 + rnd() * .8; put("cyl", p[0], .4 * s, p[1], .2 * s, .8 * s, .2 * s, tone("#F2E6D0")); put("hemi", p[0], .75 * s, p[1], .7 * s, .5 * s, .7 * s, tone([th.accent, "#FF5C8A", "#FFE45C"][i % 3])); }
      T.humps.forEach((hp) => {   // rope bridges: posts, two ropes each side, a creek below
        for (let d = -hp.half; d <= hp.half; d += 3) for (const sd of [-1, 1]){ const p = T.pt(hp.sc + d, sd * (OUTER - .3), 0); put("box", p[0], p[1] + .75, p[2], .24, 1.5, .24, tone("#4A3220")); }
        for (let d = -hp.half; d < hp.half; d += T.step) for (const sd of [-1, 1]){ tw(x.G, T, hp.sc + d, hp.sc + d + T.step, sd * (OUTER - .3), 1.28, 1.4, rope); tw(x.G, T, hp.sc + d, hp.sc + d + T.step, sd * (OUTER - .3), .7, .8, rope); }
        const c0 = T.pt(hp.sc, 0, 0); put("box", c0[0], .03, c0[2], 70, .05, hp.half * 1.1, tone("#2E6E7A"), T.head(hp.sc));
      });
      if (!plain){   // fireflies drift and glow softly
        const N = 140, pos = new Float32Array(N * 3), base = [];
        for (let i = 0; i < N; i++){ const bx = T.box.x0 - 30 + rnd() * (T.box.x1 - T.box.x0 + 60), bz = T.box.z0 - 30 + rnd() * (T.box.z1 - T.box.z0 + 60); base.push([bx, 1 + rnd() * 7, bz, rnd() * 6]); }
        const g = bin.add(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const m = bin.add(new THREE.PointsMaterial({ color:tone(th.neon), size:f.glow ? .9 : .6, map:x.dot, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }));
        const pts = new THREE.Points(g, m); pts.frustumCulled = false; group.add(pts);
        anims.push((t) => { base.forEach((b, i) => { pos[i * 3] = b[0] + Math.sin(t * .5 + b[3]) * 2; pos[i * 3 + 1] = b[1] + Math.sin(t * .8 + b[3] * 2) * .6; pos[i * 3 + 2] = b[2] + Math.cos(t * .4 + b[3]) * 2; }); g.attributes.position.needsUpdate = true; m.opacity = .7 + .25 * Math.sin(t * 1.4); });
      }
    },
    pinwheel(x){   // meadow with flower beds, turning pinwheels, grass tufts
      const { T, th, tone, rnd, put, deco, spot, group, bin, anims, mats } = x;
      const FL = ["#FF5C8A", "#FFE45C", "#B48CFF", "#FFFFFF", "#FF9F43"].map(tone);
      for (let i = 0; i < 34 * deco; i++){ const p = spot(4, 110); if (!p) continue; const r = 2.4 + rnd() * 2.4; put("disc", p[0], .06, p[1], r, 1, r, tone("#7A5232")); for (let j = 0; j < 10 + r * 3; j++){ const a = rnd() * 6.3, d = rnd() * (r - .4), fx = p[0] + Math.cos(a) * d, fz = p[1] + Math.sin(a) * d; put("cyl", fx, .45, fz, .06, .8, .06, tone("#3E8E46")); put("sph", fx, .95, fz, .3, .24, .3, FL[(i + j) % 5]); } }
      const bg = Geo(), cols = [th.neon2, th.neon, th.accent, th.wall].map(tone);   // one shared pinwheel head, spun per pinwheel
      for (let b = 0; b < 4; b++){ const a = b * Math.PI / 2; bg.tri([0, 0, 0], [Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0], [Math.cos(a + .85) * 1.05, Math.sin(a + .85) * 1.05, .25], cols[b]); }
      bg.add(x.tpl.sph, 0, 0, .1, 0, .22, .22, .22, tone("#FFFFFF"));
      const blade = bin.add(bg.build()), spinners = [];
      const pin = (px, pz, h, sc, hd) => { put("cyl", px, h / 2, pz, .12 * sc, h, .12 * sc, tone("#FFFFFF")); const m = new THREE.Mesh(blade, mats.stat); m.position.set(px, h, pz); m.rotation.y = hd; m.scale.setScalar(sc); group.add(m); spinners.push(m); };
      for (let i = 0; i < 22 * deco + 4; i++){ const s = (i + rnd() * .5) / (22 * deco + 4) * T.L, sd = i % 2 ? 1 : -1, p = T.pt(s, sd * (OUTER + 3 + rnd() * 8), 0); if (T.clear(p[0], p[2], 1.5)) pin(p[0], p[2], 6 + rnd() * 3, 1.9, T.head(s)); }
      for (let i = 0; i < 8; i++){ const p = spot(25, 200); if (p) pin(p[0], p[1], 20, 5, rnd() * 6); }
      for (let s = 0; s < T.L; s += 1.6) for (const sd of [-1, 1]){ if (rnd() < .35 * (2 - deco)) continue; const p = T.pt(s, sd * (OUTER + 1.2 + rnd() * 1.6), -ROAD_Y); if (!T.clear(p[0], p[2], .6)) continue; put("sph", p[0], .45, p[2], .34, .28, .34, FL[Math.floor(rnd() * 5)]); }   // flower borders along the road
      anims.push((t, dt, windy) => spinners.forEach((m, i) => { m.rotation.z += dt * (1.3 + (i % 3) * .5) * (windy ? 2 : 1); }));
      for (let i = 0; i < 130 * deco; i++){ const p = spot(1, 90); if (p) put("cone", p[0], .35, p[1], .25, .7, .25, tone(i % 2 ? "#3E9E4E" : "#58B860")); }
    },
  };

  /* ---------- build one track's world: road, start gate, props, hazards, coins, sky, lights ---------- */
  function buildWorld(c, T, level){
    const th = K.theme(c), f = K.fx(c), tone = toner(c), plain = !!c.plain, deco = (plain ? .35 : 1) * (c.big ? 1.3 : 1);   // a big loop gets more scenery
    const wname = STYLE[c.world] ? c.world : "space", st = STYLE[wname];
    const bin = Bin(), group = new THREE.Group(), anims = [], rnd = rng(9001 + level * 977 + wname.length * 131);
    const tpl = templates(), G = Geo(), Gl = Geo(), F = Geo(), dot = bin.add(dotTex());
    const mats = {
      stat:bin.add(new THREE.MeshLambertMaterial({ vertexColors:true, side:THREE.DoubleSide })),
      glow:bin.add(new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide })),
      far:bin.add(new THREE.MeshLambertMaterial({ vertexColors:true, fog:false, emissive:0x1a1a1a })),
    };
    const mk = (geo) => (k, x, y, z, sx, sy, sz, col, ry, rx, rz) => geo.add(tpl[k], x, y, z, ry, sx, sy, sz, col, rx, rz);
    const put = mk(G), glow = mk(Gl), far = mk(F);
    const spot = (m, spread) => { for (let k = 0; k < 12; k++){ const x = T.box.x0 - spread + rnd() * (T.box.x1 - T.box.x0 + spread * 2), z = T.box.z0 - spread + rnd() * (T.box.z1 - T.box.z0 + spread * 2); if (T.clear(x, z, m)) return [x, z]; } return null; };
    const n = T.n, step = T.step;

    // the road ribbon: surface, center dashes, curbs, shoulders, a solid slab underneath, neon edges, rails
    const cRoad = tone(st.road), cRoad2 = cRoad.clone().multiplyScalar(.9), cDash = tone(st.dash), cSh = tone(st.shoulder), cUnder = tone(st.under), cEdge = tone(th.neon);
    const curbs = (st.curb === "rainbow" ? RAINBOW : st.curb).map(tone), plank = [tone("#B07A47"), tone("#8E5E34")], lw = f.glow ? .55 : .3;
    const rail = st.rail && st.rail !== "glow" ? tone(st.rail) : null;
    for (let i = 0; i < n; i++){
      const s0 = i * step, s1 = s0 + step, hp = T.humpAt(s0 + step / 2), rope = hp && hp.kind === "rope", cb = curbs[Math.floor(i / 2) % curbs.length];
      tq(G, T, s0, s1, -HALF, HALF, 0, rope ? plank[i % 2] : (i % 8 < 4 ? cRoad : cRoad2));
      if (!rope && i % 6 < 3) tq(G, T, s0, s1, -.22, .22, .015, cDash);
      tq(G, T, s0, s1, HALF - .9, HALF, .02, cb); tq(G, T, s0, s1, -HALF, -HALF + .9, .02, cb);
      tq(G, T, s0, s1, HALF, OUTER, -.03, rope ? plank[(i + 1) % 2] : cSh); tq(G, T, s0, s1, -OUTER, -HALF, -.03, rope ? plank[(i + 1) % 2] : cSh);
      tw(G, T, s0, s1, OUTER, -1, -.03, cUnder); tw(G, T, s0, s1, -OUTER, -1, -.03, cUnder); tq(G, T, s0, s1, -OUTER, OUTER, -1, cUnder);
      tq(Gl, T, s0, s1, HALF, HALF + lw, .03, cEdge); tq(Gl, T, s0, s1, -HALF - lw, -HALF, .03, cEdge);
      if (st.rail === "glow"){ tw(Gl, T, s0, s1, OUTER, -.03, .8, tone(th.neon2)); tw(Gl, T, s0, s1, -OUTER, -.03, .8, tone(th.neon2)); tq(Gl, T, s0, s1, -.8, .8, -1.02, tone(th.neon)); }
      else if (rail && !hp){ tw(G, T, s0, s1, OUTER, -.03, .5, rail); tw(G, T, s0, s1, -OUTER, -.03, .5, rail); }
    }
    // checkered start/finish line and the gate over it
    const black = tone("#15131F"), white = tone("#FFFFFF");
    for (let r = 0; r < 2; r++) for (let k = 0; k < 10; k++){ const o0 = -HALF + k * 1.4; tq(G, T, r * 1.2, r * 1.2 + 1.2, o0, o0 + 1.4, .025, (r + k) % 2 ? black : white); }
    const hd0 = T.head(1.2), gc = T.pt(1.2, 0, 0);
    for (const sd of [-1, 1]){ const g = T.pt(1.2, sd * (OUTER + .8), 0); put("box", g[0], g[1] + 3.6, g[2], .8, 7.2, .8, tone(th.wall)); glow("box", g[0], g[1] + 3.6, g[2], .9, 6.6, .25, tone(th.neon2), hd0); }
    put("box", gc[0], gc[1] + 7.4, gc[2], 2 * OUTER + 2.8, 1.6, .5, white, hd0);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 14; k++){ const p = T.pt(.9, -OUTER - .7 + (k + .5) * (2 * OUTER + 1.4) / 14, 7 + r * .7); put("box", p[0], p[1], p[2], (2 * OUTER + 1.4) / 14, .7, .12, (r + k) % 2 ? black : white, hd0); }
    glow("box", gc[0], gc[1] + 6.5, gc[2], 2 * OUTER + 2.8, .18, .55, cEdge, hd0);
    // pillars under raised road (ground worlds), skipping where another part of the road passes below
    if (st.ground) for (let i = 0; i < n; i += Math.round(12 / step)){
      if (T.P[i].y < 1.6) continue;
      for (const sd of [-1, 1]){
        const q = T.pt(i * step, sd * (OUTER - 1), 0); let ok = true;
        for (let j = 0; j < n && ok; j += 2) if (Math.abs(wrapS((j - i) * step, T.L)) > 30 && (T.P[j].x - q[0]) ** 2 + (T.P[j].z - q[2]) ** 2 < (OUTER + 2) ** 2) ok = false;
        if (ok) put("cyl", q[0], (q[1] - 1) / 2, q[2], .7, q[1] - 1, .7, cUnder);
      }
    }
    if (st.ground) put("box", 0, -.5, 0, 1800, 1, 1800, tone(st.ground));
    // the jump ramp (striped wedge with a glowing lip)
    if (T.ramp){
      const r = T.ramp, w = HALF - .6, segs = 6, acc = tone(th.accent), dark = tone(st.under);
      for (let k = 0; k < segs; k++){
        const s0 = r.s + r.len * k / segs, s1 = r.s + r.len * (k + 1) / segs, h0 = r.h * k / segs, h1 = r.h * (k + 1) / segs;
        G.quad(T.pt(s0, -w, h0 + .01), T.pt(s0, w, h0 + .01), T.pt(s1, w, h1 + .01), T.pt(s1, -w, h1 + .01), k % 2 ? acc : white);
        for (const sd of [-1, 1]) G.quad(T.pt(s0, sd * w, 0), T.pt(s0, sd * w, h0), T.pt(s1, sd * w, h1), T.pt(s1, sd * w, 0), dark);
      }
      const e = r.s + r.len; G.quad(T.pt(e, -w, 0), T.pt(e, w, 0), T.pt(e, w, r.h), T.pt(e, -w, r.h), dark);
      Gl.quad(T.pt(e - .45, -w, r.h * (1 - .45 / r.len) + .03), T.pt(e - .45, w, r.h * (1 - .45 / r.len) + .03), T.pt(e, w, r.h + .03), T.pt(e, -w, r.h + .03), cEdge);
    }

    const ctx = { T, th, f, tone, rnd, put, glow, far, deco, spot, plain, G, Gl, group, bin, anims, mats, tpl, dot };
    PROPS[wname](ctx);

    // hazards, pads and power-ups: one shared geometry per kind
    const items = planItems(T, level, rnd);
    const IG = {}, ig = (key, build) => IG[key] || (IG[key] = (() => { const g = Geo(); build(g); return bin.add(g.build()); })());
    const soft = wname === "space" || wname === "sky";
    const padTex = bin.add(chevTex()), padGeo = bin.add(new THREE.PlaneGeometry(3.4, 4.4).rotateX(-Math.PI / 2).rotateY(Math.PI));
    const padMat = bin.add(new THREE.MeshBasicMaterial({ map:padTex, color:tone(th.accent), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }));
    const puddleGeo = bin.add(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2));
    const puddleMat = bin.add(new THREE.MeshStandardMaterial({ color:tone(wname === "space" ? "#B05CFF" : "#3B8BFF"), emissive:tone(wname === "space" ? "#6A2AB0" : "#1E5AB0"), emissiveIntensity:.5, roughness:.12, metalness:.2, transparent:true, opacity:.88 }));
    const puddleMat2 = bin.add(new THREE.MeshBasicMaterial({ color:tone("#CFE8FF"), transparent:true, opacity:.45, depthWrite:false }));
    const powGeo = { zoom:bin.add(new THREE.OctahedronGeometry(.75, 0)), shield:bin.add(new THREE.IcosahedronGeometry(.72, 1)), magnet:bin.add(new THREE.TorusGeometry(.5, .2, 8, 18, Math.PI).rotateZ(Math.PI)) };
    const powMat = {}, haloMat = {};
    Object.keys(POWER).forEach((k) => { const col = tone(POWER[k].color); powMat[k] = bin.add(new THREE.MeshStandardMaterial({ color:col, emissive:col, emissiveIntensity:f.glow ? .9 : .55, roughness:.3, flatShading:true })); haloMat[k] = bin.add(new THREE.SpriteMaterial({ map:dot, color:col, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, opacity:.75 })); });
    items.forEach((it, id) => {
      it.id = id; it.wob = 0; it.hidden = 0; let m;
      if (it.kind === "cone") m = new THREE.Mesh(ig("cone", (g) => { g.add(tpl.box, 0, .06, 0, 0, 1.1, .12, 1.1, tone("#D9541E")); g.add(tpl.cone, 0, .75, 0, 0, .55, 1.3, .55, tone("#FF7A2F")); g.add(tpl.cyl, 0, .8, 0, 0, .3, .18, .3, white); }), mats.stat);
      else if (it.kind === "bale") m = new THREE.Mesh(ig("bale", (g) => { if (soft){ g.add(tpl.cyl, 0, .85, 0, 0, .95, 1.7, .95, tone(th.neon2)); g.add(tpl.cyl, 0, .45, 0, 0, 1, .16, 1, white); g.add(tpl.cyl, 0, 1.25, 0, 0, 1, .16, 1, white); } else { g.add(tpl.cyl, 0, 1.05, 0, 0, 1.05, 1.9, 1.05, tone("#E8C35A"), 0, Math.PI / 2); for (const sd of [-.5, .5]) g.add(tpl.cyl, sd, 1.05, 0, 0, 1.09, .14, 1.09, tone("#B88A2E"), 0, Math.PI / 2); } }), mats.stat);
      else if (it.kind === "slider"){ m = new THREE.Group(); const b = new THREE.Mesh(ig("slider", (g) => { g.add(tpl.cyl, 0, 0, 0, 0, .95, 1.8, .95, tone(th.wall), 0, Math.PI / 2); for (const sd of [-.6, 0, .6]) g.add(tpl.cyl, sd, 0, 0, 0, 1, .16, 1, tone(sd ? white : th.accent), 0, Math.PI / 2); }), mats.stat); b.position.y = .95; b.rotation.y = Math.PI / 2; m.add(b); m.userData.roll = b; }
      else if (it.kind === "puddle"){ m = new THREE.Mesh(puddleGeo, puddleMat); m.scale.set(2.3, 1, 1.7); const in2 = new THREE.Mesh(puddleGeo, puddleMat2); in2.position.y = .015; in2.scale.setScalar(.45); m.add(in2); m.userData.ring = in2; }
      else if (it.kind === "bumps") m = new THREE.Mesh(ig("bumps", (g) => { g.add(tpl.box, 0, .03, 0, 0, HALF * 2 - .4, .06, 4.4, tone(th.wall).multiplyScalar(.7)); for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) g.add(tpl.hemi, -5.5 + k * 2.2 + r * 1.1, .05, r ? 1.1 : -1.1, 0, .55, .3, .55, tone(k % 2 ? th.wall : th.neon2)); }), mats.stat);
      else if (it.kind === "pad"){ m = new THREE.Mesh(padGeo, padMat); tq(G, T, it.s - 2.3, it.s + 2.3, it.off - 1.8, it.off + 1.8, .01, tone(th.accent).multiplyScalar(.45)); }
      else { m = new THREE.Group(); const gem = new THREE.Mesh(powGeo[it.pw], powMat[it.pw]); m.add(gem); const halo = new THREE.Sprite(haloMat[it.pw]); halo.scale.setScalar(2.6); m.add(halo); m.userData.gem = gem; m.userData.halo = halo; }
      T.pt(it.s, it.off, it.kind === "pad" ? .04 : 0, m.position); m.rotation.y = T.head(it.s); it.baseY = m.position.y; it.mesh = m; group.add(m);
    });

    // star coins: one instanced mesh, spun and hidden per coin each frame
    const coins = planCoins(T, level, rnd, items), sh = new THREE.Shape();
    for (let i = 0; i < 10; i++){ const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .32 : .75; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const coinGeo = bin.add(new THREE.ExtrudeGeometry(sh, { depth:.18, bevelEnabled:false })); coinGeo.center();
    const coinMat = bin.add(new THREE.MeshStandardMaterial({ color:0xFFD23F, emissive:0xFF9F1C, emissiveIntensity:f.glow ? .75 : .45, roughness:.3, metalness:.35 }));
    const coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, Math.max(1, coins.length)); coinMesh.frustumCulled = false; group.add(coinMesh);
    coins.forEach((co) => { co.pos = new THREE.Vector3(); T.pt(co.s, co.off, 1.15, co.pos); });

    // sky dome (top color, horizon, fog below), lights, stars
    const fogC = tone(th.fog), top = tone(th.sky[0]), hor = tone(th.sky[1]);
    const dome = bin.add(new THREE.SphereGeometry(900, 24, 14)), dc = [], pa = dome.attributes.position;
    for (let i = 0; i < pa.count; i++){ const y = pa.getY(i) / 900, col = y > .04 ? hor.clone().lerp(top, Math.min(1, (y - .04) * 1.7)) : fogC.clone().lerp(hor, Math.max(0, y / .04)); dc.push(col.r, col.g, col.b); }
    dome.setAttribute("color", new THREE.Float32BufferAttribute(dc, 3));
    group.add(new THREE.Mesh(dome, bin.add(new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.BackSide, fog:false, depthWrite:false }))));
    group.add(new THREE.HemisphereLight(tone("#FFFFFF").lerp(hor, .35), fogC, .62));
    const sun = new THREE.DirectionalLight(0xffffff, .55); sun.position.set(60, 120, 40); group.add(sun);
    if (wname === "space" || f.starry){
      const twinkle = [];
      for (let g = 0; g < 2; g++){
        const N = wname === "space" ? 380 : 160, pos = new Float32Array(N * 3);
        for (let i = 0; i < N; i++){ const a = rnd() * Math.PI * 2, y = wname === "space" ? rnd() * 2 - 1 : .15 + rnd() * .8, r = Math.sqrt(1 - y * y); pos.set([Math.cos(a) * r * 800, y * 800, Math.sin(a) * r * 800], i * 3); }
        const geo = bin.add(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const m = bin.add(new THREE.PointsMaterial({ color:g ? tone(th.neon) : 0xffffff, size:2.4 * Math.min(2, devicePixelRatio || 1), sizeAttenuation:false, transparent:true, fog:false, depthWrite:false }));
        group.add(new THREE.Points(geo, m)); twinkle.push(m);
      }
      anims.push((t) => { twinkle[0].opacity = .6 + .35 * Math.sin(t * 1.2); twinkle[1].opacity = .6 + .35 * Math.sin(t * 1.2 + 2.1); });
    }

    if (G.size) group.add(new THREE.Mesh(bin.add(G.build()), mats.stat));
    if (Gl.size) group.add(new THREE.Mesh(bin.add(Gl.build()), mats.glow));
    if (F.size) group.add(new THREE.Mesh(bin.add(F.build()), mats.far));
    tpl.dispose();

    const dm = new THREE.Object3D();
    return {
      group, bin, items, coins, coinMesh, fog:fogC, fogNear:st.fog[0], fogFar:st.fog[1],
      /* animate the world: scrolling pads, wobbling hazards, sliding barrels, spinning power-ups and coins */
      update(t, dt, windy, finale, kartAt){
        padTex.offset.y -= dt * 1.4;
        items.forEach((it) => {
          const m = it.mesh;
          if (it.wob > 0){ it.wob = Math.max(0, it.wob - dt * 1.6); m.rotation.z = Math.sin(t * 22) * .3 * it.wob; }
          if (it.kind === "slider"){ it.off = it.amp * Math.sin(t * it.w + it.ph); T.pt(it.s, it.off, 0, m.position); m.userData.roll.rotation.x = -it.off * 1.05; }
          else if (it.kind === "puddle") m.userData.ring.scale.setScalar(.45 + .12 * Math.sin(t * 2 + it.id));
          else if (it.kind === "power"){ it.hidden = Math.max(0, it.hidden - dt); m.visible = it.hidden <= 0; const g = m.userData.gem; g.rotation.y += dt * 2.2; g.position.y = 1.4 + Math.sin(t * 2.6 + it.id) * .25; const p = 1 + .12 * Math.sin(t * 4 + it.id); g.scale.setScalar(p); m.userData.halo.position.y = g.position.y; m.userData.halo.scale.setScalar(2.4 * p); }
        });
        coins.forEach((co, i) => {
          const on = !co.got && (!co.finale || finale), sc = on ? (co.finale ? 1.6 : 1) * (co.fly > 0 ? 1 - co.fly * .6 : 1) : 0;
          if (co.fly > 0 && kartAt) dm.position.lerpVectors(co.pos, kartAt, co.fly); else dm.position.copy(co.pos);
          if (co.finale) dm.position.y += .4;
          dm.rotation.set(0, t * 3 + co.s * .05, 0); dm.scale.setScalar(sc || 1e-4); dm.updateMatrix(); coinMesh.setMatrixAt(i, dm.matrix);
        });
        coinMesh.instanceMatrix.needsUpdate = true;
        anims.forEach((fn) => fn(t, dt, windy));
      },
    };
  }

  /* ---------- karts: shared parts, then one merged body per kart plus spinning/steering wheels ---------- */
  function kartKit(c, bin){
    const f = K.fx(c), th = K.theme(c), tpl = bin.add(templates()), dot = bin.add(dotTex()), C = (h) => new THREE.Color(h);
    const wg = Geo(); wg.add(tpl.cyl, 0, 0, 0, 0, .46, .42, .46, C("#22202E"), 0, Math.PI / 2); wg.add(tpl.cyl, 0, 0, 0, 0, .21, .44, .21, C("#E9E6F5"), 0, Math.PI / 2);
    return {
      f, th, tpl, dot, bin,
      wheel:bin.add(wg.build()),
      mat:bin.add(new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.5, metalness:.08 })),
      edge:bin.add(new THREE.MeshBasicMaterial({ color:th.neon })),
      flameGeo:bin.add(new THREE.ConeGeometry(.2, 1, 8).rotateX(-Math.PI / 2).translate(0, 0, -.5)),
      flameMat:bin.add(new THREE.MeshBasicMaterial({ color:th.accent, transparent:true, opacity:.85, blending:THREE.AdditiveBlending, depthWrite:false })),
      under:bin.add(new THREE.PlaneGeometry(2.8, 3.8).rotateX(-Math.PI / 2)),
      shadow:bin.add(new THREE.MeshBasicMaterial({ map:dot, color:0x000000, transparent:true, opacity:.45, depthWrite:false })),
      bubble:bin.add(new THREE.SphereGeometry(2.1, 20, 14)),
      bubbleMat:bin.add(new THREE.MeshBasicMaterial({ color:POWER.shield.color, transparent:true, opacity:.22, blending:THREE.AdditiveBlending, depthWrite:false })),
      magRing:bin.add(new THREE.TorusGeometry(2, .09, 6, 40).rotateX(Math.PI / 2)),
      magMat:bin.add(new THREE.MeshBasicMaterial({ color:POWER.magnet.color, transparent:true, opacity:.7, blending:THREE.AdditiveBlending, depthWrite:false })),
    };
  }
  function makeKart(kit, spec, scale){
    const { tpl, f, bin } = kit, C = (h) => new THREE.Color(h);
    const root = new THREE.Group(), body = new THREE.Group(); root.rotation.order = "YXZ"; root.add(body);
    const col = C(spec.color), dark = col.clone().multiplyScalar(.55), trim = C("#2A2638"), white = C("#F6F5FF"), skin = C(SKINS[spec.skin]), suit = col.clone().lerp(white, .35);
    const G = Geo(), A = (k, x, y, z, sx, sy, sz, cc, rx, ry) => G.add(tpl[k], x, y, z, ry || 0, sx, sy, sz, cc, rx || 0, 0);
    A("box", 0, .62, -.1, 1.7, .48, 2.5, col);            // chassis
    A("box", 0, .58, 1.4, 1.25, .36, .8, col);            // nose
    A("box", 0, .77, 1.5, .9, .1, .55, white);             // nose stripe
    A("box", 0, .42, 1.9, 1.95, .26, .3, trim);            // front bumper
    A("box", 0, .5, -1.45, 1.95, .3, .3, trim);            // rear bumper
    A("box", .98, .5, 0, .32, .34, 1, dark); A("box", -.98, .5, 0, .32, .34, 1, dark);   // side pods
    A("box", 0, 1.05, -.85, 1.05, .75, .22, trim);         // seat back
    A("box", .6, 1.2, -1.3, .12, .55, .12, trim); A("box", -.6, 1.2, -1.3, .12, .55, .12, trim);
    A("box", 0, 1.5, -1.35, 1.95, .12, .55, dark);         // rear wing
    A("cyl", .38, .55, -1.72, .1, .4, .1, C("#B9B6C8"), Math.PI / 2); A("cyl", -.38, .55, -1.72, .1, .4, .1, C("#B9B6C8"), Math.PI / 2);
    A("cyl", 0, 1.18, -.4, .36, .72, .3, suit);            // driver: body, arms, wheel
    A("cyl", .34, 1.2, .15, .09, .7, .09, suit, 1.25); A("cyl", -.34, 1.2, .15, .09, .7, .09, suit, 1.25);
    A("cyl", 0, 1.08, .55, .3, .6, .3, trim, 1.1);
    A("sph", 0, 1.78, -.35, .36, .38, .36, skin);          // round head
    A("hemi", 0, 1.8, -.37, .45, .48, .47, white);         // helmet with a colored stripe and a dark visor
    A("hemi", 0, 1.8, -.37, .13, .5, .49, col);
    A("box", 0, 1.76, -.02, .5, .16, .08, C("#1A1830"));
    body.add(new THREE.Mesh(bin.add(G.build()), kit.mat));
    const wheels = [], steer = [];
    [[.98, .9, 1], [-.98, .9, 1], [.98, -.95, 0], [-.98, -.95, 0]].forEach(([x, z, front]) => {
      const w = new THREE.Mesh(kit.wheel, kit.mat); wheels.push(w);
      if (front){ const p = new THREE.Group(); p.position.set(x, .46, z); p.add(w); body.add(p); steer.push(p); } else { w.position.set(x, .46, z); body.add(w); }
    });
    if (f.glow){ const E = Geo(), ec = C("#FFFFFF"); [[.86, .87, -.1, .07, .07, 2.5], [-.86, .87, -.1, .07, .07, 2.5], [0, .77, 1.82, 1.25, .07, .07], [0, 1.57, -1.35, 1.95, .06, .06]].forEach(([x, y, z, a, b, d]) => E.add(tpl.box, x, y, z, 0, a, b, d, ec)); body.add(new THREE.Mesh(bin.add(E.build()), kit.edge)); }
    const flames = [-.38, .38].map((x) => { const m = new THREE.Mesh(kit.flameGeo, kit.flameMat); m.position.set(x, .55, -1.92); m.visible = false; body.add(m); return m; });
    const under = new THREE.Mesh(kit.under, f.glow ? bin.add(new THREE.MeshBasicMaterial({ map:kit.dot, color:spec.color, transparent:true, opacity:.6, blending:THREE.AdditiveBlending, depthWrite:false })) : kit.shadow); under.position.y = .03; root.add(under);
    const bubble = new THREE.Mesh(kit.bubble, kit.bubbleMat); bubble.position.y = 1.1; bubble.visible = false; root.add(bubble);
    root.scale.setScalar(scale);
    return { root, body, wheels, steer, flames, bubble, spec, name:spec.name, color:spec.color, scale, r:1.1 * scale,
      pos:new THREE.Vector3(), y:0, heading:0, pitch:0, speed:0, s:0, prog:0, idx:0, off:0, steerV:0, air:false, vy:0, airT:0, lift:0,
      wobble:0, spinT:0, squash:0, boostT:0, zoom:0, shieldT:0, magT:0, bumpy:false, cd:{}, nm:{}, finished:false };
  }
  function labelSprite(bin, text, color){
    let tex = null;
    const draw = () => { const cv = document.createElement("canvas"); cv.width = 160; cv.height = 56; const x = cv.getContext("2d");
      x.fillStyle = "rgba(10,6,30,.72)"; x.beginPath(); x.moveTo(16, 6); x.arcTo(156, 6, 156, 50, 12); x.arcTo(156, 50, 4, 50, 12); x.arcTo(4, 50, 4, 6, 12); x.arcTo(4, 6, 156, 6, 12); x.closePath(); x.fill(); x.strokeStyle = color; x.lineWidth = 3; x.stroke();
      x.font = "24px " + K.FONT; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = color; x.fillText(text, 80, 30); return cv; };
    tex = bin.add(new THREE.CanvasTexture(draw()));
    if (document.fonts && document.fonts.load) document.fonts.load("24px Bungee").then(() => { tex.image = draw(); tex.needsUpdate = true; }).catch(() => {});
    const sp = new THREE.Sprite(bin.add(new THREE.SpriteMaterial({ map:tex, transparent:true, depthWrite:false }))); sp.scale.set(2.6, .91, 1); sp.position.y = 3.3; return sp;
  }

  /* Pooled 3D sparkles (one draw call): boost exhaust, pickups, magic trail, wind specks, the finale star shower. */
  function Sparks(bin, tex, max){
    const geo = bin.add(new THREE.BufferGeometry()), pos = new Float32Array(max * 3), col = new Float32Array(max * 3), list = [];
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const obj = new THREE.Points(geo, bin.add(new THREE.PointsMaterial({ size:.6, map:tex, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }))); obj.frustumCulled = false;
    for (let i = 0; i < max; i++) list.push({ life:0, max:1 });
    let next = 0;
    return { obj,
      emit(x, y, z, c, vx, vy, vz, life, grav){ const p = list[next]; next = (next + 1) % max; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.r = c.r; p.g = c.g; p.b = c.b; p.grav = grav || 0; },
      burst(v, c, n, sp){ for (let i = 0; i < n; i++){ const a = Math.random() * 6.28, u = Math.random() * 2 - 1, s = (sp || 6) * (.5 + Math.random() * .5), r = Math.sqrt(1 - u * u); this.emit(v.x, v.y, v.z, c, Math.cos(a) * r * s, Math.abs(u) * s + 1, Math.sin(a) * r * s, .7 + Math.random() * .4, 6); } },
      update(dt){ for (let i = 0; i < max; i++){ const p = list[i]; if (p.life > 0){ p.life -= dt; p.vy -= p.grav * dt; const d = 1 - 1.6 * dt; p.vx *= d; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const a = Math.max(0, p.life / p.max); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 3] = p.r * a; col[i * 3 + 1] = p.g * a; col[i * 3 + 2] = p.b * a; } else { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; } } geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; },
    };
  }

  /* ======================= the game ======================= */
  function run(c, canvas, hud, onEnd){
    const th = K.theme(c), f = K.fx(c), root = hud.root, RM = reduced();
    const laps = clamp(Math.round(c.count || 2), 1, 5), levels = clamp(Math.round(c.levels || 3), 1, 5);
    const startAt = clamp(Math.round(+c.startAt || 0), 0, levels - 1);   // first track to race (real index, so its ramp/rivals/finale match)
    const size = clamp(+c.size || 1, .8, 1.3), limit = c.seconds ? clamp(+c.seconds, 15, 900) : 0;
    const tops = TOP * K.speedMult(c) * (f.calm ? .88 : 1);
    const st = { paused:false, level:0, lap:1, place:4, state:"count", score:0, shown:0, chain:0, comboT:0, places:[], t:0, raceT:0, finale:false, clean:true, stars:0, starT:0 };
    let alive = true, ended = false, raf = 0, world = null, T = null, wait = 0, hudT = 0, hudBottom = 58, shake = 0, hintCd = 0, wrongT = 0, lastMult = 1;
    const timers = new Set(), later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (alive) fn(); }, ms); timers.add(id); };
    const finishOrder = [];

    /* renderer, scene, camera, kart parts */
    const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, powerPreference:"high-performance" });
    renderer.setPixelRatio(1);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(64, 1.6, .5, 1400);
    const runBin = Bin(), kit = kartKit(c, runBin), sparks = Sparks(runBin, kit.dot, 320); scene.add(sparks.obj);

    /* the 2D overlay (score, combo meter, power-up timers, minimap, pop-ups, star rating) + touch buttons */
    const dom = [];
    const ui = document.createElement("canvas"); ui.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2";
    root.appendChild(ui); dom.push(ui);
    const uctx = ui.getContext("2d"), uiFit = K.fitCanvas(ui), pops = K.popups();
    const box = K.fitCanvas(canvas, (W, H) => { renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); });
    const input = { l:false, r:false, touch:false, ptr:null, pid:null };
    const btnCss = (extra) => "position:absolute;bottom:12px;z-index:3;width:68px;height:68px;padding:0;border-radius:14px;border:2px solid " + K.hexA(th.neon, .65) + ";background:rgba(10,6,30,.5);color:#fff;display:grid;place-items:center;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;cursor:pointer;" + extra;
    function mkBtn(html, extra, label, on){
      const b = document.createElement("button"); b.type = "button"; b.tabIndex = -1; b.innerHTML = html; b.setAttribute("aria-label", label); b.style.cssText = btnCss(extra);
      const up = () => { on(false); b.style.background = "rgba(10,6,30,.5)"; };
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); input.touch = true; try { b.setPointerCapture(e.pointerId); } catch(_){} on(true); b.style.background = K.hexA(th.neon, .35); canvas.focus({ preventScroll:true }); });
      b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up); b.addEventListener("contextmenu", (e) => e.preventDefault());
      root.appendChild(b); dom.push(b); return b;
    }
    const arrow = (d) => '<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><path d="' + (d < 0 ? "M20 5 L8 15 L20 25 Z" : "M10 5 L22 15 L10 25 Z") + '" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
    mkBtn(arrow(-1), "left:12px", "Steer left", (v) => { input.l = v; });
    mkBtn(arrow(1), "right:12px", "Steer right", (v) => { input.r = v; });
    const bBoost = mkBtn('<span style="font:400 15px/1 ' + K.FONT + '">Zoom</span>', "right:90px;width:84px;height:60px;display:none;border-color:" + K.hexA(POWER.zoom.color, .9), "Use zoom boost", (v) => { if (v) useZoom(P); });
    let boostLabel = "";
    const sizeButtons = () => { const small = (root.clientHeight || 400) < 300, s = small ? 64 : 72; dom.forEach((b) => { if (b.tagName === "BUTTON" && b !== bBoost){ b.style.width = b.style.height = s + "px"; } }); bBoost.style.right = (s + 22) + "px"; bBoost.style.width = (small ? 64 : 84) + "px"; bBoost.style.height = (small ? 48 : 60) + "px"; };
    sizeButtons(); addEventListener("resize", sizeButtons);
    // drag/hold on the game itself: steer toward the side of the screen you hold (and the kart drives itself)
    const cvDown = (e) => { input.touch = true; input.ptr = e.clientX; input.pid = e.pointerId; try { canvas.setPointerCapture(e.pointerId); } catch(_){} };
    const cvMove = (e) => { if (input.ptr != null && e.pointerId === input.pid) input.ptr = e.clientX; };
    const cvUp = (e) => { if (e.pointerId === input.pid) input.ptr = null; };
    canvas.addEventListener("pointerdown", cvDown); canvas.addEventListener("pointermove", cvMove); canvas.addEventListener("pointerup", cvUp); canvas.addEventListener("pointercancel", cvUp);
    const keys = K.keys(canvas);

    /* the four karts */
    const P = makeKart(kit, PLAYER, size); P.isPlayer = true;
    const magRing = new THREE.Mesh(kit.magRing, kit.magMat); magRing.position.y = .2; magRing.visible = false; P.root.add(magRing);
    const karts = [P];
    RIVALS.forEach((sp) => { const k = makeKart(kit, sp, 1); k.ai = { base:.8, lane:0, laneT:0, useT:0, skill:.5, seen:{} }; k.label = labelSprite(runBin, sp.name, sp.color); k.root.add(k.label); karts.push(k); });
    karts.forEach((k) => scene.add(k.root));

    /* ---------- tracks ---------- */
    function loadTrack(i){
      if (world){ scene.remove(world.group); world.bin.dispose(); }
      T = makeTrack(i, c); world = buildWorld(c, T, i); scene.add(world.group);
      scene.fog = new THREE.Fog(world.fog, world.fogNear, world.fogFar); scene.background = world.fog;
      st.level = i; st.state = "count"; st.raceT = 0; st.lap = 1; st.clean = true; st.finale = laps === 1 && i === levels - 1; finishOrder.length = 0;
      const grid = [[-4, -3, karts[1]], [-4, 3, karts[2]], [-10.5, -3, P], [-10.5, 3, karts[3]]];   // rivals up front, you in row two
      grid.forEach(([ds, off, k]) => resetKart(k, ds, off));
      karts.slice(1).forEach((k, j) => { const a = k.ai; a.base = Math.min(.97, [.78, .82, .86][j] + i * .03); a.lane = k.off; a.laneT = 1 + Math.random() * 2; a.skill = .45 + i * .08; a.seen = {}; });
      camH = P.heading; camTarget(camera.position); aimCam();
    }
    function resetKart(k, ds, off){
      k.prog = ds; k.s = mod(ds, T.L); k.off = off; T.pt(k.s, off, 0, k.pos); k.y = k.pos.y; k.heading = T.head(k.s); k.idx = Math.floor(k.s / T.step) % T.n;
      Object.assign(k, { speed:0, air:false, vy:0, lift:0, wobble:0, spinT:0, squash:0, boostT:0, zoom:0, shieldT:0, magT:0, steerV:0, cd:{}, nm:{}, finished:false, pitch:0 });
    }
    const NEW = ["", "New: puddles and bumpy patches!", "New: sliding barrels and a jump ramp!", "More of everything, go go go!", "The big one, good luck!"];
    function startRace(){
      const go = () => { if (alive && st.state === "count") st.state = "race"; };
      if (st.level > 0){ K.banner(root, "Track " + (st.level + 1), T.name + " · " + NEW[Math.min(st.level, 4)], 1500); later(() => K.countdown(root, go), 1600); }
      else K.countdown(root, go);
    }

    /* ---------- scoring: combo chain → x1..x4 multiplier ---------- */
    const mult = () => Math.min(4, 1 + Math.floor(st.chain / 6));
    function score(pts, chain, label, color){
      st.chain += chain; if (chain) st.comboT = 5;
      const m = mult(), got = pts * m; st.score += got;
      if (label) pop(label + (pts ? " +" + got : ""), color);
      if (m > lastMult) later(() => pop("Combo x" + m + "!", th.neon2, 30), 250);
      lastMult = m;
    }
    function breakChain(bumped){ if (bumped && st.chain >= 6) pop("Combo lost", "#FFFFFF"); st.chain = 0; st.comboT = 0; lastMult = 1; }
    const pv = new THREE.Vector3();
    let popSize = 22, popAt = 0, popStack = 0;
    function pop(text, color, px){   // pop-ups above the kart; quick ones stack upward instead of overlapping
      const now = performance.now(); popStack = now - popAt < 650 ? (popStack + 1) % 4 : 0; popAt = now;
      pv.set(P.pos.x, P.y + 3.4 * size, P.pos.z).project(camera);
      pops.add((pv.x + 1) / 2 * uiFit.W + (Math.random() - .5) * 20, (1 - pv.y) / 2 * uiFit.H - popStack * 30 * Math.min(2, devicePixelRatio || 1), text, color || th.accent); popSize = px || 22;
    }

    /* ---------- driving ---------- */
    function project(k){   // nearest road sample near the last one → s, off (local search handles the figure-eight crossing)
      const n = T.n; let best = 1e18, bi = k.idx;
      for (let d = -14; d <= 14; d++){ const i = (k.idx + d + n) % n, p = T.P[i], dx = k.pos.x - p.x, dz = k.pos.z - p.z, dy = k.y - p.y; const e = dx * dx + dz * dz + dy * dy * .5; if (e < best){ best = e; bi = i; } }
      k.idx = bi; const p = T.P[bi], D = T.D[bi], R = T.R[bi], dx = k.pos.x - p.x, dz = k.pos.z - p.z;
      k.s = mod(bi * T.step + dx * D.x + dz * D.z, T.L); k.off = dx * R.x + dz * R.z;
    }
    function vertical(k, dt){   // follow the road, ride the ramp, fly, land with a squash
      const lift = T.lift(k.s, k.off), g = T.y(k.s) + lift;
      if (!k.air && T.ramp && k.lift > T.ramp.h * .6 && lift === 0 && k.speed > 6){ k.air = true; k.airT = 0; k.vy = 3 + k.speed * .24; }
      k.lift = lift;
      if (k.air){ k.airT += dt; k.vy -= 30 * dt; k.y += k.vy * dt; if (k.y <= g){ k.y = g; k.air = false; k.squash = 1; sparks.burst(pv.set(k.pos.x, k.y + .3, k.pos.z),new THREE.Color(th.neon), 10, 5); if (k === P && k.airT > .35 && st.state === "race") score(30, 2, "Big air!", th.neon); } }
      else k.y = g;
    }
    function drivePlayer(dt){
      const k = P, hT = T.head(k.s);
      if (keys.u || keys.d) input.touch = false;
      if (keys.take("act")) useZoom(k);
      let steerIn, gas, brake = false;
      if (k.finished || st.state !== "race"){ const want = hT + clamp(k.off, -4, 4) * .05; steerIn = -clamp(wrapA(want - k.heading) * 2, -1, 1); gas = k.speed < tops * .5; }
      else {
        let ptr = 0; if (input.ptr != null){ const r = canvas.getBoundingClientRect(); ptr = clamp((input.ptr - (r.left + r.width / 2)) / (r.width * .22), -1, 1); if (Math.abs(ptr) < .08) ptr = 0; }
        steerIn = clamp((keys.r ? 1 : 0) - (keys.l ? 1 : 0) + (input.r ? 1 : 0) - (input.l ? 1 : 0) + ptr, -1, 1);
        brake = keys.d; gas = keys.u || (input.touch && !brake);
      }
      const offRoad = Math.abs(k.off) > HALF + .4 && !k.air;
      const top = tops * (offRoad ? .55 : 1) * (k.bumpy ? .72 : 1) * (k.boostT > 0 ? 1.45 : 1);
      if (k.boostT > 0) k.speed = Math.max(k.speed, Math.min(top, k.speed + 45 * dt));
      if (gas && k.speed < top) k.speed += 24 * (1 - .5 * clamp(k.speed / tops, 0, 1)) * dt;
      else if (brake) k.speed -= (k.speed > 0 ? 34 : 14) * dt;
      else if (!gas) k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), 8 * dt);
      k.speed = Math.max(k.speed, -tops * .35);
      if (k.speed > top) k.speed -= Math.min(k.speed - top, (offRoad ? 40 : 18) * dt);
      k.steerV += (steerIn - k.steerV) * ease(input.touch ? 8 : 12, dt);
      const grip = clamp(Math.abs(k.speed) / 9, 0, 1) * (k.spinT > 0 ? .3 : 1);
      k.heading -= k.steerV * 1.9 * grip * (k.speed < 0 ? -1 : 1) * dt;
      const d = wrapA(hT - k.heading);   // gentle help toward the road direction (more for tap players)
      if (Math.abs(d) < 1.1 && k.speed > 2) k.heading += d * (input.touch ? .9 : .35) * dt * (1 - Math.abs(k.steerV) * .7);
      k.pos.x += Math.sin(k.heading) * k.speed * dt; k.pos.z += Math.cos(k.heading) * k.speed * dt;
      if (f.wind) k.pos.x += Math.sin(st.t * .4) * 1.4 * dt;
      const prevS = k.s; project(k); k.prog += wrapS(k.s - prevS, T.L);
      const lim = OUTER - 1.1 * k.scale;   // soft walls: slide along, never a hard stop
      if (Math.abs(k.off) > lim){ const ex = Math.abs(k.off) - lim, sg = Math.sign(k.off), R = T.R[k.idx]; k.pos.x -= R.x * sg * ex; k.pos.z -= R.z * sg * ex; k.off = sg * lim; k.heading += wrapA(hT - k.heading) * Math.min(1, 3 * dt); k.speed *= 1 - .6 * dt; }
      vertical(k, dt);
      if (st.state === "race" && !k.finished && Math.cos(wrapA(hT - k.heading)) < -.2 && k.speed > 3){ wrongT += dt; if (wrongT > 1.3 && st.t > hintCd){ K.banner(root, "Turn around!", null, 1100); hintCd = st.t + 5; } } else wrongT = 0;
    }
    function driveAI(k, dt){
      const a = k.ai;
      a.laneT -= dt; if (a.laneT <= 0){ a.lane = (Math.random() * 2 - 1) * (HALF - 1.6); a.laneT = 1.6 + Math.random() * 2.4; }
      const lapKey = Math.floor(k.prog / T.L);
      for (const it of world.items){   // look ahead: dodge hazards (sometimes), aim for pads and power-ups (sometimes)
        if (it.hidden > 0 || a.seen[it.id] === lapKey) continue;
        const ds = wrapS(it.s - k.s, T.L); if (ds < 5 || ds > 28) continue;
        a.seen[it.id] = lapKey;
        if (BAD[it.kind] || it.kind === "puddle"){ if (Math.abs(it.off - a.lane) < it.r + 1.6 && Math.random() < a.skill){ a.lane = clamp(it.off + (it.off > 0 ? -1 : 1) * (it.r + 2.8), -(HALF - 1.2), HALF - 1.2); a.laneT = 2.5; } }
        else if ((it.kind === "pad" || it.kind === "power") && Math.random() < .4){ a.lane = clamp(it.off, -(HALF - 1.2), HALF - 1.2); a.laneT = 2.5; }
      }
      const offV = clamp(a.lane - k.off, -1, 1) * 3.5; k.off += offV * dt;
      const gap = k.prog - P.prog;   // rubber band: close races that a kid can win
      const rb = P.finished ? 1 : gap > 0 ? 1 - clamp(gap / 70, 0, 1) * .22 : 1 + clamp(-gap / 70, 0, 1) * .14;
      let target = (k.finished || st.state !== "race" && st.state !== "done") ? tops * .5 : tops * a.base * rb;
      if (k.bumpy) target *= .72; if (k.boostT > 0) target *= 1.4;
      k.speed += clamp(target - k.speed, -16 * dt, 14 * dt);
      if (k.zoom > 0){ a.useT -= dt; if (a.useT <= 0) useZoom(k); }
      k.prog += k.speed * dt; k.s = mod(k.prog, T.L); T.pt(k.s, k.off, 0, k.pos);
      k.heading = T.head(k.s) - Math.atan2(offV, Math.max(4, k.speed)); k.steerV = clamp(offV * .35, -1, 1);
      vertical(k, dt);
      if (!k.finished && k.prog >= laps * T.L){ k.finished = true; finishOrder.push(k); }
    }
    function useZoom(k){ if (k.zoom <= 0 || k.finished || st.state !== "race") return; k.zoom--; k.boostT = 1.8; if (k === P) score(0, 1, "Zoom!", POWER.zoom.color); }
    function hit(k, it, slow, label){
      if (k.shieldT > 0){ k.shieldT = 0; it.wob = 1; sparks.burst(k.pos, new THREE.Color(POWER.shield.color), 18, 7); if (k === P) pop("Blocked!", POWER.shield.color); return; }
      k.speed *= slow; it.wob = 1;
      if (label === "Splash!") k.spinT = .9; else k.wobble = 1;
      if (k === P){ pop(label, "#FFFFFF"); breakChain(true);st.clean = false; shake = .5; }
    }
    function touchItems(k){   // everything uses track coordinates (s, off), so the overpass never confuses anything
      k.bumpy = false;
      for (const it of world.items){
        if (it.hidden > 0) continue;
        const ds = wrapS(k.s - it.s, T.L); if (Math.abs(ds) > 6) continue;
        const dOff = k.off - it.off, d2 = ds * ds + dOff * dOff, ready = st.t > (k.cd[it.id] || 0);
        if (it.kind === "power"){ if (d2 < (1.4 + k.r) ** 2 && k.y - T.y(k.s) < 3.5) grabPower(k, it); continue; }
        if (k.air) continue;
        if (BAD[it.kind]){
          const hr = it.r + k.r * .9;
          if (d2 < hr * hr && ready){ k.cd[it.id] = st.t + 1; hit(k, it, .45, "Oops!"); }
          else if (k === P && st.state === "race"){   // near miss: slipped past a hazard by a hair
            const prev = k.nm[it.id];
            if (prev != null && prev < 0 && ds >= 0 && ready && Math.abs(dOff) < hr + 1.8 && k.speed > 10){ k.cd[it.id] = st.t + 1; score(25, 2, "Near miss!", th.neon); }
            k.nm[it.id] = ds;
          }
        }
        else if (it.kind === "puddle"){ if (d2 < (it.r + k.r * .5) ** 2 && ready){ k.cd[it.id] = st.t + 1.5; hit(k, it, .6, "Splash!"); } }
        else if (it.kind === "bumps"){ if (Math.abs(ds) < 2.4 && Math.abs(k.off) < HALF + .5) k.bumpy = true; }
        else if (it.kind === "pad"){ if (Math.abs(ds) < 2.3 && Math.abs(dOff) < 1.8 + k.r * .5 && ready){ k.cd[it.id] = st.t + .6; k.boostT = Math.max(k.boostT, 1.3); if (k === P && st.state === "race") score(5, 1, "Boost!", th.accent); } }
      }
    }
    function grabPower(k, it){
      it.hidden = 6; sparks.burst(it.mesh.position.clone().setY(it.baseY + 1.4), new THREE.Color(POWER[it.pw].color), 18, 6);
      if (it.pw === "zoom"){ k.zoom = Math.min(2, k.zoom + 1); if (k.ai) k.ai.useT = 1 + Math.random() * 3; }
      else if (it.pw === "shield") k.shieldT = 8;
      else k.magT = 8;
      if (k === P && st.state === "race") score(15, 1, POWER[it.pw].label, POWER[it.pw].color);
    }
    const kartTop = new THREE.Vector3();
    function touchCoins(){   // coins fly into the kart; the magnet pulls from much farther
      if (st.state !== "race" || P.finished) return;
      kartTop.set(P.pos.x, P.y + 1.2, P.pos.z);
      const mag = P.magT > 0;
      world.coins.forEach((co) => {
        if (co.got || co.fly > 0 || (co.finale && !st.finale)) return;
        const ds = wrapS(P.s - co.s, T.L), dOff = P.off - co.off;
        if ((Math.abs(ds) < 1.5 + P.r * .5 && Math.abs(dOff) < 1.3 + P.r * .6 && P.y - T.y(P.s) < 2.6) || (mag && Math.abs(ds) < 10 && Math.abs(dOff) < 8)){
          co.fly = .001; score(co.finale ? 20 : 10, 1, null);
          if (Math.random() < .5 || co.finale) pop("+" + (co.finale ? 20 : 10) * mult(), "#FFD23F", 18);
        }
      });
    }
    function bumpKarts(){   // gentle side-by-side nudges, never a crash
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++){
        const a = karts[i], b = karts[j]; if (a.air || b.air) continue;
        const dp = a.prog - b.prog; if (Math.abs(dp) > 2.6) continue;
        const dOff = a.off - b.off, need = (a.r + b.r) * .85; if (Math.abs(dOff) >= need) continue;
        const push = (need - Math.abs(dOff)) / 2, sg = Math.sign(dOff) || 1;
        nudge(a, sg * push); nudge(b, -sg * push); (dp > 0 ? b : a).speed *= .97;
      }
    }
    function nudge(k, d){ if (k.ai){ k.off = clamp(k.off + d, -(HALF - .8), HALF - .8); k.ai.lane = clamp(k.off + Math.sign(d) * 1.5, -(HALF - 1.2), HALF - 1.2); } else { const R = T.R[k.idx]; k.pos.x += R.x * d; k.pos.z += R.z * d; k.off += d; } }

    /* ---------- laps, places, finishing ---------- */
    function rank(){ const key = (k) => k.finished ? 1e7 - finishOrder.indexOf(k) : k.prog; st.place = karts.slice().sort((a, b) => key(b) - key(a)).indexOf(P) + 1; }
    function checkLaps(){
      const lap = clamp(Math.floor(Math.max(0, P.prog) / T.L) + 1, 1, laps);
      if (lap > st.lap){
        st.lap = lap; world.coins.forEach((co) => { if (!co.finale){ co.got = false; co.fly = 0; } });
        if (lap === laps && st.level === levels - 1){ st.finale = true; K.banner(root, "Star sprint!", "Big stars are worth double!", 1500); }
        else K.banner(root, lap === laps ? "Final lap!" : "Lap " + lap, null, 1000);
      }
      if (!P.finished && P.prog >= laps * T.L){
        P.finished = true; finishOrder.push(P);
        const place = finishOrder.indexOf(P) + 1, last = st.level === levels - 1;
        st.places.push(place); st.stars = STARS[place - 1]; st.starT = 0;
        st.score += PLACE_BONUS[place - 1]; later(() => pop(ord(place) + " place +" + PLACE_BONUS[place - 1], th.accent, 26), 200);
        if (st.clean){ st.score += 200; later(() => pop("Clean race! +200", th.neon, 24), 900); }
        K.banner(root, ord(place) + " place!", last ? "All tracks done!" : "Next track!", 2600);
        sparks.burst(kartTop.set(P.pos.x, P.y + 1.5, P.pos.z), new THREE.Color(th.accent), 40, 9);
        st.state = "done"; wait = last ? 3.4 : 3;
      }
    }
    function nextTrack(){
      if (st.level + 1 >= levels){ st.state = "over"; if (!ended){ ended = true; const b = K.best(TYPE, st.score), names = st.places.map(ord);
        const played = names.length;   // fewer than levels when the run began on a later track (c.startAt)
        const text = (levels === 1 ? "You finished in " + names[0] + " place" : played === levels ? "You finished all " + levels + " tracks (" + names.join(", ") + ")"
          : played === 1 ? "You finished track " + levels + " in " + names[0] + " place" : "You finished tracks " + (levels - played + 1) + " to " + levels + " (" + names.join(", ") + ")") + " with " + fmt(st.score) + " points!" + (b.isNew ? " New best!" : "");
        onEnd({ won:true, text }); } return; }
      loadTrack(st.level + 1); startRace();
    }
    function timeUp(){ st.state = "over"; if (ended) return; ended = true; K.banner(root, "Time's up!", "So close!", 1600); onEnd({ won:false, text:"So close! The clock ran out on track " + (st.level + 1) + " with " + fmt(st.score) + " points, give it another go!" }); }

    /* ---------- per-frame look of a kart: wheels, steering, lean, wobble, spin, squash, flames, shield ---------- */
    function pose(k, dt){
      k.boostT = Math.max(0, k.boostT - dt); k.shieldT = Math.max(0, k.shieldT - dt); k.magT = Math.max(0, k.magT - dt);
      k.wobble *= Math.exp(-2.6 * dt); k.spinT = Math.max(0, k.spinT - dt); k.squash *= Math.exp(-7 * dt);
      const r = k.root; r.position.set(k.pos.x, k.y, k.pos.z); r.rotation.y = k.heading;
      const along = Math.cos(wrapA(k.heading - T.head(k.s))), pitch = k.air ? -.16 : -Math.atan((T.slope(k.s) + (k.lift > 0 ? T.ramp.h / T.ramp.len : 0)) * along);
      k.pitch += (pitch - k.pitch) * ease(10, dt); r.rotation.x = k.pitch;
      const sp = k.spinT > 0 ? 1 - k.spinT / .9 : 1, b = k.body;
      b.rotation.y = k.spinT > 0 ? Math.PI * 2 * (1 - Math.pow(1 - sp, 3)) : 0;
      b.rotation.z = Math.sin(st.t * 24) * .14 * k.wobble - k.steerV * .06 * clamp(k.speed / tops, 0, 1);
      b.position.y = (k.bumpy ? Math.abs(Math.sin(st.t * 30 + k.s)) * .12 : 0) + Math.sin(st.t * 14 + k.s) * .015 * clamp(k.speed / tops, 0, 1);
      b.scale.set(1 + .14 * k.squash, 1 - .22 * k.squash, 1 + .1 * k.squash);
      const spin = k.speed * dt / .46; k.wheels.forEach((w) => { w.rotation.x += spin; });
      k.steer.forEach((p) => { p.rotation.y = -k.steerV * .45; });
      k.flames.forEach((m) => { m.visible = k.boostT > 0; m.scale.set(1, 1, .9 + .3 * Math.sin(st.t * 12)); });
      k.bubble.visible = k.shieldT > 0; if (k.shieldT > 0) k.bubble.material.opacity = k.shieldT < 2 ? .1 + .12 * (k.shieldT / 2) : .22;
    }

    /* ---------- camera: smooth chase from behind and above, wider view while boosting ---------- */
    let camH = 0, fov = 64;
    const camPos = new THREE.Vector3(), look = new THREE.Vector3();
    function camTarget(out){ const d = 8.6 + (size - 1) * 4, h = 4.2 + (size - 1) * 2; out.set(P.pos.x - Math.sin(camH) * d, P.y + h, P.pos.z - Math.cos(camH) * d); }
    function aimCam(){ look.set(P.pos.x + Math.sin(P.heading) * 5, P.y + 1.4, P.pos.z + Math.cos(P.heading) * 5); camera.lookAt(look); }
    function updateCam(dt){
      camH += wrapA(P.heading - camH) * ease(5, dt); camTarget(camPos); camera.position.lerp(camPos, ease(9, dt));
      if (shake > .01 && !RM){ camera.position.x += (Math.random() - .5) * shake * .4; camera.position.y += (Math.random() - .5) * shake * .3; }
      shake *= Math.exp(-6 * dt); aimCam();
      const want = 64 + (!RM && P.boostT > 0 ? 8 : 0); if (Math.abs(want - fov) > .01){ fov += (want - fov) * ease(4, dt); camera.fov = fov; camera.updateProjectionMatrix(); }
    }

    /* ---------- effects: exhaust, magic trail, wind specks, star shower ---------- */
    const cTmp = new THREE.Color(), magicCols = [th.neon, th.neon2, th.accent].map((h) => new THREE.Color(h)), accC = new THREE.Color(th.accent), white = new THREE.Color(0xffffff), gold = new THREE.Color("#FFD23F");
    function effects(dt){
      karts.forEach((k) => { if (k.boostT > 0){ const bx = -Math.sin(k.heading) * 2, bz = -Math.cos(k.heading) * 2; sparks.emit(k.pos.x + bx, k.y + .6, k.pos.z + bz, accC, bx * 2 + (Math.random() - .5) * 2, 1 + Math.random(), bz * 2 + (Math.random() - .5) * 2, .35); } });
      if (f.magic && Math.abs(P.speed) > 3) for (let i = 0; i < 2; i++){ const bx = -Math.sin(P.heading) * 1.8, bz = -Math.cos(P.heading) * 1.8; sparks.emit(P.pos.x + bx + (Math.random() - .5) * 1.4, P.y + .5 + Math.random() * .8, P.pos.z + bz + (Math.random() - .5) * 1.4, magicCols[Math.floor(Math.random() * 3)], (Math.random() - .5), .8 + Math.random(), (Math.random() - .5), .9); }
      if (f.wind && Math.random() < .5){ const w = 6 + Math.sin(st.t * .4) * 3; cTmp.copy(white).multiplyScalar(.45); sparks.emit(P.pos.x - 20 + Math.random() * 40, P.y + 1 + Math.random() * 7, P.pos.z - 20 + Math.random() * 40, cTmp, w, 0, .5, 1.4); }
      if (st.state === "done" && st.level === levels - 1 && st.starT < 2.4) for (let i = 0; i < 3; i++) sparks.emit(P.pos.x + (Math.random() - .5) * 26, P.y + 10 + Math.random() * 6, P.pos.z + (Math.random() - .5) * 26, i % 2 ? gold : magicCols[i % 3], 0, -4 - Math.random() * 3, 0, 2.2);
      magRing.visible = P.magT > 0; if (magRing.visible){ magRing.rotation.y += dt * 3; magRing.scale.setScalar(1 + .08 * Math.sin(st.t * 6)); }
    }

    /* ---------- overlay drawing ---------- */
    function rr(x, X, Y, W, H, R){ x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
    function starPath(x, cx, cy, r){ x.beginPath(); for (let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r; x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } x.closePath(); }
    function powIcon(x, kind, cx, cy, r, frac, count){
      x.save(); x.fillStyle = "rgba(10,6,30,.65)"; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
      x.strokeStyle = K.hexA(POWER[kind].color, .3); x.lineWidth = r * .16; x.beginPath(); x.arc(cx, cy, r * .86, 0, 7); x.stroke();
      x.strokeStyle = POWER[kind].color; x.shadowColor = POWER[kind].color; x.shadowBlur = r * .5; x.beginPath(); x.arc(cx, cy, r * .86, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); x.stroke();
      x.lineWidth = r * .15; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath();
      if (kind === "zoom"){ for (const o of [-.22, .18]){ x.moveTo(cx - r * .3, cy + r * (o + .15)); x.lineTo(cx, cy + r * (o - .15)); x.lineTo(cx + r * .3, cy + r * (o + .15)); } }
      else if (kind === "shield"){ x.moveTo(cx, cy - r * .42); x.lineTo(cx + r * .34, cy - r * .26); x.quadraticCurveTo(cx + r * .3, cy + r * .25, cx, cy + r * .44); x.quadraticCurveTo(cx - r * .3, cy + r * .25, cx - r * .34, cy - r * .26); x.closePath(); }
      else { x.arc(cx, cy - r * .05, r * .3, Math.PI, 0, true); x.moveTo(cx - r * .3, cy - r * .05); x.lineTo(cx - r * .3, cy - r * .32); x.moveTo(cx + r * .3, cy - r * .05); x.lineTo(cx + r * .3, cy - r * .32); }
      x.stroke();
      if (count > 1){ x.shadowBlur = 0; x.fillStyle = "#fff"; x.font = Math.round(r * .6) + "px " + K.FONT; x.textAlign = "center"; x.fillText("x" + count, cx + r * .75, cy + r * .95); }
      x.restore();
    }
    function drawUI(dt){
      const x = uctx, W = uiFit.W, H = uiFit.H, d = Math.min(2, devicePixelRatio || 1), u = clamp(H / d / 420, .6, 1.2) * d;
      x.clearRect(0, 0, W, H);
      // rolling score + combo meter, under the HUD row
      st.shown += (st.score - st.shown) * ease(7, dt); if (Math.abs(st.score - st.shown) < 1) st.shown = st.score;
      const X0 = 12 * d, Y0 = hudBottom * d;
      x.save(); x.font = Math.round(24 * u) + "px " + K.FONT; x.textBaseline = "top"; x.lineWidth = 5 * u; x.strokeStyle = "rgba(10,6,30,.85)"; x.strokeText(fmt(st.shown), X0, Y0); x.fillStyle = "#FFE45C"; x.fillText(fmt(st.shown), X0, Y0);
      const m = mult(), my = Y0 + 32 * u, a = st.chain ? .45 + .55 * clamp(st.comboT / 5, 0, 1) : .5;
      x.globalAlpha = a; x.fillStyle = "rgba(10,6,30,.7)"; rr(x, X0, my, 150 * u, 24 * u, 8 * u); x.fill();
      x.fillStyle = m > 1 ? th.neon2 : "#FFFFFF"; x.font = Math.round(15 * u) + "px " + K.FONT; x.textBaseline = "middle"; x.fillText("x" + m, X0 + 8 * u, my + 12.5 * u);
      const fill = m >= 4 ? 1 : (st.chain % 6) / 6; x.fillStyle = "rgba(255,255,255,.15)"; rr(x, X0 + 42 * u, my + 8 * u, 100 * u, 8 * u, 4 * u); x.fill();
      if (fill > 0){ x.fillStyle = m >= 4 ? th.accent : th.neon2; x.shadowColor = x.fillStyle; x.shadowBlur = 8 * u; rr(x, X0 + 42 * u, my + 8 * u, Math.max(8 * u, 100 * u * fill), 8 * u, 4 * u); x.fill(); x.shadowBlur = 0; }
      x.globalAlpha = 1;
      // power-ups held / running, each with a timer ring
      let px = X0 + 172 * u; const py = my + 12 * u, pr = 16 * u;   // to the right of the meter, so phones keep room for the buttons
      if (P.zoom > 0){ powIcon(x, "zoom", px, py, pr, 1, P.zoom); px += 42 * u; }
      if (P.shieldT > 0){ powIcon(x, "shield", px, py, pr, P.shieldT / 8, 0); px += 42 * u; }
      if (P.magT > 0){ powIcon(x, "magnet", px, py, pr, P.magT / 8, 0); }
      x.restore();
      // minimap, top-right under the HUD buttons
      if (T){
        const ms = clamp(Math.round(H / d * .28), 64, 116) * d, mx = W - ms - 10 * d, mY = 58 * d, b = T.box, pad = 9 * d, sc = (ms - pad * 2) / Math.max(b.x1 - b.x0, b.z1 - b.z0);
        const ox = mx + (ms - (b.x1 - b.x0) * sc) / 2, oz = mY + (ms - (b.z1 - b.z0) * sc) / 2, fx = (v) => ox + (v - b.x0) * sc, fz = (v) => oz + (v - b.z0) * sc;
        x.save(); x.fillStyle = "rgba(10,6,30,.55)"; rr(x, mx, mY, ms, ms, 12 * d); x.fill(); x.strokeStyle = "rgba(255,255,255,.18)"; x.lineWidth = d; x.stroke();
        x.beginPath(); for (let i = 0; i < T.n; i += 4){ const p = T.P[i]; i ? x.lineTo(fx(p.x), fz(p.z)) : x.moveTo(fx(p.x), fz(p.z)); } x.closePath();
        x.lineJoin = "round"; x.strokeStyle = "rgba(255,255,255,.22)"; x.lineWidth = 6 * d; x.stroke(); x.strokeStyle = th.neon; x.lineWidth = 2.4 * d; x.stroke();
        const p0 = T.P[0]; x.fillStyle = "#fff"; x.fillRect(fx(p0.x) - 2 * d, fz(p0.z) - 2 * d, 4 * d, 4 * d);
        for (let i = karts.length - 1; i >= 0; i--){ const k = karts[i]; x.beginPath(); x.arc(fx(k.pos.x), fz(k.pos.z), (k === P ? 4.6 : 3.4) * d, 0, 7); x.fillStyle = k.color; x.fill(); if (k === P){ x.strokeStyle = "#fff"; x.lineWidth = 2 * d; x.stroke(); } }
        x.restore();
      }
      pops.update(dt); pops.draw(x, popSize * u);
      // star rating after each race (stars ease in one by one, no bounce)
      if (st.state === "done"){
        st.starT += dt; const cy = H * .7, r = 24 * u;
        for (let i = 0; i < 3; i++){ const t = clamp((st.starT - .5 - i * .25) / .45, 0, 1), e = 1 - Math.pow(1 - t, 3); if (t <= 0) continue;
          x.save(); x.globalAlpha = e; x.translate(W / 2 + (i - 1) * r * 2.4, cy); x.scale(.7 + .3 * e, .7 + .3 * e); starPath(x, 0, 0, r);
          const on = i < st.stars; x.fillStyle = on ? "#FFD23F" : "rgba(255,255,255,.18)"; if (on){ x.shadowColor = "#FFD23F"; x.shadowBlur = 16 * u; } x.fill(); x.shadowBlur = 0; x.lineWidth = 3 * u; x.strokeStyle = "rgba(10,6,30,.85)"; x.stroke(); x.restore(); }
      }
    }

    /* ---------- main loop ---------- */
    function update(dt){
      st.t += dt;
      world.update(st.t, dt, f.wind, st.finale, kartTop.set(P.pos.x, P.y + 1.2, P.pos.z));
      world.coins.forEach((co) => { if (co.fly > 0){ co.fly += dt * 5; if (co.fly >= 1){ co.fly = 0; co.got = true; } } });
      if (st.state !== "count"){
        if (st.state === "race") st.raceT += dt;
        drivePlayer(dt);
        for (let i = 1; i < 4; i++) driveAI(karts[i], dt);
        karts.forEach(touchItems); touchCoins(); bumpKarts(); rank();
        if (st.state === "race") checkLaps();
        if (limit && st.state === "race" && st.raceT >= limit) timeUp();
      }
      if (st.comboT > 0){ st.comboT -= dt; if (st.comboT <= 0) breakChain(); }
      karts.forEach((k) => pose(k, dt));
      effects(dt); sparks.update(dt);
      if (st.state === "done"){ wait -= dt; if (wait <= 0) nextTrack(); }
      hudT -= dt;
      if (hudT <= 0){
        hudT = .12;
        if (hud.time && hud.time.getBoundingClientRect){ const hb = hud.time.getBoundingClientRect().bottom - root.getBoundingClientRect().top; hudBottom = clamp(Math.round(hb + 6), 56, 140); }   // the HUD row can wrap on phones
        const tt = limit ? Math.max(0, limit - st.raceT) : st.raceT, clk = limit ? K.clock(tt) : Math.floor(tt / 60) + ":" + String(Math.floor(tt % 60)).padStart(2, "0");
        K.hudSet(hud, "Lap " + st.lap + "/" + laps + " · " + ord(st.place), "Track " + (st.level + 1) + "/" + levels + " · " + clk);
        const lbl = P.zoom > 0 && st.state === "race" && !P.finished ? "Zoom" : "";   // how many you hold shows on the zoom icon
        if (lbl !== boostLabel){ boostLabel = lbl; bBoost.style.display = lbl ? "grid" : "none"; bBoost.firstChild.textContent = lbl; }
      }
    }
    let last = performance.now();
    function frame(now){
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!st.paused) update(dt);
      updateCam(st.paused ? 0 : dt);
      for (let i = 1; i < 4; i++){ const d2 = camera.position.distanceToSquared(karts[i].root.position); karts[i].label.visible = d2 > 160; karts[i].body.visible = d2 > 26; }   // no giant name tag or kart in your face
      drawUI(st.paused ? 0 : dt);
      renderer.render(scene, camera);
    }

    loadTrack(startAt); startRace();   // startRace shows the "Track n" banner before the countdown when n > 1
    raf = requestAnimationFrame(frame);

    /* handy for the test bench: st.player, st.karts, st.track(), st.skip() finishes the current race */
    Object.assign(st, { player:P, karts, track:() => T, skip(){ if (st.state === "race") P.prog = laps * T.L + .01; } });

    function stop(){
      if (!alive) return; alive = false;
      cancelAnimationFrame(raf); timers.forEach(clearTimeout); timers.clear();
      keys.dispose(); box.dispose(); uiFit.dispose(); removeEventListener("resize", sizeButtons);
      canvas.removeEventListener("pointerdown", cvDown); canvas.removeEventListener("pointermove", cvMove); canvas.removeEventListener("pointerup", cvUp); canvas.removeEventListener("pointercancel", cvUp);
      dom.forEach((e) => e.remove());
      if (world){ scene.remove(world.group); world.bin.dispose(); world = null; }
      runBin.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
    return { st, stop, pause(p){ st.paused = !!p; last = performance.now(); } };
  }

  /* ---------- snapshot: the four karts on the start line of the first track ---------- */
  function snapshot(canvas, c){
    if (!window.THREE) return;
    const bin = Bin(), scene = new THREE.Scene(), T = makeTrack(0, c), W = buildWorld(c, T, 0), kit = kartKit(c, bin);
    W.update(1, 0, false, false, null);
    scene.add(W.group); scene.fog = new THREE.Fog(W.fog, W.fogNear, W.fogFar); scene.background = W.fog;
    [[-4, -3, RIVALS[0]], [-4, 3, RIVALS[1]], [-10.5, -3, PLAYER], [-10.5, 3, RIVALS[2]]].forEach(([ds, off, sp]) => {
      const k = makeKart(kit, sp, sp === PLAYER ? clamp(+c.size || 1, .8, 1.3) : 1); T.pt(ds, off, 0, k.root.position); k.root.rotation.y = T.head(ds); scene.add(k.root);
    });
    const cam = new THREE.PerspectiveCamera(56, 1.6, .5, 1400), p = T.pt(-25, 5, 6.5), q = T.pt(0, 0, 1.5);
    cam.position.set(p[0], p[1], p[2]); cam.lookAt(q[0], q[1], q[2]);
    K.snap3D(canvas, scene, cam);
    W.bin.dispose(); bin.dispose();
  }

  AGM.games.race = { run, snapshot, supports:{ startAt:true, big:true } };
})();

/* Marble Maze (type "maze") for AI Game Maker (draft).
   An isometric 3D marble maze in three.js r128 (the page's global THREE). The kid rolls a shiny ball
   through a freshly generated maze to the glowing exit pad and picks up spinning gems on the way.
   Controls: arrows / WASD push the ball in screen directions; press and hold anywhere to roll toward
   that spot; touch screens also get a small 4-way pad (bottom-left). Silent game (house rule).
   c.count = gems per level (default 5, 0-12). c.seconds = optional time limit per level.
   Optional: c.startAt = 0-based level to start on (default 0); c.big = every maze 4 cells wider (max 17).
   Optional: c.tour = world ids, one per level (cycling); each level change fades to the next world (up to 6 levels). */
(function(){
  "use strict";
  const K = AGM.kit;
  const TYPE = "maze";

  /* ---------- sizes, camera angle, small helpers ---------- */
  const WALL = 0.6, CELL = 2.0, PITCH = WALL + CELL, WALL_H = 0.85;          // world units
  const AZ = Math.PI / 4, EL = 35 * Math.PI / 180, CAM_D = 50;               // iso camera: 45° turn, 35° down
  const CAM_OFF = { x:CAM_D * Math.cos(EL) * Math.sin(AZ), y:CAM_D * Math.sin(EL), z:CAM_D * Math.cos(EL) * Math.cos(AZ) };
  const FWD = { x:-Math.sin(AZ), z:-Math.cos(AZ) };     // "up the screen", on the floor
  const RIGHT = { x:Math.cos(AZ), z:-Math.sin(AZ) };    // "right on the screen", on the floor
  const RAINBOW = ["#FF6B6B", "#FF9F43", "#FFE45C", "#7BD15C", "#5CC8FF", "#B48CFF"];
  const blockStart = (k) => Math.floor(k / 2) * PITCH + (k % 2 ? WALL : 0);  // maze grid index -> world position
  const blockSize = (k) => (k % 2 ? CELL : WALL);
  const cellCenter = (i) => i * PITCH + WALL + CELL / 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function mix(a, b, t){
    const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
    const ch = (s) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t);
    return "#" + ((1 << 24) + (ch(16) << 16) + (ch(8) << 8) + ch(0)).toString(16).slice(1);
  }
  function rngFrom(seed){
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function rr(g, x, y, w, h, r){ g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  /** Collects geometries, materials and textures so a level (or the whole run) can be disposed in one go. */
  function Bag(){ const items = []; return { add(x){ items.push(x); return x; }, dispose(){ items.forEach((x) => { try { x.dispose(); } catch(e){} }); items.length = 0; } }; }
  /** A texture drawn in code on a canvas. */
  function canvasTex(bag, w, h, draw, repeat){
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(cv); if (repeat){ t.wrapS = t.wrapT = THREE.RepeatWrapping; } t.anisotropy = 4;
    return bag.add(t);
  }
  /** Soft dot, ring and fade textures shared by sparkles, gem glows, the ball halo and the exit column. */
  function makeTextures(bag){
    return {
      dot:canvasTex(bag, 64, 64, (g, S) => { const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.35, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, S, S); }),
      ring:canvasTex(bag, 128, 128, (g, S) => { g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 16; g.beginPath(); g.arc(S / 2, S / 2, 50, 0, 7); g.stroke(); g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 6; g.beginPath(); g.arc(S / 2, S / 2, 50, 0, 7); g.stroke(); }),
      fade:canvasTex(bag, 8, 128, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#000000"); gr.addColorStop(.7, "#666666"); gr.addColorStop(1, "#FFFFFF"); g.fillStyle = gr; g.fillRect(0, 0, W, H); }),
    };
  }
  /** Maps a wall texture by world position (no stretching on long wall runs). u: 1.2 units, v: wall height. */
  function worldUV(mat){
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>",
        "#include <uv_vertex>\n vec4 wuvP = modelMatrix * instanceMatrix * vec4(position, 1.0);\n vec3 wuvN = abs(normal);\n"
        + " vUv = wuvN.y > 0.5 ? wuvP.xz / 1.2 : vec2((wuvN.x > 0.5 ? wuvP.z : wuvP.x) / 1.2, wuvP.y / 0.85);");
    };
  }

  /* ---------- canvas painters: one floor tile (one maze cell) and one wall swatch per world ---------- */
  const FLOOR = {
    space(g, S, L){ const th = L.th, i = S * .14;
      g.fillStyle = mix(th.ground, "#000000", .62); g.fillRect(0, 0, S, S);
      const gr = g.createLinearGradient(0, i, 0, S - i); gr.addColorStop(0, mix(th.ground, "#000000", .32)); gr.addColorStop(1, mix(th.ground, "#000000", .5));
      g.fillStyle = gr; rr(g, i, i, S - 2 * i, S - 2 * i, 12); g.fill();
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 2; for (let k = 0; k < 7; k++){ g.beginPath(); g.moveTo(i + 10, i + 18 + k * 26); g.lineTo(S - i - 10, i + 18 + k * 26); g.stroke(); }
      g.strokeStyle = K.hexA(th.neon, .3); g.lineWidth = 2; rr(g, i + 4, i + 4, S - 2 * i - 8, S - 2 * i - 8, 10); g.stroke();
      g.fillStyle = "rgba(255,255,255,.3)"; [[i + 13, i + 13], [S - i - 13, i + 13], [i + 13, S - i - 13], [S - i - 13, S - i - 13]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); });
      g.strokeStyle = K.hexA(th.neon, .8); g.lineWidth = 3; g.strokeRect(0, 0, S, S); },
    sky(g, S, L){ const th = L.th, i = S * .13;
      g.fillStyle = mix(th.sky[1], th.sky[0], .25); g.fillRect(0, 0, S, S);
      g.fillStyle = mix(th.sky[1], "#FFFFFF", .35); rr(g, i, i, S - 2 * i, S - 2 * i, 28); g.fill();
      g.strokeStyle = K.hexA(th.wall, .35); g.lineWidth = 3; rr(g, i + 6, i + 6, S - 2 * i - 12, S - 2 * i - 12, 22); g.stroke();
      g.fillStyle = K.hexA(th.neon2, .75); [[.35, .32], [.66, .6], [.4, .72]].forEach(([u, v], n) => { const x = u * S, y = v * S, s = 6 + n * 2; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * .3, y - s * .3); g.lineTo(x + s, y); g.lineTo(x + s * .3, y + s * .3); g.lineTo(x, y + s); g.lineTo(x - s * .3, y + s * .3); g.lineTo(x - s, y); g.lineTo(x - s * .3, y - s * .3); g.fill(); }); },
    river(g, S, L, R){ const th = L.th, i = S * .1, h = (S - 2 * i) / 2;
      g.fillStyle = mix(th.ground, "#000000", .45); g.fillRect(0, 0, S, S);
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++){
        const x = i + a * h, y = i + b * h, j = () => (R() - .5) * 14;
        g.fillStyle = mix(th.ground, th.wall, .25 + R() * .45); g.beginPath();
        g.moveTo(x + 5 + j(), y + 5 + j()); g.lineTo(x + h - 5 + j(), y + 5 + j()); g.lineTo(x + h - 5 + j(), y + h - 5 + j()); g.lineTo(x + 5 + j(), y + h - 5 + j()); g.closePath(); g.fill();
        g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 2; g.stroke();
      }
      g.fillStyle = "rgba(120,220,140,.35)"; for (let k = 0; k < 18; k++){ g.beginPath(); g.arc(R() * S, R() * S, 2 + R() * 3, 0, 7); g.fill(); } },
    hills(g, S, L, R){ const th = L.th;
      g.fillStyle = th.ground; g.fillRect(0, 0, S, S);
      for (let k = 0; k < 300; k++){ const x = R() * S, y = R() * S; g.strokeStyle = R() < .5 ? mix(th.ground, "#000000", .18) : mix(th.ground, "#FFFFFF", .22); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - .5) * 6, y - 7 - R() * 6); g.stroke(); }
      [[.3, .35, RAINBOW[0]], [.7, .62, RAINBOW[5]], [.45, .78, "#FFFFFF"]].forEach(([u, v, cl]) => { const x = u * S, y = v * S; g.fillStyle = cl; for (let p = 0; p < 5; p++){ const a = p / 5 * 6.283; g.beginPath(); g.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4, 0, 7); g.fill(); } g.fillStyle = "#FFE45C"; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }); },
    treehouse(g, S, L, R){ const th = L.th, n = 4, w = S / n;
      for (let k = 0; k < n; k++){
        g.fillStyle = mix(th.ground, k % 2 ? "#000000" : "#FFFFFF", .06 + R() * .1); g.fillRect(k * w, 0, w, S);
        g.strokeStyle = "rgba(60,30,10,.22)"; g.lineWidth = 2; for (let q = 0; q < 4; q++){ const x0 = k * w + 8 + q * 13; g.beginPath(); g.moveTo(x0, 0); g.bezierCurveTo(x0 + 6, S * .3, x0 - 6, S * .6, x0 + 3, S); g.stroke(); }
        const cut = S * (.3 + R() * .4); g.fillStyle = "rgba(40,20,5,.5)"; g.fillRect(k * w, cut, w, 3);
        g.fillStyle = "rgba(40,20,5,.55)"; [cut - 14, cut + 16].forEach((y) => { g.beginPath(); g.arc(k * w + w / 2, y, 3, 0, 7); g.fill(); });
        g.fillStyle = "rgba(40,20,5,.6)"; g.fillRect(k * w, 0, 3, S);
      } },
    pinwheel(g, S, L, R){ const th = L.th;
      g.fillStyle = mix(th.ground, "#FFFFFF", .14); g.fillRect(0, 0, S / 2, S);
      g.fillStyle = mix(th.ground, "#000000", .08); g.fillRect(S / 2, 0, S / 2, S);
      g.fillStyle = "rgba(20,80,30,.25)"; for (let k = 0; k < 50; k++){ g.beginPath(); g.arc(R() * S, R() * S, 1.5 + R() * 2, 0, 7); g.fill(); }
      [[.3, .3], [.72, .7]].forEach(([u, v]) => { const x = u * S, y = v * S; g.fillStyle = "#FFFFFF"; for (let p = 0; p < 6; p++){ const a = p / 6 * 6.283; g.beginPath(); g.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 3.5, 0, 7); g.fill(); } g.fillStyle = "#FFD23F"; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }); },
    plain(g, S, L){ const th = L.th, i = S * .14;
      g.fillStyle = mix(th.ground, "#000000", .15); g.fillRect(0, 0, S, S);
      g.fillStyle = mix(th.ground, "#FFFFFF", .06); rr(g, i, i, S - 2 * i, S - 2 * i, 10); g.fill(); },
  };
  const WALLS = {
    space(g, S, L){ const th = L.th;
      g.fillStyle = mix(th.wall, "#000000", .58); g.fillRect(0, 0, S, S);
      g.fillStyle = mix(th.wall, "#000000", .3); g.fillRect(0, 0, S, 16);
      g.fillStyle = "#0A0820"; g.fillRect(0, S * .48, S, 7); g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(0, S * .48 + 7, S, 3);
      g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 16, 4, S); g.fillRect(S / 2, 16, 4, S);
      g.fillStyle = "rgba(255,255,255,.08)"; for (let k = 0; k < 4; k++) g.fillRect(24 + k * 14, S * .22, 8, 26);
      g.fillStyle = K.hexA(th.neon, .75); g.fillRect(0, S - 26, S, 5); },
    sky(g, S, L){ const th = L.th;
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, "#FFFFFF"); gr.addColorStop(1, mix(th.sky[1], "#FFFFFF", .3)); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.fillStyle = "rgba(255,255,255,.95)"; for (let x = -20; x < S + 40; x += 52){ g.beginPath(); g.arc(x, S - 6, 34, 0, 7); g.fill(); }
      g.strokeStyle = K.hexA(th.wall, .3); g.lineWidth = 3; for (let x = 6; x < S + 40; x += 64){ g.beginPath(); g.arc(x, S * .42, 26, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); } },
    river(g, S, L, R){ const th = L.th, h = S / 3;
      g.fillStyle = mix(th.ground, "#000000", .5); g.fillRect(0, 0, S, S);
      for (let row = 0; row < 3; row++){ const off = row % 2 ? -S / 4 : 0; for (let k = 0; k < 3; k++){
        g.fillStyle = mix(th.wall, th.ground, .2 + R() * .55); rr(g, off + k * S / 2 + 3, row * h + 3, S / 2 - 6, h - 6, 8); g.fill();
        g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(off + k * S / 2 + 10, row * h + 6, S / 2 - 20, 3); } } },
    hills(g, S, L){ const h = S / 6;
      L.rainbow.forEach((cl, k) => { g.fillStyle = cl; g.fillRect(0, k * h, S, h + 1); g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(0, k * h, S, 3); g.fillStyle = "rgba(0,0,0,.07)"; g.fillRect(0, k * h + h - 5, S, 5); }); },
    treehouse(g, S, L, R){ hedge(g, 0, S, S, R, ["#2E7D32", "#3F9A3A", "#5DBB4A", "#24692C", "#77C95B"], "#1F5A27"); },
    pinwheel(g, S, L, R){ const th = L.th, cut = S * .62;
      hedge(g, 0, cut, S, R, ["#4CB85A", "#5FD06A", "#3E9E4B", "#7BE07F"], "#3A9A47");
      g.fillStyle = th.wall; g.fillRect(0, cut, S, S - cut);
      g.fillStyle = "rgba(0,0,0,.14)"; for (let x = 0; x < S; x += 32) g.fillRect(x, cut + 10, 4, S - cut);
      g.fillStyle = mix(th.wall, "#FFFFFF", .3); g.fillRect(0, cut, S, 11); },
    plain(g, S, L){ const th = L.th;
      g.fillStyle = th.wall; g.fillRect(0, 0, S, S); g.fillStyle = "rgba(0,0,0,.12)"; g.fillRect(0, S * .5, S, 6); },
  };
  /** Leafy hedge: lots of little leaves over a dark green base. */
  function hedge(g, y0, y1, S, R, cols, base){
    g.fillStyle = base; g.fillRect(0, y0, S, y1 - y0);
    for (let k = 0; k < 320 * (y1 - y0) / S; k++){ g.save(); g.translate(R() * S, y0 + R() * (y1 - y0)); g.rotate(R() * 6.28); g.fillStyle = cols[Math.floor(R() * cols.length)]; g.beginPath(); g.ellipse(0, 0, 9 + R() * 6, 4 + R() * 3, 0, 0, 7); g.fill(); g.restore(); }
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, "rgba(255,255,200,.16)"); gr.addColorStop(1, "rgba(0,0,0,.1)"); g.fillStyle = gr; g.fillRect(0, y0, S, y1 - y0);
  }

  /* ---------- the look of each world (colors, painters, props) ---------- */
  function look(c){
    const world = K.THEMES[c && c.world] ? c.world : "space", f = K.fx(c), plain = !!(c && c.plain);
    const th = K.theme(c);
    const soft = (x) => mix(x, "#B9B6CC", .3);                                  // calm = softer colors
    if (f.calm){ ["ground", "wall", "neon", "neon2", "accent", "fog"].forEach((k) => { th[k] = soft(th[k]); }); th.sky = th.sky.map(soft); }
    const L = { world, plain, fx:f, th, stars:world === "space" || f.starry, rainbow:f.calm ? RAINBOW.map(soft) : RAINBOW.slice() };
    const S = {
      space:     { top:mix(th.wall, "#000000", .72), rim:th.neon, slab:mix(th.ground, "#000000", .55), slabH:1.0, ground:null, ball:th.neon2, dot:th.neon, gem:th.accent, exit:th.neon, bump:"#FF8A3D", air:"#B8A8FF", props:propsSpace },
      sky:       { top:"#FFFFFF", rim:th.accent, slab:"#F2F7FF", slabH:.8, ground:null, ball:mix(th.sky[0], "#000000", .1), dot:th.neon2, gem:th.neon2, exit:th.accent, bump:"#9B6BFF", air:"#FFFFFF", props:propsSky },
      river:     { top:mix(th.wall, "#FFFFFF", .2), rim:th.neon, slab:mix(th.ground, "#000000", .4), slabH:1.2, ground:null, ball:th.neon2, dot:"#FFFFFF", gem:th.accent, exit:th.neon, bump:"#FF7A59", air:"#C8FFF6", props:propsRiver },
      hills:     { top:"#FFF6FB", rim:th.neon, slab:"#7A5232", slabH:.35, ground:mix(th.ground, "#000000", .26), ball:th.accent, dot:"#FFFFFF", gem:"#E05CFF", exit:th.neon2, bump:"#6B4BFF", air:"#FFFFFF", props:propsHills },
      treehouse: { top:"#4FA046", rim:th.neon, slab:"#5A3A20", slabH:.35, ground:mix(th.fog, th.ground, .35), ball:th.accent, dot:th.neon2, gem:"#FF6FD8", exit:th.neon2, bump:"#B04BFF", air:"#9BE36A", props:propsTreehouse },
      pinwheel:  { top:"#62CF6C", rim:th.neon, slab:"#8A5A34", slabH:.35, ground:mix(th.ground, "#000000", .26), ball:th.neon2, dot:"#FFFFFF", gem:"#B48CFF", exit:th.accent, bump:"#E8434F", air:"#FFC2DC", props:propsPinwheel },
    }[world];
    Object.assign(L, S, { paintFloor:FLOOR[world], paintWall:WALLS[world] });
    if (plain){ Object.assign(L, { paintFloor:FLOOR.plain, paintWall:WALLS.plain, top:mix(th.wall, "#FFFFFF", .15), slab:mix(th.ground, "#000000", .3), slabH:.8, ground:null, props:null, stars:f.starry, gem:th.accent, exit:th.neon, ball:th.neon2, dot:"#FFFFFF", bump:"#D9707A", air:null }); }
    if (f.calm){ ["top", "slab", "gem", "ball", "dot", "bump"].forEach((k) => { if (L[k]) L[k] = soft(L[k]); }); if (L.ground) L.ground = soft(L.ground); }
    if (f.glow) L.rim = mix(L.rim, "#FFFFFF", .2);
    L.pip = mix(L.rim, "#FFFFFF", .4);
    return L;
  }

  /** Background, fog and lights (shared by the game and the snapshot). Returns the lights, so a world change can swap them. */
  function setupScene(scene, L, bag){
    scene.background = canvasTex(bag, 4, 256, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, L.th.sky[0]); gr.addColorStop(1, L.th.sky[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
    scene.fog = new THREE.Fog(L.th.fog, CAM_D + 8, CAM_D + 60);
    const hemi = new THREE.HemisphereLight(mix(L.th.sky[1], "#FFFFFF", .6), L.th.ground, .85); scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xFFFFFF, .75); sun.position.set(-6, 14, 5); scene.add(sun);
    return [hemi, sun];
  }
  /** World tour crossfade: a still of the old world on a 2D canvas laid over the game, fading out (ease-out, 0.45 s).
      grab() must run right after the old world was rendered, in the same task (the WebGL buffer is not kept). */
  function makeFader(canvas){
    let el = null, t = -1;
    const D = .45;
    return {
      grab(){
        const w = canvas.width, h = canvas.height; if (!w || !h || !canvas.parentNode) return;
        if (!el){ el = document.createElement("canvas"); el.setAttribute("aria-hidden", "true"); }
        el.style.cssText = "position:absolute;pointer-events:none;z-index:1;left:" + canvas.offsetLeft + "px;top:" + canvas.offsetTop + "px;width:" + canvas.offsetWidth + "px;height:" + canvas.offsetHeight + "px;opacity:1";
        if (el.width !== w || el.height !== h){ el.width = w; el.height = h; }
        const g = el.getContext("2d"); g.clearRect(0, 0, w, h); g.drawImage(canvas, 0, 0, w, h);
        if (el.previousSibling !== canvas) canvas.after(el);
        t = 0;
      },
      tick(dt){ if (t < 0 || !el) return; t += dt; const e = 1 - Math.pow(1 - Math.min(1, t / D), 3); el.style.opacity = String(1 - e); if (t >= D){ t = -1; el.remove(); } },
      dispose(){ if (el) el.remove(); el = null; t = -1; },
    };
  }

  /* ---------- maze generation (recursive backtracker plus a few extra openings) ---------- */
  function makeMaze(N, rng){
    const G = 2 * N + 1, grid = new Uint8Array(G * G).fill(1), seen = new Uint8Array(N * N), dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const stack = [[N - 1, N - 1]]; seen[N * N - 1] = 1; grid[(2 * N - 1) * G + 2 * N - 1] = 0;
    while (stack.length){
      const [cx, cy] = stack[stack.length - 1];
      const open = dirs.filter(([dx, dy]) => { const nx = cx + dx, ny = cy + dy; return nx >= 0 && ny >= 0 && nx < N && ny < N && !seen[ny * N + nx]; });
      if (!open.length){ stack.pop(); continue; }
      const [dx, dy] = open[Math.floor(rng() * open.length)], nx = cx + dx, ny = cy + dy;
      seen[ny * N + nx] = 1; grid[(2 * cy + 1 + dy) * G + 2 * cx + 1 + dx] = 0; grid[(2 * ny + 1) * G + 2 * nx + 1] = 0;
      stack.push([nx, ny]);
    }
    let extra = Math.max(2, Math.round(N * N * .08)), tries = 0;   // loops, so the maze is not too strict
    while (extra > 0 && tries++ < 600){ const x = 1 + Math.floor(rng() * (G - 2)), y = 1 + Math.floor(rng() * (G - 2)); if ((x + y) % 2 === 1 && grid[y * G + x]){ grid[y * G + x] = 0; extra--; } }
    return { N, G, grid };
  }
  /** Merges wall blocks into long boxes (horizontal runs first, then vertical) for drawing and collisions. */
  function wallBoxes(m){
    const { G, grid } = m, used = new Uint8Array(G * G), boxes = [];
    const add = (x0, x1, y0, y1) => boxes.push({ x0:blockStart(x0), x1:blockStart(x1) + blockSize(x1), z0:blockStart(y0), z1:blockStart(y1) + blockSize(y1) });
    for (let y = 0; y < G; y++){ let x = 0; while (x < G){ if (grid[y * G + x]){ let e = x; while (e + 1 < G && grid[y * G + e + 1]) e++; if (e > x){ for (let k = x; k <= e; k++) used[y * G + k] = 1; add(x, e, y, y); } x = e + 1; } else x++; } }
    for (let x = 0; x < G; x++){ let y = 0; while (y < G){ if (grid[y * G + x] && !used[y * G + x]){ let e = y; while (e + 1 < G && grid[(e + 1) * G + x] && !used[(e + 1) * G + x]) e++; add(x, x, y, e); y = e + 1; } else y++; } }
    return boxes;
  }

  /* ---------- prop placement: outside the maze, never tall enough to hide the maze from the camera ---------- */
  function ringSpot(rng, E, minD, maxD){
    for (let i = 0; i < 60; i++){ const x = -maxD + rng() * (E + 2 * maxD), z = -maxD + rng() * (E + 2 * maxD); if (x > -minD && x < E + minD && z > -minD && z < E + minD) continue; return { x, z }; }
    return { x:-maxD, z:-maxD };
  }
  /** Highest a prop top may reach at (x, z) without covering the maze (only matters on the camera side). */
  function topLimit(x, z, E){
    const s = (x + z) / Math.SQRT2, w = (x - z) / Math.SQRT2, half = E / Math.SQRT2;
    if (Math.abs(w) > half) return Infinity;
    const d = s - (Math.SQRT2 * E - Math.abs(w)); return d <= 0 ? Infinity : d * .6;
  }
  function pinwheel(P, size, cols){
    const { bag } = P;
    if (!P._pw){ const bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, .12, 1, 0, .64, .55, 0], 3)); bg.computeVertexNormals(); bag.add(bg);
      P._pw = { blade:bg, mats:cols.map((cl) => bag.add(new THREE.MeshLambertMaterial({ color:cl, emissive:cl, emissiveIntensity:.25, side:THREE.DoubleSide }))), cap:bag.add(new THREE.SphereGeometry(.12, 10, 8)), capM:bag.add(new THREE.MeshLambertMaterial({ color:"#FFFFFF" })), stick:bag.add(new THREE.CylinderGeometry(.035, .035, 1, 6)), stickM:bag.add(new THREE.MeshLambertMaterial({ color:"#F4EEE0" })) }; }
    const pw = P._pw, g = new THREE.Group(), head = new THREE.Group(), spin = new THREE.Group();
    for (let i = 0; i < 4; i++){ const b = new THREE.Mesh(pw.blade, pw.mats[i % pw.mats.length]); b.rotation.z = i * Math.PI / 2; spin.add(b); }
    spin.scale.setScalar(size); const cap = new THREE.Mesh(pw.cap, pw.capM); cap.scale.setScalar(size * 1.4); head.add(spin, cap);
    head.rotation.y = AZ; g.add(head);
    const stick = new THREE.Mesh(pw.stick, pw.stickM); g.add(stick);
    return { g, head, spin, stick, setH(h){ stick.scale.y = h; stick.position.y = h / 2; head.position.y = h; } };
  }

  function propsSpace(P){
    const { group, bag, rng, E, L, anim } = P, th = L.th;
    const sphere = bag.add(new THREE.SphereGeometry(1, 28, 18)), ringG = bag.add(new THREE.RingGeometry(1.35, 1.95, 48));
    const cols = [th.neon2, th.accent, th.wall, th.neon, "#FF8A5C", "#7DFFB0"];
    for (let i = 0; i < 8; i++){
      const p = ringSpot(rng, E, 4, 18), r = 1 + rng() * 2.6; let y = -2.5 - rng() * 7;
      const lim = topLimit(p.x, p.z, E); if (y + r > lim) y = lim - r - .3;
      const cl = cols[i % cols.length], m = new THREE.Mesh(sphere, bag.add(new THREE.MeshStandardMaterial({ color:cl, emissive:cl, emissiveIntensity:.22, roughness:.8 })));
      m.scale.setScalar(r); m.position.set(p.x, y - 2, p.z); P.far.add(m);
      if (i % 2 === 0){ const ring = new THREE.Mesh(ringG, bag.add(new THREE.MeshBasicMaterial({ color:mix(cl, "#FFFFFF", .35), transparent:true, opacity:.55, side:THREE.DoubleSide }))); ring.rotation.set(-Math.PI / 2 + .45, 0, .3); m.add(ring); }
      const y0 = y - 2, ph = rng() * 6; anim.push((t) => { m.rotation.y = t * .12 + ph; m.position.y = y0 + Math.sin(t * .5 + ph) * .3; });
    }
    const ico = bag.add(new THREE.IcosahedronGeometry(1, 0)), rock = bag.add(new THREE.MeshStandardMaterial({ color:mix(th.wall, "#8A86A0", .6), flatShading:true, roughness:.9 }));
    for (let i = 0; i < 14; i++){
      const p = ringSpot(rng, E, 1.5, 9), s = .25 + rng() * .45, y = -1.2 - rng() * 4; if (y + s > topLimit(p.x, p.z, E)) continue;
      const m = new THREE.Mesh(ico, rock); m.scale.setScalar(s); m.position.set(p.x, y, p.z); group.add(m);
      const sp = .2 + rng() * .5; anim.push((t) => { m.rotation.set(t * sp, t * sp * .7, 0); });
    }
  }
  function propsSky(P){
    const { group, bag, rng, E, anim } = P;
    const ball = bag.add(new THREE.SphereGeometry(1, 18, 12)), white = bag.add(new THREE.MeshLambertMaterial({ color:"#FFFFFF", emissive:"#DCEBFF", emissiveIntensity:.35 }));
    const cloud = (x, y, z, s, into) => { const g = new THREE.Group(); [[0, 0, 0, 1], [.9, -.15, .2, .75], [-.9, -.2, -.1, .7], [.3, .35, -.4, .7], [-.4, .25, .45, .65]].forEach(([dx, dy, dz, r]) => { const m = new THREE.Mesh(ball, white); m.position.set(dx, dy, dz); m.scale.setScalar(r); g.add(m); }); g.scale.setScalar(s); g.position.set(x, y, z); into.add(g); return g; };
    for (let i = 0; i < 18; i++){   // near clouds drift; far clouds (lower, in the parallax layer) drift slower
      const far = i % 2 === 0, p = ringSpot(rng, E, 3, 18), s = (far ? 1.4 : 1) + rng() * 1.4; let y = (far ? -6 : -1.5) - rng() * 5;
      const lim = topLimit(p.x, p.z, E); if (y + s * 1.3 > lim - (far ? 2 : 0)) y = lim - s * 1.3 - (far ? 2 : 0);
      const g = cloud(p.x, y, p.z, s, far ? P.far : group), x0 = p.x, ph = rng() * 6, sp = far ? .06 : .14; anim.push((t) => { g.position.x = x0 + Math.sin(t * sp + ph) * 1.4; });
    }
    for (let k = 0; k <= E; k += 2.4){   // the maze floats on a cloud
      [[k, -.3], [k, E + .3], [-.3, k], [E + .3, k]].forEach(([x, z]) => { const r = 1 + rng() * .4, m = new THREE.Mesh(ball, white); m.scale.setScalar(r); m.position.set(x, -.85 - r * .35, z); group.add(m); });
    }
  }
  function propsRiver(P){
    const { group, bag, rng, E, L, anim } = P, th = L.th;
    const wt = canvasTex(bag, 128, 128, (g, S) => { g.fillStyle = mix(th.ground, "#1F6FB0", .35); g.fillRect(0, 0, S, S); g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 3; for (let y = 10; y < S; y += 32){ g.beginPath(); for (let x = 0; x <= S; x += 8) g.lineTo(x, y + Math.sin(x / S * 6.283 * 2) * 5); g.stroke(); } }, true);
    wt.repeat.set(70, 70);
    const wg = bag.add(new THREE.PlaneGeometry(300, 300)); wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, bag.add(new THREE.MeshStandardMaterial({ map:wt, roughness:.3, emissive:mix(th.ground, "#000000", .5), emissiveIntensity:.4 })));
    water.position.set(E / 2, -.45, E / 2); group.add(water);
    anim.push((t) => { wt.offset.set(t * .012, t * .02); });
    const padG = bag.add(new THREE.CylinderGeometry(.75, .75, .05, 22, 1, false, .4, Math.PI * 2 - .8)), padM = bag.add(new THREE.MeshLambertMaterial({ color:"#3FAE5A" }));
    const bud = bag.add(new THREE.SphereGeometry(.2, 10, 8)), budM = bag.add(new THREE.MeshLambertMaterial({ color:th.neon2, emissive:th.neon2, emissiveIntensity:.3 }));
    for (let i = 0; i < 18; i++){
      const p = ringSpot(rng, E, 1.2, 10), m = new THREE.Mesh(padG, padM), s = .7 + rng() * .6; m.scale.set(s, 1, s); m.position.set(p.x, -.42, p.z); group.add(m);
      if (i % 3 === 0){ const b = new THREE.Mesh(bud, budM); b.position.y = .15; m.add(b); }
      const r0 = rng() * 6, sp = (rng() - .5) * .2; anim.push((t) => { m.rotation.y = r0 + t * sp; });
    }
    const dod = bag.add(new THREE.DodecahedronGeometry(1, 0)), stone = bag.add(new THREE.MeshStandardMaterial({ color:mix(th.wall, "#56607A", .55), flatShading:true, roughness:.9 }));
    for (let i = 0; i < 12; i++){ const p = ringSpot(rng, E, 1.5, 12), s = .4 + rng() * .6; if (-.3 + s * .5 > topLimit(p.x, p.z, E)) continue; const m = new THREE.Mesh(dod, stone); m.scale.set(s, s * .6, s); m.rotation.y = rng() * 6; m.position.set(p.x, -.45, p.z); group.add(m); }
  }
  function propsHills(P){
    const { group, bag, rng, E, L } = P;
    const sph = bag.add(new THREE.SphereGeometry(1, 28, 14));
    for (let i = 0; i < 14; i++){
      const p = ringSpot(rng, E, 3, 22); let r = 3 + rng() * 5; const lim = topLimit(p.x, p.z, E); if (r * .32 - .35 > lim) r = (lim + .35) / .32; if (r < 1.2) continue;
      const cl = mix(L.rainbow[i % 6], L.th.ground, .55), m = new THREE.Mesh(sph, bag.add(new THREE.MeshLambertMaterial({ color:cl })));
      m.scale.set(r, r * .32, r); m.position.set(p.x, -.35, p.z); group.add(m);
    }
    [[-6, -6, 5.2], [-8, E * .55, 4], [E * .5, -8, 4.4]].forEach(([x, z, R]) => {   // rainbows behind the maze
      L.rainbow.forEach((cl, k) => { const t = new THREE.Mesh(bag.add(new THREE.TorusGeometry(R - k * .42, .22, 8, 48, Math.PI)), bag.add(new THREE.MeshLambertMaterial({ color:cl, emissive:cl, emissiveIntensity:.3 }))); t.position.set(x, -.35, z); t.rotation.y = AZ; group.add(t); });
    });
    const head = bag.add(new THREE.SphereGeometry(.16, 8, 6)), fl = new THREE.InstancedMesh(head, bag.add(new THREE.MeshLambertMaterial({ color:"#FFFFFF" })), 40), M = new THREE.Matrix4(), C = new THREE.Color();
    for (let i = 0; i < 40; i++){ const p = ringSpot(rng, E, .8, 9); M.makeTranslation(p.x, -.25, p.z); fl.setMatrixAt(i, M); fl.setColorAt(i, C.set(L.rainbow[i % 6])); }
    fl.frustumCulled = false; group.add(fl);
  }
  function propsTreehouse(P){
    const { group, bag, rng, E, L, anim, posts, pr, tx } = P, th = L.th;
    const trunkG = bag.add(new THREE.CylinderGeometry(.3, .45, 1, 8)), trunkM = bag.add(new THREE.MeshLambertMaterial({ color:"#6B4226" }));
    const leafG = bag.add(new THREE.IcosahedronGeometry(1, 0)), leafM = ["#2E7D32", "#3F9A3A", "#5DBB4A"].map((cl) => bag.add(new THREE.MeshLambertMaterial({ color:L.fx.calm ? mix(cl, "#B9B6CC", .3) : cl, flatShading:true })));
    const tree = (x, z, h, s) => { const g = new THREE.Group(); const tr = new THREE.Mesh(trunkG, trunkM); tr.scale.y = h; tr.position.y = h / 2; g.add(tr);
      [[0, h + .6, 0, 1.7], [.9, h - .2, .3, 1.2], [-.8, h - .1, -.4, 1.25]].forEach(([dx, dy, dz, r], k) => { const m = new THREE.Mesh(leafG, leafM[k % 3]); m.position.set(dx, dy, dz); m.scale.setScalar(r); m.rotation.set(rng(), rng(), 0); g.add(m); });
      g.scale.setScalar(s); g.position.set(x, -.35, z); group.add(g); return g; };
    for (let i = 0; i < 16; i++){
      const p = ringSpot(rng, E, 2.5, 16), h = 2.5 + rng() * 2.5; let s = 1; const lim = topLimit(p.x, p.z, E); if ((h + 2.4) - .35 > lim) s = (lim + .35) / (h + 2.4); if (s < .4) continue;
      tree(p.x, p.z, h, s);
    }
    const big = tree(-4.5, -4.5, 4.2, 1.2);   // the treehouse, behind the exit corner
    const wood = bag.add(new THREE.MeshLambertMaterial({ color:th.wall })), deck = new THREE.Mesh(bag.add(new THREE.BoxGeometry(3.2, .25, 3.2)), wood); deck.position.y = 3.3; big.add(deck);
    const house = new THREE.Mesh(bag.add(new THREE.BoxGeometry(2, 1.5, 2)), wood); house.position.y = 4.2; big.add(house);
    const roof = new THREE.Mesh(bag.add(new THREE.ConeGeometry(1.75, 1.2, 4)), bag.add(new THREE.MeshLambertMaterial({ color:th.accent }))); roof.position.y = 5.55; roof.rotation.y = Math.PI / 4; big.add(roof);
    const win = new THREE.Mesh(bag.add(new THREE.PlaneGeometry(.6, .6)), bag.add(new THREE.MeshBasicMaterial({ color:th.neon2 }))); win.position.set(0, 4.25, 1.01); big.add(win);
    const tuft = posts.filter(() => rng() < .2).slice(0, 26);   // leafy tufts on some wall tops
    tuft.forEach((p) => { const m = new THREE.Mesh(leafG, leafM[Math.floor(rng() * 3)]); m.scale.setScalar(.36 + rng() * .1); m.position.set(p.x, WALL_H + .32, p.z); m.rotation.set(rng() * 3, rng() * 3, 0); group.add(m); });
    // fireflies drifting over the maze
    const n = 46, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), seed = [], base = new THREE.Color(th.neon);
    for (let i = 0; i < n; i++) seed.push({ x:rng() * E, z:rng() * E, y:1.2 + rng() * 1.6, a:rng() * 6, b:.3 + rng() * .5 });
    const fg = bag.add(new THREE.BufferGeometry()); fg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); fg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(fg, bag.add(new THREE.PointsMaterial({ size:7 * pr, map:tx.dot, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, fog:false })));
    pts.frustumCulled = false; group.add(pts);
    anim.push((t) => { seed.forEach((s, i) => { pos[i * 3] = s.x + Math.sin(t * s.b + s.a) * 1.2; pos[i * 3 + 1] = s.y + Math.sin(t * s.b * 1.7 + s.a) * .3; pos[i * 3 + 2] = s.z + Math.cos(t * s.b * .8 + s.a) * 1.2; const k = .35 + .65 * (.5 + .5 * Math.sin(t * 2 + s.a * 3)); col[i * 3] = base.r * k; col[i * 3 + 1] = base.g * k; col[i * 3 + 2] = base.b * k; }); fg.attributes.position.needsUpdate = true; fg.attributes.color.needsUpdate = true; });
  }
  function propsPinwheel(P){
    const { group, bag, rng, E, L, anim, posts } = P, th = L.th, cols = [th.neon2, th.neon, th.accent, "#FFFFFF"];
    const wind = L.fx.wind ? 1.7 : 1, spinners = [];
    posts.filter(() => rng() < .16).slice(0, 24).forEach((p) => { const w = pinwheel(P, .5, cols); w.setH(.75); w.g.position.set(p.x, WALL_H + .08, p.z); group.add(w.g); spinners.push({ w, sp:(2 + rng() * 1.5) * wind }); });
    for (let i = 0; i < 7; i++){ const p = ringSpot(rng, E, 2.5, 13), h = 2.4 + rng() * 1.6; const lim = topLimit(p.x, p.z, E); if (h + 1.3 - .35 > lim) continue; const w = pinwheel(P, 1.3, cols); w.setH(h); w.g.position.set(p.x, -.35, p.z); group.add(w.g); spinners.push({ w, sp:(1.2 + rng()) * wind }); }
    anim.push((t) => { spinners.forEach((s) => { s.w.spin.rotation.z = -t * s.sp; }); });
    const stemG = bag.add(new THREE.CylinderGeometry(.03, .03, .5, 5)), headG = bag.add(new THREE.SphereGeometry(.17, 8, 6)), n = 60;
    const stems = new THREE.InstancedMesh(stemG, bag.add(new THREE.MeshLambertMaterial({ color:"#2F8A3A" })), n), heads = new THREE.InstancedMesh(headG, bag.add(new THREE.MeshLambertMaterial({ color:"#FFFFFF" })), n), M = new THREE.Matrix4(), C = new THREE.Color();
    for (let i = 0; i < n; i++){ const p = ringSpot(rng, E, .7, 11); M.makeTranslation(p.x, -.1, p.z); stems.setMatrixAt(i, M); M.makeTranslation(p.x, .17, p.z); heads.setMatrixAt(i, M); heads.setColorAt(i, C.set(cols[i % 4] === "#FFFFFF" ? "#FFFFFF" : cols[i % 4])); }
    stems.frustumCulled = heads.frustumCulled = false; group.add(stems, heads);
  }
  /** Twinkling stars far below the maze (space world, or the "starry" effect). */
  function addStars(P){
    const { group, bag, rng, E, L, anim, pr, tx } = P, above = !!L.ground || (L.world === "river" && !L.plain);   // ground/water would hide stars below, so they twinkle in the air
    const n = above ? 170 : 420, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), base = [], ph = [];
    const tint = new THREE.Color(L.th.neon), white = new THREE.Color("#FFFFFF");
    for (let i = 0; i < n; i++){ const sp = above ? 12 : 70; pos[i * 3] = -sp + rng() * (E + 2 * sp); pos[i * 3 + 1] = above ? 2.5 + rng() * 4 : -24 - rng() * 12; pos[i * 3 + 2] = -sp + rng() * (E + 2 * sp); base.push(rng() < .3 ? tint : white); ph.push(rng() * 6.28); }
    const g = bag.add(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(g, bag.add(new THREE.PointsMaterial({ size:5 * pr, map:tx.dot, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, fog:false })));
    pts.frustumCulled = false; P.far.add(pts);
    const tw = L.fx.starry ? 1 : .45;
    anim.push((t) => { for (let i = 0; i < n; i++){ const k = (1 - tw * .6) + tw * .6 * (.5 + .5 * Math.sin(t * 1.6 + ph[i])); col[i * 3] = base[i].r * k; col[i * 3 + 1] = base[i].g * k; col[i * 3 + 2] = base[i].b * k; } g.attributes.color.needsUpdate = true; });
  }

  /* ---------- the exit pad, the ball, a whole level ---------- */
  function makeExit(group, bag, tx, L, p){
    const g = new THREE.Group(), cl = L.exit; g.position.set(p.x, 0, p.z); group.add(g);
    const pad = new THREE.Mesh(bag.add(new THREE.CylinderGeometry(.95, 1.05, .12, 40)), bag.add(new THREE.MeshBasicMaterial({ color:cl }))); pad.position.y = .06; g.add(pad);
    const inner = new THREE.Mesh(bag.add(new THREE.CylinderGeometry(.6, .6, .14, 40)), bag.add(new THREE.MeshBasicMaterial({ color:mix(cl, "#FFFFFF", .6) }))); inner.position.y = .07; g.add(inner);
    const colM = bag.add(new THREE.MeshBasicMaterial({ color:cl, map:tx.fade, transparent:true, opacity:.6, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide, fog:false }));
    const column = new THREE.Mesh(bag.add(new THREE.CylinderGeometry(.85, .95, 3.4, 32, 1, true)), colM); column.position.y = 1.78; g.add(column);
    const ringG = bag.add(new THREE.TorusGeometry(.9, .045, 6, 40)), rings = [];
    for (let i = 0; i < 3; i++){ const r = new THREE.Mesh(ringG, bag.add(new THREE.MeshBasicMaterial({ color:mix(cl, "#FFFFFF", .3), transparent:true, opacity:0, blending:THREE.AdditiveBlending, depthWrite:false, fog:false }))); r.rotation.x = Math.PI / 2; g.add(r); rings.push(r); }
    const light = new THREE.PointLight(cl, 1.1, 7, 1); light.position.y = 1.2; g.add(light);
    return (t) => {   // gentle rising light: rings drift up and fade
      rings.forEach((r, i) => { const ph = (t * .32 + i / 3) % 1, s = 1 - ph * .25; r.position.y = .15 + ph * 3.2; r.scale.set(s, s, s); r.material.opacity = (1 - ph) * .85 * Math.min(1, ph * 6); });
      colM.opacity = .5 + .08 * Math.sin(t * 1.6);
    };
  }
  function makeBall(bag, L, r){
    const tex = canvasTex(bag, 256, 128, (g, W, H) => {
      g.fillStyle = L.ball; g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(255,255,255,.92)"; g.fillRect(0, H * .44, W, H * .12);
      g.fillStyle = L.dot; [[.12, .22], [.37, .78], [.62, .22], [.87, .78]].forEach(([u, v]) => { g.beginPath(); g.arc(u * W, v * H, H * .11, 0, 7); g.fill(); });
    });
    const mat = bag.add(new THREE.MeshStandardMaterial({ map:tex, roughness:.14, metalness:.1, emissive:L.ball, emissiveIntensity:L.fx.glow ? .5 : .08 }));
    return new THREE.Mesh(bag.add(new THREE.SphereGeometry(r, 32, 20)), mat);
  }
  /** Builds one maze level into a group: floor, walls (instanced), exit, gems, world props. */
  function buildWorld(L, N, rng, bag, tx, gemCount, pr, powerCount){
    const m = makeMaze(N, rng), G = m.G, E = N * PITCH + WALL, group = new THREE.Group(), far = new THREE.Group(), anim = [], boxes = wallBoxes(m);
    group.add(far);   // parallax layer: the game slides it a little with the camera
    // floor tiles line up with the cells; a slab underneath gives the maze some thickness
    const ft = canvasTex(bag, 256, 256, (g, S) => L.paintFloor(g, S, L, rngFrom(11)), true);
    ft.repeat.set(E / PITCH, E / PITCH); ft.offset.set(-.3 / PITCH, -.3 / PITCH);
    const fg = bag.add(new THREE.PlaneGeometry(E, E)); fg.rotateX(-Math.PI / 2); fg.translate(E / 2, 0, E / 2);
    group.add(new THREE.Mesh(fg, bag.add(new THREE.MeshStandardMaterial({ map:ft, roughness:.85 }))));
    const slab = new THREE.Mesh(bag.add(new THREE.BoxGeometry(E + .5, L.slabH, E + .5)), bag.add(new THREE.MeshLambertMaterial({ color:L.slab })));
    slab.position.set(E / 2, -L.slabH / 2 - .01, E / 2); group.add(slab);
    if (L.ground){ const gg = bag.add(new THREE.PlaneGeometry(400, 400)); gg.rotateX(-Math.PI / 2); const gm = new THREE.Mesh(gg, bag.add(new THREE.MeshLambertMaterial({ color:L.ground }))); gm.position.set(E / 2, -L.slabH, E / 2); group.add(gm); }
    // walls: one instanced body, a neon rim and an inner top (3 draw calls, even for 15x15)
    const wt = canvasTex(bag, 256, 256, (g, S) => L.paintWall(g, S, L, rngFrom(5)), true);
    const bodyM = bag.add(new THREE.MeshStandardMaterial({ map:wt, roughness:.7 })); worldUV(bodyM);
    const unit = bag.add(new THREE.BoxGeometry(1, 1, 1)), n = boxes.length;
    const body = new THREE.InstancedMesh(unit, bodyM, n);
    const rim = new THREE.InstancedMesh(unit, bag.add(new THREE.MeshBasicMaterial({ color:L.rim })), n);
    const top = new THREE.InstancedMesh(unit, bag.add(new THREE.MeshStandardMaterial({ color:L.top, roughness:.6 })), n);
    const halo = L.fx.glow ? new THREE.InstancedMesh(unit, bag.add(new THREE.MeshBasicMaterial({ color:L.rim, transparent:true, opacity:.35, blending:THREE.AdditiveBlending, depthWrite:false })), n) : null;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3();
    boxes.forEach((b, i) => {
      const w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      body.setMatrixAt(i, M.compose(V.set(cx, WALL_H / 2, cz), Q, S3.set(w, WALL_H, d)));
      rim.setMatrixAt(i, M.compose(V.set(cx, WALL_H + .04, cz), Q, S3.set(w + .06, .08, d + .06)));
      top.setMatrixAt(i, M.compose(V.set(cx, WALL_H + .05, cz), Q, S3.set(w - .14, .08, d - .14)));
      if (halo) halo.setMatrixAt(i, M.compose(V.set(cx, WALL_H + .03, cz), Q, S3.set(w + .36, .02, d + .36)));
    });
    [body, rim, top, halo].forEach((x) => { if (!x) return; x.frustumCulled = false; x.instanceMatrix.needsUpdate = true; group.add(x); });
    // posts (wall corners) for wall-top decorations
    const posts = [];
    for (let y = 2; y < G - 1; y += 2) for (let x = 2; x < G - 1; x += 2) if (m.grid[y * G + x]) posts.push({ x:blockStart(x) + WALL / 2, z:blockStart(y) + WALL / 2 });
    // start near the camera (bottom of the screen), exit in the far corner (top of the screen)
    const start = { x:cellCenter(N - 1), z:cellCenter(N - 1) }, exit = { x:cellCenter(0), z:cellCenter(0) };
    anim.push(makeExit(group, bag, tx, L, exit));
    // gems on cells spread around the maze (never on the start or the exit)
    const cells = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++){ if ((i === 0 && j === 0) || i + j >= 2 * N - 3) continue; cells.push([i, j]); }
    for (let k = cells.length - 1; k > 0; k--){ const q = Math.floor(rng() * (k + 1)); [cells[k], cells[q]] = [cells[q], cells[k]]; }
    const picked = [];
    cells.forEach((cc) => { if (picked.length < gemCount && picked.every((p) => Math.abs(p[0] - cc[0]) + Math.abs(p[1] - cc[1]) > 1)) picked.push(cc); });
    cells.forEach((cc) => { if (picked.length < gemCount && !picked.includes(cc)) picked.push(cc); });
    const gemG = bag.add(new THREE.OctahedronGeometry(.32, 0)), gemM = bag.add(new THREE.MeshStandardMaterial({ color:L.gem, emissive:L.gem, emissiveIntensity:L.fx.glow ? .9 : .5, flatShading:true, roughness:.3, metalness:.1 }));
    const glowM = bag.add(new THREE.SpriteMaterial({ map:tx.dot, color:L.gem, transparent:true, opacity:L.fx.glow ? .75 : .5, blending:THREE.AdditiveBlending, depthWrite:false, fog:false }));
    const gems = picked.map(([i, j], k) => {
      const mesh = new THREE.Mesh(gemG, gemM), glow = new THREE.Sprite(glowM), x = cellCenter(i), z = cellCenter(j), ph = k * 1.7;
      mesh.scale.set(1, 1.35, 1); mesh.position.set(x, .75, z); glow.scale.set(1.5, 1.5, 1); glow.position.set(x, .7, z); group.add(mesh, glow);
      return { x, z, mesh, glow, ph, taken:false };
    });
    anim.push((t) => { gems.forEach((g) => { if (g.taken) return; g.mesh.rotation.y = t * 2 + g.ph; g.mesh.position.y = .75 + Math.sin(t * 2.4 + g.ph) * .12; g.glow.material.opacity = (L.fx.glow ? .7 : .45) + .2 * Math.sin(t * 3 + g.ph); }); });
    // power-up cells (away from the start), then little combo pips on most other cells
    const used = new Set(picked.map((p) => p[0] + "," + p[1]));
    const powerCells = cells.filter((cc) => !used.has(cc[0] + "," + cc[1]) && cc[0] + cc[1] < 2 * N - 4).slice(0, powerCount || 0);
    powerCells.forEach((cc) => used.add(cc[0] + "," + cc[1]));
    const pips = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++){ if ((i === 0 && j === 0) || (i === N - 1 && j === N - 1) || used.has(i + "," + j)) continue; if (rng() < .72) pips.push({ x:cellCenter(i), z:cellCenter(j), taken:false }); }
    const pipM = bag.add(new THREE.MeshStandardMaterial({ color:L.pip, emissive:L.pip, emissiveIntensity:.7, roughness:.4 }));
    const pipMesh = new THREE.InstancedMesh(bag.add(new THREE.SphereGeometry(.14, 12, 8)), pipM, Math.max(1, pips.length));
    pips.forEach((p, i) => pipMesh.setMatrixAt(i, M.makeTranslation(p.x, .42, p.z)));
    pipMesh.count = pips.length; pipMesh.frustumCulled = false; pipMesh.instanceMatrix.needsUpdate = true; group.add(pipMesh);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    anim.push((t) => { pipMesh.position.y = Math.sin(t * 3) * .05; pipM.emissiveIntensity = .55 + .3 * Math.sin(t * 4); });
    // straight corridor runs (3+ cells) where bumpers can patrol
    const open = (i, j, di, dj) => m.grid[(2 * j + 1 + dj) * G + 2 * i + 1 + di] === 0, runs = [];
    for (let j = 0; j < N; j++){ let i = 0; while (i < N){ let e = i; while (e + 1 < N && open(e, j, 1, 0)) e++; if (e - i >= 2) runs.push({ ax:"x", a:i, b:e, fixed:j }); i = e + 1; } }
    for (let i = 0; i < N; i++){ let j = 0; while (j < N){ let e = j; while (e + 1 < N && open(i, e, 0, 1)) e++; if (e - j >= 2) runs.push({ ax:"z", a:j, b:e, fixed:i }); j = e + 1; } }
    const P = { group, far, bag, rng, E, L, anim, posts, pr, tx };
    if (L.props) L.props(P);
    if (L.stars) addStars(P);
    return { group, far, boxes, E, N, start, exit, gems, powerCells, runs,
      pips:{ list:pips, take(i){ pips[i].taken = true; pipMesh.setMatrixAt(i, zero); pipMesh.instanceMatrix.needsUpdate = true; }, move(i, x, z){ pips[i].x = x; pips[i].z = z; pipMesh.setMatrixAt(i, M.makeTranslation(x, .42, z)); pipMesh.instanceMatrix.needsUpdate = true; } },
      update(t, dt){ anim.forEach((f) => f(t, dt)); },
      dispose(){ if (group.parent) group.parent.remove(group); bag.dispose(); } };
  }

  /* ---------- 3D sparkles (pickups, exit, magic trail) and floating "+10" sprites ---------- */
  function makeSparks(scene, bag, tx, pr, max){
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), vel = new Float32Array(max * 3), life = new Float32Array(max), span = new Float32Array(max), base = new Float32Array(max * 3), grav = new Float32Array(max);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -999;
    const g = bag.add(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = bag.add(new THREE.PointsMaterial({ size:9 * pr, map:tx.dot, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, fog:false }));
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
    let head = 0; const C = new THREE.Color();
    return {
      setSize(p){ mat.size = 9 * p; },
      emit(x, y, z, hex, n, power, up, life0, gr){
        C.set(hex);
        for (let k = 0; k < n; k++){
          const i = head; head = (head + 1) % max;
          const a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), s = power * (.5 + Math.random() * .8);
          vel[i * 3] = Math.sin(b) * Math.cos(a) * s; vel[i * 3 + 1] = Math.abs(Math.cos(b)) * s * .7 + up; vel[i * 3 + 2] = Math.sin(b) * Math.sin(a) * s;
          pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; life[i] = 1; span[i] = (life0 || .8) * (.7 + Math.random() * .5); grav[i] = gr || 0;
          base[i * 3] = C.r; base[i * 3 + 1] = C.g; base[i * 3 + 2] = C.b;
        }
      },
      update(dt){
        const damp = Math.exp(-2.6 * dt);
        for (let i = 0; i < max; i++){
          if (life[i] <= 0) continue;
          life[i] -= dt / span[i];
          if (life[i] <= 0){ pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
          vel[i * 3 + 1] -= grav[i] * dt; vel[i * 3] *= damp; vel[i * 3 + 1] *= damp; vel[i * 3 + 2] *= damp;
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          const k = Math.min(1, life[i] * 1.5); col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
        }
        g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
      },
    };
  }
  function makePopups(scene, bag){
    const cache = {}, list = [];
    const tex = (text, color) => cache[text + color] || (cache[text + color] = canvasTex(bag, 512, 128, (g, W, H) => {
      g.font = "64px " + K.FONT; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.lineWidth = 14; g.strokeStyle = "rgba(10,6,30,.9)"; g.strokeText(text, W / 2, H / 2); g.fillStyle = color; g.fillText(text, W / 2, H / 2);
    }));
    return {
      add(x, y, z, text, color){ const mat = new THREE.SpriteMaterial({ map:tex(text, color || "#FFE45C"), transparent:true, depthTest:false, depthWrite:false, fog:false }); const s = new THREE.Sprite(mat); s.scale.set(4, 1, 1); s.position.set(x, y, z); s.renderOrder = 20; scene.add(s); list.push({ s, life:1 }); },
      update(dt){ for (let i = list.length - 1; i >= 0; i--){ const p = list[i]; p.life -= dt * .8; p.s.position.y += dt * 2.2 * p.life; p.s.material.opacity = Math.min(1, p.life * 1.8); if (p.life <= 0){ scene.remove(p.s); p.s.material.dispose(); list.splice(i, 1); } } },
      clear(){ list.forEach((p) => { scene.remove(p.s); p.s.material.dispose(); }); list.length = 0; },
    };
  }

  /* ---------- on-screen 4-way pad for touch screens (rounded squares, bottom-left) ---------- */
  function makePad(root, pad){
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;left:12px;bottom:12px;z-index:3;display:grid;grid-template-columns:repeat(3,56px);grid-template-rows:repeat(2,56px);gap:6px;touch-action:none;user-select:none;-webkit-user-select:none";
    const btns = {};
    const arrow = { u:"M8 15l6-6 6 6", d:"M8 11l6 6 6-6", l:"M15 8l-6 6 6 6", r:"M11 8l6 6-6 6" };
    [["u", 2, 1], ["l", 1, 2], ["d", 2, 2], ["r", 3, 2]].forEach(([k, cx, cy]) => {
      const b = document.createElement("div");
      b.style.cssText = "grid-column:" + cx + ";grid-row:" + cy + ";border-radius:12px;background:rgba(10,6,30,.42);border:2px solid rgba(255,255,255,.4);display:grid;place-items:center;touch-action:none;cursor:pointer";
      b.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="' + arrow[k] + '"/></svg>';
      const on = (e) => { e.preventDefault(); e.stopPropagation(); pad[k] = true; b.style.background = "rgba(255,255,255,.3)"; try { b.setPointerCapture(e.pointerId); } catch(_){} };
      const off = (e) => { e.stopPropagation(); pad[k] = false; b.style.background = "rgba(10,6,30,.42)"; };
      b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", off);
      el.appendChild(b); btns[k] = b;
    });
    root.appendChild(el);
    /** Inverted T normally; one row of four in a short game box so it stays clear of the HUD. */
    el.layout = (row) => {
      el.style.gridTemplateColumns = "repeat(" + (row ? 4 : 3) + ",56px)"; el.style.gridTemplateRows = "repeat(" + (row ? 1 : 2) + ",56px)";
      const at = row ? { l:[1, 1], u:[2, 1], d:[3, 1], r:[4, 1] } : { u:[2, 1], l:[1, 2], d:[2, 2], r:[3, 2] };
      Object.keys(at).forEach((k) => { btns[k].style.gridColumn = at[k][0]; btns[k].style.gridRow = at[k][1]; });
    };
    return el;
  }

  /* ---------- power-ups, hearts, stars: drawn in code ---------- */
  const POWERS = {
    magnet:{ color:"#FF5C8A", time:8, label:"Magnet!" },
    shield:{ color:"#5CC8FF", time:0, label:"Shield!" },
    slow:  { color:"#B48CFF", time:7, label:"Slow bumpers!" },
    double:{ color:"#FFD23F", time:8, label:"Double points!" },
    heart: { color:"#FF6B6B", time:0, label:"+1 heart" },
  };
  function drawHeart(g, x, y, s, fill){
    g.beginPath(); g.moveTo(x, y + s * .36);
    g.bezierCurveTo(x - s * .62, y - s * .02, x - s * .32, y - s * .52, x, y - s * .16);
    g.bezierCurveTo(x + s * .32, y - s * .52, x + s * .62, y - s * .02, x, y + s * .36);
    g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = Math.max(1.5, s * .07); g.strokeStyle = "rgba(10,6,30,.75)"; g.stroke();
  }
  function drawStar(g, x, y, r, fill){
    g.beginPath(); for (let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = Math.max(2, r * .12); g.strokeStyle = "rgba(10,6,30,.8)"; g.lineJoin = "round"; g.stroke();
  }
  /** A round glowing badge with a white symbol for each power-up. */
  function drawIcon(g, type, x, y, s){
    const cl = POWERS[type].color, r = s / 2;
    g.save();
    g.shadowColor = cl; g.shadowBlur = s * .25; g.fillStyle = "rgba(10,6,30,.85)"; g.beginPath(); g.arc(x, y, r * .86, 0, 7); g.fill();
    g.shadowBlur = 0; g.lineWidth = s * .09; g.strokeStyle = cl; g.beginPath(); g.arc(x, y, r * .86, 0, 7); g.stroke();
    g.fillStyle = "#FFFFFF"; g.strokeStyle = "#FFFFFF"; g.lineCap = "round"; g.lineJoin = "round";
    if (type === "magnet"){
      const q = s * .2; g.lineWidth = s * .13; g.beginPath(); g.moveTo(x - q, y - q * .9); g.lineTo(x - q, y); g.arc(x, y, q, Math.PI, 0, true); g.lineTo(x + q, y - q * .9); g.stroke();
      g.strokeStyle = cl; g.lineCap = "butt"; g.beginPath(); g.moveTo(x - q, y - q * 1.15); g.lineTo(x - q, y - q * .55); g.moveTo(x + q, y - q * 1.15); g.lineTo(x + q, y - q * .55); g.stroke();
    } else if (type === "shield"){
      const q = s * .25; g.beginPath(); g.moveTo(x - q, y - q * .85); g.lineTo(x + q, y - q * .85); g.lineTo(x + q, y); g.quadraticCurveTo(x + q * .9, y + q * .85, x, y + q * 1.2); g.quadraticCurveTo(x - q * .9, y + q * .85, x - q, y); g.closePath(); g.fill();
    } else if (type === "slow"){
      const q = s * .24; g.lineWidth = s * .08; g.beginPath(); g.arc(x, y, q, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x, y - q * .65); g.lineTo(x, y); g.lineTo(x + q * .5, y + q * .3); g.stroke();
    } else if (type === "double"){
      g.font = Math.round(s * .36) + "px " + K.FONT; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("x2", x, y + s * .02);
    } else if (type === "heart"){
      g.restore(); g.save(); drawHeart(g, x, y + s * .02, s * .5, "#FFFFFF");
    }
    g.restore();
  }
  function makeBumperKit(bag, L, tx){
    return {
      body:bag.add(new THREE.IcosahedronGeometry(.42, 1)), mat:bag.add(new THREE.MeshStandardMaterial({ color:L.bump, emissive:L.bump, emissiveIntensity:.35, flatShading:true, roughness:.5 })),
      eye:bag.add(new THREE.SphereGeometry(.12, 12, 8)), eyeM:bag.add(new THREE.MeshBasicMaterial({ color:"#FFFFFF" })),
      pupil:bag.add(new THREE.SphereGeometry(.06, 8, 6)), pupilM:bag.add(new THREE.MeshBasicMaterial({ color:"#1A0B45" })),
      glowM:bag.add(new THREE.SpriteMaterial({ map:tx.dot, color:L.bump, transparent:true, opacity:.45, blending:THREE.AdditiveBlending, depthWrite:false, fog:false })),
    };
  }
  /** A bumper: a round wobbly blob with two big eyes (a friendly obstacle, not an enemy). */
  function makeBumper(kit, big){
    const g = new THREE.Group(), body = new THREE.Mesh(kit.body, kit.mat), face = new THREE.Group();
    [-1, 1].forEach((s) => { const e = new THREE.Mesh(kit.eye, kit.eyeM); e.position.set(s * .16, .1, .36); const p = new THREE.Mesh(kit.pupil, kit.pupilM); p.position.set(0, 0, .08); e.add(p); face.add(e); });
    face.rotation.y = AZ; const glow = new THREE.Sprite(kit.glowM); glow.scale.set(1.9, 1.9, 1);
    g.add(body, face, glow); if (big) g.scale.setScalar(1.4);
    return { g, body, face };
  }

  /* ---------- the game ---------- */
  function run(c, canvas, hud, onEnd){
    // c.tour: a list of world ids; level n is played in tour[(n - 1) % length] (c.world only names the first look then)
    const tour = Array.isArray(c.tour) && c.tour.length ? c.tour.slice() : null;
    const worldAt = (i) => tour ? tour[i % tour.length] : c.world;   // i = 0-based level
    const lookAt = (i) => tour ? look(Object.assign({}, c, { world:worldAt(i) })) : look(c);
    const levels = clamp(Math.round(+c.levels || 3), 1, tour ? Math.max(5, Math.min(6, tour.length)) : 5), gemsPer = c.count == null ? 5 : clamp(Math.round(+c.count) || 0, 0, 12);
    const limitBase = c.seconds ? clamp(+c.seconds, 10, 900) : 0;
    const startAt = clamp(Math.round(+c.startAt || 0), 0, levels - 1), big = !!c.big;   // optional: start on a later level, bigger mazes
    let L = lookAt(startAt), skinWorld = worldAt(startAt);
    const f = L.fx, root = hud.root;
    const worldTag = (i) => tour ? " · " + ((K.THEMES[worldAt(i)] || K.THEMES.space).name) : "";   // "Level 2 · Cotton Sky"
    const sm = K.speedMult(c) * (f.calm ? .8 : 1), R = .42 * clamp(+c.size || 1, .8, 1.3);
    const ACC = 15 * sm, VMAX = 6 * sm, WIND = { x:(RIGHT.x - FWD.x * .3) * 1.4, z:(RIGHT.z - FWD.z * .3) * 1.4 };
    const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    let pr = Math.min(2, devicePixelRatio || 1);

    // renderer, scene, camera (plus a flat HUD scene drawn on top)
    const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
    renderer.setPixelRatio(pr); renderer.autoClear = false;
    const runBag = Bag(), tx = makeTextures(runBag), scene = new THREE.Scene();
    let skinBag = Bag(), lights = setupScene(scene, L, skinBag);   // the world's sky, fog, lights and ball (swapped on a world tour)
    const camera = new THREE.OrthographicCamera(-10, 10, 6, -6, .1, 300), camT = new THREE.Vector3();
    const fader = makeFader(canvas);

    // the hero: a rolling ball inside a holder that squashes; soft shadow, see-through ring, shield bubble
    const hero = new THREE.Group(); let ball = makeBall(skinBag, L, R); hero.add(ball); scene.add(hero);
    const shadow = new THREE.Mesh(runBag.add(new THREE.PlaneGeometry(1, 1)), runBag.add(new THREE.MeshBasicMaterial({ map:tx.dot, color:"#000000", transparent:true, opacity:.45, depthWrite:false })));
    shadow.rotation.x = -Math.PI / 2; shadow.scale.set(R * 3, R * 3, 1); scene.add(shadow);
    const ringM = runBag.add(new THREE.SpriteMaterial({ map:tx.ring, color:L.ball, transparent:true, opacity:.4, depthTest:false, depthWrite:false, fog:false }));
    const ringS = new THREE.Sprite(ringM); ringS.scale.set(R * 3.1, R * 3.1, 1); ringS.renderOrder = 8; scene.add(ringS);
    const bubble = new THREE.Mesh(runBag.add(new THREE.SphereGeometry(R * 1.55, 24, 16)), runBag.add(new THREE.MeshBasicMaterial({ color:POWERS.shield.color, transparent:true, opacity:.28, blending:THREE.AdditiveBlending, depthWrite:false })));
    bubble.visible = false; scene.add(bubble);
    const flatRing = (a, b, cl, op) => { const m = new THREE.Mesh(runBag.add(new THREE.RingGeometry(a, b, 48)), runBag.add(new THREE.MeshBasicMaterial({ color:cl, transparent:true, opacity:op, depthWrite:false, side:THREE.DoubleSide, fog:false }))); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m; };
    const mark = flatRing(.3, .42, L.rim, .7), magRing = flatRing(4.2, 4.4, POWERS.magnet.color, .35);
    const glowLight = f.glow ? new THREE.PointLight(L.ball, .9, 5, 1) : null; if (glowLight) scene.add(glowLight);
    const sparks = makeSparks(scene, runBag, tx, pr, 420), pops = makePopups(scene, runBag);

    // drifting air (dust, petals, bubbles...), carried along by the wind effect
    const airN = L.air || f.wind || tour ? 44 : 0, airPos = new Float32Array(Math.max(1, airN) * 3), airV = [];
    let airPts = null;
    if (airN){
      for (let i = 0; i < airN; i++){ airPos[i * 3] = (Math.random() - .5) * 32; airPos[i * 3 + 1] = .6 + Math.random() * 3; airPos[i * 3 + 2] = (Math.random() - .5) * 32; airV.push({ x:(Math.random() - .5) * .5, z:(Math.random() - .5) * .5, ph:Math.random() * 6 }); }
      const ag = runBag.add(new THREE.BufferGeometry()); ag.setAttribute("position", new THREE.BufferAttribute(airPos, 3));
      airPts = new THREE.Points(ag, runBag.add(new THREE.PointsMaterial({ size:5 * pr, map:tx.dot, color:L.air || "#FFFFFF", transparent:true, opacity:.6, depthWrite:false, fog:false })));
      airPts.frustumCulled = false; airPts.visible = !!(L.air || f.wind); scene.add(airPts);
    }
    /** World tour: re-dresses the run for level i's world (sky, fog, lights, ball, rings, air); the maze itself is rebuilt by startLevel. */
    function reskin(i){
      L = lookAt(i); skinWorld = worldAt(i);
      lights.forEach((l) => scene.remove(l)); skinBag.dispose(); skinBag = Bag();
      lights = setupScene(scene, L, skinBag);
      const q = ball.quaternion.clone(); hero.remove(ball); ball = makeBall(skinBag, L, R); ball.quaternion.copy(q); hero.add(ball);
      ringM.color.set(L.ball); mark.material.color.set(L.rim); if (glowLight) glowLight.color.set(L.ball);
      if (airPts){ airPts.material.color.set(L.air || "#FFFFFF"); airPts.visible = !!(L.air || f.wind); }
    }

    // in-canvas HUD panel (hearts, combo meter, power-up timers) under the HUD row
    const hudScene = new THREE.Scene(), hudCam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
    const PW = 300, PH = 84, pcv = document.createElement("canvas"), pg = pcv.getContext("2d");
    let ptex = new THREE.CanvasTexture(pcv), pScale = 1, pKey = "";
    const panelM = new THREE.MeshBasicMaterial({ map:ptex, transparent:true, depthTest:false, depthWrite:false });
    const panel = new THREE.Mesh(runBag.add(new THREE.PlaneGeometry(1, 1)), runBag.add(panelM)); hudScene.add(panel);
    const starTex = { on:canvasTex(runBag, 128, 128, (g) => drawStar(g, 64, 66, 54, "#FFD23F")), off:canvasTex(runBag, 128, 128, (g) => drawStar(g, 64, 66, 54, "rgba(255,255,255,.28)")) };
    const iconTex = {}; const icon = (t) => iconTex[t] || (iconTex[t] = canvasTex(runBag, 128, 128, (g) => drawIcon(g, t, 64, 64, 112)));

    // state
    const st = { paused:false, state:"ready", level:0, levels, score:0, shown:0, hearts:3, maxHearts:3,
      gems:0, gemsTotal:0, gemsAll:0, gemsFound:0, time:0, limit:0, par:0, chain:0, chainT:0, mult:1,
      pw:{ magnet:0, slow:0, double:0 }, shield:false, inv:0, bumps:0, starsCaught:0, levelStars:[],
      ball:{ x:0, z:0, vx:0, vz:0 }, drop:0, sq:0, shake:0, clearT:0, endT:0, finaleT:0, spawnT:0, won:null, why:"",
      toExit(){ if (world){ st.ball.x = world.exit.x + .3; st.ball.z = world.exit.z + .3; st.ball.vx = st.ball.vz = 0; } },   // test helper
      bumpers:[], tokens:[] };
    let world = null, levelBag = null, simT = 0, stopped = false, ended = false, raf = 0, last = performance.now(), lastW = 0, lastH = 0, hudA = "", hudB = "";
    let falling = [], starPop = [], timers = [];

    // input: keyboard, the touch pad, and press-and-hold on the canvas
    const keys = K.keys(canvas), pad = { u:false, d:false, l:false, r:false }, ptr = { on:false, id:null, nx:0, ny:0 };
    const coarse = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches) || "ontouchstart" in window;
    const padEl = coarse ? makePad(root, pad) : null;
    const setPtr = (e) => { const r = canvas.getBoundingClientRect(); ptr.nx = ((e.clientX - r.left) / r.width) * 2 - 1; ptr.ny = -((e.clientY - r.top) / r.height) * 2 + 1; };
    const onDown = (e) => { canvas.focus({ preventScroll:true }); ptr.on = true; ptr.id = e.pointerId; setPtr(e); try { canvas.setPointerCapture(e.pointerId); } catch(_){} e.preventDefault(); };
    const onMove = (e) => { if (ptr.on && e.pointerId === ptr.id) setPtr(e); };
    const onUp = (e) => { if (e.pointerId === ptr.id) ptr.on = false; };
    canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp); canvas.addEventListener("lostpointercapture", onUp);
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -R), hit = new THREE.Vector3(), ndc = new THREE.Vector2();

    /** Keeps the renderer, the iso zoom and the HUD panel matched to the canvas size (a bit wider view on small screens). */
    function fit(){
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, p = Math.min(2, devicePixelRatio || 1);
      if (w === lastW && h === lastH && p === pr) return;
      lastW = w; lastH = h; if (p !== pr){ pr = p; renderer.setPixelRatio(pr); sparks.setSize(pr); }
      renderer.setSize(w, h, false);
      const S = Math.min(w, h) < 420 ? 15.5 : 14, a = w / h, hh = a >= 1 ? S / 2 : S / 2 / a;
      camera.left = -hh * a; camera.right = hh * a; camera.top = hh; camera.bottom = -hh; camera.updateProjectionMatrix();
      hudCam.right = w; hudCam.top = h; hudCam.updateProjectionMatrix();
      pScale = clamp(h / 420, .62, 1);
      pcv.width = Math.round(PW * pScale * pr); pcv.height = Math.round(PH * pScale * pr);
      ptex.dispose(); ptex = new THREE.CanvasTexture(pcv); panelM.map = ptex; panelM.needsUpdate = true; pKey = "";
      const right = padEl && h < 330;   // small phone box: keep the panel clear of the touch pad
      if (padEl) padEl.layout(h < 330);
      panel.scale.set(PW * pScale, PH * pScale, 1);
      panel.position.set(right ? w - 10 - PW * pScale / 2 : 10 + PW * pScale / 2, h - 56 - PH * pScale / 2, 0);
    }
    function drawPanel(){
      const key = [st.hearts, st.mult, Math.round(st.chainT * 12), st.shield, Math.ceil(st.pw.magnet * 10), Math.ceil(st.pw.slow * 10), Math.ceil(st.pw.double * 10), pScale, pcv.width].join("|");
      if (key === pKey) return; pKey = key;
      const g = pg, s = pScale * pr; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pcv.width, pcv.height); g.setTransform(s, 0, 0, s, 0, 0);
      g.fillStyle = "rgba(10,6,30,.55)"; rr(g, 1, 1, PW - 2, PH - 2, 12); g.fill();
      for (let i = 0; i < st.maxHearts; i++) drawHeart(g, 24 + i * 32, 27, 28, i < st.hearts ? "#FF5C7A" : "rgba(255,255,255,.16)");
      g.font = "24px " + K.FONT; g.textAlign = "left"; g.textBaseline = "middle"; g.lineWidth = 5; g.strokeStyle = "rgba(10,6,30,.9)";
      const mt = "x" + st.mult; g.strokeText(mt, 120, 28); g.fillStyle = st.mult > 1 ? "#FFE45C" : "rgba(255,255,255,.55)"; g.fillText(mt, 120, 28);
      g.fillStyle = "rgba(255,255,255,.14)"; rr(g, 168, 21, 118, 14, 7); g.fill();
      const fr = clamp(st.chainT / 2.6, 0, 1);
      if (fr > 0){ const gr = g.createLinearGradient(168, 0, 286, 0); gr.addColorStop(0, "#FFE45C"); gr.addColorStop(1, "#FF5CD6"); g.fillStyle = gr; rr(g, 168, 21, Math.max(14, 118 * fr), 14, 7); g.fill(); }
      let x = 24; const act = [];
      if (st.shield) act.push(["shield", 1]);
      ["magnet", "slow", "double"].forEach((k) => { if (st.pw[k] > 0) act.push([k, st.pw[k] / POWERS[k].time]); });
      act.forEach(([k, q]) => { drawIcon(g, k, x, 62, 30); g.strokeStyle = POWERS[k].color; g.lineWidth = 3.5; g.beginPath(); g.arc(x, 62, 18, -Math.PI / 2, -Math.PI / 2 + q * 6.283); g.stroke(); x += 44; });
      if (!act.length){ g.font = "800 13px 'Plus Jakarta Sans',sans-serif"; g.fillStyle = "rgba(255,255,255,.6)"; g.fillText("Grab dots fast for a combo", 12, 62); }
      ptex.needsUpdate = true;
    }
    function placeCamera(){
      let sx = 0, sz = 0; if (st.shake > 0 && !reduce){ sx = (Math.random() - .5) * st.shake; sz = (Math.random() - .5) * st.shake; }
      camera.position.set(camT.x + sx + CAM_OFF.x, CAM_OFF.y, camT.z + sz + CAM_OFF.z); camera.lookAt(camT.x + sx, 0, camT.z + sz);
    }
    const later = (ms, fn) => { timers.push(setTimeout(() => { if (!stopped) fn(); }, ms)); };

    /** Builds level i (0-based): maze 7, 9, 11, 13, 15 cells (c.big: 11, 13, 15, 17, 17); more and faster bumpers each level.
        A 6th level (world tour only) gets 17 cells (c.big: 19) and one more bumper. */
    function startLevel(i){
      if (world){ world.dispose(); world = null; }
      if (tour && worldAt(i) !== skinWorld) reskin(i);
      falling = []; starPop = [];
      levelBag = Bag();
      const N0 = i >= 5 ? 17 : Math.min(15, 7 + 2 * i), N = big ? Math.min(i >= 5 ? 19 : 17, N0 + 4) : N0, powerCount = i === 0 ? 2 : 3;
      world = buildWorld(L, N, Math.random, levelBag, tx, gemsPer, pr, powerCount); scene.add(world.group);
      Object.assign(st.ball, { x:world.start.x, z:world.start.z, vx:0, vz:0 });
      st.level = i; st.time = 0; st.gems = 0; st.gemsTotal = world.gems.length; st.gemsAll += world.gems.length; st.levelBumps = 0;
      st.limit = limitBase ? Math.round(limitBase * (1 + .35 * i) * (N * N) / (N0 * N0)) : 0; st.par = N * N * .9;   // a bigger maze gets more time
      // power-up tokens (level 1 has no bumpers, so only magnet and double points there)
      const pool = i === 0 ? ["magnet", "double"] : ["magnet", "double", "shield", "slow"];
      for (let k = pool.length - 1; k > 0; k--){ const q = Math.floor(Math.random() * (k + 1)); [pool[k], pool[q]] = [pool[q], pool[k]]; }
      const types = world.powerCells.map((_, k) => pool[k % pool.length]); if (st.hearts < st.maxHearts && types.length) types[0] = "heart";
      st.tokens = world.powerCells.map(([ci, cj], k) => {
        const x = cellCenter(ci), z = cellCenter(cj), spr = new THREE.Sprite(levelBag.add(new THREE.SpriteMaterial({ map:icon(types[k]), transparent:true, depthWrite:false, fog:false })));
        const glow = new THREE.Sprite(levelBag.add(new THREE.SpriteMaterial({ map:tx.dot, color:POWERS[types[k]].color, transparent:true, opacity:.6, blending:THREE.AdditiveBlending, depthWrite:false, fog:false })));
        spr.scale.set(1.15, 1.15, 1); glow.scale.set(2.2, 2.2, 1); spr.position.set(x, .95, z); glow.position.set(x, .9, z); world.group.add(glow, spr);
        return { type:types[k], x, z, spr, glow, ph:k * 2.1, taken:false };
      });
      // bumpers patrol straight corridors, never next to the start or on the exit
      const nb = [0, 2, 3, 4, 5, 6][Math.min(i, 5)], bigs = Math.max(0, i - 2), kit = makeBumperKit(levelBag, L, tx);
      const runs = world.runs.filter((r) => { for (let q = r.a; q <= r.b; q++){ const ci = r.ax === "x" ? q : r.fixed, cj = r.ax === "x" ? r.fixed : q; if ((ci === 0 && cj === 0) || (N - 1 - ci) + (N - 1 - cj) <= 3) return false; } return true; });
      for (let k = runs.length - 1; k > 0; k--){ const q = Math.floor(Math.random() * (k + 1)); [runs[k], runs[q]] = [runs[q], runs[k]]; }
      st.kit = kit;
      st.bumpers = runs.slice(0, nb).map((r, k) => {
        const big = k < bigs, bm = makeBumper(kit, big); world.group.add(bm.g);
        return Object.assign(bm, { big, run:r, p:r.a + Math.random() * (r.b - r.a), dir:Math.random() < .5 ? 1 : -1, speed:(1.4 + .3 * i) * sm * (big ? 1.2 : 1), rad:.42 * (big ? 1.4 : 1), ph:Math.random() * 6, close:false, cool:0 });
      });
      camT.set(world.start.x + (world.E / 2 - world.start.x) * .22, 0, world.start.z + (world.E / 2 - world.start.z) * .22); placeCamera();
      st.drop = .6; hero.scale.set(1, 1, 1);
      if (nb && (i === 1 || i === startAt)) later(1500, () => { if (st.bumpers[0]) pops.add(st.bumpers[0].g.position.x, 2, st.bumpers[0].g.position.z, "Dodge the bumpers!", "#FFFFFF"); });
    }

    function finish(won){
      if (ended) return; ended = true; st.state = "over"; st.won = won;
      const b = K.best(TYPE, st.score);
      const played = levels - startAt;   // started on a later level: name the mazes actually rolled through
      const text = won
        ? (startAt > 0 ? (played === 1 ? "You rolled through maze " + levels : "You rolled through mazes " + (startAt + 1) + " to " + levels) : levels === 1 ? "You rolled through the maze" : "You rolled through all " + levels + " mazes") + (st.starsCaught ? ", caught " + st.starsCaught + " falling stars" : "") + " and scored " + st.score + " points!" + (b.isNew ? " New best!" : "")
        : "So close! " + (st.why === "hearts" ? "You ran out of hearts" : "The clock ran out") + " on level " + (st.level + 1) + (st.score > 0 ? ", but you still scored " + st.score + " points." : ". Roll again, you can do it!") + (b.isNew ? " New best!" : "");
      onEnd({ won, text, level:st.level });
    }

    function updateHud(){
      const a = "Level " + (st.level + 1) + "/" + levels + " · " + Math.round(st.shown) + " pts";
      let b;
      if (st.state === "finale" || (st.state === "over" && st.won)) b = "Star shower · " + K.clock(Math.max(0, st.finaleT));
      else { const clk = st.limit ? K.clock(st.limit - st.time) + " left" : K.clock(Math.floor(st.time)); b = (st.gemsTotal ? "Gems " + st.gems + "/" + st.gemsTotal + " · " : "") + clk; }
      if (a !== hudA || b !== hudB){ hudA = a; hudB = b; K.hudSet(hud, a, b); }
    }

    /* scoring: base points x combo multiplier (x2 more with double points) */
    function gain(base, x, z, color, quiet){
      const pts = base * st.mult * (st.pw.double > 0 ? 2 : 1); st.score += pts;
      if (!quiet) pops.add(x, 1.6, z, "+" + pts, color || "#FFE45C");
      return pts;
    }
    function chainUp(n, x, z){
      const before = st.mult; st.chain += n; st.chainT = 2.6; st.mult = Math.min(5, 1 + Math.floor(st.chain / 6));
      if (st.mult > before){ pops.add(x, 2.5, z, "Combo x" + st.mult + "!", "#FF9EF0"); sparks.emit(x, 1, z, "#FF9EF0", 14, 3, 1.5, .7, 1); }
    }
    function bump(bx, bz){
      if (st.inv > 0) return;
      const b = st.ball; let dx = b.x - bx, dz = b.z - bz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      b.vx = dx * 7; b.vz = dz * 7; st.sq = .3; st.shake = .35;
      if (st.shield){ st.shield = false; st.inv = 1.2; sparks.emit(b.x, R, b.z, POWERS.shield.color, 26, 3.5, 1, .8, 1); pops.add(b.x, 1.9, b.z, "Shield saved you!", "#9FE6FF"); return; }
      st.hearts--; st.bumps++; st.levelBumps++; st.inv = 1.8; st.chain = 0; st.mult = 1; st.chainT = 0;
      sparks.emit(b.x, R, b.z, "#FF9EC4", 16, 2.5, 1, .7, 1); pops.add(b.x, 1.9, b.z, st.hearts > 0 ? "Bump!" : "Oh no!", "#FF9EC4");
      if (st.hearts <= 0){ st.state = "end"; st.why = "hearts"; st.endT = 1.2; b.vx = b.vz = 0; }
    }
    function power(tk){
      tk.taken = true; tk.spr.visible = tk.glow.visible = false;
      const P = POWERS[tk.type];
      if (tk.type === "shield") st.shield = true;
      else if (tk.type === "heart") st.hearts = Math.min(st.maxHearts, st.hearts + 1);
      else st.pw[tk.type] = P.time;
      st.score += 15 * (st.pw.double > 0 ? 2 : 1);
      sparks.emit(tk.x, 1, tk.z, P.color, 28, 3.6, 1.5, .9, 1.5); pops.add(tk.x, 2, tk.z, P.label, P.color);
    }

    /** Circle vs box collisions on the floor plane; the ball slides along walls. Returns the hardest impact. */
    function collide(b){
      let impact = 0;
      for (const bx of world.boxes){
        if (b.x < bx.x0 - R || b.x > bx.x1 + R || b.z < bx.z0 - R || b.z > bx.z1 + R) continue;
        const nx = clamp(b.x, bx.x0, bx.x1), nz = clamp(b.z, bx.z0, bx.z1);
        let dx = b.x - nx, dz = b.z - nz; const d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
        let push;
        if (d2 > 1e-10){ const d = Math.sqrt(d2); dx /= d; dz /= d; push = R - d; }
        else {   // centre inside the box: leave by the nearest side
          const o = [b.x - bx.x0, bx.x1 - b.x, b.z - bx.z0, bx.z1 - b.z], mn = Math.min(...o), k = o.indexOf(mn);
          dx = k === 0 ? -1 : k === 1 ? 1 : 0; dz = k === 2 ? -1 : k === 3 ? 1 : 0; push = mn + R;
        }
        b.x += dx * push; b.z += dz * push;
        const vn = b.vx * dx + b.vz * dz; if (vn < 0){ impact = Math.max(impact, -vn); b.vx -= 1.15 * vn * dx; b.vz -= 1.15 * vn * dz; }
      }
      return impact;
    }

    /** Rolls the ball one frame: steering, momentum, friction, wind, walls. */
    function roll(dt){
      const b = st.ball;
      let ix = 0, iz = 0, mag = 0;
      const kx = keys.ax ? keys.ax : ((keys.r || pad.r) ? 1 : 0) - ((keys.l || pad.l) ? 1 : 0), ky = keys.ay ? -keys.ay : ((keys.u || pad.u) ? 1 : 0) - ((keys.d || pad.d) ? 1 : 0);
      if (kx || ky){ ix = RIGHT.x * kx + FWD.x * ky; iz = RIGHT.z * kx + FWD.z * ky; const l = Math.hypot(ix, iz); ix /= l; iz /= l; mag = Math.min(1, Math.hypot(kx, ky)); }   /* a controller's stick tilts as far as it is pushed */
      else if (ptr.on){
        ndc.set(ptr.nx, ptr.ny); ray.setFromCamera(ndc, camera);
        if (ray.ray.intersectPlane(plane, hit)){
          const dx = hit.x - b.x, dz = hit.z - b.z, d = Math.hypot(dx, dz);
          if (d > .2){ ix = dx / d; iz = dz / d; mag = Math.min(1, d / 1.6); }
          mark.visible = true; mark.position.set(hit.x, .03, hit.z);
        }
      }
      b.vx += ix * mag * ACC * dt; b.vz += iz * mag * ACC * dt;
      if (f.wind){ b.vx += WIND.x * dt; b.vz += WIND.z * dt; }
      const fr = mag > 0 ? (ptr.on ? 1.8 : .8) : (ptr.on ? 4 : 2.6), damp = Math.exp(-fr * dt);
      b.vx *= damp; b.vz *= damp;
      const sp = Math.hypot(b.vx, b.vz); if (sp > VMAX){ b.vx *= VMAX / sp; b.vz *= VMAX / sp; }
      const steps = clamp(Math.ceil(Math.hypot(b.vx, b.vz) * dt / (R * .4)), 1, 10);
      let impact = 0;
      for (let s = 0; s < steps; s++){ b.x += b.vx * dt / steps; b.z += b.vz * dt / steps; impact = Math.max(impact, collide(b)); }
      if (impact > 2.5) st.sq = Math.max(st.sq, Math.min(.22, impact * .035));   // squash on a hard wall hit
    }

    /** Pickups: dots (combo), gems, power-ups; the magnet pulls dots and gems in. */
    function pickups(dt){
      const b = st.ball, mag = st.pw.magnet > 0, pull = 9 * dt;
      world.pips.list.forEach((p, i) => {
        if (p.taken) return;
        let d = Math.hypot(p.x - b.x, p.z - b.z);
        if (mag && d < 4.4 && d > .01){ const k = Math.min(1, pull / d); world.pips.move(i, p.x + (b.x - p.x) * k, p.z + (b.z - p.z) * k); d = Math.hypot(p.x - b.x, p.z - b.z); }
        if (d < R + .38){ world.pips.take(i); chainUp(1, p.x, p.z); gain(5, p.x, p.z, null, true); sparks.emit(p.x, .5, p.z, L.pip, 6, 1.6, .8, .5, 1); }
      });
      world.gems.forEach((g) => {
        if (g.taken) return;
        let d = Math.hypot(g.x - b.x, g.z - b.z);
        if (mag && d < 4.4 && d > .01){ const k = Math.min(1, pull / d); g.x += (b.x - g.x) * k; g.z += (b.z - g.z) * k; g.mesh.position.x = g.glow.position.x = g.x; g.mesh.position.z = g.glow.position.z = g.z; d = Math.hypot(g.x - b.x, g.z - b.z); }
        if (d > R + .55) return;
        g.taken = true; g.mesh.visible = false; g.glow.visible = false; st.gems++; st.gemsFound++;
        chainUp(3, g.x, g.z); gain(25, g.x, g.z);
        sparks.emit(g.x, .8, g.z, L.gem, 22, 3.2, 1.2, .8, 2); sparks.emit(g.x, .8, g.z, "#FFFFFF", 8, 2, 1, .6, 1);
        if (st.gems === st.gemsTotal) later(350, () => pops.add(b.x, 2.6, b.z, "All gems!", "#FFFFFF"));
      });
      st.tokens.forEach((tk) => { if (!tk.taken && Math.hypot(tk.x - b.x, tk.z - b.z) < R + .6) power(tk); });
    }

    /** Bumpers patrol their corridor; touching one costs a heart (a near miss scores). */
    function bumpers(dt, moving){
      const b = st.ball, slow = st.pw.slow > 0;
      if (st.kit) st.kit.mat.emissiveIntensity = slow ? .1 : .35;
      st.bumpers.forEach((m) => {
        if (!m.g.visible) return;
        if (moving){
          m.p += m.dir * m.speed * (slow ? .35 : 1) / PITCH * dt;
          if (m.p > m.run.b){ m.p = m.run.b; m.dir = -1; } if (m.p < m.run.a){ m.p = m.run.a; m.dir = 1; }
        }
        const along = WALL + CELL / 2 + m.p * PITCH, fixed = cellCenter(m.run.fixed);
        const x = m.run.ax === "x" ? along : fixed, z = m.run.ax === "x" ? fixed : along;
        m.g.position.set(x, .5 * (m.big ? 1.4 : 1) + Math.abs(Math.sin(simT * 5 + m.ph)) * .18, z);
        const w = Math.sin(simT * 9 + m.ph) * .07; m.body.scale.set(1 + w, 1 - w, 1 + w); m.body.rotation.y = simT * .8 + m.ph;
        if (!moving) return;
        const d = Math.hypot(x - b.x, z - b.z);
        m.cool = Math.max(0, m.cool - dt);
        if (d < R + m.rad * .85){ m.close = false; bump(x, z); }
        else if (d < R + m.rad + .75){ if (st.inv <= 0) m.close = true; }
        else if (m.close && d > R + m.rad + 1.2){ m.close = false; if (m.cool <= 0 && st.inv <= 0){ m.cool = 3; gain(20, b.x, b.z, "#7DFFEA", true); pops.add(b.x, 2.1, b.z, "Near miss!", "#7DFFEA"); chainUp(2, b.x, b.z); } }
      });
    }

    function clearLevel(){
      const allGems = st.gems === st.gemsTotal, fast = st.time <= st.par, stars = 1 + (allGems ? 1 : 0) + (fast ? 1 : 0);
      const bonus = Math.min(150, Math.round(Math.max(0, st.par - st.time) * 2 / 5) * 5);
      st.score += 100 + bonus + stars * 50; st.levelStars.push(stars);
      st.state = "clear"; st.clearT = 2.2;
      const ex = world.exit;
      sparks.emit(ex.x, .6, ex.z, L.exit, 44, 4, 2.5, 1.1, 1.5); sparks.emit(ex.x, .6, ex.z, "#FFFFFF", 16, 3, 2, .9, 1);
      pops.add(ex.x, 1.5, ex.z, "+" + (100 + stars * 50), "#FFE45C");
      if (bonus > 0) later(300, () => pops.add(ex.x, 1.2, ex.z, "Fast! +" + bonus, "#FFFFFF"));
      if (stars === 3) later(1000, () => pops.add(ex.x, 3.8, ex.z, "Perfect!", "#FFE45C"));
      // the level's star rating pops up over the exit, one star at a time
      for (let k = 0; k < 3; k++){
        const s = new THREE.Sprite(levelBag.add(new THREE.SpriteMaterial({ map:k < stars ? starTex.on : starTex.off, transparent:true, depthTest:false, depthWrite:false, fog:false })));
        s.position.set(ex.x + RIGHT.x * (k - 1) * 1.15, 2.9 + (k === 1 ? .25 : 0), ex.z + RIGHT.z * (k - 1) * 1.15); s.scale.set(0, 0, 1); s.renderOrder = 19;
        world.group.add(s); starPop.push({ s, at:.25 + k * .3, on:k < stars });
      }
    }
    function startFinale(){
      st.state = "finale"; st.finaleT = 7; st.spawnT = 0; starPop.forEach((p) => { p.s.visible = false; });
      st.bumpers.forEach((m) => { sparks.emit(m.g.position.x, .6, m.g.position.z, L.bump, 14, 2.5, 1.5, .7, 1); m.g.visible = false; });
      K.banner(root, "Star shower!", "Catch the falling stars!");
    }
    /** Finale: stars fall near the ball; roll into them before they fade. */
    function finale(dt){
      const b = st.ball;
      st.finaleT -= dt; st.spawnT -= dt;
      if (st.spawnT <= 0 && st.finaleT > .8){
        st.spawnT = .32;
        const N = world.N, bi = Math.round((b.x - cellCenter(0)) / PITCH), bj = Math.round((b.z - cellCenter(0)) / PITCH);
        let ci = bi, cj = bj;   // a nearby cell, not the one the ball is on, so the kid has to roll for it
        for (let k = 0; k < 8 && ci === bi && cj === bj; k++){ ci = clamp(bi + Math.round((Math.random() - .5) * 6), 0, N - 1); cj = clamp(bj + Math.round((Math.random() - .5) * 6), 0, N - 1); }
        const mat = levelBag.add(new THREE.SpriteMaterial({ map:starTex.on, transparent:true, depthWrite:false, fog:false })), s = new THREE.Sprite(mat);
        s.scale.set(1.1, 1.1, 1); const x = cellCenter(ci), z = cellCenter(cj); s.position.set(x, 8, z); world.group.add(s);
        falling.push({ s, mat, x, z, y:8, vy:0, life:2.6 });
      }
      falling = falling.filter((fs) => {
        if (fs.y > .7){ fs.vy += 14 * dt; fs.y = Math.max(.7, fs.y - fs.vy * dt); if (fs.y === .7) sparks.emit(fs.x, .7, fs.z, "#FFE45C", 6, 1.5, .5, .4, 1); }
        else fs.life -= dt;
        fs.s.position.set(fs.x, fs.y + (fs.y <= .7 ? Math.sin(simT * 4 + fs.x) * .08 : 0), fs.z); fs.mat.rotation = simT * 2 + fs.x; fs.mat.opacity = Math.min(1, fs.life * 1.5);
        if (fs.y < 2.4 && Math.hypot(fs.x - b.x, fs.z - b.z) < R + .7){
          st.starsCaught++; chainUp(2, fs.x, fs.z); gain(50, fs.x, fs.z, "#FFE45C"); sparks.emit(fs.x, 1, fs.z, "#FFE45C", 18, 3, 1.5, .7, 1.5);
          world.group.remove(fs.s); fs.mat.dispose(); return false;
        }
        if (fs.life <= 0){ world.group.remove(fs.s); fs.mat.dispose(); return false; }
        return true;
      });
      if (st.finaleT <= 0){ st.finaleT = 0; finish(true); }
    }

    function step(dt){
      const b = st.ball, moving = st.state === "play" || st.state === "finale";
      world.update(simT, dt);
      world.far.position.set((camT.x - world.E / 2) * .35, 0, (camT.z - world.E / 2) * .35);   // parallax
      const ox = b.x, oz = b.z;
      mark.visible = false;
      if (moving){ ["magnet", "slow", "double"].forEach((k) => { st.pw[k] = Math.max(0, st.pw[k] - dt); }); }
      st.inv = Math.max(0, st.inv - dt);
      if (st.chainT > 0 && moving){ st.chainT -= dt; if (st.chainT <= 0){ st.chainT = 0; st.chain = 0; st.mult = 1; } }
      if (moving){ roll(dt); pickups(dt); }
      bumpers(dt, st.state === "play");
      if (st.state === "play"){
        st.time += dt;
        if (Math.hypot(world.exit.x - b.x, world.exit.z - b.z) < .9) clearLevel();
        else if (st.limit && st.time >= st.limit){ st.time = st.limit; st.state = "end"; st.why = "time"; st.endT = 1.1; b.vx = b.vz = 0; }
      }
      else if (st.state === "clear"){
        const k = 1 - Math.exp(-dt * 6); b.x += (world.exit.x - b.x) * k; b.z += (world.exit.z - b.z) * k; b.vx = b.vz = 0;
        st.clearT -= dt;
        starPop.forEach((p) => { const q = clamp((2.2 - st.clearT - p.at) / .35, 0, 1), e = 1 - Math.pow(1 - q, 3), s = e * (p.on ? 1.2 : .9); p.s.scale.set(s, s, 1); if (q > 0 && !p.done){ p.done = true; if (p.on) sparks.emit(p.s.position.x, p.s.position.y, p.s.position.z, "#FFE45C", 10, 2, .5, .5, 0); } });
        if (st.clearT <= 0){
          if (st.level + 1 < levels){
            if (tour && worldAt(st.level + 1) !== skinWorld){ draw(); fader.grab(); }   // a new world: fade from a still of the old one
            startLevel(st.level + 1); st.state = "play"; K.banner(root, "Level " + (st.level + 1) + worldTag(st.level), "Find the glowing exit!");
          }
          else startFinale();
        }
      }
      else if (st.state === "finale") finale(dt);
      else if (st.state === "end"){
        st.endT -= dt; const w = Math.sin(simT * 16) * .07 * Math.max(0, st.endT); hero.scale.set(1 + w, 1 - w, 1 + w);
        if (st.endT <= 0){ hero.scale.set(1, 1, 1); finish(false); }
      }
      // ball: roll to match how far it moved, drop in at the start of a level, squash and recover
      const mx = b.x - ox, mz = b.z - oz, dist = Math.hypot(mx, mz);
      if (dist > 1e-5){ axis.set(mz / dist, 0, -mx / dist); qd.setFromAxisAngle(axis, dist / R); ball.quaternion.premultiply(qd); }
      if (st.drop > 0){ st.drop = Math.max(0, st.drop - dt); if (st.drop === 0){ st.sq = .3; sparks.emit(b.x, .1, b.z, L.rim, 14, 2.4, .2, .5, 0); } }
      st.sq *= Math.exp(-dt * 7);
      if (st.state !== "end") hero.scale.set(1 + st.sq * .6, 1 - st.sq, 1 + st.sq * .6);
      if (f.magic && dist > .004 && Math.random() < .85) sparks.emit(b.x - mx * 4, R * .6, b.z - mz * 4, Math.random() < .5 ? L.th.neon2 : L.th.accent, 1, .5, .4, .7, 0);
      // decelerating camera follow, small shake on bumps
      const ck = 1 - Math.exp(-dt * 3.2), ce = world.E / 2, tx0 = b.x + (ce - b.x) * .22, tz0 = b.z + (ce - b.z) * .22;   // lean a little toward the maze middle
      camT.x += (tx0 - camT.x) * ck; camT.z += (tz0 - camT.z) * ck;
      st.shake = Math.max(0, st.shake - dt * .9);
      if (airPts){
        const wx = f.wind ? WIND.x * 2.4 : 0, wz = f.wind ? WIND.z * 2.4 : 0;
        for (let i = 0; i < airN; i++){
          const v = airV[i]; let x = airPos[i * 3] + (v.x + wx) * dt, z = airPos[i * 3 + 2] + (v.z + wz) * dt;
          if (x - camT.x > 16) x -= 32; if (x - camT.x < -16) x += 32; if (z - camT.z > 16) z -= 32; if (z - camT.z < -16) z += 32;
          airPos[i * 3] = x; airPos[i * 3 + 2] = z; airPos[i * 3 + 1] += Math.sin(simT + v.ph) * .15 * dt;
        }
        airPts.geometry.attributes.position.needsUpdate = true;
      }
      // the shown score rolls up toward the real score
      st.shown = st.shown + (st.score - st.shown) * Math.min(1, dt * 6); if (st.score - st.shown < 1) st.shown = st.score;
      st.tokens.forEach((tk) => { if (tk.taken) return; const s = 1.15 + Math.sin(simT * 3 + tk.ph) * .08; tk.spr.scale.set(s, s, 1); tk.spr.position.y = .95 + Math.sin(simT * 2 + tk.ph) * .12; tk.glow.material.opacity = .45 + .2 * Math.sin(simT * 3 + tk.ph); });
      sparks.update(dt); pops.update(dt);
    }

    const qd = new THREE.Quaternion(), axis = new THREE.Vector3();
    function draw(){
      const b = st.ball, y = R + (st.drop > 0 ? 4 * Math.pow(st.drop / .6, 2) : 0);
      hero.position.set(b.x, y - R * st.sq, b.z); shadow.position.set(b.x + .08, .02, b.z + .05);
      const sh = 1 / (1 + (y - R) * .3); shadow.scale.set(R * 3 * sh, R * 3 * sh, 1);
      ringS.position.set(b.x, y, b.z); ringM.opacity = st.inv > 0 ? .25 + .35 * (.5 + .5 * Math.sin(simT * 7)) : .4;
      bubble.visible = st.shield; bubble.position.set(b.x, y, b.z);
      magRing.visible = st.pw.magnet > 0; magRing.position.set(b.x, .04, b.z); magRing.rotation.z = simT;
      if (glowLight) glowLight.position.set(b.x, y + .8, b.z);
      placeCamera();
      renderer.clear(); renderer.render(scene, camera);
      drawPanel(); renderer.clearDepth(); renderer.render(hudScene, hudCam);
      updateHud();
    }

    function frame(now){
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      fit();
      if (!st.paused){ simT += dt; step(dt); }
      draw(); fader.tick(dt);
    }

    st.advance = (sec) => { for (let t = 0; t < sec && !stopped; t += 1 / 60){ if (!st.paused){ simT += 1 / 60; step(1 / 60); } } if (!stopped) draw(); };   // test helper: run the game for sec seconds
    startLevel(startAt); fit(); draw();
    K.countdown(root, () => { if (!stopped && st.state === "ready") st.state = "play"; });
    if (startAt > 0) later(1400, () => K.banner(root, "Level " + (startAt + 1) + worldTag(startAt), "Find the glowing exit!"));   // a later start still feels like a new level
    raf = requestAnimationFrame(frame);

    return {
      st,
      stop(){
        if (stopped) return; stopped = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout);
        keys.dispose();
        canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); canvas.removeEventListener("lostpointercapture", onUp);
        if (padEl) padEl.remove();
        pops.clear(); if (world) world.dispose(); world = null; runBag.dispose(); skinBag.dispose(); ptex.dispose(); fader.dispose();
        renderer.dispose(); renderer.forceContextLoss();
      },
      pause(p){ st.paused = !!p; ptr.on = false; pad.u = pad.d = pad.l = pad.r = false; },
    };
  }

  /* ---------- snapshot: a small iso maze with the ball, the exit, a bumper and a power-up ---------- */
  function snapshot(canvas, c){
    if (!window.THREE) return;
    const L = look(c || {}), bag = Bag(), tx = makeTextures(bag), pr = Math.min(2, devicePixelRatio || 1), scene = new THREE.Scene();
    setupScene(scene, L, bag);
    const world = buildWorld(L, 5, rngFrom(12345 + (Math.round(+(c && c.seed)) || 0) * 7919), bag, tx, 3, pr, 1); scene.add(world.group); world.update(1.3, 0);
    const R = .42 * clamp(+(c && c.size) || 1, .8, 1.3), ball = makeBall(bag, L, R); ball.position.set(cellCenter(3), R, cellCenter(2)); ball.rotation.set(.6, .4, 0); scene.add(ball);
    const run = world.runs[0];
    if (run){ const bm = makeBumper(makeBumperKit(bag, L, tx), false), along = cellCenter(run.a + 1), fixed = cellCenter(run.fixed); bm.g.position.set(run.ax === "x" ? along : fixed, .55, run.ax === "x" ? fixed : along); scene.add(bm.g); }
    if (world.powerCells[0]){ const t = canvasTex(bag, 128, 128, (g) => drawIcon(g, "magnet", 64, 64, 112)), s = new THREE.Sprite(bag.add(new THREE.SpriteMaterial({ map:t, transparent:true, fog:false }))); s.scale.set(1.15, 1.15, 1); s.position.set(cellCenter(world.powerCells[0][0]), .95, cellCenter(world.powerCells[0][1])); scene.add(s); }
    const r = canvas.getBoundingClientRect(), a = (r.width || 320) / (r.height || 200);
    const hh = Math.max(6.4, 10.5 / a), cam = new THREE.OrthographicCamera(-hh * a, hh * a, hh, -hh, .1, 300), cx = world.E / 2;
    cam.position.set(cx + CAM_OFF.x, CAM_OFF.y + .8, cx + CAM_OFF.z); cam.lookAt(cx, .8, cx); cam.updateProjectionMatrix();
    K.snap3D(canvas, scene, cam);
    world.dispose(); bag.dispose();
  }

  AGM.games.maze = { run, snapshot, supports:{ startAt:true, big:true } };
})();

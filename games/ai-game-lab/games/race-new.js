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
   c.tour = world tour (the free page): track n races in world c.tour[(n - 1) % length] (c.world only names the
   snapshot then); the scene, painted horizon, props, fog and palette switch under a short crossfade between tracks,
   the next track's horizon loads during the race before it. On a tour of 6+ worlds c.levels may be 6 (else 1-5).
   Any finish moves on (kids always progress); won:false only when c.seconds runs out before the finish. */
(function(){
  "use strict";
  /* CCS 3D kit phase 3: this copy runs on three.js 0.160 (games/kit3d/three-global.js, ?look=new only). r128 had no
     color management and the legacy light scale; switching both off here makes the first port look the same as today */
  THREE.ColorManagement.enabled = false;
  const K = AGM.kit;
  const TYPE = "race";

  /* ---------- tuning ---------- */
  const HALF = 7, OUTER = 12.5, ROAD_Y = .12, TOP = 30;   // road half width, soft wall, road height, top speed
  const PLACE_BONUS = [500, 300, 200, 150], STARS = [3, 2, 1, 1];
  const PLAYER = { name:"You", color:"#FF4F6E", skin:3 };
  const RIVALS = [{ name:"Blue", color:"#3D8BFF", skin:0 }, { name:"Mint", color:"#2FD39B", skin:2 }, { name:"Sunny", color:"#FFC23D", skin:1 }];
  /* the player picks their kart's paint on the start page (c.kartColor); a rival painted the same takes the player's usual pink */
  const RIVAL_BASE = RIVALS.map((r) => ({ name:r.name, color:r.color })), PLAYER_BASE = PLAYER.color;
  function paintTeam(col){
    const pc = /^#[0-9a-f]{6}$/i.test(col || "") ? col : PLAYER_BASE;
    PLAYER.color = pc;
    RIVALS.forEach((r, i) => { const same = RIVAL_BASE[i].color.toLowerCase() === pc.toLowerCase(); r.color = same ? PLAYER_BASE : RIVAL_BASE[i].color; r.name = same ? "Rosy" : RIVAL_BASE[i].name; });
  }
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
      box:new THREE.BoxGeometry(1, 1, 1), sph:new THREE.SphereGeometry(1, 12, 9), hemi:new THREE.SphereGeometry(1, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2),
      cyl:new THREE.CylinderGeometry(1, 1, 1, 12), cone:new THREE.ConeGeometry(1, 1, 10), tri:new THREE.ConeGeometry(1, 1, 3),
      ico:new THREE.IcosahedronGeometry(1, 0), oct:new THREE.OctahedronGeometry(1, 0), disc:new THREE.CylinderGeometry(1, 1, .1, 18),
      arc:new THREE.TorusGeometry(1, .045, 6, 30, Math.PI), hoop:new THREE.TorusGeometry(1, .03, 6, 48), ring:new THREE.TorusGeometry(1, .12, 4, 40),
      tube:new THREE.CylinderGeometry(1, 1, 1, 22, 1, true), circ:new THREE.CircleGeometry(1, 22), plane:new THREE.PlaneGeometry(1, 1),
      dispose(){ Object.keys(this).forEach((k) => { if (this[k] && this[k].isBufferGeometry) this[k].dispose(); }); },
    };
  }

  /* Geometry builder: merges many shapes/quads into one vertex-colored mesh (one draw call).
     o.uv = also write texture coordinates (each template's 0..1 squeezed into an atlas cell, o.reg by default);
     o.shade = darken the low part of every added shape a little (cheap soft "ambient occlusion"). */
  function Geo(o){
    o = o || {};
    const UVON = !!o.uv, SHADE = o.shade || 0, REG = o.reg || [0, 0, 1, 1];
    const P = [], N = [], C = [], U = [], I = [], tmp = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), sc = new THREE.Vector3(), tp = new THREE.Vector3();
    const vert = (p, n, col, u, w) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(col.r, col.g, col.b); if (UVON) U.push(u || 0, w || 0); };
    return {
      get size(){ return P.length / 3; },
      /* uv = [u0, v0, u1, v1]: a gets (u0, v0), b (u1, v0), c (u1, v1), d (u0, v1) */
      quad(a, b, c, d, col, n, uv){ const i = P.length / 3; n = n || [0, 1, 0]; const t = uv || REG; vert(a, n, col, t[0], t[1]); vert(b, n, col, t[2], t[1]); vert(c, n, col, t[2], t[3]); vert(d, n, col, t[0], t[3]); I.push(i, i + 1, i + 2, i, i + 2, i + 3); },
      /* the same with a color per corner (for gradients) */
      quad4(a, b, c, d, ca, cb, cc, cd){ const i = P.length / 3, n = [0, 1, 0]; vert(a, n, ca); vert(b, n, cb); vert(c, n, cc); vert(d, n, cd); I.push(i, i + 1, i + 2, i, i + 2, i + 3); },
      tri(a, b, c, col, n){ const i = P.length / 3; n = n || [0, 0, 1]; vert(a, n, col); vert(b, n, col); vert(c, n, col); I.push(i, i + 1, i + 2); },
      /* adds a template scaled, then turned (x, then yaw), then moved */
      add(src, x, y, z, ry, sx, sy, sz, col, rx, rz, reg){
        e.set(rx || 0, ry || 0, rz || 0, "YXZ"); q.setFromEuler(e); m.compose(tp.set(x, y, z), q, sc.set(sx, sy, sz)); nm.getNormalMatrix(m);
        const pa = src.attributes.position, na = src.attributes.normal, ua = src.attributes.uv, base = P.length / 3, r = reg || REG;
        let y0 = 1e9, y1 = -1e9; tmp.length = 0;
        for (let i = 0; i < pa.count; i++){ v.fromBufferAttribute(pa, i).applyMatrix4(m); tmp.push(v.y); if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; P.push(v.x, v.y, v.z); v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); }
        for (let i = 0; i < pa.count; i++){
          const k = SHADE ? 1 - SHADE * (1 - (tmp[i] - y0) / ((y1 - y0) || 1)) : 1; C.push(col.r * k, col.g * k, col.b * k);
          if (UVON){ const uu = ua ? ua.getX(i) : 0, vv = ua ? ua.getY(i) : 0; U.push(r[0] + uu * (r[2] - r[0]), r[1] + vv * (r[3] - r[1])); }
        }
        if (src.index){ const ix = src.index.array; for (let i = 0; i < ix.length; i++) I.push(base + ix[i]); } else for (let i = 0; i < pa.count; i++) I.push(base + i);
      },
      build(){ const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); if (UVON) g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere(); return g; },
    };
  }

  /* Small textures drawn in code. */
  function canvasTex(w, h, draw){ const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); return new THREE.CanvasTexture(cv); }
  const dotTex = () => canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.4, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const chevTex = () => { const t = canvasTex(64, 64, (x) => { x.strokeStyle = "#fff"; x.lineWidth = 10; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath(); x.moveTo(12, 46); x.lineTo(32, 22); x.lineTo(52, 46); x.stroke(); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2); return t; };

  /* ---------- painted textures: drawn once per page into canvases, then shared by every run and snapshot ---------- */
  const CV = {};
  function painted(key, w, h, draw){
    if (!CV[key]){ const cv = document.createElement("canvas"); cv.width = w; cv.height = h; let sd = 7; for (let i = 0; i < key.length; i++) sd = (sd * 31 + key.charCodeAt(i)) % 2147483647; draw(cv.getContext("2d"), w, h, rng(sd)); CV[key] = cv; }
    return CV[key];
  }
  function tex(cv, rep, aniso){ const t = new THREE.CanvasTexture(cv); t.anisotropy = aniso || 1; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  const css = (c, a) => "rgba(" + Math.round(clamp(c.r, 0, 1) * 255) + "," + Math.round(clamp(c.g, 0, 1) * 255) + "," + Math.round(clamp(c.b, 0, 1) * 255) + "," + (a == null ? 1 : a) + ")";
  const grey = (l, a) => { l = Math.round(clamp(l, 0, 255)); return "rgba(" + l + "," + l + "," + l + "," + (a == null ? 1 : a) + ")"; };
  const disc = (x, cx, cy, r) => { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); };
  /* atlas cells: a 512px sheet cut in 4 x 4 squares of 128px → [u0, v0, u1, v1], inset a little so mipmaps don't bleed */
  const cell = (cx, cy, w, h) => { const p = 4 / 512; return [cx / 4 + p, 1 - (cy + (h || 1)) / 4 + p, (cx + (w || 1)) / 4 - p, 1 - cy / 4 - p]; };
  const KR = { paint:cell(0, 0), carbon:cell(1, 0), metal:cell(2, 0), rubber:cell(3, 0), tread:cell(0, 1), wheel:cell(1, 1), seat:cell(2, 1), visor:cell(3, 1), decal:cell(0, 2), suit:cell(1, 2), helmet:cell(2, 2), white:cell(3, 2), chev:cell(0, 3, 2, 1) };
  const PR = { leaf:cell(0, 0), bark:cell(1, 0), hay:cell(2, 0), rock:cell(3, 0), plank:cell(0, 1), tire:cell(1, 1), chevR:cell(2, 1), chevL:cell(3, 1), white:cell(0, 2), baleEnd:cell(1, 2) };
  const SUN = [.5, .62, .6];   // where the warm sunlight comes from (also where the sky glows)

  function treadArt(x, X, Y, S, base){
    x.fillStyle = base; x.fillRect(X, Y, S, S); x.strokeStyle = "#0E0D12"; x.lineWidth = 3.5; x.lineJoin = "round";
    for (let k = 0; k < 16; k++){ const x0 = X + k * S / 16 + 1; x.beginPath(); x.moveTo(x0, Y); x.lineTo(x0 + 4, Y + S / 2); x.lineTo(x0, Y + S); x.stroke(); }
    x.fillStyle = "rgba(255,255,255,.06)"; x.fillRect(X, Y + S * .46, S, S * .08);
  }
  function starShape(x, cx, cy, r){ x.beginPath(); for (let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r; x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } x.closePath(); }
  /* kart sheet: glossy paint, carbon weave, brushed metal, rubber, tire tread, wheel face, quilted seat, visor, decals */
  const kartArt = () => painted("kart", 512, 512, (x, w, h, r) => {
    const S = 128; let X, Y, g;
    [X, Y] = [0, 0]; g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.5, "#F2F2F5"); g.addColorStop(1, "#CDCDD5"); x.fillStyle = g; x.fillRect(X, Y, S, S);
    for (let i = 0; i < 700; i++){ x.fillStyle = r() < .6 ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.05)"; x.fillRect(X + r() * S, Y + r() * S, 1, 1); }
    x.strokeStyle = "rgba(20,18,40,.2)"; x.lineWidth = 2; x.strokeRect(X + 8, Y + 8, S - 16, S - 16);
    [X, Y] = [S, 0]; x.fillStyle = "#202027"; x.fillRect(X, Y, S, S);
    for (let j = 0; j < S; j += 8) for (let i = 0; i < S; i += 8){ const o = ((i + j) / 8) % 2; g = x.createLinearGradient(X + i, Y + j, X + i + 8, Y + j + 8); g.addColorStop(0, o ? "#3D3D48" : "#2A2A33"); g.addColorStop(1, o ? "#24242C" : "#191920"); x.fillStyle = g; x.fillRect(X + i + .5, Y + j + .5, 7, 7); }
    [X, Y] = [S * 2, 0]; g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, "#F4F6FA"); g.addColorStop(.5, "#BAC0CC"); g.addColorStop(1, "#8C93A2"); x.fillStyle = g; x.fillRect(X, Y, S, S);
    for (let i = 0; i < 90; i++){ x.fillStyle = r() < .5 ? "rgba(255,255,255,.25)" : "rgba(0,0,0,.08)"; x.fillRect(X, Y + r() * S, S, 1); }
    [X, Y] = [S * 3, 0]; x.fillStyle = "#2A2930"; x.fillRect(X, Y, S, S); for (let i = 0; i < 400; i++){ x.fillStyle = grey(30 + r() * 30, .6); x.fillRect(X + r() * S, Y + r() * S, 2, 2); }
    treadArt(x, 0, S, S, "#2E2D34");
    [X, Y] = [S, S]; const cx = X + 64, cy = Y + 64; x.fillStyle = "#26252C"; x.fillRect(X, Y, S, S);
    x.fillStyle = "#2D2C34"; disc(x, cx, cy, 60); x.fill(); x.strokeStyle = "#45444F"; x.lineWidth = 3; disc(x, cx, cy, 51); x.stroke();
    g = x.createRadialGradient(cx - 8, cy - 10, 2, cx, cy, 38); g.addColorStop(0, "#FFFFFF"); g.addColorStop(.55, "#CDD2DC"); g.addColorStop(1, "#8A91A0"); x.fillStyle = g; disc(x, cx, cy, 37); x.fill();
    x.strokeStyle = "#5E6472"; x.lineWidth = 3; disc(x, cx, cy, 36); x.stroke();
    for (let k = 0; k < 5; k++){ const a = k * Math.PI * 2 / 5 - Math.PI / 2; x.fillStyle = "#3A3F4B"; disc(x, cx + Math.cos(a) * 22, cy + Math.sin(a) * 22, 8); x.fill(); }
    x.fillStyle = "#E9ECF2"; disc(x, cx, cy, 9); x.fill(); x.fillStyle = "#4A4F5C"; disc(x, cx, cy, 4); x.fill();
    [X, Y] = [S * 2, S]; x.fillStyle = "#2E2D37"; x.fillRect(X, Y, S, S); x.save(); x.beginPath(); x.rect(X, Y, S, S); x.clip();
    x.strokeStyle = "rgba(255,255,255,.13)"; x.lineWidth = 1.5; for (let k = -S; k < S * 2; k += 21){ x.beginPath(); x.moveTo(X + k, Y); x.lineTo(X + k + S, Y + S); x.moveTo(X + k + S, Y); x.lineTo(X + k, Y + S); x.stroke(); }
    g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, "rgba(255,255,255,.1)"); g.addColorStop(1, "rgba(0,0,0,.25)"); x.fillStyle = g; x.fillRect(X, Y, S, S); x.restore();
    [X, Y] = [S * 3, S]; g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, "#2A4474"); g.addColorStop(1, "#0B1222"); x.fillStyle = g; x.fillRect(X, Y, S, S);
    x.fillStyle = "rgba(255,255,255,.4)"; x.beginPath(); x.moveTo(X + 20, Y); x.lineTo(X + 50, Y); x.lineTo(X + 20, Y + S); x.lineTo(X - 10, Y + S); x.closePath(); x.fill();
    [X, Y] = [0, S * 2]; x.fillStyle = "#FFFFFF"; disc(x, X + 64, Y + 64, 54); x.fill(); x.strokeStyle = "#1A1830"; x.lineWidth = 8; disc(x, X + 64, Y + 64, 52); x.stroke();
    starShape(x, X + 64, Y + 67, 38); x.fillStyle = "#FFD23F"; x.fill(); x.lineWidth = 5; x.stroke();
    [X, Y] = [S, S * 2]; x.fillStyle = "#EDEDF0"; x.fillRect(X, Y, S, S); for (let i = 0; i < 500; i++){ x.fillStyle = "rgba(0,0,0,.06)"; x.fillRect(X + r() * S, Y + r() * S, 3, 1); }
    [X, Y] = [S * 2, S * 2]; g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, "#D6D6E0"); x.fillStyle = g; x.fillRect(X, Y, S, S);
    x.fillStyle = "#FFFFFF"; x.fillRect(S * 3, S * 2, S, S);
    [X, Y] = [0, S * 3]; x.lineJoin = "round"; x.lineCap = "round";
    for (let k = 0; k < 3; k++){ const c0 = X + 52 + k * 76; for (const [lw, col] of [[28, "#1A1830"], [16, "#FFFFFF"]]){ x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(c0 - 30, Y + 36); x.lineTo(c0, Y + 92); x.lineTo(c0 + 30, Y + 36); x.stroke(); } }
  });
  /* how shiny each part of the kart sheet is (Phong specular map, red channel) */
  const kartSpecArt = () => painted("kartspec", 512, 512, (x) => {
    const S = 128, f = (cx, cy, l, w) => { x.fillStyle = grey(l); x.fillRect(cx * S, cy * S, (w || 1) * S, S); };
    f(0, 0, 235); f(1, 0, 150); f(2, 0, 255); f(3, 0, 18); f(0, 1, 14); f(1, 1, 20); f(2, 1, 55); f(3, 1, 255); f(0, 2, 210); f(1, 2, 22); f(2, 2, 245); f(3, 2, 120); f(0, 3, 210, 2);
    x.fillStyle = grey(255); disc(x, S + 64, S + 64, 38); x.fill();
  });
  /* world props sheet: leaves, bark, hay, rock, planks, tire, chevron signs (in gray so each prop's own color shows) */
  const propArt = () => painted("props", 512, 512, (x, w, h, r) => {
    const S = 128; let X, Y, g;
    [X, Y] = [0, 0]; x.fillStyle = grey(205); x.fillRect(X, Y, S, S);
    for (let i = 0; i < 520; i++){ const px = X + r() * S, py = Y + r() * S, rr = 3 + r() * 7; x.fillStyle = grey(150 + r() * 105 - (py - Y) / S * 40, .8); disc(x, px, py, rr); x.fill(); }
    [X, Y] = [S, 0]; x.fillStyle = grey(205); x.fillRect(X, Y, S, S);
    for (let i = 0; i < 80; i++){ const px = X + r() * S; x.strokeStyle = grey(110 + r() * 70, .6); x.lineWidth = 1 + r() * 2.5; x.beginPath(); x.moveTo(px, Y); x.quadraticCurveTo(px + (r() - .5) * 8, Y + S / 2, px + (r() - .5) * 4, Y + S); x.stroke(); }
    [X, Y] = [S * 2, 0]; x.fillStyle = "#F4E9C8"; x.fillRect(X, Y, S, S);
    for (let i = 0; i < 650; i++){ const px = X + r() * S, py = Y + r() * S, a = (r() - .5) * 1.1, l = 6 + r() * 10; x.strokeStyle = r() < .55 ? "rgba(255,248,221,.9)" : "rgba(190,150,80,.7)"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    [X, Y] = [S * 3, 0]; x.fillStyle = grey(212); x.fillRect(X, Y, S, S);
    for (let i = 0; i < 90; i++){ x.fillStyle = grey(150 + r() * 100, .45); disc(x, X + r() * S, Y + r() * S, 4 + r() * 12); x.fill(); }
    [X, Y] = [0, S]; x.fillStyle = grey(228); x.fillRect(X, Y, S, S);
    for (let i = 0; i < 60; i++){ x.strokeStyle = grey(170 + r() * 40, .5); x.lineWidth = 1; const py = Y + r() * S; x.beginPath(); x.moveTo(X, py); x.bezierCurveTo(X + 40, py + (r() - .5) * 6, X + 90, py + (r() - .5) * 6, X + S, py); x.stroke(); }
    x.fillStyle = grey(120); for (let k = 0; k < 4; k++) x.fillRect(X, Y + k * 32, S, 2);
    treadArt(x, S, S, S, "#34333B");
    for (const [cx, flip] of [[2, 1], [3, -1]]){
      [X, Y] = [S * cx, S]; x.fillStyle = "#FFD23F"; x.fillRect(X, Y, S, S); x.strokeStyle = "#1B1A22"; x.lineWidth = 14; x.lineJoin = "miter";
      for (let k = 0; k < 3; k++){ const x0 = X + 22 + k * 32, a = flip > 0 ? x0 : x0 + 26, b = flip > 0 ? x0 + 26 : x0; x.beginPath(); x.moveTo(a, Y + 24); x.lineTo(b, Y + 64); x.lineTo(a, Y + 104); x.stroke(); }
      x.lineWidth = 10; x.strokeRect(X + 5, Y + 5, S - 10, S - 10);
    }
    [X, Y] = [0, S * 2]; x.fillStyle = "#FFFFFF"; x.fillRect(X, Y, S, S);   // "plain" surfaces still get a soft plastic/painted grain
    for (let i = 0; i < 90; i++){ x.fillStyle = grey(228 + r() * 27, .35); disc(x, X + r() * S, Y + r() * S, 4 + r() * 12); x.fill(); }
    for (let i = 0; i < 1400; i++){ x.fillStyle = grey(205 + r() * 50, .5); x.fillRect(X + r() * S, Y + r() * S, 1.5, 1.5); }
    g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.07)"); x.fillStyle = g; x.fillRect(X, Y, S, S);
    [X, Y] = [S, S * 2]; x.fillStyle = "#E9D7A2"; x.fillRect(X, Y, S, S); x.strokeStyle = "rgba(160,120,50,.55)"; x.lineWidth = 2; x.beginPath();
    for (let t = 0; t < 40; t += .1){ const rr = t * 1.5; x.lineTo(X + 64 + Math.cos(t) * rr, Y + 64 + Math.sin(t) * rr); } x.stroke();
    g = null;
  });
  /* tiling textures: grass, asphalt, speckle (shoulders), water waves, water sparkles */
  const tileDots = (x, S, n, fn) => { for (let i = 0; i < n; i++){ const d = fn(i); for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) d(ox, oy); } };
  const grassArt = () => painted("grass", 256, 256, (x, S, _, r) => {
    x.fillStyle = grey(218); x.fillRect(0, 0, S, S);
    tileDots(x, S, 26, () => { const px = r() * S, py = r() * S, rr = 20 + r() * 40, l = r() < .5 ? 255 : 160; return (ox, oy) => { const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, rr); g.addColorStop(0, grey(l, .14)); g.addColorStop(1, grey(l, 0)); x.fillStyle = g; x.fillRect(px + ox - rr, py + oy - rr, rr * 2, rr * 2); }; });
    x.lineCap = "round";
    tileDots(x, S, 2600, () => { const px = r() * S, py = r() * S, l = 4 + r() * 5, a = -Math.PI / 2 + (r() - .5) * .9, c = grey(150 + r() * 105, .6); return (ox, oy) => { x.strokeStyle = c; x.lineWidth = 1.3; x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l); x.stroke(); }; });
  });
  const asphaltArt = () => painted("asphalt", 256, 256, (x, S, _, r) => {
    x.fillStyle = grey(226); x.fillRect(0, 0, S, S);
    for (const u of [.3, .7]){ const g = x.createLinearGradient(S * (u - .09), 0, S * (u + .09), 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(.5, "rgba(0,0,0,.09)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, S, S); }
    tileDots(x, S, 7000, () => { const px = r() * S, py = r() * S, c = grey(140 + r() * 115, .55), z = r() < .2 ? 2 : 1; return (ox, oy) => { x.fillStyle = c; x.fillRect(px + ox, py + oy, z, z); }; });
    tileDots(x, S, 700, () => { const px = r() * S, py = r() * S; return (ox, oy) => { x.fillStyle = "rgba(60,60,70,.35)"; x.fillRect(px + ox, py + oy, 2, 2); }; });
    // small hairline cracks and patched spots (kept off the tile edges so the tiling stays seamless)
    x.lineCap = "round"; x.lineJoin = "round";
    for (let i = 0; i < 5; i++){ let px = 30 + r() * (S - 60), py = 30 + r() * (S - 60); x.strokeStyle = "rgba(40,40,48,.45)"; x.lineWidth = 1.1; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 6; k++){ px = clamp(px + (r() - .5) * 18, 6, S - 6); py = clamp(py + 3 + r() * 7, 6, S - 6); x.lineTo(px, py); } x.stroke(); }
    for (let i = 0; i < 3; i++){ x.fillStyle = "rgba(0,0,0,.05)"; x.beginPath(); x.ellipse(40 + r() * (S - 80), 40 + r() * (S - 80), 10 + r() * 16, 6 + r() * 10, r() * 3, 0, Math.PI * 2); x.fill(); }
    // faint skid marks in the racing lines
    for (const u of [.3, .7]) for (let i = 0; i < 2; i++){ const cx0 = S * u + (r() - .5) * 14; x.strokeStyle = "rgba(20,20,24,.07)"; x.lineWidth = 4; x.beginPath(); x.moveTo(cx0, 0); x.bezierCurveTo(cx0 + 6, S * .33, cx0 - 6, S * .66, cx0, S); x.stroke(); }
  });
  const speckArt = () => painted("speck", 128, 128, (x, S, _, r) => {
    x.fillStyle = grey(226); x.fillRect(0, 0, S, S);
    tileDots(x, S, 1800, () => { const px = r() * S, py = r() * S, c = grey(160 + r() * 95, .5); return (ox, oy) => { x.fillStyle = c; x.fillRect(px + ox, py + oy, 1.5, 1.5); }; });
  });
  const waterArt = () => painted("water", 256, 256, (x, S, _, r) => {
    x.fillStyle = grey(222); x.fillRect(0, 0, S, S); x.lineCap = "round";
    tileDots(x, S, 170, () => { const px = r() * S, py = r() * S, rr = 6 + r() * 12, lite = r() < .6; return (ox, oy) => { x.strokeStyle = lite ? "rgba(255,255,255,.7)" : "rgba(0,30,60,.14)"; x.lineWidth = lite ? 2 : 3; x.beginPath(); x.arc(px + ox, py + oy, rr, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); }; });
  });
  const sparkleTex = () => { const t = canvasTex(128, 128, (x) => { const r = rng(77); for (let i = 0; i < 16; i++){ const px = 8 + r() * 112, py = 8 + r() * 112, s = 3 + r() * 5; const g = x.createRadialGradient(px, py, 0, px, py, s); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(px - s, py - s, s * 2, s * 2); x.strokeStyle = "rgba(255,255,255,.85)"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(px - s * 1.6, py); x.lineTo(px + s * 1.6, py); x.moveTo(px, py - s * 1.6); x.lineTo(px, py + s * 1.6); x.stroke(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

  /* the sky painted on the inside of a big dome: gradient, a warm sun glow, puffy clouds (or a nebula in space) */
  function skyArt(wname, sk, tone, key){
    return painted("sky:" + key, 1024, 512, (x, W, H, r) => {
      const top = tone(sk.top), hor = tone(sk.hor), haze = tone(sk.haze), space = wname === "space";
      const g = x.createLinearGradient(0, 0, 0, H);
      if (space){ g.addColorStop(0, css(top)); g.addColorStop(.5, css(hor)); g.addColorStop(1, css(top)); }
      else { g.addColorStop(0, css(top)); g.addColorStop(.3, css(top.clone().lerp(hor, .5))); g.addColorStop(.475, css(hor)); g.addColorStop(.5, css(haze)); g.addColorStop(1, css(haze)); }
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      const wrap = (fn) => { fn(0); fn(-W); fn(W); };
      if (space){
        const cols = [sk.n1, sk.n2, sk.n3].map(tone);
        for (let i = 0; i < 46; i++){ const px = r() * W, py = H * (.15 + r() * .7), rr = 30 + r() * 110, c = cols[i % 3], a = .14 + r() * .2; wrap((o) => { const rg = x.createRadialGradient(px + o, py, 0, px + o, py, rr); rg.addColorStop(0, css(c, a)); rg.addColorStop(.5, css(c, a * .4)); rg.addColorStop(1, css(c, 0)); x.fillStyle = rg; x.fillRect(px + o - rr, py - rr, rr * 2, rr * 2); }); }
        return;
      }
      const su = mod(Math.atan2(SUN[2], -SUN[0]) / (Math.PI * 2), 1) * W, sv = H * (.5 - 20 / 180), sun = tone(sk.sun);
      wrap((o) => { const rg = x.createRadialGradient(su + o, sv, 0, su + o, sv, 240); rg.addColorStop(0, css(sun, .8)); rg.addColorStop(.18, css(sun, .35)); rg.addColorStop(1, css(sun, 0)); x.fillStyle = rg; x.fillRect(su + o - 240, sv - 240, 480, 480); });
      const cloud = new THREE.Color(1, 1, 1).lerp(hor, sk.cloudTint || .06), shade = cloud.clone().lerp(top, .22).multiplyScalar(.93);
      for (let i = 0; i < sk.clouds; i++){
        const cx = r() * W, cy = H * (.5 - (3 + r() * 14) / 180), cw = 16 + r() * 36, ch = cw * (.3 + r() * .1), n = 4 + Math.floor(cw / 9), puffs = [];
        for (let k = 0; k < n; k++){ const t = k / (n - 1); puffs.push([cx + (t - .5) * cw, ch * (.45 + .55 * Math.sin(Math.PI * t)) * (.8 + r() * .4) + ch * .3]); }
        wrap((o) => {
          x.fillStyle = css(shade); puffs.forEach(([px, rr]) => { disc(x, px + o, cy - rr * .3 + rr * .22, rr); x.fill(); });
          x.fillStyle = css(cloud); puffs.forEach(([px, rr]) => { disc(x, px + o - rr * .06, cy - rr * .3, rr * .92); x.fill(); });
        });
      }
    });
  }
  /* a tiny sky box for shiny reflections on the karts and the water */
  function envCube(top, hor, haze, gnd){
    const mk = (draw) => { const cv = document.createElement("canvas"); cv.width = cv.height = 32; draw(cv.getContext("2d")); return cv; };
    const side = (sun) => mk((x) => { const g = x.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, css(top)); g.addColorStop(.42, css(hor)); g.addColorStop(.5, css(haze)); g.addColorStop(.56, css(gnd)); g.addColorStop(1, css(gnd.clone().multiplyScalar(.55))); x.fillStyle = g; x.fillRect(0, 0, 32, 32);
      if (sun){ const r = x.createRadialGradient(16, 9, 0, 16, 9, 12); r.addColorStop(0, "rgba(255,255,255,.95)"); r.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = r; x.fillRect(0, 0, 32, 32); } });
    const up = mk((x) => { x.fillStyle = css(top.clone().lerp(new THREE.Color(1, 1, 1), .25)); x.fillRect(0, 0, 32, 32); });
    const down = mk((x) => { x.fillStyle = css(gnd.clone().multiplyScalar(.45)); x.fillRect(0, 0, 32, 32); });
    const t = new THREE.CubeTexture([side(true), side(false), up, down, side(false), side(true)]); t.needsUpdate = true; return t;
  }
  /* distant layered hills / mountains / cloud banks: three rings of vertex-colored curtains that fade into the haze */
  function ridges(sk, tone, rnd, base){
    const G = Geo(), haze = tone(sk.haze), white = new THREE.Color(1, 1, 1);
    const radii = [470, 640, 830], amps = sk.ridge === "cloud" ? [40, 70, 110] : [34, 72, 150], hz = [.22, .45, .64];
    sk.layers.forEach((hex, li) => {
      const col = tone(hex), A = amps[li], n = 260, p = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6];
      const hf = (a) => {
        const round = .55 + .22 * Math.sin(2 * a + p[0]) + .14 * Math.sin(5 * a + p[1]) + .06 * Math.sin(11 * a + p[2]) + .03 * Math.sin(23 * a + p[3]);
        if (sk.ridge === "peaks" && li === 2){ const m = .5 + .5 * (.55 * Math.sin(3 * a + p[0]) + .3 * Math.sin(7 * a + p[1]) + .15 * Math.sin(17 * a + p[2])); return A * (.18 + .82 * m * m) + A * .05 * Math.abs(Math.sin(29 * a + p[3])); }
        if (sk.ridge === "trees") return A * (round * .8 + .1 * Math.abs(Math.sin(70 * a + p[3])) + .06 * Math.abs(Math.sin(33 * a)));
        if (sk.ridge === "cloud") return A * (.3 + .35 * Math.pow(Math.abs(Math.sin(6 * a + p[0])), .6) + .25 * Math.pow(Math.abs(Math.sin(13 * a + p[1])), .6));
        return A * round;
      };
      const snow = sk.ridge === "peaks" && li === 2 ? .3 : 0;
      const top = col.clone().lerp(white, .1 + snow).lerp(haze, hz[li]), mid = col.clone().multiplyScalar(.82).lerp(haze, hz[li] + .12), bot = haze;
      let prev = null;
      for (let i = 0; i <= n; i++){
        const a = i / n * Math.PI * 2, h = hf(a), rr = radii[li] * (1 + .05 * Math.sin(3 * a + p[3])), cur = [Math.cos(a) * rr, Math.sin(a) * rr, h];
        if (prev){ const [x0, z0, h0] = prev, [x1, z1, h1] = cur;
          G.quad4([x0, base - 2, z0], [x1, base - 2, z1], [x1, base + h1 * .55, z1], [x0, base + h0 * .55, z0], bot, bot, mid, mid);
          G.quad4([x0, base + h0 * .55, z0], [x1, base + h1 * .55, z1], [x1, base + h1, z1], [x0, base + h0, z0], mid, mid, top, top); }
        prev = cur;
      }
    });
    return G;
  }
  /* the painted far backdrop: one picture per world (576 tall, width per world), already a seamless tile: sky, distant land,
     then flat ground in the bottom part. Made into one square canvas, cached per look: the picture used as is (no crossfade,
     never mirrored), its sky color carried up above it and its ground color below, a slight blur (far = soft; blurred with
     wrapped neighbors so the tile edges stay seamless), a touch of haze, its ground fading into the fog, its top into the dome. */
  const BACK = {}, BACK_GROUND = { space:.68, sky:.62, river:.68, hills:.69, treehouse:.74, pinwheel:.75 };   // where its ground starts
  const BACK_SIZE = 1024, BACK_PX = .784;   // square canvas; world units per picture pixel (keeps every world's scenery the same size)
  const lookOf = (c) => (STYLE[c.world] ? c.world : "space") + (c.plain ? ":p" : "") + (K.fx(c).calm ? ":c" : "");   // cache key of a world's look
  function backdrop(wname, sk, tone, c, key, done){
    const b = BACK[key];
    if (b){ if (b.cv) done(b.cv, b.info); else if (b.wait) b.wait.push(done); return; }
    const rec = BACK[key] = { wait:[done] };
    new THREE.TextureLoader().load("/assets/games/arcade-bg/race-" + wname + ".webp", (t) => {
      const img = t.image, iw = img.width, ih = img.height, S = BACK_SIZE, IH = Math.round(ih * S / iw), T0 = Math.round((S - IH) * .72);   // picture rows keep its aspect
      const cv = document.createElement("canvas"); cv.width = cv.height = S; const x = cv.getContext("2d");
      const calm = K.fx(c).calm, filt = "blur(1.5px)" + (c.plain ? " grayscale(0.75)" : calm ? " saturate(0.75)" : ""), canFilter = "filter" in x;
      const st = document.createElement("canvas"); st.width = S * 3; st.height = S; const sx = st.getContext("2d");   // laid out sharp first: three tiles side by side, sky color above, ground below
      for (const ox of [0, S, S * 2]){ sx.drawImage(img, 0, 0, iw, 2, ox, 0, S, T0 + 2); sx.drawImage(img, 0, ih - 2, iw, 2, ox, T0 + IH - 2, S, S - T0 - IH + 2); sx.drawImage(img, 0, 0, iw, ih, ox, T0, S, IH); }
      if (canFilter) x.filter = filt;
      x.drawImage(st, -S, 0);   // then blurred in one go, so the tile edges blur into the next tile and stay seamless
      if (canFilter) x.filter = "none";
      if (!canFilter && c.plain){ const d = x.getImageData(0, 0, S, S), p = d.data; for (let i = 0; i < p.length; i += 4){ const l = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; p[i] = l + (p[i] - l) * .3; p[i + 1] = l + (p[i + 1] - l) * .3; p[i + 2] = l + (p[i + 2] - l) * .3; } x.putImageData(d, 0, 0); }
      const haze = tone(sk.haze), gy = T0 + IH * (BACK_GROUND[wname] || .68);
      x.fillStyle = css(haze, .1); x.fillRect(0, 0, S, S);   // far away = a little softer and lighter
      let g = x.createLinearGradient(0, gy - IH * .01, 0, gy + IH * .1); g.addColorStop(0, css(haze, 0)); g.addColorStop(1, css(haze, .85)); x.fillStyle = g; x.fillRect(0, gy - IH * .01, S, S);   // its ground melts into the fog
      x.globalCompositeOperation = "destination-out"; g = x.createLinearGradient(0, 0, 0, T0 * .75); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, S, T0 * .75); x.globalCompositeOperation = "source-over";   // its top melts into the sky dome
      rec.cv = cv; rec.info = { iw, T0, IH }; t.dispose();
      const fns = rec.wait; rec.wait = null; fns.forEach((fn) => fn(cv, rec.info));
    }, undefined, () => { rec.wait = null; });   // missing picture: the drawn sky and hills stay
  }
  function groundMesh(T, st, tone, rnd, bin, wname){
    const S = 1800, seg = 90, g = bin.add(new THREE.PlaneGeometry(S, S, seg, seg).rotateX(-Math.PI / 2));
    const pa = g.attributes.position, uv = g.attributes.uv, cols = [], base = tone(st.ground), lite = base.clone().lerp(tone("#F4F08A"), .3), dark = base.clone().multiplyScalar(.66);
    const b = T.box, M = 210, p = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < pa.count; i++){
      const x = pa.getX(i), z = pa.getZ(i); uv.setXY(i, x / 7, z / 7);
      const n = .5 + .5 * (.55 * Math.sin(x * .023 + p[0]) * Math.sin(z * .019 + p[1]) + .45 * Math.sin((x + z) * .051 + p[2]) * Math.cos((x - z) * .037));
      const c = dark.clone().lerp(base, Math.min(1, n * 1.7)).lerp(lite, Math.max(0, n - .55) * 1.5); cols.push(c.r * 1.1, c.g * 1.1, c.b * 1.1);
      const d = Math.max(b.x0 - M - x, x - b.x1 - M, b.z0 - M - z, z - b.z1 - M);
      if (d > 0){ let h = Math.min(1, d / 220); h = h * h * (4 + 12 * n); if (wname === "river") h *= clamp((Math.abs(x - riverX(z)) - 18) / 50, 0, 1); pa.setY(i, h); }
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
    return new THREE.Mesh(g, bin.add(new THREE.MeshLambertMaterial({ map:bin.add(tex(grassArt(), true, 4)), vertexColors:true })));
  }

  /* ---------- the five course shapes (control points [x, y, z]) ---------- */
  const ring = (n, fn, a0) => { const out = []; for (let i = 0; i < n; i++) out.push(fn(a0 + i / n * Math.PI * 2)); return out; };
  const SHAPES = [
    { name:"Loop Lane", pts:() => ring(16, (a) => { const r = 1 + .08 * Math.sin(a * 2); return [Math.cos(a) * 84 * r, 0, Math.sin(a) * 54 * r]; }, Math.PI / 2) },
    { name:"Twisty Eight", pts:() => ring(22, (t) => [Math.sin(t) * 92, 7.5 * (1 + Math.cos(t)) / 2, Math.sin(t) * Math.cos(t) * 64], Math.PI + .4) },
    { name:"Wiggle Way", ramp:[0, -50], pts:() => ring(30, (a) => { const s = Math.sin(a); return [Math.cos(a) * 108, 0, s * 50 + Math.sin(a * 6) * 13 * s * s]; }, Math.PI / 2) },
    { name:"Bean Bend", ramp:[0, 58], pts:() => ring(20, (a) => [Math.cos(a) * 90 + 26 * Math.exp(-Math.pow(wrapA(a - Math.PI), 2) / .3), 0, Math.sin(a) * 58], -Math.PI / 2) },
    { name:"Clover Run", ramp:[-64, -30], pts:() => ring(30, (a) => { const r = 74 + 20 * Math.cos(3 * a); return [Math.cos(a) * r, 0, Math.sin(a) * r * .82]; }, Math.PI / 6) },
    // track 6 (only on a six-world tour): five gentle bends a lap, the longest loop, with a jump ramp
    { name:"Flower Loop", ramp:[0, -69], pts:() => ring(35, (a) => { const r = 84 + 9 * Math.cos(5 * a); return [Math.cos(a) * r, 0, Math.sin(a) * r * .82]; }, Math.PI / 2) },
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
  /* each world's daylight: sky dome (top, horizon, haze = fog), sun and bounce light, clouds, far ridges (layers near → far) */
  const SKY = {
    space:     { top:"#05021C", hor:"#2A0E5C", haze:"#1A0B45", sun:"#E6DCFF", sunI:.55, hemi:.62, ground:"#2A1A5C", fog:[120, 720], n1:"#FF5CD6", n2:"#5CF2FF", n3:"#7A4CFF" },
    sky:       { top:"#2E7BEA", hor:"#BFE6FF", haze:"#D2EDFF", sun:"#FFF2DA", sunI:.6, hemi:.82, ground:"#E8F0FF", fog:[130, 780], clouds:40, ridge:"cloud", layers:["#FFFFFF", "#EEF5FF", "#DCEAFF"] },
    river:     { top:"#2B86D6", hor:"#A9E4EC", haze:"#C0E8EA", sun:"#FFEACC", sunI:.85, hemi:.56, ground:"#3E6A34", fog:[110, 650], clouds:16, ridge:"peaks", layers:["#3FA35A", "#4E8E7E", "#7C9CC4"] },
    hills:     { top:"#5A3496", hor:"#FFB3C7", haze:"#F2B4CC", sun:"#FFD9B0", sunI:.82, hemi:.6, ground:"#4E6A3A", fog:[110, 650], clouds:12, cloudTint:.3, ridge:"round", layers:["#86D068", "#B48CFF", "#9C7AD8"] },
    treehouse: { top:"#2E7A94", hor:"#E8E4A6", haze:"#B6D29C", sun:"#FFE2A8", sunI:.7, hemi:.55, ground:"#2F4A22", fog:[80, 520], clouds:8, ridge:"trees", layers:["#2E6B38", "#3E7E52", "#6E9A86"] },
    pinwheel:  { top:"#2A73C8", hor:"#C2F0DE", haze:"#C8ECDD", sun:"#FFF0D2", sunI:.85, hemi:.56, ground:"#46743A", fog:[110, 650], clouds:18, ridge:"round", layers:["#56BE66", "#4FA58A", "#7FA6CC"] },
  };
  const tq = (G, T, s0, s1, o0, o1, h, col, uv) => G.quad(T.pt(s0, o0, h), T.pt(s0, o1, h), T.pt(s1, o1, h), T.pt(s1, o0, h), col, undefined, uv);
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
      const { T, th, tone, rnd, put, glow, far, deco, spot, plain, group, bin } = x;
      const white = tone("#FFFFFF");
      put("box", 0, -40, 0, 2000, 1, 2000, white);
      /* volumetric clouds (owner 2026-12-27: "make the clouds volumetric"): each cloud is a cumulus cluster of smooth puffs
         with a flat base; light is baked into the vertices — a bright, warm sunlit top, a soft lavender-blue underside and
         shadowed creases where puffs meet — and every cloud shares one mesh (one draw call), no surface texture */
      const SUN = new THREE.Vector3(260, 220, -520).normalize(), top = tone("#FFFFFF"), warm = tone("#FFF4E2"), under = tone("#9FB0D8"), crease = tone("#C4D0EC");
      const unit = [1, 2].map((d) => new THREE.IcosahedronGeometry(1, d)), P = [], N = [], Cc = [], v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
      const cumulus = (cx, cy, cz, size, detail) => {
        const k = 4 + Math.floor(rnd() * 4), puffs = [[0, size * .15, 0, size]];
        for (let i = 0; i < k; i++){ const a = rnd() * Math.PI * 2, d = size * (.6 + rnd() * .7), r = size * (.45 + rnd() * .35); puffs.push([Math.cos(a) * d * 1.3, r * (.1 + rnd() * .3), Math.sin(a) * d * .8, r]); }
        for (let i = 0; i < 1 + (rnd() * 2 | 0); i++){ const r = size * (.4 + rnd() * .25); puffs.push([(rnd() - .5) * size, size * (.65 + rnd() * .3), (rnd() - .5) * size * .6, r]); }
        const base = cy - size * .1, hi = cy + size * 1.5, g = unit[detail - 1], pos = g.attributes.position;
        for (const [px, py, pz, r] of puffs){
          for (let i = 0; i < pos.count; i++){
            n.fromBufferAttribute(pos, i); v.copy(n).multiplyScalar(r).add({ x:cx + px, y:cy + py, z:cz + pz });
            let nn = n;
            if (v.y < base){ v.y = base; nn = n.clone().set(0, -1, 0); }   // the flat bottom of a cumulus
            const h = Math.max(0, Math.min(1, (v.y - base) / (hi - base))), lit = Math.max(0, nn.dot(SUN));
            const inner = Math.min(1, Math.hypot(v.x - cx, v.z - cz) / (size * 1.6));   // creases toward the middle sit in shade
            c.copy(under).lerp(crease, Math.min(1, h * 2.2)).lerp(top, Math.min(1, Math.max(0, h * 1.6 - .25 + nn.y * .35))).lerp(warm, lit * .55);
            if (nn.y < -.5) c.copy(under);
            c.multiplyScalar(.92 + .08 * inner);
            P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); Cc.push(c.r, c.g, c.b);
          }
        }
      };
      for (let s = 0; s < T.L; s += 7) for (const sd of [-1, 1]){ const r = 1.2 + rnd() * 1.3, p = T.pt(s + rnd() * 3, sd * (OUTER + 1.6 + rnd() * 1.6), -.2); cumulus(p[0], p[1], p[2], r, 1); }   // banks along the road
      for (let s = 0; s < T.L; s += 14){ const r = 3 + rnd() * 2, p = T.pt(s, (rnd() - .5) * 10, -1.3 - r * 1.2); cumulus(p[0], p[1], p[2], r, 1); }                 // the cloud sea under the road
      for (let i = 0; i < 26 * deco; i++){ const p = spot(10, 150); if (!p) continue; cumulus(p[0], -20 + rnd() * 40, p[1], 4 + rnd() * 4, 2); }                       // big floating clouds
      unit.forEach((g) => g.dispose());
      const CG = new THREE.BufferGeometry(); CG.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); CG.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); CG.setAttribute("color", new THREE.Float32BufferAttribute(Cc, 3));
      const cm = new THREE.Mesh(bin.add(CG), bin.add(new THREE.MeshBasicMaterial({ vertexColors:true })));
      cm.matrixAutoUpdate = false; group.add(cm);   // the light is baked into its colors, so the scene's lights leave it alone
      if (!plain){
        [.2, .52, .8].forEach((fr) => { const s = fr * T.L, p = T.pt(s, 0, -.8), hd = T.head(s); RAINBOW.forEach((col, k) => { const r = OUTER + 4.5 - k * 1.05; glow("arc", p[0], p[1], p[2], r, r, r, tone(col), hd); }); });
        for (let i = 0; i < 9; i++){ const p = spot(14, 90); if (!p) continue; const y = 14 + rnd() * 22, col = tone(RAINBOW[i % 6]); put("sph", p[0], y, p[1], 4, 4.6, 4, col); put("cone", p[0], y - 4.4, p[1], 2.2, 3, 2.2, col, 0, Math.PI); put("box", p[0], y - 6.6, p[1], 1.6, 1.2, 1.6, tone("#A86B3C")); }
      }
      far("sph", 260, 220, -520, 40, 40, 40, tone("#FFF3B0"));
    },
    river(x){   // river with bridges, lily pads, floating buoys, reeds, round trees
      const { T, th, tone, rnd, put, glow, deco, spot, G, group, bin, anims, skc, tput } = x;
      const water = tone("#2F9FE3"), sand = tone("#E5CF8E"), stone = tone("#9AA3AE"), WG = Geo({ uv:true }), one = new THREE.Color(1, 1, 1);
      for (let z = -700; z < 700; z += 8){ const a = riverX(z), b = riverX(z + 8); WG.quad([a - 11, .05, z], [a + 11, .05, z], [b + 11, .05, z + 8], [b - 11, .05, z + 8], one, undefined, [0, z / 22, 1, (z + 8) / 22]); G.quad([a - 14, .04, z], [a - 11, .04, z], [b - 11, .04, z + 8], [b - 14, .04, z + 8], sand); G.quad([a + 11, .04, z], [a + 14, .04, z], [b + 14, .04, z + 8], [b + 11, .04, z + 8], sand); }
      // shiny water that mirrors the sky, with slow waves
      const wt = bin.add(tex(waterArt(), true, 4));
      group.add(new THREE.Mesh(bin.add(WG.build()), bin.add(new THREE.MeshPhongMaterial({ color:water, map:wt, specular:0xffffff, shininess:90, envMap:bin.add(envCube(skc.top, skc.hor, skc.haze, skc.ground)), reflectivity:.32, combine:THREE.MixOperation, side:THREE.DoubleSide }))));
      // sparkles drifting on the water (one scrolling texture)
      const pos = [], uv = [], idx = []; let k = 0;
      for (let z = -700; z <= 700; z += 8, k++){ const a = riverX(z); pos.push(a - 10.5, .09, z, a + 10.5, .09, z); uv.push(0, z / 20, 2, z / 20); if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k + 1, 2 * k - 2, 2 * k + 1, 2 * k); }
      const rg = bin.add(new THREE.BufferGeometry()); rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx);
      const rt = bin.add(sparkleTex()), rm = bin.add(new THREE.MeshBasicMaterial({ map:rt, transparent:true, opacity:.8, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide }));
      group.add(new THREE.Mesh(rg, rm)); anims.push((t, dt) => { rt.offset.y -= dt * .3; rt.offset.x = Math.sin(t * .6) * .04; rm.opacity = .55 + .3 * Math.sin(t * 2.3); });
      // a striped lighthouse down the river
      for (const z of [-250, 250, -330, 330, -180]){ const lx = riverX(z) + 26; if (!T.clear(lx, z, 12)) continue;
        const red = tone("#E2483D"), white = tone("#FFFFFF");
        tput(PR.rock)("ico", lx, .6, z, 6, 2.4, 6, stone); for (let s = 0; s < 6; s++){ const r = 2.1 - s * .1; tput(PR.white)("cyl", lx, 2.6 + s * 2.6, z, r, 2.6, r, s % 2 ? white : red); }
        tput(PR.white)("cyl", lx, 17.6, z, 2.6, .35, 2.6, tone("#2A2638")); glow("cyl", lx, 18.8, z, 1.2, 2, 1.2, tone("#FFE9A8")); tput(PR.white)("cone", lx, 20.9, z, 1.9, 2.2, 1.9, red); break; }
      T.humps.forEach((hp) => {   // bridge posts, glowing rails and stone supports
        for (let d = -hp.half + 1; d <= hp.half - 1; d += 2.5) for (const sd of [-1, 1]){ const p = T.pt(hp.sc + d, sd * (OUTER - .35), 0); put("box", p[0], p[1] + .7, p[2], .3, 1.4, .3, tone("#FFFFFF")); }
        for (let d = -hp.half; d < hp.half; d += T.step) for (const sd of [-1, 1]) tw(x.Gl, T, hp.sc + d, hp.sc + d + T.step, sd * (OUTER - .35), 1.2, 1.42, tone(th.neon2));
        for (const d of [-hp.half * .45, 0, hp.half * .45]) for (const sd of [-1, 1]){ const p = T.pt(hp.sc + d, sd * HALF, 0), h = p[1] - 1; if (h > .3) put("box", p[0], h / 2, p[2], 1.3, h, 1.3, stone, T.head(hp.sc + d)); }
      });
      for (let i = 0; i < 70 * deco; i++){ const z = -250 + rnd() * 500, xx = riverX(z) + (rnd() - .5) * 17; if (!T.clear(xx, z, 0)) continue; if (i % 4) put("disc", xx, .1, z, 1 + rnd(), 1, .8 + rnd() * .8, tone("#3FAE4F")); else { put("sph", xx, .4, z, .7, .7, .7, tone(i % 8 ? th.neon2 : th.accent)); glow("box", xx, 1.2, z, .12, .9, .12, tone(th.neon)); } }
      for (let i = 0; i < 50 * deco; i++){ const z = -200 + rnd() * 400, sd = rnd() < .5 ? -1 : 1, xx = riverX(z) + sd * (12 + rnd() * 2); if (!T.clear(xx, z, 1)) continue; for (let j = 0; j < 3; j++) put("cyl", xx + (rnd() - .5), .9, z + (rnd() - .5), .07, 1.8 + rnd(), .07, tone("#5E8F3A")); }
      for (let i = 0; i < 24 * deco; i++){ const z = -200 + rnd() * 400, xx = riverX(z) + (rnd() < .5 ? -1 : 1) * (14 + rnd() * 3); if (T.clear(xx, z, 1)) tput(PR.rock)("ico", xx, .3, z, 1 + rnd(), .7, 1 + rnd(), stone, rnd() * 6); }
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
      const { T, th, tone, rnd, put, glow, deco, spot, plain, group, bin, anims, f, tput, blob } = x;
      const bark = tone("#8A5A3A"), leaves = [tone("#3A8A48"), tone("#4CAA62"), tone("#2E7A40")], wood = tone("#C98A4B"), rope = tone("#E2C48E");
      const tree = (px, pz, tr, h, house) => {
        tput(PR.bark)("cyl", px, h / 2, pz, tr, h, tr, bark); blob(px, pz, tr * 3.2);
        for (let j = 0; j < 3; j++){ const cr = 8 + rnd() * 6; tput(PR.leaf)("sph", px + (rnd() - .5) * 8, h + (rnd() - .2) * 6, pz + (rnd() - .5) * 8, cr, cr * .8, cr, leaves[j], rnd() * 3); }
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
      const pin = (px, pz, h, sc, hd) => { put("cyl", px, h / 2, pz, .12 * sc, h, .12 * sc, tone("#FFFFFF")); const m = new THREE.Mesh(blade, mats.flat); m.position.set(px, h, pz); m.rotation.y = hd; m.scale.setScalar(sc); group.add(m); spinners.push(m); };
      for (let i = 0; i < 22 * deco + 4; i++){ const s = (i + rnd() * .5) / (22 * deco + 4) * T.L, sd = i % 2 ? 1 : -1, p = T.pt(s, sd * (OUTER + 3 + rnd() * 8), 0); if (T.clear(p[0], p[2], 1.5)) pin(p[0], p[2], 6 + rnd() * 3, 1.9, T.head(s)); }
      for (let i = 0; i < 8; i++){ const p = spot(25, 200); if (p) pin(p[0], p[1], 20, 5, rnd() * 6); }
      for (let s = 0; s < T.L; s += 1.6) for (const sd of [-1, 1]){ if (rnd() < .35 * (2 - deco)) continue; const p = T.pt(s, sd * (OUTER + 1.2 + rnd() * 1.6), -ROAD_Y); if (!T.clear(p[0], p[2], .6)) continue; put("sph", p[0], .45, p[2], .34, .28, .34, FL[Math.floor(rnd() * 5)]); }   // flower borders along the road
      anims.push((t, dt, windy) => spinners.forEach((m, i) => { m.rotation.z += dt * (1.3 + (i % 3) * .5) * (windy ? 2 : 1); }));
      for (let i = 0; i < 130 * deco; i++){ const p = spot(1, 90); if (p) put("cone", p[0], .35, p[1], .25, .7, .25, tone(i % 2 ? "#3E9E4E" : "#58B860")); }
    },
  };

  /* ---------- race-day dressing for the grassy worlds: hay bales, cones, tire stacks, fences, chevron signs on the
     outside of bends, round trees and pines of a few sizes, bushes, rocks, rolled bales in the fields ---------- */
  const DRESS = {
    river:     { side:["bales", "cones", "fence", "tires"], leaves:["#3FA34F", "#2E8C46", "#5DBB5A", "#76C05A"], groves:16, rocks:12, pines:.15, avoid:(x, z) => Math.abs(x - riverX(z)) < 19 },
    hills:     { side:["bales", "tires", "cones", "fence"], leaves:["#4FBF5A", "#7BD15C", "#3FAE6F", "#9AD65C"], groves:12, rolls:10, rocks:6 },
    pinwheel:  { side:["bales", "fence", "cones", "tires"], leaves:["#4FB35E", "#68C46A", "#3E9E52"], groves:10, rolls:14, rocks:4, pines:.2 },
    treehouse: { side:["fence", "bales", "fence", "cones"], leaves:["#2F7A3E", "#3E9B5A", "#4FA860"], groves:0, belt:"bush", rocks:16 },
  };
  function dress(x, o){
    const { T, th, tone, rnd, deco, spot, tput, blob, tree, bush } = x;
    const avoid = o.avoid || (() => false), ok = (px, pz, m) => T.clear(px, pz, m) && !avoid(px, pz);
    const leaves = o.leaves.map(tone), leaf = () => leaves[Math.floor(rnd() * leaves.length)];
    const hay = tone("#E8C35A"), strap = tone("#7A5A2A"), orange = tone("#FF7A2F"), orange2 = tone("#D9541E"), white = tone("#FFFFFF"), wood = tone("#B07A47"), paint = tone(th.accent), stone = tone("#A4ACB6"), post = tone("#5A5A66");
    const at = (s, off) => { const p = T.pt(s, off, -ROAD_Y); return [p[0], p[2]]; };
    const bale = (px, y, pz, ry) => { tput(PR.hay)("box", px, y, pz, 1.1, 1, 2, hay, ry); for (const t of [-.5, .5]) tput(PR.white)("box", px + Math.sin(ry) * t, y, pz + Math.cos(ry) * t, 1.13, 1.03, .08, strap, ry); };
    const cone = (px, pz, ry) => { tput(PR.white)("box", px, .06, pz, .9, .12, .9, orange2, ry); tput(PR.white)("cone", px, .64, pz, .42, 1.05, .42, orange); tput(PR.white)("cyl", px, .68, pz, .25, .16, .25, white); blob(px, pz, .75); };
    for (let s = 26, i = 0; s < T.L - 24; s += 22 + rnd() * 18, i++){
      const ix = T.loc(s)[0];
      if (T.humpAt(s) || T.P[ix].y > .5 || (T.ramp && Math.abs(wrapS(s - T.ramp.s, T.L)) < 24)) continue;
      const hd = T.head(s), D = T.D[ix], R = T.R[ix], a = T.pt(s - 12, 0, 0), b = T.pt(s + 12, 0, 0), p = T.pt(s, 0, 0);
      const mx = (a[0] + b[0]) / 2 - p[0], mz = (a[2] + b[2]) / 2 - p[2], inner = Math.sign(mx * R.x + mz * R.z) || 1;
      if (Math.hypot(mx, mz) > 1.4){   // a bend: a chevron board on the outside, arrows pointing the way it turns
        const sg = -inner, [cx, cz] = at(s, sg * (OUTER + 2.2)); if (!ok(cx, cz, 1.2)) continue;
        for (const k of [-1.1, 1.1]) tput(PR.white)("box", cx + D.x * k, .8, cz + D.z * k, .16, 1.6, .16, post, hd);
        tput(sg < 0 ? PR.chevR : PR.chevL)("box", cx, 1.75, cz, 3.2, 1.05, .14, white, hd + sg * Math.PI / 2); blob(cx, cz, 1.9); continue;
      }
      const kind = o.side[i % o.side.length], sd = rnd() < .5 ? -1 : 1;
      if (kind === "bales"){ const [cx, cz] = at(s, sd * (OUTER + 2.6)); if (!ok(cx, cz, 1.6)) continue; for (const k of [-1.05, 1.05]) bale(cx + D.x * k, .5, cz + D.z * k, hd); bale(cx, 1.5, cz, hd); blob(cx, cz, 2.8); }
      else if (kind === "cones"){ for (let k = 0; k < 4; k++){ const [cx, cz] = at(s + k * 2.2, sd * (OUTER + 1.4)); if (ok(cx, cz, .6)) cone(cx, cz, hd); } }
      else if (kind === "tires"){ const [cx, cz] = at(s, sd * (OUTER + 2)); if (!ok(cx, cz, 1.2)) continue;
        for (const k of [-1, 0, 1]) for (let t = 0; t < 3; t++){ const pnt = (k + t) % 2 !== 0; tput(pnt ? PR.white : PR.tire)("cyl", cx + D.x * k * 1.1, .18 + t * .36, cz + D.z * k * 1.1, .52, .34, .52, pnt ? paint : white); }
        blob(cx, cz, 2.4); }
      else if (kind === "fence"){ let last = null;
        for (let j = 0; j < 7; j++){ const [px, pz] = at(s + j * 3, sd * (OUTER + 3.2)); if (!ok(px, pz, 1.4)){ last = null; continue; }
          tput(PR.plank)("box", px, .7, pz, .22, 1.4, .22, wood);
          if (last){ const dx = px - last[0], dz = pz - last[1], len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz); for (const y of [.5, 1.05]) tput(PR.plank)("box", (px + last[0]) / 2, y, (pz + last[1]) / 2, .1, .18, len, wood, ang); }
          last = [px, pz]; } }
    }
    for (let s = 0; s < T.L; s += 6){   // a belt of trees and bushes a little way off the road
      if (rnd() > .5 * deco) continue;
      const sd = rnd() < .5 ? -1 : 1, [px, pz] = at(s, sd * (OUTER + 6 + rnd() * 24)); if (!ok(px, pz, 3.5)) continue;
      if (o.belt === "bush" || rnd() < .35) bush(px, pz, .8 + rnd() * .6, leaf()); else tree(px, pz, .7 + rnd() * .7, leaf(), o.pines && rnd() < o.pines);
    }
    for (let i = 0; i < o.groves * deco; i++){   // groves further out
      const c0 = spot(10, 170); if (!c0) continue;
      const n = 3 + Math.floor(rnd() * 5); for (let k = 0; k < n; k++){ const px = c0[0] + (rnd() - .5) * 26, pz = c0[1] + (rnd() - .5) * 26; if (ok(px, pz, 4)) tree(px, pz, .9 + rnd() * .9, leaf(), o.pines && rnd() < o.pines); }
    }
    for (let i = 0; i < (o.rolls || 0) * deco; i++){ const p = spot(4, 120); if (!p || avoid(p[0], p[1])) continue; tput(PR.hay)("cyl", p[0], 1, p[1], 1, 1.7, 1, hay, rnd() * 6, 0, Math.PI / 2); blob(p[0], p[1], 1.7); }
    for (let i = 0; i < (o.rocks || 0) * deco; i++){ const p = spot(3, 140); if (!p || avoid(p[0], p[1])) continue; const r = .8 + rnd() * 1.8; tput(PR.rock)("ico", p[0], r * .25, p[1], r, r * .65, r * .9, stone, rnd() * 6); blob(p[0], p[1], r * 1.1); }
  }

  /* ---------- build one track's world: road, start gate, props, hazards, coins, sky, lights ---------- */
  function buildWorld(c, T, level){
    const th = K.theme(c), f = K.fx(c), tone = toner(c), plain = !!c.plain, deco = (plain ? .35 : 1) * (c.big ? 1.3 : 1);   // a big loop gets more scenery
    const wname = STYLE[c.world] ? c.world : "space", st = STYLE[wname];
    const bin = Bin(), group = new THREE.Group(), anims = [], rnd = rng(9001 + level * 977 + wname.length * 131);
    const tpl = templates(), G = Geo({ uv:true, reg:PR.white, shade:c.world === "sky" ? .08 : .28 }), Gl = Geo(), F = Geo(), dot = bin.add(dotTex());
    const sk = SKY[wname], skc = { top:tone(sk.top), hor:tone(sk.hor), haze:tone(sk.haze), ground:tone(sk.ground) };
    const mats = {
      flat:bin.add(new THREE.MeshLambertMaterial({ vertexColors:true, side:THREE.DoubleSide })),
      glow:bin.add(new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide })),
      far:bin.add(new THREE.MeshLambertMaterial({ vertexColors:true, fog:false, emissive:0x1a1a1a })),
      prop:bin.add(new THREE.MeshLambertMaterial({ map:bin.add(tex(propArt())), vertexColors:true, side:THREE.DoubleSide })),   // textured props (no extra anisotropy: far ones soften)
    };
    mats.stat = mats.prop;   // the big merged scenery mesh uses the props sheet too (its plain parts get the grain cell)
    const mk = (geo) => (k, x, y, z, sx, sy, sz, col, ry, rx, rz) => geo.add(tpl[k], x, y, z, ry, sx, sy, sz, col, rx, rz);
    const put = mk(G), glow = mk(Gl), far = mk(F);
    const spot = (m, spread) => { for (let k = 0; k < 12; k++){ const x = T.box.x0 - spread + rnd() * (T.box.x1 - T.box.x0 + spread * 2), z = T.box.z0 - spread + rnd() * (T.box.z1 - T.box.z0 + spread * 2); if (T.clear(x, z, m)) return [x, z]; } return null; };
    const n = T.n, step = T.step;
    // textured props (one merged mesh on the props sheet) and soft round shadows under them (one more)
    const TG = Geo({ uv:true, shade:.32, reg:PR.white }), SD = Geo({ uv:true }), one = new THREE.Color(1, 1, 1);
    const tput = (reg) => (k, x, y, z, sx, sy, sz, col, ry, rx, rz) => TG.add(tpl[k], x, y, z, ry, sx, sy, sz, col, rx, rz, reg);
    const blob = (x, z, r, y) => { const h = (y || 0) + .035; SD.quad([x - r, h, z - r], [x + r, h, z - r], [x + r, h, z + r], [x - r, h, z + r], one, undefined, [0, 0, 1, 1]); };
    const barkC = tone("#7A5232");
    const tree = (px, pz, sz, leaf, pine) => {
      const h = (2 + rnd() * 1.4) * sz, tr = .3 * sz;
      tput(PR.bark)("cyl", px, h / 2, pz, tr, h, tr, barkC);
      if (pine){ for (let k = 0; k < 3; k++){ const w = (2.3 - k * .6) * sz; tput(PR.leaf)("cone", px, h * .6 + (k * 1.5 + 1.3) * sz, pz, w, 2.6 * sz, w, leaf.clone().multiplyScalar(1 + k * .07), rnd() * 6); } blob(px, pz, 2.6 * sz); return; }
      const r = (1.8 + rnd() * .7) * sz;
      tput(PR.leaf)("sph", px, h + r * .5, pz, r, r * .9, r, leaf, rnd() * 6);
      for (let k = 0; k < 2; k++){ const a = rnd() * 6.3; tput(PR.leaf)("sph", px + Math.cos(a) * r * .55, h + r * (.15 + rnd() * .35), pz + Math.sin(a) * r * .55, r * .6, r * .55, r * .6, leaf.clone().multiplyScalar(.9 + rnd() * .2), rnd() * 6); }
      blob(px, pz, r * 1.15);
    };
    const bush = (px, pz, sz, leaf) => { for (let k = 0; k < 3; k++){ const a = k * 2.1 + rnd(), r = (.7 + rnd() * .4) * sz; tput(PR.leaf)("sph", px + Math.cos(a) * .6 * sz, r * .55, pz + Math.sin(a) * .6 * sz, r, r * .8, r, leaf.clone().multiplyScalar(.9 + rnd() * .2), rnd() * 6); } blob(px, pz, 1.5 * sz); };

    // the road ribbon: surface, center dashes, curbs, shoulders, a solid slab underneath, neon edges, rails
    const cRoad = tone(st.road).multiplyScalar(1.12), cRoad2 = cRoad.clone().multiplyScalar(.96), cDash = tone(st.dash).multiplyScalar(1.1), cSh = tone(st.shoulder).multiplyScalar(1.08), cUnder = tone(st.under), cEdge = tone(th.neon);
    const curbs = (st.curb === "rainbow" ? RAINBOW : st.curb).map((h) => tone(h).multiplyScalar(1.1)), plank = [tone("#B07A47"), tone("#8E5E34")], lw = f.glow ? .55 : .3;
    const rail = st.rail && st.rail !== "glow" ? tone(st.rail) : null;
    const Rd = Geo({ uv:true }), Sh = Geo({ uv:true }), RW = 2 * HALF;   // asphalt and shoulders get their own textured meshes
    for (let i = 0; i < n; i++){
      const s0 = i * step, s1 = s0 + step, hp = T.humpAt(s0 + step / 2), rope = hp && hp.kind === "rope", cb = curbs[Math.floor(i / 2) % curbs.length];
      if (rope) tq(G, T, s0, s1, -HALF, HALF, 0, plank[i % 2]); else tq(Rd, T, s0, s1, -HALF, HALF, 0, i % 8 < 4 ? cRoad : cRoad2, [0, s0 / RW, 1, s1 / RW]);
      const ru = (o) => (o + HALF) / RW, rv = [s0 / RW, s1 / RW];   // painted lines and curbs share the asphalt grain
      if (!rope && i % 6 < 3) tq(Rd, T, s0, s1, -.22, .22, .015, cDash, [ru(-.22), rv[0], ru(.22), rv[1]]);
      tq(Rd, T, s0, s1, HALF - .9, HALF, .02, cb, [ru(HALF - .9), rv[0], 1, rv[1]]); tq(Rd, T, s0, s1, -HALF, -HALF + .9, .02, cb, [0, rv[0], ru(-HALF + .9), rv[1]]);
      if (rope){ tq(G, T, s0, s1, HALF, OUTER, -.03, plank[(i + 1) % 2]); tq(G, T, s0, s1, -OUTER, -HALF, -.03, plank[(i + 1) % 2]); }
      else { tq(Sh, T, s0, s1, HALF, OUTER, -.03, cSh, [0, s0 / 4, (OUTER - HALF) / 4, s1 / 4]); tq(Sh, T, s0, s1, -OUTER, -HALF, -.03, cSh, [0, s0 / 4, (OUTER - HALF) / 4, s1 / 4]); }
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
    const groundM = st.ground ? groundMesh(T, st, tone, rnd, bin, wname) : null; if (groundM) group.add(groundM);   // textured grass that rolls up into low hills far out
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

    const ctx = { T, th, f, tone, rnd, put, glow, far, deco, spot, plain, G, Gl, group, bin, anims, mats, tpl, dot, skc, tput, blob, tree, bush };
    PROPS[wname](ctx);
    if (DRESS[wname]) dress(ctx, DRESS[wname]);

    // hazards, pads and power-ups: one shared geometry per kind
    const items = planItems(T, level, rnd);
    const IG = {}, ig = (key, build) => IG[key] || (IG[key] = (() => { const g = Geo({ uv:true, reg:PR.white, shade:.2 }); build(g); return bin.add(g.build()); })());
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
      if (it.kind === "cone") m = new THREE.Mesh(ig("cone", (g) => { g.add(tpl.box, 0, .06, 0, 0, 1.1, .12, 1.1, tone("#D9541E")); g.add(tpl.cone, 0, .75, 0, 0, .55, 1.3, .55, tone("#FF7A2F")); g.add(tpl.cyl, 0, .8, 0, 0, .3, .18, .3, white); }), mats.prop);
      else if (it.kind === "bale") m = new THREE.Mesh(ig("bale", (g) => { if (soft){ g.add(tpl.cyl, 0, .85, 0, 0, .95, 1.7, .95, tone(th.neon2)); g.add(tpl.cyl, 0, .45, 0, 0, 1, .16, 1, white); g.add(tpl.cyl, 0, 1.25, 0, 0, 1, .16, 1, white); } else { g.add(tpl.cyl, 0, 1.05, 0, 0, 1.05, 1.9, 1.05, tone("#E8C35A"), 0, Math.PI / 2, PR.hay); for (const sd of [-.5, .5]) g.add(tpl.cyl, sd, 1.05, 0, 0, 1.09, .14, 1.09, tone("#B88A2E"), 0, Math.PI / 2); } }), mats.prop);
      else if (it.kind === "slider"){ m = new THREE.Group(); const b = new THREE.Mesh(ig("slider", (g) => { g.add(tpl.cyl, 0, 0, 0, 0, .95, 1.8, .95, tone(th.wall), 0, Math.PI / 2); for (const sd of [-.6, 0, .6]) g.add(tpl.cyl, sd, 0, 0, 0, 1, .16, 1, tone(sd ? white : th.accent), 0, Math.PI / 2); }), mats.prop); b.position.y = .95; b.rotation.y = Math.PI / 2; m.add(b); m.userData.roll = b; }
      else if (it.kind === "puddle"){ m = new THREE.Mesh(puddleGeo, puddleMat); m.scale.set(2.3, 1, 1.7); const in2 = new THREE.Mesh(puddleGeo, puddleMat2); in2.position.y = .015; in2.scale.setScalar(.45); m.add(in2); m.userData.ring = in2; }
      else if (it.kind === "bumps") m = new THREE.Mesh(ig("bumps", (g) => { g.add(tpl.box, 0, .03, 0, 0, HALF * 2 - .4, .06, 4.4, tone(th.wall).multiplyScalar(.7)); for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) g.add(tpl.hemi, -5.5 + k * 2.2 + r * 1.1, .05, r ? 1.1 : -1.1, 0, .55, .3, .55, tone(k % 2 ? th.wall : th.neon2)); }), mats.prop);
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

    // painted sky dome (gradient, sun glow, clouds or nebula), far layered ridges, warm sun + sky bounce light
    const fogC = skc.haze, lookKey = lookOf(c);
    const domeTex = bin.add(tex(skyArt(wname, sk, tone, lookKey)));
    const dome = new THREE.Mesh(bin.add(new THREE.SphereGeometry(900, 48, 24)), bin.add(new THREE.MeshBasicMaterial({ map:domeTex, side:THREE.BackSide, fog:false, depthWrite:false })));
    dome.renderOrder = -1; group.add(dome);
    let ridgeMesh = null;
    if (sk.ridge){ ridgeMesh = new THREE.Mesh(bin.add(ridges(sk, tone, rnd, wname === "sky" ? -40 : 0).build()), bin.add(new THREE.MeshBasicMaterial({ vertexColors:true, fog:false, side:THREE.DoubleSide }))); group.add(ridgeMesh); }
    // the painted panorama (when it's there) goes on an open cylinder in front of the dome and replaces the ridges
    let gone = false; const binDispose = bin.dispose; bin.dispose = () => { gone = true; binDispose(); };
    backdrop(wname, sk, tone, c, lookKey, (cv, info) => {
      if (gone) return;
      // whole tiles around the circle, as many as keep the scenery its usual size; the square texture means the cylinder is as
      // tall as one tile is wide, so the picture keeps its own shape
      const R = 780, REP = Math.max(3, Math.round(Math.PI * 2 * R / (info.iw * BACK_PX))), Hc = Math.PI * 2 * R / REP, gy = wname === "sky" ? -25 : wname === "space" ? -20 : 2;   // gy = height of its ground line
      const bt = bin.add(tex(cv, true, 4)); bt.wrapT = THREE.ClampToEdgeWrapping; bt.repeat.set(REP, 1);
      const cyl = new THREE.Mesh(bin.add(new THREE.CylinderGeometry(R, R, Hc, 120, 1, true)), bin.add(new THREE.MeshBasicMaterial({ map:bt, side:THREE.BackSide, transparent:true, fog:false, depthWrite:false })));
      const lineFromTop = (info.T0 + info.IH * (BACK_GROUND[wname] || .68)) / BACK_SIZE * Hc;
      cyl.position.y = gy + lineFromTop - Hc / 2;   // its ground line sits right where our ground meets the horizon
      cyl.rotation.y = T.head(-12) + Math.PI / REP; group.add(cyl);   // the start-line view looks at the middle of a tile
      if (ridgeMesh) ridgeMesh.visible = false;
      if (groundM){ const pa = groundM.geometry.attributes.position; for (let i = 0; i < pa.count; i++) if (pa.getY(i) > 0) pa.setY(i, 0); pa.needsUpdate = true; groundM.geometry.computeVertexNormals(); }   // flat out to the picture
    });
    group.add(new THREE.HemisphereLight(tone("#FFFFFF").lerp(skc.hor, .3), skc.ground, sk.hemi));
    const sun = new THREE.DirectionalLight(tone(sk.sun), sk.sunI); sun.position.set(SUN[0] * 100, SUN[1] * 100, SUN[2] * 100); group.add(sun);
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
    if (Rd.size) group.add(new THREE.Mesh(bin.add(Rd.build()), bin.add(new THREE.MeshLambertMaterial({ map:bin.add(tex(asphaltArt(), true, 8)), vertexColors:true, side:THREE.DoubleSide }))));
    if (Sh.size) group.add(new THREE.Mesh(bin.add(Sh.build()), bin.add(new THREE.MeshLambertMaterial({ map:bin.add(tex(speckArt(), true, 4)), vertexColors:true, side:THREE.DoubleSide }))));
    if (TG.size) group.add(new THREE.Mesh(bin.add(TG.build()), mats.prop));
    if (SD.size) group.add(new THREE.Mesh(bin.add(SD.build()), bin.add(new THREE.MeshBasicMaterial({ map:dot, color:0x000000, transparent:true, opacity:.3, depthWrite:false, side:THREE.DoubleSide }))));
    tpl.dispose();

    const dm = new THREE.Object3D();
    return {
      group, bin, items, coins, coinMesh, fog:fogC, fogNear:sk.fog[0], fogFar:sk.fog[1],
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
    const f = K.fx(c), th = K.theme(c), tpl = bin.add(templates()), dot = bin.add(dotTex()), C = (h) => new THREE.Color(h), tone = toner(c);
    const sk = SKY[c.world] || SKY.space, white = C("#FFFFFF");
    // a wheel: chunky treaded tire, a silver rim face on each side, an axle hub
    const wg = Geo({ uv:true, reg:KR.white });
    wg.add(tpl.tube, 0, 0, 0, 0, .46, .42, .46, white, 0, Math.PI / 2, KR.tread);
    for (const sd of [-1, 1]) wg.add(tpl.circ, sd * .211, 0, 0, sd * Math.PI / 2, .46, .46, 1, white, 0, 0, KR.wheel);
    wg.add(tpl.cyl, 0, 0, 0, 0, .1, .5, .1, white, 0, Math.PI / 2, KR.metal);
    return {
      f, th, tpl, dot, bin,
      /* the enhanced wheel (owner 2026-12-27: "enhance the kart wheels/tires"): raised chevron tread, a yellow sidewall
         stripe, six-spoke silver rims with lug nuts and a chrome cap (kit3d/kart.js); the old textured wheel if the kit is missing */
      wheel:bin.add(window.CCS_KIT && CCS_KIT.kart && CCS_KIT.kart.wheelGeometry ? CCS_KIT.kart.wheelGeometry(THREE) : wg.build()),
      wheelMat:window.CCS_KIT && CCS_KIT.kart && CCS_KIT.kart.wheelGeometry ? bin.add(new THREE.MeshPhongMaterial({ vertexColors:true, specular:0x8a8a8a, shininess:60,
        envMap:bin.add(envCube(tone(sk.top), tone(sk.hor), tone(sk.haze), tone(sk.ground))), combine:THREE.AddOperation, reflectivity:.18 })) : null,
      /* one shared glossy material for every kart: painted sheet × each part's color, a shine map, and the world's sky reflected in it */
      mat:bin.add(new THREE.MeshPhongMaterial({ vertexColors:true, map:bin.add(tex(kartArt(), false, 4)), specularMap:bin.add(tex(kartSpecArt())), specular:0x9a9a9a, shininess:70,
        envMap:bin.add(envCube(tone(sk.top), tone(sk.hor), tone(sk.haze), tone(sk.ground))), combine:THREE.AddOperation, reflectivity:.24, alphaTest:.5 })),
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
  /* a real driver from the CCS 3D kit (people.js, Quaternius CC0) in a bright outfit, posed seated once and shared by
     every kart that uses the same driver; null if the driver files did not load (the kart's built-in driver is used) */
  const DRIVER_OF = { You:0, Blue:1, Mint:2, Sunny:3, Rosy:4 };
  function seatDriver(kit, spec){
    const K = window.CCS_KIT, i = DRIVER_OF[spec.name] != null ? DRIVER_OF[spec.name] : 0, glb = K.drivers && K.drivers[i];
    if (!glb) return null;
    kit.drivers = kit.drivers || {};
    /* the shirt must stand out from the kart's paint: the first outfit (from this driver's own) whose shirt hue is far from it */
    const hue = (h) => { const o = {}; new THREE.Color(h).getHSL(o); return o.h; }, kh = hue(spec.color), N = K.people.OUTFITS.length;
    let oi = i; for (let n = 0; n < N; n++){ const d = Math.abs(hue(K.people.OUTFITS[(i + n) % N].shirt) - kh); if (Math.min(d, 1 - d) > .14){ oi = (i + n) % N; break; } }
    const key = i + ":" + oi + ":" + spec.skin;
    if (!kit.drivers[key]){
      /* the seated pose sets the fit (size and place); then the hands are moved onto the steering wheel's rim, the wheel's
         kart-space spot mapped back into the character's own space, and the posed driver is fitted the same way */
      const outfit = K.people.driverOutfit(oi, SKINS[spec.skin]), sit = K.people.bakePose(THREE, glb, { clip:"SitDown", outfit });
      sit.computeBoundingBox(); const bb = sit.boundingBox, s = DRIVER_FIT.height / (bb.max.y - bb.min.y), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      const W8 = DRIVER_GRIP, g = K.people.bakePose(THREE, glb, { clip:"SitDown", outfit,
        grip:{ x:W8.x / s, y:(W8.y - DRIVER_FIT.y) / s + bb.min.y, z:(W8.z - DRIVER_FIT.z) / s + cz } });
      sit.dispose();
      g.translate(-cx, -bb.min.y, -cz); g.scale(s, s, s);
      g.rotateY(DRIVER_FIT.turn); g.translate(0, DRIVER_FIT.y, DRIVER_FIT.z);
      kit.drivers[key] = kit.bin.add(g);
      kit.driverMat = kit.driverMat || kit.bin.add(new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.72, metalness:0 }));
    }
    const m = new THREE.Mesh(kit.drivers[key], kit.driverMat); m.castShadow = true; return m;
  }
  const DRIVER_FIT = { height:1.78, y:.7, z:-.3, turn:0 };
  const DRIVER_GRIP = { x:.2, y:1.27, z:.35 };   // where the hands hold the slim wheel (kart space): its rim at 4 and 8 o'clock-ish
  function makeKart(kit, spec, scale){
    const { tpl, f, bin } = kit, C = (h) => new THREE.Color(h);
    const root = new THREE.Group(), body = new THREE.Group(); root.rotation.order = "YXZ"; root.add(body);
    const col = C(spec.color), mid = col.clone().multiplyScalar(.8), white = C("#FFFFFF"), skin = C(SKINS[spec.skin]), suit = col.clone().lerp(white, .35);
    /* the original kart (owner 2026-12-27: "make the karts back to the original design") */
    const G = Geo({ uv:true, reg:KR.white }), A = (k, x, y, z, sx, sy, sz, cc, reg, rx, ry) => G.add(tpl[k], x, y, z, ry || 0, sx, sy, sz, cc, rx || 0, 0, reg);
    A("box", 0, .36, 0, 1.62, .07, 3.3, white, KR.carbon);        // carbon floor tray
    A("box", 0, .62, -.1, 1.7, .48, 2.5, col, KR.paint);          // chassis (glossy paint)
    A("box", 0, .58, 1.4, 1.25, .36, .8, col, KR.paint);          // nose
    for (const sx of [-.2, .2]){ A("box", sx, .866, -.1, .13, .012, 2.5, white, KR.paint); A("box", sx, .766, 1.4, .13, .012, .8, white, KR.paint); }   // twin racing stripes
    A("box", 0, .42, 1.9, 1.95, .26, .3, white, KR.carbon);       // front bumper
    A("box", 0, .5, -1.45, 1.95, .3, .3, white, KR.carbon);       // rear bumper
    for (const sd of [-1, 1]){
      A("box", sd * .98, .5, 0, .32, .34, 1, mid, KR.paint);      // side pods with a star roundel
      A("plane", sd * 1.145, .5, 0, .3, .3, 1, white, KR.decal, 0, sd * Math.PI / 2);
      A("box", sd * .6, 1.2, -1.3, .12, .55, .12, white, KR.metal);   // wing struts and end plates
      A("box", sd * .99, 1.46, -1.35, .06, .32, .62, white, KR.carbon);
      A("cyl", sd * .38, .55, -1.72, .11, .42, .11, white, KR.metal, Math.PI / 2);   // chrome exhaust pipes
      A("cyl", sd * .38, .55, -1.935, .075, .02, .075, white, KR.rubber, Math.PI / 2);
    }
    A("box", 0, 1.05, -.85, 1.05, .75, .22, white, KR.seat);      // quilted seat
    A("box", 0, .9, -.55, .95, .1, .55, white, KR.seat);
    A("plane", 0, 1.2, -.965, .34, .34, 1, white, KR.decal, 0, Math.PI);   // roundel on the back of the seat
    A("box", 0, .82, -1.17, .72, .3, .36, white, KR.metal);       // engine
    A("box", 0, 1.5, -1.35, 1.95, .12, .55, col, KR.paint);       // rear wing with chevrons on top
    A("plane", 0, 1.564, -1.35, 1.5, .42, 1, white, KR.chev, -Math.PI / 2);
    /* the driver: a real seated person in a bright outfit (people.js); the old helmeted figure only if the driver files did not load */
    const seated = seatDriver(kit, spec);
    if (seated){   // a slim wheel on a thin column, so the new driver is not hidden behind a block
      A("cyl", 0, 1.2, .38, .25, .05, .25, white, KR.rubber, 1.15);
      A("cyl", 0, 1.0, .62, .05, .5, .05, white, KR.metal, 1.15);
    } else A("cyl", 0, 1.08, .55, .3, .6, .3, white, KR.rubber, 1.1);   // the old steering column
    if (!seated){
      A("cyl", 0, 1.18, -.4, .36, .72, .3, suit, KR.suit);
      A("cyl", .34, 1.2, .15, .09, .7, .09, suit, KR.suit, 1.25); A("cyl", -.34, 1.2, .15, .09, .7, .09, suit, KR.suit, 1.25);
      A("sph", 0, 1.78, -.35, .36, .38, .36, skin, KR.suit);        // round head
      A("hemi", 0, 1.8, -.37, .45, .48, .47, white, KR.helmet);     // glossy helmet with a colored stripe and a dark visor
      A("hemi", 0, 1.8, -.37, .13, .5, .49, col, KR.paint);
      A("box", 0, 1.76, -.02, .5, .16, .08, white, KR.visor);
    }
    body.add(new THREE.Mesh(bin.add(G.build()), kit.mat));
    if (seated) body.add(seated);
    const wheels = [], steer = [];
    [[.98, .9, 1], [-.98, .9, 1], [.98, -.95, 0], [-.98, -.95, 0]].forEach(([x, z, front]) => {
      const w = new THREE.Mesh(kit.wheel, kit.wheelMat || kit.mat); w.castShadow = true; wheels.push(w);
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
    paintTeam(c.kartColor);
    /* world tour: each track gets its own world config (same settings, another world) */
    const touring = Array.isArray(c.tour) && c.tour.length > 0, cfgs = [];
    const cfgFor = (i) => cfgs[i] || (cfgs[i] = touring ? Object.assign({}, c, { world:STYLE[c.tour[i % c.tour.length]] ? c.tour[i % c.tour.length] : STYLE[c.world] ? c.world : "space" }) : c);
    const f = K.fx(c), root = hud.root, RM = reduced();
    const laps = clamp(Math.round(c.count || 2), 1, 5), levels = clamp(Math.round(c.levels || 3), 1, touring && c.tour.length >= 6 ? 6 : 5);
    const startAt = clamp(Math.round(+c.startAt || 0), 0, levels - 1);   // first track to race (real index, so its ramp/rivals/finale match)
    const size = clamp(+c.size || 1, .8, 1.3), limit = c.seconds && !c.noClock ? clamp(+c.seconds, 15, 900) : 0, noClock = !!c.noClock;   // c.noClock: the page's No clock pill hides the race clock
    const tops = TOP * K.speedMult(c) * (f.calm ? .88 : 1);
    const st = { paused:false, level:0, lap:1, place:4, state:"count", score:0, shown:0, chain:0, comboT:0, places:[], t:0, raceT:0, finale:false, clean:true, stars:0, starT:0 };
    let alive = true, ended = false, raf = 0, world = null, T = null, wait = 0, hudT = 0, hudBottom = 58, shake = 0, hintCd = 0, wrongT = 0, lastMult = 1;
    const timers = new Set(), later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (alive) fn(); }, ms); timers.add(id); };
    const finishOrder = [];
    const c0 = cfgFor(startAt); let th = K.theme(c0);   // the palette follows the world of the track being raced

    /* renderer, scene, camera, kart parts */
    const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, powerPreference:"high-performance" });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.useLegacyLights = true;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(64, 1.6, .5, 1400);

    /* picture quality (CCS 3D kit): Low / Medium / High from the kit's tiers. The first countdown measures this device
       (a weak computer starts on Low, so it never lags while the governor catches up); the governor drops a step when
       it lags and never rises by itself; a pick on the pause card's Picture row is remembered on this device. The later
       parts of the look register in tierHooks and are switched with the tier. ?perf=1 shows the frame counter. */
    const KIT = window.CCS_KIT || {}, KQ = KIT.quality, tierHooks = [], QKEY = "ccs-kart-quality";
    let savedQ = null; try { savedQ = JSON.parse(localStorage.getItem("ccs-kart-quality") || "null"); } catch (e) { savedQ = null; }
    const perfOn = /[?&]perf=1(&|$)/.test(location.search) || !!(window.CCS_FLAGS && window.CCS_FLAGS.perf);
    const perfBox = perfOn && KIT.perf ? KIT.perf.mountPerf(renderer) : null;
    let tier = null, gov = null, meter = null;
    function setQuality(t, picked){
      if (!KQ || !KQ.TIERS[t]) return;
      if (picked){ try { localStorage.setItem(QKEY, JSON.stringify({ tier:t, picked:true })); } catch (e) { /* a sealed frame may not keep it */ } gov = KQ.qualityGovernor({ startAt:t }); meter = null; }
      if (t === tier) return;
      tier = t;
      const v = renderer.getSize(new THREE.Vector2());
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, KQ.TIERS[t].pixelRatio)); renderer.setSize(v.x, v.y, false);
      if (!KQ.TIERS[t].shadows && renderer.shadowMap.enabled){   // Low has no live shadow map: free it
        renderer.shadowMap.enabled = false;
        scene.traverse((o) => { if (o.isLight && o.shadow && o.shadow.map){ o.shadow.map.dispose(); o.shadow.map = null; } });
      }
      tierHooks.forEach((fn) => fn(t));
      if (perfBox) perfBox.tier = t;
    }
    if (KQ){
      const keep = savedQ && savedQ.picked && KQ.TIERS[savedQ.tier];
      setQuality(keep ? savedQ.tier : "medium");
      gov = KQ.qualityGovernor({ startAt:tier }); meter = keep ? null : KQ.frameMeter();
    }
    function qualityFrame(raw){
      if (perfBox) perfBox.frame(raw);
      if (!KQ || st.paused) return;
      if (meter){
        if (!meter.frame(raw)) return;
        const t = KQ.pickStartTier({ saved:savedQ && savedQ.tier, picked:false, avgFps:meter.avgFps }); meter = null;
        setQuality(t); gov = KQ.qualityGovernor({ startAt:t });
        try { localStorage.setItem(QKEY, JSON.stringify({ tier:t, picked:false })); } catch (e) { /* sealed frame */ }
      } else if (gov){ const g = gov.frame(raw); if (g !== tier) setQuality(g); }
    }
    const runBin = Bin(), kit = kartKit(c0, runBin), sparks = Sparks(runBin, kit.dot, 320); scene.add(sparks.obj);

    /* the 2D overlay (score, combo meter, power-up timers, minimap, pop-ups, star rating) + touch buttons */
    const dom = [];
    const ui = document.createElement("canvas"); ui.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2";
    root.appendChild(ui); dom.push(ui);
    // a soft-focus feel at the far edges: a light haze along the top (the distance) and a gentle vignette (no per-frame cost)
    const softBg = (cw) => "linear-gradient(to bottom," + K.hexA(SKY[cw.world] && !cw.plain ? SKY[cw.world].haze : K.theme(cw).fog, .22) + " 0%,rgba(0,0,0,0) 26%),radial-gradient(ellipse at 50% 60%,rgba(0,0,0,0) 62%,rgba(10,6,30,.22) 100%)";
    const soft = document.createElement("div");
    soft.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:1;background:" + softBg(c0);
    root.appendChild(soft); dom.push(soft);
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
    /* clear coat on your kart from Medium, on every kart on High (the kit's tiers) */
    RIVALS.forEach((sp) => { const k = makeKart(kit, sp, 1); k.ai = { base:.8, lane:0, laneT:0, useT:0, skill:.5, seen:{} }; k.label = labelSprite(runBin, sp.name, sp.color); k.root.add(k.label); karts.push(k); });
    karts.forEach((k) => scene.add(k.root));

    /* ---------- tracks ---------- */
    function loadTrack(i){
      if (world){ scene.remove(world.group); world.bin.dispose(); }
      const cw = cfgFor(i);
      T = makeTrack(i, cw); world = buildWorld(cw, T, i); scene.add(world.group);
      scene.fog = new THREE.Fog(world.fog, world.fogNear, world.fogFar); scene.background = world.fog;
      if (touring && i + 1 < levels){ const nx = cfgFor(i + 1), k = lookOf(nx); if (!BACK[k]) backdrop(nx.world, SKY[nx.world], toner(nx), nx, k, () => {}); }   // next world's horizon loads during this race
      st.level = i; st.world = cw.world; st.state = "count"; st.raceT = 0; st.lap = 1; st.clean = true; st.finale = laps === 1 && i === levels - 1; finishOrder.length = 0;
      const grid = [[-4, -3, karts[1]], [-4, 3, karts[2]], [-10.5, -3, P], [-10.5, 3, karts[3]]];   // rivals up front, you in row two
      grid.forEach(([ds, off, k]) => resetKart(k, ds, off));
      karts.slice(1).forEach((k, j) => { const a = k.ai; a.base = Math.min(.97, [.78, .82, .86][j] + i * .03); a.lane = k.off; a.laneT = 1 + Math.random() * 2; a.skill = .45 + i * .08; a.seen = {}; });
      camH = P.heading; camTarget(camera.position); aimCam();
    }
    function resetKart(k, ds, off){
      k.prog = ds; k.s = mod(ds, T.L); k.off = off; T.pt(k.s, off, 0, k.pos); k.y = k.pos.y; k.heading = T.head(k.s); k.idx = Math.floor(k.s / T.step) % T.n;
      Object.assign(k, { speed:0, air:false, vy:0, lift:0, wobble:0, spinT:0, squash:0, boostT:0, zoom:0, shieldT:0, magT:0, steerV:0, cd:{}, nm:{}, finished:false, pitch:0 });
    }
    const NEW = ["", "New: puddles and bumpy patches!", "New: sliding barrels and a jump ramp!", "More of everything, go go go!", "The big one, good luck!", "The last one, you've got this!"];
    function startRace(){
      const go = () => { if (alive && st.state === "count") st.state = "race"; };
      const wn = touring && K.THEMES[st.world] ? " · " + K.THEMES[st.world].name : "";   // on a tour the banner names the world
      if (st.level > 0){ K.banner(root, "Track " + (st.level + 1) + wn, T.name + " · " + NEW[Math.min(st.level, NEW.length - 1)], 1500); later(() => K.countdown(root, go), 1600); }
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
        steerIn = clamp((keys.ax ? keys.ax : (keys.r ? 1 : 0) - (keys.l ? 1 : 0)) + (input.r ? 1 : 0) - (input.l ? 1 : 0) + ptr, -1, 1);
        brake = keys.d || keys.lt > .3; gas = keys.u || keys.rt > .3 || (input.touch && !brake);   /* a controller: right trigger drives, left brakes */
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
        K.say(hud, "Track " + (st.level + 1) + " done. " + ord(place) + " place, " + st.stars + " of 3 stars, " + fmt(st.score) + " points" + (noClock ? "." : ", " + K.clock(st.raceT) + "."));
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
      if (touring) pending = st.level + 1;   // switched right after this frame is drawn, so the old world can fade out
      else { loadTrack(st.level + 1); startRace(); }
    }
    /* ---------- world tour: a new world for the next track ---------- */
    let pending = -1, fadeCv = null;
    function restyle(cw){   // the run-wide pieces that wear the world's colors: palette, kart reflections, flames, buttons, haze
      th = K.theme(cw);
      const sk = SKY[cw.world] || SKY.space, tone = toner(cw), old = kit.mat.envMap;
      kit.mat.envMap = runBin.add(envCube(tone(sk.top), tone(sk.hor), tone(sk.haze), tone(sk.ground))); if (old) old.dispose();
      kit.edge.color.set(th.neon); kit.flameMat.color.set(th.accent); accC.set(th.accent); [th.neon, th.neon2, th.accent].forEach((h, i) => magicCols[i].set(h));
      soft.style.background = softBg(cw); gFace = null;
      dom.forEach((b) => { if (b.tagName === "BUTTON" && b !== bBoost) b.style.borderColor = K.hexA(th.neon, .65); });
    }
    function dropLooks(i){   // keep only this world's and the next one's painted sky and horizon (each is a few MB)
      const keep = [lookOf(cfgFor(i))]; if (i + 1 < levels) keep.push(lookOf(cfgFor(i + 1)));
      for (let j = 0; j < levels; j++){ const k = lookOf(cfgFor(j)); if (keep.includes(k)) continue; if (BACK[k] && BACK[k].cv) delete BACK[k]; delete CV["sky:" + k]; }
    }
    function switchWorld(){
      const i = pending; pending = -1;
      if (!fadeCv){ fadeCv = document.createElement("canvas"); fadeCv.setAttribute("aria-hidden", "true"); fadeCv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:0"; root.insertBefore(fadeCv, soft); dom.push(fadeCv); }
      let shot = false;   // a still of the old world's last frame lies on top while the new one is built, then fades away
      try { if (fadeCv.width !== canvas.width) fadeCv.width = canvas.width; if (fadeCv.height !== canvas.height) fadeCv.height = canvas.height; const x = fadeCv.getContext("2d"); x.clearRect(0, 0, fadeCv.width, fadeCv.height); x.drawImage(canvas, 0, 0); shot = true; } catch(e){}
      if (shot){ fadeCv.style.transition = "none"; fadeCv.style.opacity = "1"; fadeCv.style.visibility = "visible"; }
      const cw = cfgFor(i); restyle(cw); loadTrack(i); startRace(); dropLooks(i);
      if (!shot) return;
      let gone = false;
      const fade = () => { if (gone || !alive) return; gone = true; requestAnimationFrame(() => requestAnimationFrame(() => { if (!alive) return; fadeCv.style.transition = "opacity " + (RM ? .25 : .45) + "s cubic-bezier(.2,.7,.2,1)"; fadeCv.style.opacity = "0"; later(() => { if (pending < 0 && fadeCv.style.opacity === "0") fadeCv.style.visibility = "hidden"; }, 700); })); };
      const rec = BACK[lookOf(cw)];
      if (rec && rec.wait){ rec.wait.push(fade); later(fade, 900); } else fade();   // a horizon still on its way gets a moment; a slow or missing one falls back to the drawn hills
    }
    function timeUp(){ st.state = "over"; if (ended) return; ended = true; K.banner(root, "Time's up!", "So close!", 1600); onEnd({ won:false, level:st.level, text:"So close! The clock ran out on track " + (st.level + 1) + " with " + fmt(st.score) + " points, give it another go!" }); }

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
    /* speedometer: bottom center, between the steer buttons and clear of the Zoom button (owner, 2026-12-16: "place the speedometer at the bottom center").
       MPH from the kart's real speed: cruising top speed ≈ 45 MPH on medium, boosts push toward the red end. */
    const MPH = 1.5, dmax = Math.max(40, Math.ceil(tops * 1.45 * MPH / 10) * 10), GA0 = Math.PI * .75, GA1 = Math.PI * 2.25;
    let spd = 0, gFace = null, gKey = 0;
    function gaugeFace(R){   // the still parts (dial, track, red zone, ticks), drawn once per size
      if (gFace && gKey === R) return gFace;
      const s = Math.ceil(R * 2 + 4), cv = document.createElement("canvas"); cv.width = cv.height = s; const x = cv.getContext("2d"), o = s / 2;
      x.fillStyle = "rgba(10,6,30,.72)"; x.beginPath(); x.arc(o, o, R, 0, 7); x.fill();
      x.lineWidth = R * .05; x.strokeStyle = K.hexA(th.neon, .6); x.beginPath(); x.arc(o, o, R - R * .025, 0, 7); x.stroke();
      x.lineCap = "round"; x.lineWidth = R * .09; x.strokeStyle = "rgba(255,255,255,.14)"; x.beginPath(); x.arc(o, o, R * .8, GA0, GA1); x.stroke();
      x.strokeStyle = "rgba(255,92,92,.6)"; x.beginPath(); x.arc(o, o, R * .8, GA0 + (GA1 - GA0) * .86, GA1); x.stroke();
      for (let v = 0; v <= dmax; v += 5){ const a = GA0 + (GA1 - GA0) * v / dmax, big = v % 10 === 0, r0 = R * (big ? .55 : .61), r1 = R * .69;
        x.strokeStyle = big ? "#FFFFFF" : "rgba(255,255,255,.55)"; x.lineWidth = R * (big ? .045 : .025); x.beginPath(); x.moveTo(o + Math.cos(a) * r0, o + Math.sin(a) * r0); x.lineTo(o + Math.cos(a) * r1, o + Math.sin(a) * r1); x.stroke(); }
      gFace = cv; gKey = R; return cv;
    }
    function drawGauge(x, W, H, d, dt){
      spd += (Math.abs(P.speed) * MPH - spd) * ease(10, dt);
      const cssW = W / d, cssH = H / d, btn = (root.clientHeight || 400) < 300 ? 64 : 72, boostW = btn < 72 ? 64 : 84;
      const gapL = 12 + btn + 10, gapR = cssW - (btn + 22) - boostW - 10;   // the room between steer-left and the Zoom button
      const R = clamp(Math.min(Math.round(cssH * .075), Math.floor((gapR - gapL) / 2)), 24, 50);
      const cx = clamp(cssW / 2, gapL + R, Math.max(gapL + R, gapR - R)), cy = cssH - 12 - R;
      const Rp = R * d, X = cx * d, Y = cy * d, face = gaugeFace(Rp);
      x.drawImage(face, X - face.width / 2, Y - face.height / 2);
      const k = clamp(spd / dmax, 0, 1), a = GA0 + (GA1 - GA0) * k, boost = P.boostT > 0;
      x.save(); x.lineCap = "round";
      if (k > .004){ x.lineWidth = Rp * .09; x.strokeStyle = boost ? th.accent : th.neon; x.shadowColor = x.strokeStyle; x.shadowBlur = Rp * .22; x.beginPath(); x.arc(X, Y, Rp * .8, GA0, a); x.stroke(); x.shadowBlur = 0; }
      const ca = Math.cos(a), sa = Math.sin(a), w = Rp * .06;   // the needle
      x.fillStyle = "#FF5C5C"; x.beginPath(); x.moveTo(X + ca * Rp * .74, Y + sa * Rp * .74); x.lineTo(X - sa * w, Y + ca * w); x.lineTo(X - ca * Rp * .14, Y - sa * Rp * .14); x.lineTo(X + sa * w, Y - ca * w); x.closePath(); x.fill();
      x.fillStyle = "#FFFFFF"; x.beginPath(); x.arc(X, Y, Rp * .1, 0, 7); x.fill();
      const num = String(Math.round(spd));
      x.textAlign = "center"; x.textBaseline = "middle"; x.font = Math.round(Rp * .42) + "px " + K.FONT; x.lineJoin = "round";
      x.lineWidth = Rp * .1; x.strokeStyle = "rgba(10,6,30,.9)"; x.strokeText(num, X, Y + Rp * .4); x.fillStyle = "#FFFFFF"; x.fillText(num, X, Y + Rp * .4);
      x.font = Math.round(Rp * .17) + "px " + K.FONT; x.fillStyle = th.neon; x.fillText("MPH", X, Y + Rp * .7);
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
      drawGauge(x, W, H, d, dt);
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
      if (st.state === "done" && pending < 0){ wait -= dt; if (wait <= 0) nextTrack(); }
      hudT -= dt;
      if (hudT <= 0){
        hudT = .12;
        if (hud.time && hud.time.getBoundingClientRect){ const hb = hud.time.getBoundingClientRect().bottom - root.getBoundingClientRect().top; hudBottom = clamp(Math.round(hb + 6), 56, 140); }   // the HUD row can wrap on phones
        const tt = limit ? Math.max(0, limit - st.raceT) : st.raceT, clk = limit ? K.clock(tt) : Math.floor(tt / 60) + ":" + String(Math.floor(tt % 60)).padStart(2, "0");
        K.hudSet(hud, "Lap " + st.lap + "/" + laps + " · " + ord(st.place), "Track " + (st.level + 1) + "/" + levels + (noClock ? "" : " · " + clk));
        const lbl = P.zoom > 0 && st.state === "race" && !P.finished ? "Zoom" : "";   // how many you hold shows on the zoom icon
        if (lbl !== boostLabel){ boostLabel = lbl; bBoost.style.display = lbl ? "grid" : "none"; bBoost.firstChild.textContent = lbl; }
      }
    }
    let last = performance.now();
    function frame(now){
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const raw = Math.max(0, (now - last) / 1000), dt = Math.min(.05, raw); last = now;
      qualityFrame(raw);
      if (!st.paused) update(dt);
      updateCam(st.paused ? 0 : dt);
      for (let i = 1; i < 4; i++){ const d2 = camera.position.distanceToSquared(karts[i].root.position); karts[i].label.visible = d2 > 160; karts[i].body.visible = d2 > 26; }   // no giant name tag or kart in your face
      drawUI(st.paused ? 0 : dt);
      renderer.render(scene, camera);
      if (pending >= 0) switchWorld();
    }

    loadTrack(startAt); startRace();   // startRace shows the "Track n" banner before the countdown when n > 1
    raf = requestAnimationFrame(frame);

    /* handy for the test bench: st.player, st.karts, st.track(), st.skip() finishes the current race */
    if (perfOn) window.KR = { renderer, scene, camera, karts, st, setQuality };   // ?perf=1 only: the test bench reaches in
    Object.assign(st, { player:P, karts, track:() => T, skip(){ if (st.state === "race") P.prog = laps * T.L + .01; } });

    function stop(){
      if (!alive) return; alive = false;
      cancelAnimationFrame(raf); timers.forEach(clearTimeout); timers.clear();
      keys.dispose(); box.dispose(); uiFit.dispose(); removeEventListener("resize", sizeButtons);
      canvas.removeEventListener("pointerdown", cvDown); canvas.removeEventListener("pointermove", cvMove); canvas.removeEventListener("pointerup", cvUp); canvas.removeEventListener("pointercancel", cvUp);
      dom.forEach((e) => e.remove());
      if (world){ scene.remove(world.group); world.bin.dispose(); world = null; }
      if (perfBox) perfBox.remove();
      runBin.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
    return { st, stop, pause(p){ st.paused = !!p; last = performance.now(); },
      setQuality(t){ setQuality(t, true); }, get quality(){ return tier; } };
  }

  /* ---------- snapshot: the four karts on the start line of the first track ---------- */
  function snapshot(canvas, c){
    paintTeam(c && c.kartColor);
    if (!window.THREE) return;
    const wn = STYLE[c.world] ? c.world : "space", key = wn + (c.plain ? ":p" : "") + (K.fx(c).calm ? ":c" : "");
    if (!BACK[key] || (BACK[key].wait && !BACK[key].cv)){ let first = true; backdrop(wn, SKY[wn], toner(c), c, key, () => { if (first){ first = false; snapshot(canvas, c); } }); }   // draw again once the painted horizon arrives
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

  AGM.games.race = { run, snapshot, supports:{ startAt:true, big:true }, look:"new" };
})();

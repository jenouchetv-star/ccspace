/* AI Game Maker: "Sky Hoops" (type "flight"), a 3D flying game in three.js r128 (global THREE).
   The kid's toy plane flies forward on its own along a gently curving course. Steer up/down/left/right
   (arrows/WASD, or point/drag: the plane eases toward the pointer) through glowing hoops, grab floating gems
   and power-ups, and dodge the purple clouds (they slow you down and take 3 seconds off the clock).
   Reach the checkered finish arch before time runs out to go to the next level. The last level ends
   with a "Star shower" sprint. c.count = hoops per level (5-20), c.seconds = per-level time limit.
   Optional: c.startAt = first level (0-based), c.big = 40% more hoops at the same spacing (a ~40% longer course).
   Optional: c.rise = a wild course for Sky Hoops (owner 2026-12-30: "various extreme elevations and turns as well as
   flight speeds that the player can control"): the course climbs and dives a long way and bends hard left and right
   (more each level), hoops sit high and low and tilt, and the player sets the speed with a throttle
   (Space or E faster, Shift or Q slower, a controller's right and left triggers, or the on-screen + and - buttons).
   Optional: c.tour = world ids, one per level (cycling); each level change fades to the next world (up to 6 levels). */
/* CCS 3D kit phase 4 (docs/superpowers/plans/2026-12-30-ccs-3d-kit-phase4-sky-hoops.md): this is the new-look copy
   of flight.js, run on the trimmed three.js 0.160 that games/kit3d/boot-flight.js loads for Sky Hoops' ?look=new.
   flight.js (three r128) stays as it was for the old look and the AI Game Lab. */
(function(){
  "use strict";
  THREE.ColorManagement.enabled = false;   // keep r128's colors: no sRGB conversion of the palette
  const K = AGM.kit;
  const TYPE = "flight";
  /* Misty Valley: Sky Hoops' own world (owner 2026-12-30, in place of Pinwheel Fields there): a deep forested valley,
     a lake far below, tall rock pillars with pines on top, and mist. Only Sky Hoops asks for it, so the Lab is unchanged. */
  if (!K.THEMES.valley) K.THEMES.valley = { name:"Misty Valley", sky:["#5E9CC4", "#F4E4C4"], ground:"#3C6F45", wall:"#8E8A80", neon:"#FFD84A", neon2:"#FF8A5C", accent:"#5CF2FF", fog:"#B9CFCB", prop:"rock pillars, pines and a lake" };

  /* Snowy Peaks: Sky Hoops' level 5 in the new look (owner 2026-12-30, in place of Rainbow Hills: "I don't like rainbows.
     give it something that feels more like an actual landscape, like mountains"): a high alpine valley in late-day
     light, snow-capped peaks close on both sides, pine forest, a glacier-blue lake and boulders. */
  if (!K.THEMES.peaks) K.THEMES.peaks = { name:"Snowy Peaks", sky:["#3C7CC6", "#FFD8A6"], ground:"#4E7B48", wall:"#8C94A0", neon:"#FFD84A", neon2:"#FF8A5C", accent:"#5CF2FF", fog:"#A8C2DD", prop:"snowy mountains, pines and a lake" };

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  function rng(seed){ let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function grayHex(hex, k){ const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, l = .3 * r + .59 * g + .11 * b, m = (x) => clamp(Math.round(l + (x - l) * k), 0, 255); return "#" + ((1 << 24) + (m(r) << 16) + (m(g) << 8) + m(b)).toString(16).slice(1); }
  function shuffle(a, r){ for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /** Everything three.js we create goes in a bag, so a level (or the whole game) can be disposed in one call. */
  function bag(){ const list = []; return { add(x){ list.push(x); return x; }, free(){ list.forEach((x) => { try { x.dispose && x.dispose(); } catch(e){} }); list.length = 0; } }; }

  /* ---------- colors: world theme + fixed gameplay colors (gems, clouds, power-ups) ---------- */
  const POWER = {
    magnet: { color:"#FF5C7A", label:"Magnet", secs:8 },
    shield: { color:"#5CE1FF", label:"Shield", secs:10 },
    turbo:  { color:"#FF9F2E", label:"Turbo",  secs:3.2 },
    double: { color:"#FFE45C", label:"Double", secs:8 },
  };
  const POWER_KEYS = Object.keys(POWER);
  function palette(c){
    const world = K.THEMES[c.world] ? c.world : "space", raw = K.THEMES[world], F = K.fx(c);
    let th = K.theme(c);
    if (F.calm && !c.plain){ th = Object.assign({}, th); ["ground", "wall", "neon", "neon2", "accent", "fog"].forEach((k) => { th[k] = grayHex(th[k], .8); }); th.sky = th.sky.map((x) => grayHex(x, .82)); }
    const soft = (hex) => c.plain ? grayHex(hex, .55) : (F.calm ? grayHex(hex, .82) : hex);
    const sky = world === "sky";
    return { th, F, world, plain:!!c.plain, soft,
      hoop: soft(sky ? raw.neon2 : raw.neon), next: soft(raw.accent),
      body: sky ? th.accent : th.neon2, wing: sky ? th.wall : th.accent, trim: sky ? th.neon2 : th.neon,
      gems: [{ v:10, color:soft("#45BDFF"), size:1 }, { v:20, color:soft("#4CE27A"), size:1.05 }, { v:50, color:soft("#FFCE2E"), size:1.3 }],
      cloud: soft("#5A2CC0"), cloudGlow: soft("#3A10A0"),
      power: (k) => soft(POWER[k].color),
      glowK: (F.glow ? 1.55 : 1) * (F.calm ? .75 : 1) };
  }

  /* ---------- the course: a gently curving center line; the plane flies inside a corridor around it.
     ox = offset to the screen-right (the camera looks along +Z, so screen-right is world -X), oy = up. ---------- */
  const BASE = { space:0, sky:0, river:6.8, hills:16, treehouse:15, pinwheel:12, valley:16, peaks:18 };
  /* c.rise: lift the low worlds a little so there is room to dive, and open the course up and down (kept clear of the ground) */
  const RISE_LIFT = { river:2, pinwheel:3 };
  function makeCourse(world, r, rise){
    const p1 = r() * 6.28, p2 = r() * 6.28, p3 = r() * 6.28, p4 = r() * 6.28, river = world === "river";
    const ax = river ? 15 : 11, ay = river ? .5 : 2.4, base = (BASE[world] || 0) + (rise ? RISE_LIFT[world] || 0 : 0);
    const flatCH = river ? 3.4 : 4.6, open = world === "space" || world === "sky";
    const CH = !rise ? flatCH : 9.5;
    const x0 = ax * Math.sin(p1) + 5 * Math.sin(p2), y0 = ay * Math.sin(p3);
    let cx = (z) => ax * Math.sin(z * .0068 + p1) + 5 * Math.sin(z * .0024 + p2) - x0;
    let cy = (z) => base + ay * Math.sin(z * .0047 + p3) - y0;
    if (rise){
      /* the wild course: rise (0 to 1) grows with the level. Big S-bends left and right, and long climbs and dives from
         just over the ground (or the river) to high in the air; in open worlds it swings as far below as above. The
         first stretch eases in from straight and level, so the start and the first hoop are calm. */
      const k = clamp(+rise, .3, 1), TX = 34 * k, TX2 = 10 * k, TY = 20 * k, TY2 = 6 * k;
      const low = open ? -(TY + TY2) : (river ? 2.2 : 3) + CH, mid = low + TY + TY2;
      const ease = (z) => { const u = clamp((z - 20) / 110, 0, 1); return u * u * (3 - 2 * u); };
      const sx = (z) => TX * Math.sin(z * .016 + p1) + TX2 * Math.sin(z * .04 + p2), sy = (z) => TY * Math.sin(z * .02 + p3) + TY2 * Math.sin(z * .05 + p4);
      cx = (z) => (sx(z) - sx(0)) * ease(z);
      cy = (z) => mid + sy(z) * ease(z);
    }
    return { cx, cy, base, CW:rise ? 12 : 8.5, CH, rise:!!rise, ground:!(world === "space" || world === "sky"),
      at(z, ox, oy, out){ return out.set(cx(z) - ox, cy(z) + oy, z); },
      yaw(z){ return Math.atan((cx(z + 1) - cx(z - 1)) / 2); },
      pitch(z){ return Math.atan((cy(z + 1) - cy(z - 1)) / 2); },
      bend(z){ return (cx(z + 6) - 2 * cx(z) + cx(z - 6)) / 36; } };
  }

  /* ---------- soft round point sprites (sparkles, contrail puffs, stars, halos): one draw call each ---------- */
  const PVS = "attribute float aSize; attribute float aAlpha; attribute vec3 aColor; varying vec3 vC; varying float vA; uniform float uScale;"
    + "void main(){ vC = aColor; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(.1, -mv.z); gl_Position = projectionMatrix * mv; }";
  const PFS = "varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - vec2(.5)); float a = smoothstep(.5, 0., d); gl_FragColor = vec4(vC, a * a * vA); }";
  function pointCloud(n, additive, B, U){
    const geo = B.add(new THREE.BufferGeometry()), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    const at = [["position", pos, 3], ["aColor", col, 3], ["aSize", size, 1], ["aAlpha", alpha, 1]].map(([k, a, s]) => { const b = new THREE.BufferAttribute(a, s); geo.setAttribute(k, b); return b; });
    const mat = B.add(new THREE.ShaderMaterial({ uniforms:{ uScale:U.uScale }, vertexShader:PVS, fragmentShader:PFS, transparent:true, depthWrite:false, blending:additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
    return { pts, pos, col, size, alpha, n, flush(){ at.forEach((b) => { b.needsUpdate = true; }); }, flushAlpha(){ at[3].needsUpdate = true; } };
  }
  /** Short-lived particles with velocity, fade and grow (ring buffer). */
  function emitter(n, additive, B, U){
    const pc = pointCloud(n, additive, B, U), vel = new Float32Array(n * 3), life = new Float32Array(n), max = new Float32Array(n), s0 = new Float32Array(n), a0 = new Float32Array(n), grow = new Float32Array(n);
    let head = 0, live = false;
    return { pts:pc.pts,
      emit(x, y, z, vx, vy, vz, color, size, lf, alpha, gr){ const i = head, j = i * 3; head = (head + 1) % n; pc.pos[j] = x; pc.pos[j + 1] = y; pc.pos[j + 2] = z; vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz; pc.col[j] = color.r; pc.col[j + 1] = color.g; pc.col[j + 2] = color.b; s0[i] = pc.size[i] = size; life[i] = max[i] = lf; a0[i] = pc.alpha[i] = alpha == null ? 1 : alpha; grow[i] = gr || 0; live = true; },
      update(dt){ if (!live) return; let any = false; const dr = Math.pow(.3, dt);
        for (let i = 0; i < n; i++){ if (life[i] <= 0) continue; life[i] -= dt; if (life[i] <= 0){ pc.alpha[i] = 0; continue; } any = true; const j = i * 3;
          pc.pos[j] += vel[j] * dt; pc.pos[j + 1] += vel[j + 1] * dt; pc.pos[j + 2] += vel[j + 2] * dt; vel[j] *= dr; vel[j + 1] *= dr; vel[j + 2] *= dr;
          const k = life[i] / max[i]; pc.alpha[i] = a0[i] * Math.min(1, k * 1.6); pc.size[i] = s0[i] * (grow[i] ? 1 + (1 - k) * grow[i] : .4 + .6 * k); }
        pc.flush(); live = any; },
      clear(){ life.fill(0); pc.alpha.fill(0); pc.flush(); live = false; } };
  }
  /** Static twinkling points (stars, fireflies, water glints). place(i) returns [x, y, z, hex, size, alpha]. */
  function twinkles(n, B, U, place){
    const pc = pointCloud(n, true, B, U), base = new Float32Array(n), ph = new Float32Array(n), c = new THREE.Color();
    for (let i = 0; i < n; i++){ const p = place(i); pc.pos.set([p[0], p[1], p[2]], i * 3); c.set(p[3]); pc.col.set([c.r, c.g, c.b], i * 3); pc.size[i] = p[4]; base[i] = pc.alpha[i] = p[5]; ph[i] = Math.random() * 6.28; }
    pc.flush();
    return { pts:pc.pts, update(t){ for (let i = 0; i < n; i++) pc.alpha[i] = base[i] * (.35 + .65 * (.5 + .5 * Math.sin(t * 1.7 + ph[i]))); pc.flushAlpha(); } };
  }

  /* ---------- canvas textures: sky gradient, checker, finish sign, pop-up words, power-up icons ---------- */
  function canvasTex(B, w, h, draw){ const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); return B.add(new THREE.CanvasTexture(cv)); }
  function gradientTex(th, B){ return canvasTex(B, 4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, th.sky[0]); g.addColorStop(.5, th.sky[1]); g.addColorStop(.66, th.fog); g.addColorStop(1, th.fog); x.fillStyle = g; x.fillRect(0, 0, w, h); }); }
  /* ---------- detailed shapes (new look): made in code, shaped with smooth noise, colors baked into the vertices so
     each kind is still one instanced draw. Owner, 2026-12-30: "the details is low quality". ---------- */
  const DK = (() => {
    const fr = (v) => v - Math.floor(v);
    const hash = (x, y, z) => fr(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
    const sm = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
    function noise(x, y, z){
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
      const c = (a, b, d) => hash(xi + a, yi + b, zi + d);
      return lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v), lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w);
    }
    const fbm = (x, y, z) => noise(x, y, z) * .55 + noise(x * 2.07, y * 2.07, z * 2.07) * .3 + noise(x * 4.3, y * 4.3, z * 4.3) * .15;
    const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
    const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const k01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
    /** paint(x, y, z, normal) -> [r, g, b] for every vertex; the geometry gets a color attribute */
    function paint(g, fn){
      const p = g.attributes.position, n = g.attributes.normal, out = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++){ const c = fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getY(i) : 0); out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2]; }
      g.setAttribute("color", new THREE.BufferAttribute(out, 3)); return g;
    }
    /** joins geometries (each with a color attribute) into one, so a whole tree is one instance */
    function merge(list){
      const parts = list.map((g) => g.index ? g.toNonIndexed() : g), n = parts.reduce((a, g) => a + g.attributes.position.count, 0);
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
      parts.forEach((g) => { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); });
      const m = new THREE.BufferGeometry(); m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("color", new THREE.BufferAttribute(col, 3)); m.computeVertexNormals(); return m;
    }
    /** a rock pillar (unit: radius ~1, height 1, centered): uneven crags, ledges every few meters, darker at the foot,
        moss creeping over the top edge */
    function pillar(soft){
      const g = new THREE.CylinderGeometry(.8, 1, 1, 16, 18), p = g.attributes.position;
      for (let i = 0; i < p.count; i++){
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (x === 0 && z === 0) continue;
        const ledge = Math.floor((y + .5) * 9) / 9, crag = fbm(x * 1.6 + 3, y * 5, z * 1.6), step = (y + .5) * 9 % 1 < .22 ? .07 : 0;
        const f = .78 + crag * .42 + step + (fbm(x * 4, ledge * 7, z * 4) - .5) * .1;
        p.setX(i, x * f); p.setZ(i, z * f);
      }
      g.computeVertexNormals();
      const rockL = rgb(soft("#C9C2B4")), rockD = rgb(soft("#7E776C")), moss = rgb(soft("#6E9A4E"));
      return paint(g, (x, y, z) => {
        const band = .5 + .5 * Math.sin((y + .5) * 60 + fbm(x * 3, y * 2, z * 3) * 4), ao = .62 + .38 * k01(y + .5);
        let c = mix(rockD, rockL, k01(band * .7 + fbm(x * 5, y * 9, z * 5) * .5 - .1));
        const m = k01(((y + .5) - .9) * 12 + (fbm(x * 6, y * 3, z * 6) - .5) * 1.2) * .85; c = mix(c, moss, m);
        return c.map((v) => v * ao);
      });
    }
    /** the pillar's top: a lumpy grassy cap with rock showing at its edge */
    function cap(soft){
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = .85 + fbm(x * 2 + 9, y * 2, z * 2) * .3; p.setXYZ(i, x * f, y < 0 ? y * f * .6 : y * f, z * f); }
      g.computeVertexNormals();
      const grass = rgb(soft("#5E9446")), grassL = rgb(soft("#86B356")), rock = rgb(soft("#A0988A"));
      return paint(g, (x, y, z) => y > .05 ? mix(grass, grassL, fbm(x * 5, y * 5, z * 5)) : mix(rock, grass, k01((y + .25) * 3)));
    }
    /** a pine: a short trunk under four drooping, ragged tiers, dark inside and lighter at the tips (unit height 1) */
    function pine(soft){
      const parts = [], bark = rgb(soft("#6B4A33")), deep = rgb(soft("#1E4D2E")), tip = rgb(soft("#4E8A44"));
      const tr = new THREE.CylinderGeometry(.035, .055, .26, 6); tr.translate(0, .13, 0); parts.push(paint(tr, () => bark));
      for (let t = 0; t < 4; t++){
        const rad = .36 - t * .075, h = .34 - t * .03, y0 = .16 + t * .17;
        const c = new THREE.ConeGeometry(rad, h, 10, 2), p = c.attributes.position;
        for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rr = Math.hypot(x, z); if (rr < 1e-4) continue;
          const a = Math.atan2(z, x), jag = 1 + (Math.round(a / (Math.PI / 5)) % 2 ? .14 : -.06) * (rr / rad);
          p.setXYZ(i, x * jag, y - (rr / rad) * .05 * (1 + Math.sin(a * 3 + t)), z * jag); }
        c.translate(0, y0 + h / 2, 0); c.computeVertexNormals();
        parts.push(paint(c, (x, y, z) => mix(deep, tip, k01((Math.hypot(x, z) / rad) * .8 + (y - y0) / h * .35))));
      }
      return merge(parts);
    }
    /** a far mountain: a ridged peak, forest on its foot, grey rock above and snow on the top */
    function mountain(soft){
      const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const ridges = 1 - Math.abs(fbm(x * 2.2 + 5, y * 2.2, z * 2.2) * 2 - 1), f = .7 + ridges * .45 + fbm(x * 6, y * 6, z * 6) * .12;
        p.setXYZ(i, x * f, y > 0 ? y * f * (1 + y * .5) : y * .4, z * f); }
      g.computeVertexNormals();
      const forest = rgb(soft("#355E44")), rock = rgb(soft("#8494A0")), rockD = rgb(soft("#5D6B78")), snow = rgb(soft("#F4F7FA"));
      return paint(g, (x, y, z, ny) => {
        const nn = fbm(x * 7, y * 7, z * 7), sn = y + (nn - .5) * .35;
        let c = y < .3 + (nn - .5) * .3 ? forest : mix(rockD, rock, nn);   // forest on the lower slopes, grey rock above
        if (sn > 1.05 && ny > .1) c = snow; else if (sn > .95 && ny > .1) c = mix(c, snow, (sn - .95) * 10);   // snow only on the peaks
        return c;
      });
    }
    /** the valley floor: a meadow in patches of light and dark green with bare earth here and there */
    function meadow(soft, w, len, z0, cols){
      const g = new THREE.PlaneGeometry(w, len, 80, Math.max(8, Math.round(len / 18))); g.rotateX(-Math.PI / 2); g.translate(0, 0, z0 + len / 2);
      const [a, b, d] = (cols || ["#3C6F45", "#5B8C4A", "#7C7656"]).map((h) => rgb(soft(h)));
      return paint(g, (x, y, z) => { const n = fbm(x * .02, 0, z * .02), m = fbm(x * .09 + 4, 1, z * .09); let c = mix(a, b, k01(n * 1.4 - .2)); if (m > .72) c = mix(c, d, (m - .72) * 3); return c; });
    }
    /** a candy hill (unit radius): a smooth lumpy mound, flat underneath, with soft swirl stripes; light grey so the
        instance color tints it, brighter on top and shaded toward the foot */
    function hill(){
      const g = new THREE.SphereGeometry(1, 30, 16), p = g.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + (fbm(x * 1.6 + 7, y * 1.6, z * 1.6) - .5) * .32;
        p.setXYZ(i, x * f, y > 0 ? y * f : y * .12, z * f); }
      g.computeVertexNormals();
      return paint(g, (x, y, z) => { const a = Math.atan2(z, x), sw = .5 + .5 * Math.sin(a * 5 + y * 7), top = k01(y * 1.25), foot = k01(y * 6), sp = (fbm(x * 7, y * 7, z * 7) - .5) * .12;
        const v = (.48 + .42 * top + .08 * sw + sp) * (.7 + .3 * foot);   // shaded sides, a darker foot, soft swirls and speckle
        return [v, v, v * .97]; });
    }
    /** a hot-air balloon envelope (unit): a teardrop with alternating gores, lighter on top */
    function balloon(){
      const g = new THREE.SphereGeometry(1, 24, 16), p = g.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = y < 0 ? 1 + y * .62 : 1; p.setXYZ(i, x * k, y * 1.15, z * k); }   // pinched toward the basket
      g.computeVertexNormals();
      return paint(g, (x, y, z) => { const a = Math.atan2(z, x), gore = Math.cos(a * 6) > 0 ? 1 : .78, v = (.62 + .38 * k01(y * .5 + .55)) * gore; return [v, v, v]; });
    }
    /** a giant tree trunk (unit radius, height 1, centered): bark ridges, a flared root foot, darker in the grooves */
    function trunk(soft){
      const g = new THREE.CylinderGeometry(.9, 1.05, 1, 12, 8), p = g.attributes.position, bark = rgb(soft("#7A4E2E")), groove = rgb(soft("#3E2616"));
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (x === 0 && z === 0) continue;
        const a = Math.atan2(z, x), rid = 1 + .07 * Math.sin(a * 9 + fbm(x * 2, y * 6, z * 2) * 5), flare = y < -.38 ? 1 + Math.pow((-.38 - y) / .12, 2) * .55 * (.7 + .3 * Math.sin(a * 5)) : 1;
        p.setX(i, x * rid * flare); p.setZ(i, z * rid * flare); }
      g.computeVertexNormals();
      return paint(g, (x, y, z) => { const a = Math.atan2(z, x), r = .5 + .5 * Math.sin(a * 9 + fbm(x * 2, y * 6, z * 2) * 5), moss = y < -.3 ? k01((-.3 - y) * 4) * .35 : 0;
        return mix(mix(groove, bark, r * .8 + .2), rgb(soft("#4F7A3A")), moss); });
    }
    /** a leafy canopy clump (unit): a few lumpy leaf balls, dark underneath, bright on top; light so greens tint it */
    function canopy(){
      const parts = [[0, 0, 0, 1], [.72, -.1, .25, .72], [-.62, .05, -.3, .74], [.05, .42, .1, .6]].map(([cx, cy, cz, s]) => {
        const c = new THREE.IcosahedronGeometry(s, 1), p = c.attributes.position;   // detail 1: hundreds of clumps on screen
        for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = .82 + fbm(x * 3 + cx * 5, y * 3, z * 3) * .38; p.setXYZ(i, x * f + cx, y * f * .85 + cy, z * f + cz); }
        return paint(c, (x, y, z) => { const v = .5 + .5 * k01((y + .6) / 1.4), sp = (fbm(x * 9, y * 9, z * 9) - .5) * .18; return [v + sp, v + sp * 1.2 + .03, v + sp * .6]; });
      });
      return merge(parts).scale(.7, .7, .7);   // the clump spans about the old single ball's size
    }
    /** a planet (unit radius, smooth): soft wavy cloud bands and speckle, brighter toward the lit pole; light grey so
        the instance color tints it */
    function planet(){
      const g = new THREE.SphereGeometry(1, 26, 18);
      return paint(g, (x, y, z) => { const w = fbm(x * 2.2, y * 2.2, z * 2.2), band = .5 + .5 * Math.sin(y * 11 + w * 5), sp = (fbm(x * 8, y * 8, z * 8) - .5) * .14;
        const v = .62 + .26 * band + sp + .1 * y; return [v, v * .98, v]; });
    }
    /** a bush (unit): one lumpy leaf ball, dark underneath (80 triangles: hundreds line the river banks) */
    function bush(){
      const c = new THREE.IcosahedronGeometry(1, 1), p = c.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = .8 + fbm(x * 2.5 + 3, y * 2.5, z * 2.5) * .42; p.setXYZ(i, x * f, y * f * .8, z * f); }
      c.computeVertexNormals();
      return paint(c, (x, y, z) => { const v = .45 + .55 * k01((y + .7) / 1.4), sp = (fbm(x * 9, y * 9, z * 9) - .5) * .18; return [v + sp, v + sp * 1.2 + .03, v + sp * .6]; });
    }
    /** a small tree trunk (unit radius, height 1): six sides, bark brown, darker at the foot */
    function stem(soft){
      const g = new THREE.CylinderGeometry(.75, 1, 1, 6), a = rgb(soft("#7A4E2D")), b = rgb(soft("#4A2E1A"));
      return paint(g, (x, y) => mix(b, a, k01(y + .55)));
    }
    /** a sharp mountain peak (unit radius, height 1, base at y 0): ridged faces narrowing to a point, forest at the
        foot, grey-blue rock, and a snow cap that runs down the gullies */
    function peak(soft){
      const g = new THREE.ConeGeometry(1, 1, 11, 9, true); g.translate(0, .5, 0); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.hypot(x, z); if (d < 1e-4) continue;
        const f = 1 + (fbm(x * 2.4 + 9, y * 3.2, z * 2.4) - .5) * .7, rr = Math.pow(1 - y, .85) * f, yy = y + (y > .02 && y < .98 ? (fbm(x * 3, y * 4 + 2, z * 3) - .5) * .1 : 0);
        p.setXYZ(i, x / d * rr, yy, z / d * rr); }
      g.computeVertexNormals();
      const forest = rgb(soft("#3B6943")), forestD = rgb(soft("#2C5236")), rock = rgb(soft("#66717F")), rockD = rgb(soft("#434C59")), snow = rgb(soft("#F6F9FC")), snowS = rgb(soft("#C9D6E8"));
      return paint(g, (x, y, z, ny) => { const nn = fbm(x * 6 + 1, y * 6, z * 6), line = .58 + (nn - .5) * .22;
        if (y > line) return mix(snowS, snow, k01((y - line) * 6 + .3));
        if (y < .16 + (nn - .5) * .12) return mix(forestD, forest, nn);
        return mix(rockD, rock, k01(nn * 1.3 - .1)); });
    }
    return { noise, fbm, paint, merge, pillar, cap, pine, mountain, meadow, hill, balloon, trunk, canopy, planet, bush, stem, peak };
  })();

  /* soft round cloud puffs that always face the camera (new look): the texture, and the instanced material. drift: 0
     keeps a puff where it was put (the purple clouds, whose hit area must match), 1 lets it wander slowly. */
  /* tileable normal maps made in code (new look): sum of waves with whole-number frequencies, so the edges match.
     kind "water": soft crossing ripples; kind "rock": sharp cracks and chips. Returns null without the kit. */
  function tileNormal(B, kind){
    const S = window.CCS_KIT && window.CCS_KIT.surface; if (!S) return null;
    const w = 128, hgt = new Float32Array(w * w), TAU = Math.PI * 2, rr = rng(kind === "rock" ? 77 : 31);
    const waves = []; for (let i = 0; i < (kind === "rock" ? 14 : 10); i++) waves.push([1 + Math.floor(rr() * (kind === "rock" ? 9 : 5)) * (rr() < .5 ? -1 : 1), 1 + Math.floor(rr() * (kind === "rock" ? 9 : 5)), rr() * TAU, .4 + rr() * .6]);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++){
      let v = 0; for (const q of waves){ const s = Math.sin(TAU * (q[0] * x + q[1] * y) / w + q[2]); v += (kind === "rock" ? 1 - Math.abs(s) : s * .5 + .5) * q[3]; }
      hgt[y * w + x] = v / waves.length;
    }
    const tex = new THREE.DataTexture(S.heightToNormal(hgt, w, w, kind === "rock" ? 9 : 5), w, w, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    return B.add(tex);
  }

  function puffTex(B){
    return canvasTex(B, 128, 128, (g, w, h) => {
        // a lumpy round puff: one soft body and a few soft lumps on its upper half, then shaded top to bottom
        const blob = (x, y, rad, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, "rgba(255,255,255," + a + ")"); gr.addColorStop(.6, "rgba(255,255,255," + (a * .75) + ")"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
        blob(64, 70, 56, 1); blob(44, 52, 30, .8); blob(80, 46, 32, .8); blob(62, 38, 26, .7); blob(30, 72, 24, .6); blob(98, 70, 24, .6);
        g.globalCompositeOperation = "source-atop";
        const sh = g.createLinearGradient(0, 10, 0, 118); sh.addColorStop(0, "#FFFFFF"); sh.addColorStop(.55, "#F1F4F8"); sh.addColorStop(1, "#C9D2DE"); g.fillStyle = sh; g.fillRect(0, 0, w, h);
      });
  }
  function puffMaterial(B, tex, opacity, drift){
    return B.add(new THREE.ShaderMaterial({
        uniforms:{ map:{ value:tex }, t:{ value:0 }, drift:{ value:drift }, opacity:{ value:opacity }, fogColor:{ value:new THREE.Color() }, fogNear:{ value:1 }, fogFar:{ value:2000 }, fogDensity:{ value:0 } },
        transparent:true, depthWrite:false, fog:true,
        vertexShader:`uniform float t, drift; varying vec2 vUv; varying vec3 vCol; varying float vNear;
          #include <fog_pars_vertex>
          void main(){
            vec3 c = instanceMatrix[3].xyz; float s = length(instanceMatrix[0].xyz);
            float ph = fract(sin(dot(c.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
            c.x += sin(t * .12 + ph) * s * .25 * drift;
            vec4 mv = modelViewMatrix * vec4(c, 1.0);
            float cs = cos(ph), sn = sin(ph) * .25; mv.xy += mat2(cs, sn, -sn, cs) * position.xy * s;
            vUv = uv;
            #ifdef USE_INSTANCING_COLOR
            vCol = instanceColor;
            #else
            vCol = vec3(1.0);
            #endif
            vNear = smoothstep(4.0, 16.0, -mv.z);
            if (vNear < .01){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   /* too close to see: skip drawing it at all */
            #ifdef USE_FOG
            vFogDepth = -mv.z;
            #endif
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader:`uniform sampler2D map; uniform float opacity; varying vec2 vUv; varying vec3 vCol; varying float vNear;
          #include <fog_pars_fragment>
          void main(){ vec4 tx = texture2D(map, vUv); gl_FragColor = vec4(tx.rgb * vCol, tx.a * opacity * vNear); if (gl_FragColor.a < .01) discard;
            #include <fog_fragment>
          }`,
      }));
  }

  function checkerTex(B, rx, ry){ const t = canvasTex(B, 64, 64, (x) => { x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#16112E"; x.fillRect(0, 0, 32, 32); x.fillRect(32, 32, 32, 32); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.magFilter = THREE.NearestFilter; return t; }
  /** Power-up icons, drawn with canvas paths (also used by the in-canvas HUD). */
  function drawIcon(x, type, cx, cy, r, onLight){
    x.save(); x.translate(cx, cy); x.lineCap = "round"; x.lineJoin = "round";
    if (type === "magnet"){ x.lineWidth = r * .38; x.strokeStyle = "#FF5C7A"; x.beginPath(); x.arc(0, -r * .05, r * .48, Math.PI, 0, true); x.stroke(); x.strokeStyle = onLight ? "#8E8AA8" : "#FFFFFF"; x.beginPath(); x.moveTo(-r * .48, r * .05); x.lineTo(-r * .48, r * .5); x.moveTo(r * .48, r * .05); x.lineTo(r * .48, r * .5); x.stroke(); }
    else if (type === "shield"){ x.fillStyle = "#5CE1FF"; x.beginPath(); x.moveTo(0, -r * .75); x.quadraticCurveTo(r * .55, -r * .5, r * .65, -r * .5); x.quadraticCurveTo(r * .65, r * .35, 0, r * .8); x.quadraticCurveTo(-r * .65, r * .35, -r * .65, -r * .5); x.quadraticCurveTo(-r * .55, -r * .5, 0, -r * .75); x.fill(); x.fillStyle = "rgba(255,255,255,.75)"; x.beginPath(); x.ellipse(-r * .22, -r * .2, r * .14, r * .3, 0, 0, 7); x.fill(); }
    else if (type === "turbo"){ x.lineWidth = r * .26; x.strokeStyle = "#FF9F2E"; [-.32, .14].forEach((dy) => { x.beginPath(); x.moveTo(-r * .5, r * (dy + .3)); x.lineTo(0, r * (dy - .2)); x.lineTo(r * .5, r * (dy + .3)); x.stroke(); }); }
    else { x.font = Math.round(r * 1.05) + "px " + K.FONT; x.textAlign = "center"; x.textBaseline = "middle"; x.lineWidth = r * .2; x.strokeStyle = "#1A0B45"; x.strokeText("x2", 0, r * .06); x.fillStyle = "#FFE45C"; x.fillText("x2", 0, r * .06); }
    x.restore();
  }

  /* ---------- shared geometries and hoop materials ---------- */
  function starGeo(){
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++){ const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? .48 : 1.05, x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
    s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth:.34, bevelEnabled:true, bevelThickness:.12, bevelSize:.08, bevelSegments:1 }); g.center(); return g;
  }
  function sharedGeos(B){
    return { torus:B.add(new THREE.TorusGeometry(3.4, .34, 10, 40)), disc:B.add(new THREE.CircleGeometry(3.1, 32)), puff:B.add(new THREE.IcosahedronGeometry(1, 1)),
      orb:B.add(new THREE.IcosahedronGeometry(1, 2)), gem:[B.add(new THREE.OctahedronGeometry(.9, 0)), B.add(new THREE.DodecahedronGeometry(.8, 0)), B.add(starGeo())] };
  }
  function hoopMats(P, B){
    const std = (color, o) => B.add(new THREE.MeshStandardMaterial(Object.assign({ color, roughness:.35, metalness:.1 }, o)));
    const add = (color, op) => B.add(new THREE.MeshBasicMaterial({ color, transparent:true, opacity:op, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide }));
    return { hoop:std(P.hoop, { emissive:P.hoop, emissiveIntensity:.8 * P.glowK }), next:std(P.next, { emissive:P.next, emissiveIntensity:1.05 * P.glowK }),
      done:std("#FFFFFF", { emissive:P.next, emissiveIntensity:1.2 }), miss:std("#8A86A8", { emissive:P.hoop, emissiveIntensity:.1, transparent:true, opacity:.38 }),
      disc:add(P.hoop, .09 * P.glowK), discNext:add(P.next, .15 * P.glowK) };
  }
  /** Returns the lights, so a world change can swap them. */
  function addLights(scene, P){
    const hemi = new THREE.HemisphereLight("#FFFFFF", P.th.ground, .85); scene.add(hemi);
    const sun = new THREE.DirectionalLight("#FFFFFF", .85); sun.position.set(-20, 40, -30); scene.add(sun);
    const amb = new THREE.AmbientLight("#FFFFFF", P.world === "space" ? .35 : .2); scene.add(amb);
    return [hemi, sun, amb];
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
        if (el.previousSibling !== canvas) canvas.after(el);   // under the in-canvas HUD layer (same z-index, later in the box)
        t = 0;
      },
      tick(dt){ if (t < 0 || !el) return; t += dt; const e = 1 - Math.pow(1 - Math.min(1, t / D), 3); el.style.opacity = String(1 - e); if (t >= D){ t = -1; el.remove(); } },
      dispose(){ if (el) el.remove(); el = null; t = -1; },
    };
  }

  /* ---------- the hero: a cute low-poly toy plane (faces +Z), with a face, a glass bubble and a spinning propeller ---------- */
  function buildPlane(P, B){
    /* new look (owner, 2026-12-30: "make the plane look like a jet and not like a toy"): a sleek jet with a pointed
       body, a long tinted canopy, swept delta wings, twin angled tail fins, side air intakes and a glowing engine
       nozzle. Deep blue paint with yellow trim (owner, 2026-12-30: an air-show blue and yellow): yellow chine stripes
       along the nose, yellow wingtips, tail-plane tips and fin tops. Same parts the game uses: prop (an empty spinner kept
       for the game loop; blades read as a propeller), shield, wingtip trail points and the exhaust point. Nose points +z. */
    const g = new THREE.Group(), glow = (P.F.glow ? .5 : .12) * (P.F.calm ? .7 : 1);
    const std = (color, o) => B.add(new THREE.MeshStandardMaterial(Object.assign({ color, roughness:.38, metalness:.25 }, o || {})));
    const bodyM = std("#2F6BD8", { roughness:.36, metalness:.12 }), trimM = std("#F2C230", { emissive:"#F2C230", emissiveIntensity:glow * .35 }), darkM = std("#3A404C", { metalness:.6, roughness:.3 });
    const lightM = B.add(new THREE.MeshBasicMaterial({ color:P.trim })), glassM = std("#1C3550", { roughness:.08, metalness:.4, emissive:P.trim, emissiveIntensity:.12, transparent:true, opacity:.9 });
    const mesh = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(B.add(geo), mat); m.position.set(x, y, z); (parent || g).add(m); return m; };
    /* a flat outline (x across, y along the body: +y = forward) made into a thin plate lying flat */
    const plate = (pts, depth) => { const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
      const gg = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled:true, bevelThickness:.025, bevelSize:.03, bevelSegments:2 }); gg.translate(0, 0, -depth / 2); gg.rotateX(Math.PI / 2); return gg; };
    // body: a smooth lathe from the engine back to a pointed nose, a little flattened
    const prof = [[.4, -2.35], [.5, -2.05], [.57, -1.1], [.6, 0], [.56, .9], [.45, 1.65], [.28, 2.25], [.09, 2.7], [0, 2.78]].map(([r, y]) => new THREE.Vector2(r, y));
    const body = mesh(new THREE.LatheGeometry(prof, 28).rotateX(Math.PI / 2), bodyM, 0, 0, 0); body.scale.set(1, .82, 1);
    /* a yellow racing stripe down the top, nose to tail (owner): a thin slice of the same body shape, a hair bigger */
    mesh(new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(v.x * 1.015 + .004, v.y)), 28, Math.PI - .2, .4).rotateX(Math.PI / 2), trimM, 0, 0, 0).scale.set(1, .82, 1);
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(.05, .09, 2.05), trimM, s * .45, .1, 1.2).rotation.y = s * .15;   // yellow chine stripes along the nose
    // canopy: long and low, dark tinted glass
    mesh(new THREE.SphereGeometry(1, 28, 16), glassM, 0, .36, 1.0).scale.set(.34, .3, 1.05);
    // swept delta wings (one piece through the body) and small tail planes
    mesh(plate([[0, 1.25], [2.7, -.95], [2.78, -1.38], [0, -1.45], [-2.78, -1.38], [-2.7, -.95]], .07), bodyM, 0, -.12, 0);
    mesh(plate([[0, -1.55], [1.3, -2.3], [1.32, -2.52], [0, -2.45], [-1.32, -2.52], [-1.3, -2.3]], .05), bodyM, 0, -.02, 0);
    // twin tail fins leaning outward, tipped in the world's color
    for (const s of [-1, 1]){
      const fs = new THREE.Shape(); fs.moveTo(-1.35, 0); fs.lineTo(-2.45, 0); fs.lineTo(-2.55, 1.15); fs.lineTo(-2.2, 1.15); fs.lineTo(-1.35, 0);
      const fg = new THREE.ExtrudeGeometry(fs, { depth:.05, bevelEnabled:true, bevelThickness:.02, bevelSize:.025, bevelSegments:2 }); fg.translate(0, 0, -.025); fg.rotateY(-Math.PI / 2);
      const fin = mesh(fg, bodyM, s * .32, .28, 0); fin.rotation.z = -s * .32;
      const ts = new THREE.Shape(); ts.moveTo(-2.03, .9); ts.lineTo(-2.53, .9); ts.lineTo(-2.56, 1.16); ts.lineTo(-2.19, 1.16); ts.lineTo(-2.03, .9);   // the yellow top of the fin
      const tg = new THREE.ExtrudeGeometry(ts, { depth:.07, bevelEnabled:true, bevelThickness:.02, bevelSize:.025, bevelSegments:2 }); tg.translate(0, 0, -.035); tg.rotateY(-Math.PI / 2);
      mesh(tg, trimM, s * .32, .28, 0).rotation.z = -s * .32;
      mesh(new THREE.BoxGeometry(.13, .11, .52), trimM, s * 2.75, -.12, -1.16);                      // yellow wingtips
      mesh(new THREE.BoxGeometry(.11, .08, .3), trimM, s * 1.3, -.02, -2.41);                        // yellow tail-plane tips
      mesh(new THREE.BoxGeometry(.3, .42, 1.3), bodyM, s * .58, -.1, .25);                          // air intakes on the sides
      mesh(new THREE.BoxGeometry(.24, .34, .05), darkM, s * .58, -.1, .91);                         // the dark mouth of each intake
      mesh(new THREE.SphereGeometry(.07, 8, 6), lightM, s * 2.84, -.1, -1.2);                        // wingtip lights
    }
    // engine: a dark nozzle with a soft glow inside
    mesh(new THREE.CylinderGeometry(.44, .38, .45, 24, 1, true).rotateX(Math.PI / 2), darkM, 0, 0, -2.5).material.side = THREE.DoubleSide;
    const flame = mesh(new THREE.CircleGeometry(.3, 24), B.add(new THREE.MeshBasicMaterial({ color:"#FFE6C2", transparent:true, opacity:.75, blending:THREE.AdditiveBlending, depthWrite:false })), 0, 0, -2.58); flame.rotation.y = Math.PI;   // a soft hot glow
    const prop = new THREE.Group(); prop.position.set(0, 0, -2.45); g.add(prop);
    const shield = mesh(new THREE.SphereGeometry(3.2, 20, 14), B.add(new THREE.MeshBasicMaterial({ color:P.power("shield"), transparent:true, opacity:.16, blending:THREE.AdditiveBlending, depthWrite:false })), 0, .1, .2);
    shield.visible = false;
    /* one draw per paint: the still parts that share a material are joined (keeping their smooth normals); the fan,
       the glow and the shield stay separate. About 5 draws for the whole jet instead of 20. */
    const byMat = new Map();
    g.children.slice().forEach((m) => { if (!m.isMesh || m === shield || m === flame) return; m.updateMatrix();
      if (!byMat.has(m.material)) byMat.set(m.material, []); byMat.get(m.material).push(m); });
    byMat.forEach((list, mat) => {
      if (list.length < 2) return;
      const parts = list.map((m) => { const gg = m.geometry.clone().applyMatrix4(m.matrix); return gg.index ? gg.toNonIndexed() : gg; });
      const n = parts.reduce((a, gg) => a + gg.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
      parts.forEach((gg) => { pos.set(gg.attributes.position.array, o * 3); nor.set(gg.attributes.normal.array, o * 3); o += gg.attributes.position.count; gg.dispose(); });
      const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); mg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      list.forEach((m) => g.remove(m)); g.add(new THREE.Mesh(B.add(mg), mat));
    });
    g.rotation.order = "YXZ";
    return { group:g, prop, shield, bodyM, tips:[new THREE.Vector3(-2.76, -.1, -1.3), new THREE.Vector3(2.76, -.1, -1.3)], tail:new THREE.Vector3(0, 0, -2.7) };
  }

  /* ---------- floating gems (instanced per kind, spinning, bobbing, with a soft halo) ---------- */
  function makeGems(P, B, U, geos, list){
    const group = new THREE.Group(), dummy = new THREE.Object3D(), counts = [0, 0, 0];
    list.forEach((g) => { g.i = counts[g.type]++; g.alive = true; g.t = 0; g.ph = Math.random() * 6.28; g.pull = 0; g.wx = g.x; g.wy = g.y; g.wz = g.z; });
    const meshes = P.gems.map((gd, k) => { const m = new THREE.InstancedMesh(geos.gem[k], B.add(new THREE.MeshStandardMaterial({ color:gd.color, emissive:gd.color, emissiveIntensity:.5 * P.glowK, roughness:.25, metalness:.25, flatShading:true })), Math.max(1, counts[k])); m.frustumCulled = false; m.count = counts[k]; B.add(m); group.add(m); return m; });
    const halos = pointCloud(Math.max(1, list.length), true, B, U); group.add(halos.pts);
    const c = new THREE.Color();
    list.forEach((g, i) => { c.set(P.gems[g.type].color); halos.col.set([c.r, c.g, c.b], i * 3); halos.size[i] = g.type === 2 ? 4 : 3.2; });
    return { group, list,
      update(t, dt, magnet){
        list.forEach((g, i) => {
          const gd = P.gems[g.type]; let s = gd.size;
          if (!g.alive){ g.t += dt; s *= Math.max(0, 1 - g.t * 5); }
          if (g.alive && magnet && Math.abs(g.z - magnet.z) < 16 && Math.hypot(g.x - magnet.x, g.y - magnet.y) < 11) g.pull = Math.min(1, g.pull + dt * 2.2);
          const e = g.pull * g.pull, bob = Math.sin(t * 2 + g.ph) * .25;
          g.wx = magnet && e ? lerp(g.x, magnet.x, e) : g.x; g.wy = (magnet && e ? lerp(g.y, magnet.y, e) : g.y) + bob; g.wz = magnet && e ? lerp(g.z, magnet.z + 1, e) : g.z;
          const pulse = 1 + .08 * Math.sin(t * 4 + g.ph);
          dummy.position.set(g.wx, g.wy, g.wz); dummy.rotation.set(g.type === 0 ? 0 : .3, t * 1.8 + g.ph, 0);
          dummy.scale.set(s * pulse, s * pulse * (g.type === 0 ? 1.35 : 1), s * pulse); dummy.updateMatrix(); meshes[g.type].setMatrixAt(g.i, dummy.matrix);
          halos.pos.set([g.wx, g.wy, g.wz], i * 3); halos.alpha[i] = g.alive ? .45 + .15 * Math.sin(t * 3 + g.ph) : 0;
        });
        meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; }); halos.flush();
      } };
  }

  /* ---------- purple clouds: puffy, semi-transparent, gently breathing; some drift side to side ---------- */
  function makeClouds(P, B, geos, list){
    /* new look (owner, 2026-12-30: "the purple clouds should be volumetric as well"): each cloud is a cluster of soft
       shaded puffs, lavender on top and a dark stormy purple underneath, so it reads as a solid billowy storm cloud.
       Still one draw; they breathe and drift exactly as before, and the hit area (cl.wx, cl.wy, cl.r) is unchanged. */
    const N = 16, mat = puffMaterial(B, puffTex(B), 1, 0);
    const m = new THREE.InstancedMesh(B.add(new THREE.PlaneGeometry(1, 1)), mat, Math.max(1, list.length * N)); m.frustumCulled = false; m.count = list.length * N; m.renderOrder = 4; B.add(m);
    const top = new THREE.Color(P.cloud).lerp(new THREE.Color("#E9DEFF"), .62), bot = new THREE.Color(P.cloud).multiplyScalar(.78), c = new THREE.Color();
    const dummy = new THREE.Object3D();
    list.forEach((cl, k) => {
      cl.hit = false; cl.near = false; cl.pulse = 0; cl.wx = cl.x; cl.wy = cl.y;
      const rr = rng(1 + Math.floor((cl.ph || 0) * 1e6) + k * 7919); cl.puffs = [];
      for (let j = 0; j < N; j++){
        const a = rr() * 6.283, d = Math.sqrt(rr()) * .75, h = 1 - d / .75;
        const p = j < 12 ? [Math.cos(a) * d * 1.1, h * .45 + rr() * .15 - .05, Math.sin(a) * d * .6, .75 + .35 * h + rr() * .15]
                         : [(rr() * 2 - 1) * .75, -.25, (rr() * 2 - 1) * .3, .85];   // a flatter, shaded base
        cl.puffs.push(p);
        c.copy(bot).lerp(top, Math.pow(Math.min(1, Math.max(0, (p[1] + .25) / .7)), .8)); m.setColorAt(k * N + j, c);   // lit lavender on top, storm purple below
      }
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    return { mesh:m, list,
      update(t, dt){
        mat.uniforms.t.value = t;
        list.forEach((cl, k) => {
          cl.pulse = Math.max(0, cl.pulse - dt * 1.4);
          cl.wx = cl.x + (cl.amp ? cl.amp * Math.sin(t * .55 + cl.ph) : 0); cl.wy = cl.y;
          const br = 1 + .05 * Math.sin(t * 1.3 + cl.ph) + .25 * Math.sin(cl.pulse * Math.PI);
          cl.puffs.forEach((p, j) => { dummy.position.set(cl.wx + p[0] * cl.r * br, cl.wy + p[1] * cl.r, cl.z + p[2] * cl.r); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(cl.r * 1.05 * p[3] * br); dummy.updateMatrix(); m.setMatrixAt(k * N + j, dummy.matrix); });
        });
        m.instanceMatrix.needsUpdate = true;
      } };
  }

  /* ---------- power-up orbs: a glassy glowing ball with the icon inside ---------- */
  function makePowerOrb(P, B, geos, type){
    const g = new THREE.Group(), col = P.power(type);
    const orb = new THREE.Mesh(geos.orb, B.add(new THREE.MeshStandardMaterial({ color:col, emissive:col, emissiveIntensity:.55 * P.glowK, transparent:true, opacity:.42, roughness:.15, depthWrite:false })));
    orb.scale.setScalar(1.35); g.add(orb);
    const tex = canvasTex(B, 128, 128, (x) => { x.fillStyle = "rgba(255,255,255,.92)"; x.strokeStyle = col; x.lineWidth = 9; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.fill(); x.stroke(); drawIcon(x, type, 64, 64, 44, true); });
    const icon = new THREE.Sprite(B.add(new THREE.SpriteMaterial({ map:tex, transparent:true, depthWrite:false }))); icon.scale.set(1.7, 1.7, 1); icon.renderOrder = 3; g.add(icon);
    return g;
  }

  /* ---------- the finish line: a big checkered arch with neon bulbs ---------- */
  function buildFinish(P, B, group, C, z){
    const g = new THREE.Group(), x = C.cx(z), yc = C.cy(z), half = C.CW + 4.2, top = yc + C.CH + 4.5, bot = C.ground ? 0 : yc - C.CH - 9, h = top - bot;
    const pillarM = B.add(new THREE.MeshLambertMaterial({ map:checkerTex(B, 1, Math.round(h / 2.2)) }));
    [-1, 1].forEach((s) => { const p = new THREE.Mesh(B.add(new THREE.BoxGeometry(2.2, h, 2.2)), pillarM); p.position.set(x + s * (half + 1.1), bot + h / 2, z); g.add(p); });
    const sign = canvasTex(B, 1024, 128, (cx, w, hh) => {
      for (let i = 0; i < w / 16; i++) for (let j = 0; j < 2; j++){ cx.fillStyle = (i + j) % 2 ? "#FFFFFF" : "#16112E"; cx.fillRect(i * 16, j * 16, 16, 16); cx.fillRect(i * 16, hh - 32 + j * 16, 16, 16); }
      cx.fillStyle = "#16112E"; cx.fillRect(0, 32, w, hh - 64); cx.font = "60px " + K.FONT; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillStyle = P.hoop; cx.fillText("Finish", w / 2, hh / 2 + 3);
    });
    const beam = new THREE.Mesh(B.add(new THREE.BoxGeometry(2 * half + 4.4, 3.6, 2.2)), B.add(new THREE.MeshLambertMaterial({ map:sign, emissive:"#FFFFFF", emissiveMap:sign, emissiveIntensity:.35 })));
    beam.position.set(x, top + 1.8, z); g.add(beam);
    // neon bulbs along the inside of the arch (they ignore fog, so you see the finish from far away)
    const spots = [];
    for (let y = bot + 1; y < top; y += 1.8){ spots.push([x - half + .1, y], [x + half - .1, y]); }
    for (let xx = x - half + 1; xx < x + half; xx += 1.8) spots.push([xx, top - .1]);
    const bulbs = new THREE.InstancedMesh(B.add(new THREE.SphereGeometry(.34, 8, 6)), B.add(new THREE.MeshBasicMaterial({ color:"#FFFFFF", fog:false })), spots.length);
    bulbs.frustumCulled = false; B.add(bulbs);
    const d = new THREE.Object3D(), c1 = new THREE.Color(P.hoop), c2 = new THREE.Color(P.next);
    spots.forEach((s, i) => { d.position.set(s[0], s[1], z - 1.15); d.updateMatrix(); bulbs.setMatrixAt(i, d.matrix); bulbs.setColorAt(i, i % 2 ? c1 : c2); });
    g.add(bulbs);
    if (C.ground){ const strip = new THREE.Mesh(B.add(new THREE.PlaneGeometry(2 * half, 4)), B.add(new THREE.MeshLambertMaterial({ map:checkerTex(B, Math.round(half), 1) }))); strip.rotation.x = -Math.PI / 2; strip.position.set(x, .08, z); g.add(strip); }
    group.add(g); return { group:g, x, top, bot, half };
  }

  /* =====================================================================================
     Worlds: each builds its own props (instanced where repeated) and returns update(dt, t, camera).
     W = { world, P, B, group, C, r, U, dense, z0, z1 }
     ===================================================================================== */
  function worldTools(W){
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    // faceted low-poly look: Phong with no shine supports flatShading (Lambert in r128 does not); smooth surfaces use Lambert
    W.lam = (color, o) => { o = o || {}; if (o.flatShading === false){ const q = Object.assign({ color }, o); delete q.flatShading; return W.B.add(new THREE.MeshLambertMaterial(q)); }
      return W.B.add(new THREE.MeshPhongMaterial(Object.assign({ color, flatShading:true, shininess:0, specular:"#000000" }, o))); };
    W.inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(W.B.add(geo), mat, Math.max(1, Math.round(n))); W.B.add(m); m.userData.k = 0; m.frustumCulled = false; m.receiveShadow = true; W.group.add(m); return m; };
    /* the few big things that throw a sun shadow (each one adds a draw to the shadow pass, so only these) */
    W.cast = (...ms) => ms.forEach((m) => { m.castShadow = true; });
    /* water (new look): a shiny surface whose ripples drift two ways at once (kit rippleWater); call .tick(t) each frame */
    W.water = (color, repeat) => {
      const KW = window.CCS_KIT && window.CCS_KIT.water, nm = W.waterN || (W.waterN = tileNormal(W.B, "water"));
      const m = W.B.add(new THREE.MeshPhongMaterial({ color, shininess:28, specular:"#38545C", normalMap:nm || null }));
      if (nm){ m.normalScale = new THREE.Vector2(.4, .4); nm.repeat.set(repeat, repeat); }
      if (KW && nm) KW.rippleWater(m); m.tick = (t) => { if (m.userData.tick) m.userData.tick(t); };
      return m;
    };
    /* rock detail: cracks and chips as a normal map */
    W.rockNormal = (mat, rx, ry) => { const nm = W.rockN || (W.rockN = tileNormal(W.B, "rock")); if (!nm) return mat; mat.normalMap = nm; nm.repeat.set(rx, ry); mat.normalScale = new THREE.Vector2(.5, .5); mat.needsUpdate = true; return mat; };
    W.put = (m, x, y, z, sx, sy, sz, ry, color, rx, rz) => { const i = m.userData.k; if (i >= m.count) return -1; m.userData.k++; dummy.position.set(x, y, z); dummy.rotation.set(rx || 0, ry || 0, rz || 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); if (color != null) m.setColorAt(i, col.set(color)); return i; };
    W.seal = (m) => { m.count = m.userData.k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };
    W.ground = (color) => { const m = new THREE.Mesh(W.B.add(new THREE.PlaneGeometry(1400, W.z1 - W.z0 + 600)), W.lam(color, { flatShading:false })); m.receiveShadow = true; m.rotation.x = -Math.PI / 2; m.position.set(0, 0, (W.z0 + W.z1) / 2); W.group.add(m); };
    W.zr = () => W.z0 + W.r() * (W.z1 - W.z0);
    W.side = () => W.r() < .5 ? -1 : 1;
    W.pick = (a) => a[Math.floor(W.r() * a.length)];
    W.tw = (n, place) => { const t = twinkles(n, W.B, W.U, place); W.group.add(t.pts); return t; };
    /* volumetric-looking clouds (new look; owner, 2026-12-30: "make the clouds volumetric"): each cloud is a cluster
       of soft round puffs that always face the camera, bright on top and blue-grey underneath, so it reads as a solid
       billowy shape from every side. Every puff of a layer is one instanced draw; they drift slowly and fade when the
       plane flies right through them. W.cloud(x, y, z, size, out, colors) adds one cloud's puffs to out;
       W.clouds(out, opacity) draws them and returns { mesh, update(t) }. */
    W.cloud = (x, y, z, S, out, cols, flat) => {
      const r = W.r, top = new THREE.Color(cols[0]), bot = new THREE.Color(cols[1]), c = new THREE.Color(), n = 9 + Math.floor(r() * 6), fy = flat ? .45 : 1;
      for (let i = 0; i < n; i++){
        const a = r() * 6.283, d = Math.sqrt(r()) * S * .9, h = 1 - d / (S * .9);
        const py = y + (h * S * .5 + r() * S * .15) * fy, ps = S * (.42 + .38 * h + r() * .18);
        c.copy(bot).lerp(top, Math.min(1, Math.max(0, (py - y) / (S * .55 * fy) + .15)));
        out.push([x + Math.cos(a) * d * 1.5, py, z + Math.sin(a) * d * .9, ps, "#" + c.getHexString()]);
      }
      for (let j = 0; j < 3; j++) out.push([x + (r() * 2 - 1) * S * 1.1, y - S * .08, z + (r() * 2 - 1) * S * .5, S * .62, "#" + bot.getHexString()]);   // a flatter, shaded base
    };
    W.clouds = (puffs, opacity) => {
      if (!W.cloudTex) W.cloudTex = puffTex(W.B);
      const mat = puffMaterial(W.B, W.cloudTex, opacity, 1);
      const m = new THREE.InstancedMesh(W.B.add(new THREE.PlaneGeometry(1, 1)), mat, Math.max(1, puffs.length)); W.B.add(m);
      m.userData.k = 0; m.frustumCulled = false; m.renderOrder = 3; W.group.add(m);
      puffs.forEach((q) => W.put(m, q[0], q[1], q[2], q[3], q[3], q[3], 0, q[4])); W.seal(m);
      return { mesh:m, update(t){ mat.uniforms.t.value = t; } };
    };
    return W;
  }

  const WORLDS = {
    /* Space: a star dome, ringed planets, floating neon rings, tumbling rocks and a glowing grid far below. */
    space(W){
      const { P, C, r } = W, th = P.th, n = W.dense ? 1 : .5;
      /* points are cheap: the full star sky on every tier */
      const stars = W.tw(900, () => {  const u = r() * 2 - 1, a = r() * 6.28, s = Math.sqrt(1 - u * u), d = 230 + r() * 70; return [Math.cos(a) * s * d, u * d, Math.sin(a) * s * d, W.pick(["#FFFFFF", "#FFFFFF", th.neon, th.neon2]), 1.4 + r() * 2.2, .6 + r() * .4]; });
      const span = W.z1 - W.z0, nP = Math.ceil(span / 110 * (W.dense ? 2 : 1));
      const planets = W.inst(DK.planet(), W.lam("#FFFFFF", { flatShading:false, vertexColors:true, emissive:"#241A4A" }), nP), rings = W.inst(new THREE.TorusGeometry(1, .05, 4, 48), W.lam("#FFFFFF", { flatShading:false }), nP);
      /* a soft glow around each planet (a bigger shell that fades out toward its edge, added light, in the planet's
         color) and a painted nebula behind the stars: these give Low its color and depth without the glow pass */
      const haloM = W.B.add(new THREE.ShaderMaterial({ transparent:true, blending:THREE.AdditiveBlending, depthWrite:false,
        vertexShader:"varying float vF; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal); vF = abs(dot(n, normalize(-mv.xyz)));\n#ifdef USE_INSTANCING_COLOR\nvC = instanceColor;\n#else\nvC = vec3(1.0);\n#endif\ngl_Position = projectionMatrix * mv; }",
        fragmentShader:"varying float vF; varying vec3 vC; void main(){ float a = smoothstep(0.0, 0.78, vF); gl_FragColor = vec4(vC * a * a * 0.55, 1.0); }" }));
      const halo = W.inst(new THREE.SphereGeometry(1, 24, 16), haloM, nP); halo.receiveShadow = false;
      const nebTex = canvasTex(W.B, 1024, 512, (x, w, h) => {
        x.fillStyle = "#000"; x.fillRect(0, 0, w, h);
        const cols = [th.neon2, th.wall, th.neon, "#7B4DFF", th.neon2];
        for (let i = 0; i < 46; i++){ const cx = r() * w, cy = h * (.22 + r() * .56), rad = 40 + r() * 150, c = W.pick(cols), a = .08 + r() * .12;
          for (const ox of [-w, 0, w]){ const g = x.createRadialGradient(cx + ox, cy, 0, cx + ox, cy, rad); g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)"); x.globalAlpha = a; x.fillStyle = g; x.beginPath(); x.ellipse(cx + ox, cy, rad * 1.6, rad, 0, 0, 7); x.fill(); } }
        x.globalAlpha = 1; });
      const nebula = new THREE.Mesh(W.B.add(new THREE.SphereGeometry(280, 32, 16)), W.B.add(new THREE.MeshBasicMaterial({ map:nebTex, side:THREE.BackSide, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false })));
      nebula.renderOrder = -2; nebula.rotation.z = .35; W.group.add(nebula);
      const pcol = [th.wall, th.neon2, th.accent, P.soft("#58C9FF"), P.soft("#FF8A5C")];
      for (let i = 0; i < nP; i++){ const z = W.z0 + (i + r()) * span / nP, s = i % 2 ? 1 : -1, rad = 7 + r() * 15, x = C.cx(z) + s * (40 + rad + r() * 60), y = -25 + r() * 60;
        W.put(planets, x, y, z, rad, rad, rad, r() * 6, pcol[i % pcol.length], r() * .5 - .25);
        W.put(halo, x, y, z, rad * 1.6, rad * 1.6, rad * 1.6, 0, pcol[i % pcol.length]); if (r() < .55) W.put(rings, x, y, z, rad * 1.75, rad * 1.75, rad * 1.75, r() * .6, W.pick([th.neon, th.neon2, "#FFFFFF"]), 1.2 + r() * .4); }
      W.seal(planets); W.seal(rings); W.seal(halo);
      // neon rings that turn slowly, and rocks that tumble (both animated, close to the corridor for depth)
      const nr = Math.round(span / 45 * n), neon = W.inst(new THREE.TorusGeometry(1, .04, 6, 64), W.B.add(new THREE.MeshBasicMaterial({ color:"#FFFFFF" })), nr), nList = [];
      for (let i = 0; i < nr; i++){ const z = W.zr(), s = W.side(); nList.push({ x:C.cx(z) + s * (C.CW + 14 + r() * 26), y:C.cy(z) + (r() * 2 - 1) * 14, z, s:6 + r() * 6, sp:(r() - .5) * .5, c:i % 2 ? th.neon : th.neon2 }); }
      const nRock = Math.round(span / 18 * n), rocks = W.inst(new THREE.DodecahedronGeometry(1, 0), W.lam(P.soft("#8E86B8")), nRock), rList = [];
      for (let i = 0; i < nRock; i++){ const z = W.zr(), s = W.side(); rList.push({ x:C.cx(z) + s * (C.CW + 5 + r() * 30), y:C.cy(z) + (r() * 2 - 1) * 16, z, s:.6 + r() * 1.6, sp:.3 + r() * .8, ph:r() * 6 }); }
      const grid = new THREE.GridHelper(900, 90, th.neon2, th.wall); grid.material.transparent = true; grid.material.opacity = .35; grid.position.y = -32; W.B.add(grid.geometry); W.B.add(grid.material); W.group.add(grid);
      let first = true;
      return { update(dt, t, cam){
        stars.pts.position.copy(cam.position); stars.update(t); nebula.position.copy(cam.position);
        grid.position.z = Math.floor(cam.position.z / 10) * 10; grid.position.x = Math.floor(cam.position.x / 10) * 10;
        neon.userData.k = 0; nList.forEach((o, i) => W.put(neon, o.x, o.y, o.z, o.s, o.s, o.s, Math.sin(t * .3 + i) * .6 + o.sp * t, first ? o.c : null)); W.seal(neon);
        rocks.userData.k = 0; rList.forEach((o) => W.put(rocks, o.x, o.y + Math.sin(t * .5 + o.ph) * .6, o.z, o.s, o.s * .8, o.s, t * o.sp + o.ph, null, t * o.sp * .7)); W.seal(rocks);
        first = false;
      } };
    },

    /* Cotton Sky: a sea of clouds below, big drifting white clouds in layers, and a warm sun. */
    sky(W){
      const { P, C, r } = W, th = P.th;
      const sea = new THREE.Mesh(W.B.add(new THREE.PlaneGeometry(1400, W.z1 - W.z0 + 600)), W.lam(P.soft("#8DBDEB"), { flatShading:false }));   // a deeper blue under the white clouds
      sea.rotation.x = -Math.PI / 2; sea.position.set(0, -34, (W.z0 + W.z1) / 2); W.group.add(sea);
      // billowy clouds beside, below and above the course, and a cotton floor of flatter clouds on top of the sea
      const puffs = [], floorP = [], cols = [P.soft("#FFFFFF"), P.soft("#BFD0E8")], floorCols = [P.soft("#FFFFFF"), P.soft("#EEF4FB")];   // seen from above: no dark undersides
      const nC = Math.round((W.z1 - W.z0) / (W.dense ? 24 : 42));
      for (let i = 0; i < nC; i++){
        const z = W.zr(), zone = r(), s = 6 + r() * 8; let x, y;
        if (zone < .45){ x = C.cx(z) + W.side() * (C.CW + 14 + s + r() * 50); y = C.cy(z) + (r() * 2 - 1) * 18; }
        else if (zone < .78){ x = C.cx(z) + (r() * 2 - 1) * 55; y = C.cy(z) - (C.CH + 12 + s * .5 + r() * 12); }
        else { x = C.cx(z) + (r() * 2 - 1) * 55; y = C.cy(z) + C.CH + 13 + s * .5 + r() * 12; }
        W.cloud(x, y, z, s, puffs, cols);
      }
      for (let i = 0, nF = Math.round((W.z1 - W.z0) / (W.dense ? 45 : 80)); i < nF; i++){ const z = W.zr(); W.cloud(C.cx(z) + (r() * 2 - 1) * 120, -33 + r() * 3, z, 18 + r() * 12, floorP, floorCols, true); }
      const clouds = W.clouds(puffs, .97), floor = W.clouds(floorP, .97);
      const sun = new THREE.Mesh(W.B.add(new THREE.SphereGeometry(1, 24, 16)), W.B.add(new THREE.MeshBasicMaterial({ color:P.soft("#FFF4C2"), fog:false }))); sun.scale.setScalar(20); W.group.add(sun);
      const halo = W.tw(1, () => [0, 0, 0, th.neon2, 170, .7]);
      const sparkle = W.tw(W.dense ? 160 : 60, () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 40, C.cy(z) + (r() * 2 - 1) * 22, z, "#FFFFFF", .5 + r() * .5, .7]; });
      return { update(dt, t, cam){
        clouds.update(t); floor.update(t);
        sun.position.set(cam.position.x + 110, cam.position.y + 80, cam.position.z + 330); halo.pts.position.copy(sun.position); sparkle.update(t);
      } };
    },

    /* Ribbon River: fly low over a winding river with sandy banks, lily pads, rocks and swaying trees. */
    river(W){
      const { P, C, r } = W, th = P.th, n = W.dense ? 1 : .6, span = W.z1 - W.z0;   // Low keeps more than half: every kind is one draw
      if (P.plain) W.ground(P.soft("#2C7A43"));
      else { const floor = new THREE.Mesh(W.B.add(DK.meadow(P.soft, 1400, span + 600, W.z0 - 300, ["#2C7A43", "#4A9E48", "#8CC35C"])), W.lam("#FFFFFF", { flatShading:false, vertexColors:true })); floor.receiveShadow = true; W.group.add(floor); }   // patchy grass
      const strip = (half, y, step) => { const cnt = Math.ceil((W.z1 - W.z0) / step) + 1, pos = new Float32Array(cnt * 6), idx = [];
        const uv = new Float32Array(cnt * 4);
        for (let i = 0; i < cnt; i++){ const z = W.z0 + i * step, x = C.cx(z); pos.set([x - half, y, z, x + half, y, z], i * 6); uv.set([0, z / (half * 2), 1, z / (half * 2)], i * 4); if (i){ const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return W.B.add(g); };
      W.group.add(new THREE.Mesh(strip(15.5, .04, 6), W.lam(P.soft("#E7D49B"), { flatShading:false })));
      const waterM = W.water(P.soft("#1C8FB0"), 2), water = new THREE.Mesh(strip(12, .1, 6), waterM); water.receiveShadow = true; W.group.add(water);
      const glints = W.tw(Math.round(420 * n), () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 11, .25, z, W.pick(["#FFFFFF", th.neon]), .35 + r() * .45, .8]; });
      // lily pads and leaf boats drift down the river
      const nPad = Math.round((W.z1 - W.z0) / 9 * n), pads = W.inst(new THREE.CylinderGeometry(1, 1, .12, 10), W.lam(P.soft("#4FBF5F")), nPad), padL = [];
      for (let i = 0; i < nPad; i++){ const z = W.zr(); padL.push({ z, o:W.side() * (4 + r() * 7), s:.7 + r() * .8, ph:r() * 6, flower:r() < .3 }); }
      const flowers = W.inst(new THREE.IcosahedronGeometry(1, 0), W.lam("#FFFFFF"), nPad);
      padL.forEach((p) => { if (p.flower) W.put(flowers, C.cx(p.z) + p.o, .4, p.z, .3, .25, .3, 0, th.neon2); }); W.seal(flowers);
      // trees: trunk + round canopy, on both banks; canopies sway gently
      const greens = ["#2E8B3E", "#3FA34D", "#56B95A", "#24733A", "#6CC45A"].map(P.soft);
      const nT = Math.round(span / 5 * n), trunks = W.inst(DK.stem(P.soft), W.lam("#FFFFFF", { vertexColors:true }), nT), tops = W.inst(DK.canopy(), W.lam("#FFFFFF", { vertexColors:true }), nT), tl = [];
      for (let i = 0; i < nT; i++){ const z = W.zr(), x = C.cx(z) + W.side() * (16 + r() * 45), h = 3 + r() * 3, cr = 2.7 + r() * 1.8; tl.push({ x, z, h, cr, ph:r() * 6, c:W.pick(greens) }); W.put(trunks, x, h / 2, z, .42, h, .42, r() * 6); }
      W.seal(trunks);
      // bushes along the banks, and low hills far out on both sides so the horizon is not one flat line
      const nB = Math.round(span / 4 * n), bushes = W.inst(DK.bush(), W.lam("#FFFFFF", { vertexColors:true }), nB);
      for (let i = 0; i < nB; i++){ const z = W.zr(), s = 1 + r() * 1.1; W.put(bushes, C.cx(z) + W.side() * (16.5 + r() * 8), s * .45, z, s * 1.2, s * .9, s * 1.2, r() * 6, W.pick(greens)); }
      W.seal(bushes);
      const nH = Math.round(span / 40) * 2, hills = W.inst(DK.hill(), W.lam("#FFFFFF", { flatShading:false, vertexColors:true }), nH);
      for (let i = 0; i < nH; i++){ const z = W.z0 + (i >> 1) * 40 + r() * 30, s = i % 2 ? 1 : -1, rad = 45 + r() * 45; W.put(hills, C.cx(z) + s * (110 + rad * .6 + r() * 60), -2, z, rad, rad * (.35 + r() * .3), rad, r() * 6, W.pick(["#2F7D45", "#3D8F4C", "#2A6E46"].map(P.soft))); }
      W.seal(hills);
      const nR = Math.round((W.z1 - W.z0) / 14 * n), rocks = W.inst(new THREE.DodecahedronGeometry(1, 0), W.lam(P.soft("#8C8F9E")), nR);
      for (let i = 0; i < nR; i++){ const z = W.zr(), s = .6 + r() * 1.2; W.put(rocks, C.cx(z) + W.side() * (12 + r() * 3), s * .3, z, s, s * .7, s, r() * 6); }
      W.seal(rocks); W.cast(trunks, tops, rocks, bushes);
      let first = true;
      return { update(dt, t){
        glints.update(t); waterM.tick(t);
        pads.userData.k = 0; padL.forEach((p) => W.put(pads, C.cx(p.z) + p.o + Math.sin(t * .4 + p.ph) * .5, .14, p.z, p.s, 1, p.s, p.ph)); W.seal(pads);
        tops.userData.k = 0; tl.forEach((o) => W.put(tops, o.x + Math.sin(t * .9 + o.ph) * .15, o.h + o.cr * .7, o.z, o.cr, o.cr * 1.1, o.cr, o.ph, first ? o.c : null, 0, Math.sin(t * .9 + o.ph) * .06)); W.seal(tops);
        first = false;
      } };
    },

    /* Rainbow Hills: rainbow-striped rolling hills, big rainbows on the sides and bobbing hot-air balloons. */
    hills(W){
      const { P, C, r } = W, th = P.th, n = W.dense ? 1 : .5;
      if (P.plain) W.ground(th.ground);
      else { const span = W.z1 - W.z0, fl = new THREE.Mesh(W.B.add(DK.meadow(P.soft, 1400, span + 600, W.z0 - 300, ["#4CA83E", "#79C95A", "#B6DD6A"])), W.lam("#FFFFFF", { flatShading:false, vertexColors:true })); fl.receiveShadow = true; W.group.add(fl); }   // bright grass with sunny patches
      const RB = ["#FF6B6B", "#FFA94D", "#FFE45C", "#7BD15C", "#4FC3FF", "#B48CFF"].map(P.soft);
      const nH = Math.round((W.z1 - W.z0) / (W.dense ? 6 : 12)), hills = W.inst(DK.hill(), W.lam("#FFFFFF", { flatShading:false, vertexColors:true }), nH);
      for (let i = 0; i < nH; i++){ const z = W.z0 + (i + r()) * (W.z1 - W.z0) / nH;
        if (r() < .25){ const rad = 8 + r() * 5; W.put(hills, C.cx(z) + (r() * 2 - 1) * 12, -rad * .1, z, rad, rad * .45, rad, r() * 6, RB[i % 6]); }
        else { const rad = 12 + r() * 22; W.put(hills, C.cx(z) + W.side() * (C.CW + 8 + rad * .6 + r() * 50), -rad * .15, z, rad, rad * .6, rad, r() * 6, RB[i % 6]); } }
      W.seal(hills);
      if (!P.plain){ const nRb = Math.ceil((W.z1 - W.z0) / 220), bands = W.inst(new THREE.TorusGeometry(1, .055, 10, 64, Math.PI), W.lam("#FFFFFF", { flatShading:false }), nRb * 6);
        for (let i = 0; i < nRb; i++){ const z = W.z0 + (i + .5) * 220, R = 40 + r() * 15, x = C.cx(z) + W.side() * (55 + r() * 25); RB.forEach((c, k) => W.put(bands, x, 0, z, R * (1 - k * .055), R * (1 - k * .055), R, (r() - .5) * .4, c)); }
        W.seal(bands); }
      // hot-air balloons: envelope + stripe + basket, bobbing
      const nB = Math.round((W.z1 - W.z0) / 32 * n), env = W.inst(DK.balloon(), W.lam("#FFFFFF", { flatShading:false, vertexColors:true }), nB), band = W.inst(new THREE.TorusGeometry(1, .14, 6, 20), W.lam("#FFFFFF"), nB), bask = W.inst(new THREE.BoxGeometry(1, 1, 1), W.lam(P.soft("#8A5A34")), nB), bl = [];
      for (let i = 0; i < nB; i++){ const z = W.zr(); bl.push({ x:C.cx(z) + W.side() * (C.CW + 7 + r() * 38), y:C.cy(z) + (r() * 2 - 1) * 10 + 3, z, s:2.3 + r() * 1.3, ph:r() * 6, c:RB[i % 6], c2:i % 2 ? "#FFFFFF" : th.neon }); }
      const tw = P.F.starry ? null : W.tw(W.dense ? 120 : 50, () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 45, 2 + r() * 30, z, W.pick([th.neon, "#FFFFFF"]), .5 + r() * .5, .6]; });
      let first = true;
      return { update(dt, t){
        [env, band, bask].forEach((m) => { m.userData.k = 0; });
        bl.forEach((b) => { const y = b.y + Math.sin(t * .6 + b.ph) * 1.1, sw = Math.sin(t * .5 + b.ph) * .08;
          W.put(env, b.x, y, b.z, b.s, b.s * 1.2, b.s, 0, first ? b.c : null, 0, sw); W.put(band, b.x, y - b.s * .1, b.z, b.s * 1.01, b.s * 1.01, b.s, 0, first ? b.c2 : null, Math.PI / 2, sw);
          W.put(bask, b.x - sw * b.s * 2, y - b.s * 1.75, b.z, b.s * .45, b.s * .35, b.s * .45, 0); });
        [env, band, bask].forEach((m) => W.seal(m)); if (tw) tw.update(t); first = false;
      } };
    },

    /* Treehouse: a forest of giant trees with a leafy canopy overhead, glowing treehouses, fireflies and falling leaves. */
    treehouse(W){
      const { P, C, r } = W, th = P.th, n = W.dense ? 1 : .55;
      const span = W.z1 - W.z0;
      const floor = new THREE.Mesh(W.B.add(DK.meadow(P.soft, 1400, span + 600, W.z0 - 300)), W.lam("#8FB08A", { flatShading:false, vertexColors:true })); floor.receiveShadow = true; W.group.add(floor);   // a mossy forest floor
      const nT = Math.round(span / 7 * n), greens = ["#2E8B3E", "#3FA34D", "#56B95A", "#24733A", "#1E6B34"].map(P.soft);
      const trunks = W.inst(DK.trunk(P.soft), W.rockNormal(W.lam("#FFFFFF", { flatShading:false, vertexColors:true }), 2, 12), nT), canopy = W.inst(DK.canopy(), W.lam("#FFFFFF", { vertexColors:true }), nT * 4 + span / 20);
      const plat = W.inst(new THREE.CylinderGeometry(1, 1, 1, 12), W.lam(th.wall), nT), house = W.inst(new THREE.BoxGeometry(1, 1, 1), W.lam(th.wall), nT), roof = W.inst(new THREE.ConeGeometry(1, 1, 4), W.lam(th.accent), nT), win = W.inst(new THREE.BoxGeometry(1, 1, 1), W.B.add(new THREE.MeshBasicMaterial({ color:th.neon2 })), nT * 2);
      const cl = [];
      for (let i = 0; i < nT; i++){
        const z = W.z0 + (i + r()) * span / nT, s = i % 2 ? 1 : -1, near = r() < .55, dx = C.CW + 5 + r() * (near ? 10 : 45), x = C.cx(z) + s * dx, rad = 2 + r() * 1.5;
        W.put(trunks, x, 31, z, rad, 62, rad);
        const blobs = 2 + (r() < .35 ? 1 : 0); for (let k = 0; k < blobs; k++) cl.push({ x:x + (r() * 2 - 1) * 8, y:38 + r() * 16, z:z + (r() * 2 - 1) * 8, s:8.5 + r() * 5.5, c:W.pick(greens), ph:r() * 6 });
        if (near && r() < .6){ const h = C.cy(z) + (r() * 2 - 1) * 4, toward = -s, hx = x + toward * (rad + 1.3);
          W.put(plat, x, h, z, rad + 3.2, .5, rad + 3.2); W.put(house, hx, h + 1.65, z, 3.4, 2.8, 3); W.put(roof, hx, h + 4, z, 2.8, 1.9, 2.8, Math.PI / 4);
          W.put(win, hx, h + 1.8, z - 1.55, .9, .9, .12); W.put(win, hx + toward * 1.72, h + 1.8, z, .12, .9, .9); }
      }
      for (let z = W.z0; z < W.z1; z += 20) cl.push({ x:C.cx(z) + (r() * 2 - 1) * 10, y:(C.rise ? C.cy(z) : C.base) + C.CH + 14 + r() * 6, z, s:6 + r() * 3, c:W.pick(greens), ph:r() * 6 });   // the canopy roof over the course
      [trunks, plat, house, roof, win].forEach((m) => W.seal(m)); W.cast(trunks, plat, house, roof);
      const flies = W.tw(Math.round(300 * n), () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 32, 2 + r() * 26, z, W.pick([th.neon, th.neon2]), .45 + r() * .4, .9]; });
      let first = true, leafT = 0;
      return { leaves:true, update(dt, t, cam, fx){
        flies.update(t);
        canopy.userData.k = 0; cl.forEach((o) => W.put(canopy, o.x + Math.sin(t * .5 + o.ph) * .4, o.y, o.z, o.s, o.s * .8, o.s, o.ph, first ? o.c : null, 0, Math.sin(t * .5 + o.ph) * .03)); W.seal(canopy);
        first = false;
        // a few leaves drift down in front of the camera (uses the shared puff emitter)
        if (fx && dt){ leafT += dt; while (leafT > .12){ leafT -= .12; fx.leaf(cam.position.x + (r() * 2 - 1) * 26, cam.position.y + 10 + r() * 6, cam.position.z + 20 + r() * 50); } }
      } };
    },

    /* Misty Valley: a valley floor with a winding lake, pine forest on both sides, tall rock pillars (some with pines on
       top) the course weaves between, far ridges, and soft mist low in the valley. */
    valley(W){
      const { P, C, r } = W, th = P.th, n = W.dense ? 1 : .5, span = W.z1 - W.z0;
      const floor = new THREE.Mesh(W.B.add(DK.meadow(P.soft, 1400, span + 600, W.z0 - 300)), W.lam("#FFFFFF", { flatShading:false, vertexColors:true })); floor.receiveShadow = true; W.group.add(floor);
      // instance colors only tint the baked colors a little, so each tree and rock still looks a bit different
      const pines = ["#FFFFFF", "#E6F0DE", "#F3F6E2", "#DCE8D8", "#EEF4EA"], rocks = ["#FFFFFF", "#EEE9E0", "#E2DED6", "#F6F0E4"];
      // the lake: flat teal pools along the valley floor under the course
      const nL = Math.ceil(span / 26), lakeM = W.water(P.soft("#2C6F78"), 5), lake = W.inst(new THREE.CylinderGeometry(1, 1, .1, 24), lakeM, nL);
      for (let i = 0; i < nL; i++){ const z = W.z0 + i * 26 + r() * 6; W.put(lake, C.cx(z) + (r() * 2 - 1) * 6, .06, z, 16 + r() * 10, 1, 18 + r() * 8, r() * 6); }
      W.seal(lake);
      // pine forest: a trunk and two stacked cones, clear of the corridor so a low dive never meets a tree
      const nP = Math.round(span / 1.6 * n), trunk = W.inst(DK.pine(P.soft), W.lam("#FFFFFF", { vertexColors:true }), nP);
      const tree = (x, y, z, h) => { const w = h * (.85 + r() * .3); W.put(trunk, x, y, z, w, h, w, r() * 6, W.pick(pines)); };
      for (let i = 0; i < nP; i++){ const z = W.zr(), dx = C.CW + 5 + Math.pow(r(), .7) * 85; tree(C.cx(z) + W.side() * dx, 0, z, 6 + r() * 8); }
      // rock pillars: tall, tapered and craggy; near ones line the course, far ones make the valley walls
      const nR = Math.round(span / 16), pilM = W.rockNormal(W.lam("#FFFFFF", { vertexColors:true }), 3, 9), pil = W.inst(DK.pillar(P.soft), pilM, nR), cap = W.inst(DK.cap(P.soft), W.lam("#FFFFFF", { vertexColors:true }), nR);
      for (let i = 0; i < nR; i++){ const z = W.z0 + (i + r()) * span / nR, near = r() < .5, rad = near ? 4 + r() * 4 : 8 + r() * 10;
        const x = C.cx(z) + W.side() * (C.CW + rad + (near ? 6 + r() * 14 : 30 + r() * 50)), h = near ? 30 + r() * 40 : 45 + r() * 45, col = W.pick(rocks);
        W.put(pil, x, h / 2, z, rad, h, rad, r() * 6, col); W.put(cap, x, h, z, rad * .95, rad * .5, rad * .95, r() * 6, col);
        const k = Math.round(2 + rad * .5); for (let j = 0; j < k && trunk.userData.k < nP - 1; j++){ const a = r() * 6.28, d = r() * rad * .7; tree(x + Math.cos(a) * d, h + rad * .2, z + Math.sin(a) * d, 3 + r() * 4); } }
      W.seal(pil); W.seal(cap); W.seal(trunk); W.cast(pil, cap);   // not the 700 pines: their shadows barely show from the air and would double the triangles
      if (window.CCS_KIT && window.CCS_KIT.contact) window.CCS_KIT.contact.groundContact(pilM, { height:7, strength:.45 });   // darker where the rock meets the ground
      // far ridges on both sides, soft blue with distance
      const nG = Math.ceil(span / 60) * 2, ridge = W.inst(DK.mountain(P.soft), W.lam("#FFFFFF", { vertexColors:true }), nG);
      for (let i = 0; i < nG; i++){ const z = W.z0 + (i >> 1) * 60 + r() * 30, s = i % 2 ? 1 : -1, rad = 40 + r() * 30; W.put(ridge, C.cx(z) + s * (130 + r() * 50), -rad * .1, z, rad, rad * (1 + r() * .5), rad * 1.3, r() * 6, "#FFFFFF"); }
      W.seal(ridge);
      // clouds: low misty ones drifting over the lake and between the pillars, and big billowy ones high up the sides
      const low = [], high = [], mistCols = [P.soft("#FFFFFF"), P.soft("#B9C9D6")], hiCols = [P.soft("#FFFBF2"), P.soft("#AFC0D2")];
      for (let i = 0, nM = Math.round(span / 34 * n); i < nM; i++){ const z = W.zr(); W.cloud(C.cx(z) + W.side() * (C.CW * .8 + r() * 60), 5 + r() * 8, z, 10 + r() * 8, low, mistCols, true); }
      for (let i = 0, nH = Math.round(span / 70 * n); i < nH; i++){ const z = W.zr(); W.cloud(C.cx(z) + W.side() * (C.CW + 30 + r() * 70), C.cy(z) + 18 + r() * 22, z, 16 + r() * 14, high, hiCols); }
      const mist = W.clouds(low, .62), cumulus = W.clouds(high, .95);
      const birds = W.tw(W.dense ? 60 : 25, () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 60, 25 + r() * 40, z, "#FFFFFF", .5 + r() * .4, .6]; });
      return { update(dt, t){ mist.update(t); cumulus.update(t); birds.update(t); lakeM.tick(t); } };
    },

    /* Snowy Peaks: an alpine valley. Big snow-capped mountains stand close on both sides (the course threads between
       them), a second range far behind fades blue with distance, pine forest climbs the lower slopes, and a glacier-blue
       lake winds under the course with boulders on its shores. Mountains are one draw each kind and never cast. */
    peaks(W){
      const { P, C, r } = W, n = W.dense ? 1 : .55, span = W.z1 - W.z0;
      const floor = new THREE.Mesh(W.B.add(DK.meadow(P.soft, 1400, span + 600, W.z0 - 300, ["#4E7B48", "#6F9A55", "#9C9585"])), W.lam("#FFFFFF", { flatShading:false, vertexColors:true })); floor.receiveShadow = true; W.group.add(floor);
      const nL = Math.ceil(span / 28), lakeM = W.water(P.soft("#3AA3B8"), 5), lake = W.inst(new THREE.CylinderGeometry(1, 1, .1, 24), lakeM, nL);
      for (let i = 0; i < nL; i++){ const z = W.z0 + i * 28 + r() * 6; W.put(lake, C.cx(z) + (r() * 2 - 1) * 8, .06, z, 15 + r() * 10, 1, 18 + r() * 8, r() * 6); }
      W.seal(lake);
      // the near range: big peaks close to the course on both sides, faceted rock with forest below and snow on top
      const mtnM = W.lam("#FFFFFF", { vertexColors:true }), nN = Math.ceil(span / 40) * 2, near = W.inst(DK.peak(P.soft), mtnM, nN);
      for (let i = 0; i < nN; i++){ const z = W.z0 + (i >> 1) * 40 + r() * 20, s = i % 2 ? 1 : -1, rad = 30 + r() * 22;
        W.put(near, C.cx(z) + s * (C.CW + rad * 1.3 + 22 + r() * 45), -2, z, rad, rad * (1.9 + r() * .8), rad * (.9 + r() * .3), r() * 6, W.pick(["#FFFFFF", "#F2EEE8", "#E8EDF2"])); }
      W.seal(near);
      // the far range: taller, paler and bluer with distance
      const nF = Math.ceil(span / 70) * 2, far = W.inst(DK.peak(P.soft), mtnM, nF);
      for (let i = 0; i < nF; i++){ const z = W.z0 + (i >> 1) * 70 + r() * 30, s = i % 2 ? 1 : -1, rad = 75 + r() * 55;
        W.put(far, C.cx(z) + s * (150 + r() * 70), -4, z, rad, rad * (1.7 + r() * .6), rad, r() * 6, P.soft("#DCE4EE")); }
      W.seal(far);
      // pine forest on the valley floor and the lower slopes, clear of the corridor
      const nP = Math.round(span / 2.2 * n), pines = W.inst(DK.pine(P.soft), W.lam("#FFFFFF", { vertexColors:true }), nP);
      for (let i = 0; i < nP; i++){ const z = W.zr(), dx = C.CW + 5 + Math.pow(r(), .8) * 85, h = 6 + r() * 9, w = h * (.8 + r() * .3); W.put(pines, C.cx(z) + W.side() * dx, 0, z, w, h, w, r() * 6, W.pick(["#FFFFFF", "#E6F0DE", "#DCE8D8"])); }
      W.seal(pines);
      // boulders on the lake shores
      const nB = Math.round(span / 9 * n), bould = W.inst(new THREE.DodecahedronGeometry(1, 1), W.rockNormal(W.lam(P.soft("#9AA0A8")), 2, 2), nB);
      for (let i = 0; i < nB; i++){ const z = W.zr(), s = 1 + r() * 2.6; W.put(bould, C.cx(z) + W.side() * (14 + r() * 26), s * .35, z, s * 1.2, s * .8, s, r() * 6, W.pick(["#FFFFFF", "#E9E4DC", "#D8DCE2"]), r(), r()); }
      W.seal(bould); W.cast(bould);
      // wisps of cloud caught on the peaks, and a little low mist over the lake
      const hi = [], low = [];
      for (let i = 0, nH = Math.round(span / 60 * n); i < nH; i++){ const z = W.zr(); W.cloud(C.cx(z) + W.side() * (C.CW + 60 + r() * 70), 52 + r() * 30, z, 16 + r() * 12, hi, [P.soft("#FFF6EA"), P.soft("#C8C2D6")]); }
      for (let i = 0, nM = Math.round(span / 50 * n); i < nM; i++){ const z = W.zr(); W.cloud(C.cx(z) + W.side() * (C.CW * .8 + r() * 40), 4 + r() * 6, z, 9 + r() * 7, low, [P.soft("#FFFFFF"), P.soft("#C7D2DC")], true); }
      const cap = W.clouds(hi, .9), mist = W.clouds(low, .5);
      const birds = W.tw(W.dense ? 50 : 22, () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 60, 28 + r() * 40, z, "#FFFFFF", .5 + r() * .4, .6]; });
      return { update(dt, t){ cap.update(t); mist.update(t); birds.update(t); lakeM.tick(t); } };
    },

    /* Pinwheel Fields: a flowery meadow with giant spinning pinwheels lining the course. */
    pinwheel(W){
      const { P, C, r } = W, th = P.th, n = W.dense ? 1 : .45;
      W.ground(P.plain ? th.ground : P.soft("#3E9F50"));
      const fl = W.inst(new THREE.IcosahedronGeometry(1, 0), W.lam("#FFFFFF"), 800 * n), tufts = W.inst(new THREE.ConeGeometry(1, 1, 4), W.lam(P.soft("#3E9E4F")), 400 * n);
      for (let i = 0; i < 800 * n; i++){ const z = W.zr(), s = .3 + r() * .3; W.put(fl, C.cx(z) + (r() * 2 - 1) * 75, s, z, s, s * .8, s, 0, W.pick([th.neon2, th.neon, "#FFFFFF", th.accent, th.wall])); }
      for (let i = 0; i < 400 * n; i++){ const z = W.zr(); W.put(tufts, C.cx(z) + (r() * 2 - 1) * 70, .6, z, .4, 1.2 + r(), .4, r() * 6); }
      W.seal(fl); W.seal(tufts);
      // one shared 4-blade pinwheel head (vertex colors, curled blades)
      const pos = [], cols = [], cc = new THREE.Color(), bc = [th.neon2, th.wall, th.neon, th.accent];
      for (let k = 0; k < 4; k++){ const a = k * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), R = (x, y, z) => [x * ca - y * sa, x * sa + y * ca, z];
        const O = R(0, 0, 0), T = R(0, 1, 0), S = R(.78, .86, -.4), M = R(.62, .14, -.08);
        pos.push(...O, ...T, ...S, ...O, ...S, ...M);
        cc.set(bc[k]); const c1 = [cc.r, cc.g, cc.b]; cc.lerp(new THREE.Color("#FFFFFF"), .35); const c2 = [cc.r, cc.g, cc.b];
        cols.push(...c1, ...c1, ...c1, ...c2, ...c2, ...c2); }
      const hg = W.B.add(new THREE.BufferGeometry()); hg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3)); hg.computeVertexNormals();
      const hm = W.lam("#FFFFFF", { vertexColors:true, side:THREE.DoubleSide });
      const heads = [], spots = [];
      const step = W.dense ? 44 : 70;
      for (let z = W.z0 + 20; z < W.z1; z += step){ [-1, 1].forEach((s) => spots.push({ x:C.cx(z) + s * (C.CW + 7.5), y:C.cy(z) + 1.5, z, R:5.5 })); }
      for (let z = W.z0; z < W.z1; z += step * 1.3){ const s = W.side(), R = 4 + r() * 5; spots.push({ x:C.cx(z) + s * (28 + r() * 40), y:R + 3 + r() * 10, z, R }); }
      const poles = W.inst(new THREE.CylinderGeometry(.3, .4, 1, 8), W.lam("#FFFFFF"), spots.length), hubs = W.inst(new THREE.SphereGeometry(1, 10, 8), W.lam(th.neon2), spots.length);
      spots.forEach((p) => { W.put(poles, p.x, p.y / 2, p.z + .7, 1, p.y, 1); W.put(hubs, p.x, p.y, p.z - .5, .55, .55, .55);
        const h = new THREE.Mesh(hg, hm); h.position.set(p.x, p.y, p.z - .3); h.scale.setScalar(p.R); h.userData.sp = (1.2 + r() * 1.2) * (P.F.calm ? .6 : 1) * (r() < .5 ? -1 : 1); h.rotation.z = r() * 6; W.group.add(h); heads.push(h); });
      W.seal(poles); W.seal(hubs);
      const pollen = W.tw(W.dense ? 200 : 80, () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 40, 1 + r() * 20, z, W.pick(["#FFFFFF", th.neon]), .4 + r() * .4, .7]; });
      return { update(dt, t){ heads.forEach((h) => { h.rotation.z += dt * h.userData.sp; }); pollen.update(t); } };
    },
  };
  function buildWorld(W){
    worldTools(W);
    const w = (WORLDS[W.world] || WORLDS.space)(W);
    // "starry" adds twinkles along the course in any world
    if (W.P.F.starry){ const { C, r } = W; const s = W.tw(W.dense ? 380 : 160, () => { const z = W.zr(); return [C.cx(z) + (r() * 2 - 1) * 45, C.cy(z) + (r() * 2 - 1) * 26, z, W.pick(["#FFFFFF", W.P.th.neon, W.P.th.neon2]), .6 + r() * .6, .9]; }); const u = w.update; w.update = (dt, t, cam, fx) => { u(dt, t, cam, fx); s.update(t); }; }
    return w;
  }

  /* ---------- floating words ("+25", "Combo x3!") as sprites that ride along above the plane ---------- */
  function popupLayer(scene, B){
    const cache = new Map(), pool = [];
    for (let i = 0; i < 10; i++){ const m = B.add(new THREE.SpriteMaterial({ transparent:true, depthTest:false, depthWrite:false, fog:false })), s = new THREE.Sprite(m); s.visible = false; s.renderOrder = 20; scene.add(s); pool.push({ s, m, life:0, dx:0, dy:0, rise:0, big:1 }); }
    function tex(text, color){
      const key = text + color; if (cache.has(key)) return cache.get(key);
      const t = canvasTex(B, 320, 96, (x) => { let fs = 54; x.font = fs + "px " + K.FONT; while (x.measureText(text).width > 296 && fs > 20){ fs -= 4; x.font = fs + "px " + K.FONT; }
        x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round"; x.lineWidth = fs * .24; x.strokeStyle = "rgba(10,6,30,.9)"; x.strokeText(text, 160, 50); x.fillStyle = color; x.fillText(text, 160, 50); });
      cache.set(key, t); return t;
    }
    return {
      add(text, color, dy, big){ const p = pool.find((q) => q.life <= 0) || pool.reduce((a, b) => a.life < b.life ? a : b);
        p.m.map = tex(text, color); p.m.needsUpdate = true; p.life = 1; p.dy = dy || 0; p.dx = (Math.random() - .5) * 1.4; p.rise = 0; p.big = big || 1; p.s.visible = true; },
      update(dt, anchor){ pool.forEach((p) => { if (p.life <= 0) return; p.life -= dt * .8; p.rise += dt * 2.4 * Math.max(.2, p.life); if (p.life <= 0){ p.s.visible = false; return; }
        const grow = p.big * (.8 + .2 * easeOut((1 - p.life) * 4));
        p.s.position.set(anchor.x + p.dx, anchor.y + 2.4 + p.dy + p.rise, anchor.z + 1.5); p.m.opacity = Math.min(1, p.life * 2.2); p.s.scale.set(3.4 * grow, 1.02 * grow, 1); }); },
      clear(){ pool.forEach((p) => { p.life = 0; p.s.visible = false; }); },
    };
  }

  /* =====================================================================================
     The game
     ===================================================================================== */
  AGM.games[TYPE] = {
    supports:{ startAt:true, big:true }, look:"new",
    run(c, canvas, hud, onEnd){
      // c.tour: a list of world ids; level n is flown in tour[(n - 1) % length] (c.world only names the first look then)
      const tour = Array.isArray(c.tour) && c.tour.length ? c.tour.slice() : null;
      const worldAt = (n) => tour ? tour[(n - 1) % tour.length] : c.world;   // n = 1-based level
      // c.noClock (the page's No clock pill): no countdown, no running out of time, no time bonus; finishing still counts
      const NOCLOCK = !!c.noClock;
      const paletteAt = (n) => tour ? palette(Object.assign({}, c, { world:worldAt(n) })) : palette(c);
      const worldTag = (n) => tour ? " · " + ((K.THEMES[worldAt(n)] || K.THEMES.space).name) : "";   // "Level 2 · Cotton Sky"
      const LEVELS = clamp(Math.round(+c.levels || 3), 1, tour ? Math.max(5, Math.min(6, tour.length)) : 5);
      let P = paletteAt(clamp(Math.round(+c.startAt || 0), 0, LEVELS - 1) + 1), skinWorld = P.world;
      const F = P.F, sm = K.speedMult(c) * (F.calm ? .85 : 1);
      const COUNT = clamp(Math.round(+c.count || 10), 5, 20), SIZE = clamp(+c.size || 1, .6, 1.5);
      const START = clamp(Math.round(+c.startAt || 0), 0, LEVELS - 1) + 1;   // c.startAt (0-based): the first level flown (1-based here)
      const BIG = c.big ? 1.4 : 1;                                           // c.big: 40% more hoops at the same spacing, so a 40% longer course
      const RISE = !!c.rise;                                                 // c.rise: the wild course and the throttle (Sky Hoops)
      const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
      const RB = bag(); let LB = bag(), SB = bag();   // run, level, and world skin (sky, lights, hoop colors, plane)
      const U = { uScale:{ value:500 } };

      /* renderer, scene, camera, lights */
      const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.useLegacyLights = true;   // r128's look on 0.160
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      const scene = new THREE.Scene(); scene.background = gradientTex(P.th, SB); scene.fog = new THREE.Fog(P.th.fog, 70, 250);
      const camera = new THREE.PerspectiveCamera(62, 1.6, .3, 600);
      let lights = addLights(scene, P);
      const geos = sharedGeos(RB); let MAT = hoopMats(P, SB);
      let plane = buildPlane(P, SB); plane.group.scale.setScalar(SIZE * .9); scene.add(plane.group);
      const sparks = emitter(700, true, RB, U), puffs = emitter(480, false, RB, U); scene.add(sparks.pts, puffs.pts);
      const pops = popupLayer(scene, RB), fader = makeFader(canvas);
      const colors = () => ({ hoop:new THREE.Color(P.hoop), next:new THREE.Color(P.next), white:new THREE.Color("#FFFFFF"), trail:new THREE.Color(P.world === "space" ? P.th.neon : "#FFFFFF"), cloud:new THREE.Color(P.cloud),
        magic:[P.th.neon, P.th.neon2, P.th.accent].map((h) => new THREE.Color(h)), gems:P.gems.map((g) => new THREE.Color(g.color)), leaf:["#6CC45A", "#B6D94C", "#E39B3D"].map((h) => new THREE.Color(P.soft(h))) });
      let COL = colors();

      /* picture quality (CCS 3D kit): Low / Medium / High from the kit's tiers, made for school computers. A device that
         looks small (4 GB of memory or 4 cores or fewer) starts on Low; the first moments of the "Ready?" countdown then
         measure it and pick Low or Medium (no extra wait). The governor drops a step when it lags and never rises by
         itself; a pick on the pause card's Picture row is remembered on this device. Low: pixel ratio 1, no live
         shadows, no glow finish, a shorter view and half the world dressing (from the next level). Later parts of the
         look register with onTier(fn) and are switched with the tier. ?perf=1 shows the frame counter. */
      const KIT = window.CCS_KIT || {}, SH_BOX = 60, SH_FAR = 220;
      if (KIT.shadows && KIT.shadows.useSoftShadows(THREE, { depthRange:SH_FAR - 1 })){
        /* the shadow box follows the plane: fade shadows out toward its edges so its border never shows */
        const c = THREE.ShaderChunk.shadowmap_pars_fragment, k = c.indexOf("return shadow;");
        if (k > 0) THREE.ShaderChunk.shadowmap_pars_fragment = c.slice(0, k) + "{ vec2 ccsE = abs( shadowCoord.xy * 2.0 - 1.0 ); shadow = mix( shadow, 1.0, smoothstep( 0.6, 0.97, max( ccsE.x, ccsE.y ) ) ); }\n\t\t" + c.slice(k);
      }
      const KQ = KIT.quality, tierHooks = [], QKEY = "ccs-hoops-quality", LOW_VIEW = .6, FAR = 600, FOG_FAR = 250;
      let savedQ = null; try { savedQ = JSON.parse(localStorage.getItem("ccs-hoops-quality") || "null"); } catch (e) { savedQ = null; }
      const nav = window.navigator || {}, weak = (nav.deviceMemory > 0 && nav.deviceMemory <= 4) || (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4);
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
        const view = t === "low" ? LOW_VIEW : 1;   // Low sees less far: fewer things drawn
        camera.far = FAR * view; camera.updateProjectionMatrix(); if (scene.fog) scene.fog.far = FOG_FAR * view;
        tierHooks.forEach((fn) => fn(t));
        if (perfBox) perfBox.tier = t;
      }
      function onTier(fn){ tierHooks.push(fn); if (tier) fn(tier); }
      if (KQ){
        const keep = savedQ && savedQ.picked && KQ.TIERS[savedQ.tier];
        setQuality(keep ? savedQ.tier : weak ? "low" : "medium");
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

      /* light and finish per world (CCS 3D kit): a warmer key light, a soft bounce from the ground, sun rays in the bright
         sky ahead, and a gentle glow and color grade. Every world stays at least as bright as before. The bounce and the
         grade are on every tier; the rays and the glow finish are Medium and High only. */
      const LOOKS = {
        peaks:{ time:"sunset", hemi:.5, amb:.05, sun:"#FFE6C0", sunI:.82, bounce:.26, rays:.5, rayCol:"#FFD9A0", ray:[.32, .24, .92] },
        valley:{ time:"day", hemi:.52, amb:.05, sun:"#FFF0D8", sunI:.78, bounce:.28, rays:.42, rayCol:"#FFE7B8", ray:[-.28, .3, .91] },
        space:{ time:"night", hemi:.6, amb:.2, sun:"#FFFFFF", sunI:.75, bounce:.18, rays:0, rayCol:"#FFFFFF", ray:[0, .3, .95] },
        sky:{ time:"day", hemi:.45, amb:.04, sun:"#FFF6E6", sunI:.72, bounce:.3, rays:.5, rayCol:"#FFF1C8", ray:[.3, .32, .9] },
        river:{ time:"day", hemi:.52, amb:.05, sun:"#FFF4E0", sunI:.78, bounce:.26, rays:.3, rayCol:"#FFF0C8", ray:[-.3, .28, .91] },
        hills:{ time:"day", hemi:.52, amb:.05, sun:"#FFF4E0", sunI:.78, bounce:.26, rays:.32, rayCol:"#FFF0C8", ray:[.25, .3, .92] },
        treehouse:{ time:"sunset", hemi:.52, amb:.06, sun:"#FFE2B8", sunI:.8, bounce:.3, rays:.45, rayCol:"#FFD49A", ray:[-.3, .22, .93] },
      };
      const KS = KIT.sky, KP = KIT.post, sunDir = new THREE.Vector3();
      const worldLook = () => LOOKS[P.world] || LOOKS.valley;
      const bounceL = new THREE.DirectionalLight("#FFFFFF", 0); scene.add(bounceL); scene.add(bounceL.target);
      const rays = KS ? KS.sunRays(THREE, { canvas:KS.sunRaysCanvas(document, 512, 7), distance:520, size:420 }) : null;
      if (rays){ rays.sprite.material.map.colorSpace = "";   /* this engine keeps r128 colors: no sRGB decode */ rays.sprite.material.fog = false; scene.add(rays.sprite); RB.add(rays.sprite.material.map); RB.add(rays.sprite.material); }
      const post = KP ? KP.makePost(THREE, renderer, { samples:renderer.getContextAttributes() && renderer.getContextAttributes().antialias ? 4 : 0, linear:true }) : null;
      let raysOn = true, shadowsOn = false;
      function kitLight(){
        const L = worldLook(), sun = lights[1], d = sun.position.clone().sub(sun.target.position).normalize();
        /* contrast (owner, 2026-12-30: "too bright, not enough contrast"): the old lights added up to almost twice full
           brightness, so anything facing up clipped to white. Less soft fill, the sun doing the work: lit sides stay
           bright, shaded sides go darker, colors stop clipping. */
        lights[0].intensity = L.hemi; lights[2].intensity = L.amb;
        sun.color.set(P.soft ? P.soft(L.sun) : L.sun); sun.intensity = L.sunI;
        if (KS){ const b = KS.bounceDir([d.x, d.y, d.z]); bounceL.position.set(b[0] * 50, b[1] * 50, b[2] * 50); }   // from below the horizon, on the side away from the sun
        bounceL.color.set(P.th.ground); bounceL.intensity = L.bounce;
        if (rays) rays.set(raysOn ? L.rays : 0, L.rayCol);
        /* sun shadows (Medium and High): a small box of shadow that follows the plane, so the map stays sharp */
        sun.castShadow = shadowsOn; scene.add(sun.target);
        sun.shadow.camera.left = sun.shadow.camera.bottom = -SH_BOX; sun.shadow.camera.right = sun.shadow.camera.top = SH_BOX;
        sun.shadow.camera.near = 1; sun.shadow.camera.far = SH_FAR; sun.shadow.camera.updateProjectionMatrix();
        sun.shadow.bias = -.0006; sun.shadow.normalBias = .04; sun.shadow.radius = tier === "high" ? 5 : 3;
        if (tier && KQ && KQ.TIERS[tier].shadowSize) sun.shadow.mapSize.set(KQ.TIERS[tier].shadowSize, KQ.TIERS[tier].shadowSize);
        plane.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      }
      kitLight();
      onTier((t) => { /* shadows */
        shadowsOn = !!(KQ && KQ.TIERS[t].shadows);
        renderer.shadowMap.enabled = shadowsOn;   // the default filter type (PCF) is the one the soft filter replaces
        const sz = KQ ? KQ.TIERS[t].shadowSize : 0, sun = lights[1];
        if (sun.shadow.map && sz && sun.shadow.mapSize.x !== sz){ sun.shadow.map.dispose(); sun.shadow.map = null; }
        kitLight();   // casts, map size and blur for this tier
      /* shadows */ });
      onTier((t) => { /* light */ raysOn = t !== "low"; if (rays) rays.set(t === "low" ? 0 : worldLook().rays, worldLook().rayCol); /* light */ });
      function draw(){
        if (rays && raysOn){ const L = worldLook(); rays.place(camera.position, L.ray); }
        if (shadowsOn){ const sun = lights[1], d = sunDir.copy(sun.position).sub(sun.target.position).normalize(); sun.target.position.copy(plane.group.position); sun.target.position.z += SH_BOX * .35; sun.position.copy(sun.target.position).addScaledVector(d, SH_FAR * .5); }   // the box sits a little ahead of the plane, where the player looks
        if (post) post.render(scene, camera, worldLook().time, tier || "low"); else renderer.render(scene, camera);
      }
      /** World tour: re-dresses the run for level n's world (sky, fog, lights, hoop colors, the plane); buildLevel builds the rest. */
      function reskin(n){
        P = paletteAt(n); skinWorld = P.world;
        lights.forEach((l) => { scene.remove(l); if (l.target) scene.remove(l.target); if (l.dispose) l.dispose(); });   // dispose frees the old sun's shadow map
        const old = plane; scene.remove(old.group); SB.free(); SB = bag();
        scene.background = gradientTex(P.th, SB); scene.fog.color.set(P.th.fog); lights = addLights(scene, P); kitLight();
        MAT = hoopMats(P, SB); COL = colors();
        plane = buildPlane(P, SB); plane.group.position.copy(old.group.position); plane.group.rotation.copy(old.group.rotation); plane.group.scale.copy(old.group.scale); plane.prop.rotation.z = old.prop.rotation.z; scene.add(plane.group);
      }
      const fxApi = { leaf(x, y, z){ puffs.emit(x, y, z, (Math.random() - .5) * 2, -2.2, -1, COL.leaf[Math.floor(Math.random() * 3)], .35, 2.6, .9, 0); } };

      /* in-canvas HUD layer (combo meter, power-up timers, progress to the finish); removed on stop */
      const ov = document.createElement("canvas"); ov.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1";
      hud.root.appendChild(ov); const ovFit = K.fitCanvas(ov), octx = ov.getContext("2d");
      /* c.rise: the on-screen throttle, right side: hold + to speed up, hold - to slow down (for mouse and touch) */
      let thrBox = null;
      if (c.rise){
        thrBox = document.createElement("div"); thrBox.setAttribute("role", "group"); thrBox.setAttribute("aria-label", "Speed");
        thrBox.style.cssText = "--u:1;position:absolute;right:calc(26px * var(--u));bottom:calc(26px * var(--u));width:calc(166px * var(--u));z-index:2;display:flex;flex-direction:row-reverse;justify-content:space-between";   // a row under the speed dial
        const mk = (label, aria, key) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.setAttribute("aria-label", aria);
          b.style.cssText = "width:calc(70px * var(--u));height:calc(40px * var(--u));border-radius:999px;border:2px solid rgba(255,255,255,.35);background:linear-gradient(180deg,#1C8AD0,#1273B0);box-shadow:0 4px 0 #0A4A75;color:#fff;font:400 calc(22px * var(--u))/1 'Bungee','Plus Jakarta Sans',sans-serif;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none";
          const on = (e) => { e.preventDefault(); e.stopPropagation(); thr[key] = true; try { b.setPointerCapture(e.pointerId); } catch(err){} };
          const off = () => { thr[key] = false; };
          b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", off);
          b.addEventListener("keydown", (e) => { if (e.key === "Enter"){ thr[key] = true; e.preventDefault(); } }); b.addEventListener("keyup", (e) => { if (e.key === "Enter") thr[key] = false; });
          b.addEventListener("contextmenu", (e) => e.preventDefault());
          return b; };
        thrBox.append(mk("+", "Faster", "up"), mk("\u2212", "Slower", "dn"));
        hud.root.appendChild(thrBox);
      }

      /* game state (st is exposed for the test bench: st.z / st.time can be set to jump ahead) */
      const st = { paused:false, level:1, levels:LEVELS, score:0, shown:0, time:45, limit:45, z:0, finishZ:1, state:"intro", chain:0, mult:1, hoopsHit:0, stars:0, speedK:1, slow:0, wobble:0, squash:0, ended:false, power:{} };
      Object.defineProperty(st, "course", { get:() => L });   // for the test bench only (hoops, clouds, gems of this level)
      const off = { x:0, y:0 }, lat = { x:0, y:0 }, ptr = { on:false, down:false, x:0, y:0 };
      Object.defineProperty(st, "steer", { get:() => ({ off, ptr }) });
      let L = null, dead = false, raf = 0, last = performance.now(), t = 0, introT = 0, wait = 0, waitFn = null, shake = 0, hudA = "", hudB = "", endT = 0, trailT = 0, windT = 0, finaleShown = false;
      const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), camPos = new THREE.Vector3(), look = new THREE.Vector3(), ppos = new THREE.Vector3();

      /* ----- build one level: course, world props, hoops, gems, clouds, power-ups, finish arch ----- */
      function buildLevel(n){
        if (L){ scene.remove(L.group); LB.free(); LB = bag(); }
        if (tour && (K.THEMES[worldAt(n)] ? worldAt(n) : "space") !== skinWorld) reskin(n);
        const r = rng(1000 + n * 7919 + Math.floor(Math.random() * 1e6)), finale = n === LEVELS;
        const hoopsN = clamp(Math.round(COUNT * (1 + .25 * (n - 1)) * BIG), 5, Math.round(30 * BIG)), SP = 55, LEAD = 70;
        const lastHoopZ = LEAD + (hoopsN - 1) * SP, finishZ = lastHoopZ + 75 + (finale ? 130 : 0);
        const C = makeCourse(P.world, r, RISE ? Math.min(1, .6 + .08 * (n - 1)) : 0), group = new THREE.Group(); scene.add(group);
        const world = buildWorld({ world:P.world, P, B:LB, group, C, r, U, dense:!P.plain && tier !== "low", z0:-140, z1:finishZ + 340 });   // Low: half the dressing
        const CW = C.CW, CH = C.CH;
        // hoops: a reachable zig-zag; from level 2 some slide side to side or up and down
        const hoops = [], movFrac = [0, 0, .3, .45, .55, .65, .7][n] || .7; let px = 0, py = 0;
        for (let i = 0; i < hoopsN; i++){
          const moving = r() < movFrac, amp = moving ? 2 + r() * 1.5 : 0, axis = r() < .62 ? 0 : 1;
          const lx = CW - 1.2 - (axis === 0 ? amp : 0), ly = CH * .7 - (axis === 1 ? Math.min(amp, 1.5) : 0);
          let ox = clamp(px + (r() * 2 - 1) * 6.5, -lx, lx), oy = clamp(py + (r() * 2 - 1) * 3, -ly, ly);
          // c.rise: climb or dive to each hoop (mostly the other way from the last one), and tilt it; tilts grow a little each level
          let ry = 0, rx = 0;
          if (RISE){
            const dir = py > ly * .4 ? -1 : py < -ly * .4 ? 1 : (r() < .5 ? -1 : 1);
            oy = clamp(py + dir * (3.5 + r() * 6), -ly, ly);
            ox = clamp(px + (r() * 2 - 1) * 11, -lx, lx);
            const tmax = Math.min(.52, .3 + .045 * (n - 1));   // about 17 degrees on level 1, up to 30
            ry = (i % 2 ? -1 : 1) * tmax * (.45 + r() * .55); rx = (r() * 2 - 1) * tmax * .75;
          }
          if (i === 0){ ox *= .35; oy *= .35; ry *= .4; rx *= .4; }
          const g = new THREE.Group(), torus = new THREE.Mesh(geos.torus, MAT.hoop), disc = new THREE.Mesh(geos.disc, MAT.disc); g.add(torus, disc); group.add(g);
          hoops.push({ g, torus, disc, z:LEAD + i * SP, ox, oy, amp, axis, ry, rx, ph:r() * 6.28, spd:(.7 + r() * .45) * (F.calm ? .6 : 1), state:0, t:0, wx:0, wy:0 });
          px = ox; py = oy;
        }
        // gems along each gap (a guide line of blue, greens off to the side), clouds in some gaps with a gold star beside them
        const ends = [{ z:16, ox:0, oy:0 }].concat(hoops.map((h) => ({ z:h.z, ox:h.ox, oy:h.oy }))).concat([{ z:lastHoopZ + 60, ox:0, oy:0 }]);
        const gaps = ends.length - 1, gemL = [], cloudL = [], powL = [];
        const nClouds = clamp(3 + 2 * (n - 1) + Math.floor(Math.max(0, hoopsN - 10) / 4), 2, gaps - 2);
        const order = shuffle(Array.from({ length:gaps - 2 }, (_, k) => k + 1), r);   // never the lead-in or the final stretch
        const cloudGaps = new Set(order.slice(0, nClouds));
        const powCount = clamp(1 + n, 2, 5), powGaps = new Set(order.slice(nClouds, nClouds + powCount).filter((k) => k < gaps));
        const kinds = shuffle(POWER_KEYS.slice(), r);
        const W = (z, ox, oy) => { C.at(z, ox, oy, v1); return { x:v1.x, y:v1.y, z }; };
        for (let k = 0; k < gaps; k++){
          const A = ends[k], Bn = ends[k + 1], at = (u) => ({ z:lerp(A.z, Bn.z, u), ox:lerp(A.ox, Bn.ox, u), oy:lerp(A.oy, Bn.oy, u) });
          const myClouds = [];
          if (cloudGaps.has(k)){
            const m = at(.5 + (r() - .5) * .15), cr = 2.6 + r() * .6 + n * .1, drift = n >= 3 && r() < .5 ? 1.4 + r() : 0;
            if (n >= 3 && r() < .35){   // a cloud gate: two clouds with a gap to thread (gems in the middle)
              [-1, 1].forEach((s) => myClouds.push({ z:m.z, ox:clamp(m.ox + s * 5.2, -CW + 1, CW - 1), oy:m.oy, r:cr * .9, amp:0, ph:r() * 6, gate:true }));
            } else {
              const side = r() < .5 ? -1 : 1;
              myClouds.push({ z:m.z, ox:clamp(m.ox + side * (1.2 + r() * 1.8), -CW + 1.5, CW - 1.5), oy:clamp(m.oy + (r() * 2 - 1) * 1.2, -CH + 1, CH - 1), r:cr, amp:drift, ph:r() * 6 });
              gemL.push(Object.assign(W(m.z + 5, clamp(m.ox - side * 5.2, -CW + .8, CW - .8), m.oy), { type:2 }));
            }
            myClouds.forEach((cl) => cloudL.push(Object.assign(W(cl.z, cl.ox, cl.oy), cl)));
          }
          [.3, .42, .54, .66].forEach((u) => { const q = at(u); if (myClouds.some((cl) => !cl.gate && Math.hypot(q.ox - cl.ox, q.oy - cl.oy, (q.z - cl.z) * .5) < cl.r + 2.2)) return; gemL.push(Object.assign(W(q.z, q.ox, q.oy), { type:0 })); });
          if (!myClouds.length && r() < .6){ const q = at(.48); gemL.push(Object.assign(W(q.z, clamp(q.ox + (r() < .5 ? -1 : 1) * (3 + r() * 2), -CW + .8, CW - .8), clamp(q.oy + (r() * 2 - 1) * 2, -CH + .6, CH - .6)), { type:1 })); }
          if (powGaps.has(k) && !myClouds.length){ const q = at(.78); powL.push(Object.assign(W(q.z, clamp(q.ox + (r() * 2 - 1) * 3, -CW + 1, CW - 1), q.oy), { type:kinds[powL.length % kinds.length] })); }
        }
        // the finale: a "Star shower" spiral of gold and green gems before the last finish arch
        let showerZ = Infinity;
        if (finale){ showerZ = lastHoopZ + 30; for (let k = 0; k < 30; k++){ const z = showerZ + 10 + k * 5, a = k * .55; gemL.push(Object.assign(W(z, Math.cos(a) * 4, Math.sin(a) * 2.4), { type:k % 3 === 2 ? 1 : 2 })); } }
        const gems = makeGems(P, LB, U, geos, gemL); group.add(gems.group);
        const clouds = makeClouds(P, LB, geos, cloudL); group.add(clouds.mesh);
        const pows = powL.map((p) => { const g = makePowerOrb(P, LB, geos, p.type); g.position.set(p.x, p.y, p.z); group.add(g); return Object.assign(p, { g, alive:true, t:0, ph:r() * 6 }); });
        const finish = buildFinish(P, LB, group, C, finishZ);
        // time: 45 s for a 10-hoop level 1 at medium speed, scaled by course length; a little tighter each level
        const V = 21 * sm * (1 + .07 * (n - 1)), ref = LEAD + 9 * SP + 75, flight = finishZ / V;
        let limit = c.seconds ? +c.seconds : 45 * (finishZ / ref) / sm * (1 - .07 * (n - 1));
        limit = Math.max(Math.round(limit), Math.ceil(flight * 1.2) + 4);
        L = { group, world, C, hoops, gems, clouds, pows, finish, V, finishZ, hoopsN, showerZ, finale };
        Object.assign(st, { z:0, finishZ, time:limit, limit, chain:0, mult:1, hoopsHit:0, speedK:0, slow:0, wobble:0, squash:0, power:{} });
        off.x = off.y = lat.x = lat.y = 0; ptr.x = ptr.y = 0; finaleShown = false;
        sparks.clear(); puffs.clear(); pops.clear(); setNext();
      }

      /* ----- controls: keys steer with eased velocity; the pointer pulls the plane toward its spot on screen ----- */
      const keys = K.keys(canvas);
      function setPtr(e){ const rc = canvas.getBoundingClientRect(), C = L.C;
        ptr.x = clamp(((e.clientX - rc.left) / rc.width - .5) * 2.3, -1, 1) * C.CW; ptr.y = clamp(-((e.clientY - rc.top) / rc.height - .56) * 2.5, -1, 1) * C.CH; ptr.on = true; }
      const onDown = (e) => { canvas.focus({ preventScroll:true }); ptr.down = true; try { canvas.setPointerCapture(e.pointerId); } catch(err){} setPtr(e); e.preventDefault(); };
      const onMove = (e) => { if (e.pointerType === "mouse" || ptr.down) setPtr(e); };
      const onUp = () => { ptr.down = false; };
      canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp);
      function steer(dt){
        const C = L.C, kx = keys.ax ? keys.ax : (keys.r ? 1 : 0) - (keys.l ? 1 : 0), ky = keys.ay ? -keys.ay : (keys.u ? 1 : 0) - (keys.d ? 1 : 0);   /* a controller's stick: how far it is pushed */
        if (kx || ky) ptr.on = false;
        const LAT = 15 * Math.max(.85, sm); let tx, ty, rate;
        if (ptr.on){ tx = clamp((ptr.x - off.x) * 3.4, -LAT * 1.3, LAT * 1.3); ty = clamp((ptr.y - off.y) * 3.4, -LAT, LAT); rate = 9; }
        else { tx = kx * LAT; ty = ky * LAT * .8; rate = kx || ky ? 7 : 5; }
        lat.x = damp(lat.x, tx, rate, dt); lat.y = damp(lat.y, ty, rate, dt);
        const wind = F.wind ? Math.sin(t * .3 + 1) * 2.6 : 0;   // "wind": a gentle sideways drift to correct
        off.x += (lat.x + wind) * dt; off.y += lat.y * dt;
        if (off.x > C.CW){ off.x = C.CW; lat.x = Math.min(lat.x, 0); } if (off.x < -C.CW){ off.x = -C.CW; lat.x = Math.max(lat.x, 0); }
        if (off.y > C.CH){ off.y = C.CH; lat.y = Math.min(lat.y, 0); } if (off.y < -C.CH){ off.y = -C.CH; lat.y = Math.max(lat.y, 0); }
      }

      /* ----- c.rise: the throttle. It stays where the player leaves it, from 0.6 (slow) to 1.8 (very fast); 1 is cruise.
         Faster: Space, E, a controller's right trigger or the + button. Slower: Shift, Q, the left trigger or the - button. */
      const thr = { v:1, up:false, dn:false, kUp:false, kDn:false };
      const THR_MIN = .6, THR_MAX = 1.8;
      const thrKey = (on) => (e) => { if (!RISE || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key;
        if (k === "e" || k === "E") thr.kUp = on; else if (k === "q" || k === "Q" || k === "Shift") thr.kDn = on; else return; if (on) e.preventDefault(); };
      const thrDown = thrKey(true), thrUp = thrKey(false), thrBlur = () => { thr.kUp = thr.kDn = thr.up = thr.dn = false; };
      if (RISE){ addEventListener("keydown", thrDown); addEventListener("keyup", thrUp); addEventListener("blur", thrBlur); }
      function throttle(dt){
        if (!RISE) return;
        const up = thr.up || thr.kUp || keys.act || keys.rt > .3, dn = thr.dn || thr.kDn || keys.lt > .3;
        if (up && !dn) thr.v = Math.min(THR_MAX, thr.v + .8 * dt); else if (dn && !up) thr.v = Math.max(THR_MIN, thr.v - .8 * dt);
      }

      /* ----- scoring helpers: multiplier from the hoop chain, power-ups ----- */
      const active = (k) => (st.power[k] || 0) > 0;
      const pts = (base) => base * st.mult * (active("double") ? 2 : 1);
      function addChain(){ st.chain++; const m = Math.min(4, 1 + Math.floor(st.chain / 2)); if (m > st.mult){ st.mult = m; pops.add("Combo x" + m + "!", P.th.neon2, 1.1, 1.15); burst(ppos, COL.magic, 26, 6); } }
      function breakChain(){ st.chain = 0; st.mult = 1; }
      function burst(p, cols, n, power){ const V = L.V * st.speedK * .8; for (let i = 0; i < n; i++){ const a = Math.random() * 6.28, b = Math.random() * 6.28, s = (2 + Math.random() * 5) * (power || 4) / 4; sparks.emit(p.x, p.y, p.z, Math.cos(a) * Math.cos(b) * s, Math.sin(b) * s, V + Math.sin(a) * s, cols[i % cols.length], .32, .7 + Math.random() * .4, 1); } }
      function setNext(){ let found = false; L.hoops.forEach((h) => { if (h.state !== 0) return; const isNext = !found; found = true; h.torus.material = isNext ? MAT.next : MAT.hoop; h.disc.material = isNext ? MAT.discNext : MAT.disc; }); }

      /* ----- per-frame collision checks ----- */
      function checkHoops(prevZ){
        let changed = false;
        L.hoops.forEach((h) => {
          if (h.state !== 0 || !(prevZ < h.z && st.z >= h.z)) return;
          const d = Math.hypot((ppos.x - h.wx) / Math.cos(h.ry || 0), (ppos.y - h.wy) / Math.cos(h.rx || 0)); changed = true;   // a tilted hoop is narrower that way
          if (d < 3.6){
            h.state = 1; h.t = 0; h.torus.material = MAT.done; st.hoopsHit++; addChain();
            let p = pts(25); const perfect = d < 1.3; if (perfect) p += pts(10);
            st.score += p; st.time += .5; pops.add("+" + p, P.hoop);
            if (perfect) pops.add("Perfect!", "#FFFFFF", .8);
            for (let i = 0; i < 30; i++){ const a = i / 30 * 6.28; sparks.emit(h.wx + Math.cos(a) * 3.4, h.wy + Math.sin(a) * 3.4, h.z, Math.cos(a) * 3, Math.sin(a) * 3, L.V * st.speedK * .85, i % 2 ? COL.hoop : COL.next, .34, .8, 1); }
          } else { h.state = 2; h.torus.material = MAT.miss; h.disc.visible = false; breakChain(); }
        });
        if (changed) setNext();
      }
      function checkGems(){
        const R = 2 + SIZE * .8, R2 = R * R;
        L.gems.list.forEach((g) => { if (!g.alive) return; const dz = g.wz - st.z; if (dz > 4 || dz < -4) return; const dx = g.wx - ppos.x, dy = g.wy - ppos.y;
          if (dx * dx + dy * dy + dz * dz < R2){ g.alive = false; g.t = 0; const p = pts(P.gems[g.type].v); st.score += p; st.squash = 1; pops.add("+" + p, P.gems[g.type].color); burst(v1.set(g.wx, g.wy, g.wz), [COL.gems[g.type], COL.white], g.type === 2 ? 24 : 14); } });
      }
      function checkClouds(prevZ){
        L.clouds.list.forEach((cl) => {
          if (cl.hit) return; const dz = cl.z - st.z, hitR = cl.r * .78 + .55 * SIZE, dx = cl.wx - ppos.x, dy = cl.wy - ppos.y, dxy = Math.hypot(dx, dy);
          if (Math.abs(dz) < hitR && dx * dx + dy * dy + dz * dz < hitR * hitR){
            cl.hit = true; cl.pulse = 1;
            if (active("shield")){ st.power.shield = 0; pops.add("Blocked!", P.power("shield"), .4); burst(ppos, [new THREE.Color(P.power("shield")), COL.white], 30, 6); return; }
            st.slow = 1.5; if (!NOCLOCK) st.time = Math.max(0, st.time - 3); st.wobble = 1; shake = reduce ? 0 : .6; breakChain();
            pops.add(NOCLOCK ? "Slow!" : "-3s", P.soft("#C9A6FF"));
            for (let i = 0; i < 22; i++){ const a = Math.random() * 6.28; puffs.emit(ppos.x + Math.cos(a) * 1.5, ppos.y + Math.sin(a) * 1.5, ppos.z, Math.cos(a) * 3, Math.sin(a) * 3, L.V * .5, COL.cloud, .9, 1.1, .6, 1.5); }
          } else if (!cl.near && prevZ < cl.z && st.z >= cl.z && dxy < hitR + 1.8){   // a close call earns a little bonus
            cl.near = true; const p = pts(15); st.score += p; pops.add("Near miss! +" + p, P.th.neon, .6);
          }
        });
      }
      function checkPowers(){
        L.pows.forEach((p) => { if (!p.alive) return; const dx = p.x - ppos.x, dy = p.g.position.y - ppos.y, dz = p.z - st.z;
          if (dx * dx + dy * dy + dz * dz < Math.pow(2.6 + SIZE * .8, 2)){ p.alive = false; p.t = 0; st.power[p.type] = POWER[p.type].secs; st.squash = 1;
            pops.add(POWER[p.type].label + "!", P.power(p.type), .6, 1.1); burst(ppos, [new THREE.Color(P.power(p.type)), COL.white], 30, 6); } });
      }

      /* ----- level flow ----- */
      function go(){ if (dead || st.state !== "intro") return; st.state = "fly"; }
      function finishLevel(){
        st.state = "done";
        const ratio = st.hoopsHit / L.hoopsN, stars = ratio >= .9 ? 3 : ratio >= .6 ? 2 : 1, bonus = (NOCLOCK ? 0 : Math.ceil(st.time) * 2 * st.level) + stars * 25;
        st.stars += stars; st.score += bonus;
        K.banner(hud.root, "Finish!", "★".repeat(stars) + "☆".repeat(3 - stars) + "  " + st.hoopsHit + "/" + L.hoopsN + " hoops · bonus +" + bonus, 1500);
        K.say(hud, "Level " + st.level + " done. " + stars + " of 3 stars, " + st.hoopsHit + " of " + L.hoopsN + " hoops, " + st.score + " points.");
        const f = L.finish; for (let i = 0; i < 70; i++){ const a = Math.random() * 6.28; sparks.emit(f.x + (Math.random() * 2 - 1) * f.half, f.top, L.finishZ + 4, Math.cos(a) * 4, -1 - Math.random() * 4, L.V * .7, COL.magic[i % 3], .4, 1.4, 1); }
        wait = 2; waitFn = () => { if (st.level >= LEVELS) win(); else nextLevel(); };
      }
      const SUBS = ["", "", "Some hoops slide now. Watch them!", "Cloud gates! Fly through the gap.", "A longer flight. Grab power-ups!", "More sliding hoops. Stay sharp!"];   // the last level always gets the star shower line
      const levelSub = () => st.level === LEVELS ? "Last level: a star shower waits at the end!" : SUBS[st.level] || SUBS[5];
      function nextLevel(){
        st.level++;
        if (tour && (K.THEMES[worldAt(st.level)] ? worldAt(st.level) : "space") !== skinWorld){ draw(); fader.grab(); }   // a new world: fade from a still of the old one
        buildLevel(st.level); st.state = "intro"; introT = 0;
        K.banner(hud.root, "Level " + st.level + worldTag(st.level), levelSub(), 1500);
        wait = 1.6; waitFn = go;
      }
      function endGame(won, text){ if (st.ended) return; st.ended = true; endT = 0; onEnd({ won, text, level:st.level - 1 }); }
      function win(){
        st.state = "won"; const b = K.best(TYPE, st.score);
        // started part-way (c.startAt)? name the levels actually flown
        const cleared = START > 1 ? (START === LEVELS ? "You cleared level " + LEVELS : "You cleared levels " + START + " to " + LEVELS) : LEVELS > 1 ? "You cleared all " + LEVELS + " levels" : "You cleared the level";
        endGame(true, cleared + " with " + st.score + " points and " + st.stars + " star" + (st.stars === 1 ? "" : "s") + "!" + (b.isNew ? " New best!" : ""));
      }
      function lose(){
        st.state = "over"; st.time = 0; const b = K.best(TYPE, st.score);
        endGame(false, "So close! You reached level " + st.level + " with " + st.score + " points. Dodge the purple clouds to save time." + (b.isNew ? " New best!" : ""));
      }

      /* ----- one simulation step ----- */
      function update(dt){
        t += dt;
        const C = L.C, flying = st.state === "fly" || st.state === "done";
        introT += dt;
        if (flying) steer(dt);
        if (st.state === "fly") throttle(dt);
        if (st.state === "fly"){ st.slow = Math.max(0, st.slow - dt); POWER_KEYS.forEach((k) => { if (st.power[k] > 0) st.power[k] = Math.max(0, st.power[k] - dt); }); }
        const target = st.state === "intro" ? 0 : st.state === "over" || st.state === "won" ? .12 : st.slow > 0 ? .45 : active("turbo") || (L.finale && st.z > L.showerZ) ? 1.55 * thr.v : thr.v;
        st.speedK = damp(st.speedK, target, st.slow > 0 ? 6 : 2, dt);
        const prevZ = st.z; st.z += L.V * st.speedK * dt;
        // moving things first, so the checks see where they are now
        L.hoops.forEach((h) => { const s = Math.sin(t * h.spd + h.ph); C.at(h.z, h.ox + (h.axis === 0 ? h.amp * s : 0), h.oy + (h.axis === 1 ? Math.min(h.amp, 1.5) * s : 0), v1);
          h.g.position.copy(v1); h.wx = v1.x; h.wy = v1.y; h.g.rotation.set((h.rx || 0) - C.pitch(h.z), C.yaw(h.z) + (h.ry || 0), 0);
          // a passed hoop shrinks away into its sparkle ring; a missed one fades out before the camera reaches it
          if (h.state === 1){ h.t += dt; h.g.scale.setScalar(Math.max(.01, 1 - easeOut(h.t / .35))); if (h.t > .35) h.g.visible = false; }
          else if (h.state === 2 && st.z > h.z + 5) h.g.visible = false; });
        C.at(st.z, off.x, off.y, ppos);
        L.gems.update(t, dt, active("magnet") ? ppos : null);
        L.clouds.update(t, dt);
        L.pows.forEach((p) => { if (p.alive){ p.g.position.y = p.y + Math.sin(t * 2 + p.ph) * .35; p.g.rotation.y = t * 1.5; p.g.children[0].scale.setScalar(1.35 * (1 + .06 * Math.sin(t * 4 + p.ph))); }
          else if (p.g.visible){ p.t += dt; p.g.scale.setScalar(Math.max(0, 1 - p.t * 5)); if (p.t > .2) p.g.visible = false; } });
        if (st.state === "fly"){
          if (!NOCLOCK) st.time -= dt;
          checkHoops(prevZ); checkGems(); checkClouds(prevZ); checkPowers();
          if (L.finale && !finaleShown && st.z > L.showerZ){ finaleShown = true; K.banner(hud.root, "Star shower!", "Grab all the stars!", 1400); }
          if (st.z >= st.finishZ) finishLevel();
          else if (!NOCLOCK && st.time <= 0) lose();
        } else if (st.state === "done") checkGems();
        st.wobble = Math.max(0, st.wobble - dt * .8); st.squash = Math.max(0, st.squash - dt * 4); shake = Math.max(0, shake - dt * 1.5);
        if (wait > 0){ wait -= dt; if (wait <= 0 && waitFn){ const f = waitFn; waitFn = null; f(); } }
        if (st.ended) endT += dt;
        placePlane(dt); placeCamera(dt); trails(dt);
        L.world.update(dt, t, camera, fxApi);
        sparks.update(dt); puffs.update(dt); pops.update(dt, plane.group.position);
        st.shown = st.shown < st.score ? Math.min(st.score, Math.ceil(damp(st.shown, st.score, 6, dt)) + 1) : st.score;   // score rolls up
      }

      /* ----- the plane: follow the course, bank into turns, wobble after a cloud, squash on a catch ----- */
      function placePlane(dt){
        const C = L.C, z = st.z, bob = st.state === "intro" || st.state === "over" || st.state === "won" ? Math.sin(t * 2.2) * .25 : 0;
        plane.group.position.set(ppos.x, ppos.y + bob, z);
        const V = L.V * Math.max(.3, st.speedK), dwx = (C.cx(z + 1) - C.cx(z - 1)) / 2 - lat.x / V, dwy = (C.cy(z + 1) - C.cy(z - 1)) / 2 + lat.y / V;
        plane.group.rotation.set(-Math.atan(dwy) * .8, Math.atan(dwx) * .8, clamp(lat.x * .055 - (C.bend ? C.bend(z) * 34 : 0), -.85, .85) + st.wobble * Math.sin(t * 14) * .4);
        const sq = Math.sin(st.squash * Math.PI) * .12, s = SIZE * .9;
        plane.group.scale.set(s * (1 + sq), s * (1 - sq * .6), s * (1 - sq));
        plane.prop.rotation.z += dt * (st.state === "intro" ? 12 : 24) * Math.max(.4, st.speedK);
        plane.shield.visible = active("shield"); if (plane.shield.visible) plane.shield.scale.setScalar(1 + .04 * Math.sin(t * 3));
        plane.group.updateMatrixWorld();
      }
      /* ----- chase camera: behind and above, eased; swings in from the front during "Ready?" ----- */
      function placeCamera(dt){
        const C = L.C, z = st.z, p = plane.group.position, k = camera.aspect < 1 ? 1.25 : 1;
        /* c.rise: the camera rides the climbs and dives (it sits on the course behind the plane and looks up or down the
           course ahead), so the horizon tilts and a dive feels like a dive */
        const dyB = C.rise ? C.cy(z - 12.5 * k) - C.cy(z) : 0, dyA = C.rise ? C.cy(z + 16) - C.cy(z) : 0;
        const chase = v1.set(lerp(C.cx(z - 12 * k), p.x, .78), lerp(C.cy(z), p.y, .7) + 4 * k + dyB * .85, z - 12.5 * k);
        const tgt = v2.set(lerp(C.cx(z + 16), p.x, .7), p.y + .8 + dyA * .85, z + 16);
        camPos.x = damp(camPos.x, chase.x, 4.5, dt); camPos.y = damp(camPos.y, chase.y, 4.5, dt); camPos.z = chase.z;
        look.x = damp(look.x, tgt.x, 5, dt); look.y = damp(look.y, tgt.y, 5, dt); look.z = tgt.z;
        if (introT < 1.4){ const e = easeOut(introT / 1.4); camPos.set(lerp(p.x - 6.5, chase.x, e), lerp(p.y + 1.8, chase.y, e), lerp(z + 11, chase.z, e)); look.set(lerp(p.x, tgt.x, e), lerp(p.y, tgt.y, e), lerp(z, tgt.z, e)); }
        camera.position.copy(camPos);
        if (shake > 0) camera.position.add(v1.set((Math.random() - .5) * shake * .5, (Math.random() - .5) * shake * .5, 0));
        camera.lookAt(look);
        if (C.rise) camera.rotateZ(clamp(-C.bend(z) * 14, -.3, .3));   // lean into the bends with the plane
        const fov = (camera.aspect < 1 ? 74 : 62) + (st.speedK > 1.1 ? 7 * (st.speedK - 1) / .55 : 0);
        if (Math.abs(camera.fov - fov) > .05){ camera.fov = damp(camera.fov, fov, 4, dt); camera.updateProjectionMatrix(); updScale(); }
      }
      /* ----- contrail, magic sparkle trail, turbo streaks, wind streaks ----- */
      function trails(dt){
        if (st.state === "intro") return;
        trailT += dt;
        while (trailT > 1 / 60){ trailT -= 1 / 60;
          plane.tips.forEach((tp) => { plane.group.localToWorld(v1.copy(tp)); puffs.emit(v1.x, v1.y, v1.z, 0, 0, 0, COL.trail, .3 * SIZE, .75, .35, 2.4); });
          if (F.magic || active("turbo")){ plane.group.localToWorld(v1.copy(plane.tail)); for (let i = 0; i < 2; i++) sparks.emit(v1.x, v1.y, v1.z, (Math.random() - .5) * 3, (Math.random() - .5) * 3, -2, active("turbo") ? COL.next : COL.magic[Math.floor(Math.random() * 3)], .3, .8, 1); }
        }
        if (F.wind && st.state === "fly"){ windT += dt; const w = Math.sin(t * .3 + 1); while (windT > .15){ windT -= .15; puffs.emit(ppos.x + (Math.random() * 2 - 1) * 14, ppos.y + (Math.random() * 2 - 1) * 6, st.z + 20 + Math.random() * 25, -w * 10, 0, 0, COL.white, .3, 1.2, .35, .6); } }
      }

      /* ----- the in-canvas HUD: combo meter (bottom-left), power-up timers (bottom-right), progress bar (bottom) ----- */
      function rr(x, y, w, h, r){ octx.beginPath(); octx.moveTo(x + r, y); octx.arcTo(x + w, y, x + w, y + h, r); octx.arcTo(x + w, y + h, x, y + h, r); octx.arcTo(x, y + h, x, y, r); octx.arcTo(x, y, x + w, y, r); octx.closePath(); }
      /* arcade HUD (new look, owner 2026-12-30: "the UI looks basic and doesn't have the arcade quality CCS is aiming
         for"; mockup docs/mockups/sky-hoops-hud approved): a score plate on top, a timer ring, a combo badge with arrow
         segments, a course track with a jet riding to the checkered flag, a speed dial over the + and - buttons, and
         power-up chips with draining rings. Drawn on the overlay canvas; sizes are CSS pixels times u (screen size). */
      const HUDC = { cyan:"#1273B0", sky:"#3FA9E6", sun:"#F2C230", mango:"#C4661A", berry:"#BC3229", ink:"#0B1530", pale:"#CFE3FF" };
      let hudU = 0;
      function plate(x, y, w, h, r){
        const g = octx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, "rgba(24,40,86,.92)"); g.addColorStop(1, "rgba(9,16,40,.92)");
        octx.fillStyle = g; rr(x, y, w, h, r); octx.fill();
        octx.lineWidth = Math.max(1, h * .014 + 1); octx.strokeStyle = "rgba(255,255,255,.22)"; octx.stroke();
        octx.save(); rr(x, y, w, h, r); octx.clip(); octx.fillStyle = "rgba(255,255,255,.1)"; octx.fillRect(x, y, w, Math.max(2, h * .04)); octx.restore();
      }
      function bold(text, x, y, size, fill, k){ const c = octx; c.font = Math.round(size) + "px " + K.FONT; c.lineJoin = "round"; c.lineWidth = size * .2; c.strokeStyle = HUDC.ink; c.strokeText(text, x, y + k * 2); c.strokeText(text, x, y); c.fillStyle = fill; c.fillText(text, x, y); }
      function drawHud(){
        const Wd = ovFit.W, H = ovFit.H, x = octx, k = Math.min(2, devicePixelRatio || 1), cw = Wd / k, ch = H / k;
        const narrow = cw < 640, u = narrow ? .78 : Math.max(.72, Math.min(1.15, Math.min(cw / 1100, ch / 660))), s = k * u;   // phones: the score drops under the buttons, the track rides above the combo
        x.clearRect(0, 0, Wd, H); if (!L) return;
        if (thrBox && u !== hudU){ hudU = u; thrBox.style.setProperty("--u", u.toFixed(3)); }
        x.textBaseline = "middle";
        // timer ring, top left: empties as time runs out, turns red in the last seconds
        const tr = 31 * s, tcx = 14 * s + tr + 6 * s, tcy = 14 * s + tr + 6 * s, frac = clamp(st.time / (st.limit || 45), 0, 1), low = !NOCLOCK && st.state === "fly" && st.time < 8;
        if (!NOCLOCK){
          x.fillStyle = "rgba(9,16,40,.9)"; x.beginPath(); x.arc(tcx, tcy, tr + 6 * s, 0, 7); x.fill(); x.lineWidth = 2 * s; x.strokeStyle = "rgba(255,255,255,.22)"; x.stroke();
          x.lineWidth = 6 * s; x.lineCap = "round"; x.strokeStyle = "rgba(255,255,255,.15)"; x.beginPath(); x.arc(tcx, tcy, tr, 0, 7); x.stroke();
          x.strokeStyle = low ? HUDC.berry : HUDC.sky; x.beginPath(); x.arc(tcx, tcy, tr, -Math.PI / 2, -Math.PI / 2 + 6.2832 * frac); x.stroke();
          x.textAlign = "center"; bold(K.clock(st.time), tcx, tcy + 1 * s, 18 * s * (low ? 1 + .06 * Math.sin(t * 8) : 1), low ? "#FFD0C8" : "#fff", s);
        }
        // score plate, top centre
        const num = Math.round(st.shown).toLocaleString("en-US"), wname = tour ? (K.THEMES[worldAt(st.level)] || K.THEMES.space).name : (P.th.name || "");
        const sub = "Level " + st.level + " of " + LEVELS + (wname ? "  \u00b7  " + wname : "");
        x.font = Math.round(38 * s) + "px " + K.FONT; const nw = x.measureText(num).width; x.font = "800 " + Math.round(12 * s) + "px 'Plus Jakarta Sans',sans-serif"; const sw = x.measureText(sub).width;
        const pw = Math.max(nw, sw) + 44 * s, ph = 66 * s, pxl = (Wd - pw) / 2, pyt = narrow ? 14 * k + 62 * s : 12 * s;
        plate(pxl, pyt, pw, ph, 14 * s);
        const gg = x.createLinearGradient(0, pyt + 8 * s, 0, pyt + 46 * s); gg.addColorStop(0, "#FFF3B8"); gg.addColorStop(.55, HUDC.sun); gg.addColorStop(1, HUDC.mango);
        bold(num, Wd / 2, pyt + 27 * s, 38 * s, gg, s);
        x.font = "800 " + Math.round(12 * s) + "px 'Plus Jakarta Sans',sans-serif"; x.fillStyle = HUDC.pale; x.fillText(sub, Wd / 2, pyt + 53 * s);
        // course track, bottom centre: a jet rides toward the checkered flag
        const bh = 10 * s, bw = narrow ? Wd - 28 * s - (RISE ? 202 * s : 0) - 30 * s : Math.min(Wd * .42, 420 * s), bx = narrow ? 14 * s : (Wd - bw) / 2 - 12 * s;
        const by = narrow ? H - 14 * s - 78 * s - 24 * s - bh : H - 26 * s - bh, f = clamp(st.z / st.finishZ, 0, 1);
        x.fillStyle = "rgba(9,16,40,.78)"; rr(bx, by, bw, bh, bh / 2); x.fill(); x.lineWidth = 2 * s; x.strokeStyle = "rgba(255,255,255,.25)"; x.stroke();
        const fg = x.createLinearGradient(bx, 0, bx + bw, 0); fg.addColorStop(0, HUDC.cyan); fg.addColorStop(1, HUDC.sky);
        x.save(); rr(bx, by, bw, bh, bh / 2); x.clip(); x.fillStyle = fg; x.fillRect(bx, by, bw * f, bh);
        x.fillStyle = "rgba(255,255,255,.35)"; for (let i = 1; i < 5; i++) x.fillRect(bx + bw * i / 5 - 1 * s, by + 2 * s, 2 * s, bh - 4 * s); x.restore();
        const fx0 = bx + bw + 8 * s, fsz = 11 * s; x.fillStyle = "#fff"; rr(fx0 - 2 * s, by + bh / 2 - fsz - 2 * s, fsz * 2 + 4 * s, fsz * 2 + 4 * s, 4 * s); x.fill();
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++){ x.fillStyle = (i + j) % 2 ? "#fff" : HUDC.ink; x.fillRect(fx0 + i * fsz, by + bh / 2 - fsz + j * fsz, fsz, fsz); }
        x.save(); x.translate(bx + bw * f, by + bh / 2); x.rotate(Math.PI / 2); const js = 15 * s / 15;   // the jet points at the flag
        x.beginPath(); x.moveTo(0, -13 * js); x.bezierCurveTo(1.3 * js, -13 * js, 2 * js, -10.8 * js, 2 * js, -8.5 * js); x.lineTo(2 * js, -4 * js); x.lineTo(12 * js, 2 * js); x.lineTo(12 * js, 4.6 * js); x.lineTo(2 * js, 1.6 * js);
        x.lineTo(2 * js, 6.8 * js); x.lineTo(5 * js, 9.2 * js); x.lineTo(5 * js, 11 * js); x.lineTo(0, 9.6 * js); x.lineTo(-5 * js, 11 * js); x.lineTo(-5 * js, 9.2 * js); x.lineTo(-2 * js, 6.8 * js); x.lineTo(-2 * js, 1.6 * js);
        x.lineTo(-12 * js, 4.6 * js); x.lineTo(-12 * js, 2 * js); x.lineTo(-2 * js, -4 * js); x.lineTo(-2 * js, -8.5 * js); x.bezierCurveTo(-2 * js, -10.8 * js, -1.3 * js, -13 * js, 0, -13 * js); x.closePath();
        x.lineWidth = 3 * s; x.strokeStyle = HUDC.ink; x.stroke(); x.fillStyle = "#fff"; x.fill(); x.restore();
        // "Hurry!" fades in and out above the track when time is short
        if (low){ x.save(); x.globalAlpha = .6 + .35 * Math.sin(t * 3); bold("Hurry!", Wd / 2, by - 22 * s, 18 * s, "#FFE45C", s); x.restore(); }
        // combo badge, bottom left: a big slanted multiplier and arrow segments filling toward the next step
        const cwid = 188 * s, chh = 78 * s, cx0 = 14 * s, cy0 = H - 14 * s - chh;
        plate(cx0, cy0, cwid, chh, 14 * s);
        x.save(); x.translate(cx0 + 40 * s, cy0 + 30 * s); x.transform(1, 0, -.14, 1, 0, 0); x.textAlign = "center";
        bold("x" + st.mult, 0, 0, 36 * s, st.mult > 1 ? HUDC.sun : "#fff", s); x.restore();
        x.textAlign = "left"; x.font = "800 " + Math.round(15 * s) + "px 'Plus Jakarta Sans',sans-serif"; x.fillStyle = "#fff"; x.fillText("Combo", cx0 + 76 * s, cy0 + 22 * s);
        const toNext = st.mult >= 4 ? 0 : 2 - (st.chain % 2), hint = st.mult >= 4 ? "Top combo!" : toNext + " more ring" + (toNext > 1 ? "s" : "") + " for x" + (st.mult + 1);
        x.font = "700 " + Math.round(12 * s) + "px 'Plus Jakarta Sans',sans-serif"; x.fillStyle = HUDC.pale; x.fillText(hint, cx0 + 76 * s, cy0 + 40 * s);
        const segC = ["#3FA9E6", HUDC.sun, HUDC.mango], prog = st.mult >= 4 ? 1 : (st.chain % 2) / 2;
        for (let i = 0; i < 3; i++){ const sx = cx0 + 14 * s + i * 40 * s, sy = cy0 + 56 * s, w = 36 * s, h = 12 * s;
          const chev = () => { x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + w * .82, sy); x.lineTo(sx + w, sy + h / 2); x.lineTo(sx + w * .82, sy + h); x.lineTo(sx, sy + h); x.lineTo(sx + w * .18, sy + h / 2); x.closePath(); };
          chev(); x.fillStyle = "rgba(255,255,255,.16)"; x.fill();
          const fillW = i < st.mult - 1 ? 1 : i === st.mult - 1 && st.mult < 4 ? prog : 0;
          if (fillW > 0){ x.save(); chev(); x.clip(); x.fillStyle = segC[i]; x.fillRect(sx, sy, w * fillW, h); x.restore(); } }
        // speed dial, bottom right, over the + and - buttons (c.rise)
        let powerBottom = H - 14 * s;
        if (RISE){
          const dw = 190 * s, dh = 196 * s, dx = Wd - 14 * s - dw, dy = H - 14 * s - dh; plate(dx, dy, dw, dh, 16 * s); powerBottom = dy - 10 * s;
          const ux = (thr.v - THR_MIN) / (THR_MAX - THR_MIN), acx = dx + dw / 2, acy = dy + 86 * s, ar = 60 * s, a0 = Math.PI, a1 = 2 * Math.PI, av = a0 + (a1 - a0) * ux;
          const zone = thr.v > 1.35 ? HUDC.mango : thr.v < .85 ? "#7FD7F7" : HUDC.sun, word = thr.v > 1.35 ? "Fast" : thr.v < .85 ? "Slow" : "Cruise";
          x.lineCap = "round"; x.lineWidth = 13 * s; x.strokeStyle = "rgba(255,255,255,.14)"; x.beginPath(); x.arc(acx, acy, ar, a0, a1); x.stroke();
          x.strokeStyle = zone; x.beginPath(); x.arc(acx, acy, ar, a0, Math.max(a0 + .01, av)); x.stroke();
          const cu = a0 + (a1 - a0) * (1 - THR_MIN) / (THR_MAX - THR_MIN); x.lineCap = "butt"; x.lineWidth = 3 * s; x.strokeStyle = "#fff";
          x.beginPath(); x.moveTo(acx + Math.cos(cu) * (ar - 10 * s), acy + Math.sin(cu) * (ar - 10 * s)); x.lineTo(acx + Math.cos(cu) * (ar + 10 * s), acy + Math.sin(cu) * (ar + 10 * s)); x.stroke();
          x.lineCap = "round"; x.lineWidth = 5 * s; x.strokeStyle = "#fff"; x.beginPath(); x.moveTo(acx, acy); x.lineTo(acx + Math.cos(av) * (ar - 14 * s), acy + Math.sin(av) * (ar - 14 * s)); x.stroke();
          x.fillStyle = "#fff"; x.beginPath(); x.arc(acx, acy, 7 * s, 0, 7); x.fill();
          x.textAlign = "center"; bold(word, acx, dy + 112 * s, 19 * s, "#fff", s);
          x.font = "800 " + Math.round(11 * s) + "px 'Plus Jakarta Sans',sans-serif"; x.fillStyle = HUDC.pale; x.fillText("Speed \u00b7 white mark is cruise", acx, dy + 132 * s);
        }
        // active power-ups: chips with a draining ring, stacked above the dial
        x.textAlign = "left";
        POWER_KEYS.forEach((key) => { const left = st.power[key] || 0; if (left <= 0) return;
          const name = POWER[key].label; x.font = "800 " + Math.round(13 * s) + "px 'Plus Jakarta Sans',sans-serif";
          const cwd = 54 * s + x.measureText(name).width, chh2 = 44 * s, px0 = Wd - 14 * s - cwd, py0 = powerBottom - chh2;
          plate(px0, py0, cwd, chh2, chh2 / 2); const rcx = px0 + 22 * s, rcy = py0 + chh2 / 2;
          x.lineWidth = 4 * s; x.strokeStyle = "rgba(255,255,255,.15)"; x.beginPath(); x.arc(rcx, rcy, 15 * s, 0, 7); x.stroke();
          x.strokeStyle = P.power(key); x.lineCap = "round"; x.beginPath(); x.arc(rcx, rcy, 15 * s, -Math.PI / 2, -Math.PI / 2 + 6.2832 * left / POWER[key].secs); x.stroke();
          drawIcon(x, key, rcx, rcy, 10 * s); x.fillStyle = "#fff"; x.fillText(name, px0 + 44 * s, rcy + 1 * s); powerBottom = py0 - 8 * s; });
      }
      function hudTick(){
        const a = "Level " + st.level + "/" + LEVELS + " · " + Math.round(st.shown) + " pts", b = NOCLOCK ? "No clock" : K.clock(st.time);
        if (a !== hudA || b !== hudB){ hudA = a; hudB = b; K.hudSet(hud, a, b); }
        drawHud();
      }

      /* ----- sizing ----- */
      function updScale(){ U.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); }
      function resize(){ const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1 ? 74 : 62; camera.updateProjectionMatrix(); updScale(); }
      resize(); addEventListener("resize", resize);
      const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(canvas);

      /* ----- main loop ----- */
      function frame(now){
        if (dead) return; raf = requestAnimationFrame(frame);
        const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now;
        if (!st.paused) update(dt);
        qualityFrame(raw);
        hudTick(); draw(); fader.tick(dt);
        if (st.ended && endT > 5) cancelAnimationFrame(raf);   // rest the GPU once the end card has been up a while
      }
      st.level = START; buildLevel(START); st.state = "intro"; introT = 0;   // c.startAt: begin on a later level
      L.C.at(0, 0, 0, ppos); camPos.set(ppos.x - 6.5, ppos.y + 1.8, 11); look.copy(ppos);
      K.countdown(hud.root, () => { go(); if (START > 1) setTimeout(() => { if (!dead) K.banner(hud.root, "Level " + st.level + worldTag(st.level), levelSub(), 1800); }, 650); });
      raf = requestAnimationFrame(frame);
      if (perfOn) window.SH = { renderer, scene, camera, st, setQuality };   // ?perf=1 only: the test bench reaches in

      return {
        st,
        stop(){
          if (dead) return; dead = true; cancelAnimationFrame(raf);
          keys.dispose(); removeEventListener("keydown", thrDown); removeEventListener("keyup", thrUp); removeEventListener("blur", thrBlur); if (thrBox) thrBox.remove(); removeEventListener("resize", resize); if (ro) ro.disconnect(); ovFit.dispose(); ov.remove();
          canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp);
          LB.free(); SB.free(); RB.free(); fader.dispose(); if (post) post.dispose(); if (perfBox) perfBox.remove(); renderer.dispose(); renderer.forceContextLoss();
        },
        pause(p){ st.paused = !!p; last = performance.now(); },
        setQuality(t){ setQuality(t, true); }, get quality(){ return tier; },
      };
    },

    /* A still picture for the gallery: the plane behind a glowing hoop, with gems, a power-up and a purple cloud. */
    snapshot(canvas, c){
      if (!window.THREE) return;
      const P = palette(c), B = bag(), U = { uScale:{ value:300 } }, v = new THREE.Vector3();
      const scene = new THREE.Scene(); scene.background = gradientTex(P.th, B); scene.fog = new THREE.Fog(P.th.fog, 60, 240);
      addLights(scene, P);
      const r = rng(20261215), C = makeCourse(P.world, r), group = new THREE.Group(); scene.add(group);
      const world = buildWorld({ world:P.world, P, B, group, C, r, U, dense:!P.plain, z0:-60, z1:320 });
      const geos = sharedGeos(B), MAT = hoopMats(P, B), z0 = 60, hz = z0 + 15;
      const plane = buildPlane(P, B); C.at(z0, -.8, -.9, v); plane.group.position.copy(v); plane.group.rotation.set(-.06, C.yaw(z0) + .08, .22); plane.group.scale.setScalar(.9 * clamp(+c.size || 1, .6, 1.5)); plane.prop.rotation.z = .5; scene.add(plane.group);
      const hoop = new THREE.Group(); hoop.add(new THREE.Mesh(geos.torus, MAT.next), new THREE.Mesh(geos.disc, MAT.discNext)); C.at(hz, .4, .7, v); hoop.position.copy(v); hoop.rotation.y = C.yaw(hz); group.add(hoop);
      const hoop2 = new THREE.Group(); hoop2.add(new THREE.Mesh(geos.torus, MAT.hoop), new THREE.Mesh(geos.disc, MAT.disc)); C.at(hz + 55, -2, .3, v); hoop2.position.copy(v); hoop2.rotation.y = C.yaw(hz + 55); group.add(hoop2);
      const W = (z, ox, oy, extra) => { C.at(z, ox, oy, v); return Object.assign({ x:v.x, y:v.y, z }, extra); };
      const gems = makeGems(P, B, U, geos, [W(hz, .4, .7, { type:2 }), W(hz + 8, .1, .4, { type:0 }), W(hz + 14, -.3, .2, { type:0 }), W(hz + 20, -.7, 0, { type:0 }), W(hz + 12, 4.2, 2.2, { type:1 }), W(z0 + 7, .9, 2.4, { type:0 })]);
      group.add(gems.group); gems.update(1.2, 0, null);
      const clouds = makeClouds(P, B, geos, [W(z0 + 24, -6.2, 1.8, { r:3, amp:0, ph:1 })]); group.add(clouds.mesh); clouds.update(1.2, 0);
      const orb = makePowerOrb(P, B, geos, "shield"); C.at(hz + 28, 3.5, -1.2, v); orb.position.copy(v); group.add(orb);
      const camera = new THREE.PerspectiveCamera(58, 1.6, .3, 600);
      C.at(z0 - 10.5, -1.4, 0, v); camera.position.set(v.x, v.y + 3.4, v.z); C.at(hz + 6, .2, .2, v); camera.lookAt(v);
      world.update(0, 1, camera, null);
      const rc = canvas.getBoundingClientRect(), h = (rc.height || 200) * Math.min(2, devicePixelRatio || 1); U.uScale.value = h / (2 * Math.tan(58 * Math.PI / 360));
      K.snap3D(canvas, scene, camera);
      B.free();
    },
  };
})();

/* AI Game Maker: "Path", an arcade path runner (draft).
   The hero rides a glowing ribbon road that rushes toward the screen (classic pseudo-3D: road segments
   projected with perspective, with curves and hills), seen from behind. Steer across 3 lanes, jump gaps
   and bumps, ride boost arrows, grab stars or gems for a combo multiplier, pick up power-ups, pass
   checkpoints for extra time, and reach the finish arch. The last level ends with a star-shower sprint.
   On a world tour (c.tour) every level is a new world, up to 6 levels; the switch is a short crossfade.
   Silent, all art drawn in code. Contract: AGM.games.path = { run, snapshot } (see BRIEF.md). */
(function(){
  "use strict";
  const K = AGM.kit;
  const TAU = Math.PI * 2, OL = "#1A0B45";

  /* ---------- road geometry (world units) ---------- */
  const SEG = 200;                          // length of one road segment
  const ROAD = 1000;                        // half the ribbon width
  const CAM_H = 900;                        // camera height above the ribbon
  const DEPTH = 0.84;                       // camera depth (about a 100 degree view)
  const PLAYER_Z = CAM_H * DEPTH * 1.32;    // how far in front of the camera the hero rides
  const DRAW = 150;                         // segments drawn each frame
  const HORIZON = 0.46;                     // horizon height (fraction of the canvas)
  const LANES = [-0.667, 0, 0.667];         // lane centers, in ribbon half-widths
  const JUMP_T = 0.72, GRAV = 8 / (JUMP_T * JUMP_T), JUMP_V = 4 / JUMP_T;   // a jump peaks at height 1
  const HW = 0.17;                          // hero half-width (ribbon half-widths)
  const JU = 0.42;                          // one jump unit, in ribbon half-widths on screen
  const FOGQ = 32;                          // fog steps in the color cache
  const HEROES = ["rocket", "boat", "kite", "robot", "explorer", "plain"];
  const POW_MAX = { shield:12, magnet:8, boost:3.5, double:10 };
  const POW_COL = { magnet:"#FF5C7A", shield:"#5CF2FF", boost:"#FFB13D", double:"#B6FF5C", heart:"#FF7AB6" };
  const POW_NAME = { magnet:"Magnet!", shield:"Shield!", boost:"Super boost!", double:"Double points!", heart:"Extra heart!" };

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, f) => a + (b - a) * f;
  const easeIO = (f) => f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
  const easeOut = (f) => 1 - Math.pow(1 - clamp(f, 0, 1), 3);
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const toHex = (r) => "#" + ((1 << 24) + (r[0] << 16) + (r[1] << 8) + r[2]).toString(16).slice(1);
  function soften(hex, k){ const r = rgbOf(hex), l = .3 * r[0] + .59 * r[1] + .11 * r[2]; return toHex(r.map((x) => clamp(Math.round(l + (x - l) * k), 0, 255))); }
  function shade(hex, k){ return toHex(rgbOf(hex).map((x) => clamp(Math.round(x * k), 0, 255))); }
  function seeded(seed){ let x = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
  const reduceMotion = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch(e){ return false; } };
  const coarse = () => { try { return matchMedia("(pointer: coarse)").matches; } catch(e){ return false; } };
  /* World tour (owner, 2026-12-16): c.tour = a list of world ids; level n is played in tour[(n - 1) % length]. */
  const tourOf = (c) => (c && Array.isArray(c.tour) && c.tour.length ? c.tour.slice() : null);
  /** One still copy of the last frame that fades out over the new one (a decelerating crossfade, no slide). */
  function fader(dur){
    let cv = null, k = 1;
    return {
      start(src){
        if (!cv) cv = document.createElement("canvas");
        if (cv.width !== src.width || cv.height !== src.height){ cv.width = src.width; cv.height = src.height; }
        const x = cv.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, cv.width, cv.height); x.drawImage(src, 0, 0); k = 0;
      },
      step(dt){ if (k < 1){ k = Math.min(1, k + dt / dur); if (k >= 1 && cv){ cv.width = cv.height = 1; } } },   // let go of the big copy once it is done
      draw(ctx){ if (k >= 1 || !cv) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - easeOut(k); ctx.drawImage(cv, 0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); },
    };
  }

  function rr(ctx, x, y, w, h, r){ r = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function dot(ctx, x, y, r){ ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r), 0, TAU); ctx.fill(); }
  function starPath(ctx, x, y, r, sx){ ctx.beginPath(); for (let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .46 : r; ctx.lineTo(x + Math.cos(a) * q * sx, y + Math.sin(a) * q); } ctx.closePath(); }
  function heartPath(ctx, x, y, r){ ctx.beginPath(); ctx.moveTo(x, y + r * .9); ctx.bezierCurveTo(x - r * 1.5, y - r * .1, x - r * .8, y - r * 1.25, x, y - r * .45); ctx.bezierCurveTo(x + r * .8, y - r * 1.25, x + r * 1.5, y - r * .1, x, y + r * .9); ctx.closePath(); }
  function face(ctx, x, y, s){
    ctx.fillStyle = OL; dot(ctx, x - 3.4 * s, y - 1.4 * s, 1.7 * s); dot(ctx, x + 3.4 * s, y - 1.4 * s, 1.7 * s);
    ctx.fillStyle = "#fff"; dot(ctx, x - 2.9 * s, y - 2 * s, .6 * s); dot(ctx, x + 3.9 * s, y - 2 * s, .6 * s);
    ctx.strokeStyle = OL; ctx.lineWidth = 1.5 * s; ctx.beginPath(); ctx.arc(x, y + .6 * s, 3.2 * s, .2 * Math.PI, .8 * Math.PI); ctx.stroke();
  }
  function glowBlob(ctx, x, y, r, hex, a){ const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, K.hexA(hex, a)); g.addColorStop(1, K.hexA(hex, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }

  /* ---------- worlds: ribbon, ground and scenery per world (each looks different, not just recolored) ---------- */
  const WORLDS = {
    space:     { ground:["#1D1356", "#170F48"], chasm:"#05021A", ribbon:["#3A2494", "#301E80"], edge:"#5CF2FF", lane:"#FF5CD6", rail:"#5CF2FF", scen:["planet", "crystal", "beacon"], hurdle:"bar" },
    sky:       { ground:["#F6FBFF", "#E0F0FF"], chasm:"#4F8FDB", ribbon:["#FF9CCB", "#FF8BC0"], edge:"#FFFFFF", lane:"#FFF6B8", rail:"#FFD23F", scen:["cloud", "balloon", "cloudlet"], hurdle:"rainbow" },
    river:     { ground:["#1F8F88", "#28A197"], chasm:"#06293A", ribbon:["#FFE0B0", "#F4CD95"], edge:"#7DFFEA", lane:"#FF9EC4", rail:"#7DFFEA", scen:["reeds", "lantern", "lily"], hurdle:"log", bank:["#47A84F", "#3E9A47"] },
    hills:     { ground:["#7BD15C", "#6BC24E"], chasm:"#3B1F66", ribbon:["#FF8A8A", "#FFB36B", "#FFE66B", "#8FE07A", "#7CCBFF", "#B39CFF"], edge:"#FFFFFF", lane:"#FFFFFF", rail:"#FFE45C", scen:["tree", "flower", "bush"], hurdle:"bale" },
    treehouse: { ground:["#1E5734", "#24603B"], chasm:"#051209", ribbon:["#BD7D43", "#A96C37"], edge:"#B6FF5C", lane:"#FFD23F", rail:"#FFD23F", scen:["bigtree", "fern", "mushroom"], hurdle:"logm" },
    pinwheel:  { ground:["#5CC46B", "#50B860"], chasm:"#1D4D63", ribbon:["#FF9A85", "#FF8A76"], edge:"#FFFFFF", lane:"#FFF35C", rail:"#FF5C8A", scen:["pinwheel", "tulips", "daisies"], hurdle:"fence" },
  };
  const SCEN_X = { lantern:[2.5, 3.5], reeds:[1.5, 2.25], lily:[1.3, 2.2], bigtree:[1.6, 3.6], balloon:[1.6, 4], planet:[1.6, 4.2] };

  /** Colors for this config, plus fog-blended copies (near to far) so far segments melt into the horizon. */
  function makeStyle(c){
    const th = K.theme(c), f = K.fx(c), key = WORLDS[c.world] ? c.world : "space", w = WORLDS[key];
    const k = c.plain ? .3 : f.calm ? .72 : 1, S = (hex) => k === 1 ? hex : soften(hex, k);
    const st = { th, f, world:key, scen:w.scen, hurdle:w.hurdle, plain:!!c.plain,
      ground:w.ground.map(S), chasm:S(w.chasm), ribbon:w.ribbon.map(S), edge:S(w.edge), lane:S(w.lane), rail:S(w.rail), bank:w.bank ? w.bank.map(S) : null,
      fog:th.sky[1], neon:th.neon, neon2:th.neon2, accent:th.accent };
    const fr = rgbOf(st.fog);
    const mk = (hex, a) => { const r = rgbOf(hex), out = []; for (let q = 0; q <= FOGQ; q++){ const t = q / FOGQ; out.push("rgba(" + Math.round(lerp(r[0], fr[0], t)) + "," + Math.round(lerp(r[1], fr[1], t)) + "," + Math.round(lerp(r[2], fr[2], t)) + "," + (a == null ? 1 : a * (1 - t * .6)) + ")"); } return out; };
    st.cg = st.ground.map((x) => mk(x)); st.cr = st.ribbon.map((x) => mk(x)); st.ce = mk(st.edge); st.cgl = mk(st.edge, .26); st.cl = mk(st.lane, .85);
    st.cc = mk(st.chasm); st.crail = mk(st.rail); st.cslab = mk(shade(st.ribbon[0], .55)); st.cb = st.bank ? st.bank.map((x) => mk(x)) : null;
    st.cpad = mk(st.accent); st.cjm = mk(st.neon2);
    return st;
  }

  /* ---------- track builder: geometry (curves, hills, gaps, rails) then content patterns ---------- */
  function buildTrack(lv, nLv, c, rnd, st){
    const segs = [], L = clamp(lv, 1, 6) - 1, last = lv === nLv;   // level 6 only on a 6-world tour
    const ex = c.extras || {}, itemsOn = ex.items !== false, obsOn = ex.obstacles !== false;
    const curveMax = [2.2, 3.0, 3.6, 4.2, 4.8, 5.2][L], hillMax = [280, 750, 1100, 1350, 1600, 1750][L], railP = [1, .7, .5, .38, .28, .22][L];
    const len = Math.round((500 + 150 * (lv - 1)) * (c.big ? 1.35 : 1));   // c.big: a 35% longer path on every level
    let y = 0;
    // a section eases its curve in and out, and eases its height toward dy
    function section(n, curve, dy, rail){
      const y0 = y;
      for (let k = 0; k < n; k++){
        const e = k < n * .25 ? easeIO(k / (n * .25)) : k >= n * .75 ? easeIO((n - k) / (n * .25)) : 1;
        const y1 = y; y = y0 + dy * easeIO((k + 1) / n);
        segs.push({ i:segs.length, curve:curve * e, y1, y2:y, rail, gap:false, pad:null, jm:false, objs:[], scen:[] });
      }
    }
    section(36, 0, 0, true);
    while (segs.length < len - 50){
      const n = Math.min(len - 50 - segs.length, 40 + Math.floor(rnd() * 50));
      const curve = rnd() < .22 ? 0 : (rnd() < .5 ? -1 : 1) * curveMax * (.5 + rnd() * .5);
      section(n, curve, (rnd() - .5) * 2 * hillMax - y, lv === 1 || rnd() < railP);
    }
    section(50, 0, -y, true);
    const finishI = segs.length;
    section(240, 0, 0, true);   // run-out past the finish arch

    // content
    let items = 0;
    const put = (i, o) => { if (i < 0 || i >= segs.length) return; o.z = i * SEG; o.done = false; segs[i].objs.push(o); if (o.k === "item") items++; };
    const item = (i, x, h) => { if (itemsOn) put(i, { k:"item", x, h:h || 0, ph:rnd() * TAU }); };
    const obs = (x) => ({ k:"obs", x, w:.22, ht:.5, v:rnd() });
    const step = c.more ? 2 : 3;
    const lane = () => Math.floor(rnd() * 3);
    const finaleI = last ? finishI - 132 : finishI;
    const cps = [Math.round(finaleI * .36), Math.round(finaleI * .68)];
    const nPow = (lv === 1 ? 2 : 3) + (c.big ? 1 : 0), pows = [];   // one more power-up on a longer path
    for (let k = 1; k <= nPow; k++) pows.push(Math.round(48 + (finaleI - 110) * (k - .45) / nPow));
    const reserved = cps.concat(pows);
    const blocked = (a, b) => reserved.some((p) => p >= a - 10 && p <= b + 10);
    const PAT = {
      line(i){ const x = LANES[lane()], n = 6 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) item(i + k * step, x, 0); return n * step; },
      zig(i){ const ph = rnd() * TAU; for (let k = 0; k < 10; k++) item(i + k * step, Math.sin(ph + k * .55) * .667, 0); return 10 * step; },
      block(i){
        const free = lane(); let others = [0, 1, 2].filter((q) => q !== free);
        if (!(lv >= 2 && rnd() < .55)) others = [others[Math.floor(rnd() * 2)]];
        others.forEach((q) => put(i + 8, obs(LANES[q])));
        for (let k = 0; k < 6; k++) item(i + k * step, LANES[free], 0);
        return 8 + 3 * step;
      },
      hurdle(i){
        const full = lv >= 3 && rnd() < .5, x = full ? 0 : (rnd() < .5 ? -.333 : .333), at = i + 10;
        put(at, { k:"hurdle", x, w:full ? 1.02 : .62, ht:.42 });
        const ax = full ? LANES[lane()] : (rnd() < .5 ? 0 : Math.sign(x) * .667);   // the arc runs over the hurdle
        for (let k = -6; k <= 6; k += 3) item(at + k, ax, 1 - Math.pow(k / 8, 2));
        return 20;
      },
      gap(i){
        const g = Math.min(10, 4 + lv), s0 = i + 26;
        put(i, { k:"sign", x:rnd() < .5 ? -1.32 : 1.32 });
        for (let k = 0; k < g; k++){ segs[s0 + k].gap = true; segs[s0 + k].rail = false; }
        segs[s0 - 3].jm = segs[s0 - 4].jm = segs[s0 - 5].jm = true;
        const x = LANES[lane()];
        for (let k = -3; k <= g + 3; k += 2) item(s0 + k, x, .25 + .7 * Math.sin(clamp((k + 3) / (g + 6), 0, 1) * Math.PI));
        return 26 + g + 6;
      },
      pad(i){
        const q = lane(); for (let k = 0; k < 4; k++) segs[i + k].pad = LANES[q];
        for (let k = 1; k <= 6; k++) item(i + 4 + k * 2, LANES[q], 0);
        return 18;
      },
      mover(i){
        put(i + 6, { k:"obs", x:0, bx:0, amp:.667, ms:1.1 + lv * .15, ph:rnd() * TAU, w:.22, ht:.5, move:true, v:rnd() });
        for (let k = 0; k < 4; k++) item(i + k * step, LANES[k % 2 ? 0 : 2], 0);
        return 16;
      },
      slalom(i){
        const s = rnd() < .5 ? 0 : 2;
        for (let k = 0; k < 4; k++){ put(i + k * 9, obs(LANES[k % 2 ? 2 - s : s])); item(i + k * 9 - 3, 0, 0); item(i + k * 9, 0, 0); }
        return 36;
      },
    };
    const pool = ["line", "zig", "pad"];
    if (obsOn){ pool.push("block", "block", "hurdle"); if (lv >= 2) pool.push("gap", "gap"); if (lv >= 3) pool.push("mover", "slalom"); if (lv >= 4) pool.push("gap", "block", "mover"); }
    const sp = [26, 22, 19, 16, 14, 13][L], gate = last && obsOn && lv >= 2;
    let i = 44;
    while (i < finaleI - (gate ? 100 : 56)){
      const p = pool[Math.floor(rnd() * pool.length)];
      if (blocked(i, i + 45)){ i += 6; continue; }
      i += PAT[p](i) + Math.round(sp * (.8 + rnd() * .4));
    }
    // checkpoints and power-ups (each power-up has a short trail of items leading to it)
    cps.forEach((p) => put(p, { k:"arch" }));
    const kinds = lv === 1 ? ["magnet", "shield"] : ["magnet", "shield", "boost", "double", "heart"].sort(() => rnd() - .5).slice(0, nPow);
    pows.forEach((p, k) => { const x = LANES[lane()]; put(p, { k:"pow", p:kinds[k % kinds.length], x, h:.12, ph:rnd() * TAU }); for (let q = 1; q <= 3; q++) item(p - q * 3, x, 0); });
    // the finale: a two-step "storm gate", then a star-shower sprint with boost arrows and rainbow arches
    if (last){
      if (gate){
        put(finaleI - 36, { k:"obs", giant:true, x:-.333, w:.6, ht:9, v:.5 }); put(finaleI - 18, { k:"obs", giant:true, x:.333, w:.6, ht:9, v:.2 });
        for (let k = 0; k < 4; k++){ item(finaleI - 44 + k * 2, .667, 0); item(finaleI - 26 + k * 2, -.667, 0); }
      }
      put(finaleI, { k:"finale" });
      for (let k = 8; k < 124; k += step) LANES.forEach((x, q) => item(finaleI + k, x, q === 1 && k % 12 < 6 ? .45 : 0));
      for (let k = 6; k < 120; k += 18) for (let q = 0; q < 3; q++) segs[finaleI + k + q].pad = 0;
      for (let k = 20; k < 120; k += 32) put(finaleI + k, { k:"deco" });
    }
    put(finishI, { k:"finish" });

    // scenery beside the path (plain ideas get less decoration)
    const dens = st.plain ? 6 : 3;
    for (let s = 0; s < segs.length; s++){
      if (s % dens === 0){
        const kind = st.scen[Math.floor(rnd() * st.scen.length)], r = SCEN_X[kind] || [1.45, 3.4];
        segs[s].scen.push({ k:kind, x:(rnd() < .5 ? -1 : 1) * (r[0] + rnd() * (r[1] - r[0])), v:rnd() });
      }
      if (!st.plain && s % 13 === 5){
        const kind = st.scen[0];
        segs[s].scen.push({ k:kind, x:(rnd() < .5 ? -1 : 1) * (3.8 + rnd() * 2.6), v:rnd(), big:true });
      }
    }
    return { segs, finishI, finaleI:last ? finaleI : -1, items, cps, startZ:PLAYER_Z + 2 * SEG };
  }

  /* ---------- the heroes (chunky cartoon, dark outline, neon rim; drawn with the feet at 0,0, ~70 units tall) ---------- */
  function drawHero(ctx, kind, a){
    ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = OL; ctx.lineWidth = 3;
    const rim = (on) => { ctx.shadowColor = a.neon; ctx.shadowBlur = on ? a.glow : 0; };
    if (kind === "rocket"){
      const fl = 1 + .16 * Math.sin(a.ms / 45) + .08 * Math.sin(a.ms / 23) + (a.boost ? .7 : 0);
      ctx.fillStyle = "#FF8A3D"; ctx.beginPath(); ctx.moveTo(-9, -6); ctx.quadraticCurveTo(-7, 12 * fl, 0, 24 * fl); ctx.quadraticCurveTo(7, 12 * fl, 9, -6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFE45C"; ctx.beginPath(); ctx.moveTo(-5, -6); ctx.quadraticCurveTo(-3, 7 * fl, 0, 15 * fl); ctx.quadraticCurveTo(3, 7 * fl, 5, -6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FF4D5E";
      [-1, 1].forEach((s) => { ctx.beginPath(); ctx.moveTo(s * 12, -28); ctx.quadraticCurveTo(s * 29, -15, s * 26, 2); ctx.lineTo(s * 12, -7); ctx.closePath(); ctx.fill(); ctx.stroke(); });
      rim(true); ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(-14, -6); ctx.lineTo(-14, -40); ctx.quadraticCurveTo(-14, -62, 0, -72); ctx.quadraticCurveTo(14, -62, 14, -40); ctx.lineTo(14, -6); ctx.quadraticCurveTo(0, 0, -14, -6); ctx.closePath(); ctx.fill(); rim(false); ctx.stroke();
      ctx.fillStyle = "rgba(90,80,170,.16)"; rr(ctx, 5, -52, 7, 44, 3.5); ctx.fill();
      ctx.fillStyle = "#FF4D5E"; ctx.beginPath(); ctx.moveTo(-12.6, -50); ctx.quadraticCurveTo(-10, -64, 0, -72); ctx.quadraticCurveTo(10, -64, 12.6, -50); ctx.quadraticCurveTo(0, -45, -12.6, -50); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FF4D5E"; rr(ctx, -3, -15, 6, 19, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#3BA7FF"; ctx.beginPath(); ctx.arc(0, -31, 9.5, 0, TAU); ctx.fill(); ctx.stroke();
      face(ctx, 0, -31, .95);
      ctx.fillStyle = "rgba(255,255,255,.55)"; dot(ctx, -4.5, -35.5, 2.2);
    } else if (kind === "boat"){
      const wv = Math.sin(a.ms / 160);
      ctx.fillStyle = "rgba(255,255,255,.85)"; [-1, 1].forEach((s) => { ctx.beginPath(); ctx.ellipse(s * (27 + wv * 2), -1, 9, 3.5, 0, 0, TAU); ctx.fill(); });
      ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(0, -76); ctx.stroke(); ctx.lineWidth = 3;
      rim(true); ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(3, -73); ctx.lineTo(3, -21); ctx.lineTo(31, -23); ctx.quadraticCurveTo(22, -50, 3, -73); ctx.closePath(); ctx.fill(); rim(false); ctx.stroke();
      ctx.fillStyle = "#FFF4D6"; ctx.beginPath(); ctx.moveTo(-3, -64); ctx.lineTo(-3, -22); ctx.lineTo(-23, -22); ctx.quadraticCurveTo(-15, -42, -3, -64); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFD23F"; starPath(ctx, 14, -37, 6.5, 1); ctx.fill(); ctx.lineWidth = 1.6; ctx.stroke(); ctx.lineWidth = 3;
      ctx.fillStyle = "#FF4D5E"; ctx.beginPath(); ctx.moveTo(0, -76); ctx.quadraticCurveTo(8, -79 + wv * 2, 15, -79 + wv * 1.5); ctx.lineTo(0, -86); ctx.closePath(); ctx.fill(); ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 3;
      ctx.fillStyle = "#FF4D5E"; ctx.beginPath(); ctx.moveTo(-31, -21); ctx.lineTo(31, -21); ctx.quadraticCurveTo(29, 2, 0, 4); ctx.quadraticCurveTo(-29, 2, -31, -21); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(-29.5, -14.5); ctx.lineTo(29.5, -14.5); ctx.lineTo(28.6, -10); ctx.lineTo(-28.6, -10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.4)"; rr(ctx, -24, -19.5, 16, 3, 1.5); ctx.fill();
    } else if (kind === "kite"){
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -10);
      const tail = [];
      for (let k = 1; k <= 12; k++){ const px = Math.sin(a.ms / 210 + k * .7) * 6 * (k / 12) - a.steer * k * 1.4, py = -10 + k * 3.6; ctx.lineTo(px, py); tail.push([px, py]); }
      ctx.stroke();
      [["#FF5C8A", 3], ["#FFD23F", 7], ["#5CF2FF", 11]].forEach(([col, k]) => { const p = tail[k]; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - 6, p[1] - 4); ctx.lineTo(p[0] - 6, p[1] + 4); ctx.closePath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + 6, p[1] - 4); ctx.lineTo(p[0] + 6, p[1] + 4); ctx.closePath(); ctx.fill(); ctx.lineWidth = 1.4; ctx.stroke(); });
      ctx.lineWidth = 3;
      const T = [0, -78], Lp = [-27, -44], B = [0, -10], R = [27, -44], C = [0, -44];
      rim(true); ctx.fillStyle = "#2EC4B6"; ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(Lp[0], Lp[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(R[0], R[1]); ctx.closePath(); ctx.fill(); rim(false);
      ctx.fillStyle = "#FFD23F";
      ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(Lp[0], Lp[1]); ctx.lineTo(C[0], C[1]); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(B[0], B[1]); ctx.lineTo(R[0], R[1]); ctx.lineTo(C[0], C[1]); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(Lp[0], Lp[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(R[0], R[1]); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = "#6B3E1F"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(T[0], T[1] + 3); ctx.lineTo(B[0], B[1] - 3); ctx.moveTo(Lp[0] + 3, Lp[1]); ctx.lineTo(R[0] - 3, R[1]); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.moveTo(-3, -70); ctx.lineTo(-18, -47); ctx.lineTo(-13, -47); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFF6E0"; dot(ctx, 0, -44, 8.5); ctx.strokeStyle = OL; ctx.lineWidth = 1.6; ctx.stroke();
      face(ctx, 0, -44, .85);
    } else if (kind === "robot"){
      const sw = Math.sin(a.run * 2) * 3, fl = 1 + .2 * Math.sin(a.ms / 40);
      ctx.fillStyle = "#5CF2FF"; [-9, 9].forEach((x) => { ctx.beginPath(); ctx.moveTo(x - 4, 0); ctx.quadraticCurveTo(x, 9 * fl, x, 10 * fl); ctx.quadraticCurveTo(x, 9 * fl, x + 4, 0); ctx.closePath(); ctx.fill(); });
      ctx.fillStyle = "#4A4F66"; rr(ctx, -15, -11, 12, 11, 3); ctx.fill(); ctx.stroke(); rr(ctx, 3, -11, 12, 11, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#B7C2D6"; rr(ctx, -27, -48 + sw, 9, 21, 4.5); ctx.fill(); ctx.stroke(); rr(ctx, 18, -48 - sw, 9, 21, 4.5); ctx.fill(); ctx.stroke();
      rim(true); ctx.fillStyle = "#C9D3E3"; rr(ctx, -19, -52, 38, 42, 10); ctx.fill(); rim(false); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.55)"; rr(ctx, -15, -48, 7, 30, 3.5); ctx.fill();
      ctx.fillStyle = a.neon; dot(ctx, 0, -32, 4.2); ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(0, -88); ctx.stroke();
      ctx.fillStyle = "#DCE3EF"; rr(ctx, -16, -79, 32, 25, 9); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.shadowColor = "#5CF2FF"; ctx.shadowBlur = a.glow * .8; ctx.fillStyle = "#5CF2FF"; rr(ctx, -12, -73, 24, 12, 5.5); ctx.fill(); ctx.restore(); ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 3;
      ctx.fillStyle = OL; dot(ctx, -5, -67, 2.3); dot(ctx, 5, -67, 2.3);
      ctx.globalAlpha *= .55 + .45 * (.5 + .5 * Math.sin(a.ms / 320)); ctx.fillStyle = "#FF5CD6"; dot(ctx, 0, -90, 3.6); ctx.globalAlpha = a.alpha;
    } else if (kind === "explorer"){
      const r = a.run, skin = "#8D5A3B";
      [-1, 1].forEach((s) => {
        const ph = Math.sin(r + (s > 0 ? Math.PI : 0)), fy = -2 - Math.max(0, ph) * 9;
        ctx.fillStyle = skin; rr(ctx, s * 6 - 3.5, -24, 7, fy + 24 - 3, 3); ctx.fill(); ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 3;
        ctx.fillStyle = "#FFFFFF"; rr(ctx, s * 6 - 5.5, fy - 5, 11, 7.5, 3.5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#FF4D5E"; ctx.fillRect(s * 6 - 4.5, fy - 1.5, 9, 2);
      });
      ctx.fillStyle = "#C9A46A"; rr(ctx, -12, -30, 24, 10, 4); ctx.fill(); ctx.stroke();
      [-1, 1].forEach((s) => {
        const sw = Math.sin(r + (s > 0 ? 0 : Math.PI)) * .55;
        ctx.save(); ctx.translate(s * 13, -45); ctx.rotate(s * .25 + sw);
        ctx.fillStyle = skin; rr(ctx, -3.5, 0, 7, 18, 3.5); ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "#3B82F6"; rr(ctx, -4.5, -2, 9, 8, 3); ctx.fill(); ctx.stroke(); ctx.restore(); ctx.lineWidth = 3;
      });
      rim(true); ctx.fillStyle = "#3B82F6"; rr(ctx, -13, -50, 26, 24, 8); ctx.fill(); rim(false); ctx.stroke();
      ctx.fillStyle = "#FF8A3D"; rr(ctx, -11, -49, 22, 23, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#E86F22"; rr(ctx, -11, -49, 22, 9, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFB067"; rr(ctx, -6, -37, 12, 8, 3); ctx.fill(); ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 3;
      const hx = a.steer * 2;
      ctx.fillStyle = skin; ctx.fillRect(-3 + hx * .5, -55, 6, 6); dot(ctx, -11 + hx, -60, 3.2); dot(ctx, 11 + hx, -60, 3.2);
      ctx.fillStyle = "#2A1810"; ctx.beginPath(); ctx.arc(hx, -61, 11, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.moveTo(-10 + hx, -66); ctx.quadraticCurveTo(-9 + hx, -80, hx, -80); ctx.quadraticCurveTo(9 + hx, -80, 10 + hx, -66); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#8A5A34"; ctx.fillRect(-10 + hx, -69.5, 20, 3.5);
      ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.ellipse(hx, -66, 19, 5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    } else {
      // plain: a crumpled paper ball that rolls (the face stays upright)
      rim(true); ctx.fillStyle = "#F3E9D2"; ctx.beginPath();
      for (let k = 0; k < 14; k++){ const an = k / 14 * TAU, rad = 24 + (k % 2 ? -2.2 : 1.6) + (k % 3 === 0 ? 1 : 0); ctx.lineTo(Math.cos(an) * rad, -26 + Math.sin(an) * rad); }
      ctx.closePath(); ctx.fill(); rim(false); ctx.stroke();
      ctx.save(); ctx.translate(0, -26); ctx.rotate(-a.run * .8); ctx.strokeStyle = "#C9B892"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(-3, 2); ctx.lineTo(9, -6); ctx.moveTo(-6, 12); ctx.lineTo(4, 6); ctx.lineTo(15, 12); ctx.moveTo(-18, 6); ctx.lineTo(-10, 10); ctx.stroke(); ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,.6)"; dot(ctx, -10, -38, 4);
      face(ctx, 0, -27, 1.2);
    }
  }

  /* ---------- things on the ribbon ---------- */
  function drawItem(ctx, kind, x, y, r, ms, ph, glow){
    const spin = Math.max(.22, Math.abs(Math.cos(ms / 260 + ph)));
    ctx.fillStyle = kind === "gem" ? "rgba(92,200,255,.26)" : "rgba(255,214,64,.28)"; dot(ctx, x, y, r * (glow ? 2.1 : 1.65) * (1 + .1 * Math.sin(ms / 220 + ph)));
    ctx.lineJoin = "round"; ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1, r * .16);
    if (kind === "gem"){
      const w = r * .85 * spin;
      ctx.fillStyle = "#3FB4FF"; ctx.beginPath(); ctx.moveTo(x - w, y - r * .25); ctx.lineTo(x - w * .55, y - r * .8); ctx.lineTo(x + w * .55, y - r * .8); ctx.lineTo(x + w, y - r * .25); ctx.lineTo(x, y + r); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#A8E6FF"; ctx.beginPath(); ctx.moveTo(x - w * .55, y - r * .8); ctx.lineTo(x + w * .1, y - r * .8); ctx.lineTo(x - w * .2, y - r * .25); ctx.lineTo(x - w, y - r * .25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.75)"; dot(ctx, x - w * .35, y - r * .5, r * .12);
    } else {
      ctx.fillStyle = "#FFD23F"; starPath(ctx, x, y, r, spin); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFF3A8"; starPath(ctx, x - r * .08 * spin, y - r * .1, r * .45, spin); ctx.fill();
    }
  }
  function drawIcon(ctx, kind, x, y, r){
    ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = OL;
    if (kind === "magnet"){
      ctx.lineCap = "butt"; ctx.lineWidth = r * .5; ctx.strokeStyle = "#FF4D5E";
      ctx.beginPath(); ctx.moveTo(x - r * .6, y - r * .75); ctx.lineTo(x - r * .6, y); ctx.arc(x, y, r * .6, Math.PI, 0, true); ctx.lineTo(x + r * .6, y - r * .75); ctx.stroke();
      ctx.strokeStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(x - r * .6, y - r * .95); ctx.lineTo(x - r * .6, y - r * .62); ctx.moveTo(x + r * .6, y - r * .95); ctx.lineTo(x + r * .6, y - r * .62); ctx.stroke();
    } else if (kind === "shield"){
      ctx.fillStyle = "#5CF2FF"; ctx.lineWidth = Math.max(1, r * .14);
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x + r * .9, y - r * .8, x + r * .85, y - r * .3); ctx.quadraticCurveTo(x + r * .7, y + r * .6, x, y + r); ctx.quadraticCurveTo(x - r * .7, y + r * .6, x - r * .85, y - r * .3); ctx.quadraticCurveTo(x - r * .9, y - r * .8, x, y - r); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.moveTo(x - r * .1, y - r * .75); ctx.quadraticCurveTo(x - r * .6, y - r * .6, x - r * .6, y - r * .25); ctx.lineTo(x - r * .1, y - r * .25); ctx.closePath(); ctx.fill();
    } else if (kind === "boost"){
      ctx.fillStyle = "#FFB13D"; ctx.lineWidth = Math.max(1, r * .13);
      ctx.beginPath(); ctx.moveTo(x + r * .2, y - r); ctx.lineTo(x - r * .6, y + r * .15); ctx.lineTo(x - r * .02, y + r * .15); ctx.lineTo(x - r * .25, y + r); ctx.lineTo(x + r * .62, y - r * .2); ctx.lineTo(x + r * .05, y - r * .2); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (kind === "double"){
      ctx.font = Math.round(r * 1.15) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = Math.max(1, r * .22);
      ctx.strokeText("x2", x, y + r * .05); ctx.fillStyle = "#B6FF5C"; ctx.fillText("x2", x, y + r * .05);
    } else {
      ctx.fillStyle = "#FF5C7A"; ctx.lineWidth = Math.max(1, r * .13); heartPath(ctx, x, y + r * .05, r * .85); ctx.fill(); ctx.stroke();
    }
  }
  function drawPow(ctx, kind, x, y, r, ms){
    ctx.fillStyle = K.hexA(POW_COL[kind], .22); dot(ctx, x, y, r * 1.55 * (1 + .08 * Math.sin(ms / 200)));
    ctx.fillStyle = "rgba(255,255,255,.2)"; dot(ctx, x, y, r);
    ctx.strokeStyle = POW_COL[kind]; ctx.lineWidth = Math.max(1, r * .16); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(1, r * .1); ctx.beginPath(); ctx.arc(x, y, r * .8, ms / 300, ms / 300 + 1.1); ctx.stroke();
    drawIcon(ctx, kind, x, y, r * .6);
  }
  function drawPuff(ctx, x, y, w, ms, v, giant){
    const r = w * .5, by = y - r * 1.05 + Math.sin(ms / 420 + v * 9) * r * .07;
    const C = [[-r * .95, r * .25, r * .68], [r * .95, r * .25, r * .68], [0, -r * .1, r], [-r * .5, -r * .55, r * .62], [r * .55, -r * .45, r * .66]];
    const o = Math.max(1, r * .1);
    ctx.fillStyle = OL; C.forEach((p) => dot(ctx, x + p[0], by + p[1], p[2] + o));
    ctx.fillStyle = giant ? "#6C6299" : "#857BB0"; C.forEach((p) => dot(ctx, x + p[0], by + p[1], p[2]));
    ctx.fillStyle = giant ? "#8D83BE" : "#A69CD2"; dot(ctx, x - r * .5, by - r * .62, r * .42); dot(ctx, x + r * .1, by - r * .35, r * .55);
    if (r > 5){
      ctx.fillStyle = "#FFFFFF"; dot(ctx, x - r * .32, by + r * .05, r * .2); dot(ctx, x + r * .32, by + r * .05, r * .2);
      ctx.fillStyle = OL; dot(ctx, x - r * .3, by + r * .09, r * .1); dot(ctx, x + r * .34, by + r * .09, r * .1);
      ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1, r * .07); ctx.beginPath(); ctx.arc(x, by + r * .5, r * .13, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    }
  }
  function drawRock(ctx, x, y, w, ms, v){
    const r = w * .55, cy = y - r * .9, rot = ms / 1400 + v * 5;
    ctx.fillStyle = "#8C7F9E"; ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1, r * .1); ctx.lineJoin = "round"; ctx.beginPath();
    for (let k = 0; k < 9; k++){ const a = rot + k / 9 * TAU, q = r * (.82 + .18 * Math.sin(k * 2.3 + v * 7)); ctx.lineTo(x + Math.cos(a) * q, cy + Math.sin(a) * q); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#6E6382"; dot(ctx, x + Math.cos(rot) * r * .35, cy + Math.sin(rot) * r * .3, r * .2); dot(ctx, x + Math.cos(rot + 2.4) * r * .4, cy + Math.sin(rot + 2.4) * r * .35, r * .13);
    ctx.fillStyle = "rgba(255,255,255,.28)"; dot(ctx, x - r * .35, cy - r * .4, r * .22);
  }
  function drawHurdle(ctx, kind, x, y, w, hp, u, ms, st){
    ctx.strokeStyle = OL; ctx.lineJoin = "round"; const lw = Math.max(1, u * .02); ctx.lineWidth = lw;
    if (kind === "bar"){
      ctx.fillStyle = "#2B1E66"; rr(ctx, x - w, y - hp * 1.15, u * .05, hp * 1.15, u * .02); ctx.fill(); rr(ctx, x + w - u * .05, y - hp * 1.15, u * .05, hp * 1.15, u * .02); ctx.fill();
      ctx.fillStyle = K.hexA(st.neon2, .3); rr(ctx, x - w, y - hp * 1.2, w * 2, hp * .7, hp * .3); ctx.fill();
      ctx.fillStyle = st.neon2; rr(ctx, x - w, y - hp * 1.05, w * 2, hp * .38, hp * .19); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.8)"; rr(ctx, x - w * .96, y - hp * .98, w * 1.92, hp * .1, hp * .05); ctx.fill();
    } else if (kind === "rainbow"){
      const cols = ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CC8FF"], bw = hp * .2;
      ctx.lineWidth = bw; cols.forEach((col, k) => { ctx.strokeStyle = col; ctx.beginPath(); ctx.ellipse(x, y, Math.max(1, w - k * bw), Math.max(1, hp * 1.25 - k * bw), 0, Math.PI, TAU); ctx.stroke(); });
      ctx.fillStyle = "#FFFFFF"; [-1, 1].forEach((s) => { dot(ctx, x + s * (w - bw * 2), y - bw, bw * 1.8); dot(ctx, x + s * (w - bw * 3.3), y - bw * .5, bw * 1.3); });
    } else if (kind === "log" || kind === "logm"){
      ctx.fillStyle = "#8B5A2B"; rr(ctx, x - w, y - hp, w * 2, hp, hp * .5); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(60,30,10,.45)"; ctx.beginPath(); ctx.moveTo(x - w * .8, y - hp * .55); ctx.lineTo(x + w * .3, y - hp * .55); ctx.moveTo(x - w * .2, y - hp * .3); ctx.lineTo(x + w * .7, y - hp * .3); ctx.stroke();
      ctx.strokeStyle = OL; [-1, 1].forEach((s) => { ctx.fillStyle = "#D99A5B"; ctx.beginPath(); ctx.ellipse(x + s * (w - hp * .25), y - hp * .5, hp * .25, hp * .48, 0, 0, TAU); ctx.fill(); ctx.stroke(); });
      if (kind === "logm") [-.45, .2].forEach((p, k) => { const mx = x + w * p, cap = hp * (.42 - k * .08); ctx.fillStyle = "#F4E6C8"; ctx.fillRect(mx - cap * .25, y - hp - cap * .9, cap * .5, cap); ctx.fillStyle = "#FF4D5E"; ctx.beginPath(); ctx.ellipse(mx, y - hp - cap * .9, cap, cap * .65, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#FFFFFF"; dot(ctx, mx - cap * .35, y - hp - cap * 1.15, cap * .14); dot(ctx, mx + cap * .3, y - hp - cap * 1.25, cap * .12); });
    } else if (kind === "bale"){
      const bw = w * .48;
      [-1, 1].forEach((s) => { const bx = x + s * w * .5; ctx.fillStyle = "#F2C94C"; rr(ctx, bx - bw, y - hp * 1.1, bw * 2, hp * 1.1, hp * .2); ctx.fill(); ctx.stroke(); ctx.strokeStyle = "rgba(160,110,20,.5)"; for (let k = 1; k < 4; k++){ ctx.beginPath(); ctx.moveTo(bx - bw + k * bw / 2, y - hp * 1.05); ctx.lineTo(bx - bw + k * bw / 2, y - hp * .05); ctx.stroke(); } ctx.strokeStyle = OL; });
    } else {
      const n = Math.max(3, Math.round(w / (u * .085))), pw = (w * 2) / n;
      ctx.fillStyle = "#FFFFFF";
      rr(ctx, x - w, y - hp * .78, w * 2, hp * .14, 1); ctx.fill(); ctx.stroke(); rr(ctx, x - w, y - hp * .38, w * 2, hp * .14, 1); ctx.fill(); ctx.stroke();
      for (let k = 0; k < n; k++){ const px = x - w + k * pw + pw * .18, pwid = pw * .64; ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px, y - hp); ctx.lineTo(px + pwid / 2, y - hp * 1.25); ctx.lineTo(px + pwid, y - hp); ctx.lineTo(px + pwid, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
  }
  /** Checkpoint arch, finish arch (checkered, with flags) or a rainbow deco arch for the finale. */
  function drawArch(ctx, kind, x, y, u, ms, st){
    const half = u * 1.2;
    if (kind === "deco"){
      const cols = ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CC8FF", "#B39CFF"];
      ctx.lineWidth = Math.max(1, u * .06); cols.forEach((col, k) => { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x, y, half + u * .1 - k * u * .06, Math.PI, TAU); ctx.stroke(); });
      return;
    }
    const fin = kind === "finish", hgt = u * (fin ? 1.45 : 1.25), pw = u * (fin ? .12 : .09), lw = Math.max(1, u * .02);
    ctx.strokeStyle = OL; ctx.lineWidth = lw;
    [-1, 1].forEach((s) => {
      const px = x + s * half - pw / 2;
      ctx.fillStyle = fin ? "#FFFFFF" : st.neon; rr(ctx, px, y - hgt, pw, hgt, pw * .3); ctx.fill(); ctx.stroke();
      if (fin && u > 12){ ctx.fillStyle = OL; const n = 10; for (let k = 0; k < n; k++) for (let q = 0; q < 2; q++) if ((k + q) % 2) ctx.fillRect(px + q * pw / 2, y - hgt + k * hgt / n, pw / 2, hgt / n); }
    });
    const by = y - hgt - u * .26, bh = u * .3;
    ctx.fillStyle = "rgba(26,11,69,.9)"; rr(ctx, x - half - pw, by, (half + pw) * 2, bh, u * .06); ctx.fill();
    ctx.strokeStyle = fin ? st.accent : st.neon; ctx.lineWidth = Math.max(1, u * .025); ctx.stroke();
    if (fin && u > 12){ ctx.fillStyle = "rgba(255,255,255,.9)"; const n = 24, cw = (half + pw) * 2 / n; for (let k = 0; k < n; k++){ if (k % 2 === 0) ctx.fillRect(x - half - pw + k * cw, by + bh * .06, cw, bh * .16); else ctx.fillRect(x - half - pw + k * cw, by + bh * .78, cw, bh * .16); } }
    for (let k = 0; k < 9; k++){ const lx = x - half + k * half / 4; ctx.fillStyle = (k + Math.floor(ms / 400)) % 2 ? st.accent : "#FFFFFF"; ctx.globalAlpha *= .9; dot(ctx, lx, by + bh + u * .03, u * .022); ctx.globalAlpha /= .9; }
    if (u > 22){
      ctx.font = Math.round(u * (fin ? .17 : .14)) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = fin ? "#FFE45C" : "#FFFFFF"; ctx.fillText(fin ? "Finish" : "Checkpoint", x, by + bh * .52);
    }
    if (fin) [-1, 1].forEach((s) => {
      const fx = x + s * half, top = by - u * .45, wv = Math.sin(ms / 260 + s);
      ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1, u * .025); ctx.beginPath(); ctx.moveTo(fx, by); ctx.lineTo(fx, top); ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(fx, top); ctx.quadraticCurveTo(fx + s * u * .2, top + wv * u * .04, fx + s * u * .38, top + u * .02); ctx.lineTo(fx + s * u * .38, top + u * .22); ctx.quadraticCurveTo(fx + s * u * .2, top + u * .2 + wv * u * .04, fx, top + u * .2); ctx.closePath(); ctx.fill(); ctx.lineWidth = Math.max(1, u * .015); ctx.stroke();
      ctx.fillStyle = OL; for (let k = 0; k < 4; k++) for (let q = 0; q < 2; q++) if ((k + q) % 2) ctx.fillRect(Math.min(fx, fx + s * u * .38) + k * u * .095, top + u * .02 + q * u * .1, u * .095, u * .1);
    });
  }
  function drawSign(ctx, x, y, u, st){
    ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1, u * .02);
    ctx.fillStyle = "#2B1E66"; ctx.fillRect(x - u * .02, y - u * .6, u * .04, u * .6);
    ctx.fillStyle = st.neon2; rr(ctx, x - u * .3, y - u * .92, u * .6, u * .36, u * .07); ctx.fill(); ctx.stroke();
    if (u > 16){
      ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(x - u * .2, y - u * .66); ctx.lineTo(x - u * .14, y - u * .84); ctx.lineTo(x - u * .08, y - u * .66); ctx.closePath(); ctx.fill();
      ctx.font = Math.round(u * .12) + "px " + K.FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("Jump!", x + u * .06, y - u * .74);
    }
  }

  /* ---------- scenery beside the path (bottom-center at x,y; u = ribbon half-width at that distance) ---------- */
  const SCEN = {
    planet(ctx, x, y, u, v, ms, st){
      const r = u * (.16 + v * .16), cy = y - u * (.7 + v * .9) + Math.sin(ms / 900 + v * 9) * u * .04;
      ctx.fillStyle = [st.neon2, st.accent, "#7C8CFF", "#FF8A5C"][Math.floor(v * 4) % 4]; dot(ctx, x, cy, r);
      ctx.fillStyle = "rgba(10,6,40,.28)"; ctx.beginPath(); ctx.arc(x, cy, r, -.9, 2.2); ctx.quadraticCurveTo(x + r * .1, cy + r * .1, x + Math.cos(-.9) * r, cy + Math.sin(-.9) * r); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.5)"; dot(ctx, x - r * .4, cy - r * .4, r * .2);
      if (v > .35){ ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = Math.max(1, r * .12); ctx.beginPath(); ctx.ellipse(x, cy, r * 1.75, r * .42, -.3, 0, TAU); ctx.stroke(); }
    },
    crystal(ctx, x, y, u, v, ms, st){
      const hs = [.75, 1, .55].map((h) => h * u * (.7 + v * .5)), ws = [.1, .13, .09].map((w) => w * u), xs = [-.14, 0, .15].map((d) => x + d * u);
      for (let k = 0; k < 3; k++){ ctx.fillStyle = K.hexA(k === 1 ? st.neon : st.neon2, .55); ctx.beginPath(); ctx.moveTo(xs[k] - ws[k], y); ctx.lineTo(xs[k], y - hs[k]); ctx.lineTo(xs[k] + ws[k], y); ctx.closePath(); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = Math.max(1, u * .012); ctx.stroke(); }
    },
    beacon(ctx, x, y, u, v, ms, st){
      ctx.fillStyle = "#3A2B85"; ctx.fillRect(x - u * .02, y - u * .85, u * .04, u * .85);
      const p = .6 + .4 * Math.sin(ms / 500 + v * 6);
      ctx.fillStyle = K.hexA(st.neon, .25 * p); dot(ctx, x, y - u * .88, u * .2); ctx.fillStyle = st.neon; dot(ctx, x, y - u * .88, u * .07);
    },
    cloud(ctx, x, y, u, v, ms, st){
      const s = u * (.8 + v * .6), by = y - s * .12 + Math.sin(ms / 1200 + v * 7) * s * .03;
      ctx.fillStyle = "#CFE4FA"; dot(ctx, x - s * .3, by, s * .24); dot(ctx, x + s * .3, by, s * .22); dot(ctx, x, by + s * .02, s * .26);
      ctx.fillStyle = "#FFFFFF"; dot(ctx, x - s * .32, by - s * .06, s * .22); dot(ctx, x + s * .28, by - s * .08, s * .2); dot(ctx, x, by - s * .2, s * .28);
    },
    cloudlet(ctx, x, y, u, v, ms){
      const s = u * .45, by = y - u * (.4 + v * .8);
      ctx.fillStyle = "rgba(255,255,255,.92)"; dot(ctx, x - s * .3, by, s * .25); dot(ctx, x + s * .25, by, s * .22); dot(ctx, x, by - s * .14, s * .3);
    },
    balloon(ctx, x, y, u, v, ms, st){
      const s = u * (.7 + v * .4), by = y - u * (1.2 + v * .7) + Math.sin(ms / 900 + v * 8) * u * .06;
      ctx.strokeStyle = "rgba(26,11,69,.6)"; ctx.lineWidth = Math.max(1, s * .015); ctx.beginPath(); ctx.moveTo(x - s * .2, by + s * .15); ctx.lineTo(x - s * .07, by + s * .45); ctx.moveTo(x + s * .2, by + s * .15); ctx.lineTo(x + s * .07, by + s * .45); ctx.stroke();
      ctx.fillStyle = "#B5793F"; ctx.fillRect(x - s * .08, by + s * .43, s * .16, s * .12);
      const cols = [[st.accent, "#FFE45C"], ["#5CC8FF", "#FFFFFF"], ["#FF8A5C", "#FFE45C"]][Math.floor(v * 3) % 3];
      ctx.fillStyle = cols[0]; ctx.beginPath(); ctx.ellipse(x, by - s * .05, s * .3, s * .34, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = cols[1]; ctx.beginPath(); ctx.ellipse(x, by - s * .05, s * .12, s * .34, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.35)"; dot(ctx, x - s * .15, by - s * .2, s * .06);
    },
    reeds(ctx, x, y, u, v, ms, st, wind){
      const sw = Math.sin(ms / 700 + v * 9) * u * (wind ? .06 : .03);
      ctx.strokeStyle = "#2F8A3E"; ctx.lineWidth = Math.max(1, u * .025); ctx.lineCap = "round";
      for (let k = -2; k <= 2; k++){ const h = u * (.35 + ((k + 2) * 37 % 5) * .05); ctx.beginPath(); ctx.moveTo(x + k * u * .04, y); ctx.quadraticCurveTo(x + k * u * .05, y - h * .6, x + k * u * .07 + sw, y - h); ctx.stroke(); }
      ctx.fillStyle = "#7A4A25"; [-1, 1].forEach((k) => { rr(ctx, x + k * u * .07 + sw - u * .025, y - u * .55, u * .05, u * .14, u * .025); ctx.fill(); });
    },
    lily(ctx, x, y, u, v){
      ctx.fillStyle = "#3FAE58"; ctx.beginPath(); ctx.ellipse(x, y, u * .2, u * .06, 0, .3, TAU - .1); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
      if (v > .4){ ctx.fillStyle = "#FF9EC4"; for (let k = 0; k < 5; k++){ const a = k / 5 * TAU; dot(ctx, x + Math.cos(a) * u * .035, y - u * .04 + Math.sin(a) * u * .02, u * .03); } ctx.fillStyle = "#FFE45C"; dot(ctx, x, y - u * .04, u * .018); }
    },
    lantern(ctx, x, y, u, v, ms){
      ctx.fillStyle = "#5A3A22"; ctx.fillRect(x - u * .02, y - u * .8, u * .04, u * .8); ctx.fillRect(x - u * .02, y - u * .8, u * .14, u * .025);
      const p = .7 + .3 * Math.sin(ms / 900 + v * 5);
      ctx.fillStyle = "rgba(255,210,120," + (.25 * p) + ")"; dot(ctx, x + u * .11, y - u * .68, u * .18);
      ctx.fillStyle = "#FFD27A"; rr(ctx, x + u * .07, y - u * .74, u * .08, u * .11, u * .02); ctx.fill();
    },
    tree(ctx, x, y, u, v, ms, st, wind){
      const sw = Math.sin(ms / 900 + v * 7) * (wind ? .08 : .035), s = u * (.8 + v * .5);
      ctx.fillStyle = "#8A5A34"; ctx.fillRect(x - s * .035, y - s * .5, s * .07, s * .5);
      ctx.save(); ctx.translate(x, y - s * .5); ctx.rotate(sw);
      ctx.fillStyle = ["#FF6B9E", "#FFB347", "#8FE07A", "#7CCBFF", "#B39CFF"][Math.floor(v * 5) % 5]; dot(ctx, 0, -s * .22, s * .3);
      ctx.fillStyle = "rgba(255,255,255,.3)"; dot(ctx, -s * .1, -s * .32, s * .1); ctx.restore();
    },
    flower(ctx, x, y, u, v){
      const s = u * .35; ctx.strokeStyle = "#3E9A47"; ctx.lineWidth = Math.max(1, s * .06); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s); ctx.stroke();
      ctx.fillStyle = ["#FF6B9E", "#FFFFFF", "#B39CFF", "#FF8A5C"][Math.floor(v * 4) % 4]; for (let k = 0; k < 5; k++){ const a = k / 5 * TAU; dot(ctx, x + Math.cos(a) * s * .16, y - s + Math.sin(a) * s * .16, s * .12); }
      ctx.fillStyle = "#FFE45C"; dot(ctx, x, y - s, s * .09);
    },
    bush(ctx, x, y, u, v){ const s = u * (.3 + v * .2); ctx.fillStyle = "#4FA83F"; dot(ctx, x - s * .45, y - s * .3, s * .38); dot(ctx, x + s * .45, y - s * .3, s * .36); ctx.fillStyle = "#5DBB4A"; dot(ctx, x, y - s * .5, s * .48); ctx.fillStyle = "rgba(255,255,255,.2)"; dot(ctx, x - s * .15, y - s * .7, s * .14); },
    bigtree(ctx, x, y, u, v, ms, st, wind){
      const s = u * (.9 + v * .5), sw = Math.sin(ms / 1100 + v * 6) * s * (wind ? .05 : .02);
      ctx.fillStyle = "#5C3A1E"; ctx.fillRect(x - s * .07, y - s * 1.5, s * .14, s * 1.5);
      ctx.fillStyle = "#1F6B3A"; dot(ctx, x - s * .3 + sw, y - s * 1.5, s * .38); dot(ctx, x + s * .3 + sw, y - s * 1.45, s * .36); ctx.fillStyle = "#2A8048"; dot(ctx, x + sw, y - s * 1.75, s * .42);
      if (v > .45){
        const hy = y - s * .95;
        ctx.fillStyle = "#C98A4B"; ctx.fillRect(x - s * .22, hy, s * .44, s * .26);
        ctx.fillStyle = "#8A4B2A"; ctx.beginPath(); ctx.moveTo(x - s * .28, hy); ctx.lineTo(x, hy - s * .2); ctx.lineTo(x + s * .28, hy); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#FFD27A"; ctx.fillRect(x - s * .07, hy + s * .07, s * .12, s * .1);
        ctx.fillStyle = "#8A5A34"; ctx.fillRect(x - s * .3, hy + s * .26, s * .6, s * .04);
      }
    },
    fern(ctx, x, y, u, v, ms, st, wind){
      const s = u * (.3 + v * .15), sw = Math.sin(ms / 800 + v * 5) * (wind ? .2 : .08);
      ctx.strokeStyle = "#4CB35A"; ctx.lineWidth = Math.max(1, s * .08); ctx.lineCap = "round";
      for (let k = -2; k <= 2; k++){ const a = k * .45 + sw - Math.PI / 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * s * .6, y + Math.sin(a) * s * .9, x + Math.cos(a + k * .2) * s, y + Math.sin(a + .3) * s * .8); ctx.stroke(); }
    },
    mushroom(ctx, x, y, u, v, ms){
      const s = u * (.22 + v * .12);
      ctx.fillStyle = "rgba(255,120,140," + (.18 + .1 * Math.sin(ms / 700 + v * 9)) + ")"; dot(ctx, x, y - s * .7, s * .9);
      ctx.fillStyle = "#F4E6C8"; ctx.fillRect(x - s * .13, y - s * .6, s * .26, s * .6);
      ctx.fillStyle = "#FF4D5E"; ctx.beginPath(); ctx.ellipse(x, y - s * .6, s * .45, s * .35, 0, Math.PI, TAU); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFFFFF"; dot(ctx, x - s * .18, y - s * .78, s * .07); dot(ctx, x + s * .15, y - s * .82, s * .06);
    },
    pinwheel(ctx, x, y, u, v, ms, st, wind){
      const s = u * (.8 + v * .4), hy = y - s;
      ctx.fillStyle = "#E9E2F5"; ctx.fillRect(x - s * .02, hy, s * .04, s);
      const rot = ms / (wind ? 260 : 520) * (v > .5 ? 1 : -1) + v * 6, cols = [st.neon2, "#5CC8FF", "#FFE45C", "#7BD15C"];
      for (let k = 0; k < 4; k++){ const a = rot + k * Math.PI / 2; ctx.fillStyle = cols[k]; ctx.beginPath(); ctx.moveTo(x, hy); ctx.lineTo(x + Math.cos(a) * s * .3, hy + Math.sin(a) * s * .3); ctx.lineTo(x + Math.cos(a + .9) * s * .2, hy + Math.sin(a + .9) * s * .2); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = "#FFFFFF"; dot(ctx, x, hy, s * .035);
    },
    tulips(ctx, x, y, u, v){
      const s = u * .3; ctx.strokeStyle = "#3E9A47"; ctx.lineWidth = Math.max(1, s * .07);
      [-1, 0, 1].forEach((k) => { const tx = x + k * s * .3, h = s * (.8 + ((k + 1) % 2) * .2); ctx.beginPath(); ctx.moveTo(tx, y); ctx.lineTo(tx, y - h); ctx.stroke(); ctx.fillStyle = ["#FF5C8A", "#FFE45C", "#FF8A5C"][(k + 1 + Math.floor(v * 3)) % 3]; ctx.beginPath(); ctx.moveTo(tx - s * .12, y - h); ctx.lineTo(tx - s * .12, y - h - s * .22); ctx.lineTo(tx - s * .04, y - h - s * .13); ctx.lineTo(tx, y - h - s * .24); ctx.lineTo(tx + s * .04, y - h - s * .13); ctx.lineTo(tx + s * .12, y - h - s * .22); ctx.lineTo(tx + s * .12, y - h); ctx.quadraticCurveTo(tx, y - h + s * .08, tx - s * .12, y - h); ctx.fill(); });
    },
    daisies(ctx, x, y, u, v){
      const s = u * .26;
      for (let k = 0; k < 4; k++){ const dx = x + (k - 1.5) * s * .35, dy = y - s * (.2 + (k % 2) * .15); ctx.fillStyle = "#FFFFFF"; for (let p = 0; p < 6; p++){ const a = p / 6 * TAU; dot(ctx, dx + Math.cos(a) * s * .08, dy + Math.sin(a) * s * .08, s * .06); } ctx.fillStyle = "#FFD23F"; dot(ctx, dx, dy, s * .05); }
    },
  };

  /* ---------- sky: parallax layers per world (far layer moves slowest) ---------- */
  function ridge(ctx, W, baseY, amp, period, phase, color, bottom, pointy){
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, bottom);
    for (let x = 0; x <= W + 10; x += 10){ const u = (x + phase) / period; const f = pointy ? 1 - Math.abs(((u % 1) + 1) % 1 * 2 - 1) : .55 + .3 * Math.sin(u * TAU) + .15 * Math.sin(u * TAU * 2.7 + 1); ctx.lineTo(x, baseY - amp * (pointy ? f * (.75 + .25 * Math.sin(u * 2.1)) : f)); }
    ctx.lineTo(W, bottom); ctx.closePath(); ctx.fill();
  }
  function drawSkyLayers(ctx, W, H, HZ, st, ms, off, wind){
    const w = st.world, th = st.th, plain = st.plain, bot = HZ + H * .05;
    const wrap = (x, p) => ((x % p) + p) % p;
    if (w === "space"){
      if (!plain){ glowBlob(ctx, wrap(W * .3 - off * .08, W * 1.4) - W * .2, HZ - H * .24, H * .4, th.neon2, .18); glowBlob(ctx, wrap(W * .85 - off * .08, W * 1.4) - W * .2, HZ - H * .1, H * .32, th.neon, .12); }
      const px = wrap(W * .76 - off * .16, W * 1.5) - W * .25, py = HZ - H * .2, r = H * .1;
      ctx.fillStyle = th.neon2; dot(ctx, px, py, r); ctx.save(); ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.clip(); ctx.fillStyle = "rgba(20,8,60,.35)"; dot(ctx, px + r * .45, py + r * .35, r); ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(px - r, py - r * .3, r * 2, r * .12); ctx.fillRect(px - r, py + r * .1, r * 2, r * .08); ctx.restore();
      ctx.strokeStyle = K.hexA(th.accent, .85); ctx.lineWidth = r * .1; ctx.beginPath(); ctx.ellipse(px, py, r * 1.8, r * .38, -.25, 0, TAU); ctx.stroke();
      if (!plain){ ctx.fillStyle = "#CFC6FF"; dot(ctx, wrap(W * .18 - off * .22, W * 1.5) - W * .25, HZ - H * .32, H * .03); }
      ridge(ctx, W, HZ + 2, H * .05, W * .35, off * .5, "#160C40", bot, true);
    } else if (w === "sky"){
      glowBlob(ctx, W * .8, HZ - H * .28, H * .22, "#FFF3B0", .55); ctx.fillStyle = "#FFF7D1"; dot(ctx, W * .8, HZ - H * .28, H * .06);
      const drift = ms * (wind ? .02 : .006);
      for (let k = 0; k < 4; k++){ const x = wrap(k * W * .42 - off * .4 - drift, W * 1.7) - W * .35, y = H * (.12 + (k % 2) * .1); ctx.fillStyle = "rgba(255,255,255,.85)"; dot(ctx, x, y, H * .05); dot(ctx, x + H * .06, y + H * .01, H * .04); dot(ctx, x - H * .06, y + H * .015, H * .035); }
      ctx.fillStyle = "rgba(255,255,255,.95)"; for (let k = 0; k < 14; k++){ const x = wrap(k * W * .1 - off * .15, W * 1.4) - W * .2; dot(ctx, x, HZ + H * .01, H * (.045 + (k % 3) * .015)); }
    } else if (w === "river"){
      glowBlob(ctx, W * .3, HZ - H * .1, H * .25, "#FFE9A8", .35);
      ridge(ctx, W, HZ - H * .02, H * .2, W * .3, off * .2, plain ? "#5C7F8A" : "#2F6E8C", bot, true);
      ridge(ctx, W, HZ + 2, H * .07, W * .5, off * .45, "#2A8C6E", bot, false);
    } else if (w === "hills"){
      if (!plain){ const cx = wrap(W * .5 - off * .1, W * 1.6) - W * .3; ["#FF6B6B", "#FFB347", "#FFE45C", "#7BD15C", "#5CC8FF", "#B39CFF"].forEach((col, k) => { ctx.strokeStyle = K.hexA(col, .4); ctx.lineWidth = H * .025; ctx.beginPath(); ctx.arc(cx, HZ + H * .02, H * (.42 - k * .025), Math.PI, TAU); ctx.stroke(); }); }
      ridge(ctx, W, HZ - H * .01, H * .12, W * .45, off * .2, plain ? "#8A7F99" : "#9A6BD0", bot, false);
      ridge(ctx, W, HZ + 2, H * .07, W * .3, off * .45, plain ? "#8FA08A" : "#E58FB8", bot, false);
    } else if (w === "treehouse"){
      ridge(ctx, W, HZ - H * .02, H * .18, W * .12, off * .2, "#174A2E", bot, false);
      ctx.fillStyle = "#0F3520"; for (let k = 0; k < 9; k++){ const x = wrap(k * W * .16 - off * .45, W * 1.44) - W * .2; ctx.fillRect(x - W * .006, HZ - H * .2, W * .012, H * .22); dot(ctx, x, HZ - H * .22, H * .06); }
      if (!plain) for (let k = 0; k < 18; k++){ const fx = wrap(k * 97.3 + Math.sin(ms / 2000 + k) * 30 - off * .3, W), fy = HZ - H * (.05 + (k * 37 % 30) / 100) + Math.sin(ms / 1500 + k * 2) * H * .02, p = .5 + .5 * Math.sin(ms / 700 + k * 1.7); ctx.fillStyle = "rgba(220,255,120," + (.15 + .35 * p) + ")"; dot(ctx, fx, fy, H * .006 * (1 + p)); }
    } else {
      glowBlob(ctx, W * .2, HZ - H * .3, H * .2, "#FFF3B0", .5); ctx.fillStyle = "#FFF7D1"; dot(ctx, W * .2, HZ - H * .3, H * .05);
      ridge(ctx, W, HZ - H * .01, H * .1, W * .5, off * .2, plain ? "#7F9A9A" : "#4FA3A0", bot, false);
      if (!plain) for (let k = 0; k < 4; k++){ const x = wrap(k * W * .37 - off * .3, W * 1.48) - W * .24, hy = HZ - H * .16, s = H * .05; ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.fillRect(x - 1, hy, 2.5, H * .15); const rot = ms / (wind ? 300 : 700) + k; for (let q = 0; q < 4; q++){ const a = rot + q * Math.PI / 2; ctx.fillStyle = [st.neon2, "#5CC8FF", "#FFE45C", "#FFFFFF"][q]; ctx.beginPath(); ctx.moveTo(x, hy); ctx.lineTo(x + Math.cos(a) * s, hy + Math.sin(a) * s); ctx.lineTo(x + Math.cos(a + .9) * s * .65, hy + Math.sin(a + .9) * s * .65); ctx.closePath(); ctx.fill(); } }
      ridge(ctx, W, HZ + 2, H * .06, W * .32, off * .45, plain ? "#8FA08A" : "#6FCF7C", bot, false);
    }
    // haze at the horizon so the sky melts into the fogged far road
    const g = ctx.createLinearGradient(0, HZ - H * .12, 0, HZ + H * .02);
    g.addColorStop(0, K.hexA(st.fog, 0)); g.addColorStop(1, K.hexA(st.fog, w === "space" ? .7 : .9)); ctx.fillStyle = g; ctx.fillRect(0, HZ - H * .12, W, H * .14);
    ctx.fillStyle = st.fog; ctx.fillRect(0, HZ + H * .02 - 1, W, H);
  }

  /* ================= the game ================= */
  function createGame(c, canvas, hud, onEnd, still){
    const tour = still ? null : tourOf(c);   // the snapshot always shows c.world
    let wc = c, st = makeStyle(c);           // wc = the config of the world on screen (c with this level's world on a tour)
    const f = st.f, ctx = canvas.getContext("2d");
    const nLv = clamp(Math.round(+c.levels || 3), 1, tour ? Math.min(6, Math.max(5, tour.length)) : 5);
    const fade = tour ? fader(.45) : null;
    /** Touring: switch the whole look (sky, ribbon, ground, scenery, hurdles, fog, palette) to level lv's world. */
    function setWorld(lv){ if (!tour) return; wc = Object.assign({}, c, { world:tour[(lv - 1) % tour.length] }); st = makeStyle(wc); }
    const levelTitle = (lv) => "Level " + lv + (tour ? " · " + st.th.name : "");
    const startAt = clamp(Math.round(+c.startAt || 0), 0, nLv - 1);   // c.startAt: 0-based level to start on (levels are 1-based here)
    const size = clamp(+c.size || 1, .75, 1.35);
    const heroKind = HEROES.includes(c.hero) ? c.hero : "rocket";
    const obsKind = c.obstacle === "rock" ? "rock" : "puff";
    const itemKind = c.item === "gem" ? "gem" : "star";
    const calm = f.calm ? .85 : 1, noShake = reduceMotion(), touchy = coarse();
    const root = hud && hud.root;
    let W = 1, H = 1, D = 1, ui = 1, fit = null;
    const resize = (w, h) => { W = w; H = h; const cw = canvas.clientWidth || canvas.getBoundingClientRect().width || w; D = w / Math.max(1, cw); ui = D * clamp(cw / 760, .62, 1.15); };
    if (still){ const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.max(2, Math.round((r.width || 320) * d)); canvas.height = Math.max(2, Math.round((r.height || 200) * d)); resize(canvas.width, canvas.height); }
    else fit = K.fitCanvas(canvas, resize);

    /* ----- state (exposed as run().st; drive it from the console, e.g. st.hero.z = st.track.finishI * 200 - 2000) ----- */
    const G = { paused:false, phase:"intro", level:1, levels:nLv, score:0, shown:0, hearts:3, time:0, limit:0, totalStars:0, lastStars:0,
      combo:0, mult:1, comboT:0, hits:0, got:0, introT:Infinity, clearT:0, endT:0, ended:false, finale:false, ms:0, t:0, sky:0, shake:0, tipT:7,
      pow:{ shield:0, magnet:0, boost:0, double:0 }, padT:0, track:null, cruise:20, result:null, stopped:false };
    const hero = G.hero = { z:0, x:0, vx:0, h:0, vh:0, air:false, speed:0, tilt:0, squash:0, hurt:0, invul:0, fall:0, fallKind:"", fallDir:1, run:0, jumpBuf:0, rx:0, ry:0, rw:100, sx:0, sy:0, top:0 };
    const pops = K.popups(), big = K.popups(), parts = K.particles();
    let streaks = [], shower = [], gusts = [];
    const A = { x1:new Float32Array(DRAW), y1:new Float32Array(DRAW), w1:new Float32Array(DRAW), x2:new Float32Array(DRAW), y2:new Float32Array(DRAW), w2:new Float32Array(DRAW), ok:new Uint8Array(DRAW) };

    const segAt = (z) => { const s = G.track.segs; return s[clamp(Math.floor(z / SEG), 0, s.length - 1)]; };
    const isGap = (z) => { const s = G.track.segs[Math.floor(z / SEG)]; return !!(s && s.gap); };
    const objX = (o) => o.move ? o.bx + Math.sin(G.t * o.ms + o.ph) * o.amp : o.x;
    const hint = (lv) => lv === nLv && nLv > 1 ? "Last level! A star shower waits at the end." : ["Steer and grab the " + (itemKind === "gem" ? "gems" : "stars") + "!", "Jump over the gaps!", "Watch out, some " + (obsKind === "rock" ? "rocks" : "clouds") + " move!", "Faster and twistier!", "The grand path!", "The twistiest path yet!"][lv - 1];

    function startLevel(lv, seed){
      G.level = lv; setWorld(lv);
      G.track = buildTrack(lv, nLv, c, seeded(seed != null ? seed : (Date.now() % 1e6) + lv * 7919), st);
      G.cruise = (22 + 2.6 * (lv - 1)) * K.speedMult(c) * calm;
      G.limit = G.time = Math.ceil(G.track.finishI / G.cruise * 1.2 + 8);   // + 6 s at each checkpoint
      G.hits = 0; G.got = 0; G.finale = false; G.clearT = 0; G.padT = 0; shower = [];
      for (const k in G.pow) G.pow[k] = 0;
      Object.assign(hero, { z:G.track.startZ, x:0, vx:0, h:0, vh:0, air:false, speed:0, tilt:0, squash:0, hurt:0, invul:0, fall:0, jumpBuf:0 });
      if (ptr) ptr.target = null;
    }

    /* ----- scoring, combo and events ----- */
    function addPts(base, color){
      const p = base * G.mult * (G.pow.double > 0 ? 2 : 1); G.score += p;
      pops.add(hero.sx + (Math.random() - .5) * 24 * ui, hero.top - 6 * ui, "+" + p, color || (G.pow.double > 0 ? "#B6FF5C" : "#FFE45C"));
      return p;
    }
    let bigY = 0;
    const say = (text, color) => { bigY = (bigY + 1) % 2; big.add(W / 2, H * (.3 + bigY * .07), text, color || "#FFFFFF"); };
    function addCombo(n){
      G.combo += n; G.comboT = 3.2;
      const m = Math.min(5, 1 + Math.floor(G.combo / 5));
      if (m > G.mult){ G.mult = m; say("Combo x" + m + "!", "#FFE45C"); }
    }
    function breakCombo(){ G.combo = 0; G.mult = 1; G.comboT = 0; }
    function jump(){
      if (G.phase !== "play" || hero.fall > 0) return;
      if (hero.air){ hero.jumpBuf = .18; return; }
      hero.air = true; hero.vh = JUMP_V; hero.squash = -.7;
      parts.burst(hero.sx, hero.sy, "rgba(255,255,255,.8)", 6, .5 * ui);
    }
    function land(){
      hero.h = 0; hero.vh = 0; hero.air = false; hero.squash = 1;
      parts.burst(hero.sx, hero.sy, "rgba(255,255,255,.7)", 8, .6 * ui);
      if (hero.jumpBuf > 0){ hero.jumpBuf = 0; jump(); }
    }
    function bump(o){
      o.done = true; o.hitT = 1;
      G.hits++; G.hearts--; hero.hurt = 1; hero.invul = 1.6; hero.speed *= .45; G.shake = 1;
      breakCombo(); parts.burst(hero.sx, hero.top + 20 * ui, "#FFFFFF", 14, ui);
      say(G.hearts > 0 ? "Oops! Bumped" : "So close!", "#FFFFFF");
      if (G.hearts <= 0) lose("hearts");
    }
    function startFall(kind){
      hero.fall = .001; hero.fallKind = kind; hero.fallDir = Math.sign(hero.x) || 1; hero.speed = 0;
      G.hits++; G.hearts--; breakCombo(); say("Whoops!", "#FFFFFF");
    }
    function respawn(){
      if (G.hearts <= 0){ hero.fall = 1; lose("hearts"); return; }
      const segs = G.track.segs, z0 = hero.z;
      let i = Math.floor(hero.z / SEG) + 1; while (segs[i] && segs[i].gap) i++;
      hero.z = Math.min(segs.length - 1, i + 3) * SEG;
      crossTriggers(z0, hero.z);
      Object.assign(hero, { x:0, vx:0, h:0, vh:0, air:false, fall:0, invul:2, speed:G.cruise * .5 });
      if (ptr.target != null) ptr.target = 0;
      say("Back on the path!", "#FFFFFF");
    }
    function power(o){
      o.done = true;
      if (o.p === "heart"){ if (G.hearts < 3){ G.hearts++; } else addPts(100); }
      else { G.pow[o.p] = POW_MAX[o.p]; if (o.p === "boost") hero.invul = Math.max(hero.invul, POW_MAX.boost); }
      say(POW_NAME[o.p], POW_COL[o.p]); addPts(25); addCombo(1);
      parts.burst(hero.sx, hero.top + 10 * ui, POW_COL[o.p], 22, 1.2 * ui);
    }
    function touch(o){
      const dx = Math.abs(hero.x - objX(o));
      if (o.k === "item"){
        if (dx < .32 + (G.pow.magnet > 0 ? .45 : 0) && Math.abs(hero.h - o.h) < .5){
          o.done = true; G.got++; addCombo(1); addPts(10);
          parts.burst(hero.sx, hero.top + 14 * ui, itemKind === "gem" ? "#7CD8FF" : "#FFE45C", 10, .8 * ui);
        }
      } else if (o.k === "pow"){ if (dx < .38 && Math.abs(hero.h - o.h) < .65) power(o); }
      else if (o.k === "obs" || o.k === "hurdle"){
        const w = o.w + (o.k === "hurdle" ? HW * .5 : HW);
        if (dx < w && hero.h < o.ht){
          if (G.pow.boost > 0 || hero.invul > 0){ o.done = true; o.hitT = 1; if (G.pow.boost > 0) say("Whoosh!", "#FFB13D"); return; }
          if (G.pow.shield > 0){ G.pow.shield = 0; o.done = true; o.hitT = 1; hero.invul = 1; say("Shield saved you!", "#5CF2FF"); parts.burst(hero.sx, hero.top + 20 * ui, "#5CF2FF", 18, ui); return; }
          bump(o);
        } else if (dx < w && hero.h >= o.ht){ say("Nice jump!", "#7DFFEA"); addPts(20); addCombo(1); }
        else if (dx < w + .2 && hero.h < o.ht){ say("Near miss!", "#FF9EC4"); addPts(15); addCombo(1); }
      }
      else if (o.k === "arch"){ o.done = true; G.time += 6; addPts(100); say("Checkpoint +6s", st.neon); parts.burst(W / 2, H * .45, st.neon, 24, 1.4 * ui); }
      else if (o.k === "finale"){ o.done = true; G.finale = true; if (root) K.banner(root, "Final sprint!", "Grab the star shower!", 1500); }
      else if (o.k === "finish"){ o.done = true; finishLevel(); }
    }
    function cross(z0, z1){
      const segs = G.track.segs, i0 = Math.max(0, Math.floor(z0 / SEG)), i1 = Math.min(segs.length - 1, Math.floor(z1 / SEG));
      for (let i = i0; i <= i1; i++){ const L = segs[i].objs; for (let j = 0; j < L.length; j++){ const o = L[j]; if (!o.done && o.z > z0 && o.z <= z1){ touch(o); if (G.phase !== "play") return; } } }
    }
    function crossTriggers(z0, z1){
      const segs = G.track.segs;
      for (let i = Math.max(0, Math.floor(z0 / SEG)); i <= Math.min(segs.length - 1, Math.floor(z1 / SEG)); i++) segs[i].objs.forEach((o) => { if (!o.done && (o.k === "finale" || o.k === "arch") && o.z > z0 && o.z <= z1) touch(o); });
    }
    function finishLevel(){
      const tr = G.track, last = G.level >= nLv;
      const frac = tr.items ? G.got / tr.items : (G.time / G.limit > .35 ? 1 : 0);
      const stars = 1 + (frac >= .55 ? 1 : 0) + (G.hits === 0 ? 1 : 0);
      G.lastStars = stars; G.totalStars += stars;
      const bonus = 150 * G.level + Math.floor(G.time) * 5 + stars * 50;
      G.score += bonus; G.clearT = 0;
      ["#FFE45C", st.neon, st.neon2, "#FFFFFF"].forEach((col) => parts.burst(W / 2, H * .42, col, 16, 1.8 * ui));
      if (root) K.banner(root, last ? "Finish!" : "Level " + G.level + " clear!", "+" + fmt(bonus) + " bonus", 2300);
      if (last){
        G.phase = "won"; G.endT = 3;
        const b = K.best("path", G.score);
        // started on a later level (c.startAt): say which levels were played, not "all"
        const cleared = nLv === 1 ? "You finished the path" : startAt === nLv - 1 ? "You cleared level " + nLv : startAt > 0 ? "You cleared levels " + (startAt + 1) + " to " + nLv : "You cleared all " + nLv + " levels";
        G.result = { won:true, text:cleared + " with " + fmt(G.score) + " points and " + G.totalStars + " stars!" + (b.isNew ? " New best!" : "") };
      } else G.phase = "clear";
    }
    function lose(reason){
      if (G.phase === "over" || G.phase === "won") return;
      G.phase = "over"; G.endT = 1.8;
      const b = K.best("path", G.score);
      G.result = { won:false, level:G.level - 1, text:"So close! " + (reason === "time" ? "The timer ran out" : "You ran out of hearts") + " on level " + G.level + " with " + fmt(G.score) + " points." + (b.isNew ? " New best!" : " Try again!") };
      if (root) K.banner(root, reason === "time" ? "Time's up" : "So close!", null, 1500);
    }
    function nextLevel(){
      if (fade) fade.start(canvas);   // a new world: crossfade from the last frame of the old one
      startLevel(G.level + 1); G.phase = "intro"; G.introT = 1.5;
      if (root) K.banner(root, levelTitle(G.level), hint(G.level), 1500);
    }

    /* ----- input: keys, pointer (mouse follows / touch drags; tap or click jumps), touch buttons ----- */
    const keys = still ? null : K.keys(canvas);
    const ptr = { target:null, drag:null };
    const btn = { l:false, r:false };
    let btnBox = null;
    // road center at the hero without the camera's sideways follow (the camera follows 30% of the hero's x)
    const toLane = (clientX) => { const r = canvas.getBoundingClientRect(); return clamp(((clientX - r.left) * D - (hero.rx + .3 * hero.x * hero.rw)) / Math.max(1, hero.rw * .7), -.95, .95); };
    function onDown(e){
      canvas.focus({ preventScroll:true });
      if (e.pointerType === "mouse"){ ptr.target = toLane(e.clientX); jump(); return; }
      if (!btnBox) makeButtons();
      ptr.drag = { id:e.pointerId, x0:e.clientX, t0:performance.now(), tx0:ptr.target != null ? ptr.target : hero.x, moved:false };
      try { canvas.setPointerCapture(e.pointerId); } catch(err){}
    }
    function onMove(e){
      if (e.pointerType === "mouse"){ ptr.target = toLane(e.clientX); return; }
      const d = ptr.drag; if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x0; if (Math.abs(dx) > 8) d.moved = true;
      if (d.moved) ptr.target = clamp(d.tx0 + dx * D / Math.max(1, hero.rw * .7), -.95, .95);
    }
    function onUp(e){
      const d = ptr.drag; if (!d || d.id !== e.pointerId) return;
      if (!d.moved && performance.now() - d.t0 < 320) jump();
      ptr.drag = null;
    }
    function makeButtons(){
      if (still || !root || btnBox) return;
      btnBox = document.createElement("div");
      btnBox.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:3";
      const mk = (label, aria, css, down, up) => {
        const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.setAttribute("aria-label", aria);
        b.style.cssText = "position:absolute;bottom:8px;height:56px;min-width:56px;padding:0 10px;border-radius:14px;border:2px solid rgba(255,255,255,.4);background:rgba(10,6,30,.32);color:#fff;font:400 20px/1 " + K.FONT + ";pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;" + css;
        b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch(err){} b.style.background = "rgba(10,6,30,.7)"; down(); canvas.focus({ preventScroll:true }); });
        const rel = () => { b.style.background = "rgba(10,6,30,.32)"; if (up) up(); };
        ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => b.addEventListener(ev, rel));
        btnBox.appendChild(b);
      };
      mk("◀", "Steer left", "left:8px", () => { btn.l = true; ptr.target = null; }, () => { btn.l = false; });
      mk("▶", "Steer right", "left:72px", () => { btn.r = true; ptr.target = null; }, () => { btn.r = false; });
      mk("Jump", "Jump", "right:8px;font-size:16px", () => jump());
      root.appendChild(btnBox);
    }
    if (!still){
      canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp);
      if (touchy) makeButtons();
    }

    /* ----- simulation ----- */
    function updateFx(dt){
      if ((G.pow.boost > 0 || G.padT > 0) && G.phase === "play"){ for (let k = 0; k < 2; k++) streaks.push({ a:Math.random() * TAU, r:.06 + Math.random() * .1, v:.9 + Math.random() * .8, len:.05 + Math.random() * .08, life:1 }); }
      streaks.forEach((s) => { s.r += s.v * dt; s.life -= dt * 1.4; }); streaks = streaks.filter((s) => s.life > 0 && s.r < 1.2);
      if (G.finale && (G.phase === "play" || G.phase === "won") && shower.length < 60 && Math.random() < dt * 9) shower.push({ x:Math.random(), y:-.05, v:.18 + Math.random() * .16, r:.6 + Math.random() * .6, ph:Math.random() * TAU });
      shower.forEach((s) => { s.y += s.v * dt; }); shower = shower.filter((s) => s.y < .85);
      if (f.wind){ while (gusts.length < 14) gusts.push({ x:Math.random(), y:Math.random() * .8, v:.12 + Math.random() * .15, ph:Math.random() * TAU }); gusts.forEach((g) => { g.x += g.v * dt; if (g.x > 1.1){ g.x = -.1; g.y = Math.random() * .8; } }); }
    }
    function update(dt){
      G.ms += dt * 1000;
      if (fade) fade.step(dt);
      pops.update(dt); big.update(dt); parts.update(dt); updateFx(dt);
      G.shake = Math.max(0, G.shake - dt * 2.5);
      hero.squash *= Math.pow(.002, dt); hero.hurt = Math.max(0, hero.hurt - dt * 1.6);
      const pressed = keys ? (keys.take("u") | keys.take("act")) : 0;
      if (G.phase === "intro"){
        hero.run += dt * 3;
        if (G.introT !== Infinity){ G.introT -= dt; if (G.introT <= 0) G.phase = "play"; }
        return;
      }
      if (G.phase !== "play"){
        // level clear / finished / out of hearts: coast to a stop, then move on
        hero.speed = Math.max(0, hero.speed - G.cruise * dt * .5); hero.z += hero.speed * SEG * dt; hero.run += hero.speed * dt * .35;
        if (hero.air){ hero.vh -= GRAV * dt; hero.h += hero.vh * dt; if (hero.h <= 0){ hero.h = 0; hero.air = false; hero.squash = 1; } }
        if (hero.fall > 0 && hero.fall < 1) hero.fall = Math.min(1, hero.fall + dt * 1.25);
        G.clearT += dt; G.shown += (G.score - G.shown) * Math.min(1, dt * 5);
        if (G.phase === "clear"){ if (G.clearT > 2.9) nextLevel(); }
        else { G.endT -= dt; if (G.endT <= 0 && !G.ended){ G.ended = true; if (onEnd) onEnd(G.result); } }
        return;
      }
      G.t += dt; G.time -= dt; G.tipT -= dt;
      G.shown += (G.score - G.shown) * Math.min(1, dt * 6); if (Math.abs(G.score - G.shown) < 1) G.shown = G.score;
      if (G.time <= 0){ G.time = 0; lose("time"); return; }
      for (const k in G.pow) if (G.pow[k] > 0) G.pow[k] = Math.max(0, G.pow[k] - dt);
      G.padT = Math.max(0, G.padT - dt); hero.invul = Math.max(0, hero.invul - dt); hero.jumpBuf = Math.max(0, hero.jumpBuf - dt);
      if (G.comboT > 0){ G.comboT -= dt; if (G.comboT <= 0){ if (G.mult > 1){ G.mult--; G.combo = (G.mult - 1) * 5; G.comboT = G.mult > 1 ? 2.6 : 0; } else G.combo = 0; } }
      if (hero.fall > 0){ hero.fall += dt * 1.25; if (hero.fall >= 1) respawn(); return; }
      if (pressed) jump();

      // steering: keys/buttons push; pointer sets a target lane position; curves gently push outward
      const STEER = 2.1;
      let s = 0; if ((keys && keys.l) || btn.l) s -= 1; if ((keys && keys.r) || btn.r) s += 1;
      let want = 0;
      if (s){ if (keys && (keys.l || keys.r)) ptr.target = null; want = s * STEER; }
      else if (ptr.target != null) want = clamp((ptr.target - hero.x) * 7, -STEER * 1.25, STEER * 1.25);
      hero.vx += (want - hero.vx) * Math.min(1, dt * 12);
      const seg = segAt(hero.z), spd = hero.speed / G.cruise;
      hero.x += hero.vx * dt - seg.curve * spd * (.045 + .012 * (G.level - 1)) * dt;
      if (f.wind) hero.x += Math.sin(G.t * .7) * .06 * dt;
      hero.tilt += (clamp(hero.vx * .15, -.32, .32) - hero.tilt) * Math.min(1, dt * 10);

      // speed: cruise, faster on boost arrows and super boost
      const target = G.cruise * (G.pow.boost > 0 ? 1.8 : G.padT > 0 ? 1.5 : 1);
      hero.speed += (target - hero.speed) * Math.min(1, dt * (hero.speed < target ? 1.6 : 2.5));
      const z0 = hero.z; hero.z += hero.speed * SEG * dt; hero.run += hero.speed * dt * .35;
      G.sky += seg.curve * spd * dt * .02;
      if (seg.pad != null && !hero.air && Math.abs(hero.x - seg.pad) < .36){ if (G.padT < .2){ addPts(5); say("Boost!", st.accent); } G.padT = 1.3; }

      // jumping, with a glide over gaps so a jump anywhere near the gap carries you across
      if (hero.air){
        hero.vh -= GRAV * dt; hero.h += hero.vh * dt;
        if (isGap(hero.z) || isGap(hero.z + SEG * 1.2)){ if (hero.vh < -.6) hero.vh = -.6; if (hero.h < .32){ hero.h = .32; hero.vh = Math.max(hero.vh, 0); } }
        if (hero.h <= 0) land();
      }
      // magnet (and super boost) pull nearby items toward the hero
      if (G.pow.magnet > 0 || G.pow.boost > 0){
        const segs = G.track.segs, i0 = Math.floor(hero.z / SEG);
        for (let i = i0; i < Math.min(segs.length, i0 + 22); i++) segs[i].objs.forEach((o) => { if (o.k === "item" && !o.done){ o.x += (hero.x - o.x) * Math.min(1, dt * 5); o.h += (hero.h + .1 - o.h) * Math.min(1, dt * 4); } });
      }
      cross(z0, hero.z);
      if (G.phase !== "play") return;

      // ribbon edges and gaps
      const sg = segAt(hero.z);
      if (Math.abs(hero.x) > 1){
        if (sg.rail && !sg.gap){ const sgn = Math.sign(hero.x); hero.x = sgn; hero.vx = -sgn * .7; hero.hurt = Math.max(hero.hurt, .3); parts.burst(hero.sx + sgn * 20 * ui, hero.sy - 10 * ui, st.rail, 4, .5 * ui); }
        else if (!hero.air && Math.abs(hero.x) > 1.2){ startFall("edge"); return; }
      }
      hero.x = clamp(hero.x, -1.5, 1.5);
      if (!hero.air && sg.gap){ startFall("gap"); return; }
      if (f.magic) parts.trail(hero.sx + (Math.random() - .5) * 20 * ui, hero.sy - 10 * ui, Math.random() < .5 ? st.neon2 : st.accent);
    }

    /* ----- drawing ----- */
    function quad(x1, y1, w1, x2, y2, w2, col){ ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x1 - w1, y1); ctx.lineTo(x2 - w2, y2); ctx.lineTo(x2 + w2, y2); ctx.lineTo(x1 + w1, y1); ctx.closePath(); ctx.fill(); }
    function band(x1, y1, w1, x2, y2, w2, a, b, col){ ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x1 + a * w1, y1); ctx.lineTo(x2 + a * w2, y2); ctx.lineTo(x2 + b * w2, y2); ctx.lineTo(x1 + b * w1, y1); ctx.closePath(); ctx.fill(); }
    function chevron(x1, y1, w1, x2, y2, w2, lx, col){
      const P = (lat, p) => { ctx.lineTo(lerp(x1, x2, p) + lat * lerp(w1, w2, p), lerp(y1, y2, p)); };
      ctx.fillStyle = col; ctx.beginPath(); P(lx - .2, 0); P(lx, .6); P(lx + .2, 0); P(lx + .2, .4); P(lx, 1); P(lx - .2, .4); ctx.closePath(); ctx.fill();
    }
    function drawObj(o, x1, y1, w1){
      const ms = G.ms, x = x1 + objX(o) * w1, u = w1;
      if (o.k === "item") drawItem(ctx, itemKind, x, y1 - (o.h * JU + .16) * u, u * .11, ms, o.ph, f.glow);
      else if (o.k === "pow") drawPow(ctx, o.p, x, y1 - (o.h * JU + .24 + .03 * Math.sin(ms / 300 + o.ph)) * u, u * .15, ms);
      else if (o.k === "obs"){
        const a = ctx.globalAlpha;
        if (o.hitT){ o.hitT = Math.max(0, o.hitT - 1 / 50); if (o.hitT <= 0) return; ctx.globalAlpha = a * o.hitT; }
        const w = o.w * u * 2 * (o.hitT ? 1 + (1 - o.hitT) * .4 : 1);
        if (o.giant) drawPuff(ctx, x, y1, w * .95, ms, o.v, true);
        else if (obsKind === "rock") drawRock(ctx, x, y1, w * .5, ms, o.v);
        else drawPuff(ctx, x, y1, w * .5, ms, o.v, false);
        if (o.move && u > 20){ ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = Math.max(1, u * .015); const dir = Math.cos(G.t * o.ms + o.ph) > 0 ? -1 : 1; for (let k = 0; k < 3; k++){ ctx.beginPath(); ctx.moveTo(x + dir * u * (.26 + k * .02), y1 - u * (.08 + k * .07)); ctx.lineTo(x + dir * u * (.38 + k * .02), y1 - u * (.08 + k * .07)); ctx.stroke(); } }
        ctx.globalAlpha = a;
      }
      else if (o.k === "hurdle"){ if (o.hitT){ o.hitT = Math.max(0, o.hitT - 1 / 50); if (o.hitT <= 0) return; } drawHurdle(ctx, st.hurdle, x, y1, o.w * u, o.ht * JU * u, u, ms, st); }
      else if (o.k === "arch" || o.k === "finish" || o.k === "deco") drawArch(ctx, o.k === "arch" ? "cp" : o.k, x1, y1, u, ms, st);
      else if (o.k === "sign") drawSign(ctx, x, y1, u, st);
    }
    function drawRoad(){
      const tr = G.track, segs = tr.segs, HZ = H * HORIZON, hw = W / 2, hh = H / 2, ms = G.ms;
      const camZ = hero.z - PLAYER_Z, baseI = clamp(Math.floor(camZ / SEG), 0, segs.length - 1), pct = (camZ - baseI * SEG) / SEG;
      const hI = Math.floor(hero.z / SEG), hP = (hero.z - hI * SEG) / SEG, hs = segs[clamp(hI, 0, segs.length - 1)];
      const camY = CAM_H + lerp(hs.y1, hs.y2, hP), camX = hero.x * ROAD * .3;
      let x = 0, dx = -(segs[baseI].curve * pct), cnt = 0;
      // project every segment (near to far)
      for (let n = 0; n < DRAW; n++){
        const i = baseI + n; if (i >= segs.length) break;
        const s = segs[i], z1 = i * SEG - camZ, z2 = z1 + SEG, s1 = DEPTH / Math.max(z1, 1), s2 = DEPTH / z2;
        A.x1[n] = hw + s1 * (x - camX) * hw; A.y1[n] = HZ - s1 * (s.y1 - camY) * hh; A.w1[n] = s1 * ROAD * hw;
        A.x2[n] = hw + s2 * (x + dx - camX) * hw; A.y2[n] = HZ - s2 * (s.y2 - camY) * hh; A.w2[n] = s2 * ROAD * hw;
        A.ok[n] = z1 > 30 ? 1 : 0;
        if (i === hI){ hero.rx = lerp(A.x1[n], A.x2[n], hP); hero.ry = lerp(A.y1[n], A.y2[n], hP); hero.rw = lerp(A.w1[n], A.w2[n], hP); }
        x += dx; dx += s.curve; cnt = n + 1;
      }
      // paint far to near so nearer hills cover what is behind them
      const rib = st.cr, nr = rib.length, per = nr > 2 ? 3 : 2;
      for (let n = cnt - 1; n >= 0; n--){
        if (!A.ok[n]) continue;
        const i = baseI + n, s = segs[i], q = Math.min(FOGQ, Math.round(Math.pow(n / DRAW, 1.6) * FOGQ * .97));
        const x1 = A.x1[n], y1 = A.y1[n], w1 = A.w1[n], x2 = A.x2[n], y2 = A.y2[n], w2 = A.w2[n];
        if (y1 > y2 - .5){
          ctx.fillStyle = st.cg[Math.floor(i / 2) % 2][q]; ctx.fillRect(0, y2, W, y1 - y2 + 1);
          if (st.cb){ const bc = st.cb[Math.floor(i / 3) % 2][q]; band(x1, y1, w1, x2, y2, w2, 2.35, 40, bc); band(x1, y1, w1, x2, y2, w2, -40, -2.35, bc); }
        }
        if (s.gap){
          quad(x1, y1, w1 * 1.12, x2, y2, w2 * 1.12, st.cc[q]);
        } else {
          quad(x1, y1, w1 * 1.17, x2, y2, w2 * 1.17, st.cgl[q]);
          quad(x1, y1, w1 * 1.06, x2, y2, w2 * 1.06, st.ce[q]);
          quad(x1, y1, w1, x2, y2, w2, rib[Math.floor(i / per) % nr][q]);
          if (n < 115 && Math.floor(i / 2) % 2 === 0){ band(x1, y1, w1, x2, y2, w2, -.35, -.317, st.cl[q]); band(x1, y1, w1, x2, y2, w2, .317, .35, st.cl[q]); }
          if (s.pad != null){ ctx.globalAlpha = .55 + .45 * (.5 + .5 * Math.sin(ms / 170 - i * 1.2)); chevron(x1, y1, w1, x2, y2, w2, s.pad, st.cpad[q]); ctx.globalAlpha = 1; }
          if (s.jm){ ctx.globalAlpha = .6 + .4 * (.5 + .5 * Math.sin(ms / 170 - i * 1.2)); LANES.forEach((lx) => chevron(x1, y1, w1, x2, y2, w2, lx, st.cjm[q])); ctx.globalAlpha = 1; }
          if (i > 0 && segs[i - 1].gap){ ctx.fillStyle = st.cslab[q]; ctx.fillRect(x1 - w1 * 1.06, y1, w1 * 2.12, Math.max(1, w1 * .1)); }
          if (segs[i + 1] && segs[i + 1].gap){ ctx.strokeStyle = st.ce[q]; ctx.lineWidth = Math.max(1, w2 * .05); ctx.beginPath(); ctx.moveTo(x2 - w2 * 1.06, y2); ctx.lineTo(x2 + w2 * 1.06, y2); ctx.stroke(); }
          if (s.rail && n < 120){
            const r1 = w1 * .15, r2 = w2 * .15, e1 = w1 * 1.1, e2 = w2 * 1.1;
            ctx.strokeStyle = st.crail[q]; ctx.lineWidth = Math.max(1, w1 * .035); ctx.lineCap = "round";
            ctx.beginPath(); ctx.moveTo(x1 - e1, y1 - r1); ctx.lineTo(x2 - e2, y2 - r2); ctx.moveTo(x1 + e1, y1 - r1); ctx.lineTo(x2 + e2, y2 - r2);
            if (i % 4 === 0){ ctx.moveTo(x1 - e1, y1); ctx.lineTo(x1 - e1, y1 - r1); ctx.moveTo(x1 + e1, y1); ctx.lineTo(x1 + e1, y1 - r1); }
            ctx.stroke();
          }
        }
        // scenery and objects that stand on this segment
        if (n > 0){
          const fade = 1 - (q / FOGQ) * .85;
          for (const sc of s.scen){
            const u = w1 * (sc.big ? 2.2 : 1); if (u < 1.2 || u > H * 2.5) continue;
            ctx.globalAlpha = fade; SCEN[sc.k](ctx, x1 + sc.x * w1, y1, u, sc.v, ms, st, f.wind);
          }
          if (i * SEG - camZ > PLAYER_Z * .5) for (const o of s.objs){ if ((o.done && !o.hitT) || o.k === "finale") continue; ctx.globalAlpha = fade; drawObj(o, x1, y1, w1); }
          ctx.globalAlpha = 1;
        }
      }
    }
    function drawHeroNow(){
      const ms = G.ms, k = hero.rw * .0052 * size;
      let x = hero.rx + hero.x * hero.rw, y = hero.ry, sc = 1, alpha = 1, rot = hero.tilt;
      const lift = hero.h * JU * hero.rw, hover = heroKind === "kite" ? 18 : heroKind === "rocket" ? 6 : heroKind === "robot" ? 4 : 0;
      if (hero.fall > 0){ const fl = Math.min(1, hero.fall); if (hero.fallKind === "edge") x += hero.fallDir * fl * hero.rw * .45; y += fl * fl * H * .35; sc = 1 - fl * .6; alpha = 1 - fl * .7; rot += hero.fallDir * fl * 1.1; }
      else if (!isGap(hero.z) && Math.abs(hero.x) < 1.15){
        const sh = 1 - Math.min(.6, hero.h * .45);
        ctx.fillStyle = "rgba(10,6,30,.32)"; ctx.beginPath(); ctx.ellipse(x, y, 26 * k * sh, 7 * k * sh, 0, 0, TAU); ctx.fill();
      }
      const bob = hero.air || hero.fall ? 0 : Math.sin(ms / 110) * 1.6;
      hero.sx = x; hero.sy = y - lift - hover * k; hero.top = hero.sy - 80 * k * sc;
      // boost streak behind the hero
      if ((G.pow.boost > 0 || G.padT > 0) && hero.fall === 0){ const g = ctx.createLinearGradient(0, hero.sy, 0, hero.sy + 60 * k); g.addColorStop(0, K.hexA(G.pow.boost > 0 ? "#FFB13D" : st.accent, .55)); g.addColorStop(1, K.hexA(st.accent, 0)); ctx.fillStyle = g; ctx.fillRect(x - 18 * k, hero.sy - 4 * k, 36 * k, 64 * k); }
      ctx.save(); ctx.translate(x, hero.sy + bob * k);
      if (hero.hurt > 0) rot += Math.sin(ms / 40) * .2 * hero.hurt;
      ctx.rotate(rot);
      const sq = hero.squash; ctx.scale(k * sc * (1 + .14 * sq), k * sc * (1 - .18 * sq));
      const al = alpha * (hero.invul > 0 && G.pow.boost <= 0 && hero.fall === 0 ? .62 + .25 * Math.sin(ms / 110) : 1);
      ctx.globalAlpha = al;
      const halo = ctx.createRadialGradient(0, -38, 0, 0, -38, 62); halo.addColorStop(0, K.hexA(st.neon, f.glow ? .45 : .22)); halo.addColorStop(1, K.hexA(st.neon, 0)); ctx.fillStyle = halo; ctx.fillRect(-62, -100, 124, 124);
      drawHero(ctx, heroKind, { ms, run:hero.run, steer:clamp(hero.vx / 2.1, -1, 1), neon:st.neon, glow:(f.glow ? 24 : 11) * ui, boost:G.pow.boost > 0 || G.padT > 0, alpha:al });
      ctx.shadowBlur = 0;
      if (G.pow.shield > 0){
        ctx.globalAlpha = al * (G.pow.shield < 2 ? .45 + .3 * Math.sin(ms / 160) : .9);
        ctx.fillStyle = "rgba(92,242,255,.13)"; dot(ctx, 0, -40, 52); ctx.strokeStyle = "#5CF2FF"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -40, 52, 0, TAU); ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -40, 45, ms / 500, ms / 500 + .9); ctx.stroke();
      }
      if (G.pow.magnet > 0){ ctx.globalAlpha = al * .5; ctx.strokeStyle = "#FF5C7A"; ctx.lineWidth = 2; for (let r = 0; r < 2; r++){ const rad = 40 + ((ms / 12 + r * 30) % 60); ctx.globalAlpha = al * .5 * (1 - (rad - 40) / 60); ctx.beginPath(); ctx.arc(0, -38, rad, 0, TAU); ctx.stroke(); } }
      ctx.restore();
    }
    function drawFx(){
      const HZ = H * HORIZON;
      if (streaks.length){ ctx.strokeStyle = "rgba(255,255,255,.4)"; ctx.lineWidth = Math.max(1, 2 * ui); ctx.beginPath(); streaks.forEach((s) => { const c1 = Math.cos(s.a), s1 = Math.sin(s.a); ctx.moveTo(W / 2 + c1 * s.r * W, HZ + s1 * s.r * W * .6); ctx.lineTo(W / 2 + c1 * (s.r + s.len) * W, HZ + s1 * (s.r + s.len) * W * .6); }); ctx.stroke(); }
      shower.forEach((s) => { ctx.globalAlpha = .85 * Math.min(1, (.85 - s.y) * 5); ctx.fillStyle = itemKind === "gem" ? "#7CD8FF" : "#FFE45C"; starPath(ctx, s.x * W, s.y * H, 7 * ui * s.r, Math.abs(Math.cos(G.ms / 300 + s.ph)) * .7 + .3); ctx.fill(); });
      ctx.globalAlpha = 1;
      if (gusts.length){ ctx.strokeStyle = "rgba(255,255,255,.32)"; ctx.lineWidth = Math.max(1, 1.6 * ui); ctx.beginPath(); gusts.forEach((g) => { const gx = g.x * W, gy = g.y * H + Math.sin(G.ms / 500 + g.ph) * 8 * ui; ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + 14 * ui, gy - 4 * ui, gx + 28 * ui, gy); }); ctx.stroke(); }
    }
    // the in-canvas HUD sits under the page's HUD tags (they can wrap to two rows on a narrow phone box)
    let hudTop = 58, hudCheck = 0;
    function measureHudTop(){
      hudTop = 58;
      if (!hud || !hud.score || !root) return;
      const rb = root.getBoundingClientRect(), tb = Math.max(hud.score.getBoundingClientRect().bottom, hud.time ? hud.time.getBoundingClientRect().bottom : 0);
      if (tb > rb.top) hudTop = Math.max(58, tb - rb.top + 6);
    }
    function drawHud(){
      if (!still && G.ms - hudCheck > 1000){ hudCheck = G.ms; measureHudTop(); }
      const top = hudTop * D, L = 12 * D, ms = G.ms;
      ctx.save(); ctx.lineJoin = "round";
      // hearts
      for (let i = 0; i < 3; i++){ const cx = L + 12 * ui + i * 27 * ui, cy = top + 12 * ui, on = i < G.hearts; heartPath(ctx, cx, cy, 10 * ui); ctx.fillStyle = on ? "#FF5C7A" : "rgba(255,255,255,.16)"; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 2.2 * ui; ctx.stroke(); if (on){ ctx.fillStyle = "rgba(255,255,255,.55)"; dot(ctx, cx - 4 * ui, cy - 4 * ui, 2.2 * ui); } }
      // power-ups with timer rings
      let px = L + 15 * ui; const py = top + 46 * ui;
      ["shield", "magnet", "boost", "double"].forEach((kd) => {
        if (G.pow[kd] <= 0) return;
        const r = 14 * ui; ctx.fillStyle = "rgba(10,6,30,.65)"; dot(ctx, px, py, r + 3 * ui);
        ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 3 * ui; ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.stroke();
        ctx.strokeStyle = POW_COL[kd]; ctx.beginPath(); ctx.arc(px, py, r, -Math.PI / 2, -Math.PI / 2 + TAU * G.pow[kd] / POW_MAX[kd]); ctx.stroke();
        drawIcon(ctx, kd, px, py, r * .62); px += 38 * ui;
      });
      // combo multiplier and meter (top right, under the buttons)
      const rx = W - 12 * D, bw = 96 * ui;
      ctx.textBaseline = "alphabetic"; ctx.textAlign = "right"; ctx.font = Math.round(26 * ui) + "px " + K.FONT;
      ctx.lineWidth = 5 * ui; ctx.strokeStyle = "rgba(10,6,30,.85)"; ctx.strokeText("x" + G.mult, rx, top + 24 * ui); ctx.fillStyle = G.mult > 1 ? "#FFE45C" : "rgba(255,255,255,.8)"; ctx.fillText("x" + G.mult, rx, top + 24 * ui);
      const tw = ctx.measureText("x" + G.mult).width;
      ctx.font = "800 " + Math.round(12 * ui) + "px 'Plus Jakarta Sans',sans-serif"; ctx.lineWidth = 3.5 * ui; ctx.strokeText("Combo", rx - tw - 6 * ui, top + 20 * ui); ctx.fillStyle = "#FFFFFF"; ctx.fillText("Combo", rx - tw - 6 * ui, top + 20 * ui);
      ctx.fillStyle = "rgba(10,6,30,.7)"; rr(ctx, rx - bw, top + 31 * ui, bw, 10 * ui, 5 * ui); ctx.fill();
      const prog = G.mult >= 5 ? 1 : (G.combo % 5) / 5;
      if (prog > 0){ ctx.globalAlpha = G.comboT > 0 ? .55 + .45 * Math.min(1, G.comboT / 1.2) : .5; ctx.fillStyle = st.accent; rr(ctx, rx - bw + 2 * ui, top + 33 * ui, Math.max(6 * ui, (bw - 4 * ui) * prog), 6 * ui, 3 * ui); ctx.fill(); ctx.globalAlpha = 1; }
      // trip progress (bottom center): checkpoints, finale stretch, finish flag, hero dot
      let pw = Math.min(W * .38, 340 * ui);
      if (btnBox) pw = Math.max(50 * D, Math.min(pw, W - 320 * D));   // fit between the touch buttons
      const tr = G.track, z0 = tr.startZ, zf = tr.finishI * SEG, pl = (W - pw) / 2, pb = H - 18 * ui;
      ctx.fillStyle = "rgba(10,6,30,.6)"; rr(ctx, pl - 4 * ui, pb - 4 * ui, pw + 8 * ui, 12 * ui, 6 * ui); ctx.fill();
      if (tr.finaleI > 0){ const fx0 = pl + pw * clamp((tr.finaleI * SEG - z0) / (zf - z0), 0, 1); ctx.fillStyle = K.hexA("#FFE45C", .35); rr(ctx, fx0, pb - 1 * ui, pl + pw - fx0, 6 * ui, 3 * ui); ctx.fill(); }
      const pr = clamp((hero.z - z0) / (zf - z0), 0, 1);
      ctx.fillStyle = st.neon; rr(ctx, pl, pb, Math.max(4 * ui, pw * pr), 4 * ui, 2 * ui); ctx.fill();
      tr.cps.forEach((cp) => { const cx = pl + pw * clamp((cp * SEG - z0) / (zf - z0), 0, 1); ctx.fillStyle = hero.z >= cp * SEG ? st.neon : "rgba(255,255,255,.7)"; ctx.fillRect(cx - 1.5 * ui, pb - 4 * ui, 3 * ui, 12 * ui); });
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(pl + pw + 2 * ui, pb - 12 * ui, 2 * ui, 16 * ui); ctx.fillStyle = OL; ctx.fillRect(pl + pw + 4 * ui, pb - 12 * ui, 6 * ui, 4 * ui); ctx.fillRect(pl + pw + 10 * ui, pb - 8 * ui, 6 * ui, 4 * ui); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(pl + pw + 10 * ui, pb - 12 * ui, 6 * ui, 4 * ui); ctx.fillRect(pl + pw + 4 * ui, pb - 8 * ui, 6 * ui, 4 * ui);
      ctx.fillStyle = "#FFFFFF"; dot(ctx, pl + pw * pr, pb + 2 * ui, 6 * ui); ctx.fillStyle = st.neon2; dot(ctx, pl + pw * pr, pb + 2 * ui, 4 * ui);
      // a short tip on level 1
      if (G.level === 1 && G.tipT > 0 && (G.phase === "play" || G.phase === "intro")){
        const tip = touchy ? "Drag to steer · Tap to jump" : "Arrows or mouse to steer · Space or click to jump";
        ctx.globalAlpha = Math.min(1, G.tipT); ctx.font = "700 " + Math.round(13 * ui) + "px 'Plus Jakarta Sans',sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const w = ctx.measureText(tip).width + 24 * ui, ty = btnBox ? H - 86 * D : pb - 27 * ui;
        ctx.fillStyle = "rgba(10,6,30,.7)"; rr(ctx, W / 2 - w / 2, ty - 13 * ui, w, 26 * ui, 8 * ui); ctx.fill(); ctx.fillStyle = "#FFFFFF"; ctx.fillText(tip, W / 2, ty); ctx.globalAlpha = 1;
      }
      // star rating after a level
      if (G.phase === "clear" || G.phase === "won"){
        for (let i = 0; i < 3; i++){
          const t = easeOut((G.clearT - .5 - i * .35) / .45); if (t <= 0) continue;
          const sx = W / 2 + (i - 1) * 54 * ui, sy = H * .69 - (i === 1 ? 10 * ui : 0), r = 22 * ui * (.6 + .4 * t);
          ctx.globalAlpha = t; ctx.lineWidth = 3 * ui; ctx.strokeStyle = OL;
          starPath(ctx, sx, sy, r, 1); ctx.fillStyle = i < G.lastStars ? "#FFD23F" : "rgba(255,255,255,.2)"; ctx.fill(); ctx.stroke();
          if (i < G.lastStars){ ctx.fillStyle = "#FFF3A8"; starPath(ctx, sx - r * .08, sy - r * .1, r * .42, 1); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    function draw(){
      const ms = G.ms;
      ctx.save();
      if (G.shake > 0 && !noShake){ const a = G.shake * 6 * ui; ctx.translate(Math.sin(ms * .09) * a, Math.cos(ms * .11) * a * .6); }
      K.paintSky(ctx, W, H, wc, ms);
      drawSkyLayers(ctx, W, H, H * HORIZON, st, ms, G.sky * W, f.wind);
      drawRoad();
      drawHeroNow();
      drawFx();
      parts.draw(ctx, ui); pops.draw(ctx, 22 * ui); big.draw(ctx, 32 * ui);
      ctx.restore();
      drawHud();
      K.finish(ctx, W, H);
      if (fade) fade.draw(ctx);   // the last world fading out over the new one
    }

    /* ----- snapshot: one still frame of level 2 with things on the path ----- */
    if (still){
      startLevel(Math.min(2, nLv), 4242); G.phase = "play"; G.ms = 1600; G.mult = 2; G.combo = 7; G.comboT = 2; G.hearts = 3; G.tipT = 0;
      hero.z = G.track.startZ + 30 * SEG; hero.x = -.25; hero.tilt = -.08; hero.speed = G.cruise; G.pow.magnet = 5;
      drawRoad(); draw();
      return null;
    }

    /* ----- loop and lifecycle ----- */
    startLevel(startAt + 1);
    const go = () => { if (!G.stopped) K.countdown(root, () => { if (!G.stopped) G.introT = .01; }); };
    // a later start level gets its normal "Level N" banner first, then the countdown
    let introTimer = 0;
    if (startAt > 0){ if (root) K.banner(root, levelTitle(G.level), hint(G.level), 1500); introTimer = setTimeout(go, 1650); }
    else go();
    let raf = 0, last = performance.now(), lastHud = "";
    function frame(now){
      raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!G.paused) update(dt);
      draw();
      const sc = "Lv " + G.level + "/" + nLv + " · " + fmt(G.shown) + " pts", tm = K.clock(G.time);
      if (sc + tm !== lastHud){ lastHud = sc + tm; K.hudSet(hud, sc, tm); }
    }
    raf = requestAnimationFrame(frame);
    return {
      st:G,
      stop(){
        G.stopped = true; cancelAnimationFrame(raf); clearTimeout(introTimer);
        if (keys) keys.dispose(); if (fit) fit.dispose();
        canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp);
        if (btnBox){ btnBox.remove(); btnBox = null; }
      },
      pause(p){ G.paused = !!p; last = performance.now(); btn.l = btn.r = false; if (!p) canvas.focus({ preventScroll:true }); },
    };
  }

  AGM.games.path = {
    supports:{ startAt:true, big:true },   // optional config: c.startAt (0-based level), c.big (35% longer path)
    run(c, canvas, hud, onEnd){ return createGame(c, canvas, hud, onEnd, false); },
    snapshot(canvas, c){ createGame(c, canvas, null, null, true); },
  };
})();

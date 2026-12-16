/* AI Game Maker: "Bounce", the classic bouncer rebuilt as an arcade game (draft).
   The child slides a paddle along the bottom (a neon bar, cloud, lily pad, trampoline, leaf or flower trampoline,
   one per world). The HERO is the bouncing thing: it tumbles through the air, squashes on the paddle and grabs the
   stars (or gems) laid out up high. Where it lands on the paddle sets the angle.
   Levels are designed layouts (rows, a heart, a sliding arrow, two turning rings) with bumpers, spinners, portals,
   drifting puffs/rocks, 2-bump bubbles, power-ups, a combo multiplier and 3 hearts. The last level is a big moving
   star you bump 5 times, then a star shower you catch with the paddle. Silent (house rule).
   On a world tour (c.tour) every level is a new world, up to 6 levels; the switch is a short crossfade. */
(function(){
  "use strict";
  const K = AGM.kit;
  const TYPE = "bounce";
  const O = "#1A0B45";                       // the heroes' dark outline
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);   // decelerating
  const fract = (x) => x - Math.floor(x);
  const hexA = K.hexA;
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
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
      draw(ctx){ if (k >= 1 || !cv) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - ease(k); ctx.drawImage(cv, 0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); },
    };
  }

  /* ---------- small drawing helpers ---------- */
  function rr(ctx, x, y, w, h, r){ r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function circle(ctx, x, y, r){ ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); }
  function paint(ctx, fill, lw){ ctx.fillStyle = fill; ctx.fill(); if (lw){ ctx.lineWidth = lw; ctx.strokeStyle = O; ctx.stroke(); } }
  function glowDot(ctx, x, y, r, color, a){ if (r <= 0 || a <= 0) return; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hexA(color, a)); g.addColorStop(1, hexA(color, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  function blobs(ctx, list, fill){ ctx.beginPath(); for (const b of list){ ctx.moveTo(b[0] + b[2], b[1]); ctx.arc(b[0], b[1], b[2], 0, TAU); } ctx.fillStyle = fill; ctx.fill(); }
  function cloudAt(ctx, x, y, s, fill){ blobs(ctx, [[x - s * .62, y + s * .12, s * .4], [x - s * .15, y - s * .16, s * .55], [x + s * .42, y, s * .45], [x + s * .85, y + s * .18, s * .3], [x, y + s * .22, s * .42]], fill); }
  function starPath(ctx, x, y, r, rot){ ctx.beginPath(); for (let i = 0; i < 10; i++){ const a = rot - Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .5 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); }
  function heartPath(ctx, x, y, s){ ctx.beginPath(); ctx.moveTo(x, y + s * .42); ctx.bezierCurveTo(x - s * .62, y + s * .02, x - s * .52, y - s * .5, x, y - s * .2); ctx.bezierCurveTo(x + s * .52, y - s * .5, x + s * .62, y + s * .02, x, y + s * .42); ctx.closePath(); }
  function sparkle(ctx, x, y, r, color, a){ ctx.globalAlpha = clamp(a, 0, 1); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); ctx.globalAlpha = 1; }
  function hillPath(ctx, W, H, y, amp, freq, ph, off){ ctx.beginPath(); ctx.moveTo(-10, H); for (let i = 0; i <= 48; i++){ const x = i / 48 * (W + 20) - 10; ctx.lineTo(x, y + Math.sin((x + off) / W * freq * TAU + ph) * amp); } ctx.lineTo(W + 10, H); ctx.closePath(); }
  const hillY = (W, y, amp, freq, ph, off, x) => y + Math.sin((x + off) / W * freq * TAU + ph) * amp;
  /** A friendly face: two dot eyes (they blink now and then) and a smile. */
  function face(ctx, x, y, s, t){
    ctx.fillStyle = O; ctx.strokeStyle = O; ctx.lineCap = "round";
    const ex = s * .36, ey = y - s * .12;
    if (fract(t / 3.7) < .035){ ctx.lineWidth = s * .1; ctx.beginPath(); ctx.moveTo(x - ex - s * .13, ey); ctx.lineTo(x - ex + s * .13, ey); ctx.moveTo(x + ex - s * .13, ey); ctx.lineTo(x + ex + s * .13, ey); ctx.stroke(); }
    else {
      circle(ctx, x - ex, ey, s * .16); ctx.fill(); circle(ctx, x + ex, ey, s * .16); ctx.fill();
      ctx.fillStyle = "#fff"; circle(ctx, x - ex + s * .05, ey - s * .05, s * .055); ctx.fill(); circle(ctx, x + ex + s * .05, ey - s * .05, s * .055); ctx.fill();
    }
    ctx.lineWidth = s * .11; ctx.beginPath(); ctx.arc(x, y + s * .02, s * .28, .2 * Math.PI, .8 * Math.PI); ctx.stroke();
  }

  /* ---------- Heroes (CLASSIC.md spec), drawn around (0,0) in a unit circle ---------- */
  const HEROES = {
    rocket(ctx, t, lw){
      const f = .8 + .2 * Math.sin(t * 31) + .08 * Math.sin(t * 17);
      ctx.beginPath(); ctx.moveTo(-.2, .6); ctx.quadraticCurveTo(-.1, .62 + .45 * f, 0, .7 + .55 * f); ctx.quadraticCurveTo(.1, .62 + .45 * f, .2, .6); ctx.closePath(); ctx.fillStyle = "#FF8A3D"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-.1, .6); ctx.quadraticCurveTo(0, .62 + .42 * f, .1, .6); ctx.closePath(); ctx.fillStyle = "#FFE45C"; ctx.fill();
      for (const s of [-1, 1]){ ctx.beginPath(); ctx.moveTo(s * .3, .06); ctx.quadraticCurveTo(s * .74, .3, s * .7, .74); ctx.lineTo(s * .28, .56); ctx.closePath(); paint(ctx, "#FF4D5E", lw); }
      ctx.beginPath(); ctx.ellipse(0, 0, .42, .74, 0, 0, TAU); paint(ctx, "#F6F4FF", 0);
      ctx.save(); ctx.clip(); ctx.fillStyle = "#FF4D5E"; ctx.fillRect(-.5, -.8, 1, .4);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.beginPath(); ctx.ellipse(-.24, .05, .06, .38, 0, 0, TAU); ctx.fill(); ctx.restore();
      ctx.beginPath(); ctx.ellipse(0, 0, .42, .74, 0, 0, TAU); ctx.lineWidth = lw; ctx.strokeStyle = O; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-.38, -.4); ctx.quadraticCurveTo(0, -.32, .38, -.4); ctx.lineWidth = lw * .7; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, .6, .07, .2, 0, 0, TAU); paint(ctx, "#FF4D5E", lw * .7);
      circle(ctx, 0, .06, .3); paint(ctx, "#3FA9FF", lw);
      face(ctx, 0, .1, .3, t);
    },
    boat(ctx, t, lw){
      const w = Math.sin(t * 7) * .06;
      ctx.beginPath(); ctx.moveTo(0, .2); ctx.lineTo(0, -.9); ctx.lineWidth = lw; ctx.strokeStyle = O; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -.92); ctx.quadraticCurveTo(.18, -.88 + w, .38, -.82 + w); ctx.lineTo(0, -.7); ctx.closePath(); paint(ctx, "#FF5CD6", lw * .6);
      ctx.beginPath(); ctx.moveTo(.07, -.74); ctx.quadraticCurveTo(.56, -.3, .76, .08); ctx.lineTo(.07, .08); ctx.closePath(); paint(ctx, "#FFFFFF", lw);
      ctx.beginPath(); ctx.moveTo(-.07, -.6); ctx.lineTo(-.07, .08); ctx.lineTo(-.56, .08); ctx.quadraticCurveTo(-.42, -.26, -.07, -.6); ctx.closePath(); paint(ctx, "#E3EEFF", lw);
      starPath(ctx, .34, -.14, .16, 0); paint(ctx, "#FFD23F", lw * .45);
      const hull = () => { ctx.beginPath(); ctx.moveTo(-.94, .12); ctx.lineTo(.94, .12); ctx.quadraticCurveTo(.84, .76, .42, .76); ctx.lineTo(-.42, .76); ctx.quadraticCurveTo(-.84, .76, -.94, .12); ctx.closePath(); };
      hull(); paint(ctx, "#FF4D5E", 0);
      ctx.save(); ctx.clip(); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-1, .22, 2, .1); ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fillRect(-1, .62, 2, .2); ctx.restore();
      hull(); ctx.lineWidth = lw; ctx.strokeStyle = O; ctx.stroke();
      face(ctx, 0, .52, .32, t);
    },
    kite(ctx, t, lw){
      ctx.beginPath(); ctx.moveTo(0, .86); const bows = [];
      for (let i = 1; i <= 12; i++){ const x = Math.sin(t * 5 - i * .7) * .05 * i, y = .86 + i * .075; ctx.lineTo(x, y); if (i % 4 === 0) bows.push([x, y]); }
      ctx.lineWidth = lw * .55; ctx.strokeStyle = O; ctx.stroke();
      bows.forEach(([x, y], k) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - .15, y - .09); ctx.lineTo(x - .15, y + .09); ctx.closePath(); ctx.moveTo(x, y); ctx.lineTo(x + .15, y - .09); ctx.lineTo(x + .15, y + .09); ctx.closePath(); paint(ctx, ["#FF5CD6", "#FFD23F", "#5CF2FF"][k], lw * .4); });
      const T = [0, -.95], Rt = [.74, -.12], B = [0, .88], L = [-.74, -.12], C = [0, -.12];
      const tri = (a, b, col) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(C[0], C[1]); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
      tri(T, Rt, "#FFD23F"); tri(Rt, B, "#1FC7B6"); tri(B, L, "#FFD23F"); tri(L, T, "#1FC7B6");
      ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(B[0], B[1]); ctx.moveTo(L[0], L[1]); ctx.lineTo(Rt[0], Rt[1]); ctx.lineWidth = lw * .45; ctx.strokeStyle = "rgba(26,11,69,.5)"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(Rt[0], Rt[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(L[0], L[1]); ctx.closePath(); ctx.lineWidth = lw; ctx.strokeStyle = O; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-.05, -.8); ctx.lineTo(-.5, -.18); ctx.lineTo(-.36, -.2); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fill();
      face(ctx, 0, -.04, .38, t);
    },
    robot(ctx, t, lw){
      const f = .7 + .3 * Math.sin(t * 29);
      for (const s of [-1, 1]){
        ctx.beginPath(); ctx.moveTo(s * .3 - .1, .78); ctx.lineTo(s * .3, .8 + .32 * f); ctx.lineTo(s * .3 + .1, .78); ctx.closePath(); ctx.fillStyle = "#5CF2FF"; ctx.fill();
        rr(ctx, s * .3 - .17, .52, .34, .27, .1); paint(ctx, "#8E97AD", lw);
      }
      ctx.beginPath(); ctx.moveTo(0, -.6); ctx.lineTo(0, -.86); ctx.lineWidth = lw; ctx.strokeStyle = O; ctx.stroke();
      circle(ctx, 0, -.9, .11); paint(ctx, fract(t / 1.4) < .5 ? "#FF5CD6" : "#FFE45C", lw * .7);
      rr(ctx, -.62, -.64, 1.24, 1.2, .34); const g = ctx.createLinearGradient(0, -.64, 0, .56); g.addColorStop(0, "#F4F6FB"); g.addColorStop(1, "#A9B2C6"); paint(ctx, g, lw);
      for (const s of [-1, 1]){ circle(ctx, s * .64, -.05, .09); paint(ctx, "#C8CFDD", lw * .6); }
      rr(ctx, -.48, -.46, .96, .46, .2); paint(ctx, "#123049", lw * .8);
      rr(ctx, -.42, -.41, .84, .36, .16); ctx.fillStyle = "rgba(92,242,255,.9)"; ctx.fill();
      ctx.fillStyle = O;
      if (fract(t / 3.7) < .035){ ctx.fillRect(-.27, -.24, .18, .05); ctx.fillRect(.09, -.24, .18, .05); }
      else { circle(ctx, -.18, -.23, .08); ctx.fill(); circle(ctx, .18, -.23, .08); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, .06, .14, .2 * Math.PI, .8 * Math.PI); ctx.lineWidth = lw * .7; ctx.strokeStyle = O; ctx.stroke();
      ["#FF5CD6", "#FFE45C", "#5CF2FF"].forEach((cl, i) => { circle(ctx, -.2 + i * .2, .34, .06); paint(ctx, cl, lw * .4); });
    },
    explorer(ctx, t, lw){
      const wv = Math.sin(t * 7) * .3;
      rr(ctx, -.66, .02, .34, .52, .12); paint(ctx, "#FF8A3D", lw);
      for (const s of [-1, 1]){ rr(ctx, s * .2 - .1, .58, .2, .24, .06); paint(ctx, "#2B3A8C", lw * .8); ctx.beginPath(); ctx.ellipse(s * .24, .86, .2, .11, 0, 0, TAU); paint(ctx, "#FF4D5E", lw * .8); ctx.fillStyle = "#fff"; ctx.fillRect(s * .24 - .18, .9, .36, .04); }
      rr(ctx, -.38, .08, .76, .56, .2); paint(ctx, "#2E7BEA", lw);
      ctx.beginPath(); ctx.moveTo(-.3, .12); ctx.lineTo(-.22, .58); ctx.lineWidth = lw * .9; ctx.strokeStyle = "#C25E12"; ctx.stroke();
      const hx = .72, hy = -.22 + wv * .3;
      ctx.beginPath(); ctx.moveTo(.3, .24); ctx.lineTo(hx, hy); ctx.lineWidth = .26; ctx.strokeStyle = O; ctx.stroke(); ctx.lineWidth = .14; ctx.strokeStyle = "#2E7BEA"; ctx.stroke();
      circle(ctx, hx, hy, .11); paint(ctx, "#8D5A3B", lw * .7);
      circle(ctx, 0, -.24, .4); paint(ctx, "#8D5A3B", lw);
      ctx.beginPath(); ctx.ellipse(0, -.5, .6, .12, 0, 0, TAU); paint(ctx, "#FFD23F", lw * .9);
      ctx.beginPath(); ctx.arc(0, -.53, .34, Math.PI, TAU); ctx.closePath(); paint(ctx, "#FFD23F", lw * .9);
      ctx.fillStyle = "#C98A1B"; ctx.fillRect(-.33, -.62, .66, .08);
      face(ctx, 0, -.16, .36, t);
      ctx.fillStyle = "rgba(255,120,140,.45)"; circle(ctx, -.24, -.12, .06); ctx.fill(); circle(ctx, .24, -.12, .06); ctx.fill();
    },
    plain(ctx, t, lw){
      const J = [1, .9, .97, .86, 1, .92, .98, .88, 1, .9, .95, .87];
      ctx.beginPath(); J.forEach((j, i) => { const a = i / J.length * TAU; ctx.lineTo(Math.cos(a) * .82 * j, Math.sin(a) * .82 * j); }); ctx.closePath(); paint(ctx, "#F4E9CF", lw);
      ctx.beginPath(); ctx.moveTo(-.62, -.28); ctx.lineTo(-.4, -.42); ctx.lineTo(-.12, -.62); ctx.moveTo(.2, .44); ctx.lineTo(.52, .32); ctx.moveTo(-.5, .3); ctx.lineTo(-.3, .55); ctx.moveTo(.4, -.5); ctx.lineTo(.62, -.2);
      ctx.lineWidth = lw * .45; ctx.strokeStyle = "rgba(26,11,69,.28)"; ctx.stroke();
      face(ctx, 0, .02, .44, t);
    },
  };
  /** Draws a hero at (x, y) with radius r. o: { t, rot, sx, sy, aura, neon } (sx/sy squash along the screen). */
  function drawHero(ctx, kind, x, y, r, o){
    ctx.save(); ctx.translate(x, y);
    if (o.aura) glowDot(ctx, 0, 0, r * 1.75, o.neon, o.aura);
    ctx.scale(o.sx || 1, o.sy || 1); ctx.rotate(o.rot || 0); ctx.scale(r, r);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    (HEROES[kind] || HEROES.plain)(ctx, o.t || 0, .12);
    ctx.restore();
  }

  /* ---------- Collectibles, power-ups and things in the air ---------- */
  const itemColor = (G) => (G.c.item === "gem" ? "#5CC8FF" : "#FFD23F");
  function drawItem(ctx, kind, x, y, r, o){
    if (o.glow) glowDot(ctx, x, y, r * 2.4, kind === "gem" ? "#5CC8FF" : "#FFD23F", o.glow);
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.lineJoin = "round";
    if (kind === "gem"){
      ctx.beginPath(); ctx.moveTo(-.55 * r, -.72 * r); ctx.lineTo(.55 * r, -.72 * r); ctx.lineTo(r, -.18 * r); ctx.lineTo(0, r); ctx.lineTo(-r, -.18 * r); ctx.closePath();
      const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#A8F3FF"); g.addColorStop(1, "#2A62FF"); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = r * .14; ctx.strokeStyle = O; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r, -.18 * r); ctx.lineTo(r, -.18 * r); ctx.moveTo(-.25 * r, -.72 * r); ctx.lineTo(-.42 * r, -.18 * r); ctx.lineTo(0, r); ctx.lineTo(.42 * r, -.18 * r); ctx.lineTo(.25 * r, -.72 * r);
      ctx.lineWidth = r * .06; ctx.strokeStyle = "rgba(26,11,69,.4)"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-.45 * r, -.62 * r); ctx.lineTo(-.1 * r, -.62 * r); ctx.lineTo(-.3 * r, -.25 * r); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fill();
    } else {
      starPath(ctx, 0, 0, r, 0);
      const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#FFF3A6"); g.addColorStop(1, "#FFAE1F"); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = r * .14; ctx.strokeStyle = O; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-.22 * r, -.28 * r, .1 * r, .2 * r, -.5, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.fill();
    }
    if (o.face) face(ctx, 0, kind === "gem" ? -.08 * r : .08 * r, r * .42, o.t || 0);
    ctx.restore();
  }
  const POWERS = {
    multi:  { name:"Triple hero!",   color:"#FF5CD6", dur:0 },
    wide:   { name:"Wide paddle!",   color:"#5CF2FF", dur:12 },
    sticky: { name:"Sticky paddle!", color:"#B6FF5C", dur:14 },
    slow:   { name:"Slow-mo!",       color:"#9DB4FF", dur:9 },
    comet:  { name:"Comet!",         color:"#FF9A3D", dur:9 },
  };
  function powerIcon(ctx, kind, x, y, r, color){
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = r * .2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (kind === "multi"){ for (let i = 0; i < 3; i++){ const a = -Math.PI / 2 + i * TAU / 3; circle(ctx, Math.cos(a) * r * .45, Math.sin(a) * r * .45, r * .27); ctx.fill(); } }
    else if (kind === "wide"){ ctx.beginPath(); ctx.moveTo(-r * .75, 0); ctx.lineTo(r * .75, 0); ctx.moveTo(-r * .42, -r * .32); ctx.lineTo(-r * .75, 0); ctx.lineTo(-r * .42, r * .32); ctx.moveTo(r * .42, -r * .32); ctx.lineTo(r * .75, 0); ctx.lineTo(r * .42, r * .32); ctx.stroke(); }
    else if (kind === "sticky"){ ctx.beginPath(); ctx.moveTo(0, -r * .72); ctx.bezierCurveTo(r * .6, -r * .05, r * .55, r * .62, 0, r * .62); ctx.bezierCurveTo(-r * .55, r * .62, -r * .6, -r * .05, 0, -r * .72); ctx.fill(); }
    else if (kind === "slow"){ circle(ctx, 0, 0, r * .62); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * .4); ctx.moveTo(0, 0); ctx.lineTo(r * .3, r * .12); ctx.stroke(); }
    else { circle(ctx, r * .25, -r * .25, r * .32); ctx.fill(); ctx.beginPath(); for (const k of [-.28, 0, .28]){ ctx.moveTo(r * (.05 + k), r * (-.05 + k)); ctx.lineTo(r * (-.6 + k), r * (.6 + k)); } ctx.stroke(); }
    ctx.restore();
  }
  function drawOrb(ctx, G, o){
    const P = POWERS[o.kind], S = G.S, r = 22 * S * (1 + .06 * Math.sin(G.t * 4 + o.nx * 9)), a = clamp(o.life / 2, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    glowDot(ctx, o.x, o.y, r * 2.4, P.color, .45);
    circle(ctx, o.x, o.y, r); ctx.fillStyle = "rgba(14,8,40,.85)"; ctx.fill();
    K.neon(ctx, () => circle(ctx, o.x, o.y, r), P.color, 2.6 * S);
    powerIcon(ctx, o.kind, o.x, o.y, r * .62, "#FFFFFF");
    ctx.restore();
  }
  function drawBumper(ctx, G, b){
    const { S, th } = G, r = b.r * (1 + .18 * b.lit);
    glowDot(ctx, b.x, b.y, r * 2.1, th.neon2, .22 + .4 * b.lit);
    const g = ctx.createRadialGradient(b.x - r * .3, b.y - r * .35, r * .1, b.x, b.y, r);
    g.addColorStop(0, "#FFFFFF"); g.addColorStop(.4, th.accent); g.addColorStop(1, hexA(th.accent, .75));
    circle(ctx, b.x, b.y, r); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 3 * S; ctx.strokeStyle = O; ctx.stroke();
    K.neon(ctx, () => circle(ctx, b.x, b.y, r * .66), b.lit > .15 ? th.accent : th.neon, 2.2 * S);
    starPath(ctx, b.x, b.y, r * .3, G.t * .8); ctx.fillStyle = "#FFFFFF"; ctx.fill();
  }
  function drawSpinner(ctx, G, s){
    const { S, th } = G;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a);
    glowDot(ctx, 0, 0, s.L * 1.1, th.neon, .18);
    rr(ctx, -s.L, -s.th, s.L * 2, s.th * 2, s.th); ctx.fillStyle = th.accent; ctx.fill(); ctx.lineWidth = 2.5 * S; ctx.strokeStyle = O; ctx.stroke();
    ctx.fillStyle = "rgba(26,11,69,.35)"; for (let i = -3; i <= 3; i++) if (i) ctx.fillRect(i * s.L / 4 - s.th * .3, -s.th * .7, s.th * .6, s.th * 1.4);
    circle(ctx, 0, 0, s.th * 1.6); paint(ctx, "#FFFFFF", 2.5 * S);
    ctx.restore();
  }
  function drawPortal(ctx, G, p, color, dir){
    const S = G.S, r = p.r;
    glowDot(ctx, p.x, p.y, r * 1.9, color, .4);
    ctx.save(); ctx.translate(p.x, p.y);
    circle(ctx, 0, 0, r); ctx.fillStyle = "rgba(10,6,30,.8)"; ctx.fill();
    ctx.lineCap = "round";
    for (let k = 0; k < 3; k++){ ctx.save(); ctx.rotate(G.t * dir * (1.2 + k * .6)); ctx.setLineDash([r * .5, r * .32]); ctx.lineWidth = (3.2 - k * .6) * S; ctx.strokeStyle = k === 1 ? "#FFFFFF" : color; circle(ctx, 0, 0, r * (.95 - k * .26)); ctx.stroke(); ctx.restore(); }
    ctx.restore();
  }
  function drawHazard(ctx, G, z){
    const S = G.S, r = z.r, w = Math.sin(G.t * 28) * .14 * z.wob;
    ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(w + (z.kind === "rock" ? G.lt * .35 * z.dir : 0));
    if (z.kind === "rock"){
      const J = [1, .84, .96, .8, 1.02, .88, .95, .82, .98];
      ctx.beginPath(); J.forEach((j, i) => { const a = i / J.length * TAU; ctx.lineTo(Math.cos(a) * r * 1.15 * j, Math.sin(a) * r * 1.1 * j); }); ctx.closePath();
      const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#A89A8C"); g.addColorStop(1, "#5E5248"); paint(ctx, g, 3 * S);
      ctx.fillStyle = "rgba(40,30,26,.35)"; circle(ctx, -r * .35, -r * .2, r * .22); ctx.fill(); circle(ctx, r * .35, r * .25, r * .16); ctx.fill(); circle(ctx, r * .2, -r * .45, r * .1); ctx.fill();
    } else {
      const B = [[-.6, .12, .55], [0, -.22, .7], [.6, .06, .55], [.05, .3, .55]].map((b) => [b[0] * r, b[1] * r, b[2] * r]);
      blobs(ctx, B.map((b) => [b[0], b[1], b[2] + 3 * S]), O);
      blobs(ctx, B, "#8E86B8");
      blobs(ctx, [[-r * .15, -r * .35, r * .45], [r * .45, -r * .08, r * .3]], "#B5AEDB");
      ctx.strokeStyle = O; ctx.lineWidth = 2.4 * S; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(-r * .25, -r * .02, r * .12, .1 * Math.PI, .9 * Math.PI); ctx.moveTo(r * .37, -r * .02); ctx.arc(r * .25, -r * .02, r * .12, .1 * Math.PI, .9 * Math.PI); ctx.stroke();
      circle(ctx, 0, r * .25, r * .08); ctx.fillStyle = O; ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- The paddle, themed per world ---------- */
  const PADDLE_NAME = { space:"neon bar", sky:"cloud", river:"lily pad", hills:"trampoline", treehouse:"leaf", pinwheel:"flower trampoline" };
  function drawPaddle(ctx, G){
    const { S, th, t } = G, w = G.pwCur, x = G.px, x0 = x - w / 2, x1 = x + w / 2, T = 22 * S, dip = G.dip;
    const y = G.padY, cx = clamp(G.dipX, x0 + T, x1 - T), world = PADDLE_NAME[G.c.world] ? G.c.world : "space";
    ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
    glowDot(ctx, x, y + T * .6, w * .62, th.neon, .22);
    if (world === "space"){
      const yy = y + dip * .6;
      for (const i of [-.32, 0, .32]){ const jx = x + i * w, f = 1 + .25 * Math.sin(t * 40 + i * 9); ctx.beginPath(); ctx.moveTo(jx - 7 * S, yy + T * .9); ctx.lineTo(jx, yy + T + 20 * S * f); ctx.lineTo(jx + 7 * S, yy + T * .9); ctx.closePath(); ctx.fillStyle = hexA(th.neon2, .85); ctx.fill(); }
      rr(ctx, x0, yy, w, T, T / 2); ctx.fillStyle = "#170F3A"; ctx.fill();
      K.neon(ctx, () => rr(ctx, x0, yy, w, T, T / 2), th.neon, 3 * S);
      const n = 7; for (let i = 0; i < n; i++){ const k = .5 + .5 * Math.sin(t * 6 - i * .9); rr(ctx, x0 + T * .6 + i * (w - T * 1.2) / n + 2 * S, yy + T * .34, (w - T * 1.2) / n - 4 * S, T * .32, 3 * S); ctx.fillStyle = hexA(i % 2 ? th.neon : th.neon2, .35 + .55 * k); ctx.fill(); }
    } else if (world === "sky"){
      const yy = y + dip * .6, n = Math.max(4, Math.round(w / (T * 1.5))), B = [];
      for (let i = 0; i < n; i++){ const k = n === 1 ? .5 : i / (n - 1); B.push([x0 + T * .7 + k * (w - T * 1.4), yy + T * .62 - (i % 2 ? T * .28 : 0), T * (i % 2 ? 1.05 : .85)]); }
      B.push([x, yy + T * .7, T * .8]);
      blobs(ctx, B.map((b) => [b[0], b[1], b[2] + 3 * S]), O);
      blobs(ctx, B.map((b) => [b[0], b[1] + 3 * S, b[2]]), "#C9DEFF");
      blobs(ctx, B.map((b) => [b[0], b[1] - 2 * S, b[2] * .92]), "#FFFFFF");
      ctx.strokeStyle = O; ctx.lineWidth = 2.4 * S;
      ctx.beginPath(); ctx.arc(x - T * .45, yy + T * .5, T * .16, 1.1 * Math.PI, 1.9 * Math.PI); ctx.moveTo(x + T * .61, yy + T * .5); ctx.arc(x + T * .45, yy + T * .5, T * .16, 1.1 * Math.PI, 1.9 * Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, yy + T * .72, T * .2, .15 * Math.PI, .85 * Math.PI); ctx.stroke();
      ctx.fillStyle = "rgba(255,122,182,.45)"; circle(ctx, x - T * .8, yy + T * .75, T * .16); ctx.fill(); circle(ctx, x + T * .8, yy + T * .75, T * .16); ctx.fill();
    } else if (world === "river"){
      const yc = y + T * .45 + dip * .5;
      for (let k = 0; k < 2; k++){ const f = fract(t * .45 + k * .5); ctx.beginPath(); ctx.ellipse(x, yc + T * .4, w * .5 * (1 + f * .45), T * .7 * (1 + f * .9), 0, 0, TAU); ctx.lineWidth = 2 * S; ctx.strokeStyle = hexA(th.neon, .45 * (1 - f)); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(x, yc, w / 2, T * .64, 0, Math.PI / 2 + .28, Math.PI / 2 - .28 + TAU); ctx.lineTo(x, yc); ctx.closePath();
      const g = ctx.createLinearGradient(0, yc - T, 0, yc + T); g.addColorStop(0, "#7BE38A"); g.addColorStop(1, "#2E9A4F"); paint(ctx, g, 3 * S);
      ctx.beginPath(); for (let i = 0; i < 7; i++){ const a = Math.PI / 2 + .6 + i * (TAU - 1.2) / 6; ctx.moveTo(x, yc); ctx.lineTo(x + Math.cos(a) * w * .42, yc + Math.sin(a) * T * .52); } ctx.lineWidth = 1.6 * S; ctx.strokeStyle = "rgba(220,255,200,.55)"; ctx.stroke();
      const lx = x0 + w * .16, ly = yc - T * .2;
      for (let i = 0; i < 5; i++){ ctx.save(); ctx.translate(lx, ly); ctx.rotate(-1.1 + i * .55); ctx.beginPath(); ctx.ellipse(0, -T * .42, T * .2, T * .42, 0, 0, TAU); paint(ctx, i % 2 ? "#FF9EC4" : "#FFC2DA", 2 * S); ctx.restore(); }
      circle(ctx, lx, ly, T * .16); paint(ctx, "#FFD23F", 2 * S);
    } else if (world === "treehouse"){
      const yc = y + T * .35 + dip * .4;
      ctx.beginPath(); ctx.moveTo(x1 - T * .2, yc + T * .1); ctx.quadraticCurveTo(x1 + T * .5, yc + T * .1, x1 + T * .45, yc - T * .4); ctx.lineWidth = 4 * S; ctx.strokeStyle = "#6B4A26"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0, yc); ctx.quadraticCurveTo(cx, yc - T * .55 + dip * 2, x1, yc); ctx.quadraticCurveTo(x + w * .1, yc + T * 2, x0, yc); ctx.closePath();
      const g = ctx.createLinearGradient(0, yc - T, 0, yc + T * 1.2); g.addColorStop(0, "#D4FF7A"); g.addColorStop(1, "#3E9B3A"); paint(ctx, g, 3 * S);
      ctx.beginPath(); ctx.moveTo(x0 + T * .3, yc + T * .05); ctx.quadraticCurveTo(x, yc + T * .5 + dip, x1 - T * .3, yc + T * .05); ctx.lineWidth = 2.4 * S; ctx.strokeStyle = "rgba(240,255,200,.8)"; ctx.stroke();
      ctx.beginPath(); for (let i = 1; i < 6; i++){ const vx = x0 + w * i / 6, vy = yc + T * .3; ctx.moveTo(vx, vy); ctx.lineTo(vx + w * .06, vy - T * .28); ctx.moveTo(vx, vy); ctx.lineTo(vx + w * .05, vy + T * .38); } ctx.lineWidth = 1.5 * S; ctx.strokeStyle = "rgba(240,255,200,.5)"; ctx.stroke();
      K.neon(ctx, () => { ctx.beginPath(); ctx.moveTo(x0 + T * .2, yc - T * .05); ctx.quadraticCurveTo(cx, yc - T * .55 + dip * 2, x1 - T * .2, yc - T * .05); }, th.neon, 1.6 * S);
    } else {
      // hills = rainbow trampoline; pinwheel = flower trampoline (petals around the rim and a stem)
      const yy = y + dip * .3, flower = world === "pinwheel";
      if (flower){
        ctx.beginPath(); ctx.moveTo(x, yy + T); ctx.lineTo(x, yy + T * 3.2); ctx.lineWidth = 6 * S; ctx.strokeStyle = "#2E8B3A"; ctx.stroke();
        for (const s of [-1, 1]){ ctx.save(); ctx.translate(x + s * T * .55, yy + T * 2.3); ctx.rotate(s * .7); ctx.beginPath(); ctx.ellipse(0, 0, T * .55, T * .22, 0, 0, TAU); paint(ctx, "#5CC46B", 2 * S); ctx.restore(); }
        const n = Math.max(6, Math.round(w / (T * .9)));
        for (let i = 0; i <= n; i++){ const px = x0 + i * w / n; ctx.save(); ctx.translate(px, yy + T * .5); ctx.rotate((i / n - .5) * 1.2); ctx.beginPath(); ctx.ellipse(0, T * .35, T * .32, T * .55, 0, 0, TAU); paint(ctx, i % 2 ? th.neon2 : "#FF9EC4", 2 * S); ctx.restore(); }
      } else {
        for (const s of [-1, 1]){ ctx.beginPath(); ctx.moveTo(x + s * w * .36, yy + T * .5); ctx.lineTo(x + s * w * .44, yy + T * 1.9); ctx.lineWidth = 6 * S; ctx.strokeStyle = O; ctx.stroke(); ctx.lineWidth = 3 * S; ctx.strokeStyle = th.wall; ctx.stroke(); }
      }
      rr(ctx, x0, yy + T * .15, w, T * .6, T * .3); paint(ctx, flower ? "#FFD23F" : "#2B2470", 3 * S);
      const cols = flower ? ["#FFF3A0", "#FFE45C", "#FFD23F", "#FFB321"] : ["#FF6B6B", "#FF9F43", "#FFE45C", "#7BD15C", "#5CC8FF", "#8F6BFF"];
      cols.forEach((col, k) => { ctx.beginPath(); ctx.moveTo(x0 + T * .35, yy + k * 2.2 * S); ctx.quadraticCurveTo(cx, yy + k * 2.2 * S + dip * 2, x1 - T * .35, yy + k * 2.2 * S); ctx.lineWidth = 3 * S; ctx.strokeStyle = col; ctx.stroke(); });
      for (const s of [-1, 1]){ circle(ctx, x + s * (w / 2 - T * .3), yy + T * .2, T * .3); paint(ctx, flower ? th.neon2 : th.accent, 2.5 * S); }
    }
    ctx.restore();
  }

  /* ---------- Worlds: 2-3 parallax layers each, with moving props (p = parallax from the paddle, -1..1) ---------- */
  function neonGrid(ctx, W, H, S, t, p, color, y0){
    const g = ctx.createLinearGradient(0, y0, 0, H); g.addColorStop(0, "rgba(10,4,40,.2)"); g.addColorStop(1, "rgba(10,4,40,.75)"); ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.5 * S; ctx.globalAlpha = .32;
    const vx = W / 2 - p * 30 * S;
    ctx.beginPath(); for (let i = -12; i <= 12; i++){ ctx.moveTo(vx + i * W * .02, y0); ctx.lineTo(vx + i * W * .16, H); }
    const sc = fract(t * .35); for (let k = 0; k < 7; k++){ const f = (k + sc) / 7, y = y0 + (H - y0) * f * f; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke(); ctx.globalAlpha = .8; ctx.lineWidth = 2.5 * S; ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke(); ctx.restore();
  }
  const WORLDS = {
    space(o){
      const { ctx, W, H, S, t, p, th } = o;
      for (let i = 0; i < 3; i++) glowDot(ctx, W * (.18 + .32 * i) + Math.sin(t * .07 + i * 2) * 40 * S - p * 6 * S, H * (.28 + .16 * (i % 2)), 250 * S, i % 2 ? th.neon : th.neon2, .15);
      if (!o.plain){
        const fx = W * .1 - p * 8 * S, fy = H * .6, fr = 20 * S, g0 = ctx.createRadialGradient(fx - fr * .4, fy - fr * .4, fr * .1, fx, fy, fr);
        g0.addColorStop(0, "#FFFFFF"); g0.addColorStop(.3, th.neon); g0.addColorStop(1, th.fog); circle(ctx, fx, fy, fr); ctx.fillStyle = g0; ctx.fill();
        for (let i = 0; i < 6; i++){ const x = fract(i * .173 + t * .006 * (1 + i % 3)) * W - p * 20 * S, y = H * (.15 + .11 * i); sparkle(ctx, x, y, (5 + 3 * (i % 2)) * S, i % 2 ? th.neon : "#FFFFFF", .35 + .35 * Math.sin(t * 2 + i)); }
        const k = fract(t / 9); if (k < .14){ const q = k / .14, sx = W * (.15 + .6 * q), sy = H * (.1 + .18 * q), a = Math.sin(q * Math.PI) * .7, gl = ctx.createLinearGradient(sx - 90 * S, sy - 27 * S, sx, sy); gl.addColorStop(0, "rgba(255,255,255,0)"); gl.addColorStop(1, "rgba(255,255,255," + a + ")"); ctx.strokeStyle = gl; ctx.lineWidth = 3 * S; ctx.beginPath(); ctx.moveTo(sx - 90 * S, sy - 27 * S); ctx.lineTo(sx, sy); ctx.stroke(); }
      }
      const X = W * .74 - p * 16 * S, Y = H * .3, R = 58 * S;
      ctx.save(); ctx.lineWidth = 7 * S; ctx.strokeStyle = hexA(th.accent, .6);
      ctx.beginPath(); ctx.ellipse(X, Y, R * 1.8, R * .42, -.25, Math.PI, TAU); ctx.stroke();
      const g = ctx.createRadialGradient(X - R * .35, Y - R * .35, R * .1, X, Y, R); g.addColorStop(0, "#B79CFF"); g.addColorStop(.6, th.wall); g.addColorStop(1, th.fog);
      circle(ctx, X, Y, R); ctx.fillStyle = g; ctx.fill();
      ctx.save(); circle(ctx, X, Y, R); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(X - R, Y - R * .35, R * 2, R * .18); ctx.fillRect(X - R, Y + R * .15, R * 2, R * .12); ctx.restore();
      ctx.beginPath(); ctx.ellipse(X, Y, R * 1.8, R * .42, -.25, 0, Math.PI); ctx.stroke();
      const ma = t * .3; circle(ctx, X + Math.cos(ma) * R * 2.3, Y + Math.sin(ma) * R * .9, 10 * S); ctx.fillStyle = "#E7E2FF"; ctx.fill();
      ctx.restore();
      neonGrid(ctx, W, H, S, t, p, th.neon, H * .8);
    },
    sky(o){
      const { ctx, W, H, S, t, p, th } = o, ws = o.wind ? 2.2 : 1;
      const sx = W * .13 - p * 4 * S, sy = H * .3;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(t * .08); ctx.fillStyle = "rgba(255,246,200,.22)";
      for (let i = 0; i < 12; i++){ ctx.rotate(TAU / 12); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14 * S, -160 * S); ctx.lineTo(14 * S, -160 * S); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      glowDot(ctx, sx, sy, 95 * S, "#FFF3A0", .75); circle(ctx, sx, sy, 34 * S); ctx.fillStyle = "#FFE680"; ctx.fill();
      for (let i = 0; i < 8; i++) cloudAt(ctx, W * i / 7 - p * 5 * S + Math.sin(t * .1 + i) * 6 * S, H * .82, 105 * S, "rgba(255,255,255,.45)");
      for (let i = 0; i < 4; i++){ const span = W + 300 * S, x = fract(i * .27 + t * ws * (9 + i * 4) * S / span) * span - 150 * S - p * (12 + i * 5) * S; cloudAt(ctx, x, H * (.2 + .13 * i), (38 + 10 * (i % 2)) * S, "rgba(255,255,255,.85)"); }
      if (!o.plain){
        [[.3, th.accent, th.neon2], [.72, "#5CF2FF", "#FFFFFF"]].forEach(([bx, c1, c2], i) => {
          const k = fract(t * .012 + i * .5), x = W * bx + Math.sin(t * .2 + i) * 30 * S - p * 18 * S, y = H * (.92 - k * .9), s = (22 + 6 * i) * S, a = Math.min(1, Math.sin(k * Math.PI) * 3);
          ctx.save(); ctx.globalAlpha = a * .9;
          ctx.beginPath(); ctx.moveTo(x - s * .35, y + s * .8); ctx.lineTo(x - s * .2, y + s * 1.15); ctx.moveTo(x + s * .35, y + s * .8); ctx.lineTo(x + s * .2, y + s * 1.15); ctx.lineWidth = 1.5 * S; ctx.strokeStyle = O; ctx.stroke();
          rr(ctx, x - s * .22, y + s * 1.12, s * .44, s * .3, 3 * S); paint(ctx, "#B9773A", 1.5 * S);
          ctx.beginPath(); ctx.moveTo(x, y + s * .9); ctx.bezierCurveTo(x - s * 1.1, y + s * .3, x - s * .9, y - s, x, y - s); ctx.bezierCurveTo(x + s * .9, y - s, x + s * 1.1, y + s * .3, x, y + s * .9); ctx.closePath();
          ctx.fillStyle = c1; ctx.fill(); ctx.save(); ctx.clip(); ctx.fillStyle = c2; for (const q of [-.5, .5]){ ctx.beginPath(); ctx.ellipse(x + q * s * .62, y, s * .17, s * 1.1, 0, 0, TAU); ctx.fill(); } ctx.restore();
          ctx.lineWidth = 2 * S; ctx.strokeStyle = O; ctx.stroke(); ctx.restore();
        });
        ctx.strokeStyle = "rgba(26,11,69,.45)"; ctx.lineWidth = 2 * S; ctx.beginPath();
        for (let i = 0; i < 3; i++){ const bx = fract(.2 + i * .07 + t * .02 * ws) * (W + 100 * S) - 50 * S, by = H * (.15 + .04 * i) + Math.sin(t + i) * 8 * S, f = Math.sin(t * 9 + i) * 5 * S; ctx.moveTo(bx - 9 * S, by - f); ctx.quadraticCurveTo(bx - 4 * S, by - 2 * S, bx, by); ctx.quadraticCurveTo(bx + 4 * S, by - 2 * S, bx + 9 * S, by - f); }
        ctx.stroke();
      }
      for (let i = 0; i < 9; i++){ const x = W * i / 8 - p * 22 * S; cloudAt(ctx, x, H * .99, 80 * S, "#D8E8FF"); cloudAt(ctx, x + 20 * S, H * 1.01, 76 * S, "#FFFFFF"); }
    },
    river(o){
      const { ctx, W, H, S, t, p, th } = o;
      ctx.beginPath(); ctx.moveTo(0, H); for (let i = 0; i <= 16; i++){ const x = i / 16 * (W + 40 * S) - 20 * S - p * 5 * S; ctx.lineTo(x, H * .56 + (i % 2 ? 26 * S : -(30 + 24 * ((i * 7) % 3)) * S)); } ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = hexA(th.fog, .55); ctx.fill();
      for (let k = 0; k < 2; k++){
        const col = k ? th.neon : th.neon2;
        ctx.beginPath(); for (let i = 0; i <= 40; i++){ const x = i / 40 * W, y = H * (.24 + .15 * k) + Math.sin(i / 40 * TAU * 1.3 + t * .7 + k * 2) * 18 * S - p * 4 * S; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.lineWidth = 12 * S; ctx.strokeStyle = hexA(col, .14); ctx.stroke(); ctx.lineWidth = 2.5 * S; ctx.strokeStyle = hexA(col, .5); ctx.stroke();
      }
      const tree = []; for (let i = 0; i < 15; i++) tree.push([W * i / 14 - p * 10 * S, H * .72 + ((i * 5) % 3) * 6 * S, (26 + 10 * ((i * 37) % 3)) * S]);
      blobs(ctx, tree, th.fog);
      const y0 = H * .76, g = ctx.createLinearGradient(0, y0, 0, H); g.addColorStop(0, hexA(th.wall, .95)); g.addColorStop(1, th.fog); ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);
      ctx.save(); ctx.lineWidth = 2 * S; ctx.lineCap = "round";
      for (let r = 0; r < 5; r++){ ctx.setLineDash([30 * S, 26 * S]); ctx.lineDashOffset = -t * 40 * S * (r % 2 ? 1 : -.7) - p * 12 * S; ctx.strokeStyle = "rgba(255,255,255," + (.18 + r * .05) + ")"; const y = y0 + (H - y0) * (r + .4) / 5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.restore();
      if (!o.plain){
        for (const side of [0, 1]) for (let j = 0; j < 4; j++){
          const bx = side ? W - (14 + j * 15) * S : (14 + j * 15) * S, sw = Math.sin(t * 1.4 + j + side) * 6 * S, top = H * .7 + j * 9 * S;
          ctx.beginPath(); ctx.moveTo(bx, H); ctx.quadraticCurveTo(bx, top + 40 * S, bx + sw, top); ctx.lineWidth = 3 * S; ctx.strokeStyle = "#2E8B57"; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(bx + sw, top, 4 * S, 11 * S, sw / (40 * S), 0, TAU); ctx.fillStyle = "#7A4B2A"; ctx.fill();
        }
        for (let i = 0; i < 10; i++){ const x = W * fract(i * .137 + Math.sin(t * .2 + i) * .03), y = H * (.3 + .4 * fract(i * .31)) + Math.sin(t * .9 + i * 2) * 14 * S; glowDot(ctx, x, y, 9 * S, th.accent, .45 + .3 * Math.sin(t * 2 + i)); }
      }
    },
    hills(o){
      const { ctx, W, H, S, t, p, th } = o;
      if (!o.plain){ const X = W * .5 - p * 6 * S, Y = H * .92; ["#FF6B6B", "#FF9F43", "#FFE45C", "#7BD15C", "#5CC8FF", "#8F6BFF"].forEach((col, k) => { ctx.beginPath(); ctx.arc(X, Y, W * .46 - k * 15 * S, Math.PI, TAU); ctx.lineWidth = 15 * S; ctx.strokeStyle = hexA(col, .3); ctx.stroke(); }); }
      for (let i = 0; i < 3; i++){ const x = fract(i * .37 + t * .008) * (W + 200 * S) - 100 * S - p * 8 * S; cloudAt(ctx, x, H * (.16 + .1 * i), 34 * S, "rgba(255,255,255,.55)"); }
      const L = [[H * .64, 24 * S, 1.5, 0, 5, hexA(th.wall, .7)], [H * .72, 20 * S, 2.2, 1.7, 11, hexA(th.fog, .92)], [H * .8, 16 * S, 1.2, .6, 20, th.ground]];
      L.forEach(([y, amp, fr, ph, par, col], li) => {
        const off = p * par * S; hillPath(ctx, W, H, y, amp, fr, ph, off); ctx.fillStyle = col; ctx.fill();
        if (li === 1 && !o.plain) [.2, .52, .8].forEach((tx, k) => { const x = W * tx, hy = hillY(W, y, amp, fr, ph, off, x); ctx.beginPath(); ctx.moveTo(x, hy); ctx.lineTo(x, hy - 30 * S); ctx.lineWidth = 4 * S; ctx.strokeStyle = "#5B3A2A"; ctx.stroke(); circle(ctx, x, hy - 38 * S, 16 * S); paint(ctx, [th.accent, "#FFE45C", "#5CF2FF"][k], 2 * S); });
        if (li === 2){
          ctx.save(); hillPath(ctx, W, H, y, amp, fr, ph, off); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,.12)"; for (let s = 0; s < 6; s++) ctx.fillRect(0, y + 10 * S + s * 22 * S, W, 8 * S); ctx.restore();
          if (!o.plain) for (let i = 0; i < 12; i++){ const x = W * (i + .5) / 12, hy = hillY(W, y, amp, fr, ph, off, x) - 2 * S, sw = Math.sin(t * 1.6 + i) * 4 * S; ctx.beginPath(); ctx.moveTo(x, hy); ctx.lineTo(x + sw, hy - 16 * S); ctx.lineWidth = 2.2 * S; ctx.strokeStyle = "#2E7D32"; ctx.stroke(); const col = ["#FF6B6B", "#FFE45C", "#FF9EC4", "#5CC8FF"][i % 4]; for (let k = 0; k < 5; k++){ const a = k / 5 * TAU + t * .3; circle(ctx, x + sw + Math.cos(a) * 5 * S, hy - 16 * S + Math.sin(a) * 5 * S, 3.6 * S); ctx.fillStyle = col; ctx.fill(); } circle(ctx, x + sw, hy - 16 * S, 2.8 * S); ctx.fillStyle = "#FFFFFF"; ctx.fill(); }
        }
      });
    },
    treehouse(o){
      const { ctx, W, H, S, t, p, th } = o;
      for (let i = 0; i < 3; i++){ const x = W * (.25 + .25 * i) + Math.sin(t * .1 + i) * 20 * S; ctx.beginPath(); ctx.moveTo(x - 20 * S, 0); ctx.lineTo(x + 30 * S, 0); ctx.lineTo(x + 170 * S, H); ctx.lineTo(x + 70 * S, H); ctx.closePath(); ctx.fillStyle = hexA(th.neon2, .06); ctx.fill(); }
      const far = []; for (let i = 0; i < 9; i++) far.push([W * i / 8 - p * 6 * S, H * .02 + ((i * 3) % 2) * 20 * S, (80 + 25 * ((i * 7) % 3)) * S]); blobs(ctx, far, hexA(th.fog, .95));
      ctx.fillStyle = hexA(th.fog, .8); [.3, .55, .72].forEach((x) => ctx.fillRect(W * x - p * 6 * S, 0, 22 * S, H));
      const lx = W * .045 - p * 14 * S, rx = W * .955 - p * 14 * S;
      for (const [bx, wd] of [[lx, 70 * S], [rx, 60 * S]]){ const g = ctx.createLinearGradient(bx - wd / 2, 0, bx + wd / 2, 0); g.addColorStop(0, "#5E3B1E"); g.addColorStop(.5, th.ground); g.addColorStop(1, "#4A2E17"); ctx.fillStyle = g; ctx.fillRect(bx - wd / 2, 0, wd, H); ctx.strokeStyle = "rgba(40,22,10,.4)"; ctx.lineWidth = 2 * S; ctx.beginPath(); for (let k = 0; k < 6; k++){ ctx.moveTo(bx - wd * .2 + (k % 2) * wd * .3, H * k / 6); ctx.lineTo(bx - wd * .15 + (k % 2) * wd * .3, H * k / 6 + 40 * S); } ctx.stroke(); }
      if (!o.plain){
        const hx = lx - 20 * S, hy = H * .5, hw = 110 * S, hh = 72 * S;
        ctx.fillStyle = "#6B4423"; ctx.fillRect(hx - 10 * S, hy + hh, hw + 30 * S, 10 * S);
        rr(ctx, hx, hy, hw, hh, 4 * S); paint(ctx, th.wall, 3 * S);
        ctx.strokeStyle = "rgba(60,30,10,.45)"; ctx.lineWidth = 1.6 * S; ctx.beginPath(); for (let k = 1; k < 5; k++){ ctx.moveTo(hx, hy + hh * k / 5); ctx.lineTo(hx + hw, hy + hh * k / 5); } ctx.stroke();
        ctx.beginPath(); ctx.moveTo(hx - 14 * S, hy + 2 * S); ctx.lineTo(hx + hw / 2, hy - 46 * S); ctx.lineTo(hx + hw + 14 * S, hy + 2 * S); ctx.closePath(); paint(ctx, th.accent, 3 * S);
        glowDot(ctx, hx + hw * .62, hy + hh * .42, 40 * S, th.neon2, .4 + .1 * Math.sin(t * 1.5));
        rr(ctx, hx + hw * .5, hy + hh * .22, hw * .26, hh * .4, 3 * S); paint(ctx, th.neon2, 2.5 * S);
        ctx.strokeStyle = "#E2C48A"; ctx.lineWidth = 2 * S; ctx.beginPath(); for (const q of [.2, .36]){ ctx.moveTo(hx + hw * q, hy + hh + 10 * S); ctx.lineTo(hx + hw * q, H * .8); } for (let k = 0; k < 6; k++){ const yy = hy + hh + 22 * S + k * 20 * S; ctx.moveTo(hx + hw * .2, yy); ctx.lineTo(hx + hw * .36, yy); } ctx.stroke();
        for (let i = 0; i < 4; i++){ const vx = W * (.2 + i * .2) - p * 10 * S, len = (70 + 30 * (i % 2)) * S, a = Math.sin(t * .8 + i * 1.3) * .08 * (o.wind ? 2 : 1), ex = vx + Math.sin(a) * len, ey = Math.cos(a) * len;
          ctx.beginPath(); ctx.moveTo(vx, 0); ctx.quadraticCurveTo(vx + Math.sin(a) * len * .4 + 6 * S, ey * .5, ex, ey); ctx.lineWidth = 3 * S; ctx.strokeStyle = "#2E6B2A"; ctx.stroke();
          for (let k = 1; k <= 3; k++){ const lxx = vx + (ex - vx) * k / 3, lyy = ey * k / 3; ctx.save(); ctx.translate(lxx, lyy); ctx.rotate(k % 2 ? .8 : -.8); ctx.beginPath(); ctx.ellipse(0, 0, 9 * S, 4.5 * S, 0, 0, TAU); ctx.fillStyle = "#4CAF50"; ctx.fill(); ctx.restore(); } }
        for (let i = 0; i < 12; i++){ const x = W * fract(i * .113 + Math.sin(t * .15 + i) * .04), y = H * (.25 + .5 * fract(i * .29)) + Math.sin(t * .8 + i * 2) * 16 * S; glowDot(ctx, x, y, 9 * S, th.neon, .4 + .3 * Math.sin(t * 2.2 + i)); }
      }
      ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H * .93); ctx.quadraticCurveTo(W * .5, H * .88 - p * 6 * S, W, H * .94); ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = "#5E3B1E"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, H * .93); ctx.quadraticCurveTo(W * .5, H * .88 - p * 6 * S, W, H * .94); ctx.lineWidth = 5 * S; ctx.strokeStyle = "#5FAE3E"; ctx.stroke();
    },
    pinwheel(o){
      const { ctx, W, H, S, t, p, th } = o, ws = o.wind ? 2.4 : 1;
      hillPath(ctx, W, H, H * .66, 20 * S, 1.3, .4, p * 5 * S); ctx.fillStyle = hexA(th.fog, .55); ctx.fill();
      hillPath(ctx, W, H, H * .76, 14 * S, 1.8, 2, p * 11 * S); ctx.fillStyle = hexA(th.ground, .85); ctx.fill();
      [[.1, .5, 36], [.33, .62, 26], [.67, .58, 30], [.9, .48, 40]].forEach(([nx, ny, rs], i) => {
        const x = W * nx - p * (10 + i * 3) * S, y = H * ny, R = rs * S;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, H * .9); ctx.lineWidth = 4 * S; ctx.strokeStyle = "#F5F0E6"; ctx.stroke();
        if (o.plain && i % 2) return;
        ctx.save(); ctx.translate(x, y); ctx.rotate(t * (1.1 + i * .3) * ws * (i % 2 ? -1 : 1));
        [th.neon2, th.accent, th.neon, th.wall].forEach((col, k) => { ctx.save(); ctx.rotate(k * Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -R); ctx.quadraticCurveTo(R * .75, -R * .8, R * .55, -R * .15); ctx.closePath(); paint(ctx, col, 2 * S); ctx.restore(); });
        circle(ctx, 0, 0, 4 * S); paint(ctx, "#FFFFFF", 1.5 * S); ctx.restore();
      });
      if (!o.plain){
        for (let i = 0; i < 2; i++){ const bx = W * (.3 + .4 * i) + Math.sin(t * .4 + i * 3) * W * .15, by = H * (.42 + .1 * i) + Math.sin(t * .9 + i) * 30 * S, f = Math.abs(Math.sin(t * 10 + i)); ctx.save(); ctx.translate(bx, by); ctx.fillStyle = i ? "#FF9EC4" : "#FFE45C"; for (const s of [-1, 1]){ ctx.beginPath(); ctx.ellipse(s * 6 * S * f, -2 * S, 6 * S * f, 8 * S, 0, 0, TAU); ctx.fill(); } ctx.fillStyle = O; ctx.fillRect(-1 * S, -6 * S, 2 * S, 12 * S); ctx.restore(); }
        for (let i = 0; i < 8; i++){ const k = fract(i * .17 + t * .05 * ws), x = W * fract(i * .29 + k * .6) , y = H * (.1 + k * .8); ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + i); ctx.beginPath(); ctx.ellipse(0, 0, 4 * S, 2.2 * S, 0, 0, TAU); ctx.fillStyle = hexA(th.neon2, .6); ctx.fill(); ctx.restore(); }
        for (let i = 0; i < 16; i++){ const x = W * (i + .5) / 16 - p * 20 * S, base = H * .97, sw = Math.sin(t * 1.5 + i) * 4 * S; ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + sw, base - 20 * S); ctx.lineWidth = 2.5 * S; ctx.strokeStyle = "#2E8B3A"; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + sw - 7 * S, base - 32 * S); ctx.lineTo(x + sw - 7 * S, base - 22 * S); ctx.quadraticCurveTo(x + sw, base - 14 * S, x + sw + 7 * S, base - 22 * S); ctx.lineTo(x + sw + 7 * S, base - 32 * S); ctx.lineTo(x + sw + 3 * S, base - 27 * S); ctx.lineTo(x + sw, base - 33 * S); ctx.lineTo(x + sw - 3 * S, base - 27 * S); ctx.closePath(); paint(ctx, [th.neon2, th.neon, "#FF9F43", "#FFFFFF"][i % 4], 1.6 * S); }
      }
    },
  };

  /* ---------- Level designs ----------
     Positions are fractions of the game box. x = the layout's left/right edges; bumpers/portals = [x, y];
     spinners = [x, y, half-length in S units, turn speed]. Each level adds a new kind of thing; the finale is last. */
  const BIG_HP = 6;
  const DESIGNS = [
    { pattern:"rows",  motion:"bob",   armor:0,   x:[.17, .83], bumpers:[[.07, .36], [.93, .36]], spinners:[], portals:null, hazards:0, powers:["multi", "wide", "slow"],
      intro:(n, noun) => "Bounce up and grab all " + n + " " + noun + "s!" },
    { pattern:"heart", motion:"bob",   armor:.25, x:[.27, .73], bumpers:[[.09, .3], [.91, .3]], spinners:[[.5, .65, 60, 1.3]], portals:null, hazards:1, powers:["sticky", "multi", "slow"],
      intro:() => "Bubbles take 2 bumps. Watch the spinner!" },
    { pattern:"arrow", motion:"slide", armor:.3,  x:[.22, .78], bumpers:[[.06, .24], [.94, .24]], spinners:[[.2, .64, 54, -1.6], [.8, .64, 54, 1.6]], portals:null, hazards:1, powers:["comet", "wide", "multi"],
      intro:() => "The arrow slides. Follow it!" },
    { pattern:"rings", motion:"spin",  armor:.4,  x:[.1, .9],   bumpers:"rings", spinners:[[.5, .66, 54, 1.9]], portals:[[.07, .63], [.93, .2]], hazards:2, powers:["comet", "sticky", "slow", "multi"],
      intro:() => "Hop in a portal to zip across!" },
    // only reached on a 6-level world tour (level 5 there): the sliding heart with portals, two spinners and more bubbles
    { pattern:"heart", motion:"slide", armor:.45, x:[.24, .76], bumpers:[[.06, .42], [.94, .42]], spinners:[[.2, .66, 54, -1.8], [.8, .66, 54, 1.8]], portals:[[.07, .63], [.93, .2]], hazards:2, powers:["comet", "sticky", "wide", "multi"],
      intro:() => "The heart slides. Use the portals!" },
  ];
  const FINALE = { pattern:"orbit", motion:"orbit", armor:0, x:[.1, .9], bumpers:[[.06, .3], [.94, .3]], spinners:[[.24, .66, 50, 1.4], [.76, .66, 50, -1.4]], portals:null, hazards:1, powers:["multi", "comet", "wide", "sticky"], finale:true,
      intro:(n, noun) => "Bump the big " + noun + " " + BIG_HP + " times!" };

  /** Layout points in a 0..1 box for a pattern with N items. */
  function pattern(kind, N){
    const P = [];
    if (kind === "rows"){
      const rows = N <= 6 ? 1 : N <= 16 ? 2 : N <= 27 ? 3 : 4; let left = N;
      for (let r = 0; r < rows; r++){
        const m = Math.round(left / (rows - r)), y = rows === 1 ? .5 : .08 + .84 * r / (rows - 1), inset = r % 2 ? .06 : 0; left -= m;
        for (let i = 0; i < m; i++) P.push([m === 1 ? .5 : inset + (1 - 2 * inset) * i / (m - 1), y]);
      }
    } else if (kind === "heart"){
      for (let i = 0; i < N; i++){ const a = TAU * i / N, x = 16 * Math.pow(Math.sin(a), 3), y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)); P.push([(x + 16) / 32, (y + 12.5) / 29.5]); }
    } else {
      const sh = Math.max(1, Math.round(N * .3)), A = N - sh;
      for (let i = 0; i < A; i++){ const u = A === 1 ? .5 : i / (A - 1); P.push([.08 + .84 * u, .62 * Math.abs(1 - 2 * u)]); }
      for (let j = 0; j < sh; j++) P.push([.5, sh === 1 ? .62 : .3 + .7 * j / (sh - 1)]);
    }
    return P;
  }

  /* ---------- Game state ---------- */
  function makeState(c, W, H, topSafe){
    const count = clamp(Math.round(c.count || 10), 3, 30);
    const tour = tourOf(c);
    const G = {
      c, c0:c, tour, th:K.theme(c), f:K.fx(c), W, H, topSafe:topSafe || 0,
      n:clamp(Math.round(c.levels || 3), 1, tour ? Math.min(6, Math.max(5, tour.length)) : 5), need:Math.min(39, Math.round(count * (c.more ? 1.3 : 1))),
      noun:c.item === "gem" ? "gem" : "star", hero:HEROES[c.hero] ? c.hero : "plain",
      obstacles:!(c.extras && c.extras.obstacles === false),
      li:0, d:DESIGNS[0], phase:"count", pt:0, t:0, lt:0, aimT:0, levelTime:0, ts:1,
      px:W / 2, tx:W / 2, pv:0, kv:0, ctrl:"ptr", pwCur:0, pwTarget:0, dip:0, dipX:W / 2,
      hearts:3, score:0, disp:0, mult:1, meter:0, meterDisp:0, totalStars:0, stars:0, lostLvl:0, sinceGet:0, assist:0,
      items:[], left:0, bumpers:[], spinners:[], portals:[], hazards:[], orbs:[], heroes:[], shower:[], powers:{}, big:null, rings:[],
      shakeA:0, caught:0, spawnAcc:0, orbTimer:10, orbIdx:0, wantLaunch:false, markY:0,
      parts:K.particles(), pops:K.popups(), bigPops:K.popups(),
    };
    geo(G); G.pwCur = G.pwTarget = G.pwBase;
    return G;
  }
  /** Sizes and physics that follow the canvas size: the hero always arcs up to the top row of the layout. */
  function geo(G){
    const { W, H } = G, S = G.S = Math.min(W, H * 1.6) / 1000;
    G.R = 29 * S * clamp(+G.c.size || 1, .75, 1.35);
    G.ri = 19 * S;
    G.padY = H * .85;
    G.yTop = clamp(G.topSafe + G.ri + 8 * S, H * .13, H * .3);
    G.yBot = Math.max(G.yTop + H * .2, H * .5);
    const apex = G.yTop - G.ri * .6, h = Math.max(H * .3, G.padY - G.R - apex), tu = .92;
    G.g = 2 * h / (tu * tu); G.lv = 2 * h / tu; G.vxMax = W * .6 / (2 * tu);
    G.pwBase = clamp(W * .22, 130 * S, W * .4) * (1 - .05 * G.li);
  }
  /** Puts bumpers, spinners, portals and ring centers at their spots for the current canvas size. */
  function place(G){
    const { W, H, S } = G, midY = (G.yTop + G.yBot) / 2, rr0 = Math.min(W * .14, (G.yBot - G.yTop) * .5);
    G.rings = [{ x:W * .3, y:midY, r:rr0, w:.55 }, { x:W * .7, y:midY, r:rr0, w:-.55 }];
    G.bumpers.forEach((b) => { b.r = 24 * S; if (b.ring != null){ b.x = G.rings[b.ring].x; b.y = midY; } else { b.x = b.nx * W; b.y = b.ny * H; } });
    G.spinners.forEach((s) => { s.x = s.nx * W; s.y = s.ny * H; s.L = s.L0 * S; s.th = 7 * S; });
    G.portals.forEach((p) => { p.x = p.nx * W; p.y = p.ny * H; p.r = 30 * S; });
    G.hazards.forEach((z) => { z.r = 30 * S; z.y0 = z.ny * H; if (z.x == null) z.x = z.nx * W; });
    if (G.big){ G.big.r = 56 * S; G.big.orbitR = Math.min(118 * S, (G.yBot - G.yTop) * .5 + 12 * S); }
    G.markY = 0;
    G.bumpers.forEach((b) => { G.markY = Math.max(G.markY, b.y + b.r); });
    G.spinners.forEach((s) => { G.markY = Math.max(G.markY, s.y + s.L); });
    G.portals.forEach((p) => { G.markY = Math.max(G.markY, p.y + p.r); });
    G.hazards.forEach((z) => { G.markY = Math.max(G.markY, z.y0 + z.r + 14 * S); });
  }
  function newHero(G){ return { x:G.px, y:G.padY - G.R, vx:0, vy:0, stuck:true, off:0, stickT:0, auto:6, rot:0, sq:0, wob:0, flight:0, flown:false, pc:0, hc:0, bc:0, hist:[], alpha:1, exit:false, gone:false }; }
  function spawnOrb(G, nx){
    const d = G.d, kind = d.powers[G.orbIdx++ % d.powers.length];
    if (nx == null){
      const slots = [.2, .35, .5, .65, .8].filter((x) => !G.spinners.some((s) => Math.abs(s.nx - x) < .12) && !G.portals.some((p) => Math.abs(p.nx - x) < .12));
      nx = slots.length ? slots[Math.floor(Math.random() * slots.length)] : .5;
    }
    G.orbs.push({ kind, nx, ny:.73, life:16, x:nx * G.W, y:.73 * G.H, got:false });
  }
  /** Builds level li: its layout of collectibles and everything that gets in the way. */
  function buildLevel(G, li){
    G.li = li;
    if (G.tour){ G.c = Object.assign({}, G.c0, { world:G.tour[li % G.tour.length] }); G.th = K.theme(G.c); }   // touring: this level's world (sky, props, paddle, colors)
    const d = G.d = (li === G.n - 1 && G.n > 1) ? FINALE : DESIGNS[Math.min(li, DESIGNS.length - 1)];
    const N = G.need, arm = (i) => ((i * 7 + 3) % 10) / 10 < d.armor;
    G.items = [];
    if (d.pattern === "rings"){ const m1 = Math.ceil(N / 2); for (let i = 0; i < N; i++){ const ring = i < m1 ? 0 : 1, k = ring ? i - m1 : i, m = ring ? N - m1 : m1; G.items.push({ ring, ang:TAU * k / m, i, armor:arm(i) }); } }
    else if (d.pattern === "orbit"){ const m = Math.min(N, 12); for (let i = 0; i < m; i++) G.items.push({ orbit:true, ang:TAU * i / m, i, armor:false }); }
    else pattern(d.pattern, N).forEach(([nx, ny], i) => G.items.push({ nx, ny, i, armor:arm(i) }));
    G.items.forEach((it) => Object.assign(it, { alive:true, wob:0, cd:0, x:0, y:0 }));
    G.left = G.items.length;
    G.big = d.finale ? { hp:BIG_HP, max:BIG_HP, cd:0, r:0, x:G.W / 2, y:G.H * .3, wob:0, ph:0, orbitR:0 } : null;
    G.bumpers = d.bumpers === "rings" ? [{ ring:0 }, { ring:1 }] : d.bumpers.map(([nx, ny]) => ({ nx, ny }));
    G.bumpers.forEach((b) => { b.lit = 0; b.cd = 0; });
    G.spinners = d.spinners.map(([nx, ny, L0, w]) => ({ nx, ny, L0, w, a:nx * 3 }));
    G.portals = d.portals ? d.portals.map(([nx, ny]) => ({ nx, ny })) : [];
    G.hazards = [];
    if (G.obstacles) for (let i = 0; i < d.hazards; i++) G.hazards.push({ nx:i ? .8 : .25, ny:.54 + .06 * i, dir:i % 2 ? -1 : 1, spd:42 + 14 * i, wob:0, kind:G.c.obstacle === "rock" ? "rock" : "puff", x:null });
    G.orbs = []; G.orbIdx = 0; G.orbTimer = 11; G.powers = {}; G.shower = [];
    G.levelTime = 0; G.lt = 0; G.lostLvl = 0; G.sinceGet = 0; G.help = 0;
    geo(G); G.pwTarget = G.pwBase; place(G);
    (li === 0 ? [.5] : [.3, .7]).forEach((nx) => spawnOrb(G, nx));
    G.heroes = [newHero(G)]; G.aimT = 0;
  }
  function itemPos(G, it){
    const { W, S } = G, t = G.lt;
    if (it.ring != null){ const r = G.rings[it.ring], a = it.ang + t * r.w; it.x = r.x + Math.cos(a) * r.r; it.y = r.y + Math.sin(a) * r.r; return; }
    if (it.orbit){ const b = G.big; if (!b) return; const a = it.ang + t * .8; it.x = b.x + Math.cos(a) * b.orbitR; it.y = b.y + Math.sin(a) * b.orbitR * .8; return; }
    const d = G.d; it.x = (d.x[0] + it.nx * (d.x[1] - d.x[0])) * W; it.y = G.yTop + it.ny * (G.yBot - G.yTop);
    if (d.motion === "bob") it.y += Math.sin(t * 1.6 + it.i * .55) * 6 * S;
    if (d.motion === "slide") it.x += Math.sin(t * .55) * W * .09;
    if (G.help) it.x += (W * .5 - it.x) * G.help;   // the last few drift toward the middle when they're hard to reach
  }
  /** Moves the layout, bumpers, spinners, drifting puffs/rocks and power-up orbs. sdt = game time, dt = real time. */
  function moveThings(G, sdt, dt){
    const { W, S } = G, t = G.lt;
    const b = G.big;
    if (b){ const sp = 1 + (b.max - b.hp) * .16; b.ph += sdt * .5 * sp; b.x = W * (.5 + .3 * Math.sin(b.ph)); b.y = G.yTop + (G.yBot - G.yTop) * .62 + Math.sin(b.ph * 1.7) * (G.yBot - G.yTop) * .12; b.wob = Math.max(0, b.wob - dt * 2.2); b.cd -= dt; }
    G.items.forEach((it) => { itemPos(G, it); it.wob = Math.max(0, it.wob - dt * 3); it.cd -= sdt; });
    G.bumpers.forEach((bp) => { bp.lit = Math.max(0, bp.lit - dt * 3); bp.cd -= dt; });
    G.spinners.forEach((s) => { s.a += s.w * sdt; });
    G.hazards.forEach((z) => { z.x += z.dir * z.spd * S * sdt; if (z.x > W + z.r * 2) z.x = -z.r * 2; if (z.x < -z.r * 2) z.x = W + z.r * 2; z.y = z.y0 + Math.sin(t * .9 + z.nx * 5) * 12 * S; z.wob = Math.max(0, z.wob - dt * 2); });
    G.orbs.forEach((o) => { o.x = o.nx * W; o.y = o.ny * G.H + Math.sin(t * 2 + o.nx * 7) * 6 * S; o.life -= dt; });
  }
  /** Where a falling hero will cross the paddle line (walls folded in), for the landing marker. */
  function landX(G, h){
    const target = G.padY - G.R, dy = target - h.y, t = (-h.vy + Math.sqrt(h.vy * h.vy + 2 * G.g * Math.max(0, dy))) / G.g;
    const L = G.W - 2 * G.R, u = ((h.x + h.vx * t - G.R) % (2 * L) + 2 * L) % (2 * L);
    return G.R + (u > L ? 2 * L - u : u);
  }

  /* ---------- Drawing one frame (used by the game and by the snapshot) ---------- */
  function render(ctx, G){
    const { W, H, S, th, t } = G;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    K.paintSky(ctx, W, H, G.c, t * 1000);
    (WORLDS[G.c.world] || WORLDS.space)({ ctx, W, H, S, t, p:(G.px / W - .5) * 2, th, plain:!!G.c.plain, wind:G.f.wind });
    if (G.f.calm){ ctx.fillStyle = hexA(th.fog, .16); ctx.fillRect(0, 0, W, H); }
    ctx.save();
    if (G.shakeA > .3) ctx.translate(Math.sin(t * 53) * G.shakeA, Math.cos(t * 41) * G.shakeA);
    const glow = G.f.glow ? .6 : G.f.calm ? .2 : .36;
    // things in the air
    if (G.portals.length === 2){ drawPortal(ctx, G, G.portals[0], th.neon, 1); drawPortal(ctx, G, G.portals[1], th.neon2, -1); }
    G.spinners.forEach((s) => drawSpinner(ctx, G, s));
    G.hazards.forEach((z) => drawHazard(ctx, G, z));
    G.bumpers.forEach((b) => drawBumper(ctx, G, b));
    G.orbs.forEach((o) => drawOrb(ctx, G, o));
    G.items.forEach((it) => {
      if (!it.alive) return;
      const pul = 1 + .07 * Math.sin(t * 3 + it.i);
      drawItem(ctx, G.c.item, it.x, it.y, G.ri * pul, { glow:glow * (G.left <= 2 ? 1.6 : 1), rot:Math.sin(t * 2 + it.i) * .12 + it.wob * Math.sin(t * 30) * .3 });
      if (it.armor){ circle(ctx, it.x, it.y, G.ri * 1.45); ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fill(); ctx.lineWidth = 2.6 * S; ctx.strokeStyle = hexA(th.neon2, .95); ctx.stroke(); ctx.beginPath(); ctx.arc(it.x, it.y, G.ri * 1.15, 3.6, 4.6); ctx.lineWidth = 2.2 * S; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.stroke(); }
    });
    if (G.big){
      const b = G.big, k = 1 + .12 * b.wob * Math.sin(t * 26);
      glowDot(ctx, b.x, b.y, b.r * 2.6, itemColor(G), .5);
      drawItem(ctx, G.c.item, b.x, b.y, b.r * k, { face:true, t, rot:Math.sin(t * 1.2) * .1 + b.wob * Math.sin(t * 30) * .2 });
      for (let i = 0; i < b.max; i++){ const a = -Math.PI / 2 + (i - (b.max - 1) / 2) * .32, x = b.x + Math.cos(a) * b.r * 1.45, y = b.y + Math.sin(a) * b.r * 1.45; circle(ctx, x, y, 6 * S); paint(ctx, i < b.hp ? th.neon2 : "rgba(255,255,255,.2)", 2 * S); }
    }
    G.shower.forEach((s) => drawItem(ctx, G.c.item, s.x, s.y, s.r, { glow:.4, rot:s.rot }));
    // aim dots for a hero waiting on the paddle, and the landing marker for a falling one
    const stuck = G.heroes.find((h) => h.stuck && !h.exit);
    if (stuck && G.phase === "play"){
      const a = Math.sin(G.aimT * 2.1), vx = a * G.vxMax * .85, vy = -G.lv;
      for (let k = 1; k <= 9; k++){ const q = k * .065, x = stuck.x + vx * q, y = stuck.y + vy * q + .5 * G.g * q * q; circle(ctx, x, y, (5 - k * .3) * S); ctx.fillStyle = "rgba(255,255,255," + (.95 - k * .08) + ")"; ctx.fill(); ctx.lineWidth = 1.5 * S; ctx.strokeStyle = hexA(O, .6); ctx.stroke(); }
    }
    let low = null; G.heroes.forEach((h) => { if (!h.stuck && !h.exit && h.vy > 0 && h.y > G.markY + G.R && h.y < G.padY - G.R && (!low || h.y > low.y)) low = h; });
    if (low){ const lx = landX(G, low), ly = G.padY - 4 * S; ctx.save(); ctx.globalAlpha = .75; ctx.beginPath(); ctx.ellipse(lx, ly, 16 * S, 5 * S, 0, 0, TAU); ctx.fillStyle = hexA(th.neon, .5); ctx.fill(); ctx.beginPath(); ctx.moveTo(lx - 8 * S, ly - 20 * S); ctx.lineTo(lx, ly - 11 * S); ctx.lineTo(lx + 8 * S, ly - 20 * S); ctx.lineWidth = 3 * S; ctx.strokeStyle = th.neon; ctx.stroke(); ctx.restore(); }
    drawPaddle(ctx, G);
    // heroes: speed ghosts, a round "curled up" bubble while flying, squash on the paddle
    G.heroes.forEach((h) => {
      ctx.save(); ctx.globalAlpha = h.alpha;
      const comet = !!G.powers.comet && !h.stuck;
      h.hist.forEach(([x, y], k) => { circle(ctx, x, y, G.R * (.45 + .07 * k)); ctx.fillStyle = hexA(comet ? "#FF9A3D" : th.neon, .05 + .035 * k); ctx.fill(); });
      if (G.assist > 1 && !h.stuck){ circle(ctx, h.x, h.y, G.R + G.ri + G.assist); ctx.lineWidth = 1.5 * S; ctx.strokeStyle = hexA(th.neon, .25); ctx.stroke(); }
      if (!h.stuck){ circle(ctx, h.x, h.y, G.R * 1.1); ctx.fillStyle = "rgba(255,255,255,.08)"; ctx.fill(); ctx.lineWidth = 2 * S; ctx.strokeStyle = hexA(comet ? "#FF9A3D" : th.neon, .55); ctx.stroke(); }
      const sx = 1 + .3 * h.sq, sy = 1 - .3 * h.sq, r = G.R * (h.stuck ? 1 : .9);
      drawHero(ctx, G.hero, h.x, h.y + (h.stuck ? r * (1 - sy) : 0), r, { t, rot:h.rot + Math.sin(t * 30) * .25 * h.wob, sx, sy, aura:G.f.glow ? .55 : .3, neon:comet ? "#FF9A3D" : th.neon });
      ctx.restore();
    });
    G.parts.draw(ctx, Math.max(1, S * 1.3));
    G.pops.draw(ctx, 22 * S); G.bigPops.draw(ctx, 32 * S);
    ctx.restore();
    drawHud(ctx, G);
    K.finish(ctx, W, H);
    if (G.fade) G.fade.draw(ctx);   // the last world fading out over the new one
  }
  function chip(ctx, x, y, w, h, S){ rr(ctx, x, y, w, h, 10 * S); ctx.fillStyle = "rgba(10,6,30,.62)"; ctx.fill(); ctx.lineWidth = 1.2 * S; ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.stroke(); }
  /** In-canvas HUD: hearts (bottom-left), multiplier meter and power-up timers (bottom-right), hints, level stars. */
  function drawHud(ctx, G){
    const { W, H, S, th } = G, ch = 34 * S, y = H - ch - 8 * S;
    chip(ctx, 8 * S, y, 3 * 26 * S + 14 * S, ch, S);
    for (let i = 0; i < 3; i++){ heartPath(ctx, 8 * S + 20 * S + i * 26 * S, y + ch / 2 + 1 * S, 24 * S); if (i < G.hearts){ ctx.fillStyle = "#FF5C8A"; ctx.fill(); ctx.lineWidth = 2.4 * S; ctx.strokeStyle = O; ctx.stroke(); } else { ctx.lineWidth = 2 * S; ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.stroke(); } }
    const mw = 118 * S, mx = W - mw - 8 * S;
    chip(ctx, mx, y, mw, ch, S);
    ctx.save(); ctx.textBaseline = "middle"; ctx.font = Math.round(19 * S) + "px " + K.FONT; ctx.fillStyle = G.mult > 1 ? th.accent : "#FFFFFF"; ctx.fillText("x" + G.mult, mx + 10 * S, y + ch / 2 + 1 * S); ctx.restore();
    rr(ctx, mx + 50 * S, y + ch / 2 - 5 * S, 58 * S, 10 * S, 5 * S); ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fill();
    const mf = clamp(G.meterDisp, 0, 1); if (mf > .02){ rr(ctx, mx + 50 * S, y + ch / 2 - 5 * S, 58 * S * mf, 10 * S, 5 * S); const g = ctx.createLinearGradient(mx + 50 * S, 0, mx + 108 * S, 0); g.addColorStop(0, th.neon); g.addColorStop(1, th.neon2); ctx.fillStyle = g; ctx.fill(); }
    let ix = mx - 24 * S;
    Object.keys(G.powers).forEach((k) => {
      const P = POWERS[k]; if (!P || !P.dur) return;
      const cy = y + ch / 2, r = 14 * S, left = clamp(G.powers[k] / P.dur, 0, 1);
      circle(ctx, ix, cy, r + 4 * S); ctx.fillStyle = "rgba(10,6,30,.62)"; ctx.fill();
      ctx.beginPath(); ctx.arc(ix, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.lineWidth = 3.5 * S; ctx.strokeStyle = P.color; ctx.lineCap = "round"; ctx.stroke();
      powerIcon(ctx, k, ix, cy, r * .62, P.color); ix -= 42 * S;
    });
    const stuck = G.heroes.length && G.heroes.every((h) => h.stuck && !h.exit) ? G.heroes[0] : null;   // hint only when nothing is in the air
    if (stuck && G.phase === "play"){
      const a = clamp(stuck.stickT * 2, 0, 1);
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      const line = (txt, yy, size, col) => { ctx.font = "800 " + Math.round(size) + "px 'Plus Jakarta Sans',sans-serif"; ctx.lineWidth = size * .28; ctx.strokeStyle = "rgba(10,6,30,.85)"; ctx.strokeText(txt, W / 2, yy); ctx.fillStyle = col; ctx.fillText(txt, W / 2, yy); };
      line(G.touch || G.powers.sticky ? "Tap to launch" : "Tap or press Space to launch", G.padY - 150 * S, 17 * S, "#FFFFFF");
      if (G.li === 0 && G.lostLvl === 0 && G.left === G.items.length) line("Grab all " + G.left + " " + G.noun + "s!", G.padY - 182 * S, 21 * S, th.accent);
      ctx.restore();
    }
    if (G.phase === "clear"){
      for (let i = 0; i < 3; i++){
        const k = ease((G.pt - .4 - i * .28) / .45), x = W / 2 + (i - 1) * 64 * S, yy = H * .7;
        starPath(ctx, x, yy, 24 * S, 0); ctx.fillStyle = "rgba(10,6,30,.55)"; ctx.fill(); ctx.lineWidth = 2.5 * S; ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.stroke();
        if (i < G.stars && k > 0){ ctx.save(); ctx.globalAlpha = k; starPath(ctx, x, yy, 24 * S * (.6 + .4 * k), 0); ctx.fillStyle = "#FFD23F"; ctx.fill(); ctx.lineWidth = 2.5 * S; ctx.strokeStyle = O; ctx.stroke(); ctx.restore(); }
      }
    }
  }

  /* ---------- The game ---------- */
  function run(c, canvas, hud, onEnd){
    const ctx = canvas.getContext("2d");
    const st = { paused:false, level:1, score:0, hearts:3 };
    const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let G = null, alive = true, raf = 0, last = performance.now(), ended = false, hudA = "", hudB = "";
    const box = K.fitCanvas(canvas, (W, H) => { if (G) resize(G, W, H); });
    G = makeState(c, box.W, box.H, 56 * dpr);
    G.touch = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
    if (G.tour) G.fade = fader(.45);
    // c.startAt (0-based): begin on that level ("add another level" jumps straight to it); the finale still means the real last level
    const start = G.start = clamp(Math.round(+c.startAt || 0), 0, G.n - 1);
    buildLevel(G, start); G.pwCur = G.pwTarget;   // paddle starts at this level's width
    const keys = K.keys(canvas);
    st.G = G;
    // keep pop-ups out of the HUD strip and away from the side edges
    [[G.pops, .06], [G.bigPops, .16]].forEach(([p, m]) => { const add = p.add; p.add = (x, y, txt, col) => add(clamp(x, G.W * m, G.W * (1 - m)), Math.max(y, G.topSafe + 26 * G.S), txt, col); });

    const shake = (a) => { if (!reduce) G.shakeA = Math.max(G.shakeA, a * G.S); };
    const addScore = (n) => { G.score += n; };
    function bumpMeter(x, y){
      G.meter += 1 / (1 + G.mult);
      if (G.meter >= 1){ if (G.mult < 5){ G.mult++; G.meter = 0; G.meterDisp = 0; G.bigPops.add(G.W - 70 * G.S, G.H - 70 * G.S, "x" + G.mult + "!", G.th.neon2); } else G.meter = 1; }
    }
    function collect(it, h){
      const { S } = G;
      it.alive = false; G.left--; G.sinceGet = 0; h.flight++;
      const pts = 10 * G.mult; addScore(pts);
      G.pops.add(it.x, it.y - G.ri, "+" + pts, "#FFE45C");
      G.parts.burst(it.x, it.y, itemColor(G), 16, 1.2 * S); G.parts.burst(it.x, it.y, "#FFFFFF", 6, .8 * S);
      bumpMeter();
      if (h.flight >= 2){ const b = 5 * h.flight * G.mult; addScore(b); G.bigPops.add(h.x, h.y - G.R * 2.2, h.flight >= 4 ? "Super combo x" + h.flight + "!" : "Combo x" + h.flight + "!", h.flight >= 4 ? G.th.neon2 : G.th.neon); }
    }
    function activate(o, h){
      const P = POWERS[o.kind], S = G.S;
      o.got = true;
      G.bigPops.add(o.x, o.y - 34 * S, P.name, P.color); G.parts.burst(o.x, o.y, P.color, 24, 1.4 * S);
      if (o.kind === "multi"){
        for (const s of [-1, 1]){ if (G.heroes.length >= 6) break; const n = newHero(G); Object.assign(n, { stuck:false, x:h.x, y:h.y, vx:s * G.vxMax * .6 + h.vx * .3, vy:-G.lv * .75, flown:true, pc:h.pc }); G.heroes.push(n); }
      } else G.powers[o.kind] = P.dur;
    }
    function launch(){
      let any = false;
      G.heroes.forEach((h) => { if (!h.stuck || h.exit) return; const a = Math.sin(G.aimT * 2.1); h.stuck = false; h.vx = a * G.vxMax * .85 + G.pv * .08; h.vy = -G.lv; h.flight = 0; h.flown = false; h.sq = .7; any = true; });
      if (any){ G.dip = 10 * G.S; G.dipX = G.px; }
    }
    function capSpeed(h){ const s = Math.hypot(h.vx, h.vy), m = G.lv * 1.3; if (s > m){ h.vx *= m / s; h.vy *= m / s; } }
    /** Circle bounce: pushes the hero out, reflects it, and kicks it to at least `kick` speed. */
    function bounceOff(h, cx, cy, cr, kick, rest){
      const dx = h.x - cx, dy = h.y - cy, rr2 = G.R + cr, d2 = dx * dx + dy * dy;
      if (d2 >= rr2 * rr2) return false;
      const dd = Math.sqrt(d2), nx = dd ? dx / dd : 0, ny = dd ? dy / dd : -1;
      h.x = cx + nx * (rr2 + .5); h.y = cy + ny * (rr2 + .5);
      const vn = h.vx * nx + h.vy * ny;
      if (vn < 0){ h.vx -= (1 + rest) * vn * nx; h.vy -= (1 + rest) * vn * ny; }
      if (kick){ const s = Math.hypot(h.vx, h.vy) || 1, k = Math.max(s, kick) / s; h.vx *= k; h.vy *= k; }
      capSpeed(h); return true;
    }
    /** Spinning bar: bounce off its moving surface. */
    function spinHit(h, sp){
      const c0 = Math.cos(sp.a), s0 = Math.sin(sp.a), u = clamp((h.x - sp.x) * c0 + (h.y - sp.y) * s0, -sp.L, sp.L);
      const qx = sp.x + c0 * u, qy = sp.y + s0 * u, dx = h.x - qx, dy = h.y - qy, rr2 = G.R + sp.th, d2 = dx * dx + dy * dy;
      if (d2 >= rr2 * rr2) return false;
      const dd = Math.sqrt(d2), nx = dd ? dx / dd : 0, ny = dd ? dy / dd : -1;
      h.x = qx + nx * (rr2 + .5); h.y = qy + ny * (rr2 + .5);
      const svx = -sp.w * (qy - sp.y), svy = sp.w * (qx - sp.x);
      let rvx = h.vx - svx, rvy = h.vy - svy; const vn = rvx * nx + rvy * ny;
      if (vn < 0){ rvx -= 1.9 * vn * nx; rvy -= 1.9 * vn * ny; }
      h.vx = rvx + svx; h.vy = rvy + svy; capSpeed(h); return true;
    }
    /** One small physics step for a flying hero. */
    function sub(h, d){
      const { W, S, R } = G, comet = !!G.powers.comet;
      h.vy += G.g * d;
      if (G.f.wind) h.vx += Math.sin(G.lt * .5) * G.g * .04 * d;
      h.x += h.vx * d; h.y += h.vy * d;
      if (h.x < R){ h.x = R; h.vx = Math.abs(h.vx); }
      if (h.x > W - R){ h.x = W - R; h.vx = -Math.abs(h.vx); }
      if (h.y < R){ h.y = R; h.vy = Math.abs(h.vy) * .9; }
      if (!comet){
        for (const b of G.bumpers) if (bounceOff(h, b.x, b.y, b.r, G.lv * .85, .9)){ b.lit = 1; h.sq = .5; if (b.cd <= 0){ b.cd = .15; addScore(2); G.parts.burst(b.x, b.y, G.th.neon2, 8, S); } }
        for (const sp of G.spinners) if (spinHit(h, sp)) h.sq = .4;
        for (const z of G.hazards) if (bounceOff(h, z.x, z.y, z.r, 0, .8) && h.hc <= 0){ h.hc = .7; h.wob = 1; z.wob = 1; G.mult = Math.max(1, G.mult - 1); G.meter = 0; G.bigPops.add(h.x, h.y - G.R * 2, "Oops!", "#FFB3D9"); shake(3); }
      }
      if (G.portals.length === 2 && h.pc <= 0) for (let i = 0; i < 2; i++){ const p = G.portals[i], q = G.portals[1 - i]; if (Math.hypot(h.x - p.x, h.y - p.y) < p.r * .8 + R * .3){ G.parts.burst(p.x, p.y, G.th.neon, 14, S); h.x = q.x; h.y = q.y; h.pc = .7; h.hist.length = 0; G.parts.burst(q.x, q.y, G.th.neon2, 14, S); G.pops.add(q.x, q.y - p.r * 1.4, "Zip!", G.th.neon2); break; } }
      const b = G.big;
      if (b && b.hp > 0 && bounceOff(h, b.x, b.y, b.r * .9, G.lv * .8, .9) && h.bc <= 0 && b.cd <= 0){
        h.bc = .35; b.cd = .6; h.sq = .6; b.hp--; b.wob = 1;
        const pts = 50 * G.mult; addScore(pts); G.bigPops.add(b.x, b.y + b.r * 1.7, b.hp ? "Bump! +" + pts : "Got it! +" + pts, G.th.accent);
        G.parts.burst(b.x, b.y, itemColor(G), 26, 1.6 * S); bumpMeter(); shake(5); G.sinceGet = 0;
      }
      const assist = G.assist + (comet ? R * .4 : 0);
      for (const it of G.items){
        if (!it.alive || it.cd > 0) continue;
        const rc = R + G.ri * 1.15 + assist, dx = h.x - it.x, dy = h.y - it.y;
        if (dx * dx + dy * dy > rc * rc) continue;
        if (it.armor && !comet){
          it.armor = false; it.cd = .2; it.wob = 1; bounceOff(h, it.x, it.y, G.ri * 1.45, 0, .7);
          addScore(5 * G.mult); G.parts.burst(it.x, it.y, G.th.neon2, 12, S); G.pops.add(it.x, it.y - G.ri * 1.6, "Pop!", G.th.neon2); continue;
        }
        collect(it, h);
      }
      for (const o of G.orbs) if (!o.got && Math.hypot(h.x - o.x, h.y - o.y) < R + 24 * S) activate(o, h);
      // the paddle: where the hero lands sets the angle
      const top = G.padY - R;
      if (h.vy > 0 && h.y >= top && h.y <= top + R * 1.3 && Math.abs(h.x - G.px) <= G.pwCur / 2 + R * .75){
        const f = clamp((h.x - G.px) / (G.pwCur / 2 + R * .5), -1, 1);
        h.y = top; h.sq = 1; G.dip = 12 * S; G.dipX = h.x;
        if (h.flown && h.flight === 0 && G.heroes.length === 1) G.meter = Math.max(0, G.meter - .5);
        h.flight = 0; h.flown = true;
        if (G.powers.sticky){ h.stuck = true; h.off = clamp(h.x - G.px, -G.pwCur / 2, G.pwCur / 2); h.vx = h.vy = 0; h.stickT = 0; h.auto = 3; G.aimT = 0; }
        else { h.vx = clamp(f * G.vxMax + h.vx * .1 + G.pv * .12, -G.vxMax * 1.15, G.vxMax * 1.15); h.vy = -G.lv; }
        G.parts.burst(h.x, G.padY, G.th.neon, 6, .7 * S);
      }
    }
    function stepHero(h, sdt, dt){
      h.sq = Math.max(0, h.sq - dt * 5); h.wob = Math.max(0, h.wob - dt * 2.5); h.pc -= sdt; h.hc -= sdt; h.bc -= sdt;
      if (h.exit){ h.y -= G.lv * .35 * dt; h.vx = 0; h.alpha = Math.max(0, h.alpha - dt * .7); h.rot += dt * 4; if (h.alpha <= 0) h.gone = true; return; }
      if (h.stuck){ h.off = clamp(h.off, -G.pwCur / 2, G.pwCur / 2); h.x = clamp(G.px + h.off, G.R, G.W - G.R); h.y = G.padY - G.R; h.rot *= Math.exp(-dt * 10); h.stickT += dt; if (G.phase === "play" && h.stickT > h.auto) G.wantLaunch = true; return; }
      h.hist.push([h.x, h.y]); if (h.hist.length > 6) h.hist.shift();
      const n = Math.min(12, Math.max(1, Math.ceil(Math.hypot(h.vx, h.vy) * sdt / (G.R * .35)))), d = sdt / n;
      for (let i = 0; i < n && !h.stuck; i++) sub(h, d);
      h.rot += (h.vx / G.R * .5 + (h.vx < 0 ? -2.5 : 2.5)) * sdt;
      if (G.f.magic && Math.random() < .7) G.parts.trail(h.x, h.y, ["#FF5CD6", "#5CF2FF", "#FFE45C"][Math.floor(G.t * 20) % 3]);
      if (G.powers.comet){ G.parts.trail(h.x, h.y, "#FF9A3D"); G.parts.trail(h.x, h.y, "#FFE45C"); }
      if (h.y > G.H + G.R * 2) h.gone = true;
    }
    function loseHeart(){
      G.hearts--; G.lostLvl++; G.mult = 1; G.meter = 0; G.powers = {}; shake(8);
      if (G.hearts <= 0){ G.bigPops.add(G.px, G.padY - 70 * G.S, "So close!", "#FFB3D9"); finish(false); return; }
      G.bigPops.add(G.px, G.padY - 70 * G.S, "So close! Try again", "#FFB3D9");
      G.heroes = [newHero(G)]; G.aimT = 0;
    }
    function levelClear(){
      G.phase = "clear"; G.pt = 0;
      const par = (G.d.finale ? 45 : 12 + G.need * 2.3) / Math.min(1, K.speedMult(c));
      const stars = 1 + (G.lostLvl === 0 ? 1 : 0) + (G.levelTime <= par ? 1 : 0);
      G.stars = stars; G.totalStars += stars;
      const bonus = 100 * (G.li + 1) + 50 * stars + (G.lostLvl === 0 ? 100 : 0);
      addScore(bonus);
      let sub2 = (G.lostLvl === 0 ? "Perfect! " : "") + "+" + bonus + " bonus";
      if (G.hearts < 3 && G.li < G.n - 1){ G.hearts++; sub2 += " · +1 heart"; }
      if (G.big){ G.parts.burst(G.big.x, G.big.y, itemColor(G), 60, 2.2 * G.S); G.parts.burst(G.big.x, G.big.y, "#FFFFFF", 24, 1.6 * G.S); G.big = null; }
      K.banner(hud.root, G.d.finale ? "Caught it!" : "Level " + (G.li + 1) + " clear!", sub2, 2300);
      G.heroes.forEach((h) => { h.exit = true; h.stuck = false; });
      G.orbs = []; G.powers = {};
      for (let i = 0; i < 5; i++) G.parts.burst(G.W * (.15 + i * .175), G.H * .3, i % 2 ? G.th.neon : G.th.neon2, 16, 1.5 * G.S);
    }
    /** "Level 2", or "Level 2 · Cotton Sky" on a world tour. */
    const levelTitle = () => (G.d.finale ? "Final level" : "Level " + (G.li + 1)) + (G.tour ? " · " + G.th.name : "");
    function nextLevel(){
      if (G.tour) G.fade.start(canvas);   // a new world: crossfade from the last frame of the old one
      buildLevel(G, G.li + 1); G.phase = "play"; G.pt = 0;
      K.banner(hud.root, levelTitle(), G.d.intro(G.need, G.noun), 2400);
    }
    function startShower(){
      G.phase = "shower"; G.pt = 0; G.spawnAcc = 0; G.caught = 0;
      G.items.forEach((it) => { if (it.alive){ it.alive = false; G.shower.push({ x:it.x, y:it.y, vy:G.H * .3, ph:Math.random() * TAU, r:G.ri * .85, rot:0 }); } });
      G.hazards = []; G.orbs = []; G.heroes = []; G.powers = { wide:9 };
      K.banner(hud.root, "Star shower!", "Catch them with your " + (PADDLE_NAME[G.c.world] || "paddle") + "!", 2200);
    }
    function stepShower(dt){
      const S = G.S, sp = Math.sqrt(K.speedMult(c));
      if (G.pt < 6){ G.spawnAcc += dt * 7; while (G.spawnAcc >= 1){ G.spawnAcc -= 1; G.shower.push({ x:G.W * (.06 + Math.random() * .88), y:-G.ri * 2, vy:G.H * (.3 + Math.random() * .16), ph:Math.random() * TAU, r:G.ri * .85, rot:Math.random() * TAU }); } }
      const half = G.pwCur / 2;
      G.shower.forEach((s) => {
        s.y += s.vy * dt * sp; s.x += Math.sin(G.t * 2.2 + s.ph) * 24 * S * dt; s.rot += dt * 1.5;
        if (!s.got && s.y + s.r >= G.padY - 6 * S && s.y - s.r <= G.padY + 24 * S && Math.abs(s.x - G.px) <= half + s.r){
          s.got = true; G.caught++; const pts = 5 * G.mult; addScore(pts); bumpMeter();
          G.pops.add(s.x, G.padY - 30 * S, "+" + pts, "#FFE45C"); G.parts.burst(s.x, G.padY, itemColor(G), 10, S); G.dip = Math.max(G.dip, 6 * S); G.dipX = s.x;
          if (G.caught % 10 === 0) G.bigPops.add(G.px, G.padY - 90 * S, G.caught + " caught!", G.th.neon);
        }
      });
      G.shower = G.shower.filter((s) => !s.got && s.y < G.H + s.r * 2);
      if (G.pt > 6 && !G.shower.length) finish(true);
    }
    function finish(won){
      if (G.phase === "over") return;
      G.phase = "over"; G.pt = 0; G.won = won;
      const b = K.best(TYPE, G.score), pts = fmt(G.score);
      const which = G.n === 1 ? "the level" : !start ? "all " + G.n + " levels" : start === G.n - 1 ? "level " + G.n : "levels " + (start + 1) + " to " + G.n;   // only the levels actually played
      G.endText = won ? "You cleared " + which + " with " + pts + " points and " + G.totalStars + " stars!" + (b.isNew ? " New best!" : "")
                      : "So close! You reached level " + (G.li + 1) + " with " + pts + " points." + (b.isNew ? " New best!" : "");
      if (won) K.banner(hud.root, "Finish!", null, 1100);
    }
    function movePaddle(dt){
      const kd = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), prev = G.px;
      if (kd) G.ctrl = "key";
      if (G.ctrl === "key"){ G.kv += (kd * G.W * 1.3 - G.kv) * (1 - Math.exp(-dt * 12)); G.px += G.kv * dt; }
      else { G.kv = 0; G.px += (G.tx - G.px) * (1 - Math.exp(-dt * 22)); }
      G.pwCur += (G.pwTarget - G.pwCur) * (1 - Math.exp(-dt * 8));
      G.px = clamp(G.px, G.pwCur / 2, G.W - G.pwCur / 2);
      if (G.ctrl === "key") G.tx = G.px;
      G.pv = (G.px - prev) / Math.max(dt, 1e-3);
    }
    function update(dt){
      G.t += dt;
      movePaddle(dt);
      if (keys.take("act")) G.wantLaunch = true;
      if (keys.take("enter")) G.wantLaunch = true;
      for (const k in G.powers){ G.powers[k] -= dt; if (G.powers[k] <= 0) delete G.powers[k]; }
      G.pwTarget = G.pwBase * (G.powers.wide ? 1.6 : 1);
      G.ts = K.speedMult(c) * (G.f.calm ? .85 : 1) * (1 + .05 * G.li) * (G.powers.slow ? .55 : 1);
      const sdt = dt * G.ts, playing = G.phase === "play";
      G.lt += sdt; G.pt += dt; G.aimT += dt;
      if (playing){ G.levelTime += dt; G.sinceGet += dt; }
      G.assist = clamp((G.sinceGet - 6) / 7, 0, 1) * G.R * 1.4;
      const helpTo = playing && !G.d.finale && G.left <= 2 ? clamp((G.sinceGet - 7) / 10, 0, .65) : 0;
      G.help = helpTo > (G.help || 0) ? helpTo : (G.help || 0) * Math.exp(-dt * .5);
      moveThings(G, sdt, dt);
      if (playing){ G.orbTimer -= dt; if (G.orbTimer <= 0 && !G.orbs.length){ spawnOrb(G); G.orbTimer = 11; } }
      G.orbs = G.orbs.filter((o) => o.life > 0 && !o.got);
      if (G.wantLaunch && playing) launch();
      G.wantLaunch = false;
      G.heroes.forEach((h) => stepHero(h, sdt, dt));
      G.heroes = G.heroes.filter((h) => !h.gone);
      if (playing){
        if (G.big ? G.big.hp <= 0 : G.left <= 0) levelClear();
        else if (!G.heroes.length) loseHeart();
      }
      if (G.phase === "clear" && G.pt > 2.6){ if (G.li < G.n - 1) nextLevel(); else startShower(); }
      if (G.phase === "shower") stepShower(dt);
      if (G.phase === "over" && !ended && G.pt > 1.1){ ended = true; onEnd({ won:!!G.won, text:G.endText, level:G.li }); }
      G.dip *= Math.exp(-dt * 9); G.shakeA *= Math.exp(-dt * 8);
      G.meterDisp += (G.meter - G.meterDisp) * (1 - Math.exp(-dt * 8));
      G.disp = G.disp < G.score ? Math.min(G.score, G.disp + Math.max(60 * dt, (G.score - G.disp) * dt * 7)) : G.score;
      G.parts.update(dt); G.pops.update(dt); G.bigPops.update(dt);
      if (G.fade) G.fade.step(dt);
      st.level = G.li + 1; st.score = G.score; st.hearts = G.hearts; st.phase = G.phase;
    }
    function hudTick(){
      const narrow = canvas.clientWidth < 520;   // small game box: shorter tags so the HUD row doesn't wrap
      const a = (narrow ? "" : "Level ") + (G.li + 1) + "/" + G.n + " · " + fmt(G.disp) + " pts";
      let b;
      if (G.phase === "shower" || (G.phase === "over" && G.won)) b = "Shower · " + G.caught + " caught";
      else if (G.d.finale) b = G.big ? "Big " + G.noun + " · " + G.big.hp + " to go" : "Caught it!";
      else b = G.left + " to go" + (narrow ? "" : " · " + K.clock(G.levelTime));
      if (a !== hudA || b !== hudB){ hudA = a; hudB = b; K.hudSet(hud, a, b); }
    }
    function resize(G, W, H){
      const kx = W / G.W, ky = H / G.H;
      G.heroes.forEach((h) => { h.x *= kx; h.y *= ky; h.vx *= kx; h.vy *= ky; h.off *= kx; h.hist.length = 0; });
      G.hazards.forEach((z) => { z.x *= kx; });
      G.shower.forEach((s) => { s.x *= kx; s.y *= ky; s.vy *= ky; });
      G.px *= kx; G.tx *= kx; G.dipX *= kx;
      G.W = W; G.H = H; geo(G); G.pwTarget = G.pwBase * (G.powers.wide ? 1.6 : 1); G.pwCur = G.pwTarget; place(G);
      if (st.paused) render(ctx, G);
    }

    // input: pointer/finger x moves the paddle (mouse just hovers); a tap or Space launches
    let ptr = null;
    const toX = (e) => { const r = canvas.getBoundingClientRect(); return (e.clientX - r.left) * G.W / Math.max(1, r.width); };
    const onDown = (e) => { canvas.focus({ preventScroll:true }); ptr = { id:e.pointerId, x0:e.clientX, y0:e.clientY, moved:0 }; G.tx = toX(e); G.ctrl = "ptr"; try { canvas.setPointerCapture(e.pointerId); } catch(_){} e.preventDefault(); };
    const onMove = (e) => { if (ptr && ptr.id === e.pointerId){ ptr.moved = Math.max(ptr.moved, Math.hypot(e.clientX - ptr.x0, e.clientY - ptr.y0)); G.tx = toX(e); G.ctrl = "ptr"; } else if (e.pointerType === "mouse"){ G.tx = toX(e); G.ctrl = "ptr"; } };
    const onUp = (e) => { if (ptr && ptr.id === e.pointerId){ if (ptr.moved < 16 && e.type === "pointerup") G.wantLaunch = true; ptr = null; } };
    canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp);

    function frame(now){
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!st.paused) update(dt);
      render(ctx, G);
      hudTick();
    }
    raf = requestAnimationFrame(frame);
    const go = () => K.countdown(hud.root, () => { if (alive && G.phase === "count"){ G.phase = "play"; G.pt = 0; } });
    let startT = 0;
    if (start){   // a later level: its usual level banner first, then "Ready? Go!"
      K.banner(hud.root, levelTitle(), G.d.intro(G.need, G.noun), 1300);
      startT = setTimeout(() => { if (alive) go(); }, 1400);
    } else go();

    // test helpers (draft bench): st.skip() clears the current level, st.miss() drops every hero
    st.skip = () => { if (G.big) G.big.hp = 0; else G.items.forEach((it) => { if (it.alive){ it.alive = false; G.left--; } }); };
    st.miss = () => { G.heroes.forEach((h) => { h.stuck = false; h.y = G.H * 2; h.gone = true; }); };

    return {
      st,
      stop(){ alive = false; cancelAnimationFrame(raf); clearTimeout(startT); keys.dispose(); box.dispose(); canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); },
      pause(p){ st.paused = !!p; last = performance.now(); },
    };
  }

  /* ---------- Snapshot: one still picture of level 1 for the gallery and result cards ---------- */
  function snapshot(canvas, c){
    const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.width = Math.max(2, Math.round((r.width || 320) * d)), H = canvas.height = Math.max(2, Math.round((r.height || 200) * d));
    const ctx = canvas.getContext("2d");
    const G = makeState(Object.assign({}, c, { tour:null }), W, H, 0);   // the picture always shows c.world, touring or not
    buildLevel(G, G.n >= 3 ? 1 : 0);   // the heart layout (bubbles + spinner) when there is one
    G.phase = "play"; G.t = 3.3; G.lt = 3.3; G.px = W * .42; G.mult = 2; G.meterDisp = .5; G.meter = .5;
    moveThings(G, 0, 0);
    G.items.forEach((it, i) => { if (i % 4 === 1){ it.alive = false; G.left--; } });
    const h = G.heroes[0]; Object.assign(h, { stuck:false, x:W * .56, y:H * .58, vx:G.vxMax * .5, vy:-G.lv * .5, rot:.5 });
    for (let k = 0; k < 6; k++) h.hist.push([h.x - (6 - k) * 9 * G.S, h.y + (6 - k) * 11 * G.S]);
    G.pops.add(W * .5, G.yTop + 10 * G.S, "+20", "#FFE45C");
    render(ctx, G);
  }

  // c.big is a no-op: bounce is one fixed screen, so there is no bigger area to give it
  AGM.games.bounce = { run, snapshot, supports:{ startAt:true, big:false } };
})();

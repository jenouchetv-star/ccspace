/* AI Game Maker: "Dodge" (classic game, arcade rebuild, draft).
   The hero flies freely while storm puffs or space rocks (c.obstacle) and world extras arrive in designed
   attack patterns: streams, walls with a gap, falling rows, zig-zag snakes, curious homing puffs, closing
   rings and two-way traffic. Warning arrows show where things will come in. Survive c.seconds per level.
   Near misses build a combo multiplier, stars or gems give points, four power-ups (shield, slow time,
   tiny, magnet), a dash with a cooldown ring, 3 hearts. The last level brings a giant that chases you,
   then splits, then a star shower finale. Silent (house rule). */
(function(){
  "use strict";
  const K = AGM.kit;
  const OL = "#1A0B45", TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wrap = (x, m) => ((x % m) + m) % m;
  const A = (hex, a) => K.hexA(hex, a);
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

  /* ---------- small drawing helpers ---------- */
  function circle(ctx, x, y, r){ ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); }
  function rr(ctx, x, y, w, h, r){ ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function ink(ctx, w){ ctx.lineWidth = w; ctx.strokeStyle = OL; ctx.lineJoin = "round"; ctx.lineCap = "round"; }
  function starPath(ctx, x, y, r, ri, rot){ ctx.beginPath(); for (let i = 0; i < 10; i++){ const a = rot - Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? ri : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); }
  function heartPath(ctx, x, y, s){ ctx.beginPath(); ctx.moveTo(x, y + s * .9); ctx.bezierCurveTo(x - s * 1.6, y - s * .1, x - s * .8, y - s * 1.3, x, y - s * .45); ctx.bezierCurveTo(x + s * .8, y - s * 1.3, x + s * 1.6, y - s * .1, x, y + s * .9); ctx.closePath(); }
  function glowDot(ctx, x, y, r, color, a){ const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, A(color, a)); g.addColorStop(1, A(color, 0)); ctx.fillStyle = g; circle(ctx, x, y, r); ctx.fill(); }
  /** many circles filled as one shape (no darker overlaps) */
  function blobs(ctx, list, color){ ctx.fillStyle = color; ctx.beginPath(); list.forEach(([x, y, r]) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }); ctx.fill(); }
  function face(ctx, x, y, s, look){
    const lx = (look || 0) * s * .22; ctx.fillStyle = OL;
    circle(ctx, x - s * .36 + lx, y - s * .12, s * .14); ctx.fill(); circle(ctx, x + s * .36 + lx, y - s * .12, s * .14); ctx.fill();
    ctx.lineWidth = s * .13; ctx.strokeStyle = OL; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(x + lx * .6, y + s * .1, s * .3, .2 * Math.PI, .8 * Math.PI); ctx.stroke();
  }

  /* ---------- heroes (CLASSIC.md spec), drawn facing right around (0,0), size R ---------- */
  const HEROES = {
    rocket(ctx, R, a){
      const f = R * (.45 + .12 * Math.sin(a.t * 31) + .08 * Math.sin(a.t * 17) + .4 * a.thrust);
      ctx.fillStyle = "#FF8A3D"; ctx.beginPath(); ctx.moveTo(-R * .74, -R * .24); ctx.quadraticCurveTo(-R * .8 - f * .7, -R * .16, -R * .74 - f, 0); ctx.quadraticCurveTo(-R * .8 - f * .7, R * .16, -R * .74, R * .24); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFE45C"; ctx.beginPath(); ctx.moveTo(-R * .74, -R * .13); ctx.quadraticCurveTo(-R * .78 - f * .4, -R * .08, -R * .74 - f * .6, 0); ctx.quadraticCurveTo(-R * .78 - f * .4, R * .08, -R * .74, R * .13); ctx.closePath(); ctx.fill();
      ink(ctx, R * .1); ctx.fillStyle = "#E8344E";
      for (const g of [-1, 1]){ ctx.beginPath(); ctx.moveTo(-R * .15, g * R * .3); ctx.lineTo(-R * .6, g * R * .8); ctx.quadraticCurveTo(-R * .84, g * R * .84, -R * .8, g * R * .56); ctx.lineTo(-R * .7, g * R * .28); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      const body = () => { ctx.beginPath(); ctx.moveTo(-R * .8, -R * .34); ctx.lineTo(R * .3, -R * .4); ctx.quadraticCurveTo(R * .92, -R * .34, R * 1.1, 0); ctx.quadraticCurveTo(R * .92, R * .34, R * .3, R * .4); ctx.lineTo(-R * .8, R * .34); ctx.quadraticCurveTo(-R * .9, 0, -R * .8, -R * .34); ctx.closePath(); };
      body(); ctx.fillStyle = "#F7F4FF"; ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = "#E8344E"; ctx.fillRect(R * .62, -R, R, R * 2);
      ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.beginPath(); ctx.ellipse(-R * .1, -R * .24, R * .55, R * .07, 0, 0, TAU); ctx.fill(); ctx.restore();
      body(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(R * .62, -R * .36); ctx.quadraticCurveTo(R * .68, 0, R * .62, R * .36); ctx.stroke();
      ctx.fillStyle = "#E8344E"; rr(ctx, -R * .62, -R * .07, R * .42, R * .14, R * .07); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#3FA9F5"; circle(ctx, R * .16, 0, R * .26); ctx.fill(); ctx.lineWidth = R * .09; ctx.stroke();
      face(ctx, R * .16, R * .02, R * .2, .5);
      ctx.fillStyle = "rgba(255,255,255,.7)"; circle(ctx, R * .08, -R * .12, R * .06); ctx.fill();
    },
    boat(ctx, R, a){
      ink(ctx, R * .1);
      ctx.beginPath(); ctx.moveTo(-R * .02, R * .05); ctx.lineTo(-R * .02, -R * .98); ctx.stroke();
      const w = Math.sin(a.t * 9) * R * .07;
      ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.moveTo(-R * .02, -R * .98); ctx.quadraticCurveTo(-R * .2, -R * 1.0 + w, -R * .42, -R * .9 + w); ctx.lineTo(-R * .02, -R * .74); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(R * .04, -R * .9); ctx.quadraticCurveTo(R * .55 + w * .5, -R * .5, R * .76, -R * .06); ctx.lineTo(R * .04, -R * .06); ctx.closePath(); ctx.fill(); ctx.stroke();
      starPath(ctx, R * .3, -R * .3, R * .17, R * .08, 0); ctx.fillStyle = "#FFD23F"; ctx.fill(); ctx.lineWidth = R * .05; ctx.stroke();
      const hull = () => { ctx.beginPath(); ctx.moveTo(-R * .95, -R * .04); ctx.lineTo(R * 1.02, -R * .04); ctx.quadraticCurveTo(R * .78, R * .52, R * .34, R * .54); ctx.lineTo(-R * .56, R * .54); ctx.quadraticCurveTo(-R * .86, R * .42, -R * .95, -R * .04); ctx.closePath(); };
      hull(); ctx.fillStyle = "#E8344E"; ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-R, R * .1, R * 2.2, R * .12); ctx.restore();
      ink(ctx, R * .1); hull(); ctx.stroke();
      face(ctx, R * .45, R * .34, R * .2, .4);
    },
    kite(ctx, R, a){
      ink(ctx, R * .07);
      const pts = []; for (let i = 0; i <= 16; i++){ const s = i / 16; pts.push([-s * R * 1.5 + Math.sin(a.t * 6 - i * .7) * R * .2, R * .9 + s * R * 1.05 + Math.cos(a.t * 5 - i * .6) * R * .1]); }
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      [[5, "#FF7AB6"], [10, "#FF8A3D"], [15, "#B48CFF"]].forEach(([i, col]) => { const [x, y] = pts[i], b = R * .17; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - b, y - b * .7); ctx.lineTo(x - b, y + b * .7); ctx.closePath(); ctx.moveTo(x, y); ctx.lineTo(x + b, y - b * .7); ctx.lineTo(x + b, y + b * .7); ctx.closePath(); ctx.fill(); ctx.lineWidth = R * .05; ctx.stroke(); });
      const T = [0, -R], Rt = [R * .74, -R * .05], B = [0, R * .92], L = [-R * .74, -R * .05], C = [0, -R * .05];
      [[T, Rt, "#FFD23F"], [Rt, B, "#1FC8B5"], [B, L, "#FFD23F"], [L, T, "#1FC8B5"]].forEach(([p, q, col]) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(C[0], C[1]); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill(); });
      ctx.strokeStyle = "#7A4A2A"; ctx.lineWidth = R * .06; ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(B[0], B[1]); ctx.moveTo(L[0], L[1]); ctx.lineTo(Rt[0], Rt[1]); ctx.stroke();
      ink(ctx, R * .1); ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(Rt[0], Rt[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(L[0], L[1]); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.beginPath(); ctx.moveTo(0, -R * .86); ctx.lineTo(R * .3, -R * .45); ctx.lineTo(0, -R * .4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFF6D8"; circle(ctx, 0, -R * .08, R * .3); ctx.fill(); ctx.lineWidth = R * .06; ctx.stroke();
      face(ctx, 0, -R * .06, R * .23, .3);
    },
    robot(ctx, R, a){
      const f = R * (.22 + .07 * Math.sin(a.t * 28) + .22 * a.thrust);
      for (const sx of [-.27, .27]){ ctx.fillStyle = "#FF8A3D"; ctx.beginPath(); ctx.moveTo(sx * R - R * .1, R * .74); ctx.lineTo(sx * R, R * .74 + f); ctx.lineTo(sx * R + R * .1, R * .74); ctx.closePath(); ctx.fill(); }
      ink(ctx, R * .09); ctx.fillStyle = "#7D8AA5";
      for (const sx of [-.27, .27]){ rr(ctx, sx * R - R * .16, R * .48, R * .32, R * .27, R * .09); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0, -R * .6); ctx.lineTo(0, -R * .92); ctx.stroke();
      const blink = .55 + .45 * (.5 + .5 * Math.sin(a.t * 3.2));
      glowDot(ctx, 0, -R * .98, R * .3, "#FF5C8A", .5 * blink); ctx.fillStyle = "#FF5C8A"; circle(ctx, 0, -R * .98, R * .11); ctx.fill(); ctx.lineWidth = R * .06; ctx.stroke();
      ink(ctx, R * .09); ctx.fillStyle = "#AEB8CC"; rr(ctx, -R * .78, -R * .1, R * .2, R * .36, R * .08); ctx.fill(); ctx.stroke(); rr(ctx, R * .58, -R * .1, R * .2, R * .36, R * .08); ctx.fill(); ctx.stroke();
      const g = ctx.createLinearGradient(0, -R * .6, 0, R * .55); g.addColorStop(0, "#F2F5FB"); g.addColorStop(1, "#A3AEC4");
      ctx.fillStyle = g; rr(ctx, -R * .62, -R * .62, R * 1.24, R * 1.16, R * .32); ctx.fill(); ctx.stroke();
      glowDot(ctx, 0, -R * .2, R * .7, "#5CF2FF", .35);
      ctx.fillStyle = "#5CF2FF"; rr(ctx, -R * .47, -R * .42, R * .94, R * .42, R * .19); ctx.fill(); ctx.lineWidth = R * .07; ctx.stroke();
      ctx.fillStyle = OL; circle(ctx, -R * .14, -R * .21, R * .08); ctx.fill(); circle(ctx, R * .24, -R * .21, R * .08); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.7)"; rr(ctx, -R * .4, -R * .38, R * .3, R * .07, R * .035); ctx.fill();
      ctx.fillStyle = "#FFD23F"; circle(ctx, -R * .16, R * .22, R * .07); ctx.fill(); ctx.fillStyle = "#FF5C8A"; circle(ctx, R * .06, R * .22, R * .07); ctx.fill(); ctx.fillStyle = "#5CF2FF"; circle(ctx, R * .28, R * .22, R * .07); ctx.fill();
    },
    explorer(ctx, R, a){
      const skin = "#A86B45", sw = Math.sin(a.t * 8) * .35;
      for (const sx of [-.5, -.66]){ const f = R * (.22 + .07 * Math.sin(a.t * 26 + sx * 9) + .2 * a.thrust); ctx.fillStyle = "#FFB13D"; ctx.beginPath(); ctx.moveTo(sx * R - R * .07, R * .38); ctx.lineTo(sx * R, R * .38 + f); ctx.lineTo(sx * R + R * .07, R * .38); ctx.closePath(); ctx.fill(); }
      ink(ctx, R * .09); ctx.fillStyle = "#FF8A3D"; rr(ctx, -R * .82, -R * .22, R * .4, R * .62, R * .13); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#E06A20"; rr(ctx, -R * .76, R * .02, R * .28, R * .14, R * .05); ctx.fill();
      for (const [lx, ph] of [[-.12, 0], [.12, Math.PI]]){ ctx.save(); ctx.translate(lx * R, R * .36); ctx.rotate(Math.sin(a.t * 8 + ph) * .3 - .15);
        ink(ctx, R * .26); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, R * .36); ctx.stroke(); ctx.strokeStyle = "#2B4C9B"; ctx.lineWidth = R * .14; ctx.stroke();
        ctx.fillStyle = "#FFFFFF"; rr(ctx, -R * .1, R * .34, R * .28, R * .14, R * .06); ctx.fill(); ink(ctx, R * .06); ctx.stroke(); ctx.fillStyle = "#E8344E"; ctx.fillRect(-R * .08, R * .36, R * .08, R * .1); ctx.restore(); }
      ink(ctx, R * .09); ctx.fillStyle = "#2F7BEA"; rr(ctx, -R * .4, -R * .16, R * .78, R * .6, R * .18); ctx.fill(); ctx.stroke();
      ink(ctx, R * .24); ctx.beginPath(); ctx.moveTo(R * .26, -R * .02); ctx.lineTo(R * .66, -R * .36 + sw * R * .25); ctx.stroke(); ctx.strokeStyle = skin; ctx.lineWidth = R * .13; ctx.stroke();
      ctx.fillStyle = skin; circle(ctx, R * .04, -R * .48, R * .34); ctx.fill(); ink(ctx, R * .09); ctx.stroke();
      face(ctx, R * .1, -R * .44, R * .2, .6);
      ctx.fillStyle = "#FFD23F"; ctx.beginPath(); ctx.ellipse(R * .04, -R * .72, R * .5, R * .1, -.08, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-R * .26, -R * .74); ctx.quadraticCurveTo(-R * .24, -R * 1.08, R * .06, -R * 1.08); ctx.quadraticCurveTo(R * .34, -R * 1.06, R * .32, -R * .76); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#B8860B"; ctx.fillRect(-R * .24, -R * .84, R * .54, R * .07);
    },
    plain(ctx, R, a){
      const N = [.92, .82, .97, .86, .95, .8, .93, .88, .98, .83, .9];
      ctx.beginPath(); N.forEach((q, i) => { const ang = i / N.length * TAU; ctx.lineTo(Math.cos(ang) * R * q * .85, Math.sin(ang) * R * q * .85); }); ctx.closePath();
      ctx.fillStyle = "#F3E9D2"; ctx.fill(); ink(ctx, R * .09); ctx.stroke();
      ctx.strokeStyle = "#CDBF9F"; ctx.lineWidth = R * .05; ctx.beginPath(); ctx.moveTo(-R * .5, -R * .3); ctx.lineTo(-R * .1, -R * .1); ctx.lineTo(-R * .3, R * .4); ctx.moveTo(R * .2, -R * .6); ctx.lineTo(R * .35, -R * .2); ctx.lineTo(R * .6, -R * .1); ctx.moveTo(R * .1, R * .5); ctx.lineTo(R * .4, R * .3); ctx.stroke();
      face(ctx, R * .05, 0, R * .3, .4);
    },
  };

  /* ---------- obstacles: storm puffs, space rocks, the world extras ---------- */
  const PUFF = [[-.5, .12, .48], [-.14, -.2, .6], [.36, -.06, .52], [.12, .3, .46], [-.3, .34, .4], [.55, .28, .34]];
  function drawPuff(ctx, r, t, lx, ly, boss){
    const b = 1 + .04 * Math.sin(t * 2.4); ctx.scale(b, 2 - b);
    ctx.beginPath(); PUFF.forEach((p) => { ctx.moveTo(p[0] * r + p[2] * r, p[1] * r); ctx.arc(p[0] * r, p[1] * r, p[2] * r, 0, TAU); });
    ctx.lineWidth = r * (boss ? .12 : .18); ctx.strokeStyle = OL; ctx.stroke(); ctx.fillStyle = "#6A609E"; ctx.fill();
    ctx.fillStyle = "#9C93D2"; ctx.beginPath(); PUFF.forEach((p) => { const cx = p[0] * r, cy = p[1] * r - p[2] * r * .18, q = p[2] * r * .8; ctx.moveTo(cx + q, cy); ctx.arc(cx, cy, q, 0, TAU); }); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.35)"; circle(ctx, -r * .26, -r * .44, r * .17); ctx.fill();
    const d = Math.hypot(lx, ly) || 1, ex = lx / d * r * .08, ey = ly / d * r * .06;
    ctx.fillStyle = "#FFFFFF"; circle(ctx, -r * .2, r * .04, r * .13); ctx.fill(); circle(ctx, r * .2, r * .04, r * .13); ctx.fill();
    ctx.fillStyle = OL; circle(ctx, -r * .2 + ex, r * .04 + ey, r * .07); ctx.fill(); circle(ctx, r * .2 + ex, r * .04 + ey, r * .07); ctx.fill();
    ctx.fillStyle = "rgba(255,122,182,.5)"; circle(ctx, -r * .38, r * .22, r * .08); ctx.fill(); circle(ctx, r * .38, r * .22, r * .08); ctx.fill();
    ctx.strokeStyle = OL; ctx.lineWidth = r * .05; ctx.lineCap = "round"; ctx.beginPath();
    if (boss){ ctx.moveTo(-r * .32, -r * .14); ctx.quadraticCurveTo(-r * .2, -r * .22, -r * .08, -r * .14); ctx.moveTo(r * .08, -r * .14); ctx.quadraticCurveTo(r * .2, -r * .22, r * .32, -r * .14); ctx.moveTo(-r * .14, r * .24); ctx.quadraticCurveTo(0, r * .36, r * .14, r * .24); }
    else { ctx.arc(0, r * .24, r * .06, 0, TAU); }
    ctx.stroke();
  }
  function rockVerts(){ const v = []; for (let i = 0; i < 10; i++) v.push(.8 + Math.random() * .24); return v; }
  function drawRock(ctx, r, rot, v, boss, lx, ly){
    ctx.save(); ctx.rotate(rot);
    ctx.beginPath(); v.forEach((q, i) => { const a = i / v.length * TAU; ctx.lineTo(Math.cos(a) * r * q, Math.sin(a) * r * q); }); ctx.closePath();
    const g = ctx.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r * 1.1); g.addColorStop(0, "#C2B4CE"); g.addColorStop(1, "#6B5C7E");
    ctx.fillStyle = g; ctx.fill(); ink(ctx, r * (boss ? .07 : .12)); ctx.stroke();
    [[.32, -.22, .22], [-.36, .24, .18], [-.04, .48, .11], [.42, .34, .1], [-.3, -.4, .12]].forEach(([x, y, q]) => { ctx.fillStyle = "rgba(50,28,80,.35)"; circle(ctx, x * r, y * r, q * r); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = r * .03; ctx.beginPath(); ctx.arc(x * r, y * r, q * r, .9 * Math.PI, 1.6 * Math.PI); ctx.stroke(); });
    ctx.restore();
    if (boss){
      const d = Math.hypot(lx, ly) || 1, ex = lx / d * r * .07, ey = ly / d * r * .05;
      ctx.fillStyle = "#FFFFFF"; circle(ctx, -r * .2, -r * .02, r * .12); ctx.fill(); circle(ctx, r * .2, -r * .02, r * .12); ctx.fill();
      ctx.fillStyle = OL; circle(ctx, -r * .2 + ex, -r * .02 + ey, r * .065); ctx.fill(); circle(ctx, r * .2 + ex, -r * .02 + ey, r * .065); ctx.fill();
      ctx.strokeStyle = OL; ctx.lineWidth = r * .05; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(-r * .32, -r * .2); ctx.quadraticCurveTo(-r * .2, -r * .28, -r * .08, -r * .2); ctx.moveTo(r * .08, -r * .2); ctx.quadraticCurveTo(r * .2, -r * .28, r * .32, -r * .2); ctx.moveTo(-r * .14, r * .2); ctx.quadraticCurveTo(0, r * .32, r * .14, r * .2); ctx.stroke();
    }
  }
  /* Each world adds its own extra hazard with its own way of moving. */
  const EXTRA = { space:"comet", sky:"drop", river:"fish", hills:"ball", treehouse:"acorn", pinwheel:"spinner" };
  function drawExtra(ctx, look, r, o){
    if (look === "comet"){
      ctx.rotate(Math.atan2(o.vy, o.vx));
      const g = ctx.createLinearGradient(-r * 4.4, 0, 0, 0); g.addColorStop(0, "rgba(120,220,255,0)"); g.addColorStop(1, "rgba(170,238,255,.85)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -r * .85); ctx.lineTo(-r * 4.4, 0); ctx.lineTo(0, r * .85); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#E6FAFF"; circle(ctx, 0, 0, r); ctx.fill(); ink(ctx, r * .15); ctx.stroke();
      ctx.fillStyle = "#9EE8FF"; circle(ctx, r * .2, r * .15, r * .35); ctx.fill(); circle(ctx, -r * .35, -r * .3, r * .18); ctx.fill();
    } else if (look === "drop"){
      ctx.beginPath(); ctx.moveTo(0, -r * 1.3); ctx.bezierCurveTo(r * .95, -r * .2, r * .95, r * .95, 0, r * .95); ctx.bezierCurveTo(-r * .95, r * .95, -r * .95, -r * .2, 0, -r * 1.3); ctx.closePath();
      ctx.fillStyle = "#4FB3FF"; ctx.fill(); ink(ctx, r * .14); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.beginPath(); ctx.ellipse(-r * .3, r * .1, r * .14, r * .3, .3, 0, TAU); ctx.fill();
    } else if (look === "fish"){
      ctx.rotate(Math.atan2(o.vy, o.vx));
      ctx.fillStyle = "#FF8A3D"; ink(ctx, r * .13);
      ctx.beginPath(); ctx.moveTo(-r * .8, 0); ctx.lineTo(-r * 1.4, -r * .55); ctx.lineTo(-r * 1.3, r * .55); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * .62, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-r * .35, -r * .55, r * .16, r * 1.1);
      ctx.fillStyle = OL; circle(ctx, r * .55, -r * .12, r * .12); ctx.fill();
    } else if (look === "ball"){
      ctx.rotate(o.rot);
      ["#FF6B6B", "#FF9F43", "#FFE45C", "#7BD15C", "#5CC8FF", "#B48CFF"].forEach((col, i) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i / 6 * TAU, (i + 1) / 6 * TAU); ctx.closePath(); ctx.fill(); });
      circle(ctx, 0, 0, r); ink(ctx, r * .13); ctx.stroke(); ctx.fillStyle = "#FFFFFF"; circle(ctx, 0, 0, r * .22); ctx.fill(); ctx.lineWidth = r * .07; ctx.stroke();
    } else if (look === "acorn"){
      ctx.rotate(Math.sin(o.rot) * .5);
      ctx.fillStyle = "#C47E40"; ctx.beginPath(); ctx.ellipse(0, r * .2, r * .72, r * .85, 0, 0, TAU); ctx.fill(); ink(ctx, r * .13); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.beginPath(); ctx.ellipse(-r * .3, r * .2, r * .12, r * .35, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#7A4A2A"; ctx.beginPath(); ctx.moveTo(-r * .9, -r * .15); ctx.quadraticCurveTo(0, -r * 1.05, r * .9, -r * .15); ctx.quadraticCurveTo(0, r * .05, -r * .9, -r * .15); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -r * .6); ctx.lineTo(r * .12, -r * .95); ctx.stroke();
    } else if (look === "spinner"){
      ctx.rotate(o.t * 7);
      ["#FF5C8A", "#FFF35C", "#5CF2FF", "#FF9F43"].forEach((col) => { ctx.rotate(TAU / 4); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * 1.05); ctx.quadraticCurveTo(r * .8, -r * .9, r * .72, -r * .3); ctx.closePath(); ctx.fill(); ink(ctx, r * .09); ctx.stroke(); });
      ctx.fillStyle = "#FFFFFF"; circle(ctx, 0, 0, r * .18); ctx.fill(); ctx.stroke();
    }
  }
  /** One obstacle at its place: soft danger halo, then the shape. */
  function drawOb(ctx, o, th, t, hx, hy){
    ctx.save(); ctx.translate(o.x, o.y);
    glowDot(ctx, 0, 0, o.r * 1.55, th.neon2, o.boss ? .28 : .22);
    if (o.look === "puff") drawPuff(ctx, o.r, t + o.seed, hx - o.x, hy - o.y, o.boss);
    else if (o.look === "rock") drawRock(ctx, o.r, o.rot, o.verts, o.boss, hx - o.x, hy - o.y);
    else drawExtra(ctx, o.look, o.r, o);
    ctx.restore();
  }

  /* ---------- collectibles, power-ups, warning arrows ---------- */
  function drawItem(ctx, kind, x, y, r, t, ph){
    const p = 1 + .08 * Math.sin(t * 5 + ph);
    glowDot(ctx, x, y, r * 2.2, kind === "gem" ? "#5CC8FF" : "#FFD23F", .45);
    ctx.save(); ctx.translate(x, y); ctx.scale(p, p);
    if (kind === "gem"){
      ctx.rotate(Math.sin(t * 2 + ph) * .15);
      ctx.beginPath(); ctx.moveTo(-r * .85, -r * .25); ctx.lineTo(-r * .45, -r * .78); ctx.lineTo(r * .45, -r * .78); ctx.lineTo(r * .85, -r * .25); ctx.lineTo(0, r * .92); ctx.closePath();
      ctx.fillStyle = "#3D9BFF"; ctx.fill(); ink(ctx, r * .13); ctx.stroke();
      ctx.strokeStyle = "#BFE6FF"; ctx.lineWidth = r * .07; ctx.beginPath(); ctx.moveTo(-r * .75, -r * .25); ctx.lineTo(r * .75, -r * .25); ctx.moveTo(-r * .4, -r * .7); ctx.lineTo(-r * .22, -r * .25); ctx.lineTo(0, r * .78); ctx.moveTo(r * .4, -r * .7); ctx.lineTo(r * .22, -r * .25); ctx.lineTo(0, r * .78); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); ctx.moveTo(-r * .4, -r * .65); ctx.lineTo(-r * .15, -r * .65); ctx.lineTo(-r * .3, -r * .35); ctx.closePath(); ctx.fill();
    } else {
      ctx.rotate(Math.sin(t * 1.5 + ph) * .25);
      starPath(ctx, 0, 0, r, r * .46, 0); ctx.fillStyle = "#FFD23F"; ctx.fill(); ink(ctx, r * .14); ctx.stroke();
      starPath(ctx, -r * .08, -r * .1, r * .45, r * .2, 0); ctx.fillStyle = "#FFF3A8"; ctx.fill();
    }
    ctx.restore();
  }
  const PCOL = { shield:"#5CF2FF", slow:"#C59CFF", shrink:"#7BFF8A", magnet:"#FF6B6B" };
  const PNAME = { shield:"Shield!", slow:"Slow time!", shrink:"Tiny!", magnet:"Magnet!" };
  const PTIME = { shield:9, slow:6, shrink:8, magnet:9 };
  function drawPowerIcon(ctx, kind, r){
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (kind === "shield"){
      ctx.beginPath(); ctx.moveTo(0, -r * .62); ctx.quadraticCurveTo(r * .3, -r * .44, r * .55, -r * .46); ctx.quadraticCurveTo(r * .58, r * .25, 0, r * .66); ctx.quadraticCurveTo(-r * .58, r * .25, -r * .55, -r * .46); ctx.quadraticCurveTo(-r * .3, -r * .44, 0, -r * .62); ctx.closePath();
      ctx.fillStyle = "#FFFFFF"; ctx.fill(); ink(ctx, r * .12); ctx.stroke();
      ctx.fillStyle = PCOL.shield; ctx.beginPath(); ctx.moveTo(0, -r * .4); ctx.quadraticCurveTo(r * .34, -r * .26, 0, r * .42); ctx.closePath(); ctx.fill();
    } else if (kind === "slow"){
      ctx.fillStyle = "#FFFFFF"; circle(ctx, 0, 0, r * .56); ctx.fill(); ink(ctx, r * .12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * .36); ctx.moveTo(0, 0); ctx.lineTo(r * .26, r * .06); ctx.stroke();
    } else if (kind === "shrink"){
      for (let k = 0; k < 4; k++){ ctx.save(); ctx.rotate(k * Math.PI / 2 + Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, -r * .3); ctx.lineTo(-r * .2, -r * .64); ctx.lineTo(r * .2, -r * .64); ctx.closePath(); ctx.fillStyle = "#FFFFFF"; ctx.fill(); ink(ctx, r * .08); ctx.stroke(); ctx.restore(); }
      ctx.fillStyle = "#FFFFFF"; circle(ctx, 0, 0, r * .18); ctx.fill(); ink(ctx, r * .08); ctx.stroke();
    } else {
      const u = () => { ctx.beginPath(); ctx.moveTo(-r * .32, -r * .5); ctx.lineTo(-r * .32, -r * .02); ctx.arc(0, -r * .02, r * .32, Math.PI, 0, true); ctx.lineTo(r * .32, -r * .5); };
      ctx.lineCap = "butt"; u(); ctx.strokeStyle = OL; ctx.lineWidth = r * .36; ctx.stroke(); u(); ctx.strokeStyle = "#FF4D5E"; ctx.lineWidth = r * .22; ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-r * .43, -r * .58, r * .22, r * .14); ctx.fillRect(r * .21, -r * .58, r * .22, r * .14);
    }
  }
  function drawPower(ctx, p, t){
    const r = 26, y = p.y + Math.sin(t * 3 + p.ph) * 6, col = PCOL[p.kind];
    glowDot(ctx, p.x, y, r * 2.1, col, .5);
    ctx.save(); ctx.translate(p.x, y);
    ctx.fillStyle = A(col, .28); circle(ctx, 0, 0, r); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r * .78, 1.1 * Math.PI, 1.45 * Math.PI); ctx.stroke();
    drawPowerIcon(ctx, p.kind, r * .95);
    ctx.restore();
  }
  function drawArrow(ctx, x, y, ang, s, t, grow){
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); const k = .55 + .45 * grow; ctx.scale(k, k);
    ctx.globalAlpha = .65 + .35 * (.5 + .5 * Math.sin(t * 8));
    ctx.beginPath(); ctx.moveTo(s * .8, 0); ctx.lineTo(-s * .5, -s * .72); ctx.lineTo(-s * .22, 0); ctx.lineTo(-s * .5, s * .72); ctx.closePath();
    ctx.fillStyle = "#FFE45C"; ctx.fill(); ink(ctx, s * .16); ctx.stroke(); ctx.restore();
  }

  /* ---------- the worlds: 2-3 parallax layers each, animated ---------- */
  function hillY(x, base, amp, f, ph){ const u = (x + ph) * f; return base - amp * (.55 + .3 * Math.sin(u) + .15 * Math.sin(u * 2.7 + 1.3)); }
  function fillHill(ctx, W, H, base, amp, f, ph, color){ ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-10, H + 10); for (let x = -10; x <= W + 26; x += 16) ctx.lineTo(x, hillY(x, base, amp, f, ph)); ctx.lineTo(W + 26, H + 10); ctx.closePath(); ctx.fill(); }
  function puffCloud(ctx, x, y, w, fill, shade){
    const B = [[-.32, .06, .2], [-.1, -.1, .27], [.16, -.05, .24], [.36, .07, .16], [.02, .1, .22]];
    if (shade) blobs(ctx, B.map((b) => [x + b[0] * w, y + b[1] * w + w * .05, b[2] * w]), shade);
    blobs(ctx, B.map((b) => [x + b[0] * w, y + b[1] * w, b[2] * w]), fill);
  }
  function balloon(ctx, x, y, r, th){
    ctx.strokeStyle = "rgba(90,60,40,.8)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - r * .6, y + r * .7); ctx.lineTo(x - r * .3, y + r * 1.55); ctx.moveTo(x + r * .6, y + r * .7); ctx.lineTo(x + r * .3, y + r * 1.55); ctx.stroke();
    ctx.fillStyle = "#A86B45"; ctx.fillRect(x - r * .32, y + r * 1.5, r * .64, r * .42);
    ctx.save(); ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.12, 0, 0, TAU); ctx.clip();
    [th.accent, "#FFFFFF", th.neon2, "#FFFFFF", th.accent].forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(x - r + i * r * .4, y - r * 1.2, r * .4, r * 2.4); });
    ctx.restore(); ctx.strokeStyle = "rgba(26,11,69,.5)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.12, 0, 0, TAU); ctx.stroke();
  }
  function lily(ctx, x, y, r, flower){
    ctx.fillStyle = "#3FBF6A"; ctx.beginPath(); ctx.moveTo(x, y); ctx.ellipse(x, y, r, r * .42, 0, .35, TAU - .35); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(20,80,40,.5)"; ctx.lineWidth = 1.5; ctx.stroke();
    if (flower){ ctx.fillStyle = "#FF9EC4"; starPath(ctx, x - r * .25, y - r * .18, r * .4, r * .2, 0); ctx.fill(); ctx.fillStyle = "#FFE45C"; circle(ctx, x - r * .25, y - r * .18, r * .1); ctx.fill(); }
  }
  function pinwheel(ctx, x, y, r, ang, cols, i){
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    for (let b = 0; b < 4; b++){ ctx.rotate(TAU / 4); ctx.fillStyle = cols[(b + i) % 4]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.quadraticCurveTo(r * .78, -r * .86, r * .7, -r * .28); ctx.closePath(); ctx.fill(); ctx.strokeStyle = "rgba(26,11,69,.6)"; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = "#FFFFFF"; circle(ctx, 0, 0, r * .14); ctx.fill(); ctx.restore();
  }
  function treeSet(ctx, x0, H, t, th, pl){
    const tA = x0 + 160, tB = x0 + 640, tw = 64, py = H * .5;
    ctx.fillStyle = th.ground; ctx.fillRect(tA - tw / 2, 0, tw, H); ctx.fillRect(tB - tw * .4, 0, tw * .8, H);
    ctx.strokeStyle = "rgba(0,0,0,.2)"; ctx.lineWidth = 3; ctx.beginPath();
    for (let k = 0; k < 3; k++){ ctx.moveTo(tA - 18 + k * 16, H * (.1 + k * .2)); ctx.quadraticCurveTo(tA - 14 + k * 16, H * (.2 + k * .2), tA - 18 + k * 16, H * (.3 + k * .2)); }
    ctx.stroke();
    ctx.strokeStyle = "#D9B37A"; ctx.lineWidth = 3; const bx0 = tA + 110, by0 = py + 4, bx1 = tB - 26, by1 = py + 22, cx = (tA + tB) / 2, cy = py + 70;
    ctx.beginPath(); ctx.moveTo(bx0, by0); ctx.quadraticCurveTo(cx, cy, bx1, by1); ctx.stroke();
    const Q = (u) => [(1 - u) * (1 - u) * bx0 + 2 * (1 - u) * u * cx + u * u * bx1, (1 - u) * (1 - u) * by0 + 2 * (1 - u) * u * cy + u * u * by1];
    ctx.fillStyle = "#B98A4E"; for (let k = 1; k < 12; k++){ const [px, qy] = Q(k / 12); ctx.fillRect(px - 5, qy - 2, 10, 6); }
    for (let j = 1; j <= 3; j++){ const [lx, ly] = Q(j / 4), sw = Math.sin(t * 1.6 + j + x0 * .01) * .25, ex = lx + Math.sin(sw) * 30, ey = ly + Math.cos(sw) * 30;
      ctx.strokeStyle = "rgba(40,20,10,.6)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(ex, ey); ctx.stroke();
      if (!pl) glowDot(ctx, ex, ey + 6, 26, th.accent, .45); ctx.fillStyle = th.accent; rr(ctx, ex - 6, ey, 12, 14, 4); ctx.fill(); }
    ctx.fillStyle = th.wall; rr(ctx, tA - 110, py, 220, 16, 4); ctx.fill(); ink(ctx, 3); ctx.stroke();
    ctx.fillStyle = "#B5733A"; rr(ctx, tA - 66, py - 78, 132, 78, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#7A3B2A"; ctx.beginPath(); ctx.moveTo(tA - 84, py - 74); ctx.lineTo(tA, py - 128); ctx.lineTo(tA + 84, py - 74); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (!pl) glowDot(ctx, tA + 26, py - 42, 40, th.neon2, .4);
    ctx.fillStyle = pl ? "#D8D2B8" : "#FFE9A0"; rr(ctx, tA + 10, py - 58, 32, 30, 4); ctx.fill(); ink(ctx, 2.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tA + 26, py - 58); ctx.lineTo(tA + 26, py - 28); ctx.moveTo(tA + 10, py - 43); ctx.lineTo(tA + 42, py - 43); ctx.stroke();
    ctx.fillStyle = "#6B3E22"; rr(ctx, tA - 50, py - 50, 26, 50, 4); ctx.fill(); ctx.stroke();
  }

  function drawBack(ctx, c, th, W, H, sc, t, F){
    const pl = !!c.plain;
    switch (c.world){
      case "sky": {
        const sx = W * .86, sy = H * .22, sr = H * .075;
        if (!pl){ ctx.save(); ctx.translate(sx, sy); ctx.rotate(t * .08); ctx.fillStyle = "rgba(255,246,190,.22)"; ctx.beginPath(); for (let i = 0; i < 12; i++){ const a = i / 12 * TAU; ctx.moveTo(0, 0); ctx.arc(0, 0, sr * 3.4, a, a + .13); ctx.closePath(); } ctx.fill(); ctx.restore(); }
        glowDot(ctx, sx, sy, sr * 2.4, "#FFF3B0", .55); ctx.fillStyle = pl ? "#EDEDED" : "#FFF1A8"; circle(ctx, sx, sy, sr); ctx.fill();
        const bank = []; for (let i = 0; i < 11; i++) bank.push([wrap(i * 150 - sc * .1, W + 300) - 150, H * 1.03, 95 + (i % 3) * 30]); blobs(ctx, bank, "rgba(255,255,255,.55)");
        if (!pl) balloon(ctx, wrap(W * .32 - sc * .05, W + 240) - 120, H * .36 + Math.sin(t * .8) * 8, 22, th);
        for (let i = 0; i < 6; i++){ const x = wrap(i * 240 + 60 - sc * .35, W + 340) - 170, y = H * (.24 + ((i * 29) % 55) / 100), w = 130 + (i * 41) % 70; puffCloud(ctx, x, y, w, "rgba(255,255,255,.9)", pl ? null : "rgba(186,218,255,.9)"); }
        break;
      }
      case "river": {
        glowDot(ctx, W * .18, H * .2, H * .45, pl ? "#DDDDDD" : "#FFE9A8", .35);
        if (!pl) [th.neon2, th.accent, "#FFFFFF"].forEach((col, k) => {   /* long ribbons drifting in the breeze */
          const x0 = wrap(k * 420 + 80 - sc * .15, W + 600) - 300, y0 = H * (.2 + k * .12);
          ctx.strokeStyle = A(col, .32); ctx.lineWidth = 5; ctx.beginPath();
          for (let i = 0; i <= 24; i++){ const x = x0 + i * 12, y = y0 + Math.sin(t * 2.2 + i * .45 + k) * 10 * (i / 24); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); });
        fillHill(ctx, W, H, H * .64, 70, .0045, sc * .06, A(th.fog, .85));
        fillHill(ctx, W, H, H * .75, 30, .008, sc * .22, pl ? "#4D6E6A" : "#1F7A5C");
        if (!pl){ const bs = []; for (let i = 0; i < 14; i++){ const x = wrap(i * 95 - sc * .22, W + 190) - 95; bs.push([x, hillY(x, H * .75, 30, .008, sc * .22) + 6, 18 + (i * 7) % 14]); } blobs(ctx, bs, "#2A9A6E"); }
        const wy = H * .78, g = ctx.createLinearGradient(0, wy, 0, H); g.addColorStop(0, pl ? "#7F9A9C" : "#36C2C9"); g.addColorStop(1, pl ? "#4A5E60" : "#0E5E86"); ctx.fillStyle = g; ctx.fillRect(0, wy, W, H - wy);
        ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.fillRect(0, wy, W, 3);
        if (!pl) [th.neon2, th.accent, th.neon].forEach((col, k) => { ctx.strokeStyle = A(col, .55); ctx.lineWidth = 6; ctx.beginPath(); for (let x = -10; x <= W + 14; x += 14){ const y = wy + 24 + k * 28 + Math.sin(x * .011 + t * 1.8 + k * 2 + sc * .01) * 7; if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); });
        ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = 2.5; ctx.beginPath(); for (let i = 0; i < 14; i++){ const x = wrap(i * 113 - sc * .9, W + 80) - 40, y = wy + 14 + ((i * 31) % 60) / 60 * (H - wy - 24); ctx.moveTo(x - 12, y); ctx.quadraticCurveTo(x, y - 6, x + 12, y); } ctx.stroke();
        for (let i = 0; i < 5; i++) lily(ctx, wrap(i * 260 + 90 - sc * .9, W + 200) - 100, wy + 30 + (i % 3) * 26, 22 + (i % 2) * 6, i % 2 === 0 && !pl);
        break;
      }
      case "hills": {
        if (!pl){ const cx = wrap(W * .55 - sc * .02, W + 900) - 450; ctx.lineWidth = 14; ["#FF6B6B", "#FF9F43", "#FFE45C", "#7BD15C", "#5CF2FF", "#B48CFF"].forEach((col, k) => { ctx.strokeStyle = A(col, .42); ctx.beginPath(); ctx.arc(cx, H * .98, H * .74 - k * 14, Math.PI, TAU); ctx.stroke(); }); }
        fillHill(ctx, W, H, H * .66, 60, .004, sc * .1, pl ? "#6E667A" : "#6A3FA8");
        (pl ? ["#8A8494", "#9A94A2", "#AAA4B0"] : ["#FF6FA8", "#FF9F43", "#FFD23F"]).forEach((col, k) => fillHill(ctx, W, H, H * .76 + k * 11, 40, .0062, sc * .35, col));
        fillHill(ctx, W, H, H * .9, 22, .009, sc * .8, th.ground);
        for (let i = 0; i < 12; i++){ const x = wrap(i * 97 - sc * .8, W + 100) - 50, y = hillY(x, H * .9, 22, .009, sc * .8), sw = Math.sin(t * 2 + i) * 4;
          ctx.strokeStyle = "#2E7D32"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.quadraticCurveTo(x + sw * .5, y - 8, x + sw, y - 16); ctx.stroke();
          if (!pl){ ctx.fillStyle = ["#FF6B6B", "#FFE45C", "#FFFFFF", "#B48CFF"][i % 4]; for (let p = 0; p < 5; p++){ const a = p / 5 * TAU + t * .5; circle(ctx, x + sw + Math.cos(a) * 4.5, y - 16 + Math.sin(a) * 4.5, 3.2); ctx.fill(); } ctx.fillStyle = "#FFB300"; circle(ctx, x + sw, y - 16, 2.6); ctx.fill(); } }
        break;
      }
      case "treehouse": {
        if (!pl){ ctx.fillStyle = A(th.neon, .06); for (let i = 0; i < 4; i++){ const x = wrap(i * 330 - sc * .05, W + 400) - 200; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 60, 0); ctx.lineTo(x + 220, H); ctx.lineTo(x + 120, H); ctx.closePath(); ctx.fill(); } }
        ctx.fillStyle = pl ? "rgba(40,50,45,.5)" : "rgba(8,36,24,.55)"; for (let i = 0; i < 7; i++){ const x = wrap(i * 170 - sc * .12, W + 170) - 85, w = 26 + (i * 17) % 30; ctx.fillRect(x - w / 2, 0, w, H); }
        const can = []; for (let i = 0; i < 11; i++) can.push([wrap(i * 120 - sc * .12, W + 240) - 120, H * .03 + (i % 3) * 14, 70 + (i % 4) * 14]); blobs(ctx, can, pl ? "#3E4A44" : "#14532F");
        const span = 920; for (let k = -1; k < Math.ceil(W / span) + 1; k++) treeSet(ctx, k * span - wrap(sc * .38, span), H, t, th, pl);
        ctx.fillStyle = pl ? "#4A4A3E" : "#1E4D2B"; ctx.fillRect(0, H * .95, W, H * .05);
        break;
      }
      case "pinwheel": {
        fillHill(ctx, W, H, H * .7, 50, .004, sc * .08, pl ? "#6F8A80" : "#3E9E86");
        fillHill(ctx, W, H, H * .8, 34, .006, sc * .2, pl ? "#7E9A86" : "#52B86A");
        const cols = [th.neon2, th.accent, th.neon, "#FF9F43"];
        for (let i = 0; i < 6; i++){ const x = wrap(i * 200 + 50 - sc * .42, W + 200) - 100, h = 110 + (i * 37) % 80, y = H * .9 - h, r = 26 + (i * 11) % 16;
          ctx.strokeStyle = "#7A5A3A"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, H * .93); ctx.lineTo(x, y); ctx.stroke(); pinwheel(ctx, x, y, r, t * (1.4 + i * .25) * (F && F.wind ? 2 : 1), cols, i); }
        fillHill(ctx, W, H, H * .93, 10, .012, sc * .9, th.ground);
        break;
      }
      default: {   /* space */
        glowDot(ctx, wrap(W * .75 - sc * .02, W * 1.6) - W * .3, H * .4, H * .65, th.neon2, .16);
        glowDot(ctx, wrap(W * .15 - sc * .015, W * 1.6) - W * .3, H * .75, H * .5, th.neon, .1);
        const px = wrap(W * .82 - sc * .05, W + 520) - 260, py = H * .3, pr = H * .11;
        ctx.save(); ctx.translate(px, py); ctx.rotate(-.35); ctx.lineWidth = pr * .14;
        ctx.strokeStyle = A(th.accent, .55); ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.75, pr * .42, 0, Math.PI, TAU); ctx.stroke();
        const g = ctx.createLinearGradient(0, -pr, 0, pr); g.addColorStop(0, pl ? "#9A93B8" : "#FF8FC8"); g.addColorStop(1, pl ? "#5E5878" : "#6A2FC0"); ctx.fillStyle = g; circle(ctx, 0, 0, pr); ctx.fill();
        ctx.save(); circle(ctx, 0, 0, pr); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(-pr, -pr * .35, pr * 2, pr * .18); ctx.fillRect(-pr, pr * .15, pr * 2, pr * .12); ctx.restore();
        ctx.strokeStyle = A(th.accent, .8); ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.75, pr * .42, 0, 0, Math.PI); ctx.stroke(); ctx.restore();
        const mx = wrap(W * .3 - sc * .09, W + 300) - 150, my = H * .74, mr = H * .05;
        ctx.fillStyle = pl ? "#8E8AA0" : "#B9B2E6"; circle(ctx, mx, my, mr); ctx.fill(); ctx.fillStyle = "rgba(60,40,120,.35)"; circle(ctx, mx - mr * .3, my - mr * .2, mr * .25); ctx.fill(); circle(ctx, mx + mr * .35, my + mr * .3, mr * .18); ctx.fill();
        if (pl) break;
        ctx.fillStyle = A(th.wall, .55);
        for (let i = 0; i < 8; i++){ const x = wrap(i * 173 + 40 - sc * .3, W + 160) - 80, y = H * (.14 + ((i * 37) % 78) / 100), r = 5 + (i * 13) % 9; ctx.save(); ctx.translate(x, y); ctx.rotate(t * .4 * (i % 2 ? 1 : -1) + i); ctx.beginPath(); for (let k = 0; k < 7; k++){ const a = k / 7 * TAU, q = r * (.75 + ((k * (i + 1) * 7) % 5) / 12); ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); } ctx.closePath(); ctx.fill(); ctx.restore(); }
      }
    }
  }
  /** The near layer, drawn over the play field (kept light so it never hides danger). */
  function drawFront(ctx, c, th, W, H, sc, t, F){
    const pl = !!c.plain;
    if (!pl) switch (c.world){
      case "sky": ctx.fillStyle = "rgba(255,255,255,.28)"; for (let i = 0; i < 6; i++){ ctx.beginPath(); ctx.ellipse(wrap(i * 311 - sc * 1.4, W + 300) - 150, H * (.18 + ((i * 23) % 70) / 100), 70, 7, 0, 0, TAU); ctx.fill(); } break;
      case "river":
        ctx.lineWidth = 4; for (let i = 0; i < 5; i++){ const x = wrap(i * 230 - sc * 1.3, W + 200) - 100; for (let k = 0; k < 3; k++){ const sw = Math.sin(t * 1.5 + i + k) * 6, bx = x + k * 9, top = H - 64 - k * 12; ctx.strokeStyle = "#2E8B57"; ctx.beginPath(); ctx.moveTo(bx, H + 4); ctx.quadraticCurveTo(bx, H - 30, bx + sw, top); ctx.stroke(); ctx.fillStyle = "#7A4A2A"; ctx.beginPath(); ctx.ellipse(bx + sw, top + 6, 4, 10, 0, 0, TAU); ctx.fill(); } }
        for (let i = 0; i < 8; i++){ const a = .5 + .5 * Math.sin(t * 2 + i * 1.7); glowDot(ctx, wrap(i * 149 - sc * .9, W), H * .8 + (i % 4) * 26, 8, "#FFFFFF", .5 * a); }
        break;
      case "hills": for (let i = 0; i < 10; i++){ const x = wrap(i * 131 - sc * .6 - t * 20, W + 40) - 20, y = H * (.3 + ((i * 41) % 50) / 100) + Math.sin(t * 1.3 + i) * 14; glowDot(ctx, x, y, 7, "#FFF6B0", .7); } break;
      case "treehouse":
        for (let i = 0; i < 9; i++){ const x = wrap(i * 137 - sc * 1.1 + Math.sin(t + i) * 20, W + 60) - 30, y = wrap(i * 91 + t * 40, H + 40) - 20; ctx.save(); ctx.translate(x, y); ctx.rotate(t * 1.2 + i); ctx.fillStyle = i % 3 ? "#7BD15C" : "#FFD23F"; ctx.beginPath(); ctx.ellipse(0, 0, 9, 4.5, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        for (let i = 0; i < 12; i++){ const a = .5 + .5 * Math.sin(t * 1.4 + i * 2.1); glowDot(ctx, wrap(i * 97 - sc * .7 + Math.sin(t * .7 + i) * 30, W + 40) - 20, H * (.2 + ((i * 53) % 70) / 100) + Math.cos(t * .9 + i) * 16, 10, th.neon, .7 * a); }
        break;
      case "pinwheel":
        for (let i = 0; i < 12; i++){ const x = wrap(i * 113 - sc * 1.1 - t * 30, W + 40) - 20, y = wrap(i * 67 + t * 26, H + 30) - 15; ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + i); ctx.fillStyle = i % 2 ? "#FFC1DA" : "#FFFFFF"; ctx.beginPath(); ctx.ellipse(0, 0, 6, 3, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.strokeStyle = "#3E9E50"; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 40; i++){ const x = wrap(i * 29 - sc * 1.2, W + 30) - 15, sw = Math.sin(t * 2.2 + i * .7) * 5; ctx.moveTo(x, H + 2); ctx.quadraticCurveTo(x, H - 12, x + sw, H - 22 - (i % 3) * 6); } ctx.stroke();
        break;
      default: ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i < 16; i++){ const x = wrap(i * 263 - sc * 1.8, W + 200) - 100, y = ((i * 53) % 97) / 97 * H, l = 24 + (i % 4) * 16; ctx.moveTo(x, y); ctx.lineTo(x + l, y); } ctx.stroke();
    }
    if (F && F.wind){ ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 2.5; ctx.beginPath(); for (let i = 0; i < 7; i++){ const x = wrap(i * 197 - t * 420, W + 300) - 150, y = H * (.15 + ((i * 31) % 75) / 100); ctx.moveTo(x, y); ctx.bezierCurveTo(x + 40, y - 10, x + 70, y + 10, x + 110, y); ctx.arc(x + 110, y - 8, 8, Math.PI / 2, -Math.PI, true); } ctx.stroke(); }
  }

  /* ---------- the game ---------- */
  function run(c, canvas, hud, onEnd){
    /* World tour (c.tour): level n plays in c.tour[(n - 1) % length]; without it the one world c.world is used.
       Every world here is drawn in code, so there are no pictures to preload. A tour allows a 6th level. */
    const TOUR = Array.isArray(c.tour) ? c.tour.filter((w) => K.THEMES[w]) : [];
    const F = K.fx(c), ctx = canvas.getContext("2d");
    const N = clamp(Math.round(c.levels || 3), 1, TOUR.length ? Math.max(5, Math.min(6, TOUR.length)) : 5), SECS = clamp(Math.round(c.seconds || 30), 15, 60);
    const S0 = clamp(Math.round(+c.startAt || 0), 0, N - 1);   /* c.startAt (0-based): begin on that level ("add another level" jumps straight to it) */
    const spdCfg = K.speedMult(c) * (F.calm ? .85 : 1);
    const worldAt = (n) => TOUR.length ? TOUR[(n - 1) % TOUR.length] : c.world;
    const cfgAt = (n) => TOUR.length ? Object.assign({}, c, { world:worldAt(n) }) : c;
    const worldTag = (n) => TOUR.length ? " · " + K.THEMES[worldAt(n)].name : "";
    const FADE = .45;   /* seconds for the decelerating crossfade between worlds */
    let cur = cfgAt(S0 + 1), th = K.theme(cur), extraLook = EXTRA[cur.world] || "comet", fade = null, off = null;   /* fade = { from, th, t }; off = scratch canvas, only while fading */
    const heroKind = HEROES[c.hero] ? c.hero : "rocket", main = c.obstacle === "rock" ? "rock" : "puff";
    const itemKind = c.item === "gem" ? "gem" : "star", lotsOfItems = !!(c.more || (c.extras && c.extras.items === true));
    const R0 = 34 * clamp(c.size || 1, .7, 1.4), DASH_CD = 1.6;
    const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const parts = K.particles(), pops = K.popups(), big = K.popups(), keys = K.keys(canvas);
    const st = { paused:false, level:1, levels:N, seconds:SECS, score:0, hearts:3, phase:"ready", levelTime:0, stars:[] };
    let W = 1, H = 1, s = 1, VW = 1000, VH = 625, dpr = 1, topPad = 60, ui = 1;
    /* The play field is 1000 units wide on a big screen; on a small phone box it is narrower (760), so things stay readable. */
    const box = K.fitCanvas(canvas, (w, h) => { W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); const base = clamp(W / dpr * 1.4, 760, 1000); s = Math.min(W / base, H / (base * .625)); VW = W / s; VH = H / s; topPad = Math.min(58 * dpr / s, VH * .18); ui = dpr * clamp((W / dpr) / 800, .72, 1.15); });
    const hero = { x:VW * .25, y:VH * .55, vx:0, vy:0, tx:VW * .25, ty:VH * .55, r:R0, inv:0, dashT:0, dashCd:0, dx:0, dy:0, wob:0, sq:0, face:1, ghosts:[] };
    let obs = [], items = [], powers = [], T = 0, sc = 0, shake = 0, alive = true, ended = false, raf = 0, last = performance.now();
    let L = 1, isFinal = N === 1, spd = spdCfg, waveT = 1, itemT = 1.5, powT = 7, firstWave = true, lastPat = "", lastSec = 0, hitsLevel = 0, phaseT = 0;
    let bossAt = 0, splitAt = 0, showerAt = 0, boss = null, bossDone = false, showerOn = false, showerT = 0;
    let shieldT = 0, slowT = 0, shrinkT = 0, magnetT = 0, combo = 0, comboT = 0, shown = 0, heartLost = 0, wantDash = false, ctrl = "mouse", hudA = "", hudB = "", nmPop = -1, nmSum = 0;
    Object.defineProperty(st, "debug", { get:() => ({ hero, obs, items, powers }) });   /* for the test bench only (not enumerable) */
    const timers = [], later = (ms, f) => timers.push(setTimeout(() => { if (alive) f(); }, ms));

    /* ----- input: mouse follows the pointer, a finger drags the hero (relative), keys steer; click/Space/double-tap = dash ----- */
    let lastTouch = null, lastTap = 0, tapX = 0, tapY = 0, dashBtn = null;
    const toV = (e) => { const r = canvas.getBoundingClientRect(); return { x:(e.clientX - r.left) * (W / r.width) / s, y:(e.clientY - r.top) * (H / r.height) / s }; };
    function touchUI(){
      if (dashBtn) return;
      dashBtn = document.createElement("button"); dashBtn.type = "button"; dashBtn.textContent = "Dash";
      dashBtn.style.cssText = "position:absolute;right:10px;bottom:10px;width:56px;height:56px;border-radius:14px;z-index:3;background:rgba(10,6,30,.55);border:2px solid " + th.neon + ";color:#fff;font:400 13px " + K.FONT + ";touch-action:none;cursor:pointer;transition:opacity .2s";
      dashBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); wantDash = true; });
      hud.root.appendChild(dashBtn);
    }
    function pdown(e){
      canvas.focus({ preventScroll:true }); const p = toV(e);
      if (e.pointerType === "mouse"){ ctrl = "mouse"; hero.tx = p.x; hero.ty = p.y; if (e.button === 0) wantDash = true; return; }
      ctrl = "touch"; touchUI(); lastTouch = p; hero.tx = hero.x; hero.ty = hero.y;
      const now = performance.now(); if (now - lastTap < 320 && Math.hypot(p.x - tapX, p.y - tapY) < 70) wantDash = true; lastTap = now; tapX = p.x; tapY = p.y;
      try { canvas.setPointerCapture(e.pointerId); } catch (err){}
    }
    function pmove(e){ const p = toV(e); if (e.pointerType === "mouse"){ ctrl = "mouse"; hero.tx = p.x; hero.ty = p.y; } else if (lastTouch){ hero.tx += (p.x - lastTouch.x) * 1.3; hero.ty += (p.y - lastTouch.y) * 1.3; lastTouch = p; } }
    function pup(e){ if (e.pointerType !== "mouse") lastTouch = null; }
    canvas.addEventListener("pointerdown", pdown); canvas.addEventListener("pointermove", pmove); canvas.addEventListener("pointerup", pup); canvas.addEventListener("pointercancel", pup);
    if (window.matchMedia && matchMedia("(pointer: coarse)").matches) touchUI();

    /* ----- score and combo ----- */
    const STEPS = [0, 3, 7, 12, 18];
    const mult = () => { let m = 1; for (let i = 1; i < STEPS.length; i++) if (combo >= STEPS[i]) m = i + 1; return m; };
    const add = (p) => { st.score += p; };
    function addCombo(x, y){ const before = mult(); combo++; comboT = 6; const m = mult(); if (m > before){ big.add(x, y - 60, "Combo x" + m + "!", "#FFE45C"); parts.burst(x, y, th.accent, 18); } }
    const popSize = () => Math.max(24, 15 * dpr / s);

    /* ----- obstacles ----- */
    function addOb(o){
      o.t = 0; o.delay = o.delay || 0; o.warn = o.delay || 1; o.rot = Math.random() * TAU; o.vr = o.vr != null ? o.vr : rnd(-1.4, 1.4); o.seed = Math.random() * 50;
      o.look = o.look || main; o.hit = o.hit || .78; o.vx = o.vx || 0; o.vy = o.vy || 0; if (o.look === "rock") o.verts = rockVerts();
      obs.push(o); return o;
    }
    function poof(o){ o.dead = true; parts.burst(o.x, o.y, o.look === "puff" ? "#C9C2F0" : o.look === "rock" ? "#CDBFD8" : th.neon, o.boss ? 40 : 10, o.boss ? 1.6 : .8); }
    const floorY = () => (cur.world === "hills" ? VH * .87 : cur.world === "treehouse" ? VH * .94 : VH - 8);
    const vy0 = () => rnd(topPad + 40, VH - 50);

    /* Attack patterns. Each spawns a group (with warning time) and returns how long the group takes. */
    const P = {
      stream(){ const n = 3 + L; for (let i = 0; i < n; i++) addOb({ x:VW + 44, y:vy0(), r:rnd(26, 38), mode:"lin", vx:-rnd(170, 235) * spd, vy:rnd(-18, 18), delay:.85 + i * rnd(.35, .6) }); return 2.7; },
      wall(){ const r = 30, step = r * 2.1, gap = clamp(262 - L * 20, 172, 262), top = topPad + 6, bot = VH - 6, gy = rnd(top + gap / 2 + 10, bot - gap / 2 - 10), v = -200 * spd;
        for (let y = top + r; y < bot; y += step) if (Math.abs(y - gy) > gap / 2) addOb({ x:VW + r + 12, y, r, mode:"lin", vx:v, delay:1.05, vr:.4 });
        if (L >= 4){ const gy2 = rnd(top + gap / 2, bot - gap / 2); for (let y = top + r; y < bot; y += step) if (Math.abs(y - gy2) > gap / 2) addOb({ x:VW + r + 12 + 360, y, r, mode:"lin", vx:v, delay:1.05, vr:.4 }); return 4.4; }
        return 3; },
      sweep(){ const r = 30, gap = clamp(300 - L * 18, 220, 300), fromTop = Math.random() < .6, gx = rnd(gap / 2 + 30, VW - gap / 2 - 30);
        for (let x = r; x < VW; x += r * 2.15) if (Math.abs(x - gx) > gap / 2) addOb({ x, y:fromTop ? -r - 12 : VH + r + 12, r, mode:"lin", vx:0, vy:(fromTop ? 1 : -1) * 150 * spd, delay:1.1, vr:.4 });
        return 3.6; },
      zigzag(){ const n = 5 + L, y0 = rnd(VH * .38, VH * .68), amp = 95 + L * 8; for (let i = 0; i < n; i++) addOb({ mode:"sine", bx:VW + 40, by:y0, x:VW + 40, y:y0, vx:-195 * spd, amp, w:2.5, ph:0, delay:.9 + i * .3, r:27 }); return 3.4; },
      homing(){ const n = L >= 4 ? 3 : 2; for (let i = 0; i < n; i++){ const e = Math.floor(rnd(0, L >= 4 ? 4 : 3)); const x = e === 0 ? VW + 40 : e === 3 ? -40 : rnd(VW * .3, VW * .9), y = e === 1 ? -40 : e === 2 ? VH + 40 : vy0(); addOb({ mode:"home", x, y, r:30, sp:(88 + L * 6) * spd, homeT:5.5, delay:1 + i * .5, vx:0, vy:0 }); } return 4.4; },
      ring(){ const n = 12, gapN = L >= 5 ? 2 : 3, g0 = Math.floor(rnd(0, n)), cx = hero.x, cy = hero.y, r0 = 300;
        for (let i = 0; i < n; i++){ if (((i - g0 + n) % n) < gapN) continue; const ang = i / n * TAU; addOb({ mode:"ring", cx, cy, ang, rad:r0, close:62 * spd, spin:.22, x:cx + Math.cos(ang) * r0, y:cy + Math.sin(ang) * r0, r:25, delay:1.2 }); }
        return 5; },
      cross(){ const lanes = 5, flip = Math.random() < .5; for (let i = 0; i < lanes; i++){ const left = (i % 2 === 0) !== flip, y = topPad + 40 + i * (VH - topPad - 80) / (lanes - 1); for (let k = 0; k < 2; k++) addOb({ x:left ? -40 - k * 150 : VW + 40 + k * 150, y, r:27, mode:"lin", vx:(left ? 1 : -1) * 190 * spd, delay:1 + (i % 2) * .35 }); } return 3.6; },
      extra(){
        const n0 = { comet:3 + L, drop:5 + L * 2, fish:3 + L, ball:2 + L, acorn:4 + L * 2, spinner:4 + L }[extraLook];
        for (let i = 0; i < n0; i++){
          const o = { look:extraLook, delay:.9 + i * .3, hit:.8 };
          if (extraLook === "comet") Object.assign(o, { x:rnd(VW * .45, VW + 120), y:-30, vx:-rnd(150, 210) * spd, vy:rnd(220, 280) * spd, r:19, mode:"lin", delay:.9 + i * .42 });
          else if (extraLook === "drop") Object.assign(o, { x:rnd(40, VW - 40), y:-30, vx:-20, vy:rnd(220, 290) * spd, r:17, mode:"lin", delay:.9 + i * .22 });
          else if (extraLook === "fish") Object.assign(o, { x:rnd(VW * .3, VW - 60), y:VH + 30, vx:-rnd(40, 90) * spd, vy:-rnd(540, 650) * Math.sqrt(spd), g:600 * spd, r:22, mode:"grav", delay:.9 + i * .5 });
          else if (extraLook === "ball") Object.assign(o, { x:VW + 30, y:rnd(VH * .3, VH * .55), vx:-rnd(170, 225) * spd, vy:0, g:700 * spd, bounce:.86, r:24, mode:"grav", delay:.9 + i * .6 });
          else if (extraLook === "acorn") Object.assign(o, { x:rnd(60, VW - 60), y:-30, vx:-rnd(20, 60), vy:rnd(60, 110), g:420 * spd, bounce:.45, maxB:1, r:18, mode:"grav", delay:.9 + i * .26 });
          else Object.assign(o, { mode:"sine", bx:VW + 40, by:vy0(), vx:-225 * spd, amp:80, w:3, ph:rnd(0, TAU), r:22, delay:.9 + i * .35 });
          if (o.mode === "sine"){ o.x = o.bx; o.y = o.by + Math.sin(o.ph) * o.amp; }
          addOb(o);
        }
        return 3.2;
      },
    };
    const NEWPAT = { 1:"stream", 2:"zigzag", 3:"ring", 4:"cross", 5:"homing" };
    function pool(){ const p = ["stream", "wall", "extra"]; if (L >= 2) p.push("zigzag", "sweep", "homing", "extra"); if (L >= 3) p.push("ring", "cross", "wall"); if (L >= 4) p.push("ring", "zigzag", "sweep"); return p; }
    function nextWave(){
      let name = firstWave ? NEWPAT[L] : ""; firstWave = false;
      if (!name){ const p = pool().filter((n) => n !== lastPat); name = p[Math.floor(Math.random() * p.length)]; }
      lastPat = name; const dur = P[name]();
      if (L >= 4 && Math.random() < .35) P[Math.random() < .5 ? "stream" : "extra"]();
      waveT = Math.max(1.6, dur * (1.05 - .07 * (L - 1)) * (1 - .22 * st.levelTime / SECS));
    }

    /* The finale on the last level: a giant that chases you, then splits into pieces. */
    function spawnBoss(){
      const r = 92 + 6 * Math.min(L, 4);
      boss = addOb({ boss:true, x:VW + r + 20, y:VH * .55, r, mode:"boss", sp:(80 + 8 * L) * spdCfg, vx:-260 * spdCfg, delay:1.6, vr:.7, hit:.72 });
      K.banner(hud.root, main === "rock" ? "Giant rock!" : "Giant storm puff!", "It splits soon. Keep moving!", 1900);
    }
    function splitBoss(){
      if (!boss || boss.dead) return; const n = L >= 3 ? 6 : 4, again = L >= 3;
      for (let i = 0; i < n; i++){ const a = i / n * TAU + rnd(-.2, .2); addOb({ x:boss.x, y:boss.y, r:36, mode:"lin", vx:Math.cos(a) * 185 * spdCfg, vy:Math.sin(a) * 185 * spdCfg, splitAt:again ? 1.1 : 0, safe:.35 }); }
      poof(boss); boss = null; bossDone = true; shake = .45; big.add(VW / 2, VH * .4, "Split!", th.neon);
    }
    function splitSmall(o){ o.dead = true; const a = Math.atan2(o.vy, o.vx), v = Math.hypot(o.vx, o.vy); for (const d of [-.5, .5]) addOb({ x:o.x, y:o.y, r:22, mode:"lin", vx:Math.cos(a + d) * v, vy:Math.sin(a + d) * v, safe:.25 }); parts.burst(o.x, o.y, "#E0DAFF", 8, .6); }

    function updObs(dt){
      const ts = (slowT > 0 ? .45 : 1) * clamp(VW / 1000, .8, 1), d = dt * ts;   /* a smaller field gets slightly slower hazards */
      for (const o of obs){
        if (o.delay > 0){ o.delay -= dt; continue; }
        o.t += d; o.rot += o.vr * d; if (o.safe > 0) o.safe -= dt;
        if (o.mode === "lin"){ o.x += o.vx * d; o.y += o.vy * d; }
        else if (o.mode === "sine"){ o.bx += o.vx * d; o.x = o.bx; o.y = o.by + Math.sin(o.t * o.w + o.ph) * o.amp; }
        else if (o.mode === "home"){
          if (o.t < o.homeT){ const dx = hero.x - o.x, dy = hero.y - o.y, m = Math.hypot(dx, dy) || 1; o.vx += (dx / m * o.sp - o.vx) * Math.min(1, d * 1.3); o.vy += (dy / m * o.sp - o.vy) * Math.min(1, d * 1.3); }
          else if (o.t < o.homeT + .1){ const m = Math.hypot(o.vx, o.vy) || 1; o.vx = o.vx / m * o.sp * 1.6; o.vy = o.vy / m * o.sp * 1.6; }
          o.x += o.vx * d; o.y += o.vy * d;
        }
        else if (o.mode === "ring"){ o.rad -= o.close * d; o.ang += o.spin * d; o.x = o.cx + Math.cos(o.ang) * o.rad; o.y = o.cy + Math.sin(o.ang) * o.rad; if (o.rad < -380) o.dead = true; }   /* passes through the middle: escape by the gap */
        else if (o.mode === "grav"){
          o.vy += o.g * d; o.x += o.vx * d; o.y += o.vy * d;
          if (o.bounce && o.vy > 0 && o.y > floorY() - o.r){ o.y = floorY() - o.r; o.vy *= -o.bounce; o.b = (o.b || 0) + 1; if (o.maxB && o.b >= o.maxB) o.bounce = 0; if (!o.vx || Math.abs(o.vx) < 30) o.vx = -120 * spd; }
        }
        else if (o.mode === "boss"){
          const dx = hero.x - o.x, dy = hero.y - o.y, m = Math.hypot(dx, dy) || 1;
          o.vx += (dx / m * o.sp - o.vx) * Math.min(1, d * 1.1); o.vy += (dy / m * o.sp - o.vy) * Math.min(1, d * 1.1);
          o.x += o.vx * d; o.y += o.vy * d; o.rot += o.vx * d * .004;
        }
        if (o.splitAt && o.t >= o.splitAt){ splitSmall(o); continue; }
        const on = o.x > -o.r && o.x < VW + o.r && o.y > -o.r && o.y < VH + o.r;
        if (on) o.entered = true; else if ((o.entered && o.mode !== "boss" && o.mode !== "home") || o.t > 16 || (o.mode === "home" && o.t > o.homeT + 1 && o.entered)) o.dead = true;
      }
      obs = obs.filter((o) => !o.dead);
    }

    /* Hits, near misses, pickups */
    function hitHero(o){
      o.touched = true;
      if (hero.inv > 0 || hero.dashT > 0 || st.phase !== "play") return;
      if (shieldT > 0){ shieldT = 0; hero.inv = 1; if (!o.boss) poof(o); big.add(hero.x, hero.y - 56, "Shield saved you!", PCOL.shield); parts.burst(hero.x, hero.y, PCOL.shield, 26); return; }
      st.hearts--; hitsLevel++; heartLost = 1; hero.inv = 1.8; hero.wob = .6; shake = .35; combo = 0;
      if (!o.boss) poof(o); parts.burst(hero.x, hero.y, th.neon2, 16, .9);
      big.add(hero.x, hero.y - 56, st.hearts > 0 ? "Oops!" : "So close!", "#FF9EC4");
      if (st.hearts <= 0){ st.phase = "over"; phaseT = 1.5; }
    }
    function checkHits(){
      const hr = hero.r * .5;
      for (const o of obs){
        if (o.delay > 0 || o.dead || o.safe > 0) continue;
        const gap = Math.hypot(o.x - hero.x, o.y - hero.y) - hr - o.r * o.hit;
        if (gap < 0){ hitHero(o); continue; }
        if (gap < 28 && !o.touched) o.near = true;
        else if (o.near && gap > 36 && !o.nm && !o.touched && st.phase === "play"){
          o.nm = true; const pts = 10 * mult(); add(pts); addCombo(hero.x, hero.y); nmSum += pts;
          if (T - nmPop > .45){ nmPop = T; pops.add(hero.x, hero.y - hero.r - 24, "Near miss +" + nmSum, "#7DFFEA"); nmSum = 0; }   /* several at once share one pop-up */
          parts.burst((o.x + hero.x) / 2, (o.y + hero.y) / 2, "#7DFFEA", 8, .6);
        }
        if (o.boss && gap > 150){ o.nm = false; o.near = false; o.touched = false; }
      }
    }
    function addItem(x, y, vx, vy, fall){ items.push({ x, y, vx, vy, fall, t:0, ph:rnd(0, TAU), r:18, grow:fall ? 1 : 0 }); }
    function spawnItems(){
      const k = Math.random(), y0 = rnd(topPad + 60, VH - 90), n = 4 + (lotsOfItems ? 2 : 0), v = -150 * spdCfg;
      if (k < .45) for (let i = 0; i < n; i++) addItem(VW + 30 + i * 52, clamp(y0 + Math.sin(i * .9) * 52, topPad + 24, VH - 30), v, 0);
      else if (k < .75){ const dir = Math.random() < .5 ? 1 : -1; for (let i = 0; i < n; i++) addItem(VW + 30 + i * 52, clamp(y0 + dir * (i - n / 2) * 38, topPad + 24, VH - 30), v, 0); }
      else { const x = rnd(VW * .4, VW * .85); for (let i = 0; i < 3 + (lotsOfItems ? 2 : 0); i++) addItem(x + rnd(-60, 60), clamp(y0 + rnd(-50, 50), topPad + 24, VH - 30), -55, 0); }
    }
    function updItems(dt){
      for (const it of items){
        it.t += dt; it.grow = Math.min(1, it.grow + dt * 3); it.x += it.vx * dt; if (it.fall) it.y += it.vy * dt;
        const dx = hero.x - it.x, dy = hero.y - it.y, m = Math.hypot(dx, dy);
        if (magnetT > 0 && m < 340){ it.x += dx / m * 720 * dt; it.y += dy / m * 720 * dt; }
        if (m < hero.r * .9 + it.r * .9 && st.phase !== "over"){
          it.dead = true; const pts = (showerOn ? 50 : 25) * mult(); add(pts); addCombo(hero.x, hero.y); hero.sq = .18;
          pops.add(it.x, it.y - 16, "+" + pts, itemKind === "gem" ? "#9FDBFF" : "#FFE45C"); parts.burst(it.x, it.y, itemKind === "gem" ? "#7CC8FF" : "#FFD23F", 14);
        }
        if (it.x < -40 || it.y > VH + 40) it.dead = true;
      }
      items = items.filter((i) => !i.dead);
    }
    function spawnPower(){
      const kinds = ["shield", "slow", "shrink", "magnet"].filter((k) => !powers.some((p) => p.kind === k) && !({ shield:shieldT, slow:slowT, shrink:shrinkT, magnet:magnetT })[k]);
      if (!kinds.length) return; powers.push({ kind:kinds[Math.floor(Math.random() * kinds.length)], x:VW + 40, y:rnd(topPad + 70, VH - 90), ph:rnd(0, TAU) });
    }
    function updPowers(dt){
      for (const p of powers){
        p.x -= 105 * dt;
        if (Math.hypot(hero.x - p.x, hero.y - p.y) < hero.r + 30 && st.phase !== "over"){
          p.dead = true; const k = p.kind;
          if (k === "shield") shieldT = PTIME.shield; else if (k === "slow") slowT = PTIME.slow; else if (k === "shrink") shrinkT = PTIME.shrink; else magnetT = PTIME.magnet;
          big.add(hero.x, hero.y - 60, PNAME[k], PCOL[k]); parts.burst(p.x, p.y, PCOL[k], 22); add(15);
        }
        if (p.x < -50) p.dead = true;
      }
      powers = powers.filter((p) => !p.dead);
    }

    /* ----- hero movement and dash ----- */
    function keyDir(){ return [keys.ax ? keys.ax : (keys.r ? 1 : 0) - (keys.l ? 1 : 0), keys.ay ? keys.ay : (keys.d ? 1 : 0) - (keys.u ? 1 : 0)]; }   /* a controller's stick: how far it is pushed */
    function tryDash(){
      if (hero.dashCd > 0 || hero.dashT > 0 || st.phase === "over" || ended) return;
      const [kx, ky] = keyDir(); let dx = 1, dy = 0, len = 240, tdist = Math.hypot(hero.tx - hero.x, hero.ty - hero.y);
      if (kx || ky){ dx = kx; dy = ky; }
      else if (ctrl === "mouse" && tdist > 40){ dx = hero.tx - hero.x; dy = hero.ty - hero.y; len = Math.min(len, tdist); }
      else if (Math.hypot(hero.vx, hero.vy) > 40){ dx = hero.vx; dy = hero.vy; }
      else dx = hero.face >= 0 ? 1 : -1;
      const m = Math.hypot(dx, dy) || 1, DS = 1200; hero.dx = dx / m * DS; hero.dy = dy / m * DS; hero.dashT = Math.max(.08, len / DS); hero.dashCd = DASH_CD;
      parts.burst(hero.x, hero.y, th.neon, 12, .7);
    }
    function updHero(dt){
      const [kx, ky] = keyDir(); if (kx || ky) ctrl = "keys";
      hero.r += ((shrinkT > 0 ? R0 * .6 : R0) - hero.r) * Math.min(1, dt * 8);
      if (hero.dashT > 0){
        hero.dashT -= dt; hero.x += hero.dx * dt; hero.y += hero.dy * dt; hero.vx = hero.dx * .5; hero.vy = hero.dy * .5;
        hero.ghosts.push({ x:hero.x, y:hero.y, a:.5 }); if (hero.dashT <= 0 && ctrl !== "mouse"){ hero.tx = hero.x; hero.ty = hero.y; }
      } else if (ctrl === "keys"){
        const m = Math.hypot(kx, ky) || 1, k = Math.min(1, dt * 10); hero.vx += (kx / m * 560 - hero.vx) * k; hero.vy += (ky / m * 560 - hero.vy) * k;
        hero.x += hero.vx * dt; hero.y += hero.vy * dt; hero.tx = hero.x; hero.ty = hero.y;
      } else {
        let vx = (hero.tx - hero.x) * 11, vy = (hero.ty - hero.y) * 11; const sp = Math.hypot(vx, vy), mx = 1000; if (sp > mx){ vx *= mx / sp; vy *= mx / sp; }
        const k = Math.min(1, dt * 14); hero.vx += (vx - hero.vx) * k; hero.vy += (vy - hero.vy) * k; hero.x += hero.vx * dt; hero.y += hero.vy * dt;
      }
      if (F.wind && st.phase === "play") hero.x -= 22 * dt;
      const r = hero.r, minY = topPad + r * .6;
      hero.x = clamp(hero.x, r, VW - r); hero.y = clamp(hero.y, minY, VH - r * .8);
      hero.tx = clamp(hero.tx, r, VW - r); hero.ty = clamp(hero.ty, minY, VH - r * .8);
      if (hero.vx > 140) hero.face += (1 - hero.face) * Math.min(1, dt * 9); else if (hero.vx < -140) hero.face += (-1 - hero.face) * Math.min(1, dt * 9);
      hero.ghosts.forEach((g) => { g.a -= dt * 2.5; }); hero.ghosts = hero.ghosts.filter((g) => g.a > 0);
      if (F.magic && Math.random() < .7) parts.trail(hero.x - hero.face * r * .7, hero.y + rnd(-6, 6), Math.random() < .5 ? th.neon2 : th.accent);
    }

    /* ----- levels ----- */
    const OBN = main === "rock" ? "space rocks" : "storm puffs";
    const SUB = { 1:"Fly around the " + OBN + "!", 2:"New: zig-zags and curious " + (main === "rock" ? "rocks" : "puffs") + "!", 3:"New: rings that close in!", 4:"New: traffic from both sides!", 5:"Everything, a bit faster!" };
    function setupLevel(n){
      L = st.level = n; st.levelTime = 0; hitsLevel = 0; waveT = 1.1; itemT = 1.4; powT = n === 1 ? 6 : rnd(5, 8); firstWave = true; lastSec = 0;
      isFinal = n >= N; spd = spdCfg * (1 + .1 * (n - 1)); boss = null; bossDone = false; showerOn = false;
      bossAt = SECS * .35; splitAt = bossAt + 1.6 + Math.min(7, SECS * .25); showerAt = SECS - Math.min(6, SECS * .2);
    }
    const subFor = (n) => (n >= N ? (N > 1 ? "Final level! Something big is coming." : SUB[1] + " Something big is coming.") : SUB[Math.min(5, n)]);
    /** On tour: switch to level n's world (colors, extras, floor) and fade the old one out. */
    function switchWorld(n){
      const w = worldAt(n); if (w === cur.world) return;
      fade = { from:cur, th, t:0 }; cur = cfgAt(n); th = K.theme(cur); extraLook = EXTRA[cur.world] || "comet";
      if (dashBtn) dashBtn.style.borderColor = th.neon;
    }
    function director(dt){
      st.levelTime += dt; const lt = st.levelTime;
      if (isFinal){
        if (!boss && !bossDone && lt >= bossAt) spawnBoss();
        if (boss && lt >= splitAt) splitBoss();
        if (!showerOn && lt >= showerAt){ showerOn = true; showerT = 0; K.banner(hud.root, itemKind === "gem" ? "Gem shower!" : "Star shower!", "Grab them all for double points!", 1600); }
      }
      const quiet = isFinal && ((lt >= bossAt - 2 && lt < splitAt + 2.5) || lt >= showerAt - 1.5);
      if (!quiet){ waveT -= dt; if (waveT <= 0) nextWave(); }
      if (!showerOn){ itemT -= dt; if (itemT <= 0){ spawnItems(); itemT = (lotsOfItems ? 1.9 : 2.7) + rnd(0, .8); } }
      else { showerT -= dt; if (showerT <= 0){ showerT = .09; addItem(rnd(30, VW - 30), -20, rnd(-30, 30), rnd(150, 230), true); } }
      powT -= dt; if (powT <= 0){ spawnPower(); powT = rnd(10, 13.5); }
      if (Math.floor(lt) > lastSec){ lastSec = Math.floor(lt); add(5 * mult()); }
      if (lt >= SECS) clearLevel();
    }
    function clearLevel(){
      const stars = hitsLevel === 0 ? 3 : hitsLevel === 1 ? 2 : 1, bonus = 100 * L + 50 * st.hearts + (hitsLevel === 0 ? 150 : 0);
      st.stars.push(stars); add(bonus); obs.forEach(poof); obs = []; boss = null; showerOn = false;
      const line = "★".repeat(stars) + "☆".repeat(3 - stars) + "  +" + bonus + " bonus";
      if (hitsLevel === 0) big.add(hero.x, hero.y - 64, "Perfect!", "#FFE45C");
      for (let i = 0; i < 6; i++) parts.burst(rnd(VW * .2, VW * .8), rnd(VH * .25, VH * .7), [th.accent, th.neon, th.neon2][i % 3], 16, 1.2);
      if (L >= N){ st.phase = "won"; phaseT = 2.6; K.banner(hud.root, N > 1 ? "You made it!" : "Level clear!", line, 2200); }
      else { st.phase = "clear"; phaseT = 2.3; K.banner(hud.root, "Level " + L + " clear!", line, 1900); }
    }
    function finish(won){
      if (ended) return; ended = true; st.phase = "done";
      const b = K.best("dodge", st.score), nb = b.isNew ? " New best!" : "", total = st.stars.reduce((a, x) => a + x, 0);
      const played = N - S0, which = N === 1 ? "the level" : !S0 ? "all " + N + " levels" : played === 1 ? "level " + N : "levels " + (S0 + 1) + " to " + N;   /* only the levels actually played */
      const text = won ? "You survived " + which + " with " + st.score + " points and " + total + " of " + (played * 3) + " stars!" + nb
                       : "So close! You made it to level " + L + " with " + st.score + " points." + nb;
      onEnd({ won, text, level:L - 1 });
    }
    function phaseStep(dt){
      if (st.phase === "play") return director(dt);
      if (st.phase === "ready" || st.phase === "done") return;
      phaseT -= dt;
      if (st.phase === "clear" && phaseT <= FADE + .05) switchWorld(L + 1);   /* as the "Level N clear!" banner fades out */
      if (phaseT > 0) return;
      if (st.phase === "clear"){ setupLevel(L + 1); st.phase = "intro"; phaseT = 1.5; K.banner(hud.root, "Level " + L + worldTag(L), subFor(L), 1600); }
      else if (st.phase === "intro") st.phase = "play";
      else if (st.phase === "won") finish(true);
      else if (st.phase === "over") finish(false);
    }

    /* ----- one simulation step ----- */
    function update(dt){
      T += dt; if (fade){ fade.t += dt; if (fade.t >= FADE){ fade = null; off = null; } }
      const ts = slowT > 0 ? .45 : 1; sc += 120 * dt * ts * spdCfg * (1 + .12 * (L - 1));
      hero.inv = Math.max(0, hero.inv - dt); hero.wob = Math.max(0, hero.wob - dt); hero.sq = Math.max(0, hero.sq - dt * 1.2); shake = Math.max(0, shake - dt);
      const cdBefore = hero.dashCd; hero.dashCd = Math.max(0, hero.dashCd - dt); if (cdBefore > 0 && hero.dashCd === 0) parts.burst(hero.x, hero.y, th.neon, 8, .4);
      shieldT = Math.max(0, shieldT - dt); slowT = Math.max(0, slowT - dt); shrinkT = Math.max(0, shrinkT - dt); magnetT = Math.max(0, magnetT - dt); heartLost = Math.max(0, heartLost - dt * 1.5);
      if (combo > 0){ comboT -= dt; if (comboT <= 0) combo = 0; }
      if (keys.take("act")) wantDash = true; if (wantDash){ wantDash = false; tryDash(); }
      if (st.phase !== "over" && st.phase !== "done") updHero(dt);
      phaseStep(dt);
      updObs(dt); if (st.phase === "play") checkHits(); updItems(dt); updPowers(dt);
      parts.update(dt); pops.update(dt); big.update(dt);
      shown += (st.score - shown) * Math.min(1, dt * 7); if (Math.abs(st.score - shown) < 1) shown = st.score;
      if (dashBtn){ const o = hero.dashCd > 0 ? ".45" : "1"; if (dashBtn.style.opacity !== o) dashBtn.style.opacity = o; }
    }
    function hudUpdate(){
      const a = "Level " + L + "/" + N + " · " + Math.round(shown) + " pts", b = K.clock(st.phase === "play" || st.phase === "won" ? SECS - st.levelTime : SECS);
      if (a !== hudA || b !== hudB){ hudA = a; hudB = b; K.hudSet(hud, a, b); }
    }

    /* ----- drawing ----- */
    function drawHero(){
      const R = hero.r, ox = hero.wob > 0 ? Math.sin(T * 38) * hero.wob * (reduce ? 4 : 9) : 0, bob = Math.sin(T * 3) * R * .06;
      hero.ghosts.forEach((g) => { ctx.globalAlpha = g.a * .5; glowDot(ctx, g.x, g.y, R * 1.1, th.neon, .7); }); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(hero.x + ox, hero.y + bob);
      glowDot(ctx, 0, 0, R * 1.9, th.neon, F.glow ? .5 : .26);
      if (hero.dashCd > 0){ ctx.lineCap = "round"; ctx.strokeStyle = A(th.neon, .2); ctx.lineWidth = 4; circle(ctx, 0, 0, R * 1.45); ctx.stroke(); ctx.strokeStyle = th.neon; ctx.beginPath(); ctx.arc(0, 0, R * 1.45, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - hero.dashCd / DASH_CD)); ctx.stroke(); }
      if (shieldT > 0){ const fade = shieldT < 2 ? .55 + .45 * Math.sin(T * 6) : 1; ctx.globalAlpha = fade; const g = ctx.createRadialGradient(0, 0, R * .6, 0, 0, R * 1.3); g.addColorStop(0, A(PCOL.shield, 0)); g.addColorStop(1, A(PCOL.shield, .35)); ctx.fillStyle = g; circle(ctx, 0, 0, R * 1.3); ctx.fill(); ctx.strokeStyle = PCOL.shield; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); ctx.arc(0, 0, R * 1.1, 1.1 * Math.PI + T, 1.4 * Math.PI + T); ctx.stroke(); ctx.globalAlpha = 1; }
      const tilt = clamp(hero.vy * .0007, -.42, .42) * (heroKind === "robot" || heroKind === "explorer" ? .5 : 1) * Math.sign(hero.face || 1);
      ctx.rotate(tilt); ctx.scale(hero.face * (1 + hero.sq), 1 - hero.sq);
      if (hero.inv > 0 && st.phase !== "won") ctx.globalAlpha = .45 + .55 * (.5 + .5 * Math.cos(hero.inv * 12));
      ctx.shadowColor = th.neon; ctx.shadowBlur = (F.glow ? 18 : 8) * dpr;
      HEROES[heroKind](ctx, R, { t:T, thrust:clamp(Math.hypot(hero.vx, hero.vy) / 900, 0, 1) });
      ctx.restore();
    }
    function drawWarnings(){
      const sz = Math.max(22, 13 * dpr / s);
      for (const o of obs){
        if (o.delay <= 0) continue;
        const grow = clamp(1 - o.delay / o.warn + .3, 0, 1);
        if (o.x > 0 && o.x < VW && o.y > topPad && o.y < VH){ ctx.save(); ctx.globalAlpha = .22 + .12 * Math.sin(T * 6); drawOb(ctx, o, th, T, hero.x, hero.y); ctx.restore(); continue; }
        let ang; if (o.mode === "ring") ang = Math.atan2(o.cy - o.y, o.cx - o.x); else if (o.mode === "home" || o.mode === "boss") ang = Math.atan2(hero.y - o.y, hero.x - o.x); else if (o.vx || o.vy) ang = Math.atan2(o.vy, o.vx); else ang = Math.atan2(VH / 2 - o.y, VW / 2 - o.x);
        const m = sz * (o.boss ? 1.6 : 1) * .9;
        drawArrow(ctx, clamp(o.x, m, VW - m), clamp(o.y, topPad + m, VH - m), ang, sz * (o.boss ? 1.8 : 1), T, grow);
      }
    }
    function drawUI(){
      const UW = W / ui, UH = H / ui;
      for (let i = 0; i < 3; i++){
        const x = 24 + i * 34, y = UH - 26, full = i < st.hearts, justLost = i === st.hearts && heartLost > 0;
        ctx.save(); ctx.translate(x, y); if (justLost){ const k = 1 + heartLost * .3; ctx.scale(k, k); }
        heartPath(ctx, 0, 0, 12); ctx.fillStyle = full ? "#FF5C7A" : justLost ? A("#FF5C7A", heartLost) : "rgba(255,255,255,.14)"; ctx.fill(); ink(ctx, 2.5); ctx.stroke();
        if (full){ ctx.fillStyle = "rgba(255,255,255,.6)"; circle(ctx, -5, -4, 3); ctx.fill(); }
        ctx.restore();
      }
      let px = 24 + 3 * 34 + 10;
      [["shield", shieldT], ["slow", slowT], ["shrink", shrinkT], ["magnet", magnetT]].forEach(([k, v]) => {
        if (v <= 0) return; const y = UH - 26;
        ctx.fillStyle = "rgba(10,6,30,.6)"; circle(ctx, px, y, 15); ctx.fill();
        ctx.strokeStyle = PCOL[k]; ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(px, y, 15, -Math.PI / 2, -Math.PI / 2 + TAU * v / PTIME[k]); ctx.stroke();
        ctx.save(); ctx.translate(px, y); drawPowerIcon(ctx, k, 15); ctx.restore(); px += 38;
      });
      if (combo > 0){
        const m = mult(), lo = STEPS[m - 1], hi = STEPS[m], f = hi ? (combo - lo) / (hi - lo) : 1, cx = UW / 2, y = UH - 24, a = Math.min(1, comboT / 1.5);
        ctx.save(); ctx.globalAlpha = .4 + .6 * a; ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.font = "22px " + K.FONT;
        ctx.lineWidth = 5; ctx.strokeStyle = "rgba(10,6,30,.85)"; ctx.strokeText("x" + m, cx - 50, y); ctx.fillStyle = m >= 4 ? th.neon2 : m >= 2 ? "#FFE45C" : "#FFFFFF"; ctx.fillText("x" + m, cx - 50, y);
        ctx.fillStyle = "rgba(10,6,30,.65)"; rr(ctx, cx - 42, y - 7, 110, 14, 7); ctx.fill();
        ctx.fillStyle = m >= 4 ? th.neon2 : th.accent; rr(ctx, cx - 40, y - 5, Math.max(10, 106 * f), 10, 5); ctx.fill();
        ctx.textAlign = "left"; ctx.font = "700 11px 'Plus Jakarta Sans',sans-serif"; ctx.fillStyle = "#FFFFFF"; ctx.fillText("Combo", cx - 40, y - 16); ctx.restore();
      }
      if (st.phase === "play" || st.phase === "intro"){ ctx.fillStyle = "rgba(10,6,30,.45)"; ctx.fillRect(0, UH - 4, UW, 4); ctx.fillStyle = isFinal ? th.neon2 : th.neon; ctx.fillRect(0, UH - 4, UW * clamp(st.levelTime / SECS, 0, 1), 4); }
    }
    function draw(){
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      K.paintSky(ctx, W, H, cur, T * 1000);
      let sx = 0, sy = 0; if (shake > 0 && !reduce){ const m = shake * 14 * dpr; sx = rnd(-m, m); sy = rnd(-m, m); }
      ctx.setTransform(s, 0, 0, s, sx, sy);
      drawBack(ctx, cur, th, VW, VH, sc, T, F);
      if (L > 1){ ctx.fillStyle = A(th.fog, Math.min(.2, .05 * (L - 1))); ctx.fillRect(0, 0, VW, VH); }
      const fa = fade ? 1 - easeOut(fade.t / FADE) : 0;
      if (fade){   /* the old world, drawn live on a scratch canvas, laid over the new one and fading out */
        if (!off) off = document.createElement("canvas");
        if (off.width !== W || off.height !== H){ off.width = W; off.height = H; }
        const o = off.getContext("2d"); o.setTransform(1, 0, 0, 1, 0, 0); o.globalAlpha = 1; K.paintSky(o, W, H, fade.from, T * 1000);
        o.setTransform(s, 0, 0, s, 0, 0); drawBack(o, fade.from, fade.th, VW, VH, sc, T, F);
        if (L > 1){ o.fillStyle = A(fade.th.fog, Math.min(.2, .05 * (L - 1))); o.fillRect(0, 0, VW, VH); }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = fa; ctx.drawImage(off, 0, 0); ctx.restore();
      }
      if (F.calm){ ctx.fillStyle = "rgba(255,255,255,.06)"; ctx.fillRect(0, 0, VW, VH); }
      if (slowT > 0){ ctx.fillStyle = A(PCOL.slow, .1 * Math.min(1, slowT)); ctx.fillRect(0, 0, VW, VH); }
      items.forEach((it) => drawItem(ctx, itemKind, it.x, it.y + (it.fall ? 0 : Math.sin(it.t * 3 + it.ph) * 7), it.r * it.grow, T, it.ph));
      powers.forEach((p) => drawPower(ctx, p, T));
      obs.forEach((o) => { if (o.delay <= 0) drawOb(ctx, o, th, T, hero.x, hero.y); });
      parts.draw(ctx, 1);
      if (st.phase !== "done" || !ended) drawHero();
      if (fade){ ctx.globalAlpha = 1 - fa; drawFront(ctx, cur, th, VW, VH, sc, T, F); ctx.globalAlpha = fa; drawFront(ctx, fade.from, fade.th, VW, VH, sc, T, F); ctx.globalAlpha = 1; }
      else drawFront(ctx, cur, th, VW, VH, sc, T, F);
      drawWarnings();
      pops.draw(ctx, popSize()); big.draw(ctx, popSize() * 1.45);
      ctx.setTransform(ui, 0, 0, ui, 0, 0); drawUI();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; K.finish(ctx, W, H);
    }
    function frame(now){
      if (!alive) return; raf = requestAnimationFrame(frame);
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      if (!st.paused) update(dt);
      draw(); hudUpdate();
    }

    /* ----- start: level banner, then "Ready? Go!" ----- */
    setupLevel(S0 + 1);   /* levels are 1-based here */
    K.banner(hud.root, "Level " + L + worldTag(L), subFor(L), 1300);
    later(1400, () => K.countdown(hud.root, () => { if (alive && st.phase === "ready") st.phase = "play"; }));
    hudUpdate(); raf = requestAnimationFrame(frame);

    return {
      st,
      stop(){
        alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); keys.dispose(); box.dispose(); fade = null; off = null;
        canvas.removeEventListener("pointerdown", pdown); canvas.removeEventListener("pointermove", pmove); canvas.removeEventListener("pointerup", pup); canvas.removeEventListener("pointercancel", pup);
        if (dashBtn){ dashBtn.remove(); dashBtn = null; }
      },
      pause(p){ st.paused = !!p; last = performance.now(); },
    };
  }

  /* ---------- a still picture for the gallery and result cards ---------- */
  function snapshot(canvas, c){
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round((r.width || 320) * d); canvas.height = Math.round((r.height || 200) * d);
    const ctx = canvas.getContext("2d"), W = canvas.width, H = canvas.height, s = Math.min(W / 1000, H / 625), VW = W / s, VH = H / s, th = K.theme(c), F = K.fx(c), t = 2.2;
    const main = c.obstacle === "rock" ? "rock" : "puff", hx = VW * .3, hy = VH * .55;
    K.paintSky(ctx, W, H, c, t * 1000); ctx.setTransform(s, 0, 0, s, 0, 0);
    drawBack(ctx, c, th, VW, VH, 260, t, F);
    for (let i = 0; i < 5; i++) drawItem(ctx, c.item === "gem" ? "gem" : "star", VW * .5 + i * 52, VH * .3 + Math.sin(i * .9) * 40, 18, t, i);
    drawPower(ctx, { kind:"shield", x:VW * .62, y:VH * .78, ph:0 }, t);
    const ob = (o) => drawOb(ctx, Object.assign({ look:main, rot:.6, seed:1, t:1, vx:-200, vy:0, verts:[.9, .84, 1, .88, .96, .82, .98, .86, .94, .9] }, o), th, t, hx, hy);
    for (let y = 60; y < VH; y += 64) if (Math.abs(y - VH * .55) > 120) ob({ x:VW * .84, y, r:30 });
    ob({ x:VW * .5, y:VH * .7, r:36 }); ob({ x:VW * .44, y:VH * .2, r:24, look:EXTRA[c.world] || "comet", vx:-160, vy:240 });
    glowDot(ctx, hx, hy, 64, th.neon, .3);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(-.12); ctx.shadowColor = th.neon; ctx.shadowBlur = 8 * d;
    (HEROES[c.hero] || HEROES.rocket)(ctx, 34 * clamp(c.size || 1, .7, 1.4), { t, thrust:.6 }); ctx.restore();
    drawFront(ctx, c, th, VW, VH, 260, t, F);
    drawArrow(ctx, VW - 26, VH * .25, Math.PI, 24, 0, 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0); K.finish(ctx, W, H);
  }

  /* c.big is a no-op: dodge is one fixed screen, so there is no bigger area to give it. */
  AGM.games.dodge = { run, snapshot, supports:{ startAt:true, big:false } };
})();

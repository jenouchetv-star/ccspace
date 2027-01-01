/* AI Game Maker: the shared arcade kit (draft).
   Every game file registers itself as AGM.games.<type> = { run(c, canvas, hud, onEnd), snapshot(canvas, c) }
   and uses these helpers so all games share one arcade look: neon colors per world, a chunky
   scoreboard, "Ready? Go!", level banners, sparkles and "+10" pop-ups. No sounds (house rule). */
(function(){
  "use strict";
  const AGM = window.AGM = window.AGM || {};
  AGM.games = AGM.games || {};

  const FONT = "'Bungee','Plus Jakarta Sans',system-ui,sans-serif";

  /* One arcade palette per world. sky = top/bottom of the background, ground = floors/platforms,
     wall = walls/blocks, neon/neon2 = glow and outline colors, prop = what decorates the world. */
  const THEMES = {
    space:     { name:"Space",           sky:["#0B0630", "#2A0E5C"], ground:"#2E2470", wall:"#5B3FD9", neon:"#5CF2FF", neon2:"#FF5CD6", accent:"#FFD23F", fog:"#1A0B45", prop:"planets and stars" },
    sky:       { name:"Cotton Sky",      sky:["#2E7BEA", "#9ED8FF"], ground:"#FFFFFF", wall:"#7FB2FF", neon:"#FFFFFF", neon2:"#FFE25C", accent:"#FF7AB6", fog:"#BFE6FF", prop:"puffy clouds" },
    river:     { name:"Ribbon River",    sky:["#0E4D6E", "#3FB8AF"], ground:"#1E8C86", wall:"#59D3C5", neon:"#7DFFEA", neon2:"#FF9EC4", accent:"#FFD23F", fog:"#0F5E66", prop:"water and ribbons" },
    hills:     { name:"Rainbow Hills",   sky:["#4B2A86", "#FF8FB1"], ground:"#7BD15C", wall:"#B48CFF", neon:"#FFE45C", neon2:"#5CF2FF", accent:"#FF6B6B", fog:"#6A3A92", prop:"rainbow hills" },
    treehouse: { name:"Treehouse",       sky:["#0F3B2A", "#3E9B5A"], ground:"#8A5A34", wall:"#C98A4B", neon:"#B6FF5C", neon2:"#FFD23F", accent:"#FF8A3D", fog:"#173F2C", prop:"trees and planks" },
    pinwheel:  { name:"Pinwheel Fields", sky:["#1E5AA8", "#8FE3C9"], ground:"#5CC46B", wall:"#FF9F43", neon:"#FFF35C", neon2:"#FF5C8A", accent:"#5CF2FF", fog:"#2C6E8F", prop:"pinwheels and flowers" },
  };
  /** The theme for a game config. A plain (vague) idea gets the same world, toned down to soft grays. */
  function theme(c){
    const t = Object.assign({}, THEMES[c && c.world] || THEMES.space);
    if (c && c.plain){
      const gray = (hex, k) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, l = .3 * r + .59 * g + .11 * b, m = (x) => Math.round(l + (x - l) * (k || .3)); return "#" + ((1 << 24) + (m(r) << 16) + (m(g) << 8) + m(b)).toString(16).slice(1); };
      ["ground", "wall", "neon", "neon2", "accent", "fog"].forEach((k) => { t[k] = gray(t[k]); });
      t.sky = t.sky.map((x) => gray(x));
    }
    return t;
  }
  const SPEED = { slow:.72, medium:1, fast:1.38 };
  const speedMult = (c) => SPEED[(c && c.speed) || "medium"] || 1;
  const fx = (c) => { const e = (c && c.effects) || []; return { glow:e.includes("glow"), wind:e.includes("wind"), starry:e.includes("starry"), magic:e.includes("magic"), calm:e.includes("calm") }; };

  /** Keeps a canvas at its on-screen size times the pixel ratio. Returns { W, H, dispose }. */
  function fitCanvas(canvas, onResize){
    const box = { W:1, H:1, dispose(){ removeEventListener("resize", fit); } };
    function fit(){ const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); box.W = canvas.width = Math.max(1, Math.round(r.width * d)); box.H = canvas.height = Math.max(1, Math.round(r.height * d)); if (onResize) onResize(box.W, box.H); }
    fit(); addEventListener("resize", fit); return box;
  }

  /** Arrows / WASD / Space / Enter. keys.l .r .u .d .act .enter
      The keyboard drives the game whenever the child isn't typing in a text box, so tapping an on-screen
      button (Jump, Pause) or clicking the page never "turns off" the keys. Only the game on screen listens. */
  /* BEGIN padInto */
  /** One frame of a game controller (CCSPad's state) into a keys object: the directions it holds, the bottom button
      as the action key, the left button as Enter, and how far the stick and triggers are pushed (ax, ay, lt, rt).
      held remembers what the controller itself set, so letting go never lets go of a key the keyboard holds. */
  function padInto(k, s, held){
    const set = (m, on) => {
      if (on){ if (!k[m]){ k.pressed[m] = true; k[m] = true; held[m] = true; } }   /* a key the keyboard already holds stays the keyboard's */
      else if (held[m]){ k[m] = false; held[m] = false; }
    };
    const live = !!(s && s.connected);
    ["l", "r", "u", "d"].forEach((m) => set(m, live && !!s.arrows[m]));
    set("act", live && s.down(0));
    set("enter", live && s.down(2));
    k.ax = live ? s.x : 0; k.ay = live ? s.y : 0;
    k.lt = live ? s.lt : 0; k.rt = live ? s.rt : 0;
  }
  /* END padInto */

  /* BEGIN padGate */
  /* A press that started the game or worked a menu (pause card, end card) stays the menu's: the game takes the
     controller only once everything held then is let go. g = { wait }; true means feed this frame to the game. */
  function padGate(g, s){
    if (!s || !s.connected){ g.wait = false; return true; }
    if (s.menu){ g.wait = true; return false; }   /* a menu has the controller this frame */
    if (g.wait){
      const a = s.arrows || {};
      if ((s.buttons || []).some(Boolean) || a.l || a.r || a.u || a.d) return false;
      g.wait = false;
    }
    return true;
  }
  /* END padGate */

  function keys(canvas){
    const k = { l:false, r:false, u:false, d:false, act:false, enter:false, ax:0, ay:0, lt:0, rt:0, pressed:{} };
    const map = { ArrowLeft:"l", a:"l", A:"l", ArrowRight:"r", d:"r", D:"r", ArrowUp:"u", w:"u", W:"u", ArrowDown:"d", s:"d", S:"d", " ":"act", Enter:"enter" };
    const typing = () => { const a = document.activeElement; return !!a && (a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable || (a.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset)$/i.test(a.type))); };
    const live = () => canvas.isConnected && canvas.getClientRects().length > 0;
    const dn = (e) => {
      const m = map[e.key]; if (!m || e.ctrlKey || e.metaKey || e.altKey || typing() || !live()) return;
      const a = document.activeElement, inBox = !!(a && canvas.parentElement && canvas.parentElement.contains(a));
      if ((m === "act" || m === "enter") && a && a !== canvas && a.tagName === "BUTTON" && !inBox) return;   /* Space/Enter on a page button still presses that button */
      if (!k[m]) k.pressed[m] = true; k[m] = true; e.preventDefault();
      if (a && a !== canvas && a.tagName === "BUTTON" && inBox) canvas.focus({ preventScroll:true });   /* after tapping a game button, focus goes back to the game */
    };
    const up = (e) => { const m = map[e.key]; if (m) k[m] = false; };
    const blur = () => { k.l = k.r = k.u = k.d = k.act = k.enter = false; };   /* no stuck keys when the window loses focus */
    const refocus = () => canvas.focus({ preventScroll:true });
    addEventListener("keydown", dn); addEventListener("keyup", up); addEventListener("blur", blur);
    canvas.addEventListener("pointerdown", refocus);
    canvas.tabIndex = 0; canvas.focus({ preventScroll:true });
    /** true once per key press */
    k.take = (m) => { const v = !!k.pressed[m]; k.pressed[m] = false; return v; };
    /* a game controller, when the page loaded games/pad-kit.js (the AI Game Lab doesn't, so it is unchanged) */
    const padHeld = {}, gate = { wait: true };   /* the press that started this game is not its first move */
    const offPad = window.CCSPad && window.CCSPad.onFrame ? window.CCSPad.onFrame((s) => { if (live() && !typing() && padGate(gate, s)) padInto(k, s, padHeld); else padInto(k, { connected:false }, padHeld); }) : null;
    k.dispose = () => { removeEventListener("keydown", dn); removeEventListener("keyup", up); removeEventListener("blur", blur); canvas.removeEventListener("pointerdown", refocus); if (offPad) offPad(); };
    return k;
  }

  /** Sparkle bursts (2D canvas). burst(x, y, color, n) in canvas pixels. */
  function particles(){
    let list = [];
    return {
      burst(x, y, color, n, power){ n = n || 14; power = power || 1; for (let i = 0; i < n; i++){ const a = Math.random() * Math.PI * 2, s = (60 + Math.random() * 160) * power; list.push({ x, y, vx:Math.cos(a) * s, vy:Math.sin(a) * s, life:1, r:2 + Math.random() * 3, color }); } },
      trail(x, y, color){ list.push({ x, y, vx:(Math.random() - .5) * 20, vy:(Math.random() - .5) * 20, life:.8, r:2.5, color }); },
      update(dt){ list.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .92; p.vy *= .92; p.life -= dt * 1.6; }); list = list.filter((p) => p.life > 0); },
      draw(ctx, scale){ scale = scale || 1; ctx.save(); ctx.globalCompositeOperation = "lighter"; list.forEach((p) => { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * scale * (0.5 + p.life * .5), 0, 7); ctx.fill(); }); ctx.restore(); },
      clear(){ list = []; },
    };
  }

  /** Floating "+10" style pop-ups (2D canvas). */
  function popups(){
    let list = [];
    return {
      add(x, y, text, color){ list.push({ x, y, text, color:color || "#FFE45C", life:1 }); },
      update(dt){ list.forEach((p) => { p.y -= 40 * dt * p.life; p.life -= dt * 1.1; }); list = list.filter((p) => p.life > 0); },
      draw(ctx, size){ ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle"; list.forEach((p) => { ctx.globalAlpha = Math.min(1, p.life * 1.6); ctx.font = Math.round(size || 22) + "px " + FONT; ctx.lineWidth = (size || 22) * .22; ctx.strokeStyle = "rgba(10,6,30,.85)"; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); }); ctx.restore(); },
    };
  }

  /* DOM overlays inside the game box: big arcade words that ease in and fade out (never bounce, never flash). */
  function layer(root){
    let el = root.querySelector(".agm-layer");
    if (!el){ el = document.createElement("div"); el.className = "agm-layer"; root.appendChild(el); }
    return el;
  }
  /** Shows a big banner ("Level 2", "Finish!") for ms milliseconds. sub = a smaller line under it. */
  function banner(root, text, sub, ms){
    const el = layer(root), b = document.createElement("div");
    b.className = "agm-banner"; b.innerHTML = '<b></b>' + (sub ? "<span></span>" : "");
    b.querySelector("b").textContent = text; if (sub) b.querySelector("span").textContent = sub;
    el.appendChild(b);
    requestAnimationFrame(() => b.classList.add("on"));
    setTimeout(() => { b.classList.remove("on"); b.classList.add("off"); setTimeout(() => b.remove(), 400); }, ms || 1300);
  }
  /** "Ready?" then "Go!". Calls onGo when play should start (about 1.3 s). */
  function countdown(root, onGo){
    banner(root, "Ready?", null, 700);
    setTimeout(() => { banner(root, "Go!", null, 600); onGo && onGo(); }, 750);
  }
  /** Best score per game type on this device. Returns { best, isNew }. */
  function best(type, value, lowerIsBetter){
    const key = "agm-best-" + type; let b = null;
    try { b = JSON.parse(localStorage.getItem(key)); } catch(e){}
    const better = b == null || (lowerIsBetter ? value < b : value > b);
    if (value != null && better){ try { localStorage.setItem(key, JSON.stringify(value)); } catch(e){} return { best:value, isNew:b != null }; }
    return { best:b, isNew:false };
  }
  /** Writes the two HUD tags (score line and time/level line). */
  function hudSet(hud, score, time){ if (hud.score && score != null) hud.score.textContent = score; if (hud.time && time != null) hud.time.textContent = time; }
  /** Tells a screen reader a short result when a level ends, through the page's polite status line (hud.say), when the
      page gives one. Never called per frame. */
  function say(hud, text){ try { if (hud && typeof hud.say === "function" && text) hud.say(String(text)); } catch (e) { /* the game goes on */ } }
  const clock = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  /** Paints the arcade background for 2D games: the world's sky gradient, a soft neon horizon glow,
      and twinkles for "starry". Games draw their own world props on top. */
  function paintSky(ctx, W, H, c, t){
    const th = theme(c), g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rg = ctx.createRadialGradient(W * .5, H * 1.05, 0, W * .5, H * 1.05, Math.max(W, H) * .7);
    rg.addColorStop(0, hexA(th.neon2, .28)); rg.addColorStop(1, hexA(th.neon2, 0)); ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    const f = fx(c);
    if (c.world === "space" || f.starry){ let x = 7; const r = () => (x = (x * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 80; i++){ const tw = .5 + .5 * Math.sin((t || 0) / 600 + i * 1.3); ctx.fillStyle = "rgba(255,255,255," + (.25 + .6 * tw) + ")"; ctx.beginPath(); ctx.arc(r() * W, r() * H * .8, (r() * 1.4 + .5) * Math.min(W, H) / 400, 0, 7); ctx.fill(); } }
  }
  /** Subtle arcade screen finish over a 2D frame: scanlines and a vignette. */
  function finish(ctx, W, H){
    ctx.save();
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,10,.38)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = .06; ctx.fillStyle = "#000"; const step = Math.max(3, Math.round(H / 220)); for (let y = 0; y < H; y += step * 2) ctx.fillRect(0, y, W, step);
    ctx.restore();
  }
  /** Neon stroke helper: draws path() twice, a wide soft glow then a crisp line. */
  function neon(ctx, path, color, width){
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.shadowColor = color; ctx.shadowBlur = width * 3; ctx.strokeStyle = color; ctx.lineWidth = width; path(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(1, width * .35); path(); ctx.stroke();
    ctx.restore();
  }
  function hexA(hex, a){ const n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }

  /* three.js helpers (THREE is the site's r128 global). One shared offscreen renderer for snapshots,
     so gallery cards don't each open a WebGL context (browsers allow only a few). */
  let snapR = null;
  function snapRenderer(w, h){
    if (!window.THREE) return null;
    if (!snapR){
      snapR = new THREE.WebGLRenderer({ antialias:true, preserveDrawingBuffer:true });
      /* on three.js 0.160 (Kart Rally's ?look=new) keep r128's color output and light scale; r128 has neither setting */
      if ("outputColorSpace" in snapR){ snapR.outputColorSpace = THREE.LinearSRGBColorSpace; snapR.useLegacyLights = true; }
    }
    snapR.setPixelRatio(1); snapR.setSize(w, h, false); return snapR;
  }
  /** Renders scene+camera once and copies it onto a 2D snapshot canvas. */
  function snap3D(canvas, scene, camera){
    const r = canvas.getBoundingClientRect(), w = Math.round((r.width || 320) * Math.min(2, devicePixelRatio || 1)), h = Math.round((r.height || 200) * Math.min(2, devicePixelRatio || 1));
    canvas.width = w; canvas.height = h;
    const R = snapRenderer(w, h); if (!R) return;
    camera.aspect = w / h; camera.updateProjectionMatrix && camera.updateProjectionMatrix();
    R.render(scene, camera); canvas.getContext("2d").drawImage(R.domElement, 0, 0, w, h);
  }
  const col = (hex) => window.THREE ? new THREE.Color(hex) : null;

  AGM.kit = { FONT, THEMES, theme, speedMult, fx, fitCanvas, keys, padInto, padGate, particles, popups, banner, countdown, best, hudSet, say, clock, paintSky, finish, neon, hexA, snap3D, snapRenderer, col };

  /* the overlay styles, added once */
  if (!document.getElementById("agm-kit-css")){
    const s = document.createElement("style"); s.id = "agm-kit-css";
    s.textContent = ".agm-layer{position:absolute;inset:0;pointer-events:none;display:grid;place-items:center;z-index:3}"
      + ".agm-banner{grid-area:1/1;text-align:center;opacity:0;transform:scale(.92);transition:opacity .35s cubic-bezier(.2,.7,.2,1),transform .45s cubic-bezier(.2,.7,.2,1)}"
      + ".agm-banner.on{opacity:1;transform:none}.agm-banner.off{opacity:0;transform:scale(1.04)}"
      + ".agm-banner b{display:block;font:400 clamp(28px,7vw,64px)/1 " + FONT + ";color:#FFE45C;-webkit-text-stroke:2px #1A0B45;text-shadow:0 0 18px rgba(255,228,92,.7),0 4px 0 #1A0B45}"
      + ".agm-banner span{display:inline-block;margin-top:8px;padding:5px 14px;border-radius:999px;background:rgba(10,6,30,.7);color:#fff;font:700 15px/1.2 'Plus Jakarta Sans',sans-serif}"
      + "@media (prefers-reduced-motion: reduce){.agm-banner{transition:opacity .2s}.agm-banner,.agm-banner.off{transform:none}}";
    document.head.appendChild(s);
  }
})();

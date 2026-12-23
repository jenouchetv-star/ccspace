/* Game controllers for Chike's Creative Space (owner, 2026-12-22: beta testers asked to play with a PC game controller,
   the way they play on PS5 or Switch). One shared add-on, loaded by each game that supports a controller and by the
   site for a game page's start buttons. Mouse, touch and keyboard keep working; the controller is added, never in
   their place. Any controller the browser gives the "standard" layout works: Xbox, PlayStation, Switch Pro, Logitech.
   window.CCSPad:
     onFrame(fn)  every animation frame, fn(state) with the first player's controller (see padState)
     nav({ active, items, first, back, start })  a menu the controller can move through: the d-pad or stick moves a
                  visible highlight between items() (starting on first(), else the first item), the bottom button
                  presses it, the right button is back, Start is start.
   No sounds of its own (house rule). */
(function(){
  "use strict";
  if (window.CCSPad && window.CCSPad.__loop) return;   /* loaded twice: keep the first */

  /* BEGIN pad helpers */
  const PAD = { DEAD: 0.25, ARROW: 0.4, REPEAT: 0.2 };
  /* the standard layout's buttons, by where they sit (names on the buttons differ by brand) */
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  /** A stick axis with the resting wobble taken out: 0 inside the dead zone, then 0..1 from its edge to a full push. */
  function padAxis(v){
    v = +v || 0;
    const a = Math.abs(v);
    if (a < PAD.DEAD) return 0;
    return Math.sign(v) * Math.min(1, (a - PAD.DEAD) / (1 - PAD.DEAD));
  }
  const clamp1 = (v) => Math.max(-1, Math.min(1, v));
  const pressed = (gp, i) => !!(gp && gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
  /** The left stick and the d-pad as one direction: x to the right, y down, each -1..1. */
  function padVector(gp){
    return {
      x: clamp1(padAxis(gp.axes[0]) + (pressed(gp, BTN.RIGHT) ? 1 : 0) - (pressed(gp, BTN.LEFT) ? 1 : 0)),
      y: clamp1(padAxis(gp.axes[1]) + (pressed(gp, BTN.DOWN) ? 1 : 0) - (pressed(gp, BTN.UP) ? 1 : 0)),
    };
  }
  /** Which arrows a direction holds down (a diagonal holds two). */
  function padArrows(v){
    return { l: v.x < -PAD.ARROW, r: v.x > PAD.ARROW, u: v.y < -PAD.ARROW, d: v.y > PAD.ARROW };
  }
  /** The box nearest boxes[from] in the direction (dx, dy), or -1 at the edge. A box in the same row (or column)
      wins over a closer one off to the side. */
  function padNearest(boxes, from, dx, dy){
    const a = boxes[from], ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = -1, score = Infinity;
    boxes.forEach((r, i) => {
      if (i === from) return;
      const vx = r.left + r.width / 2 - ax, vy = r.top + r.height / 2 - ay;
      const along = vx * dx + vy * dy;
      if (along <= 4) return;
      const inLine = dx ? r.top < a.top + a.height && r.top + r.height > a.top : r.left < a.left + a.width && r.left + r.width > a.left;
      const s = (inLine ? 0 : 1e6) + along + Math.abs(vx * dy - vy * dx) * 2.4;
      if (s < score){ score = s; best = i; }
    });
    return best;
  }
  /** Controller indexes in player order: the first one to press a button is player one, the next player two.
      An unplugged controller leaves its place; the others keep their order. */
  function padSlots(slots, pads){
    const live = Array.from(pads || []).filter((g) => g && g.connected);
    const has = (i) => live.some((g) => g.index === i);
    const out = (slots || []).filter(has);
    live.forEach((g) => {
      if (out.indexOf(g.index) < 0 && g.buttons && g.buttons.some((b) => b && b.pressed)) out.push(g.index);
    });
    return out;
  }
  /** One frame of one controller for a game: where it points, what is held, and what was just pressed
      (prev = the pressed list from the frame before). No controller: everything still. */
  function padState(gp, prev){
    prev = prev || [];
    if (!gp) return { connected: false, x: 0, y: 0, rx: 0, ry: 0, lt: 0, rt: 0, arrows: { l: false, r: false, u: false, d: false },
      down: () => false, hit: () => false, buttons: [] };
    const v = padVector(gp), buttons = gp.buttons.map((b) => !!(b && b.pressed));
    const val = (i) => (gp.buttons[i] ? +gp.buttons[i].value || (gp.buttons[i].pressed ? 1 : 0) : 0);
    return {
      connected: true, x: v.x, y: v.y, rx: padAxis(gp.axes[2]), ry: padAxis(gp.axes[3]), lt: val(BTN.LT), rt: val(BTN.RT),
      arrows: padArrows(v), buttons,
      down: (i) => !!buttons[i],
      hit: (i) => !!buttons[i] && !prev[i],
    };
  }
  /* END pad helpers */

  const api = window.CCSPad = { PAD, BTN, padAxis, padVector, padArrows, padNearest, padSlots, padState, __loop: true };
  const subs = [], navs = [];
  let slots = [], prev = [], woke = false, navT = 0, navHeld = false, last = 0;

  api.onFrame = (fn) => { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
  api.nav = (n) => { navs.push(n); return () => { const i = navs.indexOf(n); if (i >= 0) navs.splice(i, 1); }; };

  /* the highlight shows only for the controller; a real tap or click hides it again */
  function style(){
    if (document.getElementById("ccsPadStyle") || !document.head) return;
    const s = document.createElement("style"); s.id = "ccsPadStyle";
    s.textContent = "body.ccs-pad .ccs-pad-at{outline:4px solid #F5C33B!important;outline-offset:3px}"
      + ".ccs-pad-note{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483000;background:#1E2226;color:#FAF4E6;"
      + "font:700 14px/1.2 'Plus Jakarta Sans',system-ui,sans-serif;padding:10px 18px;border-radius:999px;opacity:0;transition:opacity .35s ease-out;pointer-events:none}"
      + ".ccs-pad-note.on{opacity:1}";
    document.head.appendChild(s);
  }
  function note(text){
    if (!document.body) return;
    style();
    const n = document.createElement("div"); n.className = "ccs-pad-note"; n.setAttribute("role", "status"); n.textContent = text;
    document.body.appendChild(n);
    requestAnimationFrame(() => n.classList.add("on"));
    setTimeout(() => { n.classList.remove("on"); setTimeout(() => n.remove(), 400); }, 2200);
  }
  addEventListener("gamepadconnected", () => note("Controller connected"));
  addEventListener("pointerdown", (e) => { if (e.isTrusted && document.body){ document.body.classList.remove("ccs-pad"); mark(null); } }, true);
  function wake(){
    style();
    if (document.body) document.body.classList.add("ccs-pad");
    if (woke) return;
    woke = true;
    window.dispatchEvent(new Event("pointerdown"));   /* the sound kits wait for a first press */
  }

  /* the highlighted item carries .ccs-pad-at (focus alone is not enough: a page without keyboard focus never shows
     :focus), and also gets focus, so Enter and screen readers follow it */
  function mark(el){
    document.querySelectorAll(".ccs-pad-at").forEach((x) => { if (x !== el) x.classList.remove("ccs-pad-at"); });
    if (el){ el.classList.add("ccs-pad-at"); el.focus({ preventScroll: true }); }
  }
  function visible(el){ return !!el && !el.disabled && el.getClientRects().length > 0; }
  function runNav(n, s, dt){
    const list = (n.items() || []).filter(visible);
    const cur = document.querySelector(".ccs-pad-at");
    const at = list.indexOf(cur && list.indexOf(cur) >= 0 ? cur : document.activeElement);
    const any = s.buttons.some(Boolean) || Math.abs(s.x) > PAD.ARROW || Math.abs(s.y) > PAD.ARROW;
    if (at < 0){
      if (any && list[0] && (s.hit(BTN.A) || s.hit(BTN.UP) || s.hit(BTN.DOWN) || s.hit(BTN.LEFT) || s.hit(BTN.RIGHT) || !navHeld)){ const f = n.first && n.first(); mark(list.indexOf(f) >= 0 ? f : list[0]); navHeld = true; navT = PAD.REPEAT; }
      else if (!any) navHeld = false;
      if (s.hit(BTN.B) && n.back) n.back();
      if (s.hit(BTN.START) && n.start) n.start();
      return;
    }
    const mag = Math.max(Math.abs(s.x), Math.abs(s.y));
    if (mag > PAD.ARROW){
      navT -= dt;
      if (!navHeld || navT <= 0){
        const dx = Math.abs(s.x) >= Math.abs(s.y) ? Math.sign(s.x) : 0, dy = dx ? 0 : Math.sign(s.y);
        const j = padNearest(list.map((el) => el.getBoundingClientRect()), at, dx, dy);
        if (j >= 0) mark(list[j]);
        navT = navHeld ? PAD.REPEAT : PAD.REPEAT * 2;
        navHeld = true;
      }
    } else { navHeld = false; navT = 0; }
    if (list[at] !== cur) mark(list[at]);
    if (s.hit(BTN.A)) list[at].click();
    if (s.hit(BTN.B) && n.back) n.back();
    if (s.hit(BTN.START) && n.start) n.start();
  }

  function frame(now){
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    let pads = [];
    try { pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch (e) { pads = []; }
    slots = padSlots(slots, pads);
    const live = pads.filter((g) => g && g.connected);
    const gp = (slots.length ? live.find((g) => g.index === slots[0]) : live[0]) || null;
    const s = padState(gp, prev);
    prev = s.buttons;
    if (gp && (s.buttons.some(Boolean) || Math.abs(s.x) > PAD.ARROW || Math.abs(s.y) > PAD.ARROW)) wake();
    if (gp){ const n = navs.find((x) => { try { return x.active(); } catch (e) { return false; } }); if (n){ runNav(n, s, dt); s.menu = true; } }
    subs.slice().forEach((fn) => { try { fn(s); } catch (e) { /* one game's mistake never stops the others */ } });
  }
  requestAnimationFrame(frame);
})();

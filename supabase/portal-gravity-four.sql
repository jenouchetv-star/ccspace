-- Chike's Creative Space - add the members-only game "Chike's Gravity 4"
--
-- Run in the Supabase SQL Editor AFTER supabase/newsletter-portal.sql (it needs the portal_game_files
-- table). Safe to run again: it refreshes the game's code and never overwrites an entry you have edited.
--
-- It does two things:
--   1. stores the game's code in portal_game_files (admin-only; nobody can open it as a page), and
--   2. adds a DRAFT entry in the Newsletter portal for you to review: add a cover picture, then Publish.
--
-- The game's source is supabase/private-games/chikes-gravity-four.html. That folder is not part of the
-- deployed site (see .assetsignore), so the game has no public address. Regenerate this file after
-- changing the game by pasting the new file between the $g4code$ markers

insert into portal_game_files (id, data)
values ('gravity-four', jsonb_build_object('html', $g4code$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Chike's Gravity 4</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;700;800&display=swap">
<style>
/* Chike's Creative Space brand tokens (same values as the site and the other games) */
:root{
  --ink:#1E2226; --paper:#FAF4E6; --card:#FFFBF3; --slate:#1B2A32;
  --sun:#F5B921; --cyan:#17B3CE; --blue:#1273B0; --plum:#7A4A86; --green:#2FB551; --mut:#5B6670; --bad:#BC3229;
  --hard:4px 4px 0 #1E2226;
}
*{box-sizing:border-box}
html,body{height:100%;margin:0;overflow:hidden}
body{
  font-family:'Plus Jakarta Sans','Segoe UI',Helvetica,Arial,sans-serif;font-weight:500;color:var(--ink);
  -webkit-font-smoothing:antialiased;-webkit-user-select:none;user-select:none;
  background-color:var(--paper);
  background-image:radial-gradient(circle at center,rgba(30,52,62,.09) 1px,transparent 1.2px),linear-gradient(180deg,#E2EDEF 0%,#EEF4F3 28%,#FAF4E6 68%,#FDF8EC 100%);
  background-size:7px 7px,100% 100%;
}
[hidden]{display:none!important}
h1,h2,h3,p{margin:0}
h1,h2,h3{font-weight:800;letter-spacing:-.028em;line-height:1.08}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

#gl{position:fixed;inset:0}
#gl canvas{display:block;width:100%;height:100%;touch-action:none;outline:none}
#gl canvas:focus-visible{outline:3px solid var(--ink);outline-offset:-6px;box-shadow:inset 0 0 0 9px var(--sun)}

/* ---- cards and buttons: the site's ink outline and hard shadow ---- */
.card{background:var(--card);border:3px solid var(--ink);border-radius:18px;box-shadow:var(--hard)}
button{font:inherit;font-weight:800;color:var(--ink);background:var(--card);border:3px solid var(--ink);border-radius:999px;
  box-shadow:var(--hard);min-height:46px;padding:8px 20px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;
  transition:transform .13s cubic-bezier(.2,.9,.3,1.4),box-shadow .13s}
button:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--ink)}
button:active{transform:translate(2px,2px);box-shadow:1px 1px 0 var(--ink)}
button:disabled{opacity:.5;cursor:not-allowed;transform:none;box-shadow:var(--hard)}
button.sun{background:var(--sun)} button.cy{background:var(--cyan)}
button.blue{background:var(--blue);color:#fff}
button.sq{width:46px;padding:0;border-radius:14px}
:focus-visible{outline:3px solid var(--ink)!important;outline-offset:2px;box-shadow:0 0 0 6px var(--sun)!important}
/* moving through the menus with a game controller: the same ring the keyboard gets */
body.pad-nav button:focus,body.pad-nav input:focus{outline:3px solid var(--ink)!important;outline-offset:2px;box-shadow:0 0 0 6px var(--sun)!important}
.ico{width:1.3em;height:1.3em;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;flex:none}

/* ---- heads-up display ---- */
.hud{position:fixed;left:0;right:0;display:flex;gap:10px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;
  padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 0 max(12px,env(safe-area-inset-left));pointer-events:none;z-index:2}
.hud>*{pointer-events:auto}
.hud.bot{top:auto;bottom:0;align-items:flex-end;padding:0 max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.brand{display:flex;align-items:center;gap:10px;padding:6px 16px 6px 8px}
.badge{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:var(--sun);border:3px solid var(--ink);font-weight:800;font-size:.95rem}
.brand b{font-size:clamp(.95rem,2.4vw,1.2rem);letter-spacing:-.02em;font-weight:800}
.brand small{display:block;color:var(--mut);font-weight:700;font-size:.74rem;margin-top:1px}
.turn{display:flex;align-items:center;gap:10px;padding:7px 16px 7px 9px;font-weight:800}
.dot{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;border:3px solid var(--ink);font-weight:800;font-size:.85rem;flex:none}
.dot.p1{background:var(--cyan)} .dot.p2{background:var(--sun)}
.msg{flex-basis:100%;display:flex;justify-content:center;pointer-events:none}
.msg p{pointer-events:auto;background:var(--ink);color:#fff;border-radius:999px;padding:5px 16px;font-weight:700;font-size:.9rem;max-width:min(560px,92vw);text-align:center}
.msg p.bad{background:var(--bad)}
/* the end-of-round result sits in the top bar, above the board, so the board and its green line stay in view */
.msg .result{pointer-events:auto;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px 16px;padding:10px 16px 10px 12px;max-width:min(640px,100%)}
.result .big{width:48px;height:48px;margin:0;font-size:1.4rem}
.result .txt{text-align:left}
.result h2{font-size:clamp(1.3rem,4.4vw,1.75rem)}
.result .sub{color:var(--mut);font-weight:600;font-size:.85rem;margin-top:2px}
.result .acts{display:flex;gap:10px}
.result .acts button{min-height:42px;padding:6px 18px}
.score{display:flex;align-items:center;gap:14px;padding:8px 18px}
.score .side{display:flex;align-items:center;gap:9px}
.score .who{font-size:.72rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);line-height:1.1}
.score .n{font-size:1.5rem;font-weight:800;line-height:1}
.score .vs{font-weight:800;color:var(--mut)}
.pad{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
.pad .drop{min-width:150px}
/* the Sound on/off button (the sound kit below) is a square like its neighbours; these set the kit's own plain look aside */
.pad button.ccs-sound-btn{min-height:46px;padding:0;box-shadow:var(--hard);opacity:1}
.pad button.ccs-sound-btn:hover{box-shadow:6px 6px 0 var(--ink)}
.pad button.ccs-sound-btn:active{box-shadow:1px 1px 0 var(--ink)}
.pad button.ccs-sound-btn[aria-pressed=false]{color:var(--mut)}
.pad button.ccs-sound-btn svg{width:1.3em;height:1.3em}

/* ---- menus ---- */
.scrim{position:fixed;inset:0;z-index:5;display:grid;place-items:center;padding:16px;background:rgba(30,34,38,.34);
  -webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);overflow:auto}
.sheet{width:min(460px,100%);padding:clamp(18px,4vh,28px);text-align:center;position:relative}
.sheet h2{font-size:clamp(1.55rem,5vw,2rem);margin-bottom:12px}
.sheet .lede{color:var(--mut);font-weight:600;margin-bottom:26px}
.chip{display:inline-block;background:var(--plum);color:#fff;border:3px solid var(--ink);border-radius:999px;padding:1px 14px;font-size:.88rem;font-weight:800;box-shadow:2px 2px 0 var(--ink);margin-bottom:16px}
.mode{display:flex;align-items:center;gap:14px;width:100%;text-align:left;border-radius:18px;padding:12px 16px;margin-bottom:18px}
.mode .ico{width:1.7em;height:1.7em}
.mode .face{flex:none;display:block;width:52px;height:52px}
.mode .face img{display:block;width:100%;height:100%}
.mode b{display:block;font-size:1.05rem}
.mode span{display:block;font-weight:600;font-size:.84rem;color:var(--mut)}
#mAi{background:var(--blue);color:#fff}
#mAi span{color:#fff}
.levels{display:flex;gap:8px;justify-content:center;margin:0 0 26px}
.levels button{min-height:38px;padding:4px 16px;font-size:.88rem;box-shadow:2px 2px 0 var(--ink)}
.levels button[aria-pressed="true"]{background:var(--sun)}
.field{background:#fff;border:3px solid var(--ink);border-radius:12px;font:inherit;font-weight:800;color:var(--ink);text-align:center;letter-spacing:.04em;
  font-size:1.05rem;min-height:50px;width:100%;padding:6px 4px;-webkit-user-select:text;user-select:text}
.field::placeholder{letter-spacing:.05em;font-weight:600;color:#8a949c;font-size:1rem}
.box{background:#fff;border:3px solid var(--ink);border-radius:16px;padding:14px;text-align:left;margin-bottom:12px}
.box label{display:block;font-size:.74rem;letter-spacing:.06em;text-transform:uppercase;font-weight:800;margin-bottom:8px}
.row{display:flex;gap:10px}
.code{font-size:clamp(1.5rem,7vw,2.6rem);font-weight:800;letter-spacing:.1em;white-space:nowrap;padding:10px 0 10px .1em;background:#fff;border:3px solid var(--ink);border-radius:16px;margin:8px 0 14px;-webkit-user-select:all;user-select:all}
.err{color:var(--bad);font-weight:800;font-size:.9rem;min-height:1.3em;margin:0 0 10px}
.back{position:absolute;top:14px;left:14px;min-height:40px;padding:4px 12px;font-size:.85rem}
.big{display:grid;place-items:center;width:78px;height:78px;border-radius:50%;margin:0 auto 12px;border:3px solid var(--ink);font-size:2.2rem;font-weight:800;box-shadow:var(--hard)}
.stack>button{width:100%;margin-bottom:12px}
.stack>button:last-child{margin-bottom:0}
.dots::after{content:"";animation:dots 1.4s steps(4,end) infinite}
@keyframes dots{0%{content:""}25%{content:"."}50%{content:".."}75%{content:"..."}}
#nogl{position:fixed;inset:0;z-index:6;display:grid;place-items:center;padding:20px}

@media (max-width:560px){
  .brand small{display:none}
  .pad .drop{min-width:0}
  .score{gap:10px;padding:6px 12px}
  .hud.bot{flex-direction:column;align-items:stretch}
  .pad{justify-content:center}
  .score{justify-content:center}
}
@media (max-height:520px){ .brand small{display:none} .sheet{padding:14px} .mode{padding:8px 12px;margin-bottom:8px} }
@media (prefers-reduced-motion:reduce){ button{transition:none} .dots::after{animation:none;content:"..."} }
</style>
<script>
/* ============================================================
   A COPY of the site's shared sound kit, games/game-sound.js.
   This page is not served as a file: the portal shows it from the
   database in a sealed frame (srcdoc), where a script tag pointing
   at the kit would not load, so the kit's code is copied in here.
   Keep it in step with games/game-sound.js.
   One difference: a sealed frame cannot keep settings, so this copy
   does not save the on/off choice. Sound starts on, and the button
   turns it off for this visit. The volume level (the volume button
   beside the sound button) is kept by the site page instead: the
   frame asks for it and hands it back with postMessage (ccsSave),
   under the same name every game uses, "volume".

   CCSSound.play("good");                 // a named sound (see SOUNDS)
   CCSSound.play("tick", { pitch: 1.5 }); // optional pitch (1 = normal) and volume (1 = normal)
   el.appendChild(CCSSound.button());     // the standard on/off button
   Browsers only allow sound after the player's first click, tap or
   key press; the kit waits for that.
   ============================================================ */
(function(){
  "use strict";
  /* off until the family chooses sound: the site sets window.CCS_SOUND in this sealed code (owner, 2026-12-20) */
  var on = window.CCS_SOUND === "on";
  var ctx = null, master = null, unlocked = false;
  var lastAt = {};                       /* name -> time it last played, so fast repeats stay gentle */
  var buttons = [];
  var sfxBus = null, VOL = { music: 1, sfx: 1 }, saveT = null, mixers = [], panel = null, panelFor = null;

  function audio(){
    if (!ctx){
      var A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      ctx = new A();
      /* one master volume and a limiter, so sounds that pile up never clip */
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 8;
      master = ctx.createGain(); master.gain.value = 0.5;
      master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = VOL.sfx; sfxBus.connect(master);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function unlock(){ unlocked = true; if (on) audio(); }
  ["pointerdown", "keydown", "touchstart"].forEach(function(t){ window.addEventListener(t, unlock, { capture: true, passive: true }); });

  /* a single note: frequency, start (s from now), length (s), wave, volume, optional slide to another frequency */
  function tone(f, start, dur, type, vol, slideTo){
    var c = audio(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + start;
    o.type = type || "sine";
    o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.03);
  }
  /* a short burst of noise (pops, whooshes, thuds) */
  function noise(start, dur, vol, freq, type){
    var c = audio(); if (!c) return;
    var len = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + start;
    f.type = type || "highpass"; f.frequency.value = freq || 900; g.gain.value = vol || 0.3;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t);
  }
  var notes = function(list, gap, len, type, vol, p){ list.forEach(function(f, i){ tone(f * p, i * gap, len, type, vol); }); };

  /* the sound set: short, bright and friendly. p = pitch multiplier, v = volume multiplier */
  var SOUNDS = {
    click:  function(p, v){ tone(1200 * p, 0, 0.04, "square", 0.05 * v); },
    tick:   function(p, v){ tone(1800 * p, 0, 0.03, "triangle", 0.06 * v); },
    pop:    function(p, v){ noise(0, 0.08, 0.35 * v); tone(700 * p, 0, 0.12, "triangle", 0.13 * v, 180 * p); },
    flip:   function(p, v){ noise(0, 0.06, 0.18 * v, 2200); tone(520 * p, 0, 0.06, "triangle", 0.06 * v, 760 * p); },
    place:  function(p, v){ tone(330 * p, 0, 0.09, "triangle", 0.14 * v); noise(0, 0.05, 0.12 * v, 400, "lowpass"); },
    thud:   function(p, v){ tone(140 * p, 0, 0.16, "sine", 0.22 * v, 70 * p); noise(0, 0.07, 0.15 * v, 300, "lowpass"); },
    bounce: function(p, v){ tone(300 * p, 0, 0.14, "sine", 0.14 * v, 620 * p); },
    whoosh: function(p, v){ noise(0, 0.28, 0.22 * v, 700, "bandpass"); },
    laser:  function(p, v){ tone(1400 * p, 0, 0.16, "square", 0.05 * v, 300 * p); },
    boom:   function(p, v){ noise(0, 0.45, 0.4 * v, 500, "lowpass"); tone(90 * p, 0, 0.4, "sine", 0.22 * v, 40 * p); },
    coin:   function(p, v){ tone(988 * p, 0, 0.08, "square", 0.07 * v); tone(1319 * p, 0.07, 0.22, "square", 0.07 * v); },
    good:   function(p, v){ notes([784, 988, 1319], 0.08, 0.16, "triangle", 0.15 * v, p); },
    match:  function(p, v){ notes([659, 880, 1109, 1319], 0.06, 0.16, "triangle", 0.13 * v, p); },
    bad:    function(p, v){ tone(240 * p, 0, 0.24, "sine", 0.14 * v, 150 * p); },
    level:  function(p, v){ notes([523, 659, 784, 1047, 1319], 0.07, 0.18, "square", 0.06 * v, p); },
    win:    function(p, v){ notes([523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.22, "triangle", 0.15 * v, p); },
    lose:   function(p, v){ notes([392, 349, 311, 262], 0.18, 0.3, "sine", 0.13 * v, p); },
    start:  function(p, v){ notes([440, 660, 880], 0.09, 0.14, "square", 0.06 * v, p); }
  };
  /* the least time between two plays of the same sound, so a burst (pegs, bounces, ticks) never turns into a buzz */
  var GAP = { tick: 35, click: 30, bounce: 45, place: 40, flip: 40, thud: 50, laser: 40, pop: 30 };

  function play(name, opts){
    if (!on || !unlocked || !SOUNDS[name]) return;
    var now = (window.performance && performance.now()) || Date.now();
    if (GAP[name] && lastAt[name] && now - lastAt[name] < GAP[name]) return;
    lastAt[name] = now;
    opts = opts || {};
    try { SOUNDS[name](opts.pitch || 1, opts.volume == null ? 1 : opts.volume); } catch (e) {}
  }

  /* ---------- the standard on/off button ---------- */
  var ICON_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
  var ICON_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';
  function paint(b){
    b.innerHTML = (on ? ICON_ON : ICON_OFF) + (b.dataset.compact ? "" : "<span>" + (on ? "Sound on" : "Sound off") + "</span>");
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.setAttribute("aria-label", "Sound");
    b.title = on ? "Turn sound off" : "Turn sound on";
  }
  function setOn(v, fromSite){
    on = !!v;
    if (!fromSite){ try { if (window.parent && window.parent !== window) window.parent.postMessage({ ccsSound: on ? "on" : "off" }, "*"); } catch (e) {} }
    if (!on && master && ctx){ master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03); setTimeout(function(){ if (!on && master) master.gain.value = 0.5; }, 300); }
    buttons.forEach(paint);
    if (on){ unlock(); if (!fromSite) play("click"); }
  }
  window.addEventListener("message", function(e){ var d = e.data; if (d && (d.ccsSoundSet === "on" || d.ccsSoundSet === "off") && (d.ccsSoundSet === "on") !== on) setOn(d.ccsSoundSet === "on", true); });
  /* opts.compact: icon only (for tight top bars). The button carries an inline background so the shared skin's
     pill rule does not restyle it; style it further with the class "ccs-sound-btn". */
  function button(opts){
    opts = opts || {};
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ccs-sound-btn" + (opts.className ? " " + opts.className : "");
    if (opts.compact) b.dataset.compact = "1";
    b.style.background = opts.background || "#FFFBF3";
    b.addEventListener("click", function(){ setOn(!on); });
    buttons.push(b); paint(b);
    if (opts.mixer !== false){
      var m = mixer({ background: b.style.background, className: opts.className }), tries = 0;
      (function attach(){ if (b.parentNode){ if (!m.parentNode) b.parentNode.insertBefore(m, b); return; } if (tries++ < 200) setTimeout(attach, 50); })();
    }
    return b;
  }

  /* ---------- the volume level (owner, 2026-11-17: volume control for every game with sound, remembered) ---------- */
  function clampVol(v){ v = Number(v); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; }
  function takeVol(d){
    if (!d || typeof d !== "object") return;
    if ("music" in d) VOL.music = clampVol(d.music);
    if ("sfx" in d) VOL.sfx = clampVol(d.sfx);
    if (ctx && sfxBus) sfxBus.gain.setTargetAtTime(VOL.sfx, ctx.currentTime, 0.04);
    if (panel){ var inp = panel.querySelector("input"); if (inp && document.activeElement !== inp) inp.value = Math.round(VOL.sfx * 100); panel.querySelector("b").textContent = Math.round(VOL.sfx * 100) + "%"; }
  }
  function setVolume(v){
    takeVol({ sfx: v });
    clearTimeout(saveT);
    saveT = setTimeout(function(){ try { if (window.parent !== window) window.parent.postMessage({ ccsSave: "set", game: "volume", data: { music: VOL.music, sfx: VOL.sfx } }, "*"); } catch (e) {} }, 250);
  }
  window.addEventListener("message", function(e){ var d = e.data; if (d && d.ccsSave === "data" && d.game === "volume") takeVol(d.data); });
  try { if (window.parent !== window) window.parent.postMessage({ ccsSave: "get", game: "volume" }, "*"); } catch (e) {}
  var ICON_LEVELS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/></svg>';
  function stop(e){ e.stopPropagation(); }
  function mixer(opts){
    opts = opts || {};
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ccs-sound-btn ccs-mix-btn" + (opts.className ? " " + opts.className : "");
    b.dataset.compact = "1";
    b.style.background = opts.background || "#FFFBF3";
    b.innerHTML = ICON_LEVELS;
    b.setAttribute("aria-label", "Sound volume"); b.title = "Sound volume";
    b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-expanded", "false");
    b.addEventListener("click", function(e){ e.stopPropagation(); togglePanel(b); });
    ["pointerdown", "mousedown", "touchstart"].forEach(function(t){ b.addEventListener(t, stop); });
    mixers.push(b);
    return b;
  }
  function closePanel(){
    if (!panel) return;
    if (panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
    if (panelFor) panelFor.setAttribute("aria-expanded", "false");
    panelFor = null;
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("keydown", onKey, true);
  }
  function outside(e){ if (panel && !panel.contains(e.target) && !(panelFor && panelFor.contains(e.target))) closePanel(); }
  function onKey(e){
    if (!panel) return;
    if (e.key === "Escape"){ var f = panelFor; closePanel(); if (f) f.focus(); e.stopPropagation(); return; }
    if (panel.contains(document.activeElement)) e.stopPropagation();   /* arrows move the slider, never a counter */
  }
  function togglePanel(b){
    if (panel && panelFor === b){ closePanel(); return; }
    closePanel();
    panel = document.createElement("div");
    panel.className = "ccs-mix";
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Volume");
    ["pointerdown", "mousedown", "touchstart", "click", "wheel"].forEach(function(t){ panel.addEventListener(t, stop); });
    panel.innerHTML = '<label class="ccs-mix-row"><span class="ccs-mix-top"><span>Sound volume</span><b></b></span><input type="range" min="0" max="100" step="5" aria-label="Sound volume"><span class="ccs-mix-ends"><span>Off</span><span>Loud</span></span></label><small>Remembered for every game on this device.</small>';
    var inp = panel.querySelector("input");
    inp.value = Math.round(VOL.sfx * 100);
    panel.querySelector("b").textContent = inp.value + "%";
    inp.addEventListener("input", function(){ setVolume(inp.value / 100); play("tick"); });
    (document.body || document.documentElement).appendChild(panel);
    var rc = b.getBoundingClientRect(), pw = panel.offsetWidth, ph = panel.offsetHeight;
    var left = Math.min(window.innerWidth - pw - 8, Math.max(8, rc.right - pw)), top = rc.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, rc.top - ph - 8);
    panel.style.left = left + "px"; panel.style.top = top + "px";
    panelFor = b; b.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", onKey, true);
    inp.focus();
  }

  /* a plain look for the button, used unless a game styles .ccs-sound-btn itself */
  var css = document.createElement("style");
  css.textContent = ".ccs-sound-btn{display:inline-flex;align-items:center;gap:6px;font:inherit;font-weight:800;font-size:.9rem;color:#1E2226;"
    + "border:3px solid #1E2226;border-radius:999px;box-shadow:3px 3px 0 #1E2226;padding:6px 14px;min-height:40px;cursor:pointer;line-height:1}"
    + ".ccs-sound-btn[data-compact]{padding:6px;min-width:40px;justify-content:center}"
    + ".ccs-sound-btn[aria-pressed=false]{opacity:.85}"
    + ".ccs-mix-btn{margin-right:6px}"
    + ".ccs-mix{position:fixed;z-index:2147483000;width:250px;box-sizing:border-box;background:#FFFBF3;color:#1E2226;border:3px solid #1E2226;border-radius:16px;"
    + "box-shadow:5px 5px 0 #1E2226;padding:12px 14px;font-family:Nunito,system-ui,sans-serif;text-align:left}"
    + ".ccs-mix-row{display:block;margin:0 0 10px;cursor:default}"
    + ".ccs-mix-top{display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:15px;margin-bottom:4px}"
    + ".ccs-mix-top b{font-size:17px;color:#7A4A86}"
    + ".ccs-mix input[type=range]{display:block;width:100%;margin:0;height:28px;accent-color:#E8A800;cursor:pointer;background:transparent}"
    + ".ccs-mix input[type=range]:focus-visible{outline:3px solid #7A4A86;outline-offset:2px;border-radius:8px}"
    + ".ccs-mix-ends{display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#55606e}"
    + ".ccs-mix small{display:block;font-size:12px;font-weight:700;color:#55606e;line-height:1.35}";
  (document.head || document.documentElement).appendChild(css);

  window.CCSSound = { play: play, isOn: function(){ return on; }, setOn: setOn, button: button, names: Object.keys(SOUNDS),
    volume: function(kind){ return kind === "music" ? VOL.music : VOL.sfx; } };
})();
</script>
<style id="ccsLoadCss">
  /* the Chike's Creative Space loading screen (draft: docs/mockups/game-loader-draft.html) */
  #ccsLoad{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:24px;box-sizing:border-box;margin:0;
    background:radial-gradient(ellipse at 50% 42%,#1f3f86 0,#0f1d45 52%,#081028 100%);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;
    transition:opacity .45s cubic-bezier(.2,.7,.2,1),visibility 0s linear .45s}
  #ccsLoad.gone{opacity:0;visibility:hidden;pointer-events:none}
  #ccsLoad .ccsl-lg{display:block;width:min(320px,70vw);height:auto;opacity:0;transform:translateY(10px) scale(.96);animation:ccsLoadIn .7s cubic-bezier(.2,.7,.2,1) .05s forwards;filter:drop-shadow(0 8px 18px rgba(0,0,0,.45))}
  #ccsLoad .ccsl-bar{width:min(240px,56vw);height:10px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden;box-shadow:inset 0 0 0 2px rgba(0,0,0,.25)}
  #ccsLoad .ccsl-bar i{display:block;height:100%;width:0;border-radius:999px;background:#ffd23f;animation:ccsLoadFill 2.4s cubic-bezier(.2,.7,.2,1) .2s forwards}
  #ccsLoad.ready .ccsl-bar i{animation:none;width:100%;transition:width .3s cubic-bezier(.2,.7,.2,1)}
  #ccsLoad .ccsl-gn{font-weight:800;font-size:16px;letter-spacing:.02em;line-height:1.3;color:#fff;text-align:center;opacity:0;animation:ccsLoadIn .6s cubic-bezier(.2,.7,.2,1) .25s forwards}
  #ccsLoad .ccsl-gn small{display:block;font-weight:600;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#9fb6e8;margin-bottom:4px}
  @keyframes ccsLoadIn{to{opacity:1;transform:none}}
  @keyframes ccsLoadFill{0%{width:0}100%{width:86%}}
  @media (prefers-reduced-motion: reduce){ #ccsLoad .ccsl-lg,#ccsLoad .ccsl-gn{animation:none;opacity:1;transform:none} #ccsLoad .ccsl-bar i{animation:none;width:60%} #ccsLoad{transition:none} }
</style>
<style id="ccs-blue-play">/* Play buttons are always blue (owner, 2026-11-30: "make the play buttons Blue always") */
#wAgain{background:#1273B0 !important;color:#FFF6EE !important}#wAgain:hover{background:#0F659C !important}
</style>
</head>
<body>
<div id="ccsLoad" role="status" aria-live="polite" data-name="Chike&#39;s Gravity 4"><img class="ccsl-lg" src="/assets/brand/logo.webp" alt="Chike's Creative Space"><div class="ccsl-bar"><i></i></div><div class="ccsl-gn"><small>Loading</small><b></b></div></div>
<script id="ccsLoadJs">(function(){ var el = document.getElementById("ccsLoad"); if (!el) return; var t0 = Date.now(), gone = false, hold = 1000, snd = null; var b = el.querySelector(".ccsl-gn b"); if (b) b.textContent = el.getAttribute("data-name") || "";
  /* the logo sound (owner's pick 1A, 2026-11-17): played a bit faster; quiet when sound is off on the site or the browser blocks it */
  var on = window.CCS_SOUND === "on"; /* this sealed frame gets the site's sound setting as window.CCS_SOUND */
  if (on){ try { snd = new Audio("/assets/games/loader/logo-intro.mp3"); snd.volume = 0.7; snd.playbackRate = 1.5; var p = snd.play(); if (p && p.then) p.then(function(){ hold = 1600; }, function(){ snd = null; }); } catch (e) { snd = null; } }
  function fade(){ var a = snd; if (!a) return; var t = setInterval(function(){ a.volume = Math.max(0, a.volume - 0.07); if (a.volume <= 0){ clearInterval(t); a.pause(); } }, 90); }
  function hide(){ if (gone) return; gone = true; el.className = "ready"; setTimeout(function(){ el.className = "ready gone"; fade(); setTimeout(function(){ if (el.parentNode) el.parentNode.removeChild(el); }, 500); }, 320); }
  function done(){ setTimeout(function(){ setTimeout(hide, Math.max(0, hold - (Date.now() - t0))); }, 60); }
  if (document.readyState === "complete") done(); else window.addEventListener("load", done);
  setTimeout(function(){ hide(); }, 9000); })();</script>


<div id="gl"></div>

<header class="hud" id="hudTop">
  <div class="card brand">
    <span class="badge" aria-hidden="true">G4</span>
    <div><b>Chike&rsquo;s Gravity <em>4</em></b><small>Line up four chips in a row</small></div>
  </div>
  <div class="card turn" id="turn" aria-hidden="true"><span class="dot p1" id="turnDot">O</span><span id="turnText">Your turn</span></div>
  <div class="msg"><p id="note" hidden></p></div>
  <div class="msg" id="mWin" hidden>
    <section class="card result" aria-labelledby="tWin">
      <div class="big" id="winDot">O</div>
      <div class="txt"><h2 id="tWin">Cyan wins!</h2><div class="sub" id="winSub">Four in a row.</div></div>
      <div class="acts"><button type="button" class="sun" id="wAgain">Play again</button><button type="button" id="wMenu">Main menu</button></div>
    </section>
  </div>
</header>

<footer class="hud bot" id="hudBot" hidden>
  <div class="card score" aria-label="Score">
    <div class="side"><span class="dot p1">O</span><div><div class="who" id="n1">You</div><div class="n" id="s1">0</div></div></div>
    <span class="vs">VS</span>
    <div class="side"><div style="text-align:right"><div class="who" id="n2">Chike</div><div class="n" id="s2">0</div></div><span class="dot p2">X</span></div>
  </div>
  <div class="pad">
    <button type="button" class="sq" id="bLeft" aria-label="Move left">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
    <button type="button" class="sun drop" id="bDrop">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg><span id="dropText">Drop</span></button>
    <button type="button" class="sq" id="bRight" aria-label="Move right">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    <button type="button" class="sq" id="bCam" aria-label="Reset the view" title="Reset the view">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></button>
    <button type="button" class="sq" id="bMenu" aria-label="Back to the menu" title="Back to the menu">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg></button>
  </div>
</footer>

<div class="sr" id="live" role="status" aria-live="polite"></div>

<div class="scrim" id="mLoad" role="status"><div class="card sheet"><h2>Setting up the board<span class="dots"></span></h2></div></div>

<!-- main menu -->
<div class="scrim" id="mMenu" role="dialog" aria-modal="true" aria-labelledby="tMenu" hidden>
  <div class="card sheet">
    <span class="chip">Free with a family account</span>
    <h2 id="tMenu">Chike&rsquo;s Gravity <em>4</em></h2>
    <p class="lede">Drop your chips and line up four in a row, across, up and down, or on a slant.</p>
    <div class="levels" role="group" aria-label="How tough Chike is">
      <button type="button" id="lvEasy" aria-pressed="true">Easy</button>
      <button type="button" id="lvSmart" aria-pressed="false">Smart</button>
    </div>
    <button type="button" class="mode" id="mAi"><picture class="face"><source media="(prefers-reduced-motion: reduce)" srcset="data:image/webp;base64,UklGRpwWAABXRUJQVlA4TJAWAAAvZ8AZEFUDw7Ztw0j/n53WSbodEBETwK+78GV7BmbmNBecsTCk4JVIBXOSfsQGMxQlIVQFLsQqAU05FvrigfEVRi3P2o22/5Et5UdbbYx9eswxxkLDVGFTJwaUvRFgkcHmgE0K+MSAuSlgaa3p/vV/5sy5AfzR0m208tpEmmsOoo2umhCodpcAMNVcbxPoqrV/yPawCUHTVZgyBEzZyL/RIRDCBkDdAE6tSdVEcGoimBzQeXQVtg6AJLS0pX0jwKSOcUJoRKNMaXWBfWsMVAYbAClMFS4ZrIc7qI6DRUWwgSBS2FobE/P6jXctPDlVmHoscP9oEQLWREEGOhJC6BjkOJLkSJJXRAxJbXPJJVAfWPlkKvL7P3DyPWLQaEGSALdtJBUBApO08b7//9uec2pBkCTZtLWdZ9u237f18G3btm3btu3/l9MOJEmKompG8FiWW0VeYCf+P0mSnYhn7WW/bfPpYPAO85k6W/fVnpAIgGBPVlbrQDARfwyFYbGMNxgWi4ZFUlgq6b2rhWa9MgpRAkgCi6AjESQHURkCjUBEEoaIpJEEFFEo0loCGe9oSAKQDBLCwJOfHBJEW+Wv+cdQEUIwyMSiuRSCjMXgNpIkRYrd3iOxpQMvULtn/t5W38a38SSHbSQpkrQ9PcfRXP7hwH8/9jM/3EAACEYzRYukzjrsWNq2k9J4c5xzIElS28wecCRlCYx/wLssJRIAmAAiAdIA8gCKAAoAcgGSAaIBnMBw+Q4q1WYAxAJ0AhyB51+1oSloVrF6PsE+WS502XbSWIUAzx/AHkAXgHflOJwdi2aVAJAAsAiAyj7N/YHTXv7jDE+/cMb7A2e6/cY5LuDcF+ECHiBlZ7sKPWcehXYVAywBxO0wAHgADkQrQnj663/0UK4K/8wXAessF+Es9wuU06yXh6UA2PnEDkBtlgswBB6U++fCyYgKibQ0JM068wXIgihzFqUSAWBAtfnrS23W+VOxXz0wzyhzpZS+Lpyp6bTIKFsamTVS4maUzWcVwH5t1rJ+aIoO4KQKHSJXyqXvuzgnpvMH9Hc4jk9nuwiMXLtEHw6rvZqiXScAFkTYo8zIwlJKWaBW4MzzKIoWpRAiCXtEZHi+UYMZ9cLq6NXzibgOKFFJPHFwyDcST9N5NCvrHaj2uxKtK9HcjcDTFAurbO2LfiKS8HQfvsE5+0UgylB7NBLnzFLVLu42jVUuwEOSo9BSSp+oF00S1b4EqAMIAaCiNDVWM6sysayk7CdxrClPZbiYoxp0XVdmlCcAN62I1VWUKHsz9EkujYoo6Mh8VgFMAYRyJE0ZSEVVlVWsa1Mk/bKx+lFVQoSOM3eIpC8lueGmamd0kaOHOR2J4vFpGpVKdMYYATRltkrKpExirE2rX9p2PxFJUll2ThIlNK+O7hbNKhXgx+6RdH1fSiqiBGBZtWWc89a+bNVuVe2PSqj2n6bsVmUlxLAyMYjEKo0DSVUllliQEaWkng3webJcaldoVu1xSJksdMsoLwHmVZvDdTWrMWLlOBge//EBQTAMRBzHSoSYobQqrVRURgqSvsgJdeyMZnGzqu8CmhIVL8iXvu9K6s2U6F2JzCgtrX2FQg8NPS8YotITLFexyrRflj2ZketLlxZxY9W5ZlQ7Jo0IxVnQsyqACo6l2ode4KE8AINYDD2Rxh1JlH0rmUwi1LsoijXFvUZqs540x5a5MyV6U202x7Qitgg8cy4qIUTcoWqz6PfLxIonWYFcWpsNXhOaEraZ09QwckqAQW5WbTbCC8x5SuM1KE2SpN/vi2g3+b4RrHf0a6BZ1cSmszSvAJK4mdXzSazaC15gOuql8ZOqYbWGU5vpRiWsMHNdw7UicefEC5LS1S0Xqm3mjL4qxBAhEk+JIJ5U2Um8Rglrc7Jb+pLCuGMAXmYkl0b4WammcLgZ1d7wjNh1noR+h3rtml1fRJnhJgD3HQIwXmaFNCxPm1UyN9PalyiCIDUS7XlV3C2lfWtisLsoVXugI1Q7uHIybKLeoXEGjdUWHIMYDj3RNWKr+Q4SV/quzByhKY6OLsoJmVPVZhXcTCtyq/a38NCY4HlxN2X1jaKS7pSiuAMANie6LeWRvUSJIrmZVqRMvcA09nTvMkG47Qtb7ka3DRs8422pzYZVPeOYSxOAZs7gDV4w9NK4uxLEZFKJGaqUzBH1jrLtsYhkUUhaAJxzBq19KSIIniTiLrM57mXX71fHAkQkl0tJC4DXNihReZm5ON+chaZEisCLhYi7rl73x/2q+rARoSsT1U5is2n8xnUzW4k8TJSoTgRVLOJ10HhNLJ6Q66PhiAlAh00uGgxvwZnUO+Ei8Nq3rr+S5HV3XaU5yaV0s1KJCli8OidZuEf2hprC4GwJL2jTT759Grx/S3w1tjbS7hwabxNN8ZcS3TFylncvm9CoHQL08TbUO/liyPJS69jf3vD9zw38MF/ASb//xUl+BSf+NBhbIl3rptt3/WY16TsLmkrX9ctHs4eG3TL7cMXbqhIMr9fx4+3je7c7gJ+/Dn7zkd9+tn6bt5ZfaI+h1Z3st0puvb7jRhwnY9W+q398JQ97hfSnFAF8mFCi0EQWyL9RW1T7WQxFO/DoESuh0cZSyu/zytmZvJYBEgGmxJiV2wuTJOUAswuSvjyypymozcowAKtGOozzbe0g4Q0Zvo8CaxvnjDOuLZNzLuaXeafwrU9qqVObJSZTdHoG0ItJHXKNWK7TlqeIhEHnLVZCyURum7IxuQklO/eL30HYOiZZmjLGOXjWc2Je/IQy84vCL0olUrVFU+LFkImnPLMsjsRboEoIjbGit4yxfXH8x4d4zgHsE5KuLGSi2hYDgHVUfTRX7V/eXoLRcUftBZQibCCyfyKhqiBDccX/YZvoLZ8iS7UrOeeVk+mOZgA9aH9OcikpBKjtgGY1gXGijx6LDSN9snxjabOUQkJZ1rICkLOfbHsu1K+a1Qid7yxI+qbdTyaykHJZlKrN5R1IUzaGgkHlwzD21EvEt2VU0VIGWzMBxHTdDmPxVh0Ao52hll1pCpdzgLIJSX+q31Z5J9yFAfeh76L3wnsrtgTjNhYx7vfDXkaAKrDFRj+pmtVY1PHRXU5mthL5OQfYiFCZRsBMdISmTHheuyUPAqtAQVTdVoHuZD8Og0QQtYXoi8ZqPUcArOUoUyHAMDqDOpcS+TqiFdkFPjyGyEWjli3LFlAkIWJ40oaht7iWTbrFRrMahAHID/EJgFNemyVXPfRWWqo2qyNa+zJMm95bT3m1UqbaDRcnvE8podC9rLgF0awGYMCjszN3KckRXIksiV+4MuvwDOcCEyiwMkaRoEVp0pSE8CmJTrfok0TsVw8yxxr2Mte48K4AWTYuUdXeQbyfSuBJG/l657De2WhWPUw0ZQ0xXuzNNsE3zT0Bt5CESCJR/USwNPsNoSn93ISmPDskl7IoVTv0kjN8JcAYQort7XFj1caiser3noSujl6glb2Ukgx+oqJrqSIKLygT6OMk6Pm/pnxyM+BZRndZssFT9MaQpJzS/rkAKDb4v1aj0a7abC3nK8ehqrZ+5Th0RLNqRo9ZIUZPwrP7l4f7L3uNFQ3NWlarsNYjVkwC0U9u2A9Db6n2PQOAtgi17sklD1ugjM6UKIxrCm3lOMHvhQy/P/wjWm0sqj5po3n5pI20tuPa7AJKn8GooxUo7+b5OB/meykq1lZK0G/tUobmWCpO07DfD32lKVMMvouzFR4K8BChnUlt1l+bHbC2wnshz7oUBStyddkpNRqvHEdooCmPIz3mVa7n4/FOyjfzJzq3yIQty559cvdGcqAYSTKKVmRkAOALEYvPA7ybChQ8J+PRyMnurNRatiJPl2FRo607cq5ERaq9KP6xH/pICJ+Q8PJ62OuDyLU0fUge0Io+7Bzn159IDRWmSVIJZwAQM0PZWgAcA/yaAM/R1mhbdXJjKQtbka/vpxIOSo121WZ9XIket0a75NDw0ZcqPxzncDsO43ifc6aKG2w4n5Rfvj7OL6WAFmOzWsECIGyGNwAXBr7MJg+AoVWL0h0gwor8b+1rHxs0qzmq3X49qQU7KoJMsHIYenmvsnPnc5MpBV8e7oYxzMfjlzo3GP4LWAC4DKa0uCLAJ9pkkwdAiRN4Z/ICsrVvrMGWphxsKBui9x0BAafj8afrBQ8y6IOiap1zOeN0o98Mvbw7Hu/1QhjTNvscwG3isH9EqEAn/9NlUbZbyzaWspbJZjV5fNGaeNmuV/ezlJITI1TI0zwrRHWY2x+HszFr2XQjh2GUN8fjQS9sUkO6mWpKA5PvhzQ1ANgCOFygjM4eAAWdK9quOldkvZM3Hv3zVH+/YhcAdvkQuo77QAEobj75ZDrMB0PPtM4749aywxRkH8InBMxlykMap6vnk5QJQO4CDQvhoUfhBh8+AOo6g0EJSylyRaa0MkqMwvMQZCB4BMZKAay1ZnfaWJxhYMpu53bTUSHam/k4TwBsssMwSqkpLSwAWnDznt3vkqYG/wBY3UJx0CE5ibAii83ra/c2EYKMhMpOu91atjudTjtDJgnK5eyKO59P6nCY1DTP84SAbNJDl6dpp6aUMwCYw49aE4BKgGwbP3M9AB7/wrLkICqCfi/kRgOc7cgTb0yHmNiuJWeM82palCqN3A7w5uaGDHmFAapJBnI8u71j1iuiQ1K6RanaCUrkSKQvZebIzjsELcpiwnshPzmAs69Cijxo30SkthTC2ZHA1dLIbSwKjTG7U0trGahJXzy9NsjRTtUWmRn2MimLXqUpynqHJD6MUnD71kJ12m4s2YS3fOeO2WqsNm54z3nwPsQEBLMzxjizsViemuOohZ0smlIoR5FyNjncWHgX+rt9S7WTzd9BykxK/NoInt8ctcRnI4fsuHXO6Ld2d7HfrXrHodp9TaK1DzwhaUnJXGB45DH55KPV1RlDClruhGBl4OGQnaodawLAPyPpSsoBXjg/Ckd1P+jFOGudWfSIhVyuesfMe+155D7ohBVa7Jxj3kfvLecxkVkjOZZCRGHt2HEeRlsrx9GYAJiJEOHhnAOUTNCF815D3liEzSistgKP+UC9o+P/7oOPMQXtExJMuxAweWt9AuOcMRgFY4yYmrgOMnI9ShjPG05mYN+Xc9XWJdNC+sV/bgPkKgQCOJcLjLbqHQXnrX3pqv1maR5DIFRWkKMxxjQ7OztjWvPgkoOutbIdm4pG23meLqEpbSaUSFEe6fvGlZoiZT1v30nwdi3b8vNjtFXvyLmua0grtPQeERha2YWWOKUQgg5S1AoVoEyWJx6SLeNmVWgCoMn0OJdynYfgoe+1LLA4R1+enLe3jGmfy42VUpMNHisA2328ffS3d39CX9592XPqswR4moLlIXqwtdlLbkK1P+YkC0kzNMMNHk+ZFUsj0rpQd2FZnGuod7Scawpdt9OpqMBTpcyEN5/Mx5bm+XB/J/l5LcuFAUO1sQQbySte5R9NgEdmZ9L3Cz9RbY/p/Q6PfWOVG88AIq5lo+16p4xffrfJP7WxnMsZxxt3MzzG2O7E3x/+XjZ2dXV1fH1/PeytI08mMMNwsjH5dIldVmO1gJsAmMDPIvPU9EEG1V7mWNQ2UWBhrmyPmu/c8RVZhR35pGFoVutV+3bPEb6SZ5mxskP+0/Xi/vVVE13Nn4R6ZgygViofU+TjjXonhTMHId/YPxzzjCF+/55wVQU2DRyWS4y2lKjFKiwbC+i/8/+Ku/lEAaxA4tyKL78U19qasymlQK0IU/7nirx28kkbX5pSfLJcIsMAGkKSvn9kr9IUO8cC+HkWyeWScolIdTSI5pjtfWN1dsXEFXm85LyxGqY7BEYAYKUApJQQWTGm0CQ1yT9jsu5k/lJSBPDPTdzSRh9lyL7b6BI5OyeoYVqZ5VyWfXtWzyc916UpuUyHCACMAaYE7cD29hurkWaYMReFzErVLmw3fSWz+ca3trMrgtqjyaRqgbs1qwMcqbEaa5ysAAAMkieyXnNkNB6mLdVeb2u1WVLVO9LFL6sMgGmwyV0upzTbMzIOqzPO0IUs1jvv3KRPb3zKJwRqjzXZRpVRgoSTVe0r3pZnGrG4flbevN2k7HQpj+xZu0oW25Y+cupWzyc2N6sVBYqQElZq5sCofRQGWCv65OUDINPewBNQHukXhaRnxZwJQCaeX6RoY2Op4JyjCpZD9u3RlDzO1APgs4sJkTWiPKqDj9wSjdUM3p50bsRS7E5Uu6z9fCmeltWZgq76gMXb6GlknFjCxqXEakqN9/OT5XI6sBcuSBa+pEXM26ApQVUPv/p3rUUJY7LbN653ank7vT/8g08jr42TkFbyMcj+AXAgv03bczM7c/2is5nzoyYk0eAkK71YRF7cD1j71YPeyfR634XoU0rex9D1/dPI2Z/3l5kSGYe9zPV9n2xgNjtJeEQSX/OtxnvZviPuZrUibydTM+Mw7Pu+7/q+H/fD08jXy85U71DEnCQaGmLeAbXZQOEYhySFG5Cx8Wqz28/nbfnQg4J39972BdNRvrv3Mc7X9ElBaEow70RKNFAWheu7Ls1k8nxPbfa2sWrk7VXvxHsn+/cFg+eBS3qBfBi6brq+Rie8KUJWuKUS9fLO9I8JScNld5JLTUnsbHYhCII+RM7luN/v+3B69bfDlqZktAfgHZukCcDTGr5voZS5FMZDzqA2y1Si5HdS6TwA9u+k0noADFX7YuU4ZyvH2REmiDgPgSedU///jL0b7ah3qEb7Wvrovz7eMa1IGkcmt4g1pcrE6vnEV6JFb0D0x/9I18ALBkHfRUH19t5se4PB3r5ql7BRbb2IjNhQDK1IwjvX99LcVNZ5pdpxiBUZTQcO0mCA0F1MSElcjJLBYLDYSizVLmeNZxUafvypbt/ja9EXsTOmgspb6TxpI/kc/bZVEAx0vehSaykLk4HOzr3P2lmtHKf/+I8PbPxWYh/Q32H6gJmnjdU4vjZpiieNSKLOIEMl+tcUvaY0GeY4LJC7G9LW6am46In/T+bzZ+20lKj9+I8PRA4eWxpmmSx89Nm23vHytao2GxZH5MqikAXlSeywhf3BwCKkhPoFyvAocCI9sNcC5rCcU2FYoTerxmoUX7vqHWMcUoYLfboYDtoRBIE38CKKJPyrF57RUGaB4zj5s/6fLHySfuF37fs95619+bHdM31b11eAMAOeHjKCQSdEwvD8BS5Wg8FQX11S4FLp2Y9ePZ/ovEsCWBnmpIdQmTizIBiYGAxMf6dR3C0Y4FZibIczfQ2LqUjy6n+8e1LtvDR0SeKmRE5YogC75rhHpWccF6JcoNUiReG6JMNUtXN5N3UQwEOJ1r/gRTbLfGYHbU49e4bMqLxZvqRMuuhXlCcAd80qk3dZSpSP1/O4RqAgWs4Xs9I4zFDgBcFkMZ8SFdJFc67kTOIn8u7ruu9hrE/y0aIeWjp5tAhnE12zMIxyZ0povVdRoFAvrACmV88nAl8Xfe1AtN6q8Xy0siujNsqOlBIX9JLICasDG6tqvm7SFCPAJl4/5uN8sMVaUeYTZfmsOqyxauXrqtos+7976jGmI03r7VzXRypcV0rJWA8H0F/v8Pj6629/Z67vc13z0QLVHlrf91Ml8vIdRQcfnQ7tMHI+LDPGRbKH1ituXudgvmNJtTnffs3X0yop7Ql6H7bLpEp/+pODVZvJd1CBR/z4D/763Q8GqLnKrwHiAYJ/oykE3lVx"><img src="/assets/characters/chike-wave.webp" alt="" width="52" height="52"></picture><div><b>Play against Chike</b><span>Take on Chike</span></div></button>
    <button type="button" class="mode" id="mLocal"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/></svg><div><b>Two players, one screen</b><span>Take turns with a friend</span></div></button>
    <button type="button" class="mode" id="mOnline" style="margin-bottom:0"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/></svg><div><b>Play online with a friend</b><span>Share a room code</span></div></button>
  </div>
</div>

<!-- online: host or join -->
<div class="scrim" id="mOnlineMenu" role="dialog" aria-modal="true" aria-labelledby="tOnline" hidden>
  <div class="card sheet">
    <button type="button" class="back" id="oBack"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>Back</button>
    <h2 id="tOnline" style="margin-top:34px">Play online</h2>
    <p class="lede">Start a match, or join your friend&rsquo;s.</p>
    <div class="box"><label>Start a new match</label><button type="button" class="sun" id="oHost" style="width:100%">Get a match code</button></div>
    <div class="box"><label for="oCode">Join a match</label>
      <div class="row"><input class="field" id="oCode" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="9" placeholder="ABCD 2345"><button type="button" class="cy" id="oJoin">Join</button></div></div>
    <p class="err" id="oErr" role="alert"></p>
  </div>
</div>

<!-- waiting for a friend -->
<div class="scrim" id="mWait" role="dialog" aria-modal="true" aria-labelledby="tWait" hidden>
  <div class="card sheet">
    <h2 id="tWait">Your match code</h2>
    <div class="code" id="codeShow" aria-label="Match code">---- ----</div>
    <p class="lede" id="waitText">Give this code to your friend. They choose Play online with a friend, then Join.</p>
    <div class="row"><button type="button" class="blue" id="bCopy" style="flex:1"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Copy code</button><button type="button" id="bCancel" style="flex:1">Cancel</button></div>
  </div>
</div>

<div class="scrim" id="nogl" hidden>
  <div class="card sheet"><h2>3D isn&rsquo;t switched on</h2><p class="lede" style="margin:8px 0 0">This game draws its board in 3D, and this browser has that turned off. Turn on hardware acceleration, or try another browser.</p></div>
</div>

<script>
/*LOGIC-START*/
/* The rules and the computer player. No page or 3D code in here, so it can be tested on its own. */
const COLS = 7, ROWS = 6, P1 = 1, P2 = 2;
const other = (p) => (p === P1 ? P2 : P1);
const newBoard = () => Array.from({ length: ROWS }, () => Array(COLS).fill(0));
/* row 0 is the bottom: a chip falls to the lowest empty row of its column */
function rowFor(b, c){ for (let r = 0; r < ROWS; r++) if (b[r][c] === 0) return r; return -1; }
function openCols(b){ const o = []; for (let c = 0; c < COLS; c++) if (b[ROWS - 1][c] === 0) o.push(c); return o; }
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
function findWin(b){
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    const p = b[r][c];
    if (!p) continue;
    for (const [dr, dc] of DIRS){
      const er = r + dr * 3, ec = c + dc * 3;
      if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
      if (b[r + dr][c + dc] === p && b[r + dr * 2][c + dc * 2] === p && b[er][ec] === p){
        return { p, cells: [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]) };
      }
    }
  }
  return null;
}
const isFull = (b) => openCols(b).length === 0;
/* how good a position looks for `me`, when the search runs out of moves */
function evaluate(b, me){
  const opp = other(me);
  let s = 0;
  for (let r = 0; r < ROWS; r++){ if (b[r][3] === me) s += 3; else if (b[r][3] === opp) s -= 3; }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    for (const [dr, dc] of DIRS){
      const er = r + dr * 3, ec = c + dc * 3;
      if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
      let mine = 0, theirs = 0;
      for (let k = 0; k < 4; k++){ const v = b[r + dr * k][c + dc * k]; if (v === me) mine++; else if (v === opp) theirs++; }
      if (mine && theirs) continue;
      if (mine === 3) s += 5; else if (mine === 2) s += 2;
      if (theirs === 3) s -= 6; else if (theirs === 2) s -= 2;
    }
  }
  return s;
}
const byCentre = (a, b) => Math.abs(a - 3) - Math.abs(b - 3);
function search(b, depth, alpha, beta, turn, me){
  const w = findWin(b);
  if (w) return w.p === me ? 100000 + depth : -100000 - depth;
  const cols = openCols(b);
  if (!cols.length) return 0;
  if (depth === 0) return evaluate(b, me);
  cols.sort(byCentre);
  const maximise = turn === me;
  let best = maximise ? -Infinity : Infinity;
  for (const c of cols){
    const r = rowFor(b, c);
    b[r][c] = turn;
    const v = search(b, depth - 1, alpha, beta, other(turn), me);
    b[r][c] = 0;
    if (maximise){ if (v > best) best = v; if (best > alpha) alpha = best; }
    else { if (v < best) best = v; if (best < beta) beta = best; }
    if (alpha >= beta) break;
  }
  return best;
}
/* A chip that wins now, or blocks a win now, is found by trying every column. */
function winningCol(b, p){
  for (const c of openCols(b)){
    const r = rowFor(b, c);
    b[r][c] = p;
    const w = findWin(b);
    b[r][c] = 0;
    if (w) return c;
  }
  return -1;
}
/* level "easy" is beatable by a young child: it sometimes misses its own win, blocks only now and then, and otherwise
   just plays somewhere near the middle without looking ahead. "smart" looks five moves ahead. `rnd` is Math.random in the game. */
function aiMove(b, me, level, rnd){
  const cols = openCols(b);
  if (!cols.length) return -1;
  const smart = level === "smart";
  const win = winningCol(b, me);
  if (win >= 0 && (smart || rnd() < 0.6)) return win;
  const block = winningCol(b, other(me));
  if (block >= 0 && (smart || rnd() < 0.3)) return block;
  if (!smart){
    const near = cols.slice().sort(byCentre).slice(0, 4);
    return near[Math.floor(rnd() * near.length)];
  }
  const depth = 5;
  let best = -Infinity, pick = [];
  for (const c of cols.slice().sort(byCentre)){
    const r = rowFor(b, c);
    b[r][c] = me;
    const v = search(b, depth - 1, -Infinity, Infinity, other(me), me);
    b[r][c] = 0;
    if (v > best){ best = v; pick = [c]; } else if (v === best) pick.push(c);
  }
  return pick[Math.floor(rnd() * pick.length)];
}
/*LOGIC-END*/
</script>
<script>
(function(){
"use strict";

const $ = (id) => document.getElementById(id);
const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const NAMES = { 1: "Cyan", 2: "Sunny" };
const SB_URL = "https://wdctkfhwygwwulipwnys.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndkY3RrZmh3eWd3d3VsaXB3bnlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgwMTUzNjUsImV4cCI6MjEwMzU5MTM2NX0.5KraVohURHNDx-n0mb6o3egJPf1KkpecBSz8fMRlQcI";

/* ---------------- game state ---------------- */
const G = { mode: "ai", level: "easy", board: newBoard(), turn: P1, moves: [], over: false, scores: [0, 0], round: 0,
  me: P1, sel: 3, thinking: false, timers: [] };
const later = (fn, ms) => { const t = setTimeout(fn, ms); G.timers.push(t); return t; };
const clearTimers = () => { G.timers.forEach(clearTimeout); G.timers = []; };

/* sound effects, from the sound kit copied in at the top of the page. Each screen plays what it shows; nothing about sound
   is sent to the other player. */
const sfx = (name, opts) => { if (window.CCSSound) CCSSound.play(name, opts); };
let tickAt = 0;
const sfxTick = () => { const now = performance.now(); if (now - tickAt > 70){ tickAt = now; sfx("tick", { volume: 0.5 }); } };
/* moves the column selector, with a soft tick when it really moves (or a click for a column picked outright) */
function moveSel(c, sound){ const was = G.sel; select(c); if (G.sel !== was){ if (sound === "click") sfx("click"); else sfxTick(); } }
/* a win this screen cheers for: mine, or anyone's when two share one screen */
const cheers = (p) => G.mode === "local" || (G.mode === "ai" ? p === P1 : p === G.me);

/* said to screen readers only; note() is the visible message */
function say(text){ $("live").textContent = ""; setTimeout(() => { $("live").textContent = text; }, 30); }
let noteTimer = 0;
function note(text, bad, keep){
  const p = $("note");
  clearTimeout(noteTimer);
  if (!text){ p.hidden = true; return; }
  p.textContent = text; p.className = bad ? "bad" : ""; p.hidden = false;
  if (!keep) noteTimer = setTimeout(() => { p.hidden = true; }, 3600);
}
const whoName = (p) => {
  if (G.mode === "ai") return p === P1 ? "You" : "Chike";
  if (G.mode === "online") return p === G.me ? "You" : "Your friend";
  return NAMES[p];
};
const canIPlay = () => !G.over && !G.thinking && (G.mode === "local" || (G.mode === "ai" ? G.turn === P1 : G.turn === G.me));

/* ---------------- 3D scene ---------------- */
let renderer, scene, camera, controls, ghost, hitPlane, floorShadow;
const chips = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
const falling = [];
const slotPos = (r, c) => new THREE.Vector3(c - (COLS - 1) / 2, r - (ROWS - 1) / 2, 0);
const HOME = { d: 14, y: 1.2, ty: -0.3 };

function initScene(){
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e){ $("nogl").hidden = false; $("mMenu").hidden = true; return false; }
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $("gl").appendChild(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("aria-label", "The game board. Use the left and right arrow keys to choose a column and the down arrow or Enter to drop a chip.");

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.minAzimuthAngle = -0.95; controls.maxAzimuthAngle = 0.95;
  controls.minPolarAngle = 0.85; controls.maxPolarAngle = 1.75;

  scene.add(new THREE.AmbientLight(0xffffff, 0.64));
  const sun = new THREE.DirectionalLight(0xffffff, 0.5);
  sun.position.set(5, 9, 9); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { near: 1, far: 40, left: -8, right: 8, top: 8, bottom: -8 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const INK = 0x1E2226;
  const matPlum = new THREE.MeshLambertMaterial({ color: 0x7A4A86 });
  const matSlate = new THREE.MeshLambertMaterial({ color: 0x1B2A32 });
  const inkLine = new THREE.LineBasicMaterial({ color: INK });

  /* the board is two plates with a gap between them, so chips fall between and show through the holes */
  const hw = COLS / 2 + 0.35, hh = ROWS / 2 + 0.35, rad = 0.3;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + rad, -hh); shape.lineTo(hw - rad, -hh); shape.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  shape.lineTo(hw, hh - rad); shape.quadraticCurveTo(hw, hh, hw - rad, hh); shape.lineTo(-hw + rad, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - rad); shape.lineTo(-hw, -hh + rad); shape.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    const p = slotPos(r, c), h = new THREE.Path();
    h.absarc(p.x, p.y, 0.46, 0, Math.PI * 2, true); shape.holes.push(h);
  }
  const plateGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 28 });
  const plateEdges = new THREE.EdgesGeometry(plateGeo, 35);
  [0.15, -0.25].forEach((z) => {
    const m = new THREE.Mesh(plateGeo, matPlum); m.position.z = z; m.castShadow = true; m.receiveShadow = true; scene.add(m);
    const l = new THREE.LineSegments(plateEdges, inkLine); l.position.z = z; scene.add(l);
  });
  const rail = (w, h, d, x, y) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, matSlate); m.position.set(x, y, 0); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(g), inkLine); l.position.copy(m.position); scene.add(l);
  };
  rail(0.32, hh * 2 - 0.2, 0.56, -(hw - 0.2), 0);
  rail(0.32, hh * 2 - 0.2, 0.56, hw - 0.2, 0);
  rail(hw * 2 - 0.2, 0.32, 0.56, 0, -(hh - 0.16));
  rail(hw * 2 + 0.9, 0.4, 2.2, 0, -hh - 0.2);

  floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floorShadow.rotation.x = -Math.PI / 2; floorShadow.position.y = -hh - 0.4; floorShadow.receiveShadow = true; scene.add(floorShadow);

  clock = new THREE.Clock();
  ray = new THREE.Raycaster(); pt = new THREE.Vector2(); hitAt = new THREE.Vector3();
  hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  ghost = makeChip(P1, true); ghost.visible = false; scene.add(ghost);

  resize();
  return true;
}

let CHIP;
function makeChip(p, isGhost){
  if (!CHIP){
    const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 40); geo.rotateX(Math.PI / 2);
    CHIP = { geo, cyan: new THREE.MeshLambertMaterial({ color: 0x17B3CE }), sun: new THREE.MeshLambertMaterial({ color: 0xF5B921 }),
      ink: new THREE.MeshBasicMaterial({ color: 0x1E2226 }), hull: new THREE.MeshBasicMaterial({ color: 0x1E2226, side: THREE.BackSide }),
      ring: new THREE.TorusGeometry(0.2, 0.05, 12, 36), bar: new THREE.BoxGeometry(0.52, 0.1, 0.03) };
  }
  const g = new THREE.Group();
  const body = new THREE.Mesh(CHIP.geo, p === P1 ? CHIP.cyan : CHIP.sun);
  body.castShadow = true; g.add(body);
  const hull = new THREE.Mesh(CHIP.geo, CHIP.hull); hull.scale.setScalar(1.08); g.add(hull);
  [0.125, -0.125].forEach((z) => {
    if (p === P1){ const m = new THREE.Mesh(CHIP.ring, CHIP.ink); m.position.z = z; g.add(m); }
    else [Math.PI / 4, -Math.PI / 4].forEach((a) => { const m = new THREE.Mesh(CHIP.bar, CHIP.ink); m.rotation.z = a; m.position.z = z; g.add(m); });
  });
  if (isGhost){
    g.children.forEach((m) => { if (m.material) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.5; } });
  }
  g.userData.player = p;
  return g;
}

function fitCamera(){
  const aspect = camera.aspect, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needH = 5.6 / tan, needW = 5.4 / (tan * aspect);
  const small = window.innerWidth < 560;
  HOME.d = Math.max(needH * (small ? 1.2 : 1.08), needW * 1.04);
  HOME.ty = small ? -0.1 : -0.35;
  controls.minDistance = HOME.d * 0.55; controls.maxDistance = HOME.d * 1.35;
}
function homeView(){
  camera.position.set(0, HOME.y, HOME.d);
  controls.target.set(0, HOME.ty, 0);
  controls.update();
}
function resize(){
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const wasHome = !G.userMoved;
  fitCamera();
  if (wasHome) homeView();
}
window.addEventListener("resize", resize);

/* a chip falls, bounces a little, and settles in its hole */
function dropChip(c, r, p, done){
  const chip = makeChip(p);
  const to = slotPos(r, c), from = slotPos(ROWS - 1, c);
  from.y += 2.6;
  chip.position.copy(from);
  scene.add(chip);
  chips[r][c] = chip;
  let y = from.y, vy = 0, bounces = 0, t = 0;
  /* the chip lands with a thud, a little higher the higher the row, and its small bounces click softly */
  const land = (n) => { const pitch = 0.92 + r * 0.06; if (!n){ sfx("thud", { pitch }); sfx("place", { pitch, volume: 0.6 }); } else sfx("place", { pitch: pitch * 1.15, volume: 0.35 / n }); };
  falling.push((dt) => {
    if (REDUCED){
      t += dt;
      const k = Math.min(1, t / 0.16);
      chip.position.y = from.y + (to.y - from.y) * k;
      if (k >= 1){ chip.position.y = to.y; land(0); if (done) done(); return true; }
      return false;
    }
    vy -= 34 * dt; y += vy * dt;
    if (y <= to.y){
      y = to.y;
      land(bounces);
      if (Math.abs(vy) > 1.6 && bounces < 3){ vy = -vy * 0.4; bounces++; }
      else { chip.position.y = to.y; if (done) done(); return true; }
    }
    chip.position.y = y;
    return false;
  });
}

const winners = [];
/* a green line drawn through the four winning chips, on top of the board */
let winLine = null;
function drawWinLine(cells){
  const a = slotPos(cells[0][0], cells[0][1]), b = slotPos(cells[cells.length - 1][0], cells[cells.length - 1][1]);
  const dir = b.clone().sub(a), len = dir.length() + 0.9, angle = Math.atan2(dir.y, dir.x);
  /* the ink outline is the same shape a little bigger, seen from behind; neither is depth-tested, so the line always shows */
  const tube = (radius, mat, order) => {
    const g = new THREE.Group(), body = new THREE.CylinderGeometry(radius, radius, len, 24), cap = new THREE.SphereGeometry(radius, 20, 14);
    body.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(body, mat); m.renderOrder = order; g.add(m);
    [-len / 2, len / 2].forEach((x) => { const s = new THREE.Mesh(cap, mat); s.position.x = x; s.renderOrder = order; g.add(s); });
    return g;
  };
  const line = new THREE.Group(), inner = new THREE.Group();
  inner.add(tube(0.17, new THREE.MeshBasicMaterial({ color: 0x1E2226, side: THREE.BackSide, depthTest: false }), 20));
  inner.add(tube(0.115, new THREE.MeshBasicMaterial({ color: 0x2FB551, depthTest: false }), 21));
  inner.position.x = len / 2;                                   /* so it grows from the first chip to the last */
  line.add(inner);
  const unit = dir.clone().normalize();
  line.position.set(a.x - unit.x * 0.45, a.y - unit.y * 0.45, 0.1);   /* level with the chips, so it lines up from any side */
  line.rotation.z = angle;
  scene.add(line); winLine = line;
  if (REDUCED) return;
  let k = 0; line.scale.x = 0.001;
  falling.push((dt) => { k = Math.min(1, k + dt / 0.35); line.scale.x = Math.max(0.001, 1 - Math.pow(1 - k, 3)); return k >= 1; });
}
function glow(cells, p){
  drawWinLine(cells);
  if (cheers(p)) sfx("good");                                    /* four in a row! */
  cells.forEach(([r, c]) => {
    const chip = chips[r][c];
    if (!chip) return;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.06, 10, 40), new THREE.MeshBasicMaterial({ color: 0xFFFFFF }));
    halo.position.z = 0.0; chip.add(halo);
    winners.push({ chip, halo, base: chip.position.z });
  });
}
function clearBoardMeshes(){
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    if (chips[r][c]){ scene.remove(chips[r][c]); chips[r][c] = null; }
  }
  falling.length = 0; winners.length = 0;
  if (winLine){
    scene.remove(winLine);
    winLine.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    winLine = null;
  }
}

let clock;
function frame(){
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  pollPad(dt);
  for (let i = falling.length - 1; i >= 0; i--) if (falling[i](dt)) falling.splice(i, 1);
  if (!REDUCED) winners.forEach((w) => { w.chip.position.z = Math.sin(t * 6) * 0.07; w.halo.rotation.z = t * 2; });
  controls.update();
  renderer.render(scene, camera);
}

/* ---------------- choosing a column ---------------- */
let ray, pt, hitAt;   /* made in initScene, once the 3D library is here */
function colAt(ev){
  const rect = renderer.domElement.getBoundingClientRect();
  pt.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(pt, camera);
  if (!ray.ray.intersectPlane(hitPlane, hitAt)) return -1;
  const c = Math.floor(hitAt.x + COLS / 2);
  if (c < -1 || c > COLS || hitAt.y < -4.2 || hitAt.y > 6) return -1;
  return Math.max(0, Math.min(COLS - 1, c));
}
function select(c){
  G.sel = Math.max(0, Math.min(COLS - 1, c));
  paintGhost();
  $("dropText").textContent = "Drop in column " + (G.sel + 1);
}
function paintGhost(){
  if (!ghost) return;
  const show = !$("hudBot").hidden && canIPlay() && !anyModal();
  ghost.visible = show;
  if (!show) return;
  const p = slotPos(ROWS - 1, G.sel);
  ghost.position.set(p.x, p.y + 1.25, 0);
  const want = G.mode === "local" ? G.turn : (G.mode === "ai" ? P1 : G.me);
  if (ghost.userData.player !== want){
    scene.remove(ghost); ghost = makeChip(want, true); ghost.userData.player = want; scene.add(ghost);
    ghost.position.set(p.x, p.y + 1.25, 0);
  }
}

let down = null;
function wirePointer(){
  const el = renderer.domElement;
  el.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || (e.buttons & 1)) return;
    const c = colAt(e); if (c >= 0 && c !== G.sel) moveSel(c);
  });
  el.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  controls.addEventListener("start", () => { G.userMoved = true; });
  el.addEventListener("pointerup", (e) => {
    const d = down; down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7 || performance.now() - d.t > 600) return;
    const c = colAt(e); if (c < 0) return;
    /* a mouse click drops; on a touch screen the first tap picks the column and the next one drops */
    if (e.pointerType === "mouse" || c === G.sel) { select(c); tryDrop(); }
    else moveSel(c, "click");
  });
}
window.addEventListener("keydown", (e) => {
  if (anyModal() || $("hudBot").hidden) return;
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.key === "ArrowLeft"){ moveSel(G.sel - 1); e.preventDefault(); }
  else if (e.key === "ArrowRight"){ moveSel(G.sel + 1); e.preventDefault(); }
  else if (e.key === "ArrowDown" || ((e.key === "Enter" || e.key === " ") && e.target === renderer.domElement)){ tryDrop(); e.preventDefault(); }
  else if (e.key >= "1" && e.key <= "7"){ moveSel(parseInt(e.key, 10) - 1, "click"); }
});

/* ---------------- a game controller ----------------
   Any connected pad (standard mapping) plays the turn on this screen. On the board: the left stick or d-pad left / right
   picks the column (the chip above the board follows), A or d-pad down drops, Y resets the view, Back goes to the menu.
   In the menus the stick or d-pad moves between buttons, A presses, B goes back. The 8-character join code is typed. */
const PAD = { DEAD: 0.25, STEP: 0.55, FIRST: 0.32, REPEAT: 0.16 };
const pad = { prev: [], wait: 0, held: false };
const padModal = () => MODALS.find((id) => !$(id).hidden) || null;
function padFocusables(box){
  return [...box.querySelectorAll("button:not([disabled]), input:not([disabled])")].filter((el) => el.getClientRects().length > 0);
}
function padMove(box, dx, dy){
  const list = padFocusables(box), cur = document.activeElement;
  if (!list.length) return;
  if (list.indexOf(cur) < 0){ list[0].focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, score = Infinity;
  for (const el of list){
    if (el === cur) continue;
    const b = el.getBoundingClientRect(), vx = b.left + b.width / 2 - ax, vy = b.top + b.height / 2 - ay;
    const along = vx * dx + vy * dy;
    if (along <= 4 || Math.abs(vx * dy - vy * dx) > along * 2) continue;
    /* a button in line with this one wins over one off to the side */
    const side = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const s = along + side * 2.4 + (side > 0 ? 10000 : 0);
    if (s < score){ score = s; best = el; }
  }
  if (best){ best.focus(); best.scrollIntoView({ block: "nearest" }); }
}
function pollPad(dt){
  let gp = null;
  try { const list = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of list || []) if (g && g.connected){ gp = g; break; } } catch (e){ gp = null; }
  if (!gp){ pad.prev = []; pad.held = false; return; }
  const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
  const hit = (i) => btn(i) && !pad.prev[i];
  const dz = (v) => (Math.abs(v) < PAD.DEAD ? 0 : v);
  const mx = dz(gp.axes[0] || 0) + (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
  const my = dz(gp.axes[1] || 0) + (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
  if (mx || my || gp.buttons.some((b) => b && b.pressed)) document.body.classList.add("pad-nav");
  /* one step when the stick or d-pad is pushed, then repeats while it is held */
  let step = 0, stepY = 0, go = false;
  const m = Math.hypot(mx, my);
  if (m > PAD.STEP){
    if (!pad.held){ go = true; pad.held = true; pad.wait = PAD.FIRST; }
    else { pad.wait -= dt; if (pad.wait <= 0){ go = true; pad.wait = PAD.REPEAT; } }
  } else if (m < 0.3) pad.held = false;
  if (go){ if (Math.abs(mx) >= Math.abs(my)) step = Math.sign(mx); else stepY = Math.sign(my); }
  const box = padModal() ? $(padModal()) : null;
  if (box){
    if (step || stepY) padMove(box, step, stepY);
    if (hit(0)){ const el = document.activeElement; if (padFocusables(box).indexOf(el) >= 0) el.click(); else padMove(box, 0, 0); }
    if (hit(1)){ const back = { mOnlineMenu: "oBack", mWait: "bCancel" }[box.id]; if (back) $(back).click(); }
  } else if (!$("hudBot").hidden && $("nogl").hidden){
    if (step) moveSel(G.sel + step);
    if (hit(0) || hit(13)) tryDrop();
    if (hit(3)) $("bCam").click();
    if (hit(8)) $("bMenu").click();
  }
  pad.prev = gp.buttons.map((b) => !!(b && b.pressed));
}
window.addEventListener("pointerdown", () => document.body.classList.remove("pad-nav"), true);
window.addEventListener("keydown", () => document.body.classList.remove("pad-nav"), true);

/* ---------------- playing ---------------- */
function tryDrop(){
  if (G.over) return;
  if (!canIPlay()){
    if (!G.thinking && G.mode === "online"){ note("It’s your friend’s turn."); sfx("bad", { volume: 0.35 }); }
    return;
  }
  if (rowFor(G.board, G.sel) < 0){ note("That column is full. Pick another one.", true); sfx("bad", { volume: 0.45 }); return; }
  const col = G.sel;
  play(col, G.turn);
  if (G.mode === "online") netSend({ t: "move", col, n: G.moves.length - 1 });
}

/* puts the chip down and moves the game on at once; the falling is only for show */
function play(col, p){
  const r = rowFor(G.board, col);
  if (r < 0) return false;
  G.board[r][col] = p;
  G.moves.push(col);
  const idx = G.moves.length - 1;
  const win = findWin(G.board);
  const tie = !win && isFull(G.board);
  if (win){ G.over = true; G.scores[win.p - 1]++; }
  else if (tie) G.over = true;
  else G.turn = other(p);
  paintHud();
  say(whoName(p) + " dropped a chip in column " + (col + 1) + "." + (win || tie ? "" : " " + turnLine()));
  dropChip(col, r, p, () => {
    if (!G.over) { if (G.mode === "ai" && G.turn === P2 && idx === G.moves.length - 1) chikeTurn(); return; }
    if (idx !== G.moves.length - 1) return;
    if (win) glow(win.cells, win.p);
    later(() => endRound(win ? win.p : 0), REDUCED ? 100 : 450);
  });
  paintGhost();
  return true;
}

function chikeTurn(){
  G.thinking = true; paintHud(); paintGhost();
  later(() => {
    const col = aiMove(G.board, P2, G.level, Math.random);
    G.thinking = false;
    if (col >= 0 && !G.over) play(col, P2);
  }, 450);
}

const turnLine = () => {
  if (G.mode === "ai") return G.turn === P1 ? "Your turn." : "Chike is thinking.";
  if (G.mode === "online") return G.turn === G.me ? "Your turn." : "Waiting for your friend.";
  return NAMES[G.turn] + "’s turn.";
};

function paintHud(){
  $("s1").textContent = G.scores[0]; $("s2").textContent = G.scores[1];
  if (G.mode === "ai"){ $("n1").textContent = "You · Cyan"; $("n2").textContent = "Chike · Sunny"; }
  else if (G.mode === "online"){
    $("n1").textContent = (G.me === P1 ? "You" : "Friend") + " · Cyan";
    $("n2").textContent = (G.me === P2 ? "You" : "Friend") + " · Sunny";
  } else { $("n1").textContent = "Cyan"; $("n2").textContent = "Sunny"; }
  const dot = $("turnDot");
  dot.className = "dot " + (G.turn === P1 ? "p1" : "p2"); dot.textContent = G.turn === P1 ? "O" : "X";
  $("turnText").textContent = G.over ? "Round over" : turnLine().replace(/\.$/, "");
  $("turn").hidden = $("hudBot").hidden;
  const mine = canIPlay();
  $("bDrop").disabled = !mine; $("bLeft").disabled = G.over; $("bRight").disabled = G.over;
}

function endRound(winner){
  if (!G.over) return;
  const dot = $("winDot");
  if (!winner){
    dot.className = "big"; dot.style.background = "#fff"; dot.textContent = "=";
    $("tWin").textContent = "It’s a tie!"; $("winSub").textContent = "The board is full. Nobody got four in a row.";
  } else {
    dot.className = "big"; dot.style.background = winner === P1 ? "var(--cyan)" : "var(--sun)"; dot.textContent = winner === P1 ? "O" : "X";
    const me = G.mode === "ai" ? winner === P1 : (G.mode === "online" ? winner === G.me : null);
    $("tWin").textContent = G.mode === "local" ? NAMES[winner] + " wins!" : me ? "You win!" : (G.mode === "ai" ? "Chike wins!" : "Your friend wins!");
    $("winSub").textContent = "Four in a row.";
  }
  say($("tWin").textContent);
  /* the round's result: a winning tune for a win this screen cheers for, a soft one when Chike or the friend far away wins */
  if (!winner) sfx("match", { pitch: 0.9, volume: 0.6 });
  else if (cheers(winner)) sfx("win");
  else sfx("lose", { volume: 0.5 });
  /* shown in the top bar, not over the board, so everyone can see the finished board and the green line */
  MODALS.forEach((m) => { $(m).hidden = m !== "mWin"; });
  paintGhost();
  setTimeout(() => { const f = $("wAgain"); if (f) f.focus(); }, 30);
}

function startRound(){
  clearTimers();
  clearBoardMeshes();
  G.board = newBoard(); G.moves = []; G.over = false; G.thinking = false;
  /* the player who went second goes first in the next round */
  G.turn = G.round % 2 === 0 ? P1 : P2;
  paintHud(); select(3);
  say("New round. " + turnLine());
  if (G.mode === "ai" && G.turn === P2) chikeTurn();
}
function startMatch(mode, me){
  G.mode = mode; G.me = me || P1; G.scores = [0, 0]; G.round = 0;
  sfx(mode === "online" ? "good" : "start");                    /* online, the match starts when the friend joins: a cheer for that */
  closeModals(); $("hudBot").hidden = false;
  startRound();
  if (mode === "ai") homeView();
  paintHud();
}
function toMenu(){
  clearTimers(); netLeave();
  clearBoardMeshes(); G.over = true; G.moves = []; G.board = newBoard();
  $("hudBot").hidden = true; $("turn").hidden = true; note("");
  if (ghost) ghost.visible = false;
  showModal("mMenu", "mAi");
}

/* ---------------- menus ---------------- */
const MODALS = ["mMenu", "mOnlineMenu", "mWait", "mWin"];
const anyModal = () => MODALS.some((id) => !$(id).hidden) || !$("nogl").hidden;
function closeModals(){ MODALS.forEach((id) => { $(id).hidden = true; }); setInert(false); paintGhost(); }
function setInert(on){ ["hudTop", "hudBot"].forEach((id) => { if (on) $(id).setAttribute("inert", ""); else $(id).removeAttribute("inert"); }); }
function showModal(id, focusId){
  MODALS.forEach((m) => { $(m).hidden = m !== id; });
  setInert(true);
  if (ghost) ghost.visible = false;
  setTimeout(() => { const f = $(focusId); if (f) f.focus(); }, 30);
}

/* menu buttons click; starting a match or a new round plays its own sound */
["lvEasy", "lvSmart", "mOnline", "oBack", "oHost", "oJoin", "bCancel", "bCopy", "wMenu", "bMenu", "bCam"].forEach((id) => $(id).addEventListener("click", () => sfx("click")));
$("lvEasy").onclick = () => { G.level = "easy";$("lvEasy").setAttribute("aria-pressed", "true"); $("lvSmart").setAttribute("aria-pressed", "false"); };
$("lvSmart").onclick = () => { G.level = "smart"; $("lvSmart").setAttribute("aria-pressed", "true"); $("lvEasy").setAttribute("aria-pressed", "false"); };
$("mAi").onclick = () => startMatch("ai");
$("mLocal").onclick = () => startMatch("local");
$("mOnline").onclick = () => { $("oErr").textContent = ""; showModal("mOnlineMenu", "oHost"); };
$("oBack").onclick = () => showModal("mMenu", "mOnline");
$("wAgain").onclick = () => {
  G.round++;
  if (G.mode === "online") netSend({ t: "again", round: G.round });
  sfx("start");
  closeModals(); startRound();
};
$("wMenu").onclick = toMenu;
$("bMenu").onclick = toMenu;
$("bCam").onclick = () => { G.userMoved = false; homeView(); };
/* the Sound on/off button sits beside Reset the view, a square like it */
if (window.CCSSound) $("bCam").after(CCSSound.button({ compact: true, className: "sq" }));
$("bLeft").onclick = () => moveSel(G.sel - 1);
$("bRight").onclick = () => moveSel(G.sel + 1);
$("bDrop").onclick = tryDrop;
$("oCode").addEventListener("input", (e) => { e.target.value = typedRoomCode(e.target.value); });
$("oCode").addEventListener("keydown", (e) => { if (e.key === "Enter"){ e.preventDefault(); $("oJoin").click(); } });
$("bCancel").onclick = () => { netLeave(); showModal("mOnlineMenu", "oHost"); };
$("bCopy").onclick = async () => {
  const code = NET.code;
  try { await navigator.clipboard.writeText(code); note("Code copied.", false); return; } catch (e) { /* blocked: select it so Ctrl+C works */ }
  try { const r = document.createRange(); r.selectNodeContents($("codeShow")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { /* ignore */ }
  note("Press Ctrl+C (or Cmd+C) to copy the code.");
};

/* ---------------- playing online ----------------
   Rooms are live only. They use Supabase Realtime broadcast, so nothing is saved anywhere: no accounts,
   no names, no chat. The host is Cyan and goes first; the match ends when either player leaves.
   A match code takes a friend for 3 hours after it was made ("closed" says so), and every message longer
   than ROOM_MSG_MAX, or not shaped like ours, is ignored (security review SEC-14). */
const NET = { sb: null, ch: null, id: "", code: "", role: "", peer: "", last: 0, hb: 0, taken: false, hostSeen: "", started: false, madeAt: 0, closed: false };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function loadScript(src){ return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("load")); document.head.appendChild(s); }); }
/* The 3D library: pinned on unpkg first, then the copy on this site. (A sealed frame can always reach unpkg;
   the site's own copy is the fallback if that is ever down.) */
const LIB_SOURCES = [
  ["https://unpkg.com/three@0.128.0/build/three.min.js", "https://unpkg.com/three@0.128.0/examples/js/controls/OrbitControls.js"],
  ["/assets/vendor/three.min.js", "/assets/vendor/three-orbit-controls.js"],
];
async function loadLibs(){
  for (const [core, controls] of LIB_SOURCES){
    try { await loadScript(core); await loadScript(controls); if (window.THREE && THREE.OrbitControls) return true; }
    catch (e) { /* try the next source */ }
  }
  return false;
}
async function netClient(){
  if (NET.sb) return NET.sb;
  if (!window.supabase){
    try { await loadScript("/assets/vendor/supabase.js"); }
    catch (e) { await loadScript("https://unpkg.com/@supabase/supabase-js@2.112.4/dist/umd/supabase.js"); }
  }
  /* its own anonymous client: it never touches the site's sign-in */
  NET.sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, realtime: { params: { eventsPerSecond: 20 } } });
  return NET.sb;
}
function netSend(p){
  if (!NET.ch) return;
  p.i = NET.id;
  try { const r = NET.ch.send({ type: "broadcast", event: "g", payload: p }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* offline */ }
}
async function netOpen(code){
  const sb = await netClient();
  return new Promise((ok, no) => {
    const ch = sb.channel("g4-room-" + code, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "g" }, (e) => netOn(e.payload));
    const to = setTimeout(() => no(new Error("timeout")), 9000);
    ch.subscribe((st) => {
      if (st === "SUBSCRIBED"){ clearTimeout(to); ok(ch); }
      else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT"){ clearTimeout(to); no(new Error(st)); }
    });
  });
}
async function netDrop(ch){ try { if (NET.sb && ch) await NET.sb.removeChannel(ch); } catch (e) { /* already gone */ } }
function netReset(){ clearInterval(NET.hb); NET.ch = null; NET.code = ""; NET.role = ""; NET.peer = ""; NET.taken = false; NET.hostSeen = ""; NET.started = false; NET.madeAt = 0; NET.closed = false; }
async function netLeave(){
  const ch = NET.ch;
  if (ch){ netSend({ t: "bye" }); }
  netReset();
  await netDrop(ch);
}
function netBeat(){
  clearInterval(NET.hb);
  NET.last = Date.now();
  NET.hb = setInterval(() => {
    netSend({ t: "beat" });
    if (NET.started && Date.now() - NET.last > 14000) friendLeft();
  }, 2000);
}
function friendLeft(){
  if (!NET.started) return;
  netLeave();
  clearTimers(); G.over = true;
  closeModals(); $("hudBot").hidden = true; $("turn").hidden = true;
  $("oErr").textContent = "Your friend left the match.";
  sfx("bad", { volume: 0.45 });
  showModal("mOnlineMenu", "oHost");
  say("Your friend left the match.");
}
/* BEGIN room-safety (security review SEC-14: longer codes, rooms that close, short messages) */
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   /* no I, O, 0 or 1, so nothing looks alike */
const ROOM_CODE_LEN = 8;                                     /* 32^8 codes: 40 bits, made by crypto */
const ROOM_MAX_MS = 3 * 60 * 60 * 1000;                      /* a room takes new players for 3 hours */
const ROOM_MSG_MAX = 512;                                    /* a message longer than this is ignored */
function makeRoomCode(){
  const b = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LEN));
  let c = ""; for (let i = 0; i < b.length; i++) c += ROOM_ALPHABET[b[i] & 31];
  return c;
}
function readRoomCode(s){
  const c = String(s == null ? "" : s).toUpperCase().replace(/[\s-]+/g, "");
  return c.length === ROOM_CODE_LEN && /^[A-HJ-NP-Z2-9]+$/.test(c) ? c : null;
}
function formatRoomCode(c){ return c.slice(0, 4) + " " + c.slice(4); }
function roomClosed(madeAt, now){ return !(madeAt > 0) || now - madeAt >= ROOM_MAX_MS; }
function msgTooBig(p, max){ let n; try { n = JSON.stringify(p).length; } catch (e){ return true; } return !(n <= (max || ROOM_MSG_MAX)); }
function clampNum(v, lo, hi, d){ v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
/* END room-safety */
/* what the code box shows: only the code's letters and numbers, in capitals, a space after the first 4 */
function typedRoomCode(s){
  const c = String(s == null ? "" : s).toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, ROOM_CODE_LEN);
  return c.length > 4 ? c.slice(0, 4) + " " + c.slice(4) : c;
}
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, "0")).join("");

function netOn(m){
  if (!m || typeof m !== "object" || msgTooBig(m) || typeof m.i !== "string" || !/^[0-9a-f]{16}$/.test(m.i) || m.i === NET.id || typeof m.t !== "string") return;
  if (NET.peer && m.i !== NET.peer && m.t !== "join" && m.t !== "who") return;
  if (NET.peer && m.i === NET.peer) NET.last = Date.now();
  /* the code takes a friend for 3 hours after it was made; a friend already playing stays */
  const late = NET.role === "host" && !NET.peer && roomClosed(NET.madeAt, Date.now());
  switch (m.t){
    case "who": if (NET.role === "host") netSend(NET.peer && m.i !== NET.peer ? { t: "full", to: m.i } : late ? { t: "closed", to: m.i } : { t: "hi" }); break;
    case "hi": if (NET.role === "host") NET.taken = true; else if (!NET.hostSeen) NET.hostSeen = m.i; break;
    case "join":
      if (NET.role !== "host") break;
      if (NET.peer && NET.peer !== m.i){ netSend({ t: "full", to: m.i }); break; }
      if (late){ netSend({ t: "closed", to: m.i }); break; }
      NET.peer = m.i; NET.last = Date.now(); NET.started = true;
      netSend({ t: "start", to: m.i });
      startMatch("online", P1);
      break;
    case "full": if (m.to === NET.id) NET.full = true; break;
    case "closed": if (m.to === NET.id){ if (NET.role === "host") NET.taken = true; else NET.closed = true; } break;
    case "start": if (m.to === NET.id && NET.role === "guest" && !NET.started){ NET.peer = m.i; NET.started = true; NET.last = Date.now(); NET.gotStart = true; } break;
    case "move": {
      if (!NET.started || G.mode !== "online" || G.over) break;
      const col = m.col, n = m.n;
      if (!Number.isInteger(col) || col < 0 || col >= COLS || !Number.isInteger(n)) break;
      if (G.turn === G.me) break;
      if (n < G.moves.length) break;
      if (n > G.moves.length){ netSend({ t: "sync" }); break; }
      play(col, G.turn);
      break;
    }
    case "sync": netSend({ t: "state", round: G.round, moves: G.moves.slice(), scores: G.scores.slice() }); break;
    case "state": {
      if (!Array.isArray(m.moves) || m.moves.length <= G.moves.length || m.moves.length > ROWS * COLS || G.over) break;
      if (!m.moves.every((c) => Number.isInteger(c) && c >= 0 && c < COLS)) break;
      for (let k = G.moves.length; k < m.moves.length; k++) if (!G.over) play(m.moves[k], G.turn);
      break;
    }
    case "again":
      if (G.mode === "online" && G.over && m.round === G.round + 1){
        G.round = m.round; sfx("start"); closeModals(); startRound(); note("Your friend started a new round.");
      }
      break;
    case "bye": friendLeft(); break;
    default: break;
  }
}
const oErr = (t) => { $("oErr").textContent = t; };
const failText = { timeout: "Couldn’t reach the game server. Check your connection and try again.", load: "Couldn’t load online play. Check your connection and try again." };

$("oHost").onclick = async () => {
  oErr(""); $("oHost").disabled = true; $("oHost").textContent = "Getting a code…";
  try {
    NET.id = rid();
    for (let i = 0; i < 6; i++){
      const code = makeRoomCode();
      const ch = await netOpen(code);
      NET.ch = ch; NET.code = code; NET.role = "host"; NET.peer = ""; NET.taken = false; NET.started = false; NET.madeAt = 0;
      netSend({ t: "who" }); await sleep(900);
      if (NET.taken){ NET.ch = null; await netDrop(ch); continue; }          /* someone already hosts this code */
      NET.madeAt = Date.now();
      netBeat();
      $("codeShow").textContent = formatRoomCode(code);
      $("waitText").textContent = "Give this code to your friend. They choose Play online with a friend, then Join.";
      showModal("mWait", "bCopy");
      return;
    }
    oErr("Couldn’t find a free code. Try again.");
  } catch (e) {
    netReset(); oErr(failText[e && e.message] || "Couldn’t start an online match. Try again.");
  } finally { $("oHost").disabled = false; $("oHost").textContent = "Get a match code"; }
};

$("oJoin").onclick = async () => {
  const code = readRoomCode($("oCode").value);
  if (!code){ oErr("Type the 8 letters and numbers your friend gave you."); $("oCode").focus(); return; }
  oErr(""); $("oJoin").disabled = true;
  try {
    NET.id = rid();
    const ch = await netOpen(code);
    NET.ch = ch; NET.code = code; NET.role = "guest"; NET.peer = ""; NET.hostSeen = ""; NET.full = false; NET.closed = false; NET.gotStart = false; NET.started = false;
    netSend({ t: "who" });
    for (let t = 0; t < 12 && !NET.hostSeen && !NET.full && !NET.closed; t++) await sleep(300);
    if (NET.full){ await netLeave(); oErr("That match already has two players."); return; }
    if (NET.closed){ await netLeave(); oErr("That room is closed now. Ask your friend to make a new room."); return; }
    if (!NET.hostSeen){ await netLeave(); oErr("There’s no match with that code. Check the letters and numbers and try again."); return; }
    NET.peer = NET.hostSeen;
    netSend({ t: "join" });
    for (let t = 0; t < 14 && !NET.gotStart && !NET.full && !NET.closed; t++) await sleep(300);
    if (NET.full){ await netLeave(); oErr("That match already has two players."); return; }
    if (NET.closed){ await netLeave(); oErr("That room is closed now. Ask your friend to make a new room."); return; }
    if (!NET.gotStart){ await netLeave(); oErr("Your friend didn’t answer. Ask them to try again."); return; }
    netBeat();
    startMatch("online", P2);
  } catch (e) {
    await netLeave(); oErr(failText[e && e.message] || "Couldn’t join. Try again.");
  } finally { $("oJoin").disabled = false; }
};
window.addEventListener("pagehide", () => { if (NET.ch) netSend({ t: "bye" }); });

/* ---------------- go ---------------- */
loadLibs().then((ok) => {
  $("mLoad").hidden = true;
  if (!ok){ $("nogl").hidden = false; return; }
  if (initScene()){
    wirePointer();
    homeView();
    select(3);
    showModal("mMenu", "mAi");
    frame();
  }
});
window.__g4 = { G, NET, play, startMatch, select, tryDrop };
})();
</script>
</body>
</html>
$g4code$, 'bytes', 84632))
on conflict (id) do update set data = excluded.data, updated_at = now();

insert into portal_entries (id, data)
values ('portal-gravity-four', $g4entry${"id":"portal-gravity-four","layout":"game","title":"Gravity 4","slug":"chikes-gravity-four","description":"A 3D chip-dropping game made just for newsletter members. Drop your chips, beat Chike, or challenge a friend online. Then learn how to make your own game with AI!","category":"New games","publishedAt":"2026-10-26","cover":{"src":"assets/games/gravity-four-loop.gif","alt":"Chike smiling at his computer while playing Gravity 4, then laughing and pointing at the board, in a looping animation."},"coverStill":"assets/games/gravity-four.webp","body":"","aiPromptTip":"Gemini, Claude and ChatGPT are AI helpers that follow instructions. The clearer your words, the better your game! If something isn’t right, just tell it what to change, like “make the board green” or “add a fun sound when someone wins.”","vocabWord":"gravity","vocabSay":"GRAV-ih-tee · noun","vocabMeaning":"The invisible pull that brings things down to the ground.","vocabExample":"In this game, gravity pulls your chip down to the lowest empty spot in the column!","howToPlay":["Pick who to play against: Chike, a friend on the same screen, or a friend far away with a 6-digit code.","Pick a column, then press Drop (or click the board). Your chip falls to the lowest empty spot!","Be the first to line up 4 chips in a row: across, up and down, or on a slant.","Block your friend by dropping a chip where they need one.","Drag the board to spin it and look around. On a keyboard, use the arrow keys to move and Enter to drop.","Win a round, then press Play again!"],"aiPromptTitle":"Make your own Gravity 4 game","aiPrompt":"🎮 Chike's Gravity 4!\nMake a fun 3D chip-dropping game in one HTML file.\n\n🌟 How to win:\n• Make a board with 7 columns and 6 rows.\n• Line up 4 chips in a row to win! The row can go across, up and down, or on a slant.\n• When I drop a chip, it falls and bounces like a real coin. I can't drop another chip until it stops.\n• Please don't add any sounds or music.\n\n🕹️ 3 ways to play:\n1. Vs. Computer: a smart player that tries to win and to block me.\n2. 2 Players: me and a friend on the same screen.\n3. Play Online: a friend far away joins with a special 6-digit code.\n\n🎨 How it looks:\n• A cool 3D board with holes.\n• Bright blue \"O\" chips and yellow \"X\" chips.\n• A see-through chip shows where my chip will land.\n• The 4 winning chips glow!\n• Menus and buttons that work on phones, tablets and computers, so I can pick a mode, type a code, see whose turn it is, and play again.","gameMode":"launch","gameLabel":"Play Gravity 4","gameId":"","privateGameId":"gravity-four","privateGameKb":52,"gamePath":"","bookId":"","bookMode":"launch","bookPath":"","buttonLabel":"","buttonUrl":"","textFirst":"after","gallery":[],"email":{"on":true,"subject":"A new game, just for you: Chike’s Gravity 4","preview":"Drop chips, line up four. Play against Chike or a friend.","message":"We made a new game for our newsletter family: Chike’s Gravity 4.\n\nDrop your chips and line up four in a row. Play against Chike, take turns on one screen, or share a code and play a friend online.","button":"Play now"},"adminNote":"Members-only game. Its code lives in portal_game_files, not on the site. Cover picture is set. Review it, then Publish.","status":"draft"}$g4entry$::jsonb)
on conflict (id) do nothing;

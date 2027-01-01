/* Circuit Explorer: the AR page (/ar/float-the-board/). Owner, 2026-11-30: "build it" (host Chike, Corey drops in to
   cheer; Engineering; "Make it float"; Save a picture on; a "Join free" line for visitors on the activity page).
   Spec docs/superpowers/specs/2026-11-30-float-the-board-design.md; look docs/mockups/float-the-board, parts 3-11.

   Four ways in, offered by what the device can do (pathsFor): the printed card (MindAR image tracking), the table
   (WebXR hit test), and always the full activity with no camera (three.js); "See it in your room" (model-viewer) is
   an extra to look at. A grown-up check comes before anything turns the camera on (afterGrownUpCheck). The rules of
   the parts, the words and the challenge are assets/lib/floatBoard.js; who a summary goes to is report.js.
   Never the name of the real board's maker. No made-up sounds: only Heart's recorded voice, at 80%. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  PARTS, COPY, QUIZ, HINTS, ORDER, bandFor, newChallenge, tapPart, pressButton, whatIf, buildSummary,
  pathsFor, fallbackFrom, viewOnlyAvailable,
} from "/assets/lib/floatBoard.js";
import { grownUpQuestion, playingFromStored, dayKey } from "/assets/lib/progress.js";
import { W, SPOT, RING, PIN_LABELS, CURRENT_PATH } from "./layout.js";
import { makeReporter, reportedConcepts, followUpSummary } from "./report.js";
import { makeGrownUpGate } from "./gate.js";

/* ---- the page's settings ---- */
const Q = new URLSearchParams(location.search);
const PREVIEW = Q.get("preview") === "1";
const CODE = /^[0-9a-f]{32}$/.test(Q.get("k") || "") ? Q.get("k") : "";
const GRADE_PARAM = /^[0-6]$/.test(Q.get("grade") || "") ? Number(Q.get("grade")) : null;
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const FN = "https://wdctkfhwygwwulipwnys.supabase.co/functions/v1/kid-progress";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndkY3RrZmh3eWd3d3VsaXB3bnlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgwMTUzNjUsImV4cCI6MjEwMzU5MTM2NX0.5KraVohURHNDx-n0mb6o3egJPf1KkpecBSz8fMRlQcI";
const BASE = "/assets/ar/float-the-board/";
const VOICE = BASE + "voice/";
const CARD_PAGE = "/ar/float-the-board/card.html";
const IMG = { chike: "/assets/characters/poses/web/chike-wave.webp", corey: "/assets/characters/poses/web/corey-cheer.webp" };
const BREAK_MS = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BAND_LABEL = { k1: "Grades K-1", g23: "Grades 2-3", g45: "Grades 4-5" };
const GRADE_WORDS = ["Kindergarten", "1st grade", "2nd grade", "3rd grade", "4th grade", "5th grade", "6th grade"];
const LABEL = Object.fromEntries(PARTS.map((p) => [p.id, p.label]));
const SHORT = { power: "Power", resistor: "Resistor", led: "LED", ground: "Ground" };
const KIND = ["Not that one yet. Try another part.", "Good try! Think about where electricity goes next.", "Almost! Which part comes next?"];

const $ = (id) => document.getElementById(id);
const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (name) => '<i data-lucide="' + name + '" aria-hidden="true"></i>';
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : "s-" + Date.now().toString(16) + "-" + Math.random().toString(16).slice(2, 14));

/* ---- state ---- */
const S = {
  phase: "boot",            /* boot, start, check, choose, play, finish */
  step: "explore",          /* explore, challenge, built, wait, lit, whatif, whatif-out, whatif-back */
  band: null, grade: null, name: "", avatar: "", child: "", session: "", codeDead: false,
  path: "", playedPath: "", found: false, note: "", sel: null, ev: null, kind: 0,
  ch: null, challengeStarted: false, reachedFinish: false, sessionId: newId(),
  quiz: null, saved: "", overlay: "", playMs: 0, check: null, checkMsg: "", turn: 0, tilt: 0,
};
let CAPS = { camera: false, webxrAR: false, webgl: false };
let REPORTER = makeReporter({ post });
const gate = makeGrownUpGate({ ask: askGrownUp });

/* ---- calls ---- */
function call(body, opts = {}) {
  return fetch(FN, { method: "POST", keepalive: !!opts.keepalive, headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => r.json()).catch(() => ({ ok: false, error: "network" }));
}
/** The summary's call. Going away (pagehide, the tab hidden), it goes by navigator.sendBeacon as plain text, which needs
    no preflight and still arrives after the page is gone (kid-progress reads the body as JSON whatever its type); the
    public key rides in the address, as the beacon can't send headers. Else, or if the beacon is refused, a keepalive
    call. */
function post(body, opts = {}) {
  if (opts.keepalive && navigator.sendBeacon) {
    try {
      if (navigator.sendBeacon(FN + "?apikey=" + KEY, new Blob([JSON.stringify(body)], { type: "text/plain" }))) return Promise.resolve({ ok: true, beacon: true });
    } catch (_e) { /* the call below */ }
  }
  return call(body, opts);
}

/* ---- voice: Heart's recordings only, at 80% ---- */
let VOICE_NOW = null;
function say(key) {
  stopVoice();
  /* off until the family chooses sound: the site's one setting (owner, 2026-12-20) */
  try { if (localStorage.getItem("ccs-sound") !== "on") return; } catch (_e) { return; }
  try {
    const a = new Audio(VOICE + key + ".mp3");
    a.volume = 0.8;
    VOICE_NOW = a;
    a.play().catch(() => {});
  } catch (_e) { /* no voice: the words are on screen */ }
}
function stopVoice() { if (VOICE_NOW) { try { VOICE_NOW.pause(); } catch (_e) {} VOICE_NOW = null; } }
function announce(text) { const l = $("live"); if (l) { l.textContent = ""; setTimeout(() => { l.textContent = text; }, 30); } }

/* ---- what the device can do ---- */
async function detectCaps() {
  let webgl = false, camera = false, webxrAR = false;
  try { const c = document.createElement("canvas"); webgl = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (_e) {}
  try {
    if (window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      const d = await navigator.mediaDevices.enumerateDevices();       /* lists kinds without asking for the camera */
      camera = d.some((x) => x.kind === "videoinput");
    }
  } catch (_e) {}
  try { if (navigator.xr && navigator.xr.isSessionSupported) webxrAR = await navigator.xr.isSessionSupported("immersive-ar"); } catch (_e) {}
  return { camera, webxrAR, webgl };
}

/* ======================================================================================================
   The board in 3D: one model shared by every way in, with its rings, numbers, glows and the moving current
   ====================================================================================================== */
let BOARD = null;
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function sprite(tex, w, h, at, order = 10) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
  s.scale.set(w, h, 1); s.position.set(at[0], at[1], at[2]); s.renderOrder = order;
  return s;
}
const ringTex = (sel) => canvasTex(128, 128, (x) => {
  x.lineWidth = sel ? 14 : 8;
  x.strokeStyle = sel ? "#1E2226" : "#ffffff"; x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = sel ? "#F2C230" : "#1273B0"; x.lineWidth = sel ? 8 : 5; if (!sel) x.setLineDash([14, 10]);
  x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke();
});
const glowTex = (inner, outer) => canvasTex(128, 128, (x) => {
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(0.55, outer); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
});
const chipTex = (n) => canvasTex(96, 96, (x) => {
  x.fillStyle = "#F2C230"; x.strokeStyle = "#1E2226"; x.lineWidth = 7;
  x.beginPath(); x.arc(48, 48, 40, 0, Math.PI * 2); x.fill(); x.stroke();
  x.fillStyle = "#1E2226"; x.font = "800 50px 'Plus Jakarta Sans', system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(n), 48, 52);
});
const pillTex = (text, dark) => canvasTex(256, 80, (x, w, h) => {
  x.fillStyle = dark ? "#1E2226" : "#ffffff"; x.strokeStyle = "#1E2226"; x.lineWidth = 6;
  const r = 34; x.beginPath(); x.moveTo(4 + r, 4); x.arcTo(w - 4, 4, w - 4, h - 4, r); x.arcTo(w - 4, h - 4, 4, h - 4, r); x.arcTo(4, h - 4, 4, 4, r); x.arcTo(4, 4, w - 4, 4, r); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = dark ? "#ffffff" : "#1E2226"; x.font = "800 40px 'Plus Jakarta Sans', system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, w / 2, h / 2 + 2);
});
const up = (p, dz) => W(p[0], p[1], p[2] + dz);

async function loadBoard() {
  if (BOARD) return BOARD;
  const gltf = await new GLTFLoader().loadAsync(BASE + "board.glb");
  const model = gltf.scene;
  model.traverse((o) => { if (o.isMesh && o.material) { o.material.flatShading = true; o.material.needsUpdate = true; } });
  const node = (n) => model.getObjectByName(n);
  const ledMats = [];
  node("led").traverse((o) => { if (o.isMesh && o.material && o.material.name === "led") { o.material = o.material.clone(); ledMats.push(o.material); } });
  const fx = new THREE.Group();
  const holder = new THREE.Group(), float = new THREE.Group(), spin = new THREE.Group();
  spin.add(model); spin.add(fx); float.add(spin); holder.add(float);

  const rings = {}, sels = {}, nums = {}, glows = {};
  const ringT = ringTex(false), selT = ringTex(true), hintT = glowTex("rgba(143,227,240,.95)", "rgba(143,227,240,.45)");
  for (const p of PARTS) {
    const d = RING[p.id] * 2 / 52 * 1.1;
    rings[p.id] = sprite(ringT, d, d, W(...SPOT[p.id]), 11);
    sels[p.id] = sprite(selT, d * 1.08, d * 1.08, W(...SPOT[p.id]), 12);
    glows[p.id] = sprite(hintT, d * 2, d * 2, W(...SPOT[p.id]), 9);
    fx.add(rings[p.id], sels[p.id], glows[p.id]);
  }
  ORDER.forEach((id, i) => { nums[id] = sprite(chipTex(i + 1), 0.09, 0.09, up(SPOT[id], RING[id] + 2.6), 13); fx.add(nums[id]); });
  const ledGlow = sprite(glowTex("rgba(255,122,92,.85)", "rgba(255,154,110,.35)"), 0.36, 0.36, up(SPOT.led, 0.2), 8);
  const ledOver = sprite(glowTex("rgba(255,255,255,1)", "rgba(255,210,90,.55)"), 0.62, 0.62, up(SPOT.led, 0.4), 8);
  const tags = { button: sprite(pillTex("Input", true), 0.16, 0.05, up(SPOT.button, 7), 14), led: sprite(pillTex("Output", true), 0.17, 0.05, up(SPOT.led, 8), 14) };
  const pins = PIN_LABELS.map(([x, t, y]) => sprite(pillTex(t, false), 0.13, 0.04, W(x, y, 2.6), 14));
  fx.add(ledGlow, ledOver, tags.button, tags.led, ...pins);

  /* the current: little dots running along the path, or (motion off) the path lit up, steady */
  const path = new THREE.CurvePath();
  const pts = CURRENT_PATH.map((p) => new THREE.Vector3(...W(p[0], p[1], p[2] + 0.4)));
  for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  const lit = new THREE.Mesh(new THREE.TubeGeometry(path, 160, 0.006, 5, false), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: REDUCED ? 0.95 : 0.45 }));
  const dots = [];
  const dotGeo = new THREE.SphereGeometry(0.011, 8, 6), dotMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(dotGeo, dotMat); dots.push(m); }
  const current = new THREE.Group(); current.add(lit); if (!REDUCED) dots.forEach((d) => current.add(d));
  fx.add(current);

  BOARD = { holder, float, spin, model, fx, node, ledMats, rings, sels, nums, glows, ledGlow, ledOver, tags, pins, current, path, dots, capY: node("button_cap").position.y, capTarget: 0, turnNow: 0 };
  paintBoard();
  return BOARD;
}

/** Shows what the board looks like for the moment: the rings to tap, the picked part, numbers on the connected
    parts, the soft hint glow (never blinking), the LED off, on or too bright, the current, and What if?'s wire. */
function paintBoard() {
  const B = BOARD; if (!B) return;
  const st = S.step, ch = S.ch;
  const explore = PREVIEW || (S.phase === "play" && st === "explore");
  for (const p of PARTS) {
    B.rings[p.id].visible = explore && S.sel !== p.id;
    B.sels[p.id].visible = explore && S.sel === p.id;
    B.glows[p.id].visible = false;
  }
  const connected = ch ? (ch.built ? 4 : ch.step) : 0;
  ORDER.forEach((id, i) => { B.nums[id].visible = !explore && (st === "challenge" || st === "built") && i < connected; });
  if (st === "challenge" && ch && ch.hintPart) B.glows[ch.hintPart].visible = true;
  if (st === "wait") B.glows.button.visible = true;
  const led = PREVIEW ? (S.sel === "led" ? "on" : "off")
    : st === "built" || st === "lit" || st === "whatif" || st === "whatif-back" || S.phase === "finish" ? "on" : st === "whatif-out" ? "over" : "off";
  for (const m of B.ledMats) {
    if (led === "on") { m.emissive.set(0xff4a2e); m.emissiveIntensity = 1.4; m.color.set(0xff6a55); }
    else if (led === "over") { m.emissive.set(0xfff2c4); m.emissiveIntensity = 2.4; m.color.set(0xfff7e2); }
    else { m.emissive.set(0x000000); m.emissiveIntensity = 0; m.color.set(0xa9423b); }
  }
  B.ledGlow.visible = led === "on"; B.ledOver.visible = led === "over";
  B.current.visible = st === "built" || st === "lit" || st === "whatif" || st === "whatif-back";
  const removed = !!(ch && ch.removed);
  B.node("resistor").visible = !removed; B.node("bypass").visible = removed;
  B.capTarget = st === "lit" ? -1.1 / 52 : 0;
  B.tags.button.visible = B.tags.led.visible = st === "lit";
  B.pins.forEach((p) => { p.visible = S.band === "g45" && (explore || st === "challenge"); });
}

/** Every frame: the gentle float (none with motion off), the turn and tilt easing to a stop, the current moving. */
let LAST_T = 0;
function animateBoard(t) {
  const B = BOARD; if (!B) return;
  const dt = Math.min(0.1, LAST_T ? (t - LAST_T) / 1000 : 0); LAST_T = t;
  const ease = REDUCED ? 1 : 1 - Math.exp(-dt * 7);
  B.float.position.y = REDUCED ? 0 : Math.sin(t / 1000 * Math.PI * 2 / 8.4) * 0.012;
  B.turnNow += ((S.turn * Math.PI / 6) - B.turnNow) * ease;
  B.spin.rotation.y = B.turnNow;
  const cap = B.node("button_cap");
  cap.position.y += (B.capY + B.capTarget - cap.position.y) * (REDUCED ? 1 : 1 - Math.exp(-dt * 12));
  if (B.current.visible && !REDUCED) {
    const n = B.dots.length, u0 = (t / 1000 * 0.18) % 1;
    B.dots.forEach((d, i) => { d.position.copy(B.path.getPointAt((u0 + i / n) % 1)); });
  }
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.4));
  const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(0.6, 1.6, 1.2); scene.add(d);
}

/** The part a tap hit, from the meshes under the pointer (a hit on the button's cap is the button). */
const RAY = new THREE.Raycaster();
function partAt(ndc, camera, ray) {
  if (!BOARD) return null;
  if (ray) RAY.set(ray.origin, ray.direction); else RAY.setFromCamera(ndc, camera);
  const hits = RAY.intersectObject(BOARD.model, true);
  for (const h of hits) {
    let o = h.object;
    while (o) { if (LABEL[o.name]) return o.name; o = o.parent; }
  }
  /* a near miss still counts: the closest part's spot within its ring */
  let best = null, bestD = Infinity;
  for (const p of PARTS) {
    const at = new THREE.Vector3(...W(...SPOT[p.id])); BOARD.spin.localToWorld(at);
    const d = RAY.ray.distanceToPoint(at);
    if (d < RING[p.id] / 52 * 1.2 * BOARD.holder.scale.x && d < bestD) { best = p.id; bestD = d; }
  }
  return best;
}
const ndcOf = (ev, el) => { const r = el.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };

/* ======================================================================================================
   The ways in
   ====================================================================================================== */
let RUN = null;       /* the running way in: { stop() } */
function stopAll() {
  if (RUN) { try { RUN.stop(); } catch (_e) {} RUN = null; }
  const st = $("stage"); st.innerHTML = ""; st.onclick = null;
  $("app").classList.remove("xr");
}

/** No camera: the board on the screen, turned with buttons (taps only), the whole activity. */
async function startNocam(note) {
  stopAll();
  S.path = "nocam"; S.playedPath = S.playedPath || "nocam"; S.found = true; S.note = note || "";
  await loadBoard();
  const stage = $("stage");
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); addLights(scene);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 20);
  const B = BOARD; B.holder.position.set(0, 0, 0); B.holder.rotation.set(0, 0, 0); B.holder.scale.setScalar(1); scene.add(B.holder);
  const fit = () => {
    const w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + "px"; renderer.domElement.style.height = h + "px";
    camera.aspect = w / h;
    /* far enough back for the whole board, a little higher on the screen so the words below don't cover it */
    const v = THREE.MathUtils.degToRad(camera.fov), hv = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
    /* on a narrow phone, room for the turn buttons at the right */
    const dist = Math.max((camera.aspect < 0.8 && !PREVIEW ? 0.72 : 0.6) / Math.tan(hv / 2), 0.46 / Math.tan(v / 2)) * (PREVIEW ? 1.3 : 1.04);
    const el = [0.95, 0.6][S.tilt] || 0.95;
    camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist);
    camera.lookAt(0, 0.02, 0.02);
    const panel = document.querySelector(".arpanel");
    liftTo = panel ? Math.min(0.3, (panel.offsetHeight + 20) / h / 2) : 0.16;
    if (liftNow < 0 || REDUCED) liftNow = liftTo;
    size = [w, h];
    camera.setViewOffset(w, h, 0, h * liftNow, w, h);
    camera.updateProjectionMatrix();
  };
  /* when the words below change size the board eases up or down to stay in view (decelerating, never a jump) */
  let liftTo = 0.16, liftNow = -1, size = [1, 1], lastT = 0;
  fit();
  const onResize = () => fit();
  window.addEventListener("resize", onResize);
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.1, lastT ? (t - lastT) / 1000 : 0); lastT = t;
    if (Math.abs(liftTo - liftNow) > 0.0005) {
      liftNow += (liftTo - liftNow) * (1 - Math.exp(-dt * 6));
      camera.setViewOffset(size[0], size[1], 0, size[1] * liftNow, size[0], size[1]); camera.updateProjectionMatrix();
    }
    animateBoard(t); renderer.render(scene, camera);
  });
  stage.onclick = (ev) => { const id = partAt(ndcOf(ev, renderer.domElement), camera); if (id) onPart(id); };
  RUN = { refit: fit, stop() { renderer.setAnimationLoop(null); window.removeEventListener("resize", onResize); scene.remove(B.holder); renderer.dispose(); } };
  goPlay();
}

/** The card: MindAR finds the printed picture and the board floats over it. If the camera can't start (no camera,
    the grown-up or the browser said no), it goes quietly to the no-camera activity with one calm line. */
const CARD_START_MS = 20000;    /* a camera or tracker that hasn't started by then never will: no camera instead */
async function startCardAR() {
  stopAll();
  S.path = "card"; S.found = false; S.note = "";
  goPlay();
  let mind = null, anchor = null;
  /* the way out exists before the camera starts: "Play without the camera" (or leaving) while it is still starting
     turns it off, and a start that finishes after that is turned off at once */
  const killCamera = () => {
    if (!mind) return;
    try { mind.renderer.setAnimationLoop(null); } catch (_e) {}
    try { mind.stop(); } catch (_e) {}
    try { const v = mind.video; if (v && v.srcObject) v.srcObject.getTracks().forEach((t) => t.stop()); } catch (_e) {}
    try { if (anchor && BOARD) anchor.group.remove(BOARD.holder); mind.renderer.dispose(); } catch (_e) {}
  };
  const run = { stop: killCamera };
  RUN = run;
  try {
    await loadBoard();
    if (RUN !== run) return;
    const { MindARThree } = await import("/assets/vendor/mind-ar/1.2.5/mindar-image-three.prod.js");
    if (RUN !== run) return;
    const stage = $("stage");
    mind = new MindARThree({ container: stage, imageTargetSrc: BASE + "target.mind", uiLoading: "no", uiScanning: "no", uiError: "no", filterMinCF: 0.0001, filterBeta: 0.001 });
    addLights(mind.scene);
    anchor = mind.addAnchor(0);
    const B = BOARD;
    B.holder.rotation.set(Math.PI / 2, 0, 0); B.holder.scale.setScalar(0.8); B.holder.position.set(0, 0, 0.12);
    anchor.group.add(B.holder);
    anchor.onTargetFound = () => { S.found = true; render(); };
    anchor.onTargetLost = () => { S.found = false; render(); };
    let timer = 0;
    await Promise.race([mind.start(), new Promise((_ok, no) => { timer = setTimeout(() => no(new Error("the camera took too long")), CARD_START_MS); })]);
    clearTimeout(timer);
    if (RUN !== run) { killCamera(); return; }
    S.playedPath = "card";
    const { renderer, scene, camera } = mind;
    renderer.setAnimationLoop((t) => { animateBoard(t); renderer.render(scene, camera); });
    stage.onclick = (ev) => { if (!S.found) return; const id = partAt(ndcOf(ev, renderer.domElement), camera); if (id) onPart(id); };
    const m = mind;
    run.pause = () => { try { m.renderer.setAnimationLoop(null); m.stop(); } catch (_e) {} };
    run.resume = () => { m.start().then(() => { if (RUN === run) m.renderer.setAnimationLoop((t) => { animateBoard(t); m.renderer.render(m.scene, m.camera); }); }).catch(() => {}); };
    render();
  } catch (_e) {
    killCamera();
    if (RUN !== run) return;                                /* the child already picked another way */
    RUN = null;
    if (fallbackFrom("card", "denied", CAPS) === "nocam") startNocam("The camera is off for this site. You can still play without it.");
  }
}

/** The table: WebXR finds a flat spot; a tap places the board there, later taps pick parts. If it can't start it
    falls back to the card (there is a camera), else to no camera. */
async function startSurfaceAR() {
  stopAll();
  S.path = "surface"; S.found = false; S.note = "";
  let session = null;
  try {
    await loadBoard();
    session = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root: $("app") } });
    $("app").classList.add("xr");
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local");
    $("stage").appendChild(renderer.domElement);
    const scene = new THREE.Scene(); addLights(scene);
    const camera = new THREE.PerspectiveCamera();
    const reticle = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8fe3f0 }));
    reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
    await renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace("viewer");
    const hitSource = await session.requestHitTestSource({ space: viewer });
    const B = BOARD; B.holder.rotation.set(0, 0, 0); B.holder.scale.setScalar(0.3);
    let placed = false;
    S.playedPath = "surface";
    /* taps on the words and buttons over the camera are not taps on the table */
    $("ui").addEventListener("beforexrselect", (e) => e.preventDefault());
    session.addEventListener("select", (ev) => {
      if (!placed) {
        if (!reticle.visible) return;
        B.holder.position.setFromMatrixPosition(reticle.matrix); B.holder.position.y += 0.06;
        scene.add(B.holder); placed = true; reticle.visible = false; S.found = true; render();
        return;
      }
      const pose = ev.frame && ev.frame.getPose(ev.inputSource.targetRaySpace, renderer.xr.getReferenceSpace());
      if (!pose) return;
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
      const origin = new THREE.Vector3().setFromMatrixPosition(m);
      const dir = new THREE.Vector3(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(m)).normalize();
      const id = partAt(null, null, { origin, direction: dir });
      if (id) onPart(id);
    });
    session.addEventListener("end", () => { if (RUN && RUN.session === session) { RUN = null; startNocam(); } });
    renderer.setAnimationLoop((t, frame) => {
      if (frame && !placed) {
        const hits = frame.getHitTestResults(hitSource);
        if (hits.length) { const p = hits[0].getPose(renderer.xr.getReferenceSpace()); reticle.visible = true; reticle.matrix.fromArray(p.transform.matrix); }
        else reticle.visible = false;
      }
      animateBoard(t); renderer.render(scene, camera);
    });
    RUN = { session, stop() { const s = this.session; this.session = null; renderer.setAnimationLoop(null); try { s.end(); } catch (_e) {} scene.remove(B.holder); renderer.dispose(); } };
    goPlay();
  } catch (_e) {
    try { if (session) session.end(); } catch (_x) {}
    if (fallbackFrom("surface", "unsupported", CAPS) === "card") gate.afterGrownUpCheck(() => startCardAR());
    else startNocam("The camera is off for this site. You can still play without it.");
  }
}

/** See it in your room: model-viewer, just to look (its own AR button), never the activity. */
async function startViewOnly() {
  stopAll();
  S.path = "view"; S.phase = "view"; render();
  try {
    await import("/assets/vendor/model-viewer/3.5.0/model-viewer.min.js");
    $("stage").innerHTML = '<model-viewer src="' + BASE + 'board.glb" alt="The Pico-style board and its breadboard strip" ar ar-modes="webxr scene-viewer quick-look" ar-placement="floor" shadow-intensity="0.6" camera-orbit="0deg 55deg auto"' + (REDUCED ? "" : " auto-rotate") + ' interaction-prompt="none"></model-viewer>';
  } catch (_e) { backToChoose(); }
}
function backToChoose() { stopAll(); S.path = ""; S.phase = "choose"; render(); }

/* ======================================================================================================
   The flow
   ====================================================================================================== */
function goPlay() { S.phase = "play"; render(); }

/** The grown-up check (ask() of the gate): resolves true on the right tap, false for "Play without the camera". */
let CHECK_DONE = null;
function askGrownUp() {
  return new Promise((resolve) => {
    CHECK_DONE = resolve;
    S.check = grownUpQuestion(Math.random); S.checkMsg = ""; S.phase = "check"; render();
  });
}

function letsGo() {
  if (!S.band) return;
  S.playMs = 0;
  const ways = pathsFor(CAPS);
  if (ways.length === 1) { startNocam(); return; }                     /* no camera here: straight to the activity */
  gate.afterGrownUpCheck(() => { S.phase = "choose"; render(); }).then((r) => {
    if (r !== null) return;
    if (S.backing) { S.backing = false; S.phase = "start"; render(); } else startNocam();
  });
}

function onPart(id) {
  if (S.overlay) return;
  if (PREVIEW || S.step === "explore") {
    S.sel = id;
    if (S.band === "k1") say(id);
    announce(LABEL[id] + ". " + partWords(id));
    render(); return;
  }
  if (S.step === "challenge" || S.step === "wait") {
    const before = S.ch;
    const r = tapPart(S.ch, id, Date.now());
    S.ch = r.state; S.ev = r.event;
    if (r.event === "off_order") { S.kind = (S.kind + 1) % KIND.length; announce(KIND[S.kind]); }
    if (r.event === "hint") { say("hint-" + S.ch.hintPart); announce("So close! " + HINTS[S.ch.hintPart]); }
    if (r.event === "next") announce(LABEL[id] + " connected.");
    if (r.event === "built") { S.step = "built"; announce("You made a circuit!"); }
    if (r.event === "lit") { S.step = "lit"; announce("Input, then output: it lit up!"); }
    if (r.event === "repeat" && before === S.ch) announce(LABEL[id] + " is already connected.");
    render();
  }
}
const partWords = (id) => (S.band === "k1" ? COPY.k1[id].text : (COPY[S.band] || COPY.g23)[id].text);

function startChallenge() {
  stopVoice();
  S.sel = null; S.step = "challenge"; S.ch = newChallenge(S.band, Date.now()); S.ev = null;
  S.challengeStarted = true;
  if (S.band === "k1") say("challenge");
  render();
}
function next() {
  if (S.step === "built") { S.step = "wait"; S.ev = null; S.ch = { ...S.ch, hintPart: null }; }
  else if (S.step === "lit") { if (S.band === "g45") S.step = "whatif"; else return finish(); }
  render();
}
function press() {
  const r = pressButton(S.ch, Date.now());
  S.ch = r.state;
  if (r.event === "lit") { S.step = "lit"; announce("Input, then output: it lit up!"); }
  render();
}
function doWhatIf(action) {
  const r = whatIf(S.ch, action, Date.now());
  S.ch = r.state;
  if (r.event === "too_bright") S.step = "whatif-out";
  if (r.event === "safe") S.step = "whatif-back";
  render();
}

function finish() {
  stopVoice();
  S.overlay = "";
  S.reachedFinish = true;
  if (!S.ch) S.ch = newChallenge(S.band, Date.now());
  const n = QUIZ[S.band].choices.length;
  const order = [...Array(n).keys()];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  S.quiz = { order, tried: [], first: null, done: false, msg: "" };
  S.phase = "finish";
  if (RUN && RUN.pause) RUN.pause();
  if (S.band === "k1") say("quiz-k1");
  if (!REPORTER.canSave) S.saved = "guest";
  render();
}
function pickQuiz(i) {
  const Qz = QUIZ[S.band], q = S.quiz;
  if (q.done || q.tried.includes(i)) return;
  const given = Qz.choices[i];
  if (q.first === null) q.first = given;
  if (i === Qz.answer) { q.done = true; q.msg = ""; announce("Yes! " + given); sendSummary(); }
  else { q.tried.push(i); q.msg = "Not quite. " + Qz.hint; announce(q.msg); }
  render();
}

/** The one summary of this session (report.js decides if and where it goes). */
function sendSummary({ leaving = false } = {}) {
  if (PREVIEW || !S.ch || !S.band) return "none";
  const Qz = QUIZ[S.band];
  const quiz = S.quiz && S.quiz.first !== null ? { qid: Qz.qid, given: S.quiz.first, correct: S.quiz.first === Qz.choices[Qz.answer] } : null;
  let summary = buildSummary(S.ch, { band: S.band, path: S.playedPath || "nocam", sessionId: S.sessionId, quiz, finished: S.reachedFinish });
  /* a summary already went when the tab was hidden, and the child came back and finished: the finish goes once more,
     as a new session holding only what wasn't counted yet (the quiz, the done mark, ideas reached since) */
  if (REPORTER.sent && !leaving && S.reachedFinish && !S.followedUp && REPORTER.canSave) {
    S.followedUp = true;
    summary = followUpSummary(summary, S.counted || [], newId());
    S.sessionId = summary.sessionId;
    REPORTER = makeReporter({ code: S.codeDead ? "" : CODE, session: S.session, child: S.child, post });
  }
  const r = REPORTER.send(summary, { leaving });
  if (r.state === "sent" && !S.counted) S.counted = reportedConcepts(summary);
  if (r.state === "guest") S.saved = "guest";
  if (r.state === "sent") {
    S.saved = "saving";
    r.done.then((res) => {
      S.saved = res && res.ok ? "saved" : res && (res.error === "invalid_code" || res.error === "not_found") ? "guest" : "error";
      if (!leaving) render();
    }, () => { S.saved = "error"; if (!leaving) render(); });
  }
  return r.state;
}

function playAgain() {
  stopVoice();
  S.sessionId = newId(); REPORTER = makeReporter({ code: S.codeDead ? "" : CODE, session: S.session, child: S.child, post });
  S.ch = null; S.challengeStarted = false; S.reachedFinish = false; S.quiz = null; S.saved = ""; S.step = "explore"; S.sel = null; S.playMs = 0;
  S.counted = null; S.followedUp = false;
  if (RUN && RUN.resume) RUN.resume();
  if (S.path) goPlay(); else startNocam();
}
function leave() {
  stopVoice();
  if (S.challengeStarted && !REPORTER.sent) sendSummary({ leaving: true });
  stopAll();
  const fromSite = document.referrer && document.referrer.indexOf(location.origin) === 0;
  if (fromSite && history.length > 1) history.back(); else location.href = "/";
}

/* the break: after 5 minutes of play (never a clock on screen), the camera pauses and a card asks for a rest */
setInterval(() => {
  if (PREVIEW || S.phase !== "play" || S.overlay || document.visibilityState !== "visible") return;
  S.playMs += 1000;
  if (S.playMs >= BREAK_MS) openBreak("break");
}, 1000);
function openBreak(kind) {
  S.overlay = kind; stopVoice();
  if (RUN && RUN.pause) RUN.pause();
  render();
  const b = document.querySelector(".dim .btn"); if (b) b.focus();
}
function keepGoing() { S.overlay = ""; S.playMs = 0; if (RUN && RUN.resume) RUN.resume(); render(); }

/* leaving mid-challenge: the summary goes once, as the page goes away */
window.addEventListener("pagehide", () => {
  if (PREVIEW || !S.challengeStarted) return;
  sendSummary({ leaving: true });
});
/* on a phone the usual way out is switching apps, and the browser may close the tab later without a pagehide: the
   summary goes when the tab is hidden too (once; a finish after coming back sends only what is new, sendSummary) */
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && !PREVIEW && S.challengeStarted) sendSummary({ leaving: true });
});

/* Save a picture: the board alone (never the camera picture), drawn here and saved on this device only */
async function savePicture() {
  await loadBoard();
  const size = 1080;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false); r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); addLights(scene);
  const copy = BOARD.spin.clone(true);
  copy.rotation.set(0, 0, 0); scene.add(copy);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 20); cam.position.set(0, 1.45, 1.6); cam.lookAt(0, 0, 0.03);
  r.render(scene, cam);
  const c = document.createElement("canvas"); c.width = size; c.height = size;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, size, size); g.addColorStop(0, "#CFE4EC"); g.addColorStop(0.6, "#F0E7D2"); g.addColorStop(1, "#FFF6E2");
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  x.drawImage(r.domElement, 0, 40);
  x.fillStyle = "#1E2226"; x.font = "800 64px 'Plus Jakarta Sans', system-ui, sans-serif"; x.textAlign = "center";
  x.fillText(S.name ? S.name + " lit it up!" : "I lit it up!", size / 2, 120);
  x.font = "700 34px 'Plus Jakarta Sans', system-ui, sans-serif"; x.fillText("Circuit Explorer, Chike's Creative Space", size / 2, size - 60);
  r.dispose();
  c.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "circuit-explorer.png";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, "image/png");
}

/* ======================================================================================================
   Drawing the screens
   ====================================================================================================== */
const K1_ICON = {
  light: '<svg viewBox="0 0 60 60"><circle cx="30" cy="24" r="22" fill="#FFB3A5" opacity=".6"/><path d="M18 34 L18 22 A12 12 0 0 1 42 22 L42 34 Z" fill="#E8392E" stroke="#1E2226" stroke-width="3"/><rect x="15" y="34" width="30" height="6" rx="2" fill="#E8392E" stroke="#1E2226" stroke-width="3"/><path d="M24 40 V54 M36 40 V50" stroke="#1E2226" stroke-width="3" stroke-linecap="round"/><ellipse cx="25" cy="22" rx="3" ry="5" fill="#fff" opacity=".7"/></svg>',
  plug: '<svg viewBox="0 0 60 60"><rect x="16" y="20" width="28" height="20" rx="4" fill="#2F8F4E" stroke="#1E2226" stroke-width="3"/><path d="M24 20 V10 M36 20 V10" stroke="#1E2226" stroke-width="4" stroke-linecap="round"/><path d="M30 40 C30 50 44 50 46 56" fill="none" stroke="#D6453B" stroke-width="5" stroke-linecap="round"/><path d="M31 24 L26 31 H33 L28 37" fill="none" stroke="#F2C230" stroke-width="3" stroke-linejoin="round"/></svg>',
  home: '<svg viewBox="0 0 60 60"><path d="M10 30 L30 12 L50 30" fill="none" stroke="#1E2226" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><rect x="16" y="28" width="28" height="22" fill="#CFE4EC" stroke="#1E2226" stroke-width="3"/><rect x="26" y="36" width="8" height="14" fill="#4A5157"/><path d="M4 56 H56" stroke="#4A5157" stroke-width="4" stroke-linecap="round"/></svg>',
  shield: '<svg viewBox="0 0 60 60"><path d="M4 30 H14 M46 30 H56" stroke="#8C939A" stroke-width="4" stroke-linecap="round"/><rect x="14" y="22" width="32" height="16" rx="8" fill="#D9B98A" stroke="#1E2226" stroke-width="3"/><rect x="20" y="22" width="4" height="16" fill="#7A4A23"/><rect x="28" y="22" width="4" height="16" fill="#22262A"/><rect x="36" y="22" width="4" height="16" fill="#C9A23A"/></svg>',
  hand: '<svg viewBox="0 0 60 60"><rect x="10" y="30" width="40" height="18" rx="4" fill="#3E464C" stroke="#1E2226" stroke-width="3"/><ellipse cx="30" cy="30" rx="13" ry="6" fill="#E8B220" stroke="#1E2226" stroke-width="3"/><path d="M17 30 V22 A13 6 0 0 1 43 22 V30" fill="#F6D35E" stroke="#1E2226" stroke-width="3"/><path d="M30 4 V14 M18 8 L22 15 M42 8 L38 15" stroke="#1273B0" stroke-width="3" stroke-linecap="round"/></svg>',
  grid: '<svg viewBox="0 0 60 60"><rect x="6" y="14" width="48" height="32" rx="4" fill="#F3EFE6" stroke="#1E2226" stroke-width="3"/><path d="M10 19 H50" stroke="#D6453B" stroke-width="2"/><path d="M10 41 H50" stroke="#1273B0" stroke-width="2"/>' + [0, 1, 2, 3, 4, 5, 6].map((i) => [24, 30, 36].map((y) => '<circle cx="' + (13 + i * 5.7) + '" cy="' + y + '" r="1.8" fill="#A39C8E"/>').join("")).join("") + '</svg>',
};
const PART_ICON = { power: "plug-zap", ground: "arrow-down-to-line", resistor: "shield", led: "lightbulb", button: "toggle-right", strip: "grip" };

function topBar(opts = {}) {
  if (PREVIEW) return "";
  return '<div class="artop">'
    + '<button class="rb" type="button" data-act="' + (opts.back || "leave") + '" aria-label="' + (opts.back ? "Back" : "Close") + '">' + ic(opts.back ? "arrow-left" : "x") + '</button>'
    + (opts.title ? '<span class="ttl">Circuit Explorer</span>' : "")
    + (S.band ? '<span class="pill">' + ic("graduation-cap") + ' ' + E(BAND_LABEL[S.band]) + '</span>' : '<span class="pill" style="visibility:hidden"></span>')
    + (opts.pause ? '<button class="rb" type="button" data-act="pause" aria-label="Pause">' + ic("pause") + '</button>' : "")
    + '</div>';
}
const stillCard = () => '<div class="still"><span class="ic">' + ic("armchair") + '</span><span><b>Sit or stand still</b>while you use the camera. If you need to move, look up from the screen first.</span></div>';
const planRow = () => '<div class="plan"><span>' + ic("pointer") + 'Tap the parts</span><span>' + ic("lightbulb") + 'Light it up</span><span>' + ic("sticker") + 'Get a sticker</span></div>';

function startHTML() {
  const known = S.grade !== null && S.grade !== undefined && bandFor(S.grade);
  const hello = S.name ? "Hi, " + E(S.name) + "! Let's make a board float and light it up." : S.avatar && known ? "Ready when you are! Let's make a board float and light it up." : known ? "Hi there! Let's make a board float and light it up." : "Hi there! Which grade are you in?";
  const bands = known ? "" : '<div class="bands" role="group" aria-label="Your grade">'
    + [["k1", "K-1", "Kinder, 1st"], ["g23", "2-3", "2nd, 3rd"], ["g45", "4-5", "4th, 5th"]].map(([b, l, s]) =>
      '<button type="button" data-act="band" data-band="' + b + '" aria-pressed="' + (S.band === b) + '">' + l + '<small>' + s + '</small></button>').join("") + '</div>';
  return topBar({ title: true })
    + '<section class="pg"><div class="col">'
    + '<div class="host"><img src="' + IMG.chike + '" alt="Chike waving"><div class="bubble">' + hello + (known || S.name ? '<small>I build gadgets. This one is my favorite.</small>' : "") + '</div></div>'
    + (S.name && known ? '<div class="gradeline">Playing as ' + E(S.name) + ' &middot; ' + E(GRADE_WORDS[S.grade] || "") + '</div>'
      : S.avatar ? '<div class="gradeline"><img class="gradeline__av" src="/assets/avatars/' + S.avatar + '.webp" alt="Your picture"> This one is yours</div>' : "")
    + bands + planRow() + stillCard()
    + (REPORTER.canSave ? "" : '<p class="small center">Playing as a guest. Nothing is saved.</p>')
    + '<button class="btn sun big push" type="button" data-act="go"' + (S.band ? "" : " disabled") + '>' + ic("play") + ' Let\'s go</button>'
    + '</div></section>';
}

function checkHTML() {
  const c = S.check;
  return topBar({ back: "check-back" })
    + '<section class="pg"><div class="col">'
    + '<div class="card2"><span class="eyebrow">A quick grown-up check</span><h2>Grown-ups: is it OK to use the camera?</h2>'
    + (S.checkMsg ? '<p class="msg" role="status">' + E(S.checkMsg) + '</p>' : '<p>Tap the answer. Then your phone asks to use the camera. The picture stays on this phone. Nothing is recorded or sent.</p>')
    + '<div class="mq" aria-label="' + c.a + ' times ' + c.b + '">' + c.a + ' &times; ' + c.b + ' =</div>'
    + '<div class="choices4">' + c.choices.map((n) => '<button class="btn" type="button" data-act="check" data-n="' + n + '">' + n + '</button>').join("") + '</div></div>'
    + '<div class="or">or</div>'
    + '<button class="btn big cyan" type="button" data-act="check-no">' + ic("pointer") + ' Play without the camera</button>'
    + '</div></section>';
}

function chooseHTML() {
  const ways = pathsFor(CAPS);
  const who = S.name ? "How do you want to play, " + E(S.name) + "?" : "How do you want to play?";
  const W8 = {
    card: ['scan-line', 'I have the card', 'Point the camera at the printed card.', "way-card"],
    surface: ['move-3d', 'Put it on the table', 'No card needed. Find a flat spot.', "way-surface"],
    nocam: ['pointer', 'Play without the camera', 'Tap and turn the board on the screen.', "way-nocam"],
  };
  return topBar({ back: "to-start" })
    + '<section class="pg"><div class="col">'
    + '<div class="say"><img class="av" src="' + IMG.chike + '" alt=""><div style="font-weight:800;font-size:1.1rem;line-height:1.25;padding-top:6px">' + who + '</div></div>'
    + ways.map((w, i) => '<button type="button" class="choice' + (i === 0 ? " main" : "") + '" data-act="' + W8[w][3] + '"><span class="ic">' + ic(W8[w][0]) + '</span><span><b>' + W8[w][1] + '</b><small>' + W8[w][2] + '</small></span><span class="go">' + ic("chevron-right") + '</span></button>').join("")
    + (ways.includes("card") && !ways.includes("surface") ? '<div class="notecard">No card? Tap <b>I have the card</b> anyway: it shows the picture on screen, so you can print it or open it big on another screen.</div>' : "")
    + (viewOnlyAvailable(CAPS) ? '<button type="button" class="extra push" data-act="way-view">' + ic("box") + ' See it in your room (just to look)</button>' : "")
    + '</div></section>';
}

function stepsHTML() {
  const list = ["Explore", "Challenge"].concat(S.band === "g45" ? ["What if?"] : [], ["Finish"]);
  const now = S.step === "explore" ? 0 : ["challenge", "built", "wait", "lit"].includes(S.step) ? 1 : 2;
  return '<div class="steps" aria-label="Steps">' + list.map((l, i) => '<span class="' + (i < now ? "done" : i === now ? "now" : "") + '"' + (i === now ? ' aria-current="step"' : "") + '>' + l + '</span>').join("") + '</div>';
}
function partsRow(label) {
  const connected = S.ch ? (S.ch.built ? 4 : S.ch.step) : 0;
  return '<div class="parts" role="group" aria-label="' + E(label || "The parts") + '">' + PARTS.map((p) => {
    const on = S.step !== "explore" && ORDER.indexOf(p.id) > -1 && ORDER.indexOf(p.id) < connected;
    return '<button type="button" data-act="part" data-part="' + p.id + '" aria-pressed="' + (S.sel === p.id) + '"' + (on ? ' class="on"' : "") + '>' + E(p.label) + '</button>';
  }).join("") + '</div>';
}
function partCardHTML(id) {
  const band = S.band || "g23";
  if (band === "k1") {
    const w = COPY.k1[id];
    return '<div class="row" style="gap:12px;flex-wrap:nowrap"><span class="bigic">' + K1_ICON[w.icon] + '</span>'
      + '<div><p class="k1line">' + E(w.text) + '</p><div class="spoken">' + ic("volume-2") + ' Chike is saying it</div></div></div>'
      + '<div class="row between" style="margin-top:9px"><button type="button" class="listen" data-act="hear" data-key="' + id + '">' + ic("rotate-ccw") + ' Hear it again</button><button type="button" class="btn sun" data-act="got-it">Got it</button></div>';
  }
  const w = COPY[band][id];
  return '<div class="ph"><span class="ic2">' + ic(PART_ICON[id]) + '</span>' + E(w.title || LABEL[id]) + '</div>'
    + '<p>' + E(w.text) + '</p>'
    + (band === "g45" && w.pins ? '<div class="pinchips">' + w.pins.map((p) => '<span>' + E(p) + '</span>').join("") + '</div>' : "")
    + '<div class="row between" style="margin-top:9px"><button type="button" class="listen" data-act="hear" data-key="' + band + "-" + id + '">' + ic("volume-2") + ' Listen</button>'
    + (PREVIEW ? '<button type="button" class="btn" data-act="got-it">Close</button>' : '<button type="button" class="btn sun" data-act="got-it">Got it</button>') + '</div>';
}

function panelHTML() {
  const st = S.step;
  if (PREVIEW) {
    if (S.sel) return '<div class="arpanel">' + partCardHTML(S.sel) + '</div>';
    /* inside the activity page, its own heading already says "Tap a part to learn". A picked child's grade comes in the
       address, so the grade choice is not shown then (owner, 2026-11-30: "no need to show the grade if the child have
       been select already") */
    const pickGrade = !bandFor(GRADE_PARAM);
    return '<div class="arpanel">' + (window.self === window.top ? '<p class="t">' + ic("pointer") + ' Tap a part to learn</p>' : pickGrade ? '<p class="small" style="margin:0 0 4px">Words for grades</p>' : "")
      + (pickGrade ? '<div class="bands" role="group" aria-label="Words for" style="margin:6px 0 4px">' + [["k1", "K-1"], ["g23", "2-3"], ["g45", "4-5"]].map(([b, l]) => '<button type="button" data-act="band" data-band="' + b + '" aria-pressed="' + (S.band === b) + '">' + l + '<small>grades</small></button>').join("") + '</div>' : "")
      + partsRow() + '</div>';
  }
  if (S.path === "card" && !S.found) {
    return '<div class="arpanel" style="top:calc(max(10px, env(safe-area-inset-top)) + 96px)"><p class="t">Point the camera at the card</p>'
      + '<p>Looking for this picture. No card? Print it, or open it big on another screen.</p>'
      + '<img class="target-pic" src="' + BASE + 'target.png" alt="The black and white card picture the camera looks for">'
      + '<div class="row" style="margin-top:10px"><button type="button" class="btn" data-act="bigger">' + ic("maximize-2") + ' Make it bigger</button><a class="btn" href="' + CARD_PAGE + '" target="_blank" rel="noopener">' + ic("printer") + ' Print the card</a></div>'
      + '<div class="or" style="margin-top:8px">or</div>'
      + '<button type="button" class="btn cyan big" data-act="way-nocam">' + ic("pointer") + ' Play without the camera</button></div>';
  }
  if (S.path === "surface" && !S.found) {
    return '<div class="arpanel"><p class="t">Find a flat spot</p><p>Move the phone slowly over a table. When the circle shows, tap to put the board there.</p>'
      + '<button type="button" class="btn cyan big" data-act="way-nocam">' + ic("pointer") + ' Play without the camera</button></div>';
  }
  let body = "";
  const chike = (html) => '<div class="say"><img class="av" src="' + IMG.chike + '" alt=""><span>' + html + '</span></div>';
  if (st === "explore") {
    body = S.sel ? partCardHTML(S.sel)
      : chike((S.path === "nocam" ? "" : "<b>There it is!</b> ") + "Tap any part to find out what it does.")
        + partsRow()
        + '<div class="row end" style="margin-top:8px"><button type="button" class="btn sun" data-act="challenge">' + ic("lightbulb") + ' Light it up</button></div>';
  } else if (st === "challenge") {
    const done = S.ch ? S.ch.step : 0;
    const fb = S.ev === "hint" ? chike("<b>So close!</b> " + E(HINTS[S.ch.hintPart]))
      : S.ev === "off_order" ? '<p role="status">' + E(KIND[S.kind]) + '</p>'
      : S.ev === "repeat" ? '<p role="status">That one is already connected.</p>' : "";
    body = '<p class="t">Light the LED! Tap power, resistor, LED, ground.</p>'
      + '<div class="ord">' + ORDER.map((id, i) => '<span class="' + (i < done ? "on" : "") + '"><i>' + (i + 1) + '</i>' + (i < done ? SHORT[id] : "?") + '</span>').join("") + '</div>'
      + fb + partsRow("Tap the parts in order")
      + '<div class="row end" style="margin-top:6px"><button type="button" class="listen" data-act="hear" data-key="challenge">' + ic("volume-2") + ' Listen</button></div>';
  } else if (st === "built") {
    body = '<p class="t">You made a circuit!</p><p>Electricity runs out of power, through the resistor and the LED, and back to ground.</p>'
      + '<div class="ord">' + ORDER.map((id, i) => '<span class="on"><i>' + (i + 1) + '</i>' + SHORT[id] + '</span>').join("") + '</div>'
      + '<div class="row end" style="margin-top:8px"><button type="button" class="btn sun" data-act="next">Next ' + ic("arrow-right") + '</button></div>';
  } else if (st === "wait") {
    const fb = S.ev === "hint" ? chike("<b>So close!</b> " + E(HINTS.button)) : S.ev === "off_order" ? '<p role="status">Press the yellow button.</p>' : "";
    body = '<p class="t">Now the board waits for you.</p><p>Press the yellow button to tell the board to turn the light on.</p>' + fb
      + '<button type="button" class="btn sun big" data-act="press">' + ic("toggle-right") + ' Press the button</button>';
  } else if (st === "lit") {
    body = '<div class="ord two" style="margin-top:0"><span class="on"><i>1</i>Input: you pressed</span><span class="on"><i>2</i>Output: it lit up</span></div>'
      + '<p style="margin-top:6px">The button is the input. The light is the output. That\'s how gadgets listen and answer!</p>'
      + '<div class="row end"><button type="button" class="btn sun" data-act="next">' + (S.band === "g45" ? "Next" : "Finish") + ' ' + ic("arrow-right") + '</button></div>';
  } else if (st === "whatif") {
    body = chike("<b>What if we take the resistor out?</b> Let's see what happens to the LED.")
      + '<button type="button" class="btn sun big" style="margin-top:9px" data-act="whatif-remove">' + ic("hand") + ' Take it out</button>';
  } else if (st === "whatif-out") {
    return '<div class="arpanel warn">' + stepsHTML()
      + '<div class="row" style="gap:8px;flex-wrap:nowrap;align-items:flex-start"><span class="rb" style="background:#fff;width:40px;height:40px;box-shadow:none">' + ic("info") + '</span><span><b>That\'s too much for the LED.</b> With only a wire, nothing slows the current, so too much rushes in. A real LED could burn out.</span></div>'
      + '<button type="button" class="btn sun big" style="margin-top:10px" data-act="whatif-replace">' + ic("undo-2") + ' Put it back</button></div>';
  } else if (st === "whatif-back") {
    body = '<p class="t">That\'s better.</p><p>The resistor limits the current, so the LED gets just enough. That\'s why almost every LED has one.</p>'
      + '<div class="row end"><button type="button" class="btn sun" data-act="finish">Finish ' + ic("arrow-right") + '</button></div>';
  }
  return '<div class="arpanel">' + stepsHTML() + body + '</div>';
}

function playHTML() {
  const cam = S.path === "card" || S.path === "surface";
  return (PREVIEW ? "" : topBar({ pause: true }))
    + (cam ? '<span class="camchip chip ink">' + ic("video") + ' Camera stays on this phone</span>' : "")
    + (S.path === "nocam" ? '<div class="turn" role="group" aria-label="Turn the board">'
      + '<button class="rb" type="button" data-act="turn" data-d="-1" aria-label="Turn left">' + ic("rotate-ccw") + '</button>'
      + '<button class="rb" type="button" data-act="turn" data-d="1" aria-label="Turn right">' + ic("rotate-cw") + '</button>'
      + '<button class="rb" type="button" data-act="tilt" aria-label="Tilt">' + ic("move-vertical") + '</button></div>' : "")
    + (S.note ? '<div class="note" role="status">' + ic("info") + '<span>' + E(S.note) + '</span><button type="button" data-act="note-x" aria-label="Close this note">' + ic("x") + '</button></div>' : "")
    + panelHTML()
    + overlayHTML();
}

function overlayHTML() {
  if (S.overlay === "bigger") {
    return '<div class="bigger" role="dialog" aria-label="The card picture, big"><img src="' + BASE + 'target.png" alt="The black and white card picture the camera looks for">'
      + '<p style="margin:0;font-weight:800">Point your phone at this screen. Turn the brightness up.</p>'
      + '<button type="button" class="btn" data-act="bigger-x">' + ic("minimize-2") + ' Close</button></div>';
  }
  if (S.overlay !== "break" && S.overlay !== "pause") return "";
  const cam = S.path === "card" || S.path === "surface";
  const rest = S.overlay === "break";
  return '<div class="dim" role="dialog" aria-modal="true" aria-labelledby="brk-h"><div class="card2">'
    + '<img src="' + IMG.chike + '" alt="">'
    + (cam ? '<span class="chip ink" style="margin:4px 0 6px">' + ic("pause") + ' Camera paused</span>' : "")
    + '<h2 id="brk-h">' + (rest ? "Time to rest your eyes and stretch" : "Paused") + '</h2>'
    + '<p>' + (rest ? "You've played for 5 minutes. Look at something far away, then wiggle your arms and shoulders." : "Take a rest whenever you like. Everything waits right here.") + '</p>'
    + '<div style="display:flex;flex-direction:column;gap:10px;margin-top:10px"><button type="button" class="btn sun big" data-act="keep-going">' + ic("play") + ' Keep going</button>'
    + '<button type="button" class="btn big" data-act="finish">' + ic("flag") + ' Finish</button></div></div></div>';
}

function finishHTML() {
  const Qz = QUIZ[S.band], q = S.quiz;
  const k1 = S.band === "k1";
  const pic = { LED: "light", Button: "hand", Resistor: "shield" };
  const choices = q.order.map((i) => {
    const right = q.done && i === Qz.answer, tried = q.tried.includes(i);
    return '<button type="button" data-act="quiz" data-i="' + i + '" class="' + (right ? "right" : tried ? "tried" : "") + '"' + (tried ? ' aria-disabled="true"' : "") + '>'
      + (right ? ic("check") : "") + (k1 && pic[Qz.choices[i]] ? '<span class="pic">' + K1_ICON[pic[Qz.choices[i]]] + '</span>' : "") + E(Qz.choices[i]) + '</button>';
  }).join("");
  const saved = S.saved === "saved" ? '<div class="saved" role="status">' + ic("circle-check") + ' Saved to ' + E(S.name ? S.name + "'s" : "your child's") + ' progress</div>'
    : S.saved === "guest" ? '<div class="saved guest" role="status">' + ic("user-round") + ' Played as a guest. Nothing is saved.</div>'
    : S.saved === "error" ? '<div class="saved guest" role="status">' + ic("wifi-off") + ' We couldn\'t save this time.</div>'
    : S.saved === "saving" ? '<div class="saved guest" role="status">Saving...</div>' : "";
  return topBar({})
    + '<section class="pg"><div class="col">'
    + '<div class="row" style="flex-wrap:nowrap;gap:12px"><div class="sticker"><img src="' + BASE + 'sticker.svg" alt="The Circuit maker sticker: the board with its LED lit"></div>'
    + '<div><h1 style="font-size:1.3rem;margin:0;line-height:1.2">You did it' + (S.name ? ", " + E(S.name) : "") + '!</h1><p style="margin:4px 0 0;font-size:.9rem">You earned the <b>Circuit maker</b> sticker.</p></div></div>'
    + '<div class="cheer"><img class="av" src="' + IMG.corey + '" alt="Corey cheering"><span>Corey: Wow, you lit it up! I love toys that glow.</span></div>'
    + '<div class="card2"><span class="eyebrow">One last question</span><p style="font-weight:800;font-size:1rem;margin:4px 0 9px">' + E(Qz.q) + '</p>'
    + (q.msg ? '<p class="msg" role="status">' + E(q.msg) + '</p>' : "")
    + '<div class="qz">' + choices + '</div>'
    + '<div class="row end" style="margin-top:8px"><button type="button" class="listen" data-act="hear" data-key="quiz-' + S.band + '">' + ic("volume-2") + ' ' + (k1 ? "Hear it again" : "Listen") + '</button></div></div>'
    + saved
    + '<div class="row push" style="gap:8px"><button type="button" class="btn" data-act="again">' + ic("rotate-ccw") + ' Play again</button>'
    + '<button type="button" class="btn" data-act="picture">' + ic("image-down") + ' Save a picture</button>'
    + '<button type="button" class="btn sun" data-act="leave" style="margin-left:auto">Done</button></div>'
    + '<p class="small">The picture stays on this device. Nothing is uploaded.</p>'
    + '</div></section>';
}

function viewHTML() {
  return '<div class="artop"><button class="rb" type="button" data-act="to-choose" aria-label="Back">' + ic("arrow-left") + '</button><span class="pill" style="margin-left:0">Just looking</span></div>'
    + '<div class="arpanel"><p class="t">The board in your room</p><p>Tap the button on the board picture to see it in your room, then move closer or walk around it. To tap the parts and light it up, go back and pick a way to play.</p>'
    + '<button type="button" class="btn sun" data-act="to-choose">' + ic("arrow-left") + ' Back to the activity</button></div>';
}

let LAST_VIEW = "";
function render() {
  const ui = $("ui");
  const view = S.phase === "start" ? startHTML() : S.phase === "check" ? checkHTML() : S.phase === "choose" ? chooseHTML()
    : S.phase === "play" ? playHTML() : S.phase === "finish" ? finishHTML() : S.phase === "view" ? viewHTML() : "";
  const key = S.phase + "|" + S.step + "|" + S.overlay;
  const keepFocus = document.activeElement && ui.contains(document.activeElement) && LAST_VIEW === key
    ? (document.activeElement.getAttribute("data-act") || "") + "|" + (document.activeElement.getAttribute("data-part") || document.activeElement.getAttribute("data-i") || document.activeElement.getAttribute("data-band") || "") : "";
  ui.innerHTML = view;
  $("app").classList.toggle("band", S.phase !== "play" || S.path === "nocam" || PREVIEW);
  $("stage").hidden = !(S.phase === "play" || S.phase === "view");
  if (window.lucide && window.lucide.createIcons) { try { window.lucide.createIcons(); } catch (_e) {} }
  paintBoard();
  if (RUN && RUN.refit) RUN.refit();
  if (keepFocus) {
    const [act, v] = keepFocus.split("|");
    const el = [...ui.querySelectorAll('[data-act="' + act + '"]')].find((x) => !v || [x.getAttribute("data-part"), x.getAttribute("data-i"), x.getAttribute("data-band")].includes(v));
    if (el) el.focus();
  } else if (LAST_VIEW !== key) {
    const first = ui.querySelector(".arpanel button, .pg button.btn.sun, .dim button, .bigger button");
    if (first && S.phase !== "start" && !PREVIEW) first.focus({ preventScroll: true });
  }
  LAST_VIEW = key;
}

/* ---- every tap on the words and buttons ---- */
const ACT = {
  band: (el) => { S.band = el.getAttribute("data-band"); render(); },
  go: () => letsGo(),
  check: (el) => {
    const n = Number(el.getAttribute("data-n"));
    if (n === S.check.answer) { const done = CHECK_DONE; CHECK_DONE = null; if (done) done(true); }
    else { S.check = grownUpQuestion(Math.random); S.checkMsg = "Not quite. Here is a new one."; render(); }
  },
  "check-no": () => { const done = CHECK_DONE; CHECK_DONE = null; if (done) done(false); else startNocam(); },
  "check-back": () => { const done = CHECK_DONE; CHECK_DONE = null; S.backing = true; if (done) done(false); else { S.backing = false; S.phase = "start"; render(); } },
  "to-start": () => { S.phase = "start"; render(); },
  "to-choose": () => backToChoose(),
  "way-card": () => gate.afterGrownUpCheck(() => startCardAR()),
  "way-surface": () => gate.afterGrownUpCheck(() => startSurfaceAR()),
  "way-nocam": () => startNocam(),
  "way-view": () => gate.afterGrownUpCheck(() => startViewOnly()),
  part: (el) => onPart(el.getAttribute("data-part")),
  hear: (el) => say(el.getAttribute("data-key")),
  "got-it": () => { stopVoice(); S.sel = null; render(); },
  challenge: () => startChallenge(),
  next: () => next(),
  press: () => press(),
  "whatif-remove": () => doWhatIf("remove"),
  "whatif-replace": () => doWhatIf("replace"),
  finish: () => finish(),
  quiz: (el) => pickQuiz(Number(el.getAttribute("data-i"))),
  again: () => playAgain(),
  picture: () => { savePicture(); },
  leave: () => leave(),
  pause: () => openBreak("pause"),
  "keep-going": () => keepGoing(),
  turn: (el) => { S.turn = Math.max(-3, Math.min(3, S.turn + Number(el.getAttribute("data-d")))); },
  tilt: () => { S.tilt = S.tilt ? 0 : 1; if (RUN && RUN.refit) RUN.refit(); },
  bigger: () => { S.overlay = "bigger"; render(); try { const b = document.querySelector(".bigger"); if (b && b.requestFullscreen) b.requestFullscreen().catch(() => {}); } catch (_e) {} },
  "bigger-x": () => { S.overlay = ""; try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_e) {} render(); },
  "note-x": () => { S.note = ""; render(); },
};
$("ui").addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el || !$("ui").contains(el)) return;
  const f = ACT[el.getAttribute("data-act")];
  if (f) { ev.preventDefault(); f(el); }
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && S.overlay === "bigger") ACT["bigger-x"]();
});

/* ---- the page keeps its files for the next time (sw.js CACHE_AR) ---- */
function keepFiles() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.getRegistration("/").then((reg) => reg || navigator.serviceWorker.register("/sw.js"))
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => { if (reg && reg.active) reg.active.postMessage("CACHE_AR"); })
    .catch(() => {});
}

/* ---- start ---- */
async function boot() {
  CAPS = await detectCaps();
  if (PREVIEW) {
    document.body.classList.add("preview");
    S.band = bandFor(GRADE_PARAM) || "g23";
    if (CAPS.webgl) startNocam(); else { S.phase = "play"; S.path = "nocam"; render(); }
    return;
  }
  if (CODE) {
    const r = await call({ action: "ar_link_info", code: CODE });
    /* a link code gives the child's avatar, never their nickname: anyone holding the link could see this page */
    if (r && r.ok) { S.avatar = /^[a-z-]{2,24}$/.test(String(r.avatar || "")) ? r.avatar : ""; S.grade = Number.isInteger(r.grade) ? r.grade : null; }
    else if (r && r.error === "invalid_code") S.codeDead = true;
  } else {
    /* a device signed in to the Family Portal, with a child picked in "Who's creating today?" */
    let session = "", picked = "";
    try { session = localStorage.getItem("ccs_portal_session") || ""; picked = playingFromStored(localStorage.getItem("ccs_playing_child"), dayKey(Date.now())); } catch (_e) {}
    if (session && UUID.test(picked)) {
      const r = await call({ action: "children", session });
      const kid = r && r.ok && Array.isArray(r.children) ? r.children.find((c) => c && c.id === picked) : null;
      if (kid) { S.session = session; S.child = kid.id; S.name = String(kid.name || "").trim(); S.grade = Number.isInteger(kid.grade) ? kid.grade : null; }
    }
  }
  REPORTER = makeReporter({ code: S.codeDead ? "" : CODE, session: S.session, child: S.child, post });
  if (GRADE_PARAM !== null && S.grade === null) S.grade = GRADE_PARAM;
  S.band = bandFor(S.grade);
  S.phase = "start";
  render();
  keepFiles();
}
boot();

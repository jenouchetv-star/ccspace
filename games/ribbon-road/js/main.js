// Ribbon Road: wires the town, the car, the camera and the controls together and runs the frame loop.
import * as THREE from "three";
import { buildGraph } from "./town.js";
import { makeCar, step, backOnRoad, mph } from "./drive.js";
import { buildScene } from "./scene.js";
import { makeModelCar, CARS, PAINTS, RIMS, RIM_STYLES, CALIPERS, LIGHTS, TINTS } from "./cars.js";
import { makeInput, NONE } from "./input.js";
import { routeFromCar } from "./route.js";
import { drawSpeedo, drawGps, drawCompass } from "./hud.js";

const $ = (id) => document.getElementById(id);
/* Saves on this device. A family-account game runs in the site's sealed frame, which has no storage of its own, so
   there it asks the site to keep one small save for it ({ ccsSave } messages, index.html); on its own it uses storage. */
const SAVE_GAME = "ribbon-road";
const hasStorage = (() => { try { localStorage.setItem("ccs-rr-probe", "1"); localStorage.removeItem("ccs-rr-probe"); return true; } catch (e) { return false; } })();
const save = await (async () => {
  if (hasStorage) {
    try { return JSON.parse(localStorage.getItem("ccs-game-save:" + SAVE_GAME) || "{}") || {}; } catch (e) { return {}; }
  }
  if (!window.parent || window.parent === window) return {};
  return new Promise((done) => {
    const t = setTimeout(() => { removeEventListener("message", on); done({}); }, 800);
    function on(ev) {
      const d = ev.data;
      if (!d || d.ccsSave !== "data" || d.game !== SAVE_GAME) return;
      clearTimeout(t); removeEventListener("message", on); done(d.data && typeof d.data === "object" ? d.data : {});
    }
    addEventListener("message", on);
    window.parent.postMessage({ ccsSave: "get", game: SAVE_GAME }, "*");
  });
})();
function keep(patch) {
  Object.assign(save, patch);
  if (hasStorage) { try { localStorage.setItem("ccs-game-save:" + SAVE_GAME, JSON.stringify(save)); } catch (e) { /* full: this visit only */ } }
  else if (window.parent && window.parent !== window) window.parent.postMessage({ ccsSave: "set", game: SAVE_GAME, data: save }, "*");
}
const savedQuality = ["low", "medium", "high"].includes(save.quality) ? save.quality : "medium";

const town = await (await fetch("/games/ribbon-road/data/town.json")).json();
const graph = buildGraph(town);

const cv = $("cv");
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: savedQuality !== "low", powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const world = buildScene(renderer, graph, town, { time: "day", quality: savedQuality });
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 4500);

const START = { node: "main-1st", heading: Math.PI / 2 };
let car = makeCar(graph, START.node, START.heading);
/* the garage: the car and its look, remembered on this device; cars unlock with stars (errands, Task 6) */
const stars = Math.max(0, parseInt(save.stars, 10) || 0);
const OPTS = { car: CARS, paint: PAINTS, rim: RIMS, rimStyle: RIM_STYLES, caliper: CALIPERS, light: LIGHTS, tint: TINTS };
const carLook = (() => {
  const saved = save.car && typeof save.car === "object" ? save.car : {};
  const out = {};
  for (const k in OPTS) out[k] = (OPTS[k].find((o) => o.id === saved[k]) || OPTS[k][0]).id;
  const c = CARS.find((o) => o.id === out.car);
  if (!c || c.stars > stars) out.car = CARS[0].id;
  return out;
})();
const pick = (k) => OPTS[k].find((o) => o.id === carLook[k]);
const player = makeModelCar(world.scene, { paint: pick("paint"), rim: pick("rim") });
function dressCar() {
  player.setPaint(pick("paint")); player.setRim(pick("rim")); player.setRimStyle(carLook.rimStyle);
  player.setCaliper(pick("caliper")); player.setLight(pick("light")); player.setTint(pick("tint"));
}
let modelLoading = player.setModel(pick("car")).then(dressCar).catch((e) => console.warn("car model", e));
const input = makeInput();

/* GPS destination: the library until errands arrive (Task 6) */
const lm = town.landmarks[0], ln = graph.nodes.get(lm.node);
let dest = { name: lm.name, node: lm.node, x: ln.x, z: ln.z }, route = null, routeAge = 1, fullMap = false;

let mode = "menu";   /* menu | how | garage | drive | pause */
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

/* chase camera: behind and above the car, lagging a little, wider at speed */
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3();
let camHeading = car.heading;
function chase(dt, snap) {
  const fwdHeading = car.speed < -1 ? car.heading : car.heading;
  camHeading += Math.atan2(Math.sin(fwdHeading - camHeading), Math.cos(fwdHeading - camHeading)) * (snap ? 1 : Math.min(1, dt * 4));
  const fx = Math.sin(camHeading), fz = -Math.cos(camHeading), back = 6.4 + Math.min(1.6, mph(car) / 40);
  want.set(car.x - fx * back, car.y + 2.35, car.z - fz * back);
  look.set(car.x + fx * 5, car.y + 1.1, car.z + fz * 5);
  if (snap) { camPos.copy(want); camLook.copy(look); }
  else { camPos.lerp(want, 1 - Math.exp(-dt * 7)); camLook.lerp(look, 1 - Math.exp(-dt * 10)); }
  camera.position.copy(camPos); camera.lookAt(camLook);
  const fov = 60 + 12 * Math.min(1, mph(car) / 70);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}

/* the start page shows the town slowly turning */
let orbit = 0;
function menuCamera(dt) {
  orbit += dt * 0.035;
  const cx = 230, cz = 40, R = 330;
  camera.position.set(cx + Math.cos(orbit) * R, 90, cz + Math.sin(orbit) * R);
  camera.lookAt(cx, 10, cz);
}

/* the garage camera: close to the car, slowly going round it */
let garOrbit = 0.6;
function garageCamera(dt) {
  garOrbit += dt * 0.25;
  const wide = innerWidth > 700, R = 7.2;
  camera.position.set(car.x + Math.cos(garOrbit) * R, car.y + 2.3, car.z + Math.sin(garOrbit) * R);
  camera.lookAt(car.x, car.y + (wide ? 0.7 : 0.2), car.z);
  if (wide) { camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.14, 0, innerWidth, innerHeight); }
  else { camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.2, innerWidth, innerHeight); }
}

function show(id, on) { $(id).classList.toggle("on", on); }
const SECTIONS = [
  { k: "paint", title: "Paint", kind: "sw" }, { k: "rim", title: "Wheel color", kind: "sw" }, { k: "rimStyle", title: "Wheel style", kind: "pill" },
  { k: "caliper", title: "Brake color", kind: "sw" }, { k: "light", title: "Lights", kind: "pill" }, { k: "tint", title: "Windows", kind: "pill" },
];
function garageHTML() {
  let h = '<div class="gsec">Car</div><div class="gcars">' + CARS.map((c) => {
    const locked = c.stars > stars;
    return '<button type="button" class="gcar' + (carLook.car === c.id ? " sel" : "") + (locked ? " locked" : "") + '" data-k="car" data-id="' + c.id + '"'
      + (locked ? ' aria-disabled="true"' : "") + ' aria-pressed="' + (carLook.car === c.id) + '">' + c.name
      + '<small>' + (locked ? "Earn " + c.stars + " stars to unlock" : (c.stars ? "Unlocked" : "Ready to drive")) + "</small></button>";
  }).join("") + "</div>";
  for (const sec of SECTIONS) {
    h += '<div class="gsec">' + sec.title + '</div><div class="gsw">' + OPTS[sec.k].map((o) => sec.kind === "sw"
      ? '<button type="button" class="sw' + (carLook[sec.k] === o.id ? " sel" : "") + '" data-k="' + sec.k + '" data-id="' + o.id + '" style="background:' + o.hex + '" aria-label="' + o.name + '" title="' + o.name + '" aria-pressed="' + (carLook[sec.k] === o.id) + '"></button>'
      : '<button type="button" class="pill' + (carLook[sec.k] === o.id ? " sel" : "") + '" data-k="' + sec.k + '" data-id="' + o.id + '" aria-pressed="' + (carLook[sec.k] === o.id) + '">' + o.name + "</button>").join("") + "</div>";
  }
  return h;
}
function renderGarage(focusSel) {
  $("garBody").innerHTML = garageHTML();
  if (focusSel) { const b = $("garBody").querySelector(focusSel); if (b) b.classList.add("ccs-pad-at"); }
}
$("garBody").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-k]"); if (!b) return;
  const k = b.dataset.k, id = b.dataset.id;
  if (k === "car") { const c = CARS.find((o) => o.id === id); if (!c || c.stars > stars || carLook.car === id) return; }
  carLook[k] = id;
  keep({ car: { ...carLook } });
  if (k === "car") modelLoading = modelLoading.then(() => player.setModel(pick("car"))).then(dressCar).catch((err) => console.warn("car model", err));
  else dressCar();
  const padAt = b.classList.contains("ccs-pad-at");
  renderGarage(padAt ? 'button[data-k="' + k + '"][data-id="' + id + '"]' : null);
});
function openGarage() { if (mode !== "menu") return; mode = "garage"; $("menu").classList.add("off"); renderGarage(); show("garage", true); }
function closeGarage() { if (mode !== "garage") return; mode = "menu"; show("garage", false); camera.clearViewOffset(); $("menu").classList.remove("off"); $("bGarage").focus(); }
function openHow() { if (mode !== "menu") return; mode = "how"; show("howOver", true); $("bHowClose").focus(); }
function closeHow() { if (mode !== "how") return; mode = "menu"; show("howOver", false); $("bHow").focus(); }
$("bGarage").addEventListener("click", openGarage);
$("bGarDone").addEventListener("click", closeGarage);
$("bHow").addEventListener("click", openHow);
$("bHowClose").addEventListener("click", closeHow);
$("howOver").addEventListener("click", (e) => { if (e.target === $("howOver")) closeHow(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") { if (mode === "how") closeHow(); else if (mode === "garage") closeGarage(); } });
function startDriving() {
  mode = "drive"; $("menu").classList.add("off"); show("hud", true); show("pauseOver", false);
  input.clear(); chase(0, true);
}
function pause() { if (mode !== "drive") return; mode = "pause"; show("pauseOver", true); input.clear(); }
function resume() { if (mode !== "pause") return; mode = "drive"; show("pauseOver", false); input.clear(); }
function toMenu() {
  mode = "menu"; show("pauseOver", false); show("hud", false); $("menu").classList.remove("off");
  car = makeCar(graph, START.node, START.heading); camHeading = car.heading;
}
$("bPlay").addEventListener("click", startDriving);
$("bResume").addEventListener("click", resume);
$("bMenu").addEventListener("click", toMenu);
$("hPause").addEventListener("click", pause);
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
if (window.CCSPad) {
  window.CCSPad.nav({ active: () => mode === "menu", items: () => [$("bPlay"), $("bGarage"), $("bHow")], first: () => $("bPlay") });
  window.CCSPad.nav({ active: () => mode === "how", items: () => [$("bHowClose")], first: () => $("bHowClose"), back: closeHow, start: closeHow });
  window.CCSPad.nav({ active: () => mode === "garage", items: () => [...$("garBody").querySelectorAll("button:not(.locked)"), $("bGarDone")],
    first: () => $("garBody").querySelector(".gcar.sel") || $("bGarDone"), back: closeGarage, start: closeGarage });
  window.CCSPad.nav({ active: () => mode === "pause", items: () => [$("bResume"), $("bMenu")], first: () => $("bResume"), back: resume, start: resume });
}

let last = performance.now();
const speedoEl = $("speedo"), gpsEl = $("gps"), compassEl = $("compass");
let mapClick = false;
gpsEl.addEventListener("click", () => { mapClick = true; });
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (mode === "drive") {
    const inp = input.read();
    if (inp.pause) pause();
    else {
      if (inp.reset) backOnRoad(car, graph);
      if (inp.map || mapClick) { mapClick = false; fullMap = !fullMap; gpsEl.classList.toggle("full", fullMap); }
      step(car, fullMap ? { ...NONE, brake: 1 } : inp, graph, dt);
      player.sync(car, inp, dt);
      chase(dt, false);
      if ((routeAge += dt) > 0.25) { route = routeFromCar(graph, car, dest.node); routeAge = 0; }
      drawSpeedo(speedoEl, mph(car), car.level === 1);
      drawCompass(compassEl, car.heading);
      drawGps(gpsEl, { graph, car, route, dest, meters: route ? route.meters : null, full: fullMap });
    }
  } else if (mode === "garage") { player.sync(car, NONE, dt); garageCamera(dt); }
  else if (mode === "menu" || mode === "how") { player.sync(car, NONE, dt); menuCamera(dt); }
  world.update(mode === "menu" || mode === "how" ? { x: 230, y: 0, z: 40 } : car);
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}
player.sync(car, NONE, 0);
requestAnimationFrame(frame);
$("bPlay").disabled = false;

/* for checking in the browser */
window.RR = { player, carLook, CARS, PAINTS, RIMS, RIM_STYLES, CALIPERS, LIGHTS, TINTS, get car() { return car; }, graph, world, renderer, camera, teleport(node, heading = 0) { car = makeCar(graph, node, heading); camHeading = heading; chase(0, true); } };

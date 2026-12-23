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
const QKEY = "ccs-ribbon-road-quality";
const savedQuality = (() => { try { return localStorage.getItem(QKEY) || "medium"; } catch (e) { return "medium"; } })();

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
const player = makeModelCar(world.scene, { paint: PAINTS[0], rim: RIMS[0] });
player.setModel(CARS[0]).catch((e) => console.warn("car model", e));
const input = makeInput();

/* GPS destination: the library until errands arrive (Task 6) */
const lm = town.landmarks[0], ln = graph.nodes.get(lm.node);
let dest = { name: lm.name, node: lm.node, x: ln.x, z: ln.z }, route = null, routeAge = 1, fullMap = false;

let mode = "menu";   /* menu | drive | pause */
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

function show(id, on) { $(id).classList.toggle("on", on); }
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
  window.CCSPad.nav({ active: () => mode === "menu", items: () => [$("bPlay")], first: () => $("bPlay") });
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
  } else if (mode === "menu") { player.sync(car, NONE, dt); menuCamera(dt); }
  world.update(mode === "menu" ? { x: 230, y: 0, z: 40 } : car);
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}
player.sync(car, NONE, 0);
requestAnimationFrame(frame);
$("bPlay").disabled = false;

/* for checking in the browser */
window.RR = { player, CARS, PAINTS, RIMS, RIM_STYLES, CALIPERS, LIGHTS, TINTS, get car() { return car; }, graph, world, renderer, camera, teleport(node, heading = 0) { car = makeCar(graph, node, heading); camHeading = heading; chase(0, true); } };

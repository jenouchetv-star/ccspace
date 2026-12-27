// Ribbon Road: wires the town, the car, the camera and the controls together and runs the frame loop.
import * as THREE from "three";
import { buildGraph, headingOf, districtAt } from "./town.js";
import { makeCar, step, backOnRoad, mph, MPS } from "./drive.js";
import { makeTank, drain, fill, isLow, isEmpty, nearestStation, inRect, EMPTY_MPH } from "./energy.js";
import { buildScene } from "./scene.js";
import { makeModelCar, makeOtherCar, makeGate, setCarEye, CARS, PAINTS, OLD_PAINTS, RIMS, RIM_STYLES, CALIPERS, LIGHTS, TINTS, TRAFFIC_PAINTS, RIVAL_PAINTS } from "./cars.js";
import { findSeat, dressCabin } from "./cabin.js";
import { makeInput, NONE } from "./input.js";
import { routeFromCar, shortestPath, turnList, sayTurn, milesText, compassOf } from "./route.js";
import { drawSpeedo, drawGps, drawCompass, drawTank, drawPositions, markerLabel, drawRaceMap } from "./hud.js";
import { startErrand, tick, useHint, starsFor, recordStars, totalStars, nextErrand, planFuelStop, unlocked } from "./errands.js";
import { startRace, raceTick, standings, placeText, racePath } from "./race.js";
import { makeTraffic, trafficTick, softBump } from "./traffic.js";
import { clipsFor, errandClip, raceClip, arriveClip } from "./lines.js";
import { makeGoalOrb } from "./orb.js";
import { makePeople } from "./people.js";
import { HALF } from "./scene.js";
import { makeVoice } from "./voice.js";
import { makeEngine } from "./engine.js";
import { readSave, bestStars, gradeFrom, answerFor } from "./save.js";
import { qualityGovernor } from "./quality.js";
import { readFlags } from "../../kit3d/flags.js";
import { frameMeter, pickStartTier } from "../../kit3d/quality.js";
import { mountPerf } from "../../kit3d/perf.js";
import { makePost } from "../../kit3d/post.js";

const $ = (id) => document.getElementById(id);
/* Saves on this device. A family-account game runs in the site's sealed frame, which has no storage of its own, so
   there it asks the site to keep one small save for it ({ ccsSave } messages, index.html); on its own it uses storage. */
const SAVE_GAME = "ribbon-road";
const hasStorage = (() => { try { localStorage.setItem("ccs-rr-probe", "1"); localStorage.removeItem("ccs-rr-probe"); return true; } catch (e) { return false; } })();
const save = await (async () => {
  if (hasStorage) {
    try { return readSave(localStorage.getItem("ccs-game-save:" + SAVE_GAME)); } catch (e) { return {}; }
  }
  if (!window.parent || window.parent === window) return {};
  return new Promise((done) => {
    const t = setTimeout(() => { removeEventListener("message", on); done({}); }, 800);
    function on(ev) {
      const d = ev.data;
      if (!d || d.ccsSave !== "data" || d.game !== SAVE_GAME) return;
      clearTimeout(t); removeEventListener("message", on); done(readSave(d.data));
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
/* the signed-in child's grade, from the site: only sets the parent report's level */
const CHILD_GRADE = (() => { try { return gradeFrom(window.CCS_GRADE ?? new URLSearchParams(location.search).get("grade")); } catch (e) { return null; } })();
/* the owner's switches (CCS 3D kit): ?look=new is the new look, ?perf=1 the frame counter (owner, 2026-12-26) */
const flags = readFlags(window), NEW_LOOK = flags.look === "new";
const savedQuality0 = ["low", "medium", "high"].includes(save.quality) ? save.quality : "medium";
/* new look: a tier the player picked is kept; otherwise start on Medium and let the start check pick (below) */
const savedQuality = NEW_LOOK && !save.qualityPicked ? "medium" : savedQuality0;

const town = await (await fetch("/games/ribbon-road/data/town.json")).json();
const graph = buildGraph(town);
const ERRAND_DATA = await (await fetch("/games/ribbon-road/data/errands.json")).json();
const ERRANDS = ERRAND_DATA.errands, RACES = ERRAND_DATA.races || [];

const cv = $("cv");
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: (NEW_LOOK ? savedQuality0 : savedQuality) !== "low", powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
/* new look: the filter whose blur width can be set (sun.shadow.radius, per quality tier) for softer shadow edges */
renderer.shadowMap.type = NEW_LOOK ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
const world = buildScene(renderer, graph, town, { time: "day", quality: savedQuality, look: flags.look });
/* townspeople on the sidewalks and the party crowd at the Event Hall (new look, Medium and High) */
const people = flags.look === "new" ? makePeople({ graph, town, half: HALF.street, lots: world.lots || [] }) : null;
if (people) world.scene.add(people.group);
/* new look, the finish: a gentle darkening toward the screen's corners, drawn by the page over the canvas (no extra pass) */
if (NEW_LOOK) { const vg = document.createElement("div"); vg.setAttribute("aria-hidden", "true");
  vg.style.cssText = "position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 58%, rgba(8,10,20,0.26) 100%)";
  cv.after(vg); }
/* new look, the finish: a soft glow round bright lights and a color grade per time of day (Medium and High; Low draws straight) */
const post = NEW_LOOK ? makePost(THREE, renderer, { samples: renderer.getContextAttributes()?.antialias ? 4 : 0 }) : null;
graph.lots = world.stationLots;   /* the Gas & Charge driveways the car can drive into */
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 4500);

const START = { node: "main-1st", heading: Math.PI / 2 };
let car = makeCar(graph, START.node, START.heading);
/* errands: the best stars for each one, kept on this device (in the site's save inside a family account) */
let progress = { best: bestStars(save) };   /* a bad entry in the save is dropped, never crashes the start page */
let stars = totalStars(progress);
/* the garage: the car and its look, remembered on this device; cars unlock with stars */
const OPTS = { car: CARS, paint: PAINTS, rim: RIMS, rimStyle: RIM_STYLES, caliper: CALIPERS, light: LIGHTS, tint: TINTS };
const carLook = (() => {
  const saved = save.car && typeof save.car === "object" ? { ...save.car } : {};
  if (OLD_PAINTS[saved.paint]) saved.paint = OLD_PAINTS[saved.paint];
  const out = {};
  for (const k in OPTS) out[k] = (OPTS[k].find((o) => o.id === saved[k]) || OPTS[k][0]).id;
  const c = CARS.find((o) => o.id === out.car);
  if (!c || c.stars > stars) out.car = CARS[0].id;
  return out;
})();
const pick = (k) => OPTS[k].find((o) => o.id === carLook[k]);
const player = makeModelCar(world.scene, { paint: pick("paint"), rim: pick("rim"), merge: NEW_LOOK });
let seat = null, cabin = null;
function dressCar() {
  player.setPaint(pick("paint")); player.setRim(pick("rim")); player.setRimStyle(carLook.rimStyle);
  player.setCaliper(pick("caliper")); player.setLight(pick("light")); player.setTint(pick("tint"));
  /* the driver's seat for the inside view, found from this car's gauges, and its glowing dashboard */
  seat = findSeat(THREE, player.mesh); cabin = dressCabin(THREE, player.mesh, (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h }));
  cabin.setInside(view === "inside", world.time === "night");
}
let modelLoading = player.setModel(pick("car")).then(dressCar).catch((e) => console.warn("car model", e));
/* fuel (a battery in the electric car): one level per car, kept in the save */
/* every car starts full each time the game opens (owner, 2026-12-23: a car saved empty started on empty); the level is
   kept only while switching cars during one play */
const tanks = {};
let tank = makeTank(carLook.car, tanks[carLook.car]);
function keepTank() { tanks[carLook.car] = Math.round(tank.level * 1000) / 1000; }
let fuelStop = null, lowWarned = false, filling = false;
const STATION_DEST = (st) => { const n = graph.nodes.get(st.node); return { node: st.node, name: st.name, x: n.x, y: n.y, z: n.z, station: true }; };
const nearNode = () => {
  let best = null, bd = Infinity;
  for (const [id, n] of graph.nodes) { const d = Math.hypot(car.x - n.x, car.z - n.z) + Math.abs(car.y - n.y) * 10; if (d < bd) { bd = d; best = id; } }
  return best;
};
/* low: plan a stop at the closest Gas & Charge, and the GPS leads there first (the line is always on) */
function goFuel() {
  const from = nearNode(), st = nearestStation(graph, town, from);
  if (!st) return;
  lowWarned = true;
  planFuelStop(run, graph, from, st.node);
  const words = tank.kind === "battery" ? "Low battery." : "Low fuel.";
  fuelStop = STATION_DEST(st); dest = fuelStop; routeAge = 1; toast(words + " The GPS is taking you to Gas & Charge. Drive in under the roof and stop by a pump.");
}
/* the parked cars follow the player from lot to lot: the nearest restaurant within 300 m gets them, the rest are empty */
let parkedCars = [], parkedAt = null, parkAge = 1;
function parkTick(dt) {
  if ((parkAge += dt) < 0.5 || !parkedCars.length) return;
  parkAge = 0;
  let best = null, bd = 300;
  for (const v of town.venues || []) { const d = Math.hypot(v.building.x - car.x, v.building.z - car.z); if (d < bd) { bd = d; best = v.id; } }
  if (best === parkedAt) return;
  parkedAt = best;
  const spots = world.parked.filter((p) => p.venue === best);
  parkedCars.forEach((m, i) => { const p = spots[i]; m.show(!!p); if (p) m.place(p, 0, true); });
}
/* at the pumps: under a station's canopy (drive in from the street) */
function atStation() {
  const L = (graph.lots || []).find((l) => l.canopy && car.level === 0 && inRect(l.canopy, car.x, car.z));
  return L ? L.station : null;
}
function fuelTick(dt, metersDriven) {
  drain(tank, metersDriven);
  if (isEmpty(tank) && car.speed > EMPTY_MPH * MPS) car.speed = EMPTY_MPH * MPS;
  if (isEmpty(tank) && !lowWarned) goFuel();
  const st = atStation(), still = Math.abs(car.speed) < 1.5;
  if (st && still && tank.level < 1) {
    if (!filling) { filling = true; toast(tank.kind === "battery" ? "Charging. Wait here until the battery is full." : "Filling up. Wait here until the tank is full."); }
    fill(tank, dt);
    if (tank.level >= 1) {
      filling = false; lowWarned = false; keepTank();
      toast(tank.kind === "battery" ? "Battery full." : "Tank full.");
      if (fuelStop) { fuelStop = null; dest = destFor(errand.stops[run.stopIndex]); routeAge = 1; }
    }
  } else if (filling) { filling = false; if (tank.level >= 0.25) { lowWarned = false; if (fuelStop) { fuelStop = null; dest = destFor(errand.stops[run.stopIndex]); routeAge = 1; } } keepTank(); }
  if (!lowWarned && isLow(tank)) goFuel();
}
const input = makeInput();
/* the voice: the errand, each turn as it comes up (in the GPS and compass steps), arrivals; silent when sound is off */
const voice = makeVoice("/assets/games/ribbon-road/voice/");
const engine = makeEngine("/assets/games/ribbon-road/sound/engine.mp3");   /* Engine C, no city sound (owner, 2026-12-23) */
let spokenTurn = null, uturnAt = -99, saidGo = false, introWait = 0;

/* town traffic (errands) and rivals (races): models made the first time they are needed */
/* new look: counted when the cars are first made, from the tier the start check picked (a slow computer gets 4) */
const trafficN = () => ((NEW_LOOK ? curQ : savedQuality) === "low" ? 4 : 8);
let traffic = [], trafficCars = [], rivalCars = [], gate = null;
/* the goal orb: the current stop's object floating over its corner; driving into it completes the stop.
   After a pop, the next stop's orb appears (orbNext). */
const orb = makeGoalOrb(world.scene);
let orbNext = null;
function ensureCars() {
  if (trafficCars.length) return;
  trafficCars = Array.from({ length: trafficN() }, (_, i) => makeOtherCar(world.scene, CARS[i % CARS.length], TRAFFIC_PAINTS[i % TRAFFIC_PAINTS.length], { merge: NEW_LOOK }));
  /* parked cars at the restaurants: a few models, set out at whichever lot is nearest the player (within 300 m) */
  parkedCars = Array.from({ length: Math.min(14, world.parked.length) }, (_, i) => makeOtherCar(world.scene, CARS[(i + 2) % CARS.length], TRAFFIC_PAINTS[(i * 3 + 1) % TRAFFIC_PAINTS.length], { merge: NEW_LOOK }));
  rivalCars = RACES.length ? Array.from({ length: 5 }, (_, i) => makeOtherCar(world.scene, CARS[(i + 1) % CARS.length], RIVAL_PAINTS[i], { merge: NEW_LOOK })) : [];
  gate = makeGate(world.scene);
}
function hideOthers() { for (const c of trafficCars) c.show(false); for (const c of rivalCars) c.show(false); if (gate) gate.hide(); }
/* the race being driven */
let race = null, raceRun = null, goTimer = 0, doneKind = "errand";
const raceBest = () => (save.races && typeof save.races === "object" ? save.races : {});

/* the errand being driven, and where the GPS points */
let errand = nextErrand(progress, ERRANDS), run = null, dest = null, route = null, routeAge = 1, fullMap = false;
function destFor(stopId) {
  const lm = town.landmarks.find((l) => l.id === stopId), n = graph.nodes.get(lm.node);
  return { id: lm.id, name: lm.name, node: lm.node, x: n.x, y: n.y, z: n.z };
}
const STEP_NAMES = { 1: "Follow the GPS", 2: "Turn by turn", 3: "Read the full map", 4: "Compass directions", 5: "Landmarks", 6: "Overpasses", 7: "Find your own way" };
function nextText() {
  $("nextErr").innerHTML = "Next errand: <b>" + errand.title + "</b>" + (stars ? " &middot; " + stars + (stars === 1 ? " star" : " stars") : "");
  /* the seven map skills, with the stars earned in each (two errands, up to 6 stars); a step starts its next errand */
  const best = progress.best || {};
  /* each skill is a picture card (pictures made from the game's own town); the step of the next errand is marked */
  const star = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';
  $("ladder").innerHTML = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const list = ERRANDS.filter((e) => e.step === n), got = list.reduce((t, e) => t + (best[e.id] || 0), 0), most = list.length * 3, isNext = errand.step === n;
    return '<li><button type="button" data-step="' + n + '"' + (isNext ? ' class="next"' : "") + ' aria-label="Step ' + n + ": " + STEP_NAMES[n] + ", " + got + " of " + most + ' stars">'
      + '<img src="/assets/games/ribbon-road/steps/step-' + n + '.webp" alt="" width="640" height="361" loading="lazy">'
      + '<span class="num">' + n + "</span>" + (isNext ? '<span class="chip">Next</span>' : "")
      + '<span class="sb"><span class="sn">' + STEP_NAMES[n] + '</span><span class="st' + (got === most ? " full" : "") + '">' + star + got + " of " + most + " stars</span></span></button></li>";
  }).join("");
  $("carName").textContent = pick("car").name;
  drawRaceCards();
}
/* the four races as picture cards beside the map skills: each picture is its track on the town map */
function drawRaceCards() {
  const best = raceBest(), lock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  $("raceCards").innerHTML = RACES.map((r, i) => {
    const open = unlocked(progress, r, ERRANDS), line = open ? (best[r.id] ? "Best: " + placeText(best[r.id]) + " place" : r.rivals + " computer cars") : "Finish step " + r.unlockAfterStep + " to open";
    return '<li><button type="button" data-race="' + i + '"' + (open ? "" : ' class="locked" aria-disabled="true"') + ' aria-label="Race ' + (i + 1) + ": " + r.title + ". " + line + '">'
      + '<canvas class="rmap" aria-hidden="true"></canvas><span class="num">' + (i + 1) + "</span>" + (open ? "" : '<span class="lock">' + lock + "</span>")
      + '<span class="sb"><span class="sn">' + r.title + '</span><span class="st">' + line + "</span></span></button></li>";
  }).join("");
  $("raceCards").querySelectorAll("button[data-race]").forEach((b) => {
    const r = RACES[+b.dataset.race];
    try { drawRaceMap(b.querySelector(".rmap"), { graph, path: racePath(graph, r), start: r.start, checkpoints: r.checkpoints, locked: b.classList.contains("locked") }); } catch (e) { console.warn("race map", e); }
  });
}
$("ladder").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-step]"); if (!b || mode !== "menu") return;
  const list = ERRANDS.filter((x) => x.step === Number(b.dataset.step)), best = progress.best || {};
  errand = list.find((x) => !best[x.id]) || list.find((x) => best[x.id] < 3) || list[0];
  startDriving();
});

let mode = "menu";   /* menu | how | garage | drive | pause */
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

/* the driving camera, three views (V, the controller's X button or the View button switch them; remembered on this device):
   chase = behind and above the car, lagging a little, wider at speed; high = a top-down three-quarter view from above and behind,
   the car low on the screen and the camera aimed far ahead so a turn shows coming (further at speed); inside = the driver's
   seat, the dashboard and steering wheel in front (cabin.js). A switch eases over. */
const VIEWS = ["chase", "high", "inside"], VIEW_NAMES = { chase: "Chase view", high: "Top-down view", inside: "Driver's seat" };
let view = (() => { try { const v = localStorage.getItem("ccs-rr-view"); return v === "hood" ? "inside" : VIEWS.includes(v) ? v : "chase"; } catch (e) { return "chase"; } })();
let viewEase = 0;   /* seconds left of the eased move after a switch */
function nextView() {
  view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]; viewEase = 0.6;
  if (hasStorage) { try { localStorage.setItem("ccs-rr-view", view); } catch (e) { /* this visit only */ } }
  toast(VIEW_NAMES[view]);
  if (cabin) cabin.setInside(view === "inside", world.time === "night");
}
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3();
let camHeading = car.heading;
function chase(dt, snap) {
  const turn = view === "high" ? 2.5 : 4;
  camHeading += Math.atan2(Math.sin(car.heading - camHeading), Math.cos(car.heading - camHeading)) * (snap ? 1 : Math.min(1, dt * turn));
  const fx = Math.sin(camHeading), fz = -Math.cos(camHeading), fast = Math.min(1, mph(car) / 70);
  let fov;
  if (view === "high") {
    const back = 12 + 2 * fast, ahead = 19 + 12 * fast;
    want.set(car.x - fx * back, car.y + 12.5 + 2 * fast, car.z - fz * back);
    look.set(car.x + fx * ahead, car.y, car.z + fz * ahead); fov = 55;
  } else if (view === "inside" && seat) {
    /* rides with the car's body (its lean and pitch too) */
    player.mesh.updateMatrixWorld(true);
    want.copy(seat.eye).applyMatrix4(player.mesh.matrixWorld); look.copy(seat.at).applyMatrix4(player.mesh.matrixWorld); fov = 72;
  } else {
    const back = 6.4 + Math.min(1.6, mph(car) / 40);
    want.set(car.x - fx * back, car.y + 2.35, car.z - fz * back);
    look.set(car.x + fx * 5, car.y + 1.1, car.z + fz * 5); fov = 60 + 12 * fast;
  }
  viewEase = Math.max(0, viewEase - dt);
  /* the inside view rides on the car (no lag, or it would slide through the seat); the others trail behind it */
  const rides = view === "inside" && seat;
  const follow = viewEase > 0 ? 6 : rides ? 1e4 : 7, aim = viewEase > 0 ? 6 : rides ? 1e4 : 10;
  if (snap) { camPos.copy(want); camLook.copy(look); viewEase = 0; }
  else { camPos.lerp(want, 1 - Math.exp(-dt * follow)); camLook.lerp(look, 1 - Math.exp(-dt * aim)); }
  camera.position.copy(camPos); camera.lookAt(camLook);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}

/* the start page shows the town slowly turning */
let orbit = 0;
/* the start page: the camera goes slowly round your car, framed in the clear space under the title */
let stageY = 0, stageH = 0;
let stageX = 0, stageW = 0;
function measureStage() { const r = $("stage").getBoundingClientRect(); stageY = r.top + r.height * 0.45;   /* the car sits in the upper part of its space, clear of the dark fade behind the cards */ stageH = r.height; stageX = r.width ? r.left + r.width / 2 : innerWidth / 2; stageW = r.width; }
addEventListener("resize", measureStage); $("menu").addEventListener("scroll", measureStage, { passive: true });
/* The car's paint and glass reflect the real street around it (owner 2026-12-27: "show the reflection of the scene on
   the car"): a small 360-degree camera at the car renders the town into a cube map, which only the player's car uses
   (everything else keeps the sky reflection). Medium and High only; refreshed every couple of frames on the start page,
   less often on the road (High every 4th frame, Medium every 8th), and the shadows are not redrawn for it. */
const carEnv = NEW_LOOK ? { rt: new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false }), tick: 0, on: false } : null;
if (carEnv) carEnv.cam = new THREE.CubeCamera(0.6, 4000, carEnv.rt);   /* far enough to take in the sky dome */
function carReflections() {
  if (!carEnv) return;
  const on = curQ !== "low", tex = on ? carEnv.rt.texture : null, g = player.mesh;
  /* point the car's shiny materials at the live reflection (or back to the sky's on Low); cheap, and it catches a
     new paint or a new car from the garage */
  g.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || !(m.isMeshStandardMaterial) || (m.metalness < 0.2 && !m.clearcoat && m.roughness > 0.15)) continue;   /* paint, chrome, glass, lenses */
      if (m.envMap !== tex) { m.envMap = tex; m.needsUpdate = true; }
      /* the paint gets a polished, mirror-like finish so the street shows in it (its own finish comes back on Low) */
      if (m.clearcoat) {
        if (m.userData.baseRough === undefined) m.userData.baseRough = m.roughness;
        m.roughness = on ? Math.min(m.userData.baseRough, 0.12) : m.userData.baseRough;
        m.clearcoatRoughness = on ? 0.01 : Math.max(m.clearcoatRoughness, 0.04);
        m.envMapIntensity = on ? 1.5 : 1;
      }
    }
  });
  if (!on) return;
  const every = mode === "drive" ? (curQ === "high" ? 4 : 8) : 2;
  if (carEnv.on && ++carEnv.tick % every) return;
  carEnv.on = true;
  /* the lamps' glow sprites are sized in screen pixels: in the small capture they would swell into orange blobs over
     the sky, so they sit this one out */
  if (!carEnv.glows) { carEnv.glows = []; world.scene.traverse((o) => { if (o.isPoints) carEnv.glows.push(o); }); }
  const glowVis = carEnv.glows.map((o) => o.visible); carEnv.glows.forEach((o) => { o.visible = false; });
  const shadows = renderer.shadowMap.autoUpdate, vis = g.visible;
  g.visible = false; renderer.shadowMap.autoUpdate = false;
  carEnv.cam.position.set(car.x, car.y + 0.9, car.z);
  carEnv.cam.update(renderer, world.scene);
  renderer.shadowMap.autoUpdate = shadows; g.visible = vis; carEnv.glows.forEach((o, i) => { o.visible = glowVis[i]; });
  carEnv.rt.texture.needsPMREMUpdate = true;
}

/* The start page: the car drives slowly round the block (race 1's loop, in its own lane), and we watch it side-on
   (owner 2026-12-27: "show a profile of the car driving on the landing page"). The loop starts and ends at the start
   corner, so it goes round for ever with no jump. */
const SHOW = { path: null, s: 0, speed: 7.5, camYaw: null };
function showPoint(s) {
  const P = SHOW.path, L = P.length; s = ((s % L) + L) % L;
  let i = 0; while (i < P.edges.length - 1 && P.edges[i + 1].s0 <= s) i++;
  const e = P.edges[i].edge, pts = e.pts; let left = s - P.edges[i].s0, k = 1;
  for (; k < pts.length - 1; k++) { const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][2] - pts[k - 1][2]); if (left <= d) break; left -= d; }
  const a = pts[k - 1], b = pts[k], d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, t = Math.min(1, left / d), dx = (b[0] - a[0]) / d, dz = (b[2] - a[2]) / d;
  /* the right-hand lane: 2.75 m right of the centre line */
  return { x: a[0] + (b[0] - a[0]) * t - dz * 2.75, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t + dx * 2.75 };
}
/* the lane rounded at the corners: a weighted average of the lane up to 9 m either side, so the car follows a smooth
   arc instead of a sharp bend */
function showSmooth(s) {
  let x = 0, y = 0, z = 0, w = 0;
  for (let o = -9; o <= 9; o += 1.5) { const k = 10 - Math.abs(o), p = showPoint(s + o); x += p.x * k; y += p.y * k; z += p.z * k; w += k; }
  return { x: x / w, y: y / w, z: z / w };
}
const SHOW_STEER = { steer: 0, brake: 0, handbrake: false };
function menuDrive(dt) {
  if (!SHOW.path) {
    try { SHOW.path = racePath(graph, RACES[0]); } catch (e) { SHOW.path = false; }
    /* start in the middle of the longest straight, so the page opens on the car driving straight, not mid-turn */
    if (SHOW.path) { let best = 0; SHOW.path.edges.forEach((e, i) => { const end = i + 1 < SHOW.path.edges.length ? SHOW.path.edges[i + 1].s0 : SHOW.path.length;
      if (end - e.s0 > best) { best = end - e.s0; SHOW.s = (e.s0 + end) / 2; } }); }
  }
  if (!SHOW.path) return SHOW_STEER;
  SHOW.s += SHOW.speed * Math.min(dt, 1 / 30);   /* a slow frame never jumps the car */
  const B = showSmooth(SHOW.s), f = showSmooth(SHOW.s + 1), b = showSmooth(SHOW.s - 1), f2 = showSmooth(SHOW.s + 3), b2 = showSmooth(SHOW.s - 1.5);
  car.x = B.x; car.z = B.z; car.y = B.y;
  car.heading = headingOf(f.x - b.x, f.z - b.z); car.speed = SHOW.speed;
  /* the front wheels turn with the bend: the angle a 2.6 m wheelbase needs for this curve, looking a little ahead */
  const h1 = headingOf(B.x - b2.x, B.z - b2.z), h2 = headingOf(f2.x - B.x, f2.z - B.z);
  const curve = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) / 2.25;
  SHOW_STEER.steer = Math.max(-1, Math.min(1, Math.atan(2.6 * curve) / 0.42));
  return SHOW_STEER;
}
function menuCamera(dt) {
  orbit += dt;
  measureStage();   /* cheap, and follows any change in the page layout */
  const H = innerHeight, sw = Math.max(160, stageW || innerWidth);
  /* far enough that the whole car fits the stage: its height, and its length across the stage */
  const R = Math.max(6, Math.min(24, Math.max((1.55 * H) / (0.72 * Math.max(120, stageH)), (4.6 * H) / (1.04 * 0.85 * sw))));
  if (Math.abs(camera.fov - 55) > 0.05) { camera.fov = 55; camera.updateProjectionMatrix(); }
  /* a raised three-quarter view of the car driving (owner 2026-12-27: "3/4 top angle of the car driving"): from in
     front and to its left, over the road so no tree or lamp gets between, looking down at about 28 degrees; the view
     turns smoothly with the car round the corners */
  const want = car.heading - Math.PI / 2 + 0.8;
  if (SHOW.camYaw === null) SHOW.camYaw = want;
  let dYaw = want - SHOW.camYaw; dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
  SHOW.camYaw += dYaw * Math.min(1, Math.min(dt, 1 / 30) * 1.6);   /* the view pans round gently, a beat behind the car */
  const fx = Math.sin(SHOW.camYaw), fz = -Math.cos(SHOW.camYaw);
  camera.position.set(car.x + fx * R * 0.88, car.y + R * 0.47, car.z + fz * R * 0.88);
  camera.lookAt(car.x, car.y + 0.45, car.z);
  /* move the picture so the car sits in the middle of the stage instead of the middle of the screen */
  camera.setViewOffset(innerWidth, H, innerWidth / 2 - stageX, H / 2 - stageY, innerWidth, H);
}

/* the garage camera: close to the car, slowly going round it */
let garOrbit = 0.6;
/* the garage view: turns slowly by itself; drag to turn it (up and down to tilt), the mouse wheel to zoom.
   After a drag it waits 4 seconds before turning by itself again. */
let garTilt = 2.3, garR = 7.2, garHold = 0, garDrag = null;
cv.addEventListener("pointerdown", (e) => { if (mode !== "garage") return; garDrag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); garHold = 4; });
cv.addEventListener("pointermove", (e) => {
  if (!garDrag || mode !== "garage") return;
  garOrbit += (e.clientX - garDrag.x) * 0.008;
  garTilt = Math.max(0.6, Math.min(5.5, garTilt + (e.clientY - garDrag.y) * 0.015));
  garDrag = { x: e.clientX, y: e.clientY }; garHold = 4;
});
const garEnd = () => { garDrag = null; };
cv.addEventListener("pointerup", garEnd); cv.addEventListener("pointercancel", garEnd);
cv.addEventListener("wheel", (e) => { if (mode !== "garage") return; e.preventDefault(); garR = Math.max(4.5, Math.min(12, garR + Math.sign(e.deltaY) * 0.6)); garHold = 4; }, { passive: false });
function garageCamera(dt) {
  if (garDrag) garHold = 4; else if (garHold > 0) garHold -= dt; else garOrbit += dt * 0.25;
  const wide = innerWidth > 700, R = garR;
  camera.position.set(car.x + Math.cos(garOrbit) * R, car.y + garTilt, car.z + Math.sin(garOrbit) * R);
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
  if (k === "car") tank = makeTank(id, tanks[id]);
  keep({ car: { ...carLook } });
  if (k === "car") modelLoading = modelLoading.then(() => player.setModel(pick("car"))).then(dressCar).catch((err) => console.warn("car model", err));
  else dressCar();
  const padAt = b.classList.contains("ccs-pad-at");
  renderGarage(padAt ? 'button[data-k="' + k + '"][data-id="' + id + '"]' : null);
});
function openGarage() { if (mode !== "menu") return; mode = "garage"; $("menu").classList.add("off"); renderGarage(); show("garage", true); }
function closeGarage() { if (mode !== "garage") return; mode = "menu"; show("garage", false); camera.clearViewOffset(); $("menu").classList.remove("off"); nextText(); measureStage(); $("bGarage").focus(); }
function openHow() { if (mode !== "menu") return; mode = "how"; show("howOver", true); $("bHowClose").focus(); }
function closeHow() { if (mode !== "how") return; mode = "menu"; show("howOver", false); $("bHow").focus(); }
$("bGarage").addEventListener("click", openGarage);
$("bGarDone").addEventListener("click", closeGarage);
$("bHow").addEventListener("click", openHow);
$("bHowClose").addEventListener("click", closeHow);
$("howOver").addEventListener("click", (e) => { if (e.target === $("howOver")) closeHow(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") { if (mode === "how") closeHow(); else if (mode === "garage") closeGarage(); else if (mode === "races") closeRaces(); } });
function startDriving() {
  menuTab("skills");
  mode = "drive"; $("menu").classList.add("off"); show("hud", true); show("pauseOver", false); show("doneOver", false); show("howOver", false);
  /* start facing down the way to go, so the first GPS line never begins with a U-turn */
  const first = shortestPath(graph, errand.start, destFor(errand.stops[0]).node), e0 = first && first.edges[0];
  const heading = e0 ? headingOf(e0.pts[1][0] - e0.pts[0][0], e0.pts[1][2] - e0.pts[0][2]) : 0;
  car = makeCar(graph, errand.start, heading); camHeading = car.heading;
  if (people) people.setCrowd(errand.step === 7);   /* party day: the guests gather at the Event Hall */
  run = startErrand(graph, town, errand); dest = destFor(errand.stops[0]); route = null; routeAge = 1; areaAge = 1;
  orbNext = null; orb.show(dest, errand.stops[0]);
  fuelStop = null; lowWarned = false; filling = false;
  world.setTime(errand.time === "night" ? "night" : "day");
  $("turnBar").classList.remove("on");
  setFullMap(false);
  race = null; raceRun = null; raceUi(false);
  ensureCars(); hideOthers();
  traffic = makeTraffic(graph, trafficCars.length, Math.random, car);
  traffic.forEach((t, i) => { trafficCars[i].show(true); trafficCars[i].place(t, 0, true); });
  drawCard(); input.clear(); chase(0, true);
  spokenTurn = null; voice.say([errandClip(errand)], true);
}
function raceUi(on) { $("raceList").classList.toggle("on", on); $("count").classList.toggle("on", false); }
const gateDest = (i) => { const cp = raceRun.checkpoints[i]; return { node: cp.node, name: i === raceRun.checkpoints.length - 1 ? "Finish" : "Gate " + (i + 1), x: cp.x, y: cp.y, z: cp.z }; };
function placeGate() {
  const i = raceRun.player.next, cp = raceRun.checkpoints[i]; if (!cp) { gate.hide(); return; }
  gate.set(cp, cp.y > 3.5 ? 19 : 13);   /* wider up on the highway */
}
function startRaceRun(r) {
  menuTab("races");   /* back on the start page after the race, the races tab is open */
  mode = "drive"; $("menu").classList.add("off"); show("hud", true); show("racesOver", false); show("pauseOver", false); show("doneOver", false); show("howOver", false);
  race = r; run = null; errand = errand || ERRANDS[0]; orbNext = null; orb.hide();
  car = makeCar(graph, r.start, 0);
  raceRun = startRace(graph, r, car);
  step(car, NONE, graph, 1 / 120);   /* settles the car on its road at the grid spot */
  camHeading = car.heading;
  ensureCars(); hideOthers(); traffic = [];
  raceRun.rivals.forEach((rv, i) => { rivalCars[i].show(true); rivalCars[i].place(rv, 0, true); });
  dest = gateDest(0); route = null; routeAge = 1; areaAge = 1; placeGate();
  fuelStop = null; lowWarned = false; filling = false; goTimer = 0;
  world.setTime("day"); $("turnBar").classList.remove("on");
  setFullMap(false);
  raceUi(true); drawRaceCard(); input.clear(); chase(0, true);
  spokenTurn = null; saidGo = false; introWait = 0; voice.say([raceClip(r)], true);
}
function drawRaceCard() {
  const n = RACES.indexOf(race) + 1;
  $("eStep").textContent = "Race " + n + " of " + RACES.length;
  $("eTitle").textContent = race.title;
  $("eSay").textContent = race.say;
  $("eStops").innerHTML = raceRun.checkpoints.map((c, i) => '<span class="stop' + (i < raceRun.player.next ? " done" : i === raceRun.player.next ? " on" : "") + '">'
    + (i === raceRun.checkpoints.length - 1 ? "Finish" : "Gate " + (i + 1)) + "</span>").join("");
  $("bHint").hidden = true;
}
function finishRace(place) {
  const best = { ...raceBest() }, before = best[race.id];
  best[race.id] = Math.min(before || 99, place); keep({ races: best }); keepTank();
  const all = raceRun.rivals.length + 1, secs = Math.round(raceRun.time), time = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
  $("doneTitle").textContent = place === 1 ? "You won the race!" : "You came " + placeText(place) + "!";
  $("doneStars").innerHTML = "";
  $("doneChecks").innerHTML = "<li>" + CHECK(place === 1) + "<b>" + placeText(place) + " place</b>&nbsp;of " + all + "</li>"
    + "<li>" + CHECK(true) + "<b>Time</b>&nbsp;" + time + "</li>"
    + "<li>" + CHECK(best[race.id] === 1) + "<b>Your best</b>&nbsp;" + placeText(best[race.id]) + (before && place < before ? " (new best)" : "") + "</li>";
  const nextRace = RACES.slice(RACES.indexOf(race) + 1).find((r) => unlocked(progress, r, ERRANDS));
  $("bNext").textContent = nextRace ? "Next race" : "Back to errands"; $("bRedo").textContent = "Race again";
  doneKind = "race"; $("count").classList.remove("on");
  mode = "done"; input.clear(); show("doneOver", true); $("bNext").focus();
}
function raceFrame(dt) {
  /* the count starts when the race's spoken intro ends (at most 12 seconds) */
  if (raceRun.countdown >= 3 && voice.busy && (introWait += dt) < 12) { $("count").classList.remove("on"); raceRun.rivals.forEach((rv, i) => rivalCars[i].place(rv, dt, false)); drawPositions($("raceList"), standings(raceRun, car)); return; }
  const evs = raceTick(raceRun, car, dt);
  if (raceRun.countdown <= 0 && !saidGo) { saidGo = true; voice.say(["go"], true); }
  softBump(car, raceRun.rivals);
  raceRun.rivals.forEach((rv, i) => rivalCars[i].place(rv, dt, false, world.time === "night"));
  const cnt = $("count");
  if (raceRun.countdown > 0) { const t = String(Math.ceil(raceRun.countdown)); if (cnt.textContent !== t) cnt.textContent = t; cnt.classList.add("on"); goTimer = 0.9; }
  else if (goTimer > 0) { goTimer -= dt; if (cnt.textContent !== "Go!") cnt.textContent = "Go!"; cnt.classList.toggle("on", goTimer > 0); }
  for (const ev of evs) {
    if (ev.type === "checkpoint") { dest = gateDest(ev.n); routeAge = 1; placeGate(); drawRaceCard(); spokenTurn = null;
      if (ev.n === raceRun.checkpoints.length - 1) voice.say(["last-gate"], true); toast((ev.n === raceRun.checkpoints.length - 1 ? "Last gate! Now the finish." : "Gate " + ev.n + " of " + (raceRun.checkpoints.length - 1) + "."));}
    else if (ev.type === "finish") { gate.hide(); voice.say([ev.place === 1 ? "race-win" : "race-done"], true); finishRace(ev.place); return; }
  }
  drawPositions($("raceList"), standings(raceRun, car));
}
function openRaces() {
  if (mode !== "menu") return; mode = "races"; $("menu").classList.add("off");
  const best = raceBest();
  $("raceBody").innerHTML = RACES.map((r, i) => {
    const open = unlocked(progress, r, ERRANDS);
    return '<button type="button" class="rbtn' + (open ? "" : " locked") + '" data-race="' + i + '"' + (open ? "" : ' aria-disabled="true"') + '><canvas class="rmap" aria-hidden="true"></canvas><b>Race ' + (i + 1) + ": " + r.title + "</b><small>"
      + (open ? (best[r.id] ? "Your best: " + placeText(best[r.id]) + " place. " : "") + r.rivals + " computer cars"
        : "Finish every errand up to step " + r.unlockAfterStep + " to open this race") + "</small></button>";
  }).join("");
  show("racesOver", true);
  /* each race's track: its route on a small map of the town */
  $("raceBody").querySelectorAll(".rbtn").forEach((b) => {
    const r = RACES[+b.dataset.race];
    try { drawRaceMap(b.querySelector(".rmap"), { graph, path: racePath(graph, r), start: r.start, checkpoints: r.checkpoints, locked: b.classList.contains("locked") }); } catch (e) { console.warn("race map", e); }
  });
  const first = $("raceBody").querySelector(".rbtn:not(.locked)") || $("bRacesClose"); first.focus();
}
function closeRaces() { if (mode !== "races") return; mode = "menu"; show("racesOver", false); $("menu").classList.remove("off"); ($("raceCards").querySelector("button:not(.locked)") || $("bPlay")).focus(); }
/* the right-hand panel's two tabs: the map skills (errands) and the races */
function menuTab(which) {
  const races = which === "races";
  $("tabSkills").setAttribute("aria-selected", String(!races)); $("tabRaces").setAttribute("aria-selected", String(races));
  $("tabSkills").tabIndex = races ? -1 : 0; $("tabRaces").tabIndex = races ? 0 : -1;
  $("paneSkills").hidden = races; $("paneRaces").hidden = !races;
  if (races) drawRaceCards();   /* the track maps need their tab showing to be drawn at size */
}
$("tabSkills").addEventListener("click", () => menuTab("skills"));
$("tabRaces").addEventListener("click", () => menuTab("races"));
for (const t of [$("tabSkills"), $("tabRaces")]) t.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault();
  const races = $("tabRaces").getAttribute("aria-selected") !== "true"; menuTab(races ? "races" : "skills"); (races ? $("tabRaces") : $("tabSkills")).focus();
});
$("raceCards").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-race]"); if (!b || b.classList.contains("locked") || mode !== "menu") return;
  startRaceRun(RACES[+b.dataset.race]);
});
$("bRacesClose").addEventListener("click", closeRaces);
$("racesOver").addEventListener("click", (e) => { if (e.target === $("racesOver")) closeRaces(); });
$("raceBody").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-race]"); if (!b || b.classList.contains("locked")) return;
  startRaceRun(RACES[+b.dataset.race]);
});
function drawCard() {
  $("eStep").textContent = "Step " + errand.step + ": " + STEP_NAMES[errand.step];
  $("eTitle").textContent = errand.title;
  $("eSay").textContent = errand.say;
  $("eStops").innerHTML = errand.stops.length > 1 ? errand.stops.map((id, i) => '<span class="stop' + (i < run.stopIndex ? " done" : i === run.stopIndex ? " on" : "") + '">'
    + (i + 1) + ". " + destFor(id).name + "</span>").join("") : "";
  $("bHint").hidden = true;   /* the yellow line is always on (owner, 2026-12-23), so no hint button */
}
let toastTimer = 0;
function toast(text) { $("toast").textContent = text; $("toast").classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), 3200); }
const STAR = (on) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" fill="' + (on ? "#F2B705" : "rgba(255,255,255,.14)") + '" stroke="' + (on ? "#F2B705" : "rgba(255,255,255,.35)") + '" stroke-width="1.2" stroke-linejoin="round"/></svg>';
const CHECK = (on) => '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="' + (on ? "#1273B0" : "rgba(255,255,255,.12)") + '"/>' + (on ? '<path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' : '<path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="rgba(255,255,255,.6)" stroke-width="2" stroke-linecap="round"/>') + "</svg>";
function finish(got) {
  const before = stars, wasOpen = RACES.map((r) => unlocked(progress, r, ERRANDS));
  progress = recordStars(progress, errand.id, got); stars = totalStars(progress);
  const opened = RACES.filter((r, i) => !wasOpen[i] && unlocked(progress, r, ERRANDS));
  keep({ progress }); keepTank();
  const clean = errand.step === 7 ? !run.hinted : run.wrongTurns === 0, short = run.meters <= run.shortestMeters * 1.15 + (run.allowance || 0);
  $("doneStars").innerHTML = [1, 2, 3].map((i) => STAR(i <= got)).join("");
  $("doneStars").setAttribute("aria-label", got + " of 3 stars");
  $("doneChecks").innerHTML = '<li>' + CHECK(true) + "<b>You got there</b></li>"
    + "<li>" + CHECK(clean) + (errand.step === 7 ? "<b>No hint</b>" : clean ? "<b>No wrong turns</b>" : "<b>" + run.wrongTurns + " wrong " + (run.wrongTurns === 1 ? "turn" : "turns") + "</b>") + "</li>"
    + "<li>" + CHECK(short) + "<b>" + (short ? "A short way" : "A long way round") + "</b>&nbsp;(" + (run.meters / 1609.34).toFixed(1) + " of " + (run.shortestMeters / 1609.34).toFixed(1) + " mi)</li>"
    + (run.hinted ? "<li>" + CHECK(false) + "<b>Used the hint</b>, so 2 stars at most</li>" : "")
    + opened.map((r) => "<li>" + CHECK(true) + "<b>New race open:</b>&nbsp;" + r.title + " (Races on the start page)</li>").join("");
  $("bNext").textContent = "Next errand"; $("bRedo").textContent = "Try again"; doneKind = "errand";
  const CARS_OPEN = CARS.filter((c) => c.stars > before && c.stars <= stars);
  $("doneTitle").textContent = CARS_OPEN.length ? "Errand done! New car: " + CARS_OPEN[0].name : "Errand done!";
  /* the parent report (family accounts): one answer per finished errand */
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ ccsAnswer: answerFor({ errand, stars: got, wrongTurns: run.wrongTurns, hinted: run.hinted, meters: run.meters, shortestMeters: run.shortestMeters }, CHILD_GRADE) }, "*");
  }
  mode = "done"; input.clear(); show("doneOver", true); $("bNext").focus();
}
function nextOne() {
  if (doneKind === "race") {
    const nextRace = RACES.slice(RACES.indexOf(race) + 1).find((r) => unlocked(progress, r, ERRANDS));
    if (nextRace) { startRaceRun(nextRace); return; }
    errand = nextErrand(progress, ERRANDS); startDriving(); return;
  }
  const i = ERRANDS.indexOf(errand); errand = ERRANDS[(i + 1) % ERRANDS.length]; startDriving();
}
function redo() { if (doneKind === "race" && race) startRaceRun(race); else startDriving(); }
$("bNext").addEventListener("click", nextOne);
$("bRedo").addEventListener("click", redo);
$("bMenu2").addEventListener("click", () => { show("doneOver", false); errand = nextErrand(progress, ERRANDS); toMenu(); });
$("bHint").addEventListener("click", () => { if (!run || run.hinted) return; useHint(run); $("bHint").hidden = true; $("turnBar").classList.remove("on"); toast("The yellow line shows the way. This errand can earn 2 stars."); });
function pause() { if (mode !== "drive") return; mode = "pause"; show("pauseOver", true); input.clear(); keepTank(); voice.stop(); }
function resume() { if (mode !== "pause") return; mode = "drive"; show("pauseOver", false); input.clear(); }
function toMenu() {
  mode = "menu"; show("pauseOver", false); show("doneOver", false); show("hud", false); $("menu").classList.remove("off"); orbNext = null; orb.hide();
  car = makeCar(graph, START.node, START.heading); camHeading = car.heading; nextText();
  world.setTime("day"); $("turnBar").classList.remove("on");
  race = null; raceRun = null; raceUi(false); hideOthers(); voice.stop();
}
$("bPlay").addEventListener("click", startDriving);
$("bResume").addEventListener("click", resume);
$("bRestart").addEventListener("click", () => { if (mode !== "pause") return; show("pauseOver", false); if (race) startRaceRun(race); else startDriving(); });
$("bPauseMap").addEventListener("click", () => { if (mode !== "pause") return; resume(); setFullMap(true); });
/* picture quality: picked in the pause menu, kept on this device; it also drops by itself when the game runs slowly */
let governor = qualityGovernor({ startAt: savedQuality });
let curQ = savedQuality;
function setQ(q, pick) {
  curQ = q; if (people) people.setVisible(q !== "low");
  world.setQuality(q); keep(NEW_LOOK && pick ? { quality: q, qualityPicked: true } : { quality: q });
  if (pick) governor = qualityGovernor({ startAt: q });
  document.querySelectorAll(".qrow .q").forEach((b) => { b.classList.toggle("on", b.dataset.q === q); b.setAttribute("aria-pressed", String(b.dataset.q === q)); });
}
document.querySelectorAll(".qrow .q").forEach((b) => b.addEventListener("click", () => setQ(b.dataset.q, true)));
setQ(savedQuality, false);
/* the start check (new look): the first moments behind the loading screen decide Low or Medium, each visit */
let startMeter = NEW_LOOK && !save.qualityPicked ? frameMeter({ seconds: 1.5 }) : null;
const perf = flags.perf ? mountPerf(renderer) : null;
$("bMenu").addEventListener("click", toMenu);
$("hPause").addEventListener("click", pause);
let viewClick = false;
$("hView")?.addEventListener("click", (e) => { viewClick = true; e.currentTarget.blur(); });   /* missing on a page not yet re-uploaded: V still works */
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
if (window.CCSPad) {
  window.CCSPad.nav({ active: () => mode === "menu", items: () => [$("bPlay"), $("tabSkills"), $("tabRaces"), ...($("paneRaces").hidden ? $("ladder").querySelectorAll("button") : $("raceCards").querySelectorAll("button:not(.locked)")), $("bHow"), $("bGarage")], first: () => $("bPlay") });
  window.CCSPad.nav({ active: () => mode === "races", items: () => [...$("raceBody").querySelectorAll(".rbtn:not(.locked)"), $("bRacesClose")],
    first: () => $("raceBody").querySelector(".rbtn:not(.locked)") || $("bRacesClose"), back: closeRaces, start: closeRaces });
  window.CCSPad.nav({ active: () => mode === "how", items: () => [$("bHowClose")], first: () => $("bHowClose"), back: closeHow, start: closeHow });
  window.CCSPad.nav({ active: () => mode === "garage", items: () => [...$("garBody").querySelectorAll("button:not(.locked)"), $("bGarDone")],
    first: () => $("garBody").querySelector(".gcar.sel") || $("bGarDone"), back: closeGarage, start: closeGarage });
  window.CCSPad.nav({ active: () => mode === "done", items: () => [$("bNext"), $("bRedo"), $("bMenu2")], first: () => $("bNext"), start: nextOne });
  window.CCSPad.nav({ active: () => mode === "pause", items: () => [$("bResume"), $("bRestart"), $("bPauseMap"), $("bMenu"), ...document.querySelectorAll(".qrow .q")], first: () => $("bResume"), back: resume, start: resume });
}

/* turn directions at the top (steps 2 and 4): the next turn and how far to it, in GPS words or compass words */
const ARROW = {
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M16 20v-7a3 3 0 0 0-3-3H6"/><path d="M10 6l-4 4 4 4"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20v-7a3 3 0 0 1 3-3h7"/><path d="M14 6l4 4-4 4"/></svg>',
  straight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V5"/><path d="M7 10l5-5 5 5"/></svg>',
  uturn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20V9a4 4 0 0 1 8 0v4"/><path d="M12 10l4 4 4-4"/></svg>',
};
ARROW.start = ARROW.straight; ARROW["ramp-on"] = ARROW.straight; ARROW["ramp-off"] = ARROW.right;
const COMPASS_LETTER = { north: "N", east: "E", south: "S", west: "W" };
function nextTurn() {
  if (!route) return null;
  const words = run.help === "compass" ? "compass" : "gps";
  if (route.uTurn) return { icon: "uturn", dist: "Now", text: "Turn around when it is safe" };
  /* the car can sit right on a corner, which leaves a first piece with no length: skip it */
  const edges = route.edges.filter((e) => e.pts.length > 1);
  if (!edges.length) return null;
  const steps = turnList({ edges }), next = steps.find((st) => st.edge >= 1);
  if (!next) {
    const last = edges[edges.length - 1];
    return { icon: words === "compass" ? COMPASS_LETTER[compassOf(car.heading)] : "straight", dist: milesText(route.meters), text: dest.name + " is ahead on " + last.name };
  }
  let m = 0; for (let i = 0; i < next.edge; i++) m += edges[i].length;
  return { icon: words === "compass" ? COMPASS_LETTER[next.compass] : next.turn, dist: m < 60 ? "Now" : "In " + milesText(Math.max(161, m)), text: sayTurn(next, words) };
}
/* says the next turn once, when it is about 120 m away (a U-turn at most every 8 seconds) */
function speakTurn(t) {
  if (!route || (raceRun && raceRun.countdown > 0)) return;
  const words = race ? "gps" : run && (run.help === "compass" ? "compass" : "gps");   /* turns are always spoken (owner, 2026-12-23) */
  if (!words) return;
  if (route.uTurn) { if (t - uturnAt > 8 && voice.say(["uturn"])) uturnAt = t; return; }
  const edges = route.edges.filter((e) => e.pts.length > 1);
  const next = turnList({ edges }).find((st) => st.edge >= 1);
  if (!next) return;
  let m = 0; for (let i = 0; i < next.edge; i++) m += edges[i].length;
  const id = next.at + "|" + next.onto + "|" + next.turn;
  if (m < 120 && id !== spokenTurn && voice.say(clipsFor(next, words))) spokenTurn = id;
}
function drawTurnBar() {
  const on = !race && run && (run.help === "turns" || run.help === "compass") && !run.hinted;
  $("turnBar").classList.toggle("on", !!on);
  if (!on) return;
  const t = nextTurn(); if (!t) return;
  const icon = ARROW[t.icon] || t.icon;
  if ($("tArrow").innerHTML !== icon) $("tArrow").innerHTML = icon;
  if ($("tDist").textContent !== t.dist) $("tDist").textContent = t.dist;
  if ($("tText").textContent !== t.text) $("tText").textContent = t.text;
}
let areaAge = 1, areaName = "";
const DISTRICT = Object.fromEntries((town.districts || []).map((d) => [d.id, d.name]));

/* the pin over the place you are going; kept on the edge of the screen when it is out of sight */
const pinV = new THREE.Vector3();
function placePin(meters) {
  const pin = $("pin");
  if (!dest || meters == null || fullMap) { pin.classList.remove("on"); return; }
  pinV.set(dest.x, dest.y + 9, dest.z).project(camera);
  const behind = pinV.z > 1, W = innerWidth, H = innerHeight;
  let x = (pinV.x * 0.5 + 0.5) * W, y = (-pinV.y * 0.5 + 0.5) * H;
  if (behind) { x = W - x; y = H; }
  const m = 70, edge = behind || x < m || x > W - m || y < m + 60 || y > H - m;
  x = Math.max(m, Math.min(W - m, x)); y = Math.max(m + 60, Math.min(H - m, y));
  pin.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-100%)";
  pin.classList.toggle("edge", edge); pin.classList.add("on");
  const label = markerLabel(dest, meters);
  if ($("pinLabel").textContent !== label) $("pinLabel").textContent = label;
}

let last = performance.now();
const speedoEl = $("speedo"), gpsEl = $("gps"), compassEl = $("compass"), tankEl = $("tank");
let mapClick = false;
/* opening the full map pauses the drive; closing it carries on where you were */
function setFullMap(on) {
  fullMap = on; gpsEl.classList.toggle("full", on); $("mapPaused").classList.toggle("on", on);
  input.clear(); if (on) voice.stop();
}
gpsEl.addEventListener("click", () => { mapClick = true; });
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (startMeter && startMeter.frame(dt)) {
    const t = pickStartTier({ saved: savedQuality0, picked: !!save.qualityPicked, avgFps: startMeter.avgFps });
    startMeter = null; if (t !== curQ) setQ(t, false); governor = qualityGovernor({ startAt: t });
  }
  if (perf) { perf.tier = curQ; perf.frame(dt); }
  engine.update(car ? car.speed : 0, car && car.boosting, mode === "drive" && !fullMap);
  if (mode === "drive") {
    const q = governor.frame(dt); if (q !== governor.last) { if (governor.last) setQ(q, false); governor.last = q; }
    const inp = input.read();
    if (inp.pause) pause();
    else {
      if (inp.reset) backOnRoad(car, graph);
      if (inp.map || mapClick) { mapClick = false; setFullMap(!fullMap); }
      if (inp.view || viewClick) { viewClick = false; nextView(); }
      /* the full map pauses the game (owner 2026-12-24): the car, traffic, rivals, the race clock and the fuel all wait */
      if (!fullMap) {
      const held = raceRun && raceRun.countdown > 0;
      step(car, held ? { ...NONE, brake: 1 } : inp, graph, dt);
      player.sync(car, inp, dt, world.time === "night");
      chase(dt, false);
      if ((routeAge += dt) > 0.25) { route = routeFromCar(graph, car, dest.node); routeAge = 0; drawTurnBar(); speakTurn(now / 1000); }
      if ((areaAge += dt) > 0.5) { areaAge = 0; areaName = DISTRICT[districtAt(town, graph, car.x, car.z)] || ""; }
      if (race) raceFrame(dt);
      else {
      trafficTick(traffic, graph, car, dt);
      softBump(car, traffic);
      traffic.forEach((t, i) => trafficCars[i].place(t, dt, false, world.time === "night"));
      parkTick(dt);
      const m0 = run.meters, ev0 = tick(run, car, graph);
      fuelTick(dt, run.meters - m0);
      for (const ev of ev0) {
        if (ev.type === "wrong-turn") voice.say([run.step <= 2 ? "wrong-reroute" : "wrong-back"]);
        if (ev.type === "wrong-turn") toast(run.step <= 2 ? "That road is not on the way. The GPS found a new way." : "That road is not on the way. Turn around when it is safe.");
        else if (ev.type === "stop-reached" && run.stopIndex < run.stopNodes.length) { orbNext = { at: destFor(errand.stops[run.stopIndex]), id: errand.stops[run.stopIndex] }; orb.pop(camera); voice.say([arriveClip(ev.stop)], true); spokenTurn = null; if (!fuelStop) dest = destFor(errand.stops[run.stopIndex]); routeAge = 1; drawCard(); toast(destFor(ev.stop).name + " done. Next: " + dest.name + "."); }
        else if (ev.type === "done") { orbNext = null; orb.pop(camera); if (people && errand.id === "s7-lights") people.cheer();   /* Surprise! */
          voice.say(["errand-done"], true); finish(ev.stars); break; }
      }
      }
      }
      /* the yellow line: always in step 1 (or after a hint); only on the full map in the map-only steps; never otherwise.
         Races: on in races 1 and 2, never in race 3. */
      const showLine = true;   /* the yellow GPS line is always on, in every errand and race (owner, 2026-12-23) */
      drawSpeedo(speedoEl, mph(car), car.level === 1, car.boostLeft, car.boosting);
      drawTank(tankEl, tank, filling);
      drawCompass(compassEl, car.heading);
      drawGps(gpsEl, { graph, town, car, route: showLine ? route : null, dest, meters: route ? route.meters : null, full: fullMap, area: areaName,
        gates: raceRun ? raceRun.checkpoints.map((c, i) => ({ x: c.x, z: c.z, passed: i < raceRun.player.next })) : null, others: raceRun ? raceRun.rivals : null });
      placePin(route ? route.meters : null);
    }
  } else if (mode === "garage") { car.speed = 0; player.sync(car, NONE, dt); garageCamera(dt); }
  else if (mode === "menu" || mode === "how" || mode === "races") { const steer = menuDrive(dt); player.sync(car, steer || NONE, Math.min(dt, 1 / 30)); menuCamera(dt); }
  if (mode === "drive" && camera.view && camera.view.enabled) camera.clearViewOffset();   /* the start page's framing never follows you onto the road */
  world.update(car);
  if (people) people.update(dt, mode === "drive" ? car : null);
  orb.update(dt, camera);
  if (orbNext && !orb.popping) { orb.show(orbNext.at, orbNext.id); orbNext = null; }
  world.cull(camera);   /* the new look shows only the cells this camera needs */
  carReflections();
  if (NEW_LOOK) setCarEye(camera.position);   /* far traffic turns into its simple version */
  if (post) post.render(world.scene, camera, world.time, curQ, mode === "drive" ? car.speed : 0, car); else renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}
player.sync(car, NONE, 0);
requestAnimationFrame(frame);
$("bPlay").disabled = false;
nextText();

/* for checking in the browser */
window.RR = { people, SHOW, renderer, camera, world, post, voice, get raceRun() { return raceRun; }, get traffic() { return traffic; }, startRaceRun, RACES, get tank() { return tank; }, get dest() { return dest; }, get run() { return run; }, get errand() { return errand; }, get progress() { return progress; }, finish, player, carLook, CARS, PAINTS, RIMS, RIM_STYLES, CALIPERS, LIGHTS, TINTS, get car() { return car; }, graph, world, renderer, camera, teleport(node, heading = 0) { car = makeCar(graph, node, heading); camHeading = heading; chase(0, true); } };

/* CCS 3D kit phase 3: Kart Rally's new look (?look=new). Puts the trimmed three.js 0.160 on window.THREE and the kit
   modules on window.CCS_KIT, then loads the game's classic scripts in order (pad kit, arcade kit, the new race engine)
   and tells the page the engine is ready (CCS_RACE_DONE, made by the page). The old look never loads this file. */
import * as THREE from "/assets/vendor/three/0.160.0/three.kit.min.js";
import * as quality from "./quality.js";
import * as perf from "./perf.js";
import * as post from "./post.js";
import * as sky from "./sky.js";
import * as shadows from "./shadows.js";
import * as contact from "./contact.js";
import * as surface from "./surface.js";
import * as bake from "./bake.js";
import * as foliage from "./foliage.js";
import * as scatter from "./scatter.js";
import * as props from "./props.js";
import * as water from "./water.js";
import * as cells from "./cells.js";
import * as kart from "./kart.js";
import * as people from "./people.js";
import { MeshoptDecoder } from "/assets/vendor/three/0.160.0/addons/libs/meshopt_decoder.module.js";

window.THREE = THREE;
window.CCS_KIT = { quality, perf, post, sky, shadows, contact, surface, bake, foliage, scatter, props, water, cells, kart, people, drivers: [] };

const SCRIPTS = ["/games/pad-kit.js", "/games/ai-game-lab/arcade-kit.js", "/games/ai-game-lab/games/race-new.js"];
const load = (src) => new Promise((ok, bad) => {
  const s = document.createElement("script"); s.src = src; s.async = false;
  s.onload = ok; s.onerror = () => bad(new Error("could not load " + src));
  document.head.appendChild(s);
});
/* the drivers (Quaternius, CC0) load alongside the scripts; the race seats them once they are in */
const drivers = people.loadDrivers(MeshoptDecoder).then((d) => (window.CCS_KIT.drivers = d)).catch(() => []);
(async () => {
  for (const src of SCRIPTS) await load(src);
  await drivers;
  if (window.CCS_RACE_DONE) window.CCS_RACE_DONE();
})().catch((e) => console.error(e));

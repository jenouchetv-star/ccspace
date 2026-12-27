// Goal orbs: the errand's object (books for the Library, a kite for the park...) floats in a soft yellow orb over the
// stop's corner. Driving into the orb completes the stop; it pops (a ring of light spreads, the object rises and
// shrinks). Everything is built here in code. Motion is slow and decelerating, never bouncy.
import * as THREE from "three";

export const ORB_R = 1.4;         /* orb radius, metres */
export const ORB_Y = 1.7;         /* orb centre above the road */
export const POP_S = 0.7;         /* pop length, seconds */
export const ITEM_SCALE = 1.35;   /* the object fills most of the orb */

/* the object for each stop (landmark id) */
export const ITEM_FOR = {
  library: "books", grocery: "groceries", school: "lunchbox", harbor: "ticket",
  park: "kite", bakery: "cake", museum: "dinosaur", "fire-station": "helmet",
  /* the party story (owner 2026-12-26) */
  "zech-house": "present", "party-supply": "balloons", "event-hall": "partyhat", "poschi-grill": "cloche",
  /* the scenic lookouts: a camera for the views by the water, binoculars on the hilltop */
  "point-lookout": "camera", "lake-view": "camera", "hilltop-lookout": "binoculars",
};

/* CCS palette */
const C = { blue: "#1273B0", yellow: "#F2B705", red: "#C8323C", green: "#2E8B57", white: "#F4F4F2", tan: "#D9A45B", dark: "#26313B" };
/* a little light of its own, so the object reads inside the orb at night and from down the road */
const mat = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0, emissive: hex, emissiveIntensity: 0.22, ...o });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

function books() {
  const g = new THREE.Group(), pages = mat(C.white);
  [[C.blue, 0.86, 0.06], [C.red, 0.8, -0.1], [C.yellow, 0.74, 0.12]].forEach(([c, w, turn], i) => {
    const b = new THREE.Group();
    b.add(box(w, 0.17, 0.6, mat(c)));
    const p = box(w - 0.05, 0.13, 0.62, pages); p.position.x = 0.03; b.add(p);   /* the pages show on one long side */
    b.position.y = -0.2 + i * 0.18; b.rotation.y = turn; g.add(b);
  });
  return g;
}
function groceries() {
  const g = new THREE.Group();
  const carton = new THREE.Group();
  carton.add(box(0.32, 0.52, 0.32, mat(C.white)));
  const band = box(0.33, 0.16, 0.33, mat(C.blue)); band.position.y = 0.04; carton.add(band);
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.18, 4, 1), mat(C.white)); top.rotation.y = Math.PI / 4; top.position.y = 0.35; carton.add(top);
  carton.position.set(-0.28, 0, 0); g.add(carton);
  const loaf = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 6, 12), mat(C.tan)); loaf.rotation.z = Math.PI / 2; loaf.scale.set(1, 1, 0.9); loaf.position.set(0.25, -0.12, 0.05); g.add(loaf);
  return g;
}
function lunchbox() {
  const g = new THREE.Group();
  g.add(box(0.8, 0.5, 0.34, mat(C.red)));
  const lid = box(0.82, 0.08, 0.36, mat(C.yellow)); lid.position.y = 0.2; g.add(lid);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 20, Math.PI), mat(C.dark)); handle.position.y = 0.25; g.add(handle);
  return g;
}
function ticket() {
  const g = new THREE.Group();
  [0, 1].forEach((i) => {
    const t = new THREE.Group();
    t.add(box(0.95, 0.46, 0.03, mat(i ? C.yellow : C.white)));
    const stripe = box(0.06, 0.46, 0.035, mat(C.blue)); stripe.position.x = 0.26; t.add(stripe);
    const line = box(0.42, 0.06, 0.035, mat(C.dark)); line.position.set(-0.12, 0.08, 0); t.add(line);
    const line2 = box(0.3, 0.06, 0.035, mat(C.dark)); line2.position.set(-0.18, -0.08, 0); t.add(line2);
    t.position.set(i * 0.12, i * -0.12, i * -0.05); t.rotation.z = i ? -0.12 : 0.1; g.add(t);
  });
  return g;
}
function kite() {
  const g = new THREE.Group();
  const s = new THREE.Shape(); s.moveTo(0, 0.6); s.lineTo(0.38, 0.05); s.lineTo(0, -0.55); s.lineTo(-0.38, 0.05); s.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(s), mat(C.blue, { side: THREE.DoubleSide }));
  g.add(sail);
  const half = new THREE.Shape(); half.moveTo(0, 0.6); half.lineTo(0.38, 0.05); half.lineTo(0, 0.05); half.closePath();
  const top = new THREE.Mesh(new THREE.ShapeGeometry(half), mat(C.yellow, { side: THREE.DoubleSide })); top.position.z = 0.005; g.add(top);
  const stick = mat(C.dark);
  const v = box(0.03, 1.15, 0.03, stick); v.position.set(0, 0.03, 0.02); g.add(v);
  const h = box(0.76, 0.03, 0.03, stick); h.position.set(0, 0.05, 0.02); g.add(h);
  const string = box(0.015, 0.5, 0.015, stick); string.position.set(0, -0.78, 0); g.add(string);   /* the tail hangs on a string */
  [C.red, C.yellow, C.red].forEach((c, i) => { const bow = box(0.12, 0.06, 0.02, mat(c)); bow.position.set(0, -0.66 - i * 0.15, 0.01); bow.rotation.z = 0.4; g.add(bow); });
  g.rotation.z = 0.25;
  return g;
}
function rolls() {
  const g = new THREE.Group(), m = mat(C.tan, { roughness: 0.7 });
  [[-0.25, -0.12, 0.1], [0.25, -0.12, -0.05], [0, 0.12, 0]].forEach(([x, y, z]) => {
    const r = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), m); r.scale.set(1.25, 0.8, 1); r.position.set(x, y, z); g.add(r);
  });
  return g;
}
function cake() {
  const g = new THREE.Group(), icing = mat(C.white, { roughness: 0.6 }), band = mat(C.blue);
  const low = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 24), icing); low.position.y = -0.2; g.add(low);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 24), icing); top.position.y = 0.07; g.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 28), band); ring.rotation.x = Math.PI / 2; ring.position.y = -0.2; g.add(ring);
  [[-0.12, 0], [0.12, 0], [0, 0.12]].forEach(([x, z]) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), mat(C.yellow)); c.position.set(x, 0.27, z); g.add(c);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), mat(C.yellow, { emissiveIntensity: 0.8 })); f.scale.y = 1.5; f.position.set(x, 0.38, z); g.add(f);
  });
  return g;
}
function present() {
  const g = new THREE.Group(), wrap = mat(C.blue), ribbon = mat(C.yellow);
  g.add(box(0.62, 0.5, 0.62, wrap));
  const a = box(0.65, 0.52, 0.1, ribbon), b = box(0.1, 0.52, 0.65, ribbon); g.add(a, b);
  [-1, 1].forEach((sd) => { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 16), ribbon); loop.position.set(sd * 0.09, 0.32, 0); loop.rotation.y = Math.PI / 2; loop.rotation.x = sd * 0.5; g.add(loop); });
  g.rotation.y = 0.5;
  return g;
}
function balloons() {
  const g = new THREE.Group(), str = mat(C.white);
  [[C.blue, -0.2, 0.15], [C.yellow, 0.2, 0.2], [C.red, 0, 0.42]].forEach(([c, x, y]) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat(c, { roughness: 0.3 })); b.scale.y = 1.2; b.position.set(x, y, 0); g.add(b);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 4), str); s.position.set(x / 2, y - 0.42, 0); s.rotation.z = x * 0.9; g.add(s);
  });
  return g;
}
function partyhat() {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 24), mat(C.blue)); g.add(cone);
  [-0.15, 0.05].forEach((y, i) => { const st = new THREE.Mesh(new THREE.TorusGeometry(0.32 * (0.375 - y) / 0.75 + 0.01, 0.025, 6, 24), mat(i ? C.white : C.yellow)); st.rotation.x = Math.PI / 2; st.position.y = y; g.add(st); });
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), mat(C.yellow)); pom.position.y = 0.4; g.add(pom);
  g.rotation.z = 0.15;
  return g;
}
function cloche() {
  const g = new THREE.Group(), steel = mat("#c9ced4", { metalness: 0.6, roughness: 0.3, emissiveIntensity: 0.12 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.04, 28), mat(C.white)); plate.position.y = -0.2; g.add(plate);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel); dome.position.y = -0.18; g.add(dome);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), steel); knob.position.y = 0.27; g.add(knob);
  return g;
}
function dinosaur() {
  const g = new THREE.Group(), m = mat(C.green), dark = mat(C.dark);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), m); body.scale.set(1.4, 0.85, 0.85); g.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.55, 10), m); neck.position.set(0.36, 0.3, 0); neck.rotation.z = -0.6; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), m); head.scale.set(1.4, 0.9, 0.9); head.position.set(0.56, 0.55, 0); g.add(head);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), dark); eye.position.set(0.62, 0.59, 0.09); g.add(eye);
  const eye2 = eye.clone(); eye2.position.z = -0.09; g.add(eye2);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.6, 10), m); tail.position.set(-0.6, 0.0, 0); tail.rotation.z = Math.PI / 2 + 0.25; g.add(tail);
  [[0.2, 0.15], [0.2, -0.15], [-0.2, 0.15], [-0.2, -0.15]].forEach(([x, z]) => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), m); leg.position.set(x, -0.33, z); g.add(leg); });
  g.position.y = 0.05;
  return g;
}
function helmet() {
  const g = new THREE.Group(), red = mat(C.red, { roughness: 0.35 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), red); g.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.04, 24), red); brim.scale.set(1, 1, 1.15); brim.position.set(-0.05, 0, 0); g.add(brim);
  const crest = box(0.62, 0.08, 0.05, red); crest.position.y = 0.32; g.add(crest);
  const s = new THREE.Shape(); s.moveTo(0, 0.13); s.lineTo(0.11, 0.06); s.lineTo(0.08, -0.1); s.lineTo(0, -0.14); s.lineTo(-0.08, -0.1); s.lineTo(-0.11, 0.06); s.closePath();
  const badge = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false }), mat(C.yellow, { metalness: 0.4, roughness: 0.35 }));
  badge.position.set(0.33, 0.2, 0); badge.rotation.y = Math.PI / 2; badge.rotation.x = -0.35; g.add(badge);
  g.position.y = -0.18; g.scale.setScalar(1.25);
  return g;
}
function camera() {
  const g = new THREE.Group(), dark = mat(C.dark, { roughness: 0.45 }), blue = mat(C.blue, { roughness: 0.3, metalness: 0.3 });
  g.add(box(0.9, 0.56, 0.34, dark));
  const grip = box(0.18, 0.5, 0.4, dark); grip.position.set(-0.38, -0.02, 0.02); g.add(grip);
  const hump = box(0.32, 0.14, 0.3, dark); hump.position.set(0.05, 0.34, 0); g.add(hump);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.32, 24), dark); lens.rotation.x = Math.PI / 2; lens.position.set(0.08, -0.02, 0.32); g.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), blue); glass.position.set(0.08, -0.02, 0.485); g.add(glass);
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), mat(C.yellow)); button.position.set(-0.3, 0.31, 0); g.add(button);
  g.rotation.y = -0.5;
  return g;
}
function binoculars() {
  const g = new THREE.Group(), dark = mat(C.dark, { roughness: 0.45 }), blue = mat(C.blue, { roughness: 0.3, metalness: 0.3 });
  for (const x of [-0.22, 0.22]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.7, 20), dark); tube.rotation.x = Math.PI / 2; tube.position.set(x, 0, 0); g.add(tube);
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 16), dark); eye.rotation.x = Math.PI / 2; eye.position.set(x, 0, -0.42); g.add(eye);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), blue); glass.position.set(x, 0, 0.352); g.add(glass);
  }
  const bridge = box(0.3, 0.12, 0.3, dark); g.add(bridge);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), mat(C.yellow)); knob.position.set(0, 0.11, -0.12); g.add(knob);
  g.rotation.set(0.35, -0.6, 0);
  return g;
}
const BUILD = { books, groceries, lunchbox, ticket, kite, rolls, cake, present, balloons, partyhat, cloche, dinosaur, helmet, camera, binoculars };
/** Builds the object for a stop (landmark id) or an item name; unknown ones get a yellow star-like gem. */
export function makeItem(idOrItem) {
  const f = BUILD[ITEM_FOR[idOrItem] || idOrItem];
  const g = new THREE.Group();
  g.add(f ? f() : new THREE.Mesh(new THREE.OctahedronGeometry(0.4), mat(C.yellow, { emissiveIntensity: 0.3 })));
  g.scale.setScalar(ITEM_SCALE);
  return g;
}

/* a soft glass orb: bright at the rim, clear in the middle (fresnel), yellow */
function orbMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { color: { value: new THREE.Color(C.yellow) }, fade: { value: 1 } },
    vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
    fragmentShader: "uniform vec3 color; uniform float fade; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = (0.08 + 0.75 * pow(f, 2.2)) * fade; gl_FragColor = vec4(color * (0.9 + 0.6 * f), a); }",
  });
}

/** easing: fast then gently slowing (decelerating) */
export const easeOut = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** The goal orb. show(dest, stopId) puts it over a stop; pop() plays the pop and hides it; update(dt) each frame. */
export function makeGoalOrb(scene) {
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const float = new THREE.Group(); root.add(float);
  const shellMat = orbMaterial();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(ORB_R, 40, 24), shellMat); shell.renderOrder = 3; float.add(shell);
  const holder = new THREE.Group(); float.add(holder);
  /* a soft glow on the road under the orb, so the spot reads from far away */
  const spotMat = new THREE.MeshBasicMaterial({ color: C.yellow, transparent: true, opacity: 0.32, depthWrite: false });
  const spot = new THREE.Mesh(new THREE.CircleGeometry(ORB_R * 1.25, 40), spotMat); spot.rotation.x = -Math.PI / 2; spot.position.y = 0.07; spot.renderOrder = 2; root.add(spot);
  /* the pop ring */
  const ringMat = new THREE.MeshBasicMaterial({ color: C.yellow, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(ORB_R * 0.92, ORB_R, 48), ringMat); ring.renderOrder = 4; ring.visible = false; float.add(ring);
  let item = null, t = 0, popT = -1, ringFaces = null;

  const clearItem = () => {
    if (!item) return;
    holder.remove(item);
    item.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    item = null;
  };
  const api = {
    root,
    get visible() { return root.visible; },
    get popping() { return popT >= 0; },
    /** places the orb over the stop with that stop's object */
    show(dest, stopId) {
      clearItem(); item = makeItem(stopId); holder.add(item);
      root.position.set(dest.x, dest.y, dest.z); root.visible = true;
      popT = -1; ring.visible = false; shellMat.uniforms.fade.value = 1; spotMat.opacity = 0.32;
      holder.position.set(0, 0, 0); holder.scale.setScalar(1);
    },
    hide() { root.visible = false; popT = -1; clearItem(); },
    /** the stop is done: the ring spreads and fades, the object rises and shrinks away */
    pop(camera) {
      if (!root.visible) return;
      popT = 0; ring.visible = true; ring.scale.setScalar(1); ringFaces = camera || null;
    },
    update(dt, camera) {
      if (!root.visible) return;
      t += dt;
      float.position.y = ORB_Y + Math.sin(t * 2.1) * 0.12;   /* a slow, smooth float */
      if (item) item.rotation.y += dt * 0.7;                  /* and a slow turn */
      if (popT < 0) return;
      popT += dt;
      const k = easeOut(popT / POP_S);
      if (camera || ringFaces) ring.lookAt((camera || ringFaces).position);
      ring.scale.setScalar(1 + 2.6 * k); ringMat.opacity = 0.85 * (1 - k);
      shellMat.uniforms.fade.value = 1 - k; spotMat.opacity = 0.32 * (1 - k);
      holder.position.y = 2.2 * k; holder.scale.setScalar(Math.max(0.001, 1 - k));
      if (popT >= POP_S) api.hide();
    },
  };
  return api;
}

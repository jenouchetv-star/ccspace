// Ribbon Road: the cars, built in code (a sporty little coupe: glossy paint, dark glass, lit tail lights).
// Model space: +X is the front, +Y up, the car 4.4 m long and 1.9 m wide, wheels on y = 0.
import * as THREE from "three";
import { GLTFLoader } from "/assets/vendor/three/0.160.0/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "/assets/vendor/three/0.160.0/addons/utils/BufferGeometryUtils.js";

export const CAR_COLORS = [
  { id: "blue", name: "Blue", paint: "#1273B0" },
  { id: "yellow", name: "Yellow", paint: "#F2B705" },
  { id: "red", name: "Red", paint: "#C8323C" },
];

function profile(points) { const s = new THREE.Shape(); s.moveTo(...points[0]); for (const p of points.slice(1)) s.lineTo(...p); s.closePath(); return s; }
function extrude(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -depth / 2); return g;
}
function contactShadow() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, "rgba(0,0,0,.7)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

/* a smooth body lofted through cross-sections [x, halfWidth, bottom, top]; n shapes the corners (2 round, 4 boxy) */
function loft(sections, n = 3.2, ring = 28) {
  const pos = [], idx = [];
  const sgn = (v) => (v < 0 ? -1 : 1), pw = (v) => sgn(v) * Math.pow(Math.abs(v), 2 / n);
  const uv = [], x0 = sections[0][0], x1 = sections[sections.length - 1][0];
  for (const [x, hw, y0, y1] of sections) {
    const yc = (y0 + y1) / 2, hy = (y1 - y0) / 2;
    for (let i = 0; i < ring; i++) { const a = (i / ring) * Math.PI * 2; pos.push(x, yc + hy * pw(Math.sin(a)), hw * pw(Math.cos(a))); uv.push((x - x0) / (x1 - x0), i / ring); }
  }
  for (let s = 1; s < sections.length; s++) for (let i = 0; i < ring; i++) {
    const a = (s - 1) * ring + i, b = (s - 1) * ring + ((i + 1) % ring), c = s * ring + i, d = s * ring + ((i + 1) % ring);
    idx.push(a, c, b, b, c, d);
  }
  for (const [end, flip] of [[0, true], [sections.length - 1, false]]) {
    const [x, , y0, y1] = sections[end], ci = pos.length / 3; pos.push(x, (y0 + y1) / 2, 0); uv.push(end ? 1 : 0, 0.25);
    for (let i = 0; i < ring; i++) { const a = end * ring + i, b = end * ring + ((i + 1) % ring); flip ? idx.push(ci, a, b) : idx.push(ci, b, a); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ---- car textures, drawn in code ---- */
const cv2 = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
/* the body's detail map (white = paint shows through): u runs rear to front, v round the body
   (0 right side, 0.25 top, 0.5 left side, 0.75 underneath). Door and panel seams, a dark lower trim, a fuel cap, a side vent. */
function bodyDetail() {
  const W = 1024, H = 512, c = cv2(W, H), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  const X = (x) => ((x + 2.32) / 4.64) * W, V = (v) => v * H;
  const sides = [0, 0.5];
  /* darker rocker panel along the bottom of each side */
  g.fillStyle = "#3a3d44";
  g.fillRect(0, V(0.62), W, V(0.26)); g.fillRect(0, V(0.12), W, V(0.02)); g.fillRect(0, V(0.86), W, V(0.02));
  g.strokeStyle = "rgba(20,22,26,.85)"; g.lineWidth = 2.2;
  const seam = (x, va, vb) => { g.beginPath(); g.moveTo(X(x), V(va)); g.lineTo(X(x), V(vb)); g.stroke(); };
  for (const sv of sides) {
    const a = sv - 0.1, b = sv + 0.1;
    seam(-0.42, sv === 0 ? 0 : a, sv === 0 ? 0.1 : b); seam(1.05, sv === 0 ? 0 : a, sv === 0 ? 0.1 : b);
    if (sv === 0) { seam(-0.42, 0.9, 1); seam(1.05, 0.9, 1); }
    /* door handle */
    g.fillStyle = "rgba(30,32,36,.75)"; g.fillRect(X(-0.2), V(sv === 0 ? 0.03 : 0.47), X(0.05) - X(-0.2), 6);
    /* side vent behind the front wheel */
    g.fillStyle = "rgba(15,16,18,.85)"; for (let k = 0; k < 3; k++) g.fillRect(X(0.75 + k * 0.06), V(sv === 0 ? 0.02 : 0.46), 5, V(0.05));
  }
  /* hood and trunk shut lines */
  g.beginPath(); g.moveTo(X(1.0), V(0.12)); g.lineTo(X(1.0), V(0.38)); g.moveTo(X(-1.72), V(0.12)); g.lineTo(X(-1.72), V(0.38)); g.stroke();
  /* fuel cap on the right rear */
  g.beginPath(); g.arc(X(-1.45), V(0.07), 11, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/* metallic flake: a fine bumpy normal map under the clear coat */
function flakes() {
  const N = 256, c = cv2(N, N), g = c.getContext("2d"), img = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const a = Math.random() * Math.PI * 2, k = Math.random() * 40; img.data[i * 4] = 128 + Math.cos(a) * k; img.data[i * 4 + 1] = 128 + Math.sin(a) * k; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 5); return t;
}
/* tyre tread round the outside, lettering-free sidewall rings */
function treadTex() {
  const c = cv2(256, 64), g = c.getContext("2d");
  g.fillStyle = "#1b1c1f"; g.fillRect(0, 0, 256, 64);
  g.fillStyle = "#0d0e10"; for (let x = 0; x < 256; x += 10) { g.fillRect(x, 8, 4, 20); g.fillRect(x + 5, 36, 4, 20); }
  g.fillRect(0, 30, 256, 4);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1); return t;
}

/** A coupe in the given paint colour. Returns { group, wheels: [fl, fr, rl, rr], tail, body }. */
export function buildCoupe(paint) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const paintMat = new THREE.MeshPhysicalMaterial({ color: paint, map: bodyDetail(), normalMap: flakes(), normalScale: new THREE.Vector2(0.18, 0.18),
    metalness: 0.65, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04 });
  const plainPaint = new THREE.MeshPhysicalMaterial({ color: paint, normalMap: paintMat.normalMap, normalScale: new THREE.Vector2(0.18, 0.18), metalness: 0.65, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#0b1118", metalness: 0.3, roughness: 0.04, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: "#141518", roughness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#8d9198", metalness: 0.9, roughness: 0.3 });
  const rimMat = new THREE.MeshStandardMaterial({ color: "#2a2d33", metalness: 0.8, roughness: 0.35 });
  /* the lower body: a long low wedge, wide hips at the back wheels, a pinched nose */
  const lower = loft([[-2.3, 0.74, 0.36, 0.78], [-2.2, 0.88, 0.3, 0.88], [-1.75, 0.97, 0.28, 0.94], [-1.2, 0.98, 0.28, 0.95], [-0.4, 0.93, 0.28, 0.93],
    [0.5, 0.93, 0.28, 0.9], [1.2, 0.95, 0.28, 0.83], [1.7, 0.92, 0.3, 0.74], [2.12, 0.84, 0.32, 0.62], [2.32, 0.66, 0.36, 0.52]], 3.6);
  const lb = new THREE.Mesh(lower, paintMat); lb.castShadow = true; body.add(lb);
  /* the cabin: dark glass, a fastback roof */
  const cabin = loft([[-1.75, 0.66, 0.86, 0.9], [-1.4, 0.72, 0.86, 1.08], [-0.9, 0.76, 0.86, 1.28], [-0.3, 0.77, 0.86, 1.36], [0.2, 0.76, 0.86, 1.34],
    [0.6, 0.74, 0.86, 1.2], [1.0, 0.71, 0.86, 0.98], [1.18, 0.68, 0.86, 0.88]], 2.8);
  const cb = new THREE.Mesh(cabin, glass); cb.castShadow = true; body.add(cb);
  const roof = loft([[-0.9, 0.5, 1.25, 1.31], [-0.6, 0.56, 1.3, 1.372], [-0.1, 0.58, 1.33, 1.388], [0.25, 0.56, 1.3, 1.362], [0.45, 0.5, 1.24, 1.3]], 2.6);
  body.add(new THREE.Mesh(roof, plainPaint));
  /* spoiler, side skirts, bumpers */
  const sp = new THREE.Mesh(loft([[-2.24, 0.82, 0.93, 0.97], [-1.98, 0.84, 0.95, 1.02]], 4), plainPaint); body.add(sp);
  const rb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 1.3), dark); rb.position.set(-2.27, 0.4, 0); body.add(rb);
  for (const z of [-0.45, 0.45]) { const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12), chrome); ex.rotation.z = Math.PI / 2; ex.position.set(-2.32, 0.38, z); body.add(ex); }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.9), dark); grille.position.set(2.31, 0.42, 0); body.add(grille);
  /* lights: a red bar across the back, white headlights */
  const tailMat = new THREE.MeshStandardMaterial({ color: "#3a0508", emissive: new THREE.Color("#ff1e28"), emissiveIntensity: 2.2 });
  const tail = new THREE.Group();
  for (const z of [-0.56, 0.56]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.4), tailMat); t.position.set(-2.27, 0.72, z); t.rotation.y = z > 0 ? -0.25 : 0.25; tail.add(t); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.74), tailMat); bar.position.set(-2.3, 0.73, 0); tail.add(bar);
  body.add(tail);
  const headMat = new THREE.MeshStandardMaterial({ color: "#ddd", emissive: new THREE.Color("#fff4dc"), emissiveIntensity: 1.6 });
  for (const z of [-0.58, 0.58]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.36), glass); housing.position.set(2.1, 0.61, z); housing.rotation.z = -0.4; body.add(housing);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.3), headMat); strip.position.set(2.11, 0.635, z); strip.rotation.z = -0.4; body.add(strip);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, 0.44), new THREE.MeshStandardMaterial({ color: "#f3f1ea", roughness: 0.6 })); plate.position.set(-2.3, 0.52, 0); body.add(plate);
  /* wheels: tyre, rim, spokes */
  const wheels = [];
  const tyre = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 24); tyre.rotateX(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 16); rim.rotateX(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ map: treadTex(), roughness: 0.9 });
  const tyreMats = [tyreMat, dark, dark];   /* cylinder groups: side round, top cap, bottom cap */
  for (const [x, z] of [[1.36, 0.8], [1.36, -0.8], [-1.36, 0.8], [-1.36, -0.8]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.36, z);
    const spin = new THREE.Group(); pivot.add(spin);
    const t = new THREE.Mesh(tyre, tyreMats); t.castShadow = true; spin.add(t);
    spin.add(new THREE.Mesh(rim, rimMat));
    for (let k = 0; k < 5; k++) { const sp2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.3), chrome); sp2.rotation.z = (k / 5) * Math.PI; spin.add(sp2); }
    group.add(pivot); wheels.push({ pivot, spin });
  }
  /* a soft dark shadow under the car keeps it sitting on the road */
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.8), new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; group.add(sh);
  return { group, body, wheels, tail, tailMat, paintMat, plainPaint };
}

/** The player's car in the scene, following the physics car. */
export function makePlayerCar(scene, color = CAR_COLORS[0]) {
  const m = buildCoupe(color.paint);
  scene.add(m.group);
  let pitch = 0, roll = 0, lastY = null, steerVis = 0;
  return {
    mesh: m.group,
    setColor(c) { m.paintMat.color.set(c.paint); m.plainPaint.color.set(c.paint); },
    sync(car, input, dt) {
      m.group.position.set(car.x, car.y, car.z);
      m.group.rotation.set(0, Math.PI / 2 - car.heading, 0);
      /* lean into turns, tip up and down on ramps */
      const moved = Math.abs(car.speed) * dt;
      if (lastY !== null && moved > 0.02) pitch += (Math.atan2(car.y - lastY, moved) * Math.sign(car.speed) - pitch) * Math.min(1, dt * 8);
      lastY = car.y;
      roll += ((input.steer || 0) * Math.min(1, Math.abs(car.speed) / 20) * 0.06 - roll) * Math.min(1, dt * 6);
      m.body.rotation.set(-roll, 0, pitch);
      steerVis += ((input.steer || 0) * 0.42 - steerVis) * Math.min(1, dt * 10);
      for (let i = 0; i < 4; i++) { const w = m.wheels[i]; if (i < 2) w.pivot.rotation.y = -steerVis; w.spin.rotation.z -= (car.speed * dt) / 0.36; }
      m.tailMat.emissiveIntensity = input.brake > 0.1 ? 5 : 2.2;
    },
  };
}

/* ---------- the cars (owner, 2026-12-23): vinish.dev models, CC BY 4.0, restyled by kids in the game.
   The credit line on the start page must stay while these models are used. ---------- */

/** The cars a kid can drive. More unlock with stars earned on errands (owner: "reach a certain score to unlock"). */
export const CARS = [
  { id: "coupe", name: "CCS Coupe", file: "rear-engine-sports-coupe.glb", stars: 0 },
  { id: "hatch", name: "Ultra ZE5", file: "hot-hatchback.glb", stars: 0 },
  { id: "fastback", name: "Turbo AC", file: "electric-fastback.glb", stars: 0 },
  /* the JAS V8 is now vinish.dev's Mid-Engine Supercar (owner 2026-12-27: "replace the JAS V8 with another model car thats
     sporty"), LOD copies and collision shapes stripped; the id stays "suv" so a saved pick still opens this car */
  { id: "suv", name: "JAS V8", file: "mid-engine-supercar.glb", stars: 0 },
];
/* car paints (owner 2026-12-26: deeper, real-car colours in place of blue, yellow, green, orange and purple) */
export const PAINTS = [
  { id: "dark-blue", name: "Dark blue", hex: "#1B3A6B" }, { id: "grey-blue", name: "Greyish blue", hex: "#6A7F96" }, { id: "red", name: "Red", hex: "#C8323C" },
  { id: "dark-teal", name: "Dark teal", hex: "#1E5257" }, { id: "silver", name: "Silver", hex: "#B9BEC4" }, { id: "grey", name: "Grey", hex: "#6E737A" },
  { id: "white", name: "White", hex: "#EDEDED" }, { id: "black", name: "Black", hex: "#1B1C20" },
];
/* a paint saved before the change opens as the colour that took its place */
export const OLD_PAINTS = { blue: "dark-blue", yellow: "grey-blue", green: "dark-teal", orange: "silver", purple: "grey" };
export const RIMS = [
  { id: "silver", name: "Silver", hex: "#C9CDD3", metal: 1, rough: 0.25 }, { id: "gunmetal", name: "Gunmetal", hex: "#4A4F57", metal: 1, rough: 0.35 },
  { id: "black", name: "Black", hex: "#16171A", metal: 0.6, rough: 0.45 }, { id: "gold", name: "Gold", hex: "#C9A23F", metal: 1, rough: 0.3 },
];
export const RIM_STYLES = [{ id: "original", name: "Original" }, { id: "aero", name: "Aero" }, { id: "five", name: "Five spoke" }, { id: "ten", name: "Ten spoke" }];
export const CALIPERS = [{ id: "yellow", name: "Yellow", hex: "#F2B705" }, { id: "red", name: "Red", hex: "#C8323C" }, { id: "blue", name: "Blue", hex: "#1273B0" }, { id: "black", name: "Black", hex: "#1B1C20" }];
export const LIGHTS = [{ id: "ccs", name: "CCS yellow", hex: "#F2B705" }, { id: "white", name: "White", hex: "#DCE8FF" }];
export const TINTS = [{ id: "light", name: "Light", opacity: 0.35 }, { id: "dark", name: "Dark", opacity: 0.8 }];

/* a wheel built in code: tyre with tread, a rim in one of the styles, a brake disc behind it.
   The wheel's axle is local x; +x faces out on the left side (the right-side wheels are turned round). */
function buildWheel(style, rimMat, R) {
  const g = new THREE.Group(), W = R * 0.66, rr = R * 0.7;
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(R, R, W, 40, 1, true).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ map: treadTex(), roughness: 0.9, side: THREE.DoubleSide }));
  const wall = new THREE.MeshStandardMaterial({ color: "#1a1b1e", roughness: 0.85 });
  for (const sx of [1, -1]) { const ring = new THREE.Mesh(new THREE.RingGeometry(rr, R, 40), wall); ring.rotation.y = sx * Math.PI / 2; ring.position.x = sx * W / 2; g.add(ring); }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.8, rr * 0.8, 0.03, 32).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#8b8e93", metalness: 0.9, roughness: 0.4 }));
  disc.position.x = -0.02; g.add(tyre, disc);
  const face = buildRimFace(style, rimMat, rr); face.position.x = W / 2 - 0.03; g.add(face);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/* the visible rim: hub, lip and spokes (or an aero plate), facing +x, rim radius rr */
function buildRimFace(style, rimMat, rr) {
  const face = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.2, rr * 0.22, 0.05, 20).rotateZ(Math.PI / 2), rimMat); face.add(hub);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rr * 0.97, 0.018, 8, 40).rotateY(Math.PI / 2), rimMat); face.add(lip);
  const spokes = style === "ten" ? 10 : 5;
  if (style === "aero") {
    const plate = new THREE.Mesh(new THREE.CircleGeometry(rr * 0.96, 40).rotateY(Math.PI / 2), rimMat); plate.position.x = -0.005; face.add(plate);
    const slotMat = new THREE.MeshStandardMaterial({ color: "#0e0f11", roughness: 0.8 });
    for (let i = 0; i < 5; i++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(0.004, rr * 0.42, rr * 0.16), slotMat); const a = (i / 5) * Math.PI * 2;
      sl.position.set(0.001, Math.cos(a) * rr * 0.6, Math.sin(a) * rr * 0.6); sl.rotation.x = -a + 0.5; face.add(sl); }
  } else {
    const bar = new THREE.BoxGeometry(0.035, rr * 0.8, style === "ten" ? rr * 0.07 : rr * 0.16);
    for (let i = 0; i < spokes; i++) { const sp = new THREE.Mesh(bar, rimMat); const a = (i / spokes) * Math.PI * 2;
      sp.position.set(0, Math.cos(a) * rr * 0.55, Math.sin(a) * rr * 0.55); sp.rotation.x = -a; face.add(sp); }
  }
  face.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return face;
}

/* repaints a CCS model: its colour attribute's alpha marks where the body paint is */
function vertexPaint(geo) {
  const c = geo.attributes.color, orig = Float32Array.from(c.array), n = c.count, base = [0, 0, 0];
  let k = 0;
  for (let i = 0; i < n; i++) if (orig[i * 4 + 3] > 0.5) { base[0] += orig[i * 4]; base[1] += orig[i * 4 + 1]; base[2] += orig[i * 4 + 2]; k++; }
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b, bl = lum(base[0] / k, base[1] / k, base[2] / k) || 1;
  const tmp = new THREE.Color();
  return { color: { set(hex) {
    tmp.set(hex);
    for (let i = 0; i < n; i++) {
      const a = orig[i * 4 + 3]; if (a < 0.5) continue;
      const sh = Math.min(2.2, lum(orig[i * 4], orig[i * 4 + 1], orig[i * 4 + 2]) / bl);
      c.array[i * 4] = tmp.r * sh; c.array[i * 4 + 1] = tmp.g * sh; c.array[i * 4 + 2] = tmp.b * sh;
    }
    c.needsUpdate = true;
  } } };
}

const loader = new GLTFLoader();
const cache = new Map();

/* the license plates (owner 2026-12-24: "change the license plates to the new car names"). The models share one
   sheet of 16 plates (2 across, 8 down) and each car shows one of them, so every plate on this sheet gets the name. */
const plates = new Map();
function plateTexture(name) {
  if (plates.has(name)) return plates.get(name);
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 512;
  const g = cv.getContext("2d"), text = name.toUpperCase();
  g.fillStyle = "#f4f6f8"; g.fillRect(0, 0, 512, 512);
  for (let col = 0; col < 2; col++) for (let row = 0; row < 8; row++) {
    const x = col * 256 + 5, y = row * 64 + 5, w = 246, h = 54;
    g.fillStyle = "#ffffff"; g.strokeStyle = "#1b2a3a"; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x, y, w, h, 7); g.fill(); g.stroke();
    g.fillStyle = "#123a6b"; g.textAlign = "center"; g.textBaseline = "middle";
    let size = 44; g.font = "700 " + size + "px Arial, sans-serif";
    while (g.measureText(text).width > w - 26 && size > 20) { size -= 2; g.font = "700 " + size + "px Arial, sans-serif"; }
    g.fillText(text, x + w / 2, y + h / 2 + 2);
  }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  plates.set(name, t);
  return t;
}

/** Loads a car model and turns it so it fits the game: front toward +X, wheels on y = 0, 4.4 m long.
    Returns { group, wheels: [{node, q0, front}], paint: Material[], rims: Material[], axes }. */
export async function loadCarModel(car, opts = {}) {
  if (!cache.has(car.id)) cache.set(car.id, loader.loadAsync("/assets/games/ribbon-road/cars/" + car.file));
  const gltf = await cache.get(car.id);
  const model = gltf.scene.clone(true);
  const paint = [], rims = [], calipers = [], leds = [], glass = [], tails = [], heads = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const own = mats.map((m) => {
      const c = m.clone();
      if (m.name === "Plate") { c.map = plateTexture(car.name); c.needsUpdate = true; }
      if (/^Paint_/.test(m.name)) paint.push(c);
      if (/^Alloy/.test(m.name)) rims.push(c);
      if (/^Caliper/.test(m.name)) calipers.push(c);
      if (m.name === "LED") leds.push(c);
      if (/^Glass/.test(m.name)) glass.push(c);
      if (/^(LED_Red|Lamp_Red|Lens_Red|Lamp_RedDark)$/.test(m.name)) tails.push(c);
      if (/^(Projector|Reflector)$/.test(m.name)) heads.push(c);
      return c;
    });
    o.material = Array.isArray(o.material) ? own : own[0];
  });
  /* a CCS model: one body with coloured vertices and wheel spots; the wheels are built here */
  const bodyNode = model.getObjectByName("Body");
  if (bodyNode && bodyNode.userData.wheels) {
    const R = bodyNode.userData.wheelRadius || 0.36, rimMat = new THREE.MeshStandardMaterial({ color: "#c9cdd3", metalness: 1, roughness: 0.25 });
    rims.push(rimMat);
    model.traverse((o) => { if (o.isMesh && o.geometry.attributes.color) {
      o.material = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
      paint.push(vertexPaint(o.geometry));
    } });
    ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"].forEach((name, i) => {
      const [x, y, z] = bodyNode.userData.wheels[i], hold = new THREE.Group();
      hold.name = name; hold.position.set(x, y, z); bodyNode.add(hold);
      const w = buildWheel(car.rimStyle || "aero", rimMat, R); if (i % 2) w.rotation.y = Math.PI; hold.add(w);
      hold.userData.rebuild = (style) => { hold.clear(); const nw = buildWheel(style, rimMat, R); if (i % 2) nw.rotation.y = Math.PI; hold.add(nw); };
    });
  }
  const W = (n) => model.getObjectByName(n);
  const fl = W("Wheel_FL"), fr = W("Wheel_FR"), rl = W("Wheel_RL"), rr = W("Wheel_RR");
  const p = (o) => o.getWorldPosition(new THREE.Vector3());
  model.updateMatrixWorld(true);
  const front = p(fl).add(p(fr)).multiplyScalar(0.5), back = p(rl).add(p(rr)).multiplyScalar(0.5);
  const fwd = front.clone().sub(back).setY(0).normalize();
  /* turn the model so its front faces +X */
  const align = new THREE.Group(); align.add(model);
  align.rotation.y = -Math.atan2(-fwd.z, fwd.x);
  align.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(align), size = box.getSize(new THREE.Vector3());
  const k = 4.4 / Math.max(size.x, 0.01);
  align.scale.setScalar(k);
  align.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(align), mid = box2.getCenter(new THREE.Vector3());
  align.position.set(-mid.x, -box2.min.y, -mid.z);
  const group = new THREE.Group(), tilt = new THREE.Group(); tilt.add(align); group.add(tilt);
  /* each wheel spins on its axle (the line between left and right wheels) and the front ones steer about up */
  const wheels = [fl, fr, rl, rr].map((node, i) => {
    const parentInv = new THREE.Quaternion(); node.parent.getWorldQuaternion(parentInv); parentInv.invert();
    /* the axle runs between the left and right wheel on this side, measured in the wheel's own parent space */
    const mate = i % 2 ? [fl, fr, rl, rr][i - 1] : [fl, fr, rl, rr][i + 1];
    const axle = node.position.clone().sub(mate.position).normalize();
    if (i % 2) axle.negate();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(parentInv).normalize();
    return { node, q0: node.quaternion.clone(), axle, up, front: i < 2 };
  });
  /* rim styles: hide the model's own rim parts and put a built rim face in their place */
  for (const w of wheels) {
    const parts = []; w.node.traverse((o) => { if (o.isMesh && /^(Alloy|Cap|Bolt)/.test(o.material.name || "")) parts.push(o); });
    const bb = new THREE.Box3(); w.node.traverse((o) => { if (o.isMesh && /Tyre|Tread|Sidewall/.test(o.material.name || "")) bb.expandByObject(o); });
    const inv = new THREE.Matrix4().copy(w.node.matrixWorld).invert(), lb = bb.clone().applyMatrix4(inv), sz = lb.getSize(new THREE.Vector3());
    const out = w.axle.clone().applyQuaternion(w.q0.clone().invert()).normalize();
    const side = w.node.position.clone().dot(w.axle) >= 0 ? 1 : -1;   /* left wheels face +axle, right wheels face -axle */
    const local = out.multiplyScalar(side), width = Math.abs(sz.dot(new THREE.Vector3(Math.abs(local.x), Math.abs(local.y), Math.abs(local.z))));
    const radius = Math.max(sz.x, sz.y, sz.z) / 2;
    w.keep = new Set(parts);
    w.setStyle = (style, rimMat) => {
      if (w.face) { w.node.remove(w.face); w.face = null; }
      for (const p of parts) p.visible = style === "original";
      if (style === "original") return;
      const f = buildRimFace(style, rimMat, radius * 0.7);
      f.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), local);
      f.position.copy(lb.getCenter(new THREE.Vector3())).addScaledVector(local, width * 0.42);
      w.node.add(f); w.face = f;
    };
  }
  const held = [];
  if (opts.merge) {
    const changing = new Set([...paint, ...rims, ...calipers, ...leds, ...glass, ...tails, ...heads]);
    mergeCarParts(tilt, wheels.map((w) => w.node), changing, new Set(), car.id + "|body", held);
    /* each wheel merges inside itself (it spins as one); the rim parts the rim-style picker hides stay apart */
    wheels.forEach((w, i) => mergeCarParts(w.node, [], changing, w.keep, car.id + "|w" + i, held));
  }
  return { group, tilt, wheels, paint, rims, calipers, leds, glass, tails, heads, id: car.id, held };
}

/* the new look (CCS 3D kit): a car's still parts merged into one mesh per material, so a car costs a few draw calls
   instead of about 94. The wheels (they spin, steer and change rim style) and a CCS body repainted through its own
   vertex colors stay as they are. The materials are the same objects, so paint, rim, light and tint changes still work. */
/* what a material looks like: copies of one model material give the same key */
const matKey = (m) => [m.type, m.name, m.map && m.map.uuid, m.normalMap && m.normalMap.uuid, m.color && m.color.getHex(), m.emissive && m.emissive.getHex(), m.emissiveIntensity,
  m.roughness, m.metalness, m.transparent, m.opacity, m.side, m.vertexColors, m.clearcoat, m.transmission].join("|");
/* a plain material (one color, no pictures, solid, not changed later) can share a material with others of the same
   finish, its color kept per vertex */
const plainKey = (m) => !m.map && !m.normalMap && !m.emissiveMap && !m.roughnessMap && !m.metalnessMap && !m.aoMap && !m.alphaMap && !m.transparent
  && !(m.emissive && m.emissive.getHex()) && (m.type === "MeshStandardMaterial" || m.type === "MeshPhysicalMaterial")
  ? ["plain", m.type, m.side, m.clearcoat, m.clearcoatRoughness, m.envMapIntensity, m.flatShading].join("|") : null;
/* the shared material reads each part's roughness and metalness from the vertices (attribute rm), so they look as before */
function perVertexFinish(m) {
  m.roughness = 1; m.metalness = 1;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 rm;\nvarying vec2 vRm;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRm = rm;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vRm;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vRm.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vRm.y;");
  };
  m.customProgramCacheKey = () => "ccs-rm";
  return m;
}
/* merged and far shapes are shared by every car of the same model (a town has many of each), counted so a shape is
   freed when the last car using it goes (review of phase 1, 2026-12-26) */
const shared = new Map();
function takeShared(key, build) {
  let e = shared.get(key);
  if (!e) { const g = build(); if (!g) return null; shared.set(key, (e = { g, refs: 0 })); }
  e.refs++; return e.g;
}
function giveShared(key) {
  const e = shared.get(key); if (!e) return;
  if (--e.refs <= 0) { e.g.dispose(); shared.delete(key); }
}
/** how many shared shapes are held (tests) */
export const sharedCount = () => shared.size;
/** a car leaving the scene gives back its shapes */
export function releaseCar(live) {
  live.dropped = true;
  dropFar(live, false);
  for (const k of live.held || []) giveShared(k);
  live.held = [];
}
const sliceGeo = (g, start, count) => { const out = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) out.setAttribute(n, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize, a.normalized)); return out; };
/* one part's shape, placed in the car's space, ready to merge */
function partShape(o, pi, mat, inv, keepAttrs, bake) {
  const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
  let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
  if (Array.isArray(o.material) && g.groups.length) { const gr = g.groups[pi], whole = g; g = sliceGeo(whole, gr.start, gr.count); whole.dispose(); }
  for (const n of Object.keys(g.attributes)) if (!keepAttrs.includes(n)) g.deleteAttribute(n);
  if (!g.attributes.normal) g.computeVertexNormals();
  const nv = g.attributes.position.count;
  if (keepAttrs.includes("uv") && !g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
  if (mat.vertexColors && keepAttrs.includes("color")) { if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nv * 3).fill(1), 3)); }
  else if (g.attributes.color) g.deleteAttribute("color");
  g.applyMatrix4(rel);
  if (rel.determinant() < 0) flipWinding(g);
  if (bake) bake(g, mat);
  return g;
}
/* plain parts keep their own color and finish per vertex (attributes color and rm) */
const bakeFinish = (g, mat) => {
  const c = mat.color, vc = mat.vertexColors && g.attributes.color, nv = g.attributes.position.count, col = new Float32Array(nv * 3), rm = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    col[i * 3] = c.r * (vc ? vc.getX(i) : 1); col[i * 3 + 1] = c.g * (vc ? vc.getY(i) : 1); col[i * 3 + 2] = c.b * (vc ? vc.getZ(i) : 1);
    rm[i * 2] = mat.roughness; rm[i * 2 + 1] = mat.metalness;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("rm", new THREE.BufferAttribute(rm, 2));
};
const mergeList = (list) => { if (!list.length) return null; if (list.length === 1) return list[0]; const g = mergeGeometries(list); for (const x of list) x.dispose(); return g; };

export function mergeCarParts(tilt, wheelNodes, changing = new Set(), keep = new Set(), tag = null, held = []) {
  tilt.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(tilt.matrixWorld).invert(), skip = new Set(), byKey = new Map(), done = [];
  for (const w of wheelNodes) w.traverse((o) => skip.add(o));
  tilt.traverse((o) => {
    if (o === tilt || !o.isMesh || skip.has(o) || keep.has(o) || o.isSkinnedMesh || o.morphTargetInfluences) return;
    const ca = o.geometry.attributes.color; if (ca && ca.itemSize === 4) return;   /* a CCS body repainted through its colors */
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const parts = Array.isArray(o.material) && o.geometry.groups.length ? o.geometry.groups.map((gr, i) => [i, mats[gr.materialIndex]]) : [[0, mats[0]]];
    for (const [pi, mat] of parts) {
      if (!mat) continue;
      /* the model gives each part its own copy of a material: copies that look the same share one mesh */
      const pk = changing.has(mat) ? null : plainKey(mat), key = pk || matKey(mat);
      let e = byKey.get(key);
      if (!e) { let m2 = mat; if (pk) { m2 = perVertexFinish(mat.clone()); m2.vertexColors = true; m2.color.set("#ffffff"); } byKey.set(key, (e = { mat: m2, pk, items: [] })); }
      e.items.push({ o, pi, mat });
    }
    done.push(o);
  });
  for (const [key, e] of byKey) {
    const build = () => mergeList(e.items.map((it) => partShape(it.o, it.pi, it.mat, inv, ["position", "normal", "uv", "color"], e.pk ? bakeFinish : null)));
    let g;
    if (tag) {
      const sk = tag + "|" + key + "|" + e.items.map((it) => it.o.geometry.uuid + "#" + it.pi).join(",");
      g = takeShared(sk, build); if (g) held.push(sk);
    } else g = build();
    if (!g) continue;
    const m = new THREE.Mesh(g, e.mat); m.castShadow = true; m.receiveShadow = false; tilt.add(m);
  }
  for (const o of done) {
    if (o.children.length) { o.geometry = new THREE.BufferGeometry(); o.castShadow = false; }   /* keeps its children (lamps, wheels) */
    else o.parent.remove(o);
  }
}

/* far cars (new look): past FAR_AT metres from the camera a merged car becomes one mesh plus its tail lamps and its
   head lamps, so a car far down the road costs 3 draw calls instead of about 50. Its wheels stop turning there. */
export const FAR_AT = 30;
const eye = new THREE.Vector3(0, 1e6, 0);
/** main.js tells the cars where the camera is, once a frame */
export function setCarEye(p) { eye.copy(p); }
const flipWinding = (geo) => {
  const n = geo.attributes.position.count;
  for (const a of Object.values(geo.attributes)) { const it = a.itemSize, arr = a.array; for (let t = 0; t < n; t += 3) for (let c = 0; c < it; c++) { const x = arr[(t + 1) * it + c]; arr[(t + 1) * it + c] = arr[(t + 2) * it + c]; arr[(t + 2) * it + c] = x; } }
};
/* what a far car looks like apart from its paint (the paint stays live, so repainting never rebuilds it) */
const farSig = (live) => [live.rimStyle || "", ...live.rims.map((m) => m.color.getHex() + ":" + m.metalness + ":" + m.roughness),
  ...live.calipers.map((m) => m.color.getHex()), ...live.leds.map((m) => m.color.getHex()), ...live.glass.map((m) => m.opacity)].join("|");
const farTint = new THREE.Color();
/* far body parts: one color per vertex; glass shows the dark inside of the car from far away */
const bakeFar = (g, m) => {
  const vc = m.vertexColors && g.attributes.color, rmIn = g.attributes.rm, n = g.attributes.position.count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
  if (m.color) farTint.copy(m.color); else farTint.set("#ffffff");
  if (m.transparent && m.opacity < 1) farTint.multiplyScalar(0.25);
  if (/Tyre|Tread|Sidewall|Rubber/i.test(m.name || "")) farTint.set("#1d1d1f");   /* tyres get their dark from a picture the far car does not use */
  for (let i = 0; i < n; i++) {
    col[i * 3] = farTint.r * (vc ? vc.getX(i) : 1); col[i * 3 + 1] = farTint.g * (vc ? vc.getY(i) : 1); col[i * 3 + 2] = farTint.b * (vc ? vc.getZ(i) : 1);
    rm[i * 2] = rmIn ? rmIn.getX(i) : m.roughness ?? 1; rm[i * 2 + 1] = rmIn ? rmIn.getY(i) : m.metalness ?? 0;
  }
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("rm", new THREE.BufferAttribute(rm, 2));
};
export function buildFar(live) {
  const tilt = live.tilt; tilt.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(tilt.matrixWorld).invert();
  const tailSet = new Set(live.tails), headSet = new Set([...live.heads, ...live.leds]), paintSet = new Set(live.paint);
  const groups = new Map();   /* which -> { mat, items } */
  tilt.traverseVisible((o) => {
    if (!o.isMesh || o.userData.farPart) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || !o.geometry.attributes.position || !o.geometry.attributes.position.count) return;
    const which = paintSet.has(m) ? "paint:" + [m.name, m.vertexColors, m.map && m.map.uuid].join(":") : tailSet.has(m) ? "tail" : headSet.has(m) ? "head" : "body";
    let gr = groups.get(which); if (!gr) groups.set(which, (gr = { mat: m, items: [] }));
    gr.items.push(o);
  });
  const far = new THREE.Group(); far.visible = false; far.userData.farPart = true;
  const fm = (live.farMats = live.farMats || {});
  if (!fm.body) fm.body = perVertexFinish(new THREE.MeshStandardMaterial({ vertexColors: true }));
  /* the far lamps join the car's lamp lists, so brake and night lighting still reach them */
  const lamp = (src) => { const l = perVertexFinish(src.clone()); l.vertexColors = true; l.transparent = false; l.opacity = 1; l.color.set("#ffffff"); return l; };
  if (!fm.tail && live.tails.length) { fm.tail = lamp(live.tails[0]); live.tails.push(fm.tail); }
  if (!fm.head && live.heads.length) { fm.head = lamp(live.heads[0]); live.heads.push(fm.head); }
  const sig = farSig(live), keys = [];
  for (const [which, gr] of groups) {
    const isPaint = which.startsWith("paint:");
    const attrs = isPaint ? ["position", "normal", ...(gr.mat.map || gr.mat.normalMap ? ["uv"] : []), ...(gr.mat.vertexColors ? ["color"] : [])] : ["position", "normal", "color", "rm"];
    const build = () => mergeList(gr.items.map((o) => partShape(o, 0, Array.isArray(o.material) ? o.material[0] : o.material, inv, attrs, isPaint ? null : bakeFar)));
    const key = (live.id || "car") + "|far|" + sig + "|" + which + "|" + gr.items.map((o) => o.geometry.uuid).join(",");
    const g = takeShared(key, build); if (!g) continue;
    keys.push(key);
    const mat = isPaint ? gr.mat : which === "tail" ? fm.tail || fm.body : which === "head" ? fm.head || fm.body : fm.body;
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.userData.farPart = true; far.add(mesh);
  }
  live.farHeld = keys; live.farSig = sig;
  tilt.add(far);
  return far;
}
function dropFar(live, rebuild = true) {
  if (!live.far) return;
  for (const k of live.farHeld || []) giveShared(k);
  live.farHeld = [];
  live.tilt.remove(live.far); live.far = null;
  for (const c of live.tilt.children) c.visible = true;
  if (rebuild) queueFar(live);   /* rebuilt in the new colors, in the background */
}
/* far versions are built ahead, one car at a time while the page is quiet, so building one never stalls driving */
const farQueue = [];
let farBusy = false;
function queueFar(live) {
  farQueue.push(live);
  if (farBusy) return;
  farBusy = true;
  const next = () => {
    const l = farQueue.shift();
    if (!l) { farBusy = false; return; }
    if (!l.far && !l.dropped) l.far = buildFar(l);
    (window.requestIdleCallback || ((f) => setTimeout(f, 120)))(next, { timeout: 800 });
  };
  setTimeout(next, 600);
}
/* shows the near car or the far one */
function chooseFar(live, at) {
  const want = at.distanceToSquared(eye) > FAR_AT * FAR_AT;
  if (want && !live.far) live.far = buildFar(live);
  if (!live.far || live.far.visible === want) return;
  for (const c of live.tilt.children) c.visible = c === live.far ? want : !want;
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
/** The player's car from a real model. Until it loads, the code-built coupe stands in. */
export function makeModelCar(scene, opts = {}) {
  const stand = buildCoupe((opts.paint || PAINTS[0]).hex);
  scene.add(stand.group);
  const look = { caliper: CALIPERS[0], light: LIGHTS[0], tint: TINTS[0], rimStyle: "original" };
  const rimFaceMat = new THREE.MeshStandardMaterial({ color: "#C9CDD3", metalness: 1, roughness: 0.25 });
  let live = null, spin = 0, steerVis = 0, pitch = 0, roll = 0, lastY = null, paintHex = (opts.paint || PAINTS[0]).hex, rim = opts.rim || RIMS[0];
  const apply = () => {
    if (!live) return;
    for (const m of live.paint) { m.color.set(paintHex); }
    for (const m of live.rims) { m.color.set(rim.hex); m.metalness = rim.metal; m.roughness = rim.rough; }
    for (const m of live.calipers) m.color.set(look.caliper.hex);
    for (const m of live.leds) { m.emissive.set(look.light.hex); m.color.set(look.light.hex); }
    for (const m of live.glass) { m.opacity = look.tint.opacity; m.transparent = true; }
    for (const w of live.wheels) if (w.setStyle) w.setStyle(look.rimStyle, rimFaceMat);
    live.rimStyle = look.rimStyle;
    /* a look change (not paint: the far car shows the live paint) throws the far car away; it is rebuilt in the background */
    if (live.far && live.farSig !== farSig(live)) dropFar(live);
  };
  /* lamps: tail lamps always glow and get much brighter on the brake; headlights glow, and at night throw a beam on the road */
  const RED = new THREE.Color("#ff1a14"), WARM = new THREE.Color("#fff1d6");
  const beam = new THREE.SpotLight("#fff1d6", 0, 60, 0.5, 0.55, 1.2);
  beam.position.set(2.1, 0.75, 0); beam.target.position.set(22, -0.5, 0); beam.castShadow = false;
  const glow = new THREE.PointLight("#ff2a1e", 0, 7, 1.6); glow.position.set(-2.6, 0.7, 0);
  let lampKey = "";
  const lamps = (brake, night) => {
    const key = (live ? "m" : "s") + (brake ? 1 : 0) + (night ? 1 : 0);
    if (key === lampKey) return; lampKey = key;
    if (opts.beams !== false) { beam.intensity = night ? 90 : 0; glow.intensity = night && brake ? 3 : 0; }
    if (!live) return;
    for (const m of live.tails) { m.emissive.copy(RED); m.emissiveIntensity = brake ? 6 : (night ? 1.6 : 0.9); m.toneMapped = !brake; m.needsUpdate = true; }
    for (const m of live.heads) { m.emissive.copy(WARM); m.emissiveIntensity = night ? 4 : 0.8; }
  };
  const api = {
    get mesh() { return live ? live.group : stand.group; },
    async setModel(car) {
      const next = await loadCarModel(car, { merge: !!opts.merge });
      const prev = api.mesh;
      next.group.position.copy(prev.position); next.group.rotation.copy(prev.rotation); next.group.visible = prev.visible;   /* take the old car's place, even while paused */
      scene.remove(prev);
      if (live) releaseCar(live);   /* gives its shapes back */
      live = next; scene.add(live.group); apply();
      if (opts.far) queueFar(live);
      if (opts.beams !== false) live.group.add(beam, beam.target, glow);   /* computer cars: lit lamps only, no real lights (too slow) */
      lampKey = "";
    },
    setPaint(p) { paintHex = p.hex; stand.paintMat.color.set(p.hex); apply(); },
    setRim(r) { rim = r; rimFaceMat.color.set(r.hex); rimFaceMat.metalness = r.metal; rimFaceMat.roughness = r.rough; apply(); },
    setRimStyle(style) { look.rimStyle = style; apply(); },
    setCaliper(c) { look.caliper = c; apply(); },
    setLight(l) { look.light = l; apply(); },
    setTint(t) { look.tint = t; apply(); },
    sync(car, input, dt, night = false) {
      const g = api.mesh, body = live ? live.tilt : stand.body;
      /* braking = pressing brake while still rolling forward (holding brake to back up is not braking) */
      lamps((input.brake || 0) > 0.1 && car.speed > 0.3 || !!input.handbrake, night);
      g.position.set(car.x, car.y, car.z);
      g.rotation.set(0, Math.PI / 2 - car.heading, 0);
      const moved = Math.abs(car.speed) * dt;
      if (lastY !== null && moved > 0.02) pitch += (Math.atan2(car.y - lastY, moved) * Math.sign(car.speed) - pitch) * Math.min(1, dt * 8);
      lastY = car.y;
      roll += ((input.steer || 0) * Math.min(1, Math.abs(car.speed) / 20) * 0.05 - roll) * Math.min(1, dt * 6);
      body.rotation.x = -roll; body.rotation.z = pitch;
      if (!live) { body.rotation.y = 0; return; }
      if (opts.far) chooseFar(live, g.position);
      steerVis += ((input.steer || 0) * 0.42 - steerVis) * Math.min(1, dt * 10);
      /* never turn the rim more than a little per frame, so fast spokes don't strobe backwards (wagon-wheel effect) */
      const turn = (car.speed * dt) / 0.34;
      spin += Math.sign(turn) * Math.min(Math.abs(turn), 0.22);
      for (const w of live.wheels) {
        qa.setFromAxisAngle(w.axle, spin);
        if (w.front) { qb.setFromAxisAngle(w.up, -steerVis); w.node.quaternion.copy(qb).multiply(qa).multiply(w.q0); }
        else w.node.quaternion.copy(qa).multiply(w.q0);
      }
    },
  };
  return api;
}

/* ---------- other cars: town traffic and race rivals ---------- */

/* traffic paints: ordinary car colors */
export const TRAFFIC_PAINTS = ["#EDEDED", "#1B1C20", "#8C929B", "#3E5C76", "#7A2E2E", "#C9CDD3", "#2F4F3E", "#B8A88A"];
/* rival paints: bright, one per rival */
export const RIVAL_PAINTS = ["#C8323C", "#2E8B57", "#E8742A", "#6B4BA8", "#F2B705"];

/** A computer car: a real model in a paint, drawn where its driver says, with the turns and jumps smoothed out.
    { show(on), place(c, dt, snap) } where c has x, y, z, heading, speed. */
export function makeOtherCar(scene, car, paintHex, opts = {}) {
  const m = makeModelCar(scene, { paint: { hex: paintHex }, beams: false, merge: !!opts.merge, far: !!opts.merge });
  m.setModel(car).then(() => m.setPaint({ hex: paintHex })).catch((e) => console.warn("car model", e));
  const at = { x: 0, y: 0, z: 0, heading: 0, speed: 0 }, still = { steer: 0, brake: 0, handbrake: false };
  let slow = 0;
  m.mesh.visible = false;
  return {
    show(on) { m.mesh.visible = on; },
    place(c, dt, snap, night = false) {
      const k = snap ? 1 : 1 - Math.exp(-dt * 10);
      at.x += (c.x - at.x) * k; at.y += (c.y - at.y) * k; at.z += (c.z - at.z) * k;
      at.heading += Math.atan2(Math.sin(c.heading - at.heading), Math.cos(c.heading - at.heading)) * (snap ? 1 : 1 - Math.exp(-dt * 8));
      const v = c.speed || 0;
      /* brake lights: on while slowing down, and while stopped (at a light or behind another car) */
      slow = dt > 0 ? Math.max(0, slow - dt * 2, (at.speed - v) / dt > 1.5 ? 0.4 : 0) : slow;
      at.speed = v; still.brake = slow > 0 ? 1 : 0; still.handbrake = Math.abs(v) < 0.5;
      m.sync(at, still, dt, night);
    },
  };
}

/** The race gate: two yellow posts and a banner across the road, set at a checkpoint. { set(cp, width), hide() } */
export function makeGate(scene) {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: "#F2B705", emissive: new THREE.Color("#F2B705"), emissiveIntensity: 0.35, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: "#0c1220", roughness: 0.6 });
  const post = new THREE.CylinderGeometry(0.28, 0.32, 6.2, 16);
  const left = new THREE.Mesh(post, yellow), right = new THREE.Mesh(post, yellow);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(1, 1.1, 0.25), yellow);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1, 0.22, 0.27), dark);
  /* a soft glowing band across the road where the gate is */
  const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 2.2), new THREE.MeshBasicMaterial({ color: "#F2B705", transparent: true, opacity: 0.28, depthWrite: false }));
  band.rotation.x = -Math.PI / 2;
  for (const o of [left, right, banner]) o.castShadow = true;
  g.add(left, right, banner, stripe, band);
  g.visible = false; scene.add(g);
  return {
    set(cp, width) {
      const w = width || 13;
      left.position.set(-w / 2, 3.1, 0); right.position.set(w / 2, 3.1, 0);
      banner.scale.x = w + 0.6; banner.position.set(0, 6.1, 0);
      stripe.scale.x = w + 0.62; stripe.position.set(0, 6.1, 0);
      band.scale.x = w; band.position.set(0, 0.06, 0);
      g.position.set(cp.x, cp.y, cp.z); g.rotation.set(0, -cp.heading, 0); g.visible = true;
    },
    hide() { g.visible = false; },
  };
}

// Ribbon Road: the cars, built in code (a sporty little coupe: glossy paint, dark glass, lit tail lights).
// Model space: +X is the front, +Y up, the car 4.4 m long and 1.9 m wide, wheels on y = 0.
import * as THREE from "three";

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
  for (const [x, hw, y0, y1] of sections) {
    const yc = (y0 + y1) / 2, hy = (y1 - y0) / 2;
    for (let i = 0; i < ring; i++) { const a = (i / ring) * Math.PI * 2; pos.push(x, yc + hy * pw(Math.sin(a)), hw * pw(Math.cos(a))); }
  }
  for (let s = 1; s < sections.length; s++) for (let i = 0; i < ring; i++) {
    const a = (s - 1) * ring + i, b = (s - 1) * ring + ((i + 1) % ring), c = s * ring + i, d = s * ring + ((i + 1) % ring);
    idx.push(a, c, b, b, c, d);
  }
  for (const [end, flip] of [[0, true], [sections.length - 1, false]]) {
    const [x, , y0, y1] = sections[end], ci = pos.length / 3; pos.push(x, (y0 + y1) / 2, 0);
    for (let i = 0; i < ring; i++) { const a = end * ring + i, b = end * ring + ((i + 1) % ring); flip ? idx.push(ci, a, b) : idx.push(ci, b, a); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A coupe in the given paint colour. Returns { group, wheels: [fl, fr, rl, rr], tail, body }. */
export function buildCoupe(paint) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const paintMat = new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#0b1118", metalness: 0.3, roughness: 0.04, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: "#141518", roughness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#c9ccd2", metalness: 1, roughness: 0.22 });
  /* the lower body: a long low wedge, wide hips at the back wheels, a pinched nose */
  const lower = loft([[-2.3, 0.74, 0.36, 0.78], [-2.2, 0.88, 0.3, 0.88], [-1.75, 0.97, 0.28, 0.94], [-1.2, 0.98, 0.28, 0.95], [-0.4, 0.93, 0.28, 0.93],
    [0.5, 0.93, 0.28, 0.9], [1.2, 0.95, 0.28, 0.83], [1.7, 0.92, 0.3, 0.74], [2.12, 0.84, 0.32, 0.62], [2.32, 0.66, 0.36, 0.52]], 3.6);
  const lb = new THREE.Mesh(lower, paintMat); lb.castShadow = true; body.add(lb);
  /* the cabin: dark glass, a fastback roof */
  const cabin = loft([[-1.75, 0.66, 0.86, 0.9], [-1.4, 0.72, 0.86, 1.08], [-0.9, 0.76, 0.86, 1.28], [-0.3, 0.77, 0.86, 1.36], [0.2, 0.76, 0.86, 1.34],
    [0.6, 0.74, 0.86, 1.2], [1.0, 0.71, 0.86, 0.98], [1.18, 0.68, 0.86, 0.88]], 2.8);
  const cb = new THREE.Mesh(cabin, glass); cb.castShadow = true; body.add(cb);
  const roof = loft([[-1.0, 0.6, 1.2, 1.3], [-0.6, 0.66, 1.28, 1.37], [-0.1, 0.68, 1.32, 1.385], [0.3, 0.66, 1.29, 1.36], [0.55, 0.6, 1.2, 1.27]], 2.6);
  body.add(new THREE.Mesh(roof, paintMat));
  /* spoiler, side skirts, bumpers */
  const sp = new THREE.Mesh(loft([[-2.24, 0.82, 0.93, 0.97], [-1.98, 0.84, 0.95, 1.02]], 4), paintMat); body.add(sp);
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
  for (const z of [-0.6, 0.6]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.34), headMat); h.position.set(2.12, 0.6, z); h.rotation.z = -0.35; body.add(h); }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, 0.44), new THREE.MeshStandardMaterial({ color: "#f3f1ea", roughness: 0.6 })); plate.position.set(-2.3, 0.52, 0); body.add(plate);
  /* wheels: tyre, rim, spokes */
  const wheels = [];
  const tyre = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 24); tyre.rotateX(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 16); rim.rotateX(Math.PI / 2);
  for (const [x, z] of [[1.36, 0.86], [1.36, -0.86], [-1.36, 0.86], [-1.36, -0.86]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.36, z);
    const spin = new THREE.Group(); pivot.add(spin);
    const t = new THREE.Mesh(tyre, dark); t.castShadow = true; spin.add(t);
    spin.add(new THREE.Mesh(rim, chrome));
    for (let k = 0; k < 5; k++) { const sp2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.3), chrome); sp2.rotation.z = (k / 5) * Math.PI; spin.add(sp2); }
    group.add(pivot); wheels.push({ pivot, spin });
  }
  /* a soft dark shadow under the car keeps it sitting on the road */
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.8), new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; group.add(sh);
  return { group, body, wheels, tail, tailMat, paintMat };
}

/** The player's car in the scene, following the physics car. */
export function makePlayerCar(scene, color = CAR_COLORS[0]) {
  const m = buildCoupe(color.paint);
  scene.add(m.group);
  let pitch = 0, roll = 0, lastY = null, steerVis = 0;
  return {
    mesh: m.group,
    setColor(c) { m.paintMat.color.set(c.paint); },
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

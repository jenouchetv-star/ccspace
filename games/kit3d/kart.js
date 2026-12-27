// CCS 3D kit: the detailed kart for Kart Rally's new look (phase 3). Made in code, no downloads.
// Rounded toy body with clear-coat paint, an open seat with a generic helmeted driver (never a CCS character),
// chunky tires with tread. Same layout as the old kart (wheel centers at x ±0.98, y 0.46, z 0.9 / -0.95), so the
// race engine's steering, spin and bump code work unchanged. Near: 3 body meshes (paint, trim, chrome) + 4 wheels;
// far (rivals past ~60 m): one low body mesh + low wheels.

export const KART_LOD = { near: 0, far: 1 };

/** The paint: clear coat (MeshPhysicalMaterial) when asked, else plain standard paint. */
export function kartPaint(THREE, color, { clearcoat = false, vertexColors = false } = {}) {
  const o = { color, vertexColors, roughness: clearcoat ? 0.3 : 0.38, metalness: 0.12 };
  return clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: 0.08 }) : new THREE.MeshStandardMaterial(o);
}

/** A tire tread normal map, drawn once: chevron grooves across the left 3/4, flat on the right (rims use that part). */
export function treadCanvas(doc = document) {
  const c = doc.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "rgb(128,128,255)"; g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 12; i++) {
    const x = i * 16;
    g.fillStyle = "rgb(70,128,230)"; g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 8, 32); g.lineTo(x, 60); g.lineTo(x + 5, 60); g.lineTo(x + 13, 32); g.lineTo(x + 5, 4); g.fill();
    g.fillStyle = "rgb(186,128,230)"; g.fillRect(x + 5, 4, 2, 56);
  }
  return c;
}

/* ---------- geometry helpers ---------- */
const hexRGB = (THREE, h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

/** A box with rounded edges and smooth normals (taper < 1 narrows the +z end). */
function roundedBox(THREE, w, h, d, r, s, taper = 1) {
  const g = new THREE.BoxGeometry(w, h, d, s * 2, s * 2, s * 2), p = g.attributes.position, n = g.attributes.normal;
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r, cl = (v, m) => Math.max(-m, Math.min(m, v));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), cx = cl(x, ix), cy = cl(y, iy), cz = cl(z, iz);
    let ox = x - cx, oy = y - cy, oz = z - cz; const L = Math.hypot(ox, oy, oz);
    if (L > 1e-6) { ox /= L; oy /= L; oz /= L; p.setXYZ(i, cx + ox * r, cy + oy * r, cz + oz * r); n.setXYZ(i, ox, oy, oz); }
    if (taper !== 1) { const k = 1 + (taper - 1) * ((p.getZ(i) / d) + 0.5); p.setX(i, p.getX(i) * k); }
  }
  return g;
}

function tireGeometry(THREE, radial) {
  // the tire's cross-section, swept round the axle: chunky, with rounded shoulders
  const R = 0.46, r0 = 0.29, W = 0.21, k = 0.07, pts = [];
  pts.push(new THREE.Vector2(r0, -W));
  for (let i = 0; i <= 3; i++) { const a = -Math.PI / 2 + (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(R - k + Math.cos(a) * k, -W + k + Math.sin(a) * k)); }
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(R - k + Math.cos(a) * k, W - k + Math.sin(a) * k)); }
  pts.push(new THREE.Vector2(r0, W));
  const g = new THREE.LatheGeometry(pts, radial);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.75 * 8 % 0.75, uv.getY(i));   // tread repeats round the tire
  return g.rotateZ(Math.PI / 2);
}

/** Merge parts (each with a color) into one geometry with position, normal, uv and color. */
function mergeParts(THREE, parts) {
  const geos = parts.map(([g0, rgb]) => {
    const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(rgb, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  });
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]]) {
    const total = geos.reduce((a, g) => a + g.attributes[name].count, 0), arr = new Float32Array(total * size);
    let o = 0; for (const g of geos) { arr.set(g.attributes[name].array.subarray(0, g.attributes[name].count * size), o); o += g.attributes[name].count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  geos.forEach((g) => g.dispose());
  out.computeBoundingSphere();
  return out;
}

const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };

/**
 * One kart wheel (owner 2026-12-27: "enhance the kart wheels/tires"), centered on its axle (x), radius 0.46, 0.42 wide:
 * a rounded tire with raised chevron tread blocks and a thin yellow sidewall stripe, and on each side a silver rim:
 * dark dish, bright lip, six spokes, five lug nuts and a chrome cap. detail:false is the light far-away wheel.
 * One geometry with vertex colors (use a vertexColors material; the tread normal map from treadCanvas fits its UVs).
 */
export function wheelGeometry(THREE, { radial = 32, detail = true } = {}) {
  const C = (h) => hexRGB(THREE, h);
  const flat = (g) => { const uv = g.attributes.uv; if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.92, 0.5); return g; };
  const parts = [[tireGeometry(THREE, radial), C("#1C1C22")]];
  for (const sd of [-1, 1]) {
    parts.push(
      [flat(at(new THREE.CircleGeometry(0.29, radial), sd * 0.186, 0, 0, 0, sd * Math.PI / 2)), C("#4E545C")],            // dark dish
      [flat(at(new THREE.TorusGeometry(0.29, 0.03, 6, radial), sd * 0.196, 0, 0, 0, Math.PI / 2)), C("#EEF1F5")],          // bright lip
    );
    if (!detail) continue;
    parts.push(
      [flat(at(new THREE.TorusGeometry(0.385, 0.011, 4, radial), sd * 0.214, 0, 0, 0, Math.PI / 2)), C("#F2B705")],        // sidewall stripe
      [flat(at(new THREE.CylinderGeometry(0.075, 0.09, 0.06, 16), sd * 0.215, 0, 0, 0, 0, sd * Math.PI / 2)), C("#F4F6F9")],   // chrome cap
    );
    for (let i = 0; i < 6; i++) {   // spokes: tapered, from the hub to the lip
      const a = (i / 6) * Math.PI * 2;
      parts.push([flat(new THREE.CylinderGeometry(0.022, 0.034, 0.21, 6).translate(0, 0.17, 0).rotateX(a).translate(sd * 0.198, 0, 0)), C("#D9DEE4")]);
    }
    for (let i = 0; i < 5; i++) {   // lug nuts
      const a = (i / 5) * Math.PI * 2 + 0.3;
      parts.push([flat(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 6).rotateZ(Math.PI / 2).translate(sd * 0.236, Math.cos(a) * 0.115, Math.sin(a) * 0.115)), C("#9AA1AA")]);
    }
  }
  if (detail) for (let i = 0; i < 22; i++) {   // raised tread blocks, two staggered rows, slanted into a chevron
    const a = (i / 22) * Math.PI * 2;
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.15, 0.035, 0.085).rotateY(side * 0.35).translate(side * 0.085, 0.468, 0).rotateX(a + (side > 0 ? Math.PI / 22 : 0));
      parts.push([flat(g), C("#222229")]);
    }
  }
  return mergeParts(THREE, parts);
}

/**
 * buildKart(THREE, { color, skin, tread }) -> { root, body, wheels, steer, paintMesh, setPaint(clearcoat), setLOD(level), dispose() }
 * color: the kart's paint; skin: the driver's skin color; tread: an optional normal-map texture (treadCanvas).
 */
export function buildKart(THREE, { color = "#FF4F6E", skin = "#C68642", tread = null, driver = true } = {}) {
  const D = (...parts) => (driver ? parts : []);   // the built-in helmeted driver; off when the game seats a real one (people.js)
  const C = (h) => hexRGB(THREE, h), col = new THREE.Color(color), white = C("#F2F3F6"), carbon = C("#2A2A35"), seat = C("#3A3A58");
  const suit = (() => { const s = col.clone().lerp(new THREE.Color("#FFFFFF"), 0.35); return [s.r, s.g, s.b]; })();
  const full = [1, 1, 1], mid = [0.8, 0.8, 0.8];
  // crisp edges: a thin bevel on the kart's panels (owner 2026-12-27: the rounder karts didn't look good); only the driver stays soft
  const EDGE = 0.045, RB = (w, h, d, r, x, y, z, s = 3, taper = 1) => at(roundedBox(THREE, w, h, d, Math.min(r, EDGE), s, taper), x, y, z);
  const SOFT = (w, h, d, r, x, y, z) => at(roundedBox(THREE, w, h, d, r, 3), x, y, z);

  // near body: paint (multiplied by the kart color), trim (its own colors), chrome
  const paint = [
    [RB(1.7, 0.5, 2.5, 0.2, 0, 0.62, -0.1), full],                  // the tub
    [RB(1.25, 0.36, 0.95, 0.15, 0, 0.57, 1.38, 3, 0.78), full],      // the nose, narrowing to the front
    [RB(0.34, 0.34, 1.05, 0.13, 0.98, 0.5, 0), mid], [RB(0.34, 0.34, 1.05, 0.13, -0.98, 0.5, 0), mid],   // side pods
    [RB(1.95, 0.12, 0.55, 0.05, 0, 1.5, -1.35), full],               // the rear wing
    ...D([at(new THREE.SphereGeometry(0.412, 20, 10, Math.PI * 0.44, Math.PI * 0.12, 0, Math.PI * 0.62), 0, 1.74, -0.36), full]),   // helmet stripe
  ];
  const trim = [
    [RB(1.62, 0.08, 3.3, 0.03, 0, 0.36, 0, 2), carbon],               // floor tray
    [RB(1.7, 0.16, 0.22, 0.08, 0, 0.42, 1.88), white],                // bumpers
    [RB(1.95, 0.3, 0.3, 0.13, 0, 0.5, -1.45), white],
    [RB(1.05, 0.75, 0.22, 0.09, 0, 1.05, -0.85), seat],               // the seat
    [RB(0.95, 0.1, 0.55, 0.04, 0, 0.9, -0.55, 2), seat],
    [RB(0.06, 0.32, 0.62, 0.025, 0.99, 1.46, -1.35, 2), carbon], [RB(0.06, 0.32, 0.62, 0.025, -0.99, 1.46, -1.35, 2), carbon],
    ...D([SOFT(0.62, 0.66, 0.5, 0.24, 0, 1.2, -0.42), suit],                 // the driver: body, arms
      [at(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 10), 0.34, 1.2, 0.12, 1.25), suit],
      [at(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 10), -0.34, 1.2, 0.12, 1.25), suit]),
    [at(new THREE.TorusGeometry(0.22, 0.035, 8, 24), 0, 1.25, 0.45, 1.1), carbon],
    ...D([at(new THREE.CylinderGeometry(0.13, 0.15, 0.2, 12), 0, 1.5, -0.38), C(skin)],   // neck
      [at(new THREE.SphereGeometry(0.4, 24, 16), 0, 1.74, -0.36), white],   // full-face helmet
      [at(new THREE.SphereGeometry(0.406, 24, 8, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.33, Math.PI * 0.25), 0, 1.74, -0.36), C("#16203A")]),   // dark visor
    // racing stripes along the nose and the tub, and a number disc on the nose
    [RB(0.14, 0.02, 0.98, 0.01, 0.22, 0.755, 1.36, 1), white], [RB(0.14, 0.02, 0.98, 0.01, -0.22, 0.755, 1.36, 1), white],
    [RB(0.14, 0.02, 1.2, 0.01, 0.22, 0.875, 0.45, 1), white], [RB(0.14, 0.02, 1.2, 0.01, -0.22, 0.875, 0.45, 1), white],
    [at(new THREE.CircleGeometry(0.17, 20), 0, 0.73, 1.86, -0.35), white],
    [at(new THREE.CircleGeometry(0.15, 20), 0.98, 0.5, 0, 0, Math.PI / 2).translate(0.172, 0, 0), white],   // roundels on the side pods
    [at(new THREE.CircleGeometry(0.15, 20), -0.98, 0.5, 0, 0, -Math.PI / 2).translate(-0.172, 0, 0), white],
  ];
  const chrome = [
    [at(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 14), 0.38, 0.55, -1.72, Math.PI / 2), full],
    [at(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 14), -0.38, 0.55, -1.72, Math.PI / 2), full],
    [RB(0.72, 0.3, 0.36, 0.06, 0, 0.82, -1.17, 2), full],             // engine
    [RB(0.12, 0.55, 0.12, 0.04, 0.6, 1.2, -1.3, 2), full], [RB(0.12, 0.55, 0.12, 0.04, -0.6, 1.2, -1.3, 2), full],   // wing struts
  ];

  const mats = {
    paint: kartPaint(THREE, color, { clearcoat: false, vertexColors: true }),
    coat: kartPaint(THREE, color, { clearcoat: true, vertexColors: true }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }),
    chrome: new THREE.MeshStandardMaterial({ color: "#D9DDE3", roughness: 0.22, metalness: 0.9 }),
    wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25, normalMap: tread || null }),
    far: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1 }),
  };
  const root = new THREE.Group(), body = new THREE.Group(); root.rotation.order = "YXZ"; root.add(body);
  const near = new THREE.Group(); body.add(near);
  const paintMesh = new THREE.Mesh(mergeParts(THREE, paint), mats.paint);
  near.add(paintMesh, new THREE.Mesh(mergeParts(THREE, trim), mats.trim), new THREE.Mesh(mergeParts(THREE, chrome), mats.chrome));

  // far body: one low mesh, the paint color baked in
  const pc = [col.r, col.g, col.b], LB = (w, h, d, r, x, y, z, taper) => RB(w, h, d, r, x, y, z, 1, taper);
  const farMesh = new THREE.Mesh(mergeParts(THREE, [
    [LB(1.7, 0.5, 2.5, 0.2, 0, 0.62, -0.1), pc], [LB(1.25, 0.36, 0.95, 0.15, 0, 0.57, 1.38, 0.78), pc],
    [LB(2.3, 0.3, 0.9, 0.12, 0, 0.5, 0), pc], [LB(1.95, 0.12, 0.55, 0.05, 0, 1.5, -1.35), pc],
    [LB(1.95, 0.28, 0.3, 0.12, 0, 0.46, 0), white],
    ...D([LB(0.62, 0.66, 0.5, 0.24, 0, 1.2, -0.42), suit], [at(new THREE.SphereGeometry(0.4, 8, 6), 0, 1.74, -0.36), white]),
  ]), mats.far);
  farMesh.visible = false; body.add(farMesh);

  // wheels: tire + silver rim faces + hub, in one geometry; a far version with few sides
  const rimUV = (g) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.92, 0.5); return g; };
  // a silver rim on each side: dark dish, five bright spokes, a bright lip and hub
  const rim = (sd, radial, spokes) => {
    const parts = [
      [rimUV(at(new THREE.CircleGeometry(0.3, radial), sd * 0.19, 0, 0, 0, sd * Math.PI / 2)), C("#5D636C")],
      [rimUV(at(new THREE.TorusGeometry(0.29, 0.035, 6, radial), sd * 0.2, 0, 0, 0, Math.PI / 2)), C("#EEF1F5")],
      [rimUV(at(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 12), sd * 0.215, 0, 0, 0, 0, Math.PI / 2)), C("#EEF1F5")],
    ];
    if (spokes) for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, g = new THREE.BoxGeometry(0.03, 0.24, 0.07).translate(0, 0.14, 0).rotateX(a).translate(sd * 0.205, 0, 0);
      parts.push([rimUV(g), C("#E3E7EC")]);
    }
    return parts;
  };
  const wheelGeo = (radial, spokes) => mergeParts(THREE, [
    [tireGeometry(THREE, radial), C("#1C1C22")], ...rim(1, radial, spokes), ...rim(-1, radial, spokes),
  ]);
  const wNear = wheelGeo(28, true), wFar = wheelGeo(9, false);
  const wheels = [], steer = [];
  [[0.98, 0.9, 1], [-0.98, 0.9, 1], [0.98, -0.95, 0], [-0.98, -0.95, 0]].forEach(([x, z, front]) => {
    const w = new THREE.Mesh(wNear, mats.wheel); wheels.push(w);
    if (front) { const p = new THREE.Group(); p.position.set(x, 0.46, z); p.add(w); body.add(p); steer.push(p); }
    else { w.position.set(x, 0.46, z); body.add(w); }
  });

  let lod = KART_LOD.near;
  return {
    root, body, wheels, steer, paintMesh, materials: mats,
    setPaint(clearcoat) { paintMesh.material = clearcoat ? mats.coat : mats.paint; },
    setLOD(level) {
      if (level === lod) return; lod = level;
      const far = level === KART_LOD.far;
      near.visible = !far; farMesh.visible = far; wheels.forEach((w) => { w.geometry = far ? wFar : wNear; });
    },
    get lod() { return lod; },
    dispose() {
      root.traverse((o) => { if (o.isMesh && o.geometry !== wNear && o.geometry !== wFar) o.geometry.dispose(); });
      wNear.dispose(); wFar.dispose(); Object.values(mats).forEach((m) => m.dispose());
    },
  };
}

// CCS 3D kit: leafy tree crowns. A crown is several hundred small cards, each a picture of a clump of leaves (drawn in
// code), filling the crown's round shape. Three things keep it from looking like stickers on a ball:
//  - every card's normal points out from the crown's middle, so the crown lights like one soft rounded mass;
//  - cards deep inside and low in the crown are darker (baked shade, like the kit's corner shading), so the crown has depth;
//  - leaf edges are smoothed (alpha to coverage) when the tier has smoothing on.
// Cards are shuffled, so a tier draws only the first N from the same geometry with no rebuild.
// three.js is passed in, so this file stays three-free and testable.

/* how many leaf cards each tier draws (of the crown's total) */
export const LEAF_CARDS = { low: 260, medium: 300, high: 420 };   /* low stays full (owner 2026-12-26: "what happened to the foliage?"); the leafy-tree budget pays for it */

/** tiny seeded random (same crowns every visit) */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * Leaf-card geometry for one crown.
 * @param THREE three.js
 * @param blobs [{ r, x, y, z }] the crown's round parts (the same balls the plain crown uses)
 * @param opts { cards = the High count, size = 1.15 (card width, metres), seed = 1 }
 * @returns BufferGeometry: non-indexed quads (6 vertices each) with position, normal, uv, color (the baked shade)
 */
export function leafCrown(THREE, blobs, opts = {}) {
  const cards = opts.cards || LEAF_CARDS.high, size = opts.size || 1.15, rand = rng(opts.seed || 1);
  const vol = blobs.map((b) => b.r * b.r * b.r), total = vol.reduce((a, b) => a + b, 0);
  /* the crown's middle and height: normals point away from the middle, shade grows toward the bottom */
  const mid = blobs.reduce((m, b, i) => [m[0] + (b.x * vol[i]) / total, m[1] + (b.y * vol[i]) / total, m[2] + (b.z * vol[i]) / total], [0, 0, 0]);
  const lo = Math.min(...blobs.map((b) => b.y - b.r)), hi = Math.max(...blobs.map((b) => b.y + b.r));
  const pos = new Float32Array(cards * 18), nor = new Float32Array(cards * 18), uv = new Float32Array(cards * 12), col = new Float32Array(cards * 18);
  const dir = new THREE.Vector3(), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1);
  const face = new THREE.Vector3(), spin = new THREE.Quaternion(), sn = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], uvs = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  /* leaves grow in clumps around the crown's surface (a lumpy outline with gaps, not a smooth ball) */
  const clumps = [];
  for (let i = 0; i < 16; i++) {
    let pick = rand() * total, k = 0;
    while (k < blobs.length - 1 && (pick -= vol[k]) > 0) k++;
    const bl = blobs[k], u = rand() * 1.7 - 0.7, th = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u), out = bl.r * (0.7 + rand() * 0.25);
    clumps.push({ x: bl.x + s * Math.cos(th) * out, y: bl.y + u * out * 0.9, z: bl.z + s * Math.sin(th) * out, r: bl.r * (0.42 + rand() * 0.18) });
  }
  for (let c = 0; c < cards; c++) {
    /* most cards in a clump, mostly near its surface; a few fill the inside so the sky doesn't show through */
    const fill = rand() < 0.14, cl = fill ? null : clumps[Math.floor(rand() * clumps.length)];
    let bl = cl;
    if (fill) { let pick = rand() * total, k = 0; while (k < blobs.length - 1 && (pick -= vol[k]) > 0) k++; bl = { ...blobs[k], r: blobs[k].r * 0.7 }; }
    const u = rand() * 2 - 1, th = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    dir.set(s * Math.cos(th), u, s * Math.sin(th));
    const f = fill ? rand() : Math.pow(rand(), 0.45);   /* 0 = the middle, 1 = the surface */
    p.set(bl.x + dir.x * bl.r * f, bl.y + dir.y * bl.r * f * 0.9, bl.z + dir.z * bl.r * f);
    /* the card faces roughly outward, tipped at random, and turned about its own facing */
    face.set(dir.x + (rand() - 0.5) * 1.4, dir.y + (rand() - 0.5) * 1.4, dir.z + (rand() - 0.5) * 1.4).normalize();
    q.setFromUnitVectors(z, face); spin.setFromAxisAngle(face, rand() * Math.PI * 2); q.premultiply(spin);
    a.set(1, 0, 0).applyQuaternion(q); b.set(0, 1, 0).applyQuaternion(q);
    const w = size * (0.75 + rand() * 0.5);
    /* shading normal: out from the crown's middle, leaning up a little */
    sn.set(p.x - mid[0], p.y - mid[1], p.z - mid[2]).normalize().addScaledVector(up, 0.25).normalize();
    /* baked shade: deeper and lower cards are darker */
    const depthOut = Math.min(1, Math.hypot(p.x - mid[0], (p.y - mid[1]) / 0.9, p.z - mid[2]) / (Math.max(...blobs.map((x) => x.r)) * 1.15));
    const h = (p.y - lo) / (hi - lo || 1);
    const shade = Math.max(0.62, Math.min(1, 0.64 + 0.28 * depthOut + 0.15 * h));   /* gentle: one green, a little deeper inside */
    for (let i = 0; i < 6; i++) {
      const [cx, cy] = corners[i], o = c * 18 + i * 3;
      pos[o] = p.x + (a.x * cx + b.x * cy) * w; pos[o + 1] = p.y + (a.y * cx + b.y * cy) * w; pos[o + 2] = p.z + (a.z * cx + b.z * cy) * w;
      nor[o] = sn.x; nor[o + 1] = sn.y; nor[o + 2] = sn.z;
      col[o] = col[o + 1] = col[o + 2] = shade;
      uv[c * 12 + i * 2] = uvs[i][0]; uv[c * 12 + i * 2 + 1] = uvs[i][1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** Shows only a tier's share of the cards (the first N of the shuffled cards). */
export function setLeafTier(geometry, tier) {
  const want = LEAF_CARDS[tier] || LEAF_CARDS.medium, have = geometry.attributes.position.count / 6;
  geometry.setDrawRange(0, Math.min(want, have) * 6);
}

/**
 * The leaf picture: a clump of many small leaves on a clear background, lit from the top, in light neutral greens so
 * each tree's own color tints it.
 * @param makeCanvas (w, h) => canvas (document.createElement in the page)
 */
export function drawLeaves(makeCanvas, seed = 7) {
  const S = 512, cv = makeCanvas(S, S), x = cv.getContext("2d"), rand = rng(seed);
  x.clearRect(0, 0, S, S);
  /* a few thin twigs the leaves hang from */
  x.strokeStyle = "rgb(92,78,58)"; x.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2; x.lineWidth = 3 + rand() * 2;
    x.beginPath(); x.moveTo(S / 2, S / 2); x.quadraticCurveTo(S / 2 + Math.cos(a + 0.4) * 90, S / 2 + Math.sin(a + 0.4) * 90, S / 2 + Math.cos(a) * 190, S / 2 + Math.sin(a) * 190); x.stroke();
  }
  const leaf = (px, py, len, ang, light) => {
    x.save(); x.translate(px, py); x.rotate(ang);
    const wd = len * (0.36 + rand() * 0.12);
    x.beginPath(); x.moveTo(0, 0);
    x.bezierCurveTo(wd, len * 0.2, wd * 0.9, len * 0.7, 0, len);
    x.bezierCurveTo(-wd * 0.9, len * 0.7, -wd, len * 0.2, 0, 0);
    /* lit from the top-left: one half of the leaf a little lighter than the other */
    const gr = x.createLinearGradient(-wd, 0, wd, 0), hue = (rand() - 0.5) * 0;   /* one green: no tint per leaf (owner 2026-12-26) */
    const c = (l) => "rgb(" + Math.round(255 * l * (0.78 + hue)) + "," + Math.round(255 * l) + "," + Math.round(255 * l * (0.62 - hue * 0.5)) + ")";
    gr.addColorStop(0, c(Math.min(1, light * 1.12))); gr.addColorStop(1, c(light * 0.86));
    x.fillStyle = gr; x.fill();
    x.strokeStyle = "rgba(40,60,30,0.28)"; x.lineWidth = 1.4; x.beginPath(); x.moveTo(0, len * 0.06); x.lineTo(0, len * 0.92); x.stroke();
    x.restore();
  };
  /* leaves fill a rough disc, denser in the middle; darker (lower, inner) leaves are drawn first so lighter ones sit on top */
  const list = [];
  for (let i = 0; i < 95; i++) {
    const a = rand() * Math.PI * 2, r = Math.pow(rand(), 0.7) * 205, py = S / 2 + Math.sin(a) * r;
    list.push({ px: S / 2 + Math.cos(a) * r, py, len: 34 + rand() * 30, ang: a - Math.PI / 2 + (rand() - 0.5) * 1.1, light: 0.68 + 0.2 * (1 - py / S) + rand() * 0.06 });
  }
  list.sort((p, q) => p.light - q.light);
  for (const lf of list) leaf(lf.px, lf.py, lf.len, lf.ang, Math.min(1, lf.light));
  return cv;
}

/**
 * The leaf material: cut out by the picture's clear parts (alpha test, so shadows get the leaf shapes too), smooth leaf
 * edges where the renderer smooths (alpha to coverage), both sides, the baked shade (vertex colors), and a very gentle
 * sway (each tree a little out of step). Call material.userData.tick(seconds) each frame.
 */
export function leafMaterial(THREE, texture, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.45, alphaToCoverage: !!opts.smooth, side: THREE.DoubleSide, vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0, color: opts.color || "#ffffff" });   /* no sky sheen: it turned sunlit leaves a pale grey-green (owner 2026-12-26) */
  const time = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.leafTime = time;
    /* one even green (owner 2026-12-26: "the leaves are 2 different colors"): full sun turned the sun-side leaves a pale
       sage and left the far side near black, so the crown takes less of the sun and a steady fill of its own color */
    sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_end>",
      "#include <lights_fragment_end>\n  reflectedLight.directSpecular *= 0.0;\n  reflectedLight.directDiffuse *= " + (opts.sun ?? 0.18).toFixed(2) + ";\n  reflectedLight.indirectDiffuse += diffuseColor.rgb * " + (opts.fill ?? 0.6).toFixed(2) + ";");
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float leafTime;")
      .replace("#include <begin_vertex>", [
        "#include <begin_vertex>",
        "#ifdef USE_INSTANCING",
        "  float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;",
        "#else",
        "  float ph = 0.0;",
        "#endif",
        "  float sway = max(transformed.y - " + (opts.swayFrom ?? 3).toFixed(2) + ", 0.0) * " + (opts.sway ?? 0.018).toFixed(3) + ";",
        "  transformed.x += sin(leafTime * 1.3 + ph) * sway;",
        "  transformed.z += cos(leafTime * 1.1 + ph * 1.7) * sway * 0.7;",
      ].join("\n"));
  };
  m.customProgramCacheKey = () => "ccs-leaves|" + (opts.swayFrom ?? 3) + "|" + (opts.sway ?? 0.018) + "|" + (opts.sun ?? 0.18) + "|" + (opts.fill ?? 0.6) + "|nospec";
  m.userData.tick = (t) => { time.value = t; };
  return m;
}

/**
 * Branches for a leafy tree: a few limbs from the top of the trunk up into the crown (seen through the gaps).
 * @returns BufferGeometry to merge with the trunk
 */
export function branches(THREE, mergeGeometries, { top = 2.7, count = 5, seed = 3 } = {}) {
  const rand = rng(seed), parts = [];
  for (let i = 0; i < count; i++) {
    const len = 1.6 + rand() * 1.2, g = new THREE.CylinderGeometry(0.05, 0.11, len, 5);
    g.translate(0, len / 2, 0);
    g.rotateZ(0.45 + rand() * 0.45);
    g.rotateY((i / count) * Math.PI * 2 + rand() * 0.6);
    g.translate(0, top - rand() * 0.5, 0);
    parts.push(g);
  }
  const out = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return out;
}

/**
 * A bush: leaf clumps (the trees' leaves) round a few low balls, about 1.6 m wide and 1.2 m tall.
 * @returns BufferGeometry (cards; use with leafMaterial and setLeafTier is not needed)
 */
export function bushGeometry(THREE, seed = 5) {
  const rand = rng(seed), blobs = [{ r: 0.75, x: 0, y: 0.6, z: 0 }];
  for (let i = 0; i < 3; i++) { const a = rand() * Math.PI * 2; blobs.push({ r: 0.45 + rand() * 0.2, x: Math.cos(a) * 0.5, y: 0.45 + rand() * 0.3, z: Math.sin(a) * 0.5 }); }
  return leafCrown(THREE, blobs, { cards: 70, size: 0.62, seed });
}

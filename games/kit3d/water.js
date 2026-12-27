// CCS 3D kit: water. Ripples: the water's wave normal map read twice, at two sizes drifting different ways, and
// blended, so the surface shimmers instead of one pattern sliding past. Mist: soft patches of haze lying low on the
// water, one instanced mesh of flat cards that turn slowly so the haze drifts; how thick it is depends on the time of
// day. three.js is passed in, so this file stays testable.

/**
 * Two drifting wave layers on a material that has a tangent-space normalMap. Call material.userData.tick(seconds)
 * each frame (the map's own offset should then stay put).
 * @param opts { scale2 = 3.7 (how many times finer the second layer is), drift: [[u, v], [u, v]] tiles a second for each layer }
 */
export function rippleWater(material, { scale2 = 3.7, drift = [[0.011, 0.006], [-0.017, 0.024]] } = {}) {
  const time = { value: 0 }, before = material.onBeforeCompile, key = material.customProgramCacheKey;
  const v2 = ([u, v]) => `vec2( ${u.toFixed(4)}, ${v.toFixed(4)} )`;
  material.onBeforeCompile = (sh, r) => {
    if (before) before.call(material, sh, r);
    sh.uniforms.ccsWaterTime = time;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float ccsWaterTime;")
      .replace("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
        `vec3 ccsA = texture2D( normalMap, vNormalMapUv + ${v2(drift[0])} * ccsWaterTime ).xyz * 2.0 - 1.0;
	vec3 ccsB = texture2D( normalMap, vNormalMapUv * ${scale2.toFixed(3)} + ${v2(drift[1])} * ccsWaterTime ).xyz * 2.0 - 1.0;
	vec3 mapN = normalize( vec3( ccsA.xy + ccsB.xy, ccsA.z * ccsB.z ) );`);
  };
  material.customProgramCacheKey = () => (key ? key.call(material) : "") + "|ripple:" + scale2 + ":" + drift.flat().join(",");
  material.userData.tick = (t) => { time.value = t; };
  material.needsUpdate = true;
  return material;
}

/** How thick the mist is at each time of day (0 = none), and the share of cards each quality tier draws. */
export const MIST = { day: 0.1, sunset: 0.46, night: 0.32 };
export const MIST_TIERS = { low: 0, medium: 0.6, high: 1 };

/**
 * Where to put mist cards: a loose grid over the water, only where `isWater(x, z, pad)` says the card's middle is well
 * inside it, at one or two heights. Pure, so it can be tested.
 * @returns [{ x, y, z, size, spin, phase, keep }]
 */
export function mistCards(bounds, isWater, { step = 46, size = 70, heights = [0.8, 2.4], seed = 9 } = {}) {
  let s = seed >>> 0; const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out = [];
  for (let x = bounds[0]; x <= bounds[2]; x += step) for (let z = bounds[1]; z <= bounds[3]; z += step) {
    const cx = x + (rand() - 0.5) * step * 0.8, cz = z + (rand() - 0.5) * step * 0.8;
    if (!isWater(cx, cz, size * 0.15)) continue;
    heights.forEach((y, layer) => out.push({ x: cx, y: y + rand() * 0.5, z: cz, size: size * (0.75 + rand() * 0.5), spin: (rand() < 0.5 ? -1 : 1) * (0.006 + rand() * 0.01), phase: rand() * 6.28, keep: layer === 0 ? rand() * 0.6 : 0.6 + rand() * 0.4 }));
  }
  return out;
}

/** A soft patchy haze picture: clumps of blurred blobs inside a round fade, white on transparent. */
export function drawMist(makeCanvas, seed = 4) {
  const S = 256, c = makeCanvas(S, S), g = c.getContext("2d");
  let s = seed >>> 0; const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 40; i++) {
    const a = rand() * 6.28, d = Math.sqrt(rand()) * S * 0.32, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, r = S * (0.08 + rand() * 0.14);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.1 + rand() * 0.12})`); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  /* fade to nothing at the card's edge, so cards never show a border */
  g.globalCompositeOperation = "destination-in";
  const edge = g.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S / 2); edge.addColorStop(0, "rgba(0,0,0,1)"); edge.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = edge; g.fillRect(0, 0, S, S);
  return c;
}

/**
 * The mist: one instanced mesh of flat cards over the water; only cards within `near` metres of the camera are drawn.
 * @returns { mesh, update(t seconds, tierName, cam {x, z}), setTime(timeName, color THREE.Color) }
 */
export function makeMist(THREE, cards, texture, { near = 320 } = {}) {
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0, fog: true, side: THREE.DoubleSide });
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cards.length));
  mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.count = 0;
  const o = new THREE.Object3D();
  let thick = 0, tier = "high";
  const n2 = near * near;
  const update = (t, tierName = tier, cam = null) => {
    tier = tierName;
    const share = MIST_TIERS[tier] ?? 1;
    if (!thick || !share) { mesh.visible = false; return; }
    mesh.visible = true;
    let n = 0;
    for (const c of cards) {
      if (c.keep >= share) continue;
      if (cam && (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2 > n2) continue;
      o.position.set(c.x + Math.sin(t * 0.03 + c.phase) * 6, c.y, c.z + Math.cos(t * 0.025 + c.phase) * 6);
      o.rotation.set(0, c.phase + t * c.spin, 0); o.scale.set(c.size, 1, c.size); o.updateMatrix();
      mesh.setMatrixAt(n++, o.matrix);
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
  };
  const setTime = (name, color) => { thick = MIST[name] ?? 0; mat.opacity = thick; if (color) mat.color.copy(color); };
  return { mesh, update, setTime, material: mat };
}

// CCS 3D kit: light and sky (owner items 11-13). Bounce light: a soft fill from below, opposite the sun, the colour
// of sunlit ground, so shaded walls and the undersides of eaves and cars are never flat black. Sun rays: a glow with
// long soft streaks round the sun, drawn as one camera-facing card far out in the sky; buildings and hills in front
// hide it, so the rays break round them. Off on Low. Cloud drift and tint per time of day are numbers the game's sky
// shader reads. three.js is passed in, so this file stays testable.

/** Light and sky per time of day: bounce fill, sun-ray strength, cloud cover, how much the clouds take the horizon's colour. */
export const SKY_TIMES = {
  day: { bounce: 0.55, bounceColor: "#cdbb94", rays: 0.32, clouds: 0.55, cloudTint: 0 },
  sunset: { bounce: 0.4, bounceColor: "#d9946a", rays: 0.95, clouds: 0.4, cloudTint: 0.65 },
  night: { bounce: 0, bounceColor: "#000000", rays: 0, clouds: 0.3, cloudTint: 0.88 },
};
export const skyTime = (t) => SKY_TIMES[t] || SKY_TIMES.day;

/** Where the bounce light comes from: below the horizon on the side away from the sun (a unit vector). */
export function bounceDir([x, y, z]) {
  const h = Math.hypot(x, z) || 1, v = [-x / h, -0.6, -z / h], l = Math.hypot(...v);
  return v.map((c) => c / l);
}

/** The sun-ray strength for a quality tier: none on Low, full on Medium and High. */
export const raysFor = (time, quality) => (quality === "low" ? 0 : skyTime(time).rays);

/** A square canvas: a bright core, a wide soft glow and 28 tapered streaks of different lengths. */
export function sunRaysCanvas(doc, size = 512, seed = 7) {
  const c = doc.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), m = size / 2;
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const glow = g.createRadialGradient(m, m, 0, m, m, m);
  glow.addColorStop(0, "rgba(255,255,255,1)"); glow.addColorStop(0.06, "rgba(255,250,235,0.85)");
  glow.addColorStop(0.22, "rgba(255,236,200,0.22)"); glow.addColorStop(1, "rgba(255,230,190,0)");
  g.fillStyle = glow; g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + rnd() * 0.18, len = m * (0.45 + rnd() * 0.55), w = 0.012 + rnd() * 0.03;
    const st = g.createLinearGradient(m, m, m + Math.cos(a) * len, m + Math.sin(a) * len);
    st.addColorStop(0, `rgba(255,244,220,${0.16 + rnd() * 0.16})`); st.addColorStop(1, "rgba(255,240,210,0)");
    g.fillStyle = st; g.beginPath(); g.moveTo(m, m);
    g.lineTo(m + Math.cos(a - w) * len, m + Math.sin(a - w) * len); g.lineTo(m + Math.cos(a + w) * len, m + Math.sin(a + w) * len);
    g.closePath(); g.fill();
  }
  return c;
}

/**
 * The sun-ray card. Returns { sprite, set(strength, color), place(camera position, sun direction) }.
 * @param opts { canvas (from sunRaysCanvas), distance = 2400 m, size = 1500 m }
 */
export function sunRays(THREE, { canvas, distance = 2400, size = 1500 } = {}) {
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(mat); sprite.scale.set(size, size, 1); sprite.renderOrder = -1; sprite.frustumCulled = false; sprite.visible = false;
  const d = new THREE.Vector3();
  return {
    sprite,
    set(strength, color) { mat.opacity = strength; sprite.visible = strength > 0.001; if (color) mat.color.set(color); },
    place(cam, sunDir) { d.set(sunDir[0], sunDir[1], sunDir[2]).normalize(); sprite.position.set(cam.x + d.x * distance, cam.y + d.y * distance, cam.z + d.z * distance); },
  };
}

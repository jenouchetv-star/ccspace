// CCS 3D kit: the finish (owner item 14). The scene draws into an off-screen picture that holds exactly what the screen
// would show (tone mapped and screen-encoded, so the game's own sky and glow shaders look the same); the brightest parts (lamps, lit
// windows, signs, the low sun) are picked out at quarter size, blurred and laid back over it as a soft glow (bloom);
// then the usual tone mapping, and a gentle color grade for the time of day. Medium and High only: on Low there is no
// extra pass at all, the scene draws straight to the screen. three.js is passed in, so this file stays testable.

/** The grade per time of day: saturation, contrast and a color tint (multiplied, after tone mapping). */
export const GRADES = {
  day: { sat: 1.06, contrast: 1.04, tint: [1.0, 1.0, 0.985] },
  sunset: { sat: 1.1, contrast: 1.05, tint: [1.05, 0.99, 0.93] },
  night: { sat: 0.94, contrast: 1.04, tint: [0.95, 0.98, 1.06] },
};
/** The glow per time of day: how strong, and how bright a pixel must be to glow (on screen, 0 to 1). */
export const BLOOM = {
  day: { strength: 0.12, threshold: 0.93 },
  sunset: { strength: 0.3, threshold: 0.86 },
  night: { strength: 0.55, threshold: 0.7 },
};
export const gradeFor = (time) => GRADES[time] || GRADES.day;
export const bloomFor = (time) => BLOOM[time] || BLOOM.day;
/** Speed blur: none below 11 m/s (about 25 mph), full by 34 m/s (about 75 mph). Returns 0..1. */
export const speedBlur = (mps) => Math.max(0, Math.min(1, ((Math.abs(mps) || 0) - 11) / 23));
/** Whether a tier gets the post pass, and how many blur rounds. */
export const postTier = (quality) => (quality === "low" ? null : { blurs: quality === "high" ? 2 : 1 });

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/**
 * @returns { render(scene, camera, time, quality), dispose() }. Sizes follow the drawing buffer by themselves.
 * @param opts { samples: MSAA samples for the scene picture (4 when the game smooths edges, else 0),
 *   linear: true for an engine that keeps three r128's colors (no color management, linear output): the picture
 *   is then kept as drawn instead of screen-encoded a second time (Sky Hoops' new look) }
 */
export function makePost(THREE, renderer, { samples = 0, linear = false } = {}) {
  const opt = { type: THREE.HalfFloatType, depthBuffer: false };
  const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  /* three.js tone maps and screen-encodes only what draws to the screen (or to an XR target): marking the picture as one
     makes every material draw into it exactly as it would on screen */
  rtScene.texture.colorSpace = linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace; rtScene.isXRRenderTarget = true;
  /* how far away each pixel is: the speed blur streaks near things more than far ones */
  rtScene.depthTexture = new THREE.DepthTexture(4, 4); rtScene.depthTexture.type = THREE.UnsignedIntType;
  const rtA = new THREE.WebGLRenderTarget(4, 4, opt), rtB = new THREE.WebGLRenderTarget(4, 4, opt);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene();
  quad.frustumCulled = false; sc.add(quad);
  const bright = new THREE.ShaderMaterial({ uniforms: { src: { value: null }, threshold: { value: 1 } }, vertexShader: VERT, toneMapped: false, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D src; uniform float threshold; varying vec2 vUv;
      void main(){ vec3 c = texture2D(src, vUv).rgb; float l = max(max(c.r, c.g), c.b);
        float k = smoothstep(threshold, threshold + 0.25, l); gl_FragColor = vec4(c * k, 1.0); }` });
  const blur = new THREE.ShaderMaterial({ uniforms: { src: { value: null }, step: { value: new THREE.Vector2() } }, vertexShader: VERT, toneMapped: false, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D src; uniform vec2 step; varying vec2 vUv;
      void main(){ vec3 c = texture2D(src, vUv).rgb * 0.227;
        c += (texture2D(src, vUv + step * 1.385).rgb + texture2D(src, vUv - step * 1.385).rgb) * 0.316;
        c += (texture2D(src, vUv + step * 3.231).rgb + texture2D(src, vUv - step * 3.231).rgb) * 0.070;
        gl_FragColor = vec4(c, 1.0); }` });
  const final = new THREE.ShaderMaterial({
    uniforms: { scene: { value: rtScene.texture }, glow: { value: rtA.texture }, strength: { value: 0 }, blur: { value: 0 }, center: { value: new THREE.Vector2(0.5, 0.52) },
      depth: { value: rtScene.depthTexture }, near: { value: 0.1 }, far: { value: 1000 }, carUv: { value: new THREE.Vector2(0.5, 0.3) }, carR: { value: 0 }, aspect: { value: 1 }, sat: { value: 1 }, contrast: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false,
    /* the picture is already screen-ready: add the glow, grade, and write it out as it is */
    /* speed blur: samples stepped back toward the middle of the screen (where you are heading, so it stays sharp). The
       nearer a thing is, the longer its streak: a lamp post right beside you smears as it passes, the hills stay crisp.
       Your own car is masked out (carUv, carR: where it sits on screen). */
    fragmentShader: `uniform sampler2D scene, glow, depth; uniform float strength, sat, contrast, blur, near, far, carR, aspect; uniform vec2 center, carUv; uniform vec3 tint; varying vec2 vUv;
      void main(){ vec3 c = texture2D(scene, vUv).rgb;
        if (blur > 0.0) {
          float z = texture2D(depth, vUv).r, dist = near * far / (far - z * (far - near));
          float k = clamp(12.0 / dist, 0.0, 1.8) * smoothstep(1.5, 3.0, dist);   /* the cabin (dashboard, wheel) stays sharp */
          float car = carR > 0.0 ? smoothstep(carR, carR * 1.45, length((vUv - carUv) * vec2(aspect, 1.0))) : 1.0;
          vec2 d = vUv - center; float r = smoothstep(0.06, 0.55, length(d * vec2(1.6, 1.0)));
          vec2 st = d * blur * 0.008 * r * k * car;
          float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);   /* a per-pixel offset smooths the steps */
          vec3 acc = vec3(0.0);
          for (int i = 0; i < 8; i++) acc += texture2D(scene, vUv - st * (float(i) + j)).rgb;
          c = acc / 8.0;
        }
        vec3 g = texture2D(glow, vUv).rgb * strength;
        c = c + g * (1.0 - min(c, vec3(1.0)) * 0.6);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, sat); c = (c - 0.5) * contrast + 0.5; gl_FragColor = vec4(clamp(c * tint, 0.0, 1.0), 1.0); }` });
  const size = new THREE.Vector2(), car = new THREE.Vector3();
  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(sc, cam); };
  return {
    /** carAt: the player's car { x, y, z } (its spot on screen stays sharp), or null */
    render(scene, camera, time, quality, speed = 0, carAt = null) {
      const tier = postTier(quality);
      if (!tier) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size);
      const w = Math.max(1, size.x | 0), h = Math.max(1, size.y | 0), qw = Math.max(1, (w / 4) | 0), qh = Math.max(1, (h / 4) | 0);
      if (rtScene.width !== w || rtScene.height !== h) rtScene.setSize(w, h);
      if (rtA.width !== qw || rtA.height !== qh) { rtA.setSize(qw, qh); rtB.setSize(qw, qh); }
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      const B = bloomFor(time), G = gradeFor(time);
      bright.uniforms.src.value = rtScene.texture; bright.uniforms.threshold.value = B.threshold; pass(bright, rtA);
      for (let i = 0; i < tier.blurs; i++) {
        blur.uniforms.src.value = rtA.texture; blur.uniforms.step.value.set((1 + i) / qw, 0); pass(blur, rtB);
        blur.uniforms.src.value = rtB.texture; blur.uniforms.step.value.set(0, (1 + i) / qh); pass(blur, rtA);
      }
      final.uniforms.strength.value = B.strength; final.uniforms.blur.value = speedBlur(speed);
      final.uniforms.near.value = camera.near; final.uniforms.far.value = camera.far; final.uniforms.aspect.value = w / h;
      if (carAt) {
        car.set(carAt.x, carAt.y + 0.7, carAt.z).project(camera);
        const span = car.clone().set(carAt.x, carAt.y + 0.7, carAt.z).distanceTo(camera.position);
        final.uniforms.carUv.value.set(car.x * 0.5 + 0.5, car.y * 0.5 + 0.5);
        /* about 2.6 m of car around its middle, as a share of the screen height */
        final.uniforms.carR.value = car.z < 1 && span > 2.5 ? 2.6 / (span * Math.tan((camera.fov * Math.PI) / 360) * 2) : 0;
      } else final.uniforms.carR.value = 0; final.uniforms.sat.value = G.sat; final.uniforms.contrast.value = G.contrast; final.uniforms.tint.value.set(...G.tint);
      pass(final, null);
    },
    dispose() { for (const t of [rtScene, rtA, rtB]) t.dispose(); for (const m of [bright, blur, final]) m.dispose(); quad.geometry.dispose(); },
  };
}

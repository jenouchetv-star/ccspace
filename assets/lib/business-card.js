/* The admins' business cards (owner, 2026-12-03): one card each for Jeno and LeeAndria, drawn on canvases and shown
   as a 3D card with three.js. Tap flips it (ease in, ease out); a drag tilts it and it settles back. The card is tall
   when its box is tall (a phone held upright) and wide when its box is wide (a phone turned sideways), with a layout
   made for each. The only email on it is the official one. The back's QR code opens /card/<slug>, where anyone can
   have the card emailed to them (supabase/functions/send-card).
   Used by index.html (the admin Card button and the /card/<slug> page) and docs/mockups/business-card. */
import * as THREE from "/assets/vendor/three/0.160.0/three.module.min.js";

/* BEGIN pure */
export const CARD_PEOPLE = {
  jeno:      { slug:"jeno",      name:"Jeno Uche",         first:"Jeno",      formal:"Mr. Jeno Uche" },
  leeandria: { slug:"leeandria", name:"LeeAndria Anusiem", first:"LeeAndria", formal:"Mrs. LeeAndria Anusiem" }
};
export const CARD_EMAIL = "info@chikescreativespace.com";
export const CARD_ROWS = [["mail", CARD_EMAIL], ["web", "chikescreativespace.com"], ["ig", "@chikescreativespace"], ["yt", "@ChikesCreativeSpace"]];
export const cardUrl = (slug) => "https://www.chikescreativespace.com/card/" + slug;
/** Wide when the box is clearly wider than tall (a phone turned sideways). */
export const isWide = (w, h) => w > h * 1.15;
/** ease in, ease out */
export const easeInOut = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
/* END pure */

const C = { slate:"#1B2A32", slate2:"#22343D", cream:"#F6EFE0", creamMute:"rgba(246,239,224,.72)", gold:"#E2B84A", ink:"#1E2226" };
const FONT = '"Plus Jakarta Sans", system-ui, sans-serif';
const SIZE = { tall:[1000, 1750], wide:[1750, 1000] };   /* a 2 x 3.5 inch card */
const RADIUS = 56;

const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
function loadQr(){
  if (window.qrcode) return Promise.resolve(window.qrcode);
  return new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/assets/vendor/qrcode-generator/1.4.4/qrcode.js"; s.onload = () => ok(window.qrcode); s.onerror = no; document.head.appendChild(s); });
}
let ART = null;
/** The pictures, fonts and QR maker the cards need (loaded once). */
export async function loadCardArt(){
  if (ART) return ART;
  const fonts = document.fonts ? Promise.all(["800 80px", "700 40px", "600 40px", "500 40px"].map(f => document.fonts.load(f + " " + FONT).catch(() => null))) : null;
  const [logo, crew, qr] = await Promise.all([loadImg("/assets/brand/logo.webp"), loadImg("/assets/home/join-crew.webp"), loadQr(), fonts]);
  ART = { logo, crew, qr };
  return ART;
}

const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
function sheet(kind){
  const [W, H] = SIZE[kind], c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); rr(g, 0, 0, W, H, RADIUS); g.clip();
  return { c, g, W, H };
}
function border(g, W, H){ g.strokeStyle = "rgba(226,184,74,.35)"; g.lineWidth = 3; rr(g, 22, 22, W - 44, H - 44, RADIUS - 18); g.stroke(); }
function caps(g, text, x, y, size){ g.font = "700 " + size + "px " + FONT; if ("letterSpacing" in g) g.letterSpacing = Math.round(size / 4.3) + "px"; g.fillText(text, x, y); if ("letterSpacing" in g) g.letterSpacing = "0px"; }
function icon(g, kind, x, y, s){
  g.save(); g.translate(x, y); g.strokeStyle = C.gold; g.fillStyle = C.gold; g.lineWidth = 4; g.lineCap = "round"; g.lineJoin = "round";
  if (kind === "mail"){ rr(g, 2, 8, s - 4, s - 16, 7); g.stroke(); g.beginPath(); g.moveTo(6, 14); g.lineTo(s / 2, s / 2 + 2); g.lineTo(s - 6, 14); g.stroke(); }
  if (kind === "web"){ g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 3, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.ellipse(s / 2, s / 2, s / 5, s / 2 - 3, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(3, s / 2); g.lineTo(s - 3, s / 2); g.stroke(); }
  if (kind === "ig"){ rr(g, 3, 3, s - 6, s - 6, 12); g.stroke(); g.beginPath(); g.arc(s / 2, s / 2, s / 5, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(s * .74, s * .26, 2.6, 0, Math.PI * 2); g.fill(); }
  if (kind === "yt"){ rr(g, 2, 9, s - 4, s - 18, 10); g.stroke(); g.beginPath(); g.moveTo(s * .42, s * .36); g.lineTo(s * .66, s / 2); g.lineTo(s * .42, s * .64); g.closePath(); g.fill(); }
  g.restore();
}
function rows(g, x, y, step, size){
  g.strokeStyle = "rgba(226,184,74,.55)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 78); g.lineTo(x + 1e3, y - 78); g.stroke();
  CARD_ROWS.forEach(([ic, t], i) => { icon(g, ic, x, y + i * step - 38, 50); g.fillStyle = C.cream; g.font = "600 " + size + "px " + FONT; g.fillText(t, x + 80, y + i * step); });
}
/** A name on one line, or on two if it is too wide for the space. */
function nameLines(g, name, size, maxW){
  g.font = "800 " + size + "px " + FONT;
  if (g.measureText(name).width <= maxW || name.indexOf(" ") < 0) return [name];
  const i = name.lastIndexOf(" "); return [name.slice(0, i), name.slice(i + 1)];
}
function dots(g, W, H){ g.fillStyle = "rgba(246,239,224,.05)"; for (let y = 22; y < H; y += 40) for (let x = (Math.round(y / 40) % 2) ? 20 : 40; x < W; x += 40){ g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill(); } }
function qrTile(g, url, x, y, tile){
  const qr = ART.qr(0, "M"); qr.addData(url); qr.make();
  const n = qr.getModuleCount(), cell = Math.floor((tile - 112) / n), q = cell * n;
  g.fillStyle = C.cream; rr(g, x, y, tile, tile, 40); g.fill();
  g.strokeStyle = C.gold; g.lineWidth = 4; rr(g, x - 14, y - 14, tile + 28, tile + 28, 52); g.stroke();
  const qx = x + (tile - q) / 2, qy = y + (tile - q) / 2;
  g.fillStyle = C.ink;
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect(qx + k * cell, qy + r * cell, cell + .5, cell + .5);
}

/** The front: the whole group shot, the name, then the email, website, Instagram and YouTube. */
export function drawFront(person, kind = "tall"){
  const { c, g, W, H } = sheet(kind), { logo, crew } = ART;
  g.fillStyle = C.slate; g.fillRect(0, 0, W, H);
  const lw = 340, lh = lw * logo.height / logo.width;
  if (kind === "tall"){
    const ph = Math.round(W * crew.height / crew.width);
    g.drawImage(crew, 0, 0, W, ph);
    const fade = g.createLinearGradient(0, ph - 110, 0, ph); fade.addColorStop(0, "rgba(27,42,50,0)"); fade.addColorStop(1, C.slate);
    g.fillStyle = fade; g.fillRect(0, ph - 110, W, 112);
    const ry = H - 110 - (CARD_ROWS.length - 1) * 84, ruleY = ry - 78;
    const names = nameLines(g, person.formal, 92, W - 160), nh = names.length * 96;
    const block = lh + 60 + nh + 64 + 56, top = ph + Math.max(30, (ruleY - ph - block) / 2);
    g.drawImage(logo, 74, top, lw, lh);
    let y = top + lh + 130; g.textAlign = "left"; g.fillStyle = C.cream; g.font = "800 92px " + FONT;
    names.forEach((n, i) => g.fillText(n, 80, y + i * 96)); y += (names.length - 1) * 96;
    y += 64; g.fillStyle = C.gold; caps(g, "CHIKE'S CREATIVE SPACE", 80, y, 30);
    y += 56; g.fillStyle = C.creamMute; g.font = "500 36px " + FONT; g.fillText("We turn imagination into action.", 80, y);
    g.save(); g.beginPath(); g.rect(0, 0, W - 80, H); g.clip(); rows(g, 80, ry, 84, 37); g.restore();
  } else {
    /* wide: the picture on the left, the name and the contact lines on the right */
    const pw = 980, ph = Math.round(pw * crew.height / crew.width);
    g.drawImage(crew, 0, 0, pw, ph);
    const fr = g.createLinearGradient(pw - 150, 0, pw, 0); fr.addColorStop(0, "rgba(27,42,50,0)"); fr.addColorStop(1, C.slate);
    g.fillStyle = fr; g.fillRect(pw - 150, 0, 152, ph);
    const fb = g.createLinearGradient(0, ph - 110, 0, ph); fb.addColorStop(0, "rgba(27,42,50,0)"); fb.addColorStop(1, C.slate);
    g.fillStyle = fb; g.fillRect(0, ph - 110, pw, 112);
    g.drawImage(logo, 74, ph + 50, lw * .9, lh * .9);
    g.textAlign = "left"; g.fillStyle = C.creamMute; g.font = "500 34px " + FONT; g.fillText("We turn imagination into action.", 80, H - 90);
    const x = 1040, colW = W - x - 80;
    const names = nameLines(g, person.formal, 84, colW);
    const top = names.length > 1 ? 220 : 290;   /* the name block sits just above the line over the contacts */
    g.fillStyle = C.gold; caps(g, "CHIKE'S CREATIVE SPACE", x, top, 28);
    g.fillStyle = C.cream; g.font = "800 84px " + FONT; names.forEach((n, i) => g.fillText(n, x, top + 100 + i * 90));
    g.save(); g.beginPath(); g.rect(0, 0, W - 70, H); g.clip(); rows(g, x, 600, 80, 33); g.restore();
  }
  border(g, W, H);
  return c;
}

/** The back: "Scan to get my card" and the QR code for /card/<slug>. */
export function drawBack(person, kind = "tall"){
  const { c, g, W, H } = sheet(kind), { logo } = ART, url = cardUrl(person.slug);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, C.slate2); bg.addColorStop(1, C.slate);
  g.fillStyle = bg; g.fillRect(0, 0, W, H); dots(g, W, H);
  const lw = 320, lh = lw * logo.height / logo.width;
  if (kind === "tall"){
    g.textAlign = "center";
    g.fillStyle = C.gold; caps(g, person.formal.toUpperCase(), W / 2, 200, 30);
    g.fillStyle = C.cream; g.font = "800 80px " + FONT; g.fillText("Scan to get", W / 2, 320); g.fillText("my card", W / 2, 410);
    g.fillStyle = C.creamMute; g.font = "500 36px " + FONT;
    g.fillText("I'll email it to you with our links", W / 2, 482); g.fillText("and what we make for kids.", W / 2, 530);
    qrTile(g, url, (W - 660) / 2, 610, 660);
    g.fillStyle = C.cream; g.font = "600 36px " + FONT; g.fillText(url.replace("https://www.", ""), W / 2, 1370);
    g.drawImage(logo, (W - lw) / 2, H - lh - 150, lw, lh);
    g.fillStyle = C.gold; g.font = "700 34px " + FONT; g.fillText("Make it real.", W / 2, H - 90);
  } else {
    const x = 120;
    g.textAlign = "left";
    g.fillStyle = C.gold; caps(g, person.formal.toUpperCase(), x, 190, 28);
    g.fillStyle = C.cream; g.font = "800 76px " + FONT; g.fillText("Scan to get", x, 300); g.fillText("my card", x, 384);
    g.fillStyle = C.creamMute; g.font = "500 34px " + FONT;
    g.fillText("I'll email it to you with our links", x, 456); g.fillText("and what we make for kids.", x, 500);
    g.fillStyle = C.cream; g.font = "600 32px " + FONT; g.fillText(url.replace("https://www.", ""), x, 580);
    g.drawImage(logo, x - 6, H - lh - 150, lw, lh);
    g.fillStyle = C.gold; g.font = "700 32px " + FONT; g.fillText("Make it real.", x, H - 92);
    qrTile(g, url, W - 120 - 640, (H - 640) / 2, 640);
  }
  border(g, W, H);
  return c;
}

/* ---------- three.js ---------- */
const DEPTH = 0.03;
function cardGeometry(cw, ch){
  const r = Math.min(cw, ch) * RADIUS / 1000, s = new THREE.Shape();
  s.moveTo(-cw / 2 + r, -ch / 2); s.lineTo(cw / 2 - r, -ch / 2); s.quadraticCurveTo(cw / 2, -ch / 2, cw / 2, -ch / 2 + r);
  s.lineTo(cw / 2, ch / 2 - r); s.quadraticCurveTo(cw / 2, ch / 2, cw / 2 - r, ch / 2); s.lineTo(-cw / 2 + r, ch / 2);
  s.quadraticCurveTo(-cw / 2, ch / 2, -cw / 2, ch / 2 - r); s.lineTo(-cw / 2, -ch / 2 + r); s.quadraticCurveTo(-cw / 2, -ch / 2, -cw / 2 + r, -ch / 2);
  return { body:new THREE.ExtrudeGeometry(s, { depth:DEPTH, bevelEnabled:false, curveSegments:10 }), face:new THREE.PlaneGeometry(cw, ch) };
}

/* The blue glow behind the card (owner, 2026-12-03: "so the card can stand out of the background"): a soft, card-shaped
   light in the site blue, a little bigger than the card, that stays put while the card turns in front of it. */
const GLOW_PAD = 1.1, GLOW_PX = 110;
function glowCanvas(cw, ch){
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = Math.round((cw + GLOW_PAD * 2) * GLOW_PX); c.height = Math.round((ch + GLOW_PAD * 2) * GLOW_PX);
  const inset = 0.08 * GLOW_PX;   /* the bright core stays hidden behind the card */
  const x = GLOW_PAD * GLOW_PX + inset, y = GLOW_PAD * GLOW_PX + inset, w = cw * GLOW_PX - inset * 2, h = ch * GLOW_PX - inset * 2, r = Math.min(w, h) * .09;
  g.fillStyle = "rgba(38,146,226,0.9)"; g.shadowColor = "rgba(38,146,226,1)";
  for (const blur of [120, 70, 34]){ g.shadowBlur = blur; rr(g, x, y, w, h, r); g.fill(); }
  return c;
}

/**
 * Shows a card in host (filled by a canvas). The card follows the box: tall in a tall box, wide in a wide one.
 * opts.fill: how much of the box the card may take [of height, of width]; opts.rest: its angle at rest [x, y];
 * opts.onSide(side): after each flip (0 = front, 1 = back). Returns { setPerson(person), flip(), destroy() }.
 */
export function mountCard(host, { fill = [0.82, 0.86], rest = [0, 0], onSide = () => {} } = {}){
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const el = renderer.domElement;
  el.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:pointer";
  el.tabIndex = 0; el.setAttribute("role", "button"); el.setAttribute("aria-label", "Business card. Tap or press Enter to flip it.");
  host.prepend(el);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const geo = { tall:cardGeometry(2, 3.5), wide:cardGeometry(3.5, 2) };
  const frontMat = new THREE.MeshBasicMaterial({ transparent:true }), backMat = new THREE.MeshBasicMaterial({ transparent:true });
  const body = new THREE.Mesh(geo.tall.body, new THREE.MeshBasicMaterial({ color:0xB8923A }));
  const front = new THREE.Mesh(geo.tall.face, frontMat), back = new THREE.Mesh(geo.tall.face, backMat);
  body.position.z = -DEPTH / 2; front.position.z = DEPTH / 2 + 0.001; back.position.z = -DEPTH / 2 - 0.001; back.rotation.y = Math.PI;
  const card = new THREE.Group(); card.add(body, front, back); scene.add(card);
  const glows = {};
  for (const [k, cw, ch] of [["tall", 2, 3.5], ["wide", 3.5, 2]]){
    const t = new THREE.CanvasTexture(glowCanvas(cw, ch)); t.colorSpace = THREE.SRGBColorSpace;
    glows[k] = { tex:t, geo:new THREE.PlaneGeometry(cw + GLOW_PAD * 2, ch + GLOW_PAD * 2) };
  }
  const glow = new THREE.Mesh(glows.tall.geo, new THREE.MeshBasicMaterial({ map:glows.tall.tex, transparent:true, depthWrite:false }));
  glow.position.z = -0.32; glow.renderOrder = -1; scene.add(glow);

  let kind = "tall", person = null;
  const cache = {};
  const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  function paint(){
    if (!person) return;
    const key = person.slug + ":" + kind;
    if (!cache[key]) cache[key] = [tex(drawFront(person, kind)), tex(drawBack(person, kind))];
    frontMat.map = cache[key][0]; backMat.map = cache[key][1]; frontMat.needsUpdate = backMat.needsUpdate = true;
  }
  function fit(){
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const k = isWide(w, h) ? "wide" : "tall";
    if (k !== kind){
      kind = k; body.geometry = geo[k].body; front.geometry = back.geometry = geo[k].face;
      glow.geometry = glows[k].geo; glow.material.map = glows[k].tex; glow.material.needsUpdate = true; paint();
    }
    const [cw, ch] = kind === "tall" ? [2, 3.5] : [3.5, 2];
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const need = Math.max(ch / fill[0], (cw / fill[1]) / camera.aspect);
    camera.position.set(0, 0, need / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(fit); ro.observe(host); fit();

  let side = 0, from = 0, to = 0, t0 = 0, turn = 0, down = null, raf = 0;
  const tilt = { x:rest[0], y:rest[1], tx:rest[0], ty:rest[1] };
  function flip(){ from = turn; side = 1 - side; to = side * Math.PI; t0 = performance.now(); if (still) from = to; onSide(side); }
  const settle = () => { tilt.tx = rest[0]; tilt.ty = rest[1]; };
  el.addEventListener("pointerdown", e => { down = { x:e.clientX, y:e.clientY, moved:false }; try { el.setPointerCapture(e.pointerId); } catch (_e) { /* fine */ } });
  el.addEventListener("pointermove", e => {
    const r = el.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
    if (down || e.pointerType === "mouse"){ tilt.ty = rest[1] + nx * 0.5; tilt.tx = rest[0] + ny * 0.35; }
  });
  el.addEventListener("pointerup", () => { if (down && !down.moved) flip(); down = null; settle(); });
  el.addEventListener("pointercancel", () => { down = null; settle(); });
  el.addEventListener("pointerleave", () => { if (!down) settle(); });
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " "){ e.preventDefault(); flip(); } });

  let gone = false;
  function destroy(){
    if (gone) return; gone = true;
    cancelAnimationFrame(raf); ro.disconnect();
    Object.values(cache).flat().forEach(t => t.dispose());
    Object.values(geo).forEach(x => { x.body.dispose(); x.face.dispose(); });
    Object.values(glows).forEach(x => { x.tex.dispose(); x.geo.dispose(); }); glow.material.dispose();
    renderer.dispose(); renderer.forceContextLoss(); el.remove();
  }
  let placed = false;
  function frame(now){
    /* the page moved on (render() replaced #app): let the GPU go */
    if (el.isConnected) placed = true; else if (placed){ destroy(); return; }
    const e = easeInOut(Math.min(1, (now - t0) / 900));
    turn = from + (to - from) * e;
    const k = still ? 1 : 0.12; tilt.x += (tilt.tx - tilt.x) * k; tilt.y += (tilt.ty - tilt.y) * k;
    card.rotation.set(tilt.x, turn + tilt.y, 0); glow.rotation.set(tilt.x, tilt.y, 0);   /* the glow tilts with the card but doesn't flip */
    card.position.z = from === to ? 0 : Math.sin(Math.PI * e) * 0.45;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    flip,
    setPerson(p){ person = p; paint(); },
    destroy
  };
}

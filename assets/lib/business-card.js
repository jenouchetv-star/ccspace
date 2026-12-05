/* The admins' business cards (owner, 2026-12-03): one card each for Jeno and LeeAndria, drawn on canvases and shown
   as a 3D card with three.js. Tap flips it (ease in, ease out); a drag tilts it and it settles back. The card is tall
   when its box is tall (a phone held upright) and wide when its box is wide (a phone turned sideways), with a layout
   made for each. The only email on it is the official one. The back's QR code opens /bizcards/<slug> (public), where
   the card opens full screen and its back has links: the website, the games, Instagram, Share this card and Save this
   business card (which emails it, supabase/functions/send-card). (owner, 2026-12-05)
   Used by index.html (the admin Card button and /bizcards/<slug>) and docs/mockups/business-card. */
import * as THREE from "/assets/vendor/three/0.160.0/three.module.min.js";

/* BEGIN pure */
export const CARD_PEOPLE = {
  jeno:      { slug:"jeno",      name:"Jeno Uche",         first:"Jeno",      formal:"Mr. Jeno Uche" },
  leeandria: { slug:"leeandria", name:"LeeAndria Anusiem", first:"LeeAndria", formal:"LeeAndria Anusiem" },   /* no "Mrs." (owner, 2026-12-05) */
  kel:       { slug:"kel",       name:"Kel Anusiem",       first:"Kel",       formal:"Kel Anusiem" },
  danielle:  { slug:"danielle",  name:"Danielle Anusiem",  first:"Danielle",  formal:"Danielle Anusiem" }
};
export const CARD_EMAIL = "info@chikescreativespace.com";
export const CARD_ROWS = [["mail", CARD_EMAIL], ["web", "chikescreativespace.com"], ["ig", "@chikescreativespace"], ["yt", "@ChikesCreativeSpace"]];
export const cardUrl = (slug) => "https://www.chikescreativespace.com/bizcards/" + slug;
/** The links on the back of a scanned card (/bizcards/<slug>): [id, icon, label]. */
export const CARD_LINKS = [
  ["site", "web", "Visit our website"],
  ["games", "play", "Play our games"],
  ["instagram", "ig", "Follow us on Instagram"],
  ["share", "share", "Share this card"],
  ["save", "mail", "Save this business card"]   /* an email icon: it emails the card (owner, 2026-12-05) */
];
/** Which link a point on the back (in canvas pixels) is on, or "". */
export const linkAt = (hits, x, y) => { const h = (hits || []).find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h); return h ? h.id : ""; };
/** Wide when the box is clearly wider than tall (a phone turned sideways). */
export const isWide = (w, h) => w > h * 1.15;
/** ease in, ease out */
export const easeInOut = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
/** How much of the still group shot shows over the moving one at time t of a clip dur seconds long: all of it at the
    very start and end, none in the middle, so each loop leaves and lands on the same picture with no jump. */
export const stillMix = (t, dur, fade = 0.5) => {
  if (!(dur > fade * 2)) return 1;
  return Math.max(0, Math.min(1, Math.max(1 - t / fade, 1 - (dur - t) / fade)));
};
/* END pure */

/* Two looks (owner, 2026-12-05: a light mode button beside the flip button). The names are roles: slate = the card's
   ground, cream = its text, gold = the accent. drawFront/drawBack pick one for the card they draw. */
const PALETTES = {
  dark:  { slate:"#1B2A32", slate2:"#22343D", cream:"#F6EFE0", creamMute:"rgba(246,239,224,.72)", gold:"#E2B84A", ink:"#1E2226",
           line:"rgba(226,184,74,.55)", border:"rgba(226,184,74,.35)", dot:"rgba(246,239,224,.05)", rowFill:"rgba(246,239,224,.07)",
           rowStroke:"rgba(226,184,74,.4)", chev:"rgba(246,239,224,.55)", fade0:"rgba(27,42,50,0)", qrTile:"#F6EFE0", saveFill:"#E2B84A", onGold:"#1B2A32" },
  light: { slate:"#FBF7EE", slate2:"#FFFFFF", cream:"#1E2226", creamMute:"rgba(30,34,38,.66)", gold:"#A87A22", ink:"#1E2226",
           line:"rgba(168,122,34,.5)", border:"rgba(168,122,34,.4)", dot:"rgba(30,34,38,.045)", rowFill:"rgba(30,34,38,.035)",
           rowStroke:"rgba(168,122,34,.42)", chev:"rgba(30,34,38,.45)", fade0:"rgba(251,247,238,0)", qrTile:"#FFFFFF", saveFill:"#E2B84A", onGold:"#1B2A32" }
};
let C = PALETTES.dark;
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
function border(g, W, H){ g.strokeStyle = C.border; g.lineWidth = 3; rr(g, 22, 22, W - 44, H - 44, RADIUS - 18); g.stroke(); }
function caps(g, text, x, y, size){ g.font = "700 " + size + "px " + FONT; if ("letterSpacing" in g) g.letterSpacing = Math.round(size / 4.3) + "px"; g.fillText(text, x, y); if ("letterSpacing" in g) g.letterSpacing = "0px"; }
function icon(g, kind, x, y, s, color = C.gold){
  g.save(); g.translate(x, y); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 4; g.lineCap = "round"; g.lineJoin = "round";
  if (kind === "mail"){ rr(g, 2, 8, s - 4, s - 16, 7); g.stroke(); g.beginPath(); g.moveTo(6, 14); g.lineTo(s / 2, s / 2 + 2); g.lineTo(s - 6, 14); g.stroke(); }
  if (kind === "web"){ g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 3, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.ellipse(s / 2, s / 2, s / 5, s / 2 - 3, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(3, s / 2); g.lineTo(s - 3, s / 2); g.stroke(); }
  if (kind === "ig"){ rr(g, 3, 3, s - 6, s - 6, 12); g.stroke(); g.beginPath(); g.arc(s / 2, s / 2, s / 5, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(s * .74, s * .26, 2.6, 0, Math.PI * 2); g.fill(); }
  if (kind === "yt"){ rr(g, 2, 9, s - 4, s - 18, 10); g.stroke(); g.beginPath(); g.moveTo(s * .42, s * .36); g.lineTo(s * .66, s / 2); g.lineTo(s * .42, s * .64); g.closePath(); g.fill(); }
  if (kind === "play"){   /* a game controller */
    rr(g, 2, s * .22, s - 4, s * .56, s * .26); g.stroke();
    g.beginPath(); g.moveTo(s * .27, s * .38); g.lineTo(s * .27, s * .62); g.moveTo(s * .15, s * .5); g.lineTo(s * .39, s * .5); g.stroke();
    g.beginPath(); g.arc(s * .68, s * .44, 3.2, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(s * .8, s * .56, 3.2, 0, Math.PI * 2); g.fill();
  }
  if (kind === "share"){   /* three dots, joined */
    const p = [[s * .74, s * .2], [s * .26, s * .5], [s * .74, s * .8]];
    g.beginPath(); g.moveTo(p[0][0], p[0][1]); g.lineTo(p[1][0], p[1][1]); g.lineTo(p[2][0], p[2][1]); g.stroke();
    p.forEach(([a, b]) => { g.beginPath(); g.arc(a, b, s * .13, 0, Math.PI * 2); g.fill(); });
  }
  if (kind === "chev"){ g.beginPath(); g.moveTo(s * .38, s * .22); g.lineTo(s * .66, s / 2); g.lineTo(s * .38, s * .78); g.stroke(); }
  g.restore();
}
function rows(g, x, y, step, size){
  g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 78); g.lineTo(x + 1e3, y - 78); g.stroke();
  CARD_ROWS.forEach(([ic, t], i) => { icon(g, ic, x, y + i * step - 38, 50); g.fillStyle = C.cream; g.font = "600 " + size + "px " + FONT; g.fillText(t, x + 80, y + i * step); });
}
/** A name on one line, or on two if it is too wide for the space. */
function nameLines(g, name, size, maxW){
  g.font = "800 " + size + "px " + FONT;
  if (g.measureText(name).width <= maxW || name.indexOf(" ") < 0) return [name];
  const i = name.lastIndexOf(" "); return [name.slice(0, i), name.slice(i + 1)];
}
function dots(g, W, H){ g.fillStyle = C.dot; for (let y = 22; y < H; y += 40) for (let x = (Math.round(y / 40) % 2) ? 20 : 40; x < W; x += 40){ g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill(); } }
function qrTile(g, url, x, y, tile){
  const qr = ART.qr(0, "M"); qr.addData(url); qr.make();
  const n = qr.getModuleCount(), cell = Math.floor((tile - 112) / n), q = cell * n;
  g.fillStyle = C.qrTile; rr(g, x, y, tile, tile, 40); g.fill();
  g.strokeStyle = C.gold; g.lineWidth = 4; rr(g, x - 14, y - 14, tile + 28, tile + 28, 52); g.stroke();
  const qx = x + (tile - q) / 2, qy = y + (tile - q) / 2;
  g.fillStyle = C.ink;
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect(qx + k * cell, qy + r * cell, cell + .5, cell + .5);
}

/* The group shot's box on the front: the full width when tall, the left part when wide. */
const photoBox = (kind, W) => { const w = kind === "tall" ? W : 980; return { w, h: Math.round(w * 565 / 1000) }; };
/** The group shot (the still picture or a frame of the moving one) and its fades into the card. Returns its height. */
function photo(g, img, kind, W, still = 0){
  const { w, h } = photoBox(kind, W);
  g.drawImage(img, 0, 0, w, h);
  if (still > 0 && img !== ART.crew){ g.globalAlpha = still; g.drawImage(ART.crew, 0, 0, w, h); g.globalAlpha = 1; }
  if (kind === "wide"){ const fr = g.createLinearGradient(w - 150, 0, w, 0); fr.addColorStop(0, C.fade0); fr.addColorStop(1, C.slate); g.fillStyle = fr; g.fillRect(w - 150, 0, 152, h); }
  const fb = g.createLinearGradient(0, h - 110, 0, h); fb.addColorStop(0, C.fade0); fb.addColorStop(1, C.slate);
  g.fillStyle = fb; g.fillRect(0, h - 110, w, 112);
  return h;
}
/** Paints one frame of the moving group shot over the front (only the picture's box, so the rest is untouched). */
function photoFrame(front, video, kind, theme, still = 0){
  C = PALETTES[theme] || PALETTES.dark;
  const g = front.getContext("2d"), W = front.width, H = front.height, { w, h } = photoBox(kind, W);
  g.save(); rr(g, 0, 0, W, H, RADIUS); g.clip(); g.beginPath(); g.rect(0, 0, w + 2, h + 2); g.clip();
  g.fillStyle = C.slate; g.fillRect(0, 0, w + 2, h + 2);
  photo(g, video, kind, W, still); border(g, W, H);
  g.restore();
}

/** The front: the whole group shot, the name, then the email, website, Instagram and YouTube. */
export function drawFront(person, kind = "tall", theme = "dark"){
  C = PALETTES[theme] || PALETTES.dark;
  const { c, g, W, H } = sheet(kind), { logo, crew } = ART;
  g.fillStyle = C.slate; g.fillRect(0, 0, W, H);
  const lw = 340, lh = lw * logo.height / logo.width;
  const ph = photo(g, crew, kind, W);
  if (kind === "tall"){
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

/** One tappable row on the back: icon, label, arrow. The "save" row is the gold one. Returns its hit box. */
function linkRow(g, id, ic, label, x, y, w, h, size){
  const main = id === "save";
  rr(g, x, y, w, h, h * .26);
  g.fillStyle = main ? C.saveFill : C.rowFill; g.fill();
  if (!main){ g.strokeStyle = C.rowStroke; g.lineWidth = 2.5; g.stroke(); }
  const ink = main ? C.onGold : C.gold, s = Math.round(h * .42);
  icon(g, ic, x + h * .36, y + (h - s) / 2, s, ink);
  g.textAlign = "left"; g.fillStyle = main ? C.onGold : C.cream; g.font = (main ? "800 " : "600 ") + size + "px " + FONT;
  g.fillText(label, x + h * .36 + s + h * .26, y + h / 2 + size * .36);
  icon(g, "chev", x + w - h * .62, y + (h - s * .8) / 2, Math.round(s * .8), main ? C.onGold : C.chev);
  return { id, x, y, w, h };
}

/** The back. "scan" (the admin's own card): "Scan to see my card" and a big QR code for /bizcards/<slug>.
    "links" (the card someone scanned, /bizcards/<slug>): the website, the games, Instagram, Share this card and
    Save this business card, with a smaller QR code to pass it on. canvas.hits holds the rows' boxes for taps. */
export function drawBack(person, kind = "tall", mode = "scan", theme = "dark"){
  C = PALETTES[theme] || PALETTES.dark;
  const { c, g, W, H } = sheet(kind), { logo } = ART, url = cardUrl(person.slug);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, C.slate2); bg.addColorStop(1, C.slate);
  g.fillStyle = bg; g.fillRect(0, 0, W, H); dots(g, W, H);
  c.hits = [];
  if (mode === "links"){
    if (kind === "tall"){
      g.textAlign = "center";
      g.fillStyle = C.gold; caps(g, person.formal.toUpperCase(), W / 2, 150, 30);
      g.fillStyle = C.cream; g.font = "800 72px " + FONT; g.fillText("Let’s stay in touch", W / 2, 248);
      CARD_LINKS.forEach(([id, ic, label], i) => c.hits.push(linkRow(g, id, ic, label, 80, 318 + i * 150, W - 160, 126, 40)));
      qrTile(g, url, (W - 360) / 2, 1150, 360);
      g.textAlign = "center"; g.fillStyle = C.creamMute; g.font = "500 32px " + FONT; g.fillText("Show this code to share my card", W / 2, 1590);
      g.fillStyle = C.gold; g.font = "700 32px " + FONT; g.fillText("Make it real.", W / 2, 1662);
    } else {
      g.textAlign = "left";
      g.fillStyle = C.gold; caps(g, person.formal.toUpperCase(), 100, 128, 28);
      g.fillStyle = C.cream; g.font = "800 64px " + FONT; g.fillText("Let’s stay in touch", 100, 212);
      CARD_LINKS.forEach(([id, ic, label], i) => c.hits.push(linkRow(g, id, ic, label, 100, 262 + i * 128, 860, 110, 37)));
      qrTile(g, url, 1110, 190, 470);
      g.textAlign = "center"; g.fillStyle = C.creamMute; g.font = "500 30px " + FONT; g.fillText("Show this code to share my card", 1345, 760);
      g.fillStyle = C.gold; g.font = "700 30px " + FONT; g.fillText("Make it real.", 1345, 830);
    }
    border(g, W, H);
    return c;
  }
  const lw = 320, lh = lw * logo.height / logo.width;
  if (kind === "tall"){
    g.textAlign = "center";
    g.fillStyle = C.gold; caps(g, person.formal.toUpperCase(), W / 2, 200, 30);
    g.fillStyle = C.cream; g.font = "800 80px " + FONT; g.fillText("Scan to see", W / 2, 320); g.fillText("my card", W / 2, 410);
    g.fillStyle = C.creamMute; g.font = "500 36px " + FONT;
    g.fillText("It opens on your phone, with our links", W / 2, 482); g.fillText("and a way to save it.", W / 2, 530);
    qrTile(g, url, (W - 660) / 2, 610, 660);
    g.fillStyle = C.cream; g.font = "600 36px " + FONT; g.fillText(url.replace("https://www.", ""), W / 2, 1370);
    g.drawImage(logo, (W - lw) / 2, H - lh - 150, lw, lh);
    g.fillStyle = C.gold; g.font = "700 34px " + FONT; g.fillText("Make it real.", W / 2, H - 90);
  } else {
    const x = 120;
    g.textAlign = "left";
    g.fillStyle = C.gold; caps(g, person.formal.toUpperCase(), x, 190, 28);
    g.fillStyle = C.cream; g.font = "800 76px " + FONT; g.fillText("Scan to see", x, 300); g.fillText("my card", x, 384);
    g.fillStyle = C.creamMute; g.font = "500 34px " + FONT;
    g.fillText("It opens on your phone, with our links", x, 456); g.fillText("and a way to save it.", x, 500);
    g.fillStyle = C.cream; g.font = "600 32px " + FONT; g.fillText(url.replace("https://www.", ""), x, 580);
    g.drawImage(logo, x - 6, H - lh - 150, lw, lh);
    g.fillStyle = C.gold; g.font = "700 32px " + FONT; g.fillText("Make it real.", x, H - 92);
    qrTile(g, url, W - 120 - 640, (H - 640) / 2, 640);
  }
  border(g, W, H);
  return c;
}

/* ---------- three.js ---------- */
/* the card's thickness (owner, 2026-12-05: "a slick thickness"): a gold core with rounded, bevelled edges */
const DEPTH = 0.045, BEVEL = 0.014;
function cardGeometry(cw, ch){
  const r = Math.min(cw, ch) * RADIUS / 1000, s = new THREE.Shape();
  s.moveTo(-cw / 2 + r, -ch / 2); s.lineTo(cw / 2 - r, -ch / 2); s.quadraticCurveTo(cw / 2, -ch / 2, cw / 2, -ch / 2 + r);
  s.lineTo(cw / 2, ch / 2 - r); s.quadraticCurveTo(cw / 2, ch / 2, cw / 2 - r, ch / 2); s.lineTo(-cw / 2 + r, ch / 2);
  s.quadraticCurveTo(-cw / 2, ch / 2, -cw / 2, ch / 2 - r); s.lineTo(-cw / 2, -ch / 2 + r); s.quadraticCurveTo(-cw / 2, -ch / 2, -cw / 2 + r, -ch / 2);
  return { body:new THREE.ExtrudeGeometry(s, { depth:DEPTH, bevelEnabled:true, bevelThickness:BEVEL, bevelSize:BEVEL * .8, bevelSegments:4, curveSegments:12 }), face:new THREE.PlaneGeometry(cw, ch) };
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
export function mountCard(host, { fill = [0.82, 0.86], rest = [0, 0], onSide = () => {}, back: backMode = "scan", onLink = null, theme = "dark", video: videoUrl = "" } = {}){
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
  /* the edge is lit, so it shines as the card turns; the faces are flat pictures */
  const body = new THREE.Mesh(geo.tall.body, new THREE.MeshPhongMaterial({ color:0xC39A3F, specular:0xFFF0C4, shininess:80 }));
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-2, 3, 4); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fd2ff, 1.2); rim.position.set(3, -2, 2); scene.add(rim);
  const front = new THREE.Mesh(geo.tall.face, frontMat), back = new THREE.Mesh(geo.tall.face, backMat);
  body.position.z = -DEPTH / 2; front.position.z = DEPTH / 2 + BEVEL + 0.001; back.position.z = -DEPTH / 2 - BEVEL - 0.001; back.rotation.y = Math.PI;
  const card = new THREE.Group(); card.add(body, front, back); scene.add(card);
  const glows = {};
  for (const [k, cw, ch] of [["tall", 2, 3.5], ["wide", 3.5, 2]]){
    const t = new THREE.CanvasTexture(glowCanvas(cw, ch)); t.colorSpace = THREE.SRGBColorSpace;
    glows[k] = { tex:t, geo:new THREE.PlaneGeometry(cw + GLOW_PAD * 2, ch + GLOW_PAD * 2) };
  }
  const glow = new THREE.Mesh(glows.tall.geo, new THREE.MeshBasicMaterial({ map:glows.tall.tex, transparent:true, depthWrite:false }));
  glow.position.z = -0.32; glow.renderOrder = -1; scene.add(glow);

  let kind = "tall", person = null, hits = null;
  const cache = {};
  const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  function paint(){
    if (!person) return;
    const key = person.slug + ":" + kind + ":" + theme;
    if (!cache[key]){ const b = drawBack(person, kind, backMode, theme), f = drawFront(person, kind, theme); cache[key] = [tex(f), tex(b), b.hits, b.width, b.height, f]; }
    frontMat.map = cache[key][0]; backMat.map = cache[key][1]; frontMat.needsUpdate = backMat.needsUpdate = true;
    hits = { list:cache[key][2], w:cache[key][3], h:cache[key][4] };
    shown = cache[key]; lastFrame = -1;
  }
  /* the moving group shot (owner, 2026-12-05): a looping clip painted into the picture's box on the front, frame by
     frame. The still picture shows until it plays, and always when motion is turned down. */
  let shown = null, lastFrame = -1, vid = null, vidOn = false;
  if (videoUrl && !still){
    vid = document.createElement("video");
    vid.muted = true; vid.defaultMuted = true; vid.loop = true; vid.playsInline = true; vid.preload = "auto";
    vid.setAttribute("muted", ""); vid.setAttribute("playsinline", ""); vid.setAttribute("aria-hidden", "true");
    vid.style.cssText = "position:absolute;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
    vid.addEventListener("playing", () => { vidOn = true; });
    vid.src = videoUrl; host.appendChild(vid);
    const go = () => { const p = vid.play(); if (p && p.catch) p.catch(() => null); };
    go(); host.addEventListener("pointerdown", () => { if (!vidOn) go(); });   /* a phone in low power mode waits for a tap */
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

  /* turn: the card's spin now; base: where it rests (a whole number of half turns). A tap flips it (ease in, ease
     out); a sideways swipe turns it with the finger, then finishes the flip or settles back (decelerating). */
  let side = 0, from = 0, to = 0, t0 = 0, dur = 900, ease = easeInOut, turn = 0, base = 0, drag = null, down = null, raf = 0;
  const tilt = { x:rest[0], y:rest[1], tx:rest[0], ty:rest[1] };
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  function spinTo(target, ms, fn){ from = turn; to = target; t0 = performance.now(); dur = ms; ease = fn; if (still) from = to; }
  function flip(dir = 1){
    side = 1 - side; base += (dir < 0 ? -1 : 1) * Math.PI;
    spinTo(base, 900, easeInOut); onSide(side);
  }
  const settle = () => { tilt.tx = rest[0]; tilt.ty = rest[1]; };
  el.addEventListener("pointerdown", e => {
    down = { x:e.clientX, y:e.clientY, t:performance.now(), moved:false };
    try { el.setPointerCapture(e.pointerId); } catch (_e) { /* fine */ }
  });
  el.addEventListener("pointermove", e => {
    const r = el.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
    if (down){
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 8) down.moved = true;
      /* a mostly sideways drag is a swipe: the card turns with the finger */
      if (!drag && down.moved && Math.abs(dx) > Math.abs(dy) * 1.2 && from === to) drag = { w: Math.max(200, r.width * .8) };
      if (drag){ turn = base + Math.max(-1, Math.min(1, dx / drag.w)) * Math.PI; from = to = turn; tilt.tx = rest[0] + ny * 0.2; tilt.ty = rest[1]; return; }
    }
    if (down || e.pointerType === "mouse"){ tilt.ty = rest[1] + nx * 0.5; tilt.tx = rest[0] + ny * 0.35; }
  });
  function endSwipe(e){
    const dx = e.clientX - down.x, v = dx / Math.max(1, performance.now() - down.t);   /* px per ms */
    const done = Math.abs(turn - base);
    drag = null;
    if (done > Math.PI * .35 || (Math.abs(v) > .45 && done > Math.PI * .08)){
      const dir = dx < 0 ? -1 : 1; side = 1 - side; base += dir * Math.PI;
      spinTo(base, 260 + 520 * Math.abs(base - turn) / Math.PI, easeOut); onSide(side);
    } else spinTo(base, 220 + 400 * done / Math.PI, easeOut);
  }
  /* which link on the back a tap landed on ("" for none), once the back is facing and still */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function linkUnder(e){
    if (!onLink || side !== 1 || from !== to || !hits || !hits.list.length) return "";
    const r = el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([front, back], false)[0];
    if (!hit || hit.object !== back || !hit.uv) return "";
    return linkAt(hits.list, hit.uv.x * hits.w, (1 - hit.uv.y) * hits.h);
  }
  el.addEventListener("pointerup", e => {
    if (down && drag) endSwipe(e);
    else if (down && !down.moved){ const id = linkUnder(e); if (id) onLink(id); else flip(); }
    down = null; settle();
  });
  /* a tap is handled on pointerup; cancel the click a phone sends afterwards, or it lands on whatever a link just
     opened under the finger (the Save sheet's backdrop closed the sheet at once on phones, owner 2026-12-05) */
  el.addEventListener("touchend", e => { if (e.cancelable) e.preventDefault(); }, { passive:false });
  el.addEventListener("pointercancel", () => { if (drag){ drag = null; spinTo(base, 300, easeOut); } down = null; settle(); });
  el.addEventListener("pointerleave", () => { if (!down) settle(); });
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " "){ e.preventDefault(); flip(); } });

  let gone = false;
  function destroy(){
    if (gone) return; gone = true;
    cancelAnimationFrame(raf); ro.disconnect();
    if (vid){ vid.pause(); vid.removeAttribute("src"); vid.load(); vid.remove(); vid = null; }
    Object.values(cache).forEach(c => { c[0].dispose(); c[1].dispose(); });   /* the two textures (the rest is tap data) */
    Object.values(geo).forEach(x => { x.body.dispose(); x.face.dispose(); });
    Object.values(glows).forEach(x => { x.tex.dispose(); x.geo.dispose(); }); glow.material.dispose();
    renderer.dispose(); renderer.forceContextLoss(); el.remove();
  }
  let placed = false;
  function frame(now){
    /* the page moved on (render() replaced #app): let the GPU go */
    if (el.isConnected) placed = true; else if (placed){ destroy(); return; }
    if (!drag){ const e = ease(Math.min(1, (now - t0) / dur)); turn = from + (to - from) * e; if (e >= 1) from = to; }
    const k = still ? 1 : 0.12; tilt.x += (tilt.tx - tilt.x) * k; tilt.y += (tilt.ty - tilt.y) * k;
    card.rotation.set(tilt.x, turn + tilt.y, 0); glow.rotation.set(tilt.x, tilt.y, 0);   /* the glow tilts with the card but doesn't flip */
    card.position.z = Math.abs(Math.sin(turn)) * 0.45;   /* lifts toward you mid-turn, flat at rest (turn is a whole half turn) */
    /* a new frame of the moving picture, only while the front can be seen */
    if (vidOn && shown && vid.readyState >= 2 && vid.currentTime !== lastFrame && Math.cos(turn) > -0.25){
      lastFrame = vid.currentTime; photoFrame(shown[5], vid, kind, theme, stillMix(vid.currentTime, vid.duration)); shown[0].needsUpdate = true;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    flip,
    setPerson(p){ person = p; paint(); },
    /** "dark" or "light": the card's look (the page's light mode button) */
    setTheme(t){ theme = t === "light" ? "light" : "dark"; paint(); },
    destroy
  };
}

/* The shared parts of every lesson worksheet (worksheets/<lesson>.html), taken from Kiyah's Color Kitchen worksheet.
   Each lesson's page builds six worksheets (K to 5th, two US Letter sheets each) from these parts and calls mount().

   The rules each worksheet follows (context/lessons.md, owner 2026-12-19 and 2026-12-28): it is the offline version of
   that grade's lesson (the same story, friend and skills as assets/learning/narratives/<lesson>.json), it teaches first
   (the friend's box), then the child makes things by hand (draw, color, write, build, sort), and it ends on a free
   "make your own" part. Nothing is multiple choice. Mostly white, ink outlines, to save printer ink.

   Free family accounts only: the lesson asks the site, which opens the page for a signed-in family (or an admin) and shows
   the Join box to everyone else. Opened directly without a family sign-in on this device, the page says so. */
import { pdfFromJpegs } from "/assets/lib/reportPdf.js";

export const GRADE_NAMES = ["Kindergarten", "1st grade", "2nd grade", "3rd grade", "4th grade", "5th grade"];
const GRADE_PILLS = ["K", "1", "2", "3", "4", "5"];
/* the pose pictures are named after the character sheets; Kiyah's file is kylah-* */
const POSE = { kiyah: "kylah", averi: "averi", chike: "chike", corey: "corey", mateo: "mateo", stacey: "stacey", yuna: "yuna", zech: "zech" };
const FRIEND_NAMES = { kiyah: "Kiyah", averi: "Averi", chike: "Chike", corey: "Corey", mateo: "Mateo", stacey: "Stacey", yuna: "Yuna", zech: "Zech" };
const SUBJECT_PILLS = { math: "Math", science: "Science", art: "Art", reading: "Reading", technology: "Technology", engineering: "Engineering", music: "Music" };

export const grade = (() => { const v = new URLSearchParams(location.search).get("grade"); return /^[0-5]$/.test(v || "") ? Number(v) : 0; })();

const hasFamily = (() => {
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return true;   /* the local preview, for checking the sheets */
  try {
    if (localStorage.getItem("ccs_portal_session")) return true;
    return Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k) && localStorage.getItem(k));
  } catch (_e) { return false; }
})();

/* ---------- drawing: outlines only, the child adds the color ---------- */
export const INK = "#1E2226";
export const S = 'fill="#fff" stroke="' + INK + '" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
export const T = 'fill="none" stroke="' + INK + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
export const svg = (vb, inner, attrs) => '<svg viewBox="' + vb + '" aria-hidden="true"' + (attrs || "") + ">" + inner + "</svg>";
export const E = (v) => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
/* a write-on line; w = its least width in px */
export const wl = (w) => '<span class="wl"' + (w ? ' style="min-width:' + w + 'px"' : "") + "></span>";
/* n ruled writing lines */
export const rules = (n) => '<div class="rules">' + '<div class="rule"></div>'.repeat(n) + "</div>";
/* a grid of empty squares, cols x rows, each `size` px */
export const grid = (cols, rows, size) => '<div class="grid" style="grid-template-columns:repeat(' + cols + "," + (size || 34) + 'px);width:max-content">' + "<i></i>".repeat(cols * rows) + "</div>";
/* a fill-in table: head = column titles, rows = arrays of cell text ("" = a blank cell to fill) */
export const table = (head, rows) => '<table class="tbl"><tr>' + head.map(h => "<th>" + h + "</th>").join("") + "</tr>"
  + rows.map(r => "<tr>" + r.map(c => "<td>" + c + "</td>").join("") + "</tr>").join("") + "</table>";
/* a card: an svg picture (inner markup in a 120x96 box), a label, an optional write-on line */
export const card = (art, label, line, h) => '<div class="card">' + (art ? svg("0 0 120 96", art, h ? ' style="height:' + h + 'px"' : "") : "") + (label ? "<b>" + label + "</b>" : "") + (line ? '<span class="wl"></span>' : "") + "</div>";
export const cards = (n, inner) => '<div class="cards c' + n + '">' + inner + "</div>";
/* print-friendly black and white line art (Higgsfield Seedream, 2026-12-28), one PNG per object in /assets/worksheets/art.
   pic(name) is svg inner markup for the same 120x96 box the drawn ART uses, so it drops in anywhere an ART entry goes. */
const ART_DIR = "/assets/worksheets/art/";
export const pic = (name) => '<image href="' + ART_DIR + name + '.png" x="3" y="2" width="114" height="92" preserveAspectRatio="xMidYMid meet"/>';
/* swap a worksheet's drawn ART entries for line art: "cat dog bear=teddy" (key, or key=picture name) */
export const usePics = (art, list) => { list.trim().split(/\s+/).forEach(w => { const [key, name] = w.split("="); art[key] = pic(name || key); }); return art; };

/* ---------- the lesson's page parts ---------- */
export function kit(o){
  const friend = o.friend, pose = POSE[friend] || "chike";
  const url = "chikescreativespace.com/lessons/" + o.subject + "/" + o.slug;
  const pill = (SUBJECT_PILLS[o.subject] || "") + " lesson worksheet";
  return {
    friendName: FRIEND_NAMES[friend] || "Chike",
    top: (story) => '<div class="top"><img class="logo" src="/assets/brand/logo.webp" alt="Chike\'s Creative Space"><div class="ttl"><span class="pill">' + pill + "</span>"
      + "<h1>" + E(o.title) + '</h1><p class="sub">' + GRADE_NAMES[grade] + " · " + E(story) + "</p></div></div>",
    nameLine: '<div class="name"><span>Name:</span><span class="d">Date:</span></div>',
    /* the friend teaches first: a title, then paragraphs (html) */
    teach: (title, html) => '<div class="teach"><img src="/assets/characters/poses/' + pose + '-explain.png" alt=""><div class="say"><h2>' + title + "</h2>" + html + "</div></div>",
    /* a numbered part: n, title, how-to line, body */
    sec: (n, title, how, body) => '<div class="sec"><h2><em>' + n + "</em>" + title + "</h2>" + (how ? '<p class="how">' + how + "</p>" : "") + body + "</div>",
    /* the free "make your own" part; it fills the rest of the sheet. canvas = optional own drawing area markup */
    own: (title, text, checks, canvas) => '<div class="own"><div class="hd"><img src="/assets/characters/poses/' + pose + '-cheer.png" alt=""><div><h2>' + title + "</h2><p>" + text + "</p></div></div>"
      + (canvas || '<div class="canvas"></div>') + '<div class="checks">' + checks.map(c => "<span><i></i>" + c + "</span>").join("") + "</div></div>",
    grown: (text) => '<div class="grown"><b>Grown-up corner.</b> ' + text + " Practice this lesson with " + (FRIEND_NAMES[friend] || "Chike") + " at " + url + ".</div>",
    page: (n, inner) => '<section class="page">' + inner + '<div class="foot"><span>Chike\'s Creative Space · ' + url + "</span><span>Page " + n + " of 2</span></div></section>",
  };
}

/* ---------- show it: grade pills, the gate, Print and Download PDF ---------- */
export function mount(o){
  const k = kit(o);
  document.title = o.title + " worksheet | Chike's Creative Space";
  document.body.insertAdjacentHTML("afterbegin", '<div class="bar"><a class="home" href="/lessons/' + o.subject + "/" + o.slug + '"><img src="/assets/brand/logo.webp" alt="Chike\'s Creative Space"><b>' + E(o.title) + " worksheet</b></a>"
    + '<nav class="grades" id="grades" aria-label="Grade"></nav><button class="btn" type="button" id="pdfBtn" hidden>Download PDF</button><button class="btn ghost" type="button" id="printBtn" hidden>Print or save as PDF</button>'
    /* the downloaded PDF is a picture of the sheets; the browser's own Save as PDF keeps the words as text (accessibility review 2026-12-31) */
    + '<p class="pdfnote" id="pdfNote" hidden>Need it read aloud or searchable? Use Print or save as PDF; it keeps the words as text.</p></div><main id="sheets"></main>');
  const sheets = document.getElementById("sheets");
  document.getElementById("grades").innerHTML = GRADE_PILLS.map((p, i) => '<a href="?grade=' + i + '"' + (i === grade ? ' aria-current="page"' : "") + ' aria-label="' + GRADE_NAMES[i] + '">' + p + "</a>").join("");
  if (!hasFamily){
    document.getElementById("grades").hidden = true;
    sheets.innerHTML = '<div class="gate"><img src="/assets/characters/poses/' + (POSE[o.friend] || "chike") + '-wave.png" alt=""><h1>Worksheets come with a free family account</h1>'
      + "<p>Sign in or join free on Chike's Creative Space, then open the worksheet from the " + E(o.title) + " lesson.</p>"
      + '<a class="btn" href="/lessons/' + o.subject + "/" + o.slug + '">Go to the lesson</a></div>';
    return;
  }
  sheets.innerHTML = o.sheets[grade](k);
  document.title = o.title + " worksheet, " + GRADE_NAMES[grade] + " | Chike's Creative Space";
  document.getElementById("printBtn").hidden = false;
  document.getElementById("pdfBtn").hidden = false;
  document.getElementById("pdfNote").hidden = false;
  /* local preview: outline a sheet in red when its content runs past the paper */
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
    const check = () => sheets.querySelectorAll(".page").forEach(pg => {
      const r = pg.getBoundingClientRect(), z = r.height / 1056;   /* the phone-width zoom shrinks everything alike */
      const over = [...pg.children].some(c => !c.classList.contains("foot") && c.getBoundingClientRect().bottom > r.bottom - 30 * z);
      pg.classList.toggle("too-tall", over);
    });
    document.fonts.ready.then(() => setTimeout(check, 300));
  }

  document.getElementById("printBtn").addEventListener("click", () => window.print());
  const loadScript = (src) => new Promise((ok, no) => { if (window.html2canvas) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  document.getElementById("pdfBtn").addEventListener("click", async () => {
    const btn = document.getElementById("pdfBtn");
    btn.disabled = true; btn.textContent = "Making your PDF...";
    document.body.classList.add("pdfing");
    try {
      await loadScript("/assets/vendor/html2canvas.min.js");
      await document.fonts.ready;
      await Promise.all([...sheets.querySelectorAll("img")].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
      /* html2canvas draws an svg as a standalone image, which cannot fetch files: put the line art inside it as data */
      const urls = {};
      await Promise.all([...sheets.querySelectorAll("svg image")].map(async im => {
        const src = im.getAttribute("href");
        if (!src || src.startsWith("data:")) return;
        urls[src] = urls[src] || fetch(src).then(r => r.blob()).then(b => new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }));
        im.setAttribute("href", await urls[src]);
      }));
      const jpegs = [];
      for (const pg of sheets.querySelectorAll(".page")){
        const canvas = await window.html2canvas(pg, { scale: 2, backgroundColor: "#FFFFFF", logging: false, width: 816, height: 1056, windowWidth: 816 });
        const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.92));
        jpegs.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height });
      }
      const bytes = pdfFromJpegs(jpegs, { title: o.title + " worksheet, " + GRADE_NAMES[grade] });
      const href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = href; a.download = o.slug + "-" + GRADE_NAMES[grade].toLowerCase().replace(/\s+/g, "-") + "-worksheet.pdf";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60000);
    } catch (_e){
      alert("The PDF couldn't be made just now. Try again in a moment, or use Print and choose Save as PDF.");
    } finally {
      document.body.classList.remove("pdfing");
      btn.disabled = false; btn.textContent = "Download PDF";
    }
  });
}

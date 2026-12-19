/* Learning lessons: the small shared kit for the lesson player (games/lesson-player.html) and the printable
   worksheet (games/lesson-worksheet.html). It checks the address (lesson slug, grade) and draws a lesson's
   pictures as simple inline SVG: toys in neat rows (rows of 5 up to 10, rows of 10 above that), equal groups in
   their own boxes, shaded parts for fractions, and tens and ones blocks. print: true draws them black and white. */
(function(){
  "use strict";
  var SLUG_RE = /^[a-z0-9-]{1,60}$/;
  function slugOk(s){ return typeof s === "string" && SLUG_RE.test(s); }
  /** The site's grade (0 = K to 6) as a lesson grade (0 to 5): 6th grade plays as 5th. */
  function gradeFrom(raw){
    var n = typeof raw === "number" ? raw : /^[0-6]$/.test(String(raw)) ? Number(raw) : NaN;
    return Number.isInteger(n) && n >= 0 && n <= 6 ? Math.min(n, 5) : null;
  }
  var GRADE_NAMES = ["Kindergarten", "1st grade", "2nd grade", "3rd grade", "4th grade", "5th grade"];
  var GRADE_SHORT = ["K", "1st", "2nd", "3rd", "4th", "5th"];
  /** The report's level: k1 for K and 1st, g23 for 2nd and 3rd, g45 for 4th and 5th. */
  function levelOf(g){ return g <= 1 ? "k1" : g <= 3 ? "g23" : "g45"; }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  var INK = "#1E2226";
  var COLORS = { red: "#D9473F", blue: "#1273B0", green: "#3A7A37", orange: "#E07A1F", yellow: "#F2C230", purple: "#6C3E8C", brown: "#A86B3C" };
  var SHAPE_COLOR = { block: "#1273B0", ball: "#E07A1F", car: "#D9473F", duck: "#F2C230", star: "#F2C230", fish: "#4BA3D9", bear: "#A86B3C", apple: "#D9473F", robot: "#8FA3B0" };
  var PLURAL = { block: "blocks", ball: "balls", car: "cars", duck: "ducks", star: "stars", fish: "fish", bear: "teddy bears", apple: "apples", robot: "robots" };

  /** One toy in a 40 by 40 box. */
  /* Illustrated toys (Higgsfield, 2026-12-19, owner: the flat icons didn't meet the design quality): a page turns them on
     with useArt(true); printed worksheets keep the line drawings. One picture per toy, recolored by a hue turn from its
     own color; a toy left white (not counted yet) shows faded gray. */
  var ART = false, ART_DIR = "/assets/learning/toys/";
  var ART_BASE = { block: "#2F6FC8", ball: "#F08A2E", car: "#E0393A", duck: "#F7D23E", star: "#F7D23E", fish: "#6CB8E6", bear: "#A86B3C", apple: "#D9342B" };
  /* recolor: the toy's shading (gray levels) is mapped onto the target color, dark outline to ink, its body to the
     color, its highlights toward white, so a red star is really red and a brown robot really brown */
  function lum(hex){ var n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; }
  function tintDef(id, shape, fill){
    var mid = shape === "robot" ? 0.62 : Math.max(0.3, Math.min(0.82, lum(ART_BASE[shape]))), n = parseInt(fill.slice(1), 16);
    var c = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255], ink = [0.118, 0.133, 0.149];
    var tab = [[], [], []];
    for (var k = 0; k <= 10; k++){
      var x = k / 10;
      for (var ch = 0; ch < 3; ch++){
        var v = x <= mid ? ink[ch] + (c[ch] - ink[ch]) * Math.pow(x / mid, 0.8) : c[ch] + (1 - c[ch]) * Math.pow((x - mid) / (1 - mid), 1.4) * 0.85;
        tab[ch].push(v.toFixed(3));
      }
    }
    return '<filter id="' + id + '" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>'
      + '<feFuncR type="table" tableValues="' + tab[0].join(" ") + '"/><feFuncG type="table" tableValues="' + tab[1].join(" ") + '"/><feFuncB type="table" tableValues="' + tab[2].join(" ") + '"/>'
      + "</feComponentTransfer></filter>";
  }
  function shapeG(shape, fill){
    if (ART && (ART_BASE[shape] || shape === "robot")){
      var img = '<image href="' + ART_DIR + shape + '.webp" x="-3" y="-3" width="46" height="46"';
      if (/^#fff(fff)?$/i.test(fill)) return img + ' style="filter:grayscale(1) opacity(.38)"/>';
      if (!/^#[0-9a-f]{6}$/i.test(fill) || (ART_BASE[shape] || "#8fa3b0").toLowerCase() === fill.toLowerCase()) return img + "/>";
      var id = "lkt-" + shape + "-" + fill.slice(1).toLowerCase();
      return tintDef(id, shape, fill) + img + ' filter="url(#' + id + ')"/>';
    }
    switch (shape){
      case "ball": return '<circle cx="20" cy="20" r="15"' + a + '/><path d="M6.5 15.5 Q20 25 33.5 15.5" fill="none" stroke="' + INK + '" stroke-width="2"/>';
      case "car": return '<path d="M4 28 V21 Q4 17.5 8 17 L12.5 10.5 Q13.5 9 15.5 9 H25.5 Q27.5 9 28.5 10.5 L32 17 Q36 17.5 36 21 V28 Z"' + a + '/><path d="M15 12 H25.5 L28 16.5 H12.5 Z"' + w + '/><circle cx="12" cy="29" r="4.6"' + w + '/><circle cx="28" cy="29" r="4.6"' + w + '/>';
      case "duck": return '<ellipse cx="18" cy="26" rx="14" ry="9"' + a + '/><circle cx="27" cy="14" r="7.5"' + a + '/><path d="M33.5 12.5 L39 15 L33.5 17.5 Z" fill="#E07A1F" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/><circle cx="28.5" cy="12.5" r="1.6" fill="' + INK + '"/>';
      case "star": return '<path d="M20 3 L25 14 L37 15.2 L28 23.3 L30.8 35 L20 28.8 L9.2 35 L12 23.3 L3 15.2 L15 14 Z"' + a + '/>';
      case "fish": return '<path d="M29 20 L38 11.5 V28.5 Z"' + a + '/><ellipse cx="17" cy="20" rx="14" ry="9.5"' + a + '/><circle cx="10" cy="18" r="1.7" fill="' + INK + '"/>';
      case "bear": return '<circle cx="10" cy="11" r="5.5"' + a + '/><circle cx="30" cy="11" r="5.5"' + a + '/><circle cx="20" cy="22" r="13.5"' + a + '/><ellipse cx="20" cy="27" rx="6.5" ry="4.8"' + w + '/><circle cx="15" cy="19" r="1.6" fill="' + INK + '"/><circle cx="25" cy="19" r="1.6" fill="' + INK + '"/><circle cx="20" cy="25.5" r="1.7" fill="' + INK + '"/>';
      case "apple": return '<path d="M20 13 C12 6.5 4 12 5.8 22 C7.6 32 14.5 37.5 20 34.2 C25.5 37.5 32.4 32 34.2 22 C36 12 28 6.5 20 13 Z"' + a + '/><path d="M20 13 Q20.5 7.5 23.5 4" fill="none" stroke="' + INK + '" stroke-width="2.2" stroke-linecap="round"/><path d="M23 7.5 Q29 3.5 32 7 Q27 10.5 23 7.5 Z" fill="#3A7A37" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>';
      case "robot": return '<path d="M20 10 V5" stroke="' + INK + '" stroke-width="2.2"/><circle cx="20" cy="4.5" r="2.4"' + a + '/><rect x="7" y="10" width="26" height="22" rx="5"' + a + '/><circle cx="15" cy="19" r="3.2"' + w + '/><circle cx="25" cy="19" r="3.2"' + w + '/><rect x="14" y="25" width="12" height="3.6" rx="1.8" fill="' + INK + '"/>';
      default: return brickG(fill);
    }
  }
  /** A hex color mixed toward white (t > 0) or black (t < 0). */
  function shade(hex, t){
    var m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) return hex;
    var n = parseInt(m[1], 16), to = t > 0 ? 255 : 0, k = Math.abs(t);
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map(function(c){ var v = Math.round(c + (to - c) * k); return (v < 16 ? "0" : "") + v.toString(16); }).join("");
  }
  /* A counting block as a 3D toy brick (owner, 2026-12-03: "make the block look like 3d legos"): a 2 by 1 brick drawn
     isometric in the 40 by 40 box, top light, left the color, right dark, two studs on top. */
  function brickG(fill){
    var A = 11, H = 14, S = 3.2, ox = 14.5, oy = 20;
    var P = function(x, y, z){ return [ox + (x - y) * A, oy + (x + y) * A / 2 - z * H]; };
    var poly = function(pts, f){ return '<path d="M' + pts.map(function(p){ return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" L") + ' Z" fill="' + f + '" stroke="' + INK + '" stroke-width="1.8" stroke-linejoin="round"/>'; };
    var top = shade(fill, 0.35), dark = shade(fill, -0.25);
    var out = poly([P(0, 1, 1), P(2, 1, 1), P(2, 1, 0), P(0, 1, 0)], fill)
      + poly([P(2, 0, 1), P(2, 1, 1), P(2, 1, 0), P(2, 0, 0)], dark)
      + poly([P(0, 0, 1), P(2, 0, 1), P(2, 1, 1), P(0, 1, 1)], top);
    var rx = A * 0.5, ry = rx / 2;
    for (var i = 0; i < 2; i++){
      var c = P(i + 0.5, 0.5, 1);
      out += '<path d="M' + (c[0] - rx).toFixed(1) + " " + (c[1] - S).toFixed(1) + " V" + c[1].toFixed(1) + " A" + rx + " " + ry + " 0 0 0 " + (c[0] + rx).toFixed(1) + " " + c[1].toFixed(1) + " V" + (c[1] - S).toFixed(1) + ' Z" fill="' + fill + '" stroke="' + INK + '" stroke-width="1.5"/>'
        + '<ellipse cx="' + c[0].toFixed(1) + '" cy="' + (c[1] - S).toFixed(1) + '" rx="' + rx + '" ry="' + ry + '" fill="' + top + '" stroke="' + INK + '" stroke-width="1.5"/>';
    }
    return out;
  }
  var CELL = 40, GAP = 6, PITCH = CELL + GAP;
  /** A row-wrapped set of toys as one SVG. k toys, cols across; on(i) says whether toy i is colored. */
  function rowsSVG(shape, k, cols, colorOf, scale){
    cols = Math.max(1, Math.min(cols, k || 1));
    var rows = Math.ceil(k / cols), w = cols * PITCH - GAP, h = rows * PITCH - GAP, out = "";
    for (var i = 0; i < k; i++) out += '<g transform="translate(' + (i % cols) * PITCH + " " + Math.floor(i / cols) * PITCH + ')">' + shapeG(shape, colorOf(i)) + "</g>";
    return '<svg class="lk-svg" viewBox="-2 -2 ' + (w + 4) + " " + (h + 4) + '" style="width:' + Math.round((w + 4) * (scale || 1)) + 'px" aria-hidden="true" focusable="false">' + out + "</svg>";
  }
  function colorFor(p, print){
    if (print) return "#fff";
    return COLORS[p.color] || SHAPE_COLOR[p.shape] || "#1273B0";
  }
  function count(n){ n = Number(n); return Number.isInteger(n) && n >= 0 && n <= 200 ? n : 0; }
  /* ---- isometric toy bricks (owner, 2026-12-03: "make these blocks look similar to isometric legos") ----
     a brick is one cell wide and deep and one level tall; a one is a single brick, a ten is a tower of 10 bricks,
     a hundred is a 10 by 10 plate. Each face is shaded (top light, left base, right dark) with studs on top. */
  var ISO_A = 9, ISO_H = 11, STUD = 3;
  var ISO_FILL = { one: ["#FFE48A", "#F2C230", "#C99A14"], ten: ["#5AA9DE", "#1273B0", "#0B5687"], hundred: ["#CDF5FA", "#8FE3F0", "#4FBACB"] };
  function isoP(x, y, z){ return [((x - y) * ISO_A), ((x + y) * ISO_A / 2 - z * ISO_H)]; }
  function isoPoly(pts, fill){ return '<path d="M' + pts.map(function(p){ return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" L") + ' Z" fill="' + fill + '" stroke="' + INK + '" stroke-width="1.4" stroke-linejoin="round"/>'; }
  /** One box (dx by dy cells, dz levels tall) standing at (x0, y0, z0). */
  function isoBox(x0, y0, z0, dx, dy, dz, fills, studs){
    var x1 = x0 + dx, y1 = y0 + dy, zt = z0 + dz, out = "";
    out += isoPoly([isoP(x0, y1, zt), isoP(x1, y1, zt), isoP(x1, y1, z0), isoP(x0, y1, z0)], fills[1]);   /* front left */
    out += isoPoly([isoP(x1, y0, zt), isoP(x1, y1, zt), isoP(x1, y1, z0), isoP(x1, y0, z0)], fills[2]);   /* front right */
    out += isoPoly([isoP(x0, y0, zt), isoP(x1, y0, zt), isoP(x1, y1, zt), isoP(x0, y1, zt)], fills[0]);   /* top */
    if (studs){
      var rx = ISO_A * 0.5, ry = rx / 2;
      for (var j = 0; j < dy; j++) for (var i = 0; i < dx; i++){
        var c = isoP(x0 + i + 0.5, y0 + j + 0.5, zt), cx = c[0].toFixed(1), cy = c[1];
        out += '<path d="M' + (c[0] - rx).toFixed(1) + " " + (cy - STUD).toFixed(1) + " V" + cy.toFixed(1) + " A" + rx + " " + ry + " 0 0 0 " + (c[0] + rx).toFixed(1) + " " + cy.toFixed(1) + " V" + (cy - STUD).toFixed(1) + ' Z" fill="' + fills[1] + '" stroke="' + INK + '" stroke-width="1.2"/>'
          + '<ellipse cx="' + cx + '" cy="' + (cy - STUD).toFixed(1) + '" rx="' + rx + '" ry="' + ry + '" fill="' + fills[0] + '" stroke="' + INK + '" stroke-width="1.2"/>';
      }
    }
    return out;
  }
  /** A tower of n one-cell bricks (seams show where they stack); only the top brick's stud shows. */
  function isoTower(n, fills){ var out = ""; for (var k = 0; k < n; k++) out += isoBox(0, 0, k, 1, 1, 1, fills, k === n - 1); return out; }
  /** The same blocks as baseTenSVG, as isometric bricks. newest: "one" | "ten" | "hundred" marks the last piece added (it drops in). */
  function isoBaseTenSVG(hu, te, on, scale, newest){
    var parts = [], k;
    for (k = 0; k < hu; k++) parts.push({ kind: "hundred", w: 20 * ISO_A, top: ISO_H + STUD + 1, bottom: 10 * ISO_A, svg: isoBox(0, 0, 0, 10, 10, 1, ISO_FILL.hundred, true), dx: 0, gap: 10 });
    for (k = 0; k < te; k++) parts.push({ kind: "ten", w: 2 * ISO_A, top: 10 * ISO_H + STUD + ISO_A / 4 + 1, bottom: ISO_A, svg: isoTower(10, ISO_FILL.ten), gap: 5 });
    /* ones stack in towers of 5 from the bottom, so 7 reads as 5 and 2 */
    for (k = 0; k < on; k += 5){ var n = Math.min(5, on - k); parts.push({ kind: "one", w: 2 * ISO_A, top: n * ISO_H + STUD + ISO_A / 4 + 1, bottom: ISO_A, svg: isoTower(n, ISO_FILL.one), gap: 5, last: k + 5 >= on }); }
    if (!parts.length) return '<svg class="lk-svg" viewBox="0 0 40 20" style="width:' + Math.round(40 * (scale || 1)) + 'px" aria-hidden="true" focusable="false"></svg>';
    var H = Math.max.apply(null, parts.map(function(p){ return p.top + p.bottom; }));
    var x = 0, out = "", prev = null;
    parts.forEach(function(p, i){
      if (prev && prev.kind !== p.kind) x += 14;
      else if (i) x += prev.gap;
      var tx = x + p.w / 2, ty = H - p.bottom;
      var isNew = newest && p.kind === newest && (newest === "one" ? p.last : parts.filter(function(q){ return q.kind === newest; }).pop() === p);
      out += '<g transform="translate(' + tx.toFixed(1) + " " + ty.toFixed(1) + ')">' + (isNew ? '<g class="lk-drop">' + p.svg + "</g>" : p.svg) + "</g>";
      x += p.w; prev = p;
    });
    var w = x;
    return '<svg class="lk-svg lk-iso" viewBox="-3 -3 ' + (w + 6).toFixed(0) + " " + (H + 6).toFixed(0) + '" style="width:' + Math.round((w + 6) * 1.15 * (scale || 1)) + 'px" aria-hidden="true" focusable="false">' + out + "</svg>";
  }
  /** Tens and ones (and hundreds) blocks: toy bricks on screen, flat outlines when printed. */
  function baseTenSVG(p, print, scale, newest){
    var hu = Math.min(9, count(p.hundreds)), te = Math.min(20, count(p.tens)), on = Math.min(30, count(p.ones));
    if (!print) return isoBaseTenSVG(hu, te, on, scale, newest);
    var u = 10, x = 0, out = "", f100 = print ? "#fff" : "#8FE3F0", f10 = print ? "#fff" : "#1273B0", f1 = print ? "#fff" : "#F2C230";
    var line = print ? INK : "rgba(30,34,38,.55)";
    for (var a = 0; a < hu; a++){
      out += '<rect x="' + x + '" y="0" width="' + u * 10 + '" height="' + u * 10 + '" rx="2" fill="' + f100 + '" stroke="' + INK + '" stroke-width="2"/>';
      for (var g = 1; g < 10; g++) out += '<path d="M' + (x + g * u) + " 0 V" + u * 10 + " M" + x + " " + g * u + " H" + (x + u * 10) + '" stroke="' + line + '" stroke-width="1"/>';
      x += u * 10 + 12;
    }
    for (var b = 0; b < te; b++){
      out += '<rect x="' + x + '" y="0" width="' + (u + 2) + '" height="' + u * 10 + '" rx="2" fill="' + f10 + '" stroke="' + INK + '" stroke-width="2"/>';
      for (var s = 1; s < 10; s++) out += '<path d="M' + x + " " + s * u + " H" + (x + u + 2) + '" stroke="' + (print ? INK : "rgba(255,255,255,.55)") + '" stroke-width="1"/>';
      x += u + 2 + 6;
    }
    if (on){
      if (hu || te) x += 8;
      for (var c = 0; c < on; c++){
        /* ones stand in columns of 5 from the bottom, so 7 reads as 5 and 2 */
        var col = Math.floor(c / 5), row = c % 5;
        out += '<rect x="' + (x + col * (u + 6)) + '" y="' + (u * 10 - (row + 1) * (u + 6) + 4) + '" width="' + (u + 2) + '" height="' + (u + 2) + '" rx="2" fill="' + f1 + '" stroke="' + INK + '" stroke-width="2"/>';
      }
      x += Math.ceil(on / 5) * (u + 6);
    }
    var w = Math.max(20, x), h = u * 10;
    return '<svg class="lk-svg" viewBox="-3 -3 ' + (w + 6) + " " + (h + 6) + '" style="width:' + Math.round((w + 6) * 1.25 * (scale || 1)) + 'px" aria-hidden="true" focusable="false">' + out + "</svg>";
  }
  /** Words for a picture, for screen readers. hideCount leaves the number out (a counting question). */
  function picLabel(pic, hideCount){
    if (!pic) return "";
    if (Array.isArray(pic) && pic.every(function(g){ return g && count(g.n) === 1 && !g.label; })) return "A row: " + pic.map(function(g){ return (g.color ? g.color + " " : "") + String(PLURAL[g.shape] || "toy").replace(/s$/, ""); }).join(", ");
    if (Array.isArray(pic)) return pic.map(function(g){ return (g.label ? g.label + ": " : "") + (hideCount ? "" : count(g.n) + " ") + (PLURAL[g.shape] || "toys"); }).join(", ");
    if (pic.tens != null || pic.ones != null || pic.hundreds != null) return "Base ten blocks" + (hideCount ? "" : ": " + (count(pic.hundreds) ? count(pic.hundreds) + " hundreds, " : "") + count(pic.tens) + " tens and " + count(pic.ones) + " ones");
    var t = (hideCount ? "" : count(pic.n) + " ") + (PLURAL[pic.shape] || "toys");
    if (count(pic.groups) > 1) t += " in " + count(pic.groups) + " equal groups";
    if (pic.shade != null) t += hideCount ? ", some colored" : ", " + count(pic.shade) + " colored";
    return t;
  }
  /** One picture: an object { shape, n, groups?, shade?, color? }, tens and ones { hundreds?, tens, ones },
      or a list of labeled groups [{ shape, n, color?, label? }]. */
  function picHTML(pic, opts){
    opts = opts || {};
    var print = !!opts.print, scale = opts.scale || 1;
    if (!pic) return "";
    var label = esc(picLabel(pic, opts.hideCount));
    if (Array.isArray(pic) && pic.length && pic.every(function(g){ return g && count(g.n) === 1 && !g.label; })){
      /* a pattern: single toys in one row, each its own shape and color */
      var row = pic.slice(0, 12), out = "";
      row.forEach(function(g, i){ out += '<g transform="translate(' + i * PITCH + ' 0)">' + shapeG(g.shape, colorFor(g, print)) + "</g>"; });
      var pw = row.length * PITCH - GAP;
      return '<div class="lk-pic" role="img" aria-label="' + label + '"><svg class="lk-svg" viewBox="-2 -2 ' + (pw + 4) + ' 44" style="width:' + Math.round((pw + 4) * 1.3 * scale) + 'px" aria-hidden="true" focusable="false">' + out + "</svg></div>";
    }
    if (Array.isArray(pic)){
      return '<div class="lk-pic lk-sets" role="img" aria-label="' + label + '">' + pic.slice(0, 4).map(function(g){
        var n = count(g.n), fill = colorFor(g, print);
        return '<figure class="lk-set">' + rowsSVG(g.shape, n, n <= 10 ? 5 : 10, function(){ return fill; }, scale) + (g.label ? "<figcaption>" + esc(g.label) + "</figcaption>" : "") + "</figure>";
      }).join("") + "</div>";
    }
    if (pic.tens != null || pic.ones != null || pic.hundreds != null) return '<div class="lk-pic" role="img" aria-label="' + label + '">' + baseTenSVG(pic, print, scale) + "</div>";
    var n = count(pic.n), groups = count(pic.groups), shade = pic.shade == null ? -1 : count(pic.shade);
    var on = colorFor(pic, print), off = "#fff", shadeFill = print ? "#8A8F94" : on;
    var colorOf = function(i){ return shade < 0 ? on : i < shade ? shadeFill : off; };
    if (groups > 1 && n % groups === 0){
      var k = n / groups, cols = k <= 5 ? k : Math.ceil(k / 2), html = "";
      for (var gi = 0; gi < groups; gi++){
        (function(start){ html += '<div class="lk-group">' + rowsSVG(pic.shape, k, cols, function(i){ return colorOf(start + i); }, scale) + "</div>"; })(gi * k);
      }
      return '<div class="lk-pic lk-groups" role="img" aria-label="' + label + '">' + html + "</div>";
    }
    return '<div class="lk-pic" role="img" aria-label="' + label + '">' + rowsSVG(pic.shape, n, n <= 10 ? 5 : 10, colorOf, scale) + "</div>";
  }
  /** The CSS the pictures need (each page adds it once). */
  var CSS = ".lk-pic{display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-end;gap:14px;max-width:100%}"
    + ".lk-svg{display:block;height:auto;max-width:100%;flex:none}"
    + ".lk-sets{gap:18px 26px}.lk-set{margin:0;display:flex;flex-direction:column;align-items:center;gap:6px;max-width:100%}"
    + ".lk-set figcaption{font-weight:800;font-size:14px}"
    + ".lk-groups{gap:10px}.lk-group{border:2px dashed #1E2226;border-radius:12px;padding:8px;max-width:100%}"
    /* a brick just added drops onto the stack and settles (decelerating, never a bounce) */
    + ".lk-drop{animation:lkDrop .32s cubic-bezier(.2,.7,.2,1)}@keyframes lkDrop{from{transform:translateY(-26px);opacity:0}to{transform:none;opacity:1}}"
    + "@media (prefers-reduced-motion: reduce){.lk-drop{animation:none}}";
  window.LessonKit = { slugOk: slugOk, gradeFrom: gradeFrom, GRADE_NAMES: GRADE_NAMES, GRADE_SHORT: GRADE_SHORT, levelOf: levelOf,
    useArt: function(on){ ART = !!on; }, esc: esc, shapeG: shapeG, picHTML: picHTML, baseTenSVG: baseTenSVG, picLabel: picLabel, PLURAL: PLURAL, CSS: CSS };
})();

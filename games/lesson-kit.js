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
  function shapeG(shape, fill){
    var a = ' fill="' + fill + '" stroke="' + INK + '" stroke-width="2.2" stroke-linejoin="round"';
    var w = ' fill="#fff" stroke="' + INK + '" stroke-width="1.8"';
    switch (shape){
      case "ball": return '<circle cx="20" cy="20" r="15"' + a + '/><path d="M6.5 15.5 Q20 25 33.5 15.5" fill="none" stroke="' + INK + '" stroke-width="2"/>';
      case "car": return '<path d="M4 28 V21 Q4 17.5 8 17 L12.5 10.5 Q13.5 9 15.5 9 H25.5 Q27.5 9 28.5 10.5 L32 17 Q36 17.5 36 21 V28 Z"' + a + '/><path d="M15 12 H25.5 L28 16.5 H12.5 Z"' + w + '/><circle cx="12" cy="29" r="4.6"' + w + '/><circle cx="28" cy="29" r="4.6"' + w + '/>';
      case "duck": return '<ellipse cx="18" cy="26" rx="14" ry="9"' + a + '/><circle cx="27" cy="14" r="7.5"' + a + '/><path d="M33.5 12.5 L39 15 L33.5 17.5 Z" fill="#E07A1F" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/><circle cx="28.5" cy="12.5" r="1.6" fill="' + INK + '"/>';
      case "star": return '<path d="M20 3 L25 14 L37 15.2 L28 23.3 L30.8 35 L20 28.8 L9.2 35 L12 23.3 L3 15.2 L15 14 Z"' + a + '/>';
      case "fish": return '<path d="M29 20 L38 11.5 V28.5 Z"' + a + '/><ellipse cx="17" cy="20" rx="14" ry="9.5"' + a + '/><circle cx="10" cy="18" r="1.7" fill="' + INK + '"/>';
      case "bear": return '<circle cx="10" cy="11" r="5.5"' + a + '/><circle cx="30" cy="11" r="5.5"' + a + '/><circle cx="20" cy="22" r="13.5"' + a + '/><ellipse cx="20" cy="27" rx="6.5" ry="4.8"' + w + '/><circle cx="15" cy="19" r="1.6" fill="' + INK + '"/><circle cx="25" cy="19" r="1.6" fill="' + INK + '"/><circle cx="20" cy="25.5" r="1.7" fill="' + INK + '"/>';
      case "apple": return '<path d="M20 13 C12 6.5 4 12 5.8 22 C7.6 32 14.5 37.5 20 34.2 C25.5 37.5 32.4 32 34.2 22 C36 12 28 6.5 20 13 Z"' + a + '/><path d="M20 13 Q20.5 7.5 23.5 4" fill="none" stroke="' + INK + '" stroke-width="2.2" stroke-linecap="round"/><path d="M23 7.5 Q29 3.5 32 7 Q27 10.5 23 7.5 Z" fill="#3A7A37" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>';
      case "robot": return '<path d="M20 10 V5" stroke="' + INK + '" stroke-width="2.2"/><circle cx="20" cy="4.5" r="2.4"' + a + '/><rect x="7" y="10" width="26" height="22" rx="5"' + a + '/><circle cx="15" cy="19" r="3.2"' + w + '/><circle cx="25" cy="19" r="3.2"' + w + '/><rect x="14" y="25" width="12" height="3.6" rx="1.8" fill="' + INK + '"/>';
      default: return '<rect x="5" y="10" width="30" height="26" rx="3.5"' + a + '/><rect x="10" y="4.5" width="7" height="5.5" rx="1.5"' + a + '/><rect x="23" y="4.5" width="7" height="5.5" rx="1.5"' + a + '/>';
    }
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
  /** Tens and ones (and hundreds) blocks. */
  function baseTenSVG(p, print, scale){
    var hu = Math.min(9, count(p.hundreds)), te = Math.min(20, count(p.tens)), on = Math.min(30, count(p.ones));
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
    + ".lk-groups{gap:10px}.lk-group{border:2px dashed #1E2226;border-radius:12px;padding:8px;max-width:100%}";
  window.LessonKit = { slugOk: slugOk, gradeFrom: gradeFrom, GRADE_NAMES: GRADE_NAMES, GRADE_SHORT: GRADE_SHORT, levelOf: levelOf,
    esc: esc, shapeG: shapeG, picHTML: picHTML, picLabel: picLabel, PLURAL: PLURAL, CSS: CSS };
})();

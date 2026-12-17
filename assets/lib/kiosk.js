/* The game kiosk on restaurant tablets (owner, 2026-12-17; docs/superpowers/specs/2026-12-17-game-kiosk-design.md).
   The pure part, shared by the kiosk page (kiosk/index.html) and Admin -> Kiosks (index.html): kiosk codes, the code a
   restaurant's developer pastes, which games and books a kiosk shows and in what order, QR links, the base address a
   sealed game needs, the reader's kiosk link and the idle reset. Sets window.KioskLib. Tested in test/kioskLib.test.js. */
(function(){
/* BEGIN pure */
var SITE = "https://www.chikescreativespace.com";

/** A code from a restaurant's name: "Joe's Diner!" -> "joes-diner" (at most 40 characters, "" if nothing is left). */
function codeFromName(name){
  var s = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s.slice(0, 40).replace(/-+$/, "");
}
/** Lowercase letters, numbers and single dashes, at most 40 characters (the same rule as the kiosk function). */
function isCode(s){
  return typeof s === "string" && s.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
}
/** What the developer pastes: the iframe, a plain link for menu apps that can't embed, and the Back to menu listener.
    Kept identical to embedCode in supabase/functions/kiosk/index.ts (the share email). */
function embedCode(code){
  var link = SITE + "/kiosk/" + code;
  return {
    iframe: '<iframe src="' + link + '" title="Chike\'s Creative Space" width="100%" height="100%" style="border:0" allow="fullscreen; autoplay"></iframe>',
    link: link,
    listener: [
      'window.addEventListener("message", function (e) {',
      '  if (e.origin !== "' + SITE + '" || !e.data || e.data.ccsKiosk !== "close") return;',
      '  /* close the games window here */',
      '});'
    ].join("\n")
  };
}

/* the Play page's order (index.html playOrder): New games first, newest first; then the order number; then A to Z */
function playOrder(a, b){
  var isNew = function(g){ return String(g.badge || "").trim().toLowerCase() === "new" ? 1 : 0; };
  var rank = function(g){ return typeof g.order === "number" ? g.order : 1e9; };
  return (isNew(b) - isNew(a))
    || (isNew(a) && isNew(b) ? String(b.createdAt || "").localeCompare(String(a.createdAt || "")) : 0)
    || rank(a) - rank(b)
    || String(a.title || "").localeCompare(String(b.title || ""));
}
function playOrderFirst(first){
  var pin = function(g){ var i = first.indexOf(g.id); return i < 0 ? 1e9 : i; };
  return function(a, b){ return (pin(a) - pin(b)) || playOrder(a, b); };
}

/** The kiosk's two lists from the site's published data. A free game has its code on the site (a path or a stored
    file); a family-account game or book (kind "members") shows locked. Camera games are left off: most tablets have no
    camera worth using. A book needs its pages to open in the reader. */
function splitItems(games, stories, firstIds){
  var g = (games || []).filter(function(r){
    if (!r || r.status !== "published" || !r.interactive) return false;
    if (/camera|webcam/i.test(String(r.note || "") + " " + [].concat(r.tags || []).join(" "))) return false;
    return r.kind === "members" || !!(r.path || r.hasFile);
  }).sort(playOrderFirst(firstIds || [])).map(function(r){
    var it = { id: r.id, title: String(r.title || ""), cover: r.cover || {}, players: r.players, free: r.kind !== "members", kind: "game" };
    if (it.free){ it.path = r.path || ""; it.hasFile = !!r.hasFile; }
    if (it.players === undefined) delete it.players;
    return it;
  });
  var b = (stories || []).filter(function(r){
    if (!r || r.status !== "published") return false;
    return r.kind === "members" || (Array.isArray(r.pages) && r.pages.length > 0);
  }).sort(function(x, y){
    var rank = function(s){ return typeof s.order === "number" ? s.order : 1e9; };
    return rank(x) - rank(y) || String(x.title || "").localeCompare(String(y.title || ""));
  }).map(function(r){
    return { id: r.id, title: String(r.title || ""), cover: r.card || r.cover || r.image || {}, free: r.kind !== "members", kind: "book" };
  });
  return { games: g, books: b };
}
/** "Free games only" (Admin -> Kiosks) hides the family-account games and books. */
function visibleItems(items, show){
  return show === "free" ? items.filter(function(i){ return i.free; }) : items.slice();
}

/** A QR code's link: the tab's site page, or one game's or book's page, with the kiosk's code so the scan is counted. */
function qrLink(tab, code, itemId){
  var page = tab === "books" ? "/stories" : "/play";
  return SITE + page + (itemId ? "/" + encodeURIComponent(itemId) : "") + "?k=" + encodeURIComponent(code) + "&from=qr";
}
/** The reader, in its kiosk mode (no video card on the last page). */
function readerUrl(id){ return "/books/reader?story=" + encodeURIComponent(id) + "&kiosk=1"; }   /* not .html: Pages redirects that here */
/** A sealed game has no address of its own; this points its relative files at the folder it came from. */
/* A sealed game can't be watched from outside, so it tells the kiosk itself that someone is playing: any touch, click or
   key, at most once a second. Without it a kid in the middle of a game would be reset (review finding 2). */
var BEAT = '<script>(function(){var t=0;function b(){var n=Date.now();if(n-t<1000)return;t=n;try{parent.postMessage({ccsKioskBeat:1},"*")}catch(e){}}'
  + '["pointerdown","keydown","touchstart"].forEach(function(e){addEventListener(e,b,{capture:true,passive:true})})})();</script>';
function withBase(html, path){
  var dir = String(path || "").replace(/[?#].*$/, "").replace(/[^/]*$/, "");
  var tag = '<base href="/' + dir + '">' + BEAT;
  var m = /<head\b[^>]*>/i.exec(html);
  return m ? html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length) : tag + html;
}
/** 5 minutes with no touch and the kiosk starts over for the next family. No "Still here?" notice (owner, 2026-12-17). */
function idle(o){
  return o.now - o.last >= (o.after || 300000) ? "reset" : "active";
}
/* END pure */
window.KioskLib = { SITE: SITE, codeFromName: codeFromName, isCode: isCode, embedCode: embedCode, splitItems: splitItems,
  visibleItems: visibleItems, qrLink: qrLink, readerUrl: readerUrl, withBase: withBase, idle: idle, BEAT: BEAT };
})();

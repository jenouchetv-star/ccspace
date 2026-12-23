/* Chike's Creative Space - service worker.
   Single-page app served with a path-based fallback to index.html (see
   .claude/serve.py locally, or an equivalent rewrite rule in production).
   Every navigation therefore resolves to the same shell document, which is
   why navigation requests are cached under one fixed key rather than one
   entry per route.

   Bump CACHE_VERSION on every deploy that changes cached files. That is
   the whole update mechanism: a new version number means a new cache name,
   which means install() re-fetches everything and activate() deletes the
   old caches, so nobody is left running stale HTML against a new build. */
const CACHE_VERSION = "ccs-v413";
const SHELL_CACHE = CACHE_VERSION + "-shell";
const RUNTIME_CACHE = CACHE_VERSION + "-runtime";

const INDEX_URL = "/index.html";
const OFFLINE_URL = "/offline.html";

/* The app shell: enough to render the homepage and navigate while offline. */
const PRECACHE_URLS = [
  "/",
  INDEX_URL,
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/assets/brand/logo.webp",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/icon-maskable-192.png",
  "/assets/icons/icon-maskable-512.png",
  "/assets/icons/apple-touch-icon.png",
  "/assets/vendor/lucide.js"
];

self.addEventListener("install", (event) => {
  /* No self.skipWaiting() here - a new worker installing while someone
     is mid-form on an old page must sit in "waiting" until that page
     opts in (the "Refresh" button below, or SKIP_WAITING). Calling it
     unconditionally on every install is what caused a silent
     controllerchange -> location.reload() at a random moment on any
     open tab, wiping in-progress form input with no warning - the exact
     thing the message-handler comment below already documented as
     unwanted, but this line was doing anyway. A brand-new visitor with
     no prior service worker is unaffected: the browser activates a
     first install on its own with nothing else to wait for. */
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

/* A page tells us it is ready for the new version (see the "Refresh" button
   on the update banner in index.html) rather than the service worker
   forcing a reload no one asked for. */
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  /* Float the Board's AR page asks once it has opened: its page and files are kept for the next time (a classroom's
     patchy wifi). The list is this worker's own; the page only says when. */
  if (event.data === "CACHE_AR") event.waitUntil(cacheArFiles());
});

/* Float the Board (/ar/float-the-board/): the page, its card, its code, the board, the card picture and the vendored
   libraries it loads, kept in this version's runtime cache after the first visit. */
const AR_PAGE = "/ar/float-the-board/";
const AR_FILES = [
  AR_PAGE, AR_PAGE + "card.html",
  "/assets/ar/float-the-board/app.js", "/assets/ar/float-the-board/layout.js", "/assets/ar/float-the-board/report.js",
  "/assets/ar/float-the-board/gate.js", "/assets/lib/floatBoard.js", "/assets/lib/progress.js",
  "/assets/ar/float-the-board/board.glb", "/assets/ar/float-the-board/target.mind", "/assets/ar/float-the-board/target.png",
  "/assets/ar/float-the-board/sticker.svg",
  "/assets/characters/poses/web/chike-wave.webp", "/assets/characters/poses/web/corey-cheer.webp",
  "/assets/vendor/three/0.160.0/three.module.min.js", "/assets/vendor/three/0.160.0/addons/loaders/GLTFLoader.js",
  "/assets/vendor/three/0.160.0/addons/utils/BufferGeometryUtils.js", "/assets/vendor/three/0.160.0/addons/renderers/CSS3DRenderer.js",
  "/assets/vendor/mind-ar/1.2.5/mindar-image-three.prod.js", "/assets/vendor/mind-ar/1.2.5/controller-mGt1s8dJ.js",
  "/assets/vendor/mind-ar/1.2.5/ui-fBadYuor.js", "/assets/vendor/model-viewer/3.5.0/model-viewer.min.js",
  "/assets/vendor/qrcode-generator/1.4.4/qrcode.js"
];
/* The voice clips are left out on purpose: Safari asks for sounds a piece at a time and plays one only from that kind
   of reply, so a whole clip kept here would go silent on an iPhone. They come from the network, as the site's other
   voices do. */
async function cacheArFiles(){
  const cache = await caches.open(RUNTIME_CACHE);
  for (const url of AR_FILES){
    try { if (!(await cache.match(url))) { const res = await fetch(url); if (res && res.ok) await cache.put(url, res); } }
    catch (err) { /* a file that can't come now is fetched the next time it is needed */ }
  }
}
/* the AR page: always the newest from the network; with no signal, the copy kept above (whatever its ?k= code) */
async function arNavigation(request){
  try { return await fetch(request); }
  catch (err) {
    const kept = await caches.match(new URL(request.url).pathname.replace(/index\.html$/, ""), { ignoreSearch: true });
    return kept || Response.error();
  }
}

function isStaticAsset(url){
  return /^\/(assets|games|books)\//.test(url.pathname)
    || /\.(?:png|jpg|jpeg|webp|svg|gif|ico|woff2?|ttf)$/i.test(url.pathname);
}

/* Pictures uploaded through the admin (book covers, characters, articles, activity photos) live in Supabase
   Storage, which serves them with "Cache-Control: private, no-cache", so without this a phone downloads every
   one again on every visit. Each upload gets its own file name (a timestamp in front), so a stored copy never
   goes stale; keeping them here, cache-first, makes a repeat visit's pictures appear at once. Only pictures:
   videos and anything else from Supabase pass straight through. The copies sit in this version's runtime cache,
   so the next deploy starts them fresh. */
const STORAGE_PUBLIC = "https://wdctkfhwygwwulipwnys.supabase.co/storage/v1/object/public/";
const STORAGE_MAX = 300;
function isStoragePicture(request, url){
  return url.href.indexOf(STORAGE_PUBLIC) === 0
    && (request.destination === "image" || /\.(?:png|jpe?g|webp|gif|avif|svg)$/i.test(url.pathname));
}
async function storageCacheFirst(request){
  const cache = await caches.open(RUNTIME_CACHE);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  try {
    /* asked for with CORS (Supabase allows it), so the stored copy is a normal response and also works for a
       picture drawn onto a canvas */
    const res = await fetch(request.url, { mode: "cors", credentials: "omit" });
    if (res && res.ok){
      await cache.put(request.url, res.clone());
      trimStorage(cache);
    }
    return res;
  } catch (err) {
    return fetch(request);
  }
}
async function trimStorage(cache){
  const keys = (await cache.keys()).filter(k => k.url.indexOf(STORAGE_PUBLIC) === 0);
  for (let i = 0; i < keys.length - STORAGE_MAX; i++) await cache.delete(keys[i]);
}

function isGoogleFonts(url){
  return url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
}

/* Cache-first: fine for versioned images, icons, fonts, and other static
   files that do not change under a stable URL. */
async function cacheFirst(request){
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(request, res.clone());
    }
    return res;
  } catch (err) {
    return cached || Response.error();
  }
}

/* Network-first: pages and the app shell should always try for the latest
   build first, so a deploy is visible on the very next load rather than
   waiting for a cache to expire. The cached shell is only a fallback for
   when the network is unavailable. */
async function networkFirstNavigation(request){
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(INDEX_URL, res.clone());
    }
    return res;
  } catch (err) {
    const cache = await caches.open(SHELL_CACHE);
    const shell = await cache.match(INDEX_URL);
    return shell || cache.match(OFFLINE_URL) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;               /* forms write to localStorage, nothing to cache */

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  /* Full-page navigations: /, /create, /play/online, ... all resolve to
     the same shell document - but a game or book's own file, loaded in the
     sandboxed <iframe id="gamestage-frame">, is ALSO a "navigate"-mode
     request (an iframe's own navigation counts as one). Its destination is
     "iframe", not "document", which is what tells the two apart. Without
     this check, opening a game would run networkFirstNavigation() below,
     which unconditionally caches its response under the fixed key
     INDEX_URL - overwriting the real index.html shell in SHELL_CACHE with
     that game's markup, so any later navigation that falls back to cache
     (a network hiccup) would serve the game in place of the app shell on
     every route, /admin included. */
  if (request.mode === "navigate" && request.destination === "iframe") return;

  /* Opening a first-party file directly (the Art Studio app at /assets/apps/art-studio.html, a game, a book)
     is a navigation too, but it is not the app shell: hand it to the network untouched, so it is never stored
     under INDEX_URL in place of index.html. */
  if (request.mode === "navigate" && sameOrigin && isStaticAsset(url)) return;

  /* The standalone pages (/tv, the TV screen for Play on your TV; /join, which opens the Join box; /play/controller,
     a game's join page; /ar/..., Float the Board's AR page; /kiosk/<code>, the restaurant-tablet kiosk) are their own documents, not the app shell: none is ever
     stored under INDEX_URL. The AR page keeps a copy of its own for when there is no signal (arNavigation). */
  if (request.mode === "navigate" && sameOrigin && /^\/(tv|join|play\/controller|ar|kiosk)(\/|$)/.test(url.pathname)) {
    if (/^\/ar\//.test(url.pathname)) event.respondWith(arNavigation(request));
    return;
  }

  if (request.mode === "navigate" && sameOrigin) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  /* a video asked for a piece at a time (Safari always does): straight to the network, never a stored whole copy,
     which Safari won't play (the business cards' moving picture, 2026-12-05) */
  if (request.headers.has("range")) return;

  if (sameOrigin && isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (isGoogleFonts(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (isStoragePicture(request, url)) {
    event.respondWith(storageCacheFirst(request));
    return;
  }

  /* Everything else (YouTube embeds, external cover art, Amazon links,
     analytics-shaped requests, and anything cross-origin we do not
     recognise) passes straight through, uncached. */
});

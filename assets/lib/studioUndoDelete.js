/* Chike's Creative Space - Undo for deleting a file in the Studio apps (owner, 2026-12-31: "Undo for deleting an Art
   Space picture or a Sound Space song").

   Deleting takes the file off the screen at once and shows a bar, "<name> deleted", with an Undo button for 5 seconds.
   The real delete (this browser's copy and the account's) runs only when those 5 seconds pass. Undo puts the file back
   where it was: the app only hides a waiting file, so painting the list again puts it back in its place.

   A delete that is waiting must still happen if the page closes or the grown-up leaves the app:
   - each waiting delete is written to localStorage at once ({ id, at }), and taken out only when the app's `run`
     says the delete is done for good;
   - on pagehide, on visibilitychange to hidden and on the app's own close, every waiting delete runs at once with
     `leaving: true` (the app sends the account's delete as a keepalive request, which the browser still sends after
     the page is gone);
   - on the next load, resume() finishes any delete still written down (the page closed before it could finish).
   While a delete is written down the file stays hidden (isGone), so it never shows again, not even for a moment.

   Several deletes in a row each wait on their own clock, each with its own Undo; the bar shows the latest one.

   Classic script: sets window.StudioUndoDelete. Tested in test/studioUndoDelete.test.js. */
(function (root) {
  const WAIT_MS = 5000;
  const MAX_KEPT = 200;
  const okId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);

  /** The deletes written down in `storage` under `key`: [{ id, at }], only clean ids, at most MAX_KEPT. */
  function readKept(storage, key) {
    let list = [];
    try { list = JSON.parse((storage && storage.getItem(key)) || "[]"); } catch (e) { list = []; }
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list.filter((r) => r && okId(r.id) && !seen.has(r.id) && seen.add(r.id)).map((r) => ({ id: r.id, at: Number(r.at) || 0 })).slice(-MAX_KEPT);
  }
  function writeKept(storage, key, list) {
    try {
      if (!storage) return;
      if (list.length) storage.setItem(key, JSON.stringify(list.slice(-MAX_KEPT)));
      else storage.removeItem(key);
    } catch (e) { /* a browser that can't keep it: the delete still runs on pagehide */ }
  }

  /**
   * The waiting deletes of one app.
   * o.key      localStorage key, one per app
   * o.storage  localStorage (or a stand-in); null: nothing is written down
   * o.run(id, { leaving }) -> Promise<boolean>: do the real delete; true when it is done for good (the record goes),
   *            false to keep it written down so the next load tries again
   * o.onChange() after a delete is added, undone or done (the bar and the list paint again)
   * o.wait     ms before the delete runs (5000)
   * o.later / o.cancel  timers (tests)
   */
  function create(o) {
    const storage = o.storage === undefined ? null : o.storage;
    const wait = o.wait || WAIT_MS;
    const later = o.later || ((fn, ms) => setTimeout(fn, ms));
    const cancel = o.cancel || ((t) => clearTimeout(t));
    const now = o.now || (() => Date.now());
    const changed = () => { try { if (o.onChange) o.onChange(); } catch (e) {} };
    const waiting = new Map();   // id -> { id, name, timer, at }
    const running = new Map();   // id -> Promise
    const done = new Set();      // deleted for good this visit

    const keep = (id, at) => { const l = readKept(storage, o.key).filter((r) => r.id !== id); l.push({ id, at }); writeKept(storage, o.key, l); };
    const drop = (id) => writeKept(storage, o.key, readKept(storage, o.key).filter((r) => r.id !== id));

    function go(id, leaving) {
      if (running.has(id)) return running.get(id);
      const w = waiting.get(id);
      if (w) { cancel(w.timer); waiting.delete(id); }
      const p = Promise.resolve().then(() => o.run(id, { leaving: !!leaving })).then((ok) => {
        if (ok) { drop(id); done.add(id); }
        return !!ok;
      }, () => false).then((ok) => { running.delete(id); changed(); return ok; });
      running.set(id, p);
      return p;
    }

    const api = {
      /** Start a delete: hidden at once, done after `wait` unless undone. */
      add(id, name) {
        if (!okId(id)) return null;
        if (waiting.has(id) || running.has(id)) return waiting.get(id) || null;
        const at = now();
        keep(id, at);
        const w = { id, name: String(name || ""), at, timer: 0 };
        w.timer = later(() => { go(id, false); }, wait);
        waiting.set(id, w);
        changed();
        return w;
      },
      /** Undo a waiting delete: true when it was still waiting (the file is back). */
      undo(id) {
        const w = waiting.get(id);
        if (!w) return false;
        cancel(w.timer); waiting.delete(id); drop(id);
        changed();
        return true;
      },
      /** Still waiting (can be undone). */
      has(id) { return waiting.has(id); },
      /** Keep this file off the screen: waiting, running, written down from an earlier visit, or deleted this visit. */
      isGone(id) { return waiting.has(id) || running.has(id) || done.has(id) || readKept(storage, o.key).some((r) => r.id === id); },
      /** The latest waiting delete ({ id, name }), for the bar; null when none waits. */
      latest() { let last = null; waiting.forEach((w) => { if (!last || w.at >= last.at) last = w; }); return last ? { id: last.id, name: last.name } : null; },
      /** How many wait. */
      get size() { return waiting.size; },
      /** Run every waiting delete now (the page is closing, or the grown-up left the app). */
      flush(opts) {
        const leaving = !opts || opts.leaving !== false;
        return Promise.all([...waiting.keys()].map((id) => go(id, leaving)));
      },
      /** On load: finish the deletes written down on an earlier visit that never finished. */
      resume() {
        return Promise.all(readKept(storage, o.key).filter((r) => !waiting.has(r.id)).map((r) => go(r.id, false)));
      }
    };
    return api;
  }

  /** The bar: "<name> deleted" and a blue Undo pill. One per page; aria-live so screen readers hear it. */
  const CSS = ".sud-bar{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:95;display:flex;align-items:center;gap:14px;"
    + "max-width:min(94vw,520px);padding:6px 6px 6px 18px;border-radius:999px;background:#1C1C22;color:#fff;font-family:inherit;font-size:14px;font-weight:600;line-height:1.3;"
    + "box-shadow:0 10px 30px rgba(0,0,0,.28);transform:translate(-50%,calc(100% + 40px));visibility:hidden;"
    + "transition:transform .26s cubic-bezier(.2,.7,.3,1),visibility .26s}"
    + ".sud-bar.show{transform:translate(-50%,0);visibility:visible}"
    + ":root[data-theme=\"dark\"] .sud-bar{background:#F2F2F5;color:#1C1C22}"
    + ".sud-bar__text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".sud-bar__undo{flex:none;min-width:88px;min-height:44px;padding:0 22px;border:0;border-radius:999px;background:#1273B0;color:#fff;"
    + "font:inherit;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(18,115,176,.35);transition:filter .15s ease-out}"
    + ".sud-bar__undo:hover{filter:brightness(.92)}"
    + ".sud-bar__undo:focus-visible{outline:3px solid #FFD24A;outline-offset:2px}"
    + "@media (prefers-reduced-motion:reduce){.sud-bar,.sud-bar__undo{transition:none}}";

  /** The bar on `doc`. onUndo(id) when Undo is pressed. show(id, name), hide(). */
  function createBar(doc, onUndo) {
    if (!doc.getElementById("sud-style")) {
      const st = doc.createElement("style"); st.id = "sud-style"; st.textContent = CSS;
      (doc.head || doc.documentElement).appendChild(st);
    }
    const bar = doc.createElement("div");
    bar.className = "sud-bar"; bar.id = "undo-bar";
    bar.setAttribute("role", "status"); bar.setAttribute("aria-live", "polite"); bar.setAttribute("aria-atomic", "true");
    bar.innerHTML = '<span class="sud-bar__text"></span><button type="button" class="sud-bar__undo" tabindex="-1">Undo</button>';
    (doc.body || doc.documentElement).appendChild(bar);
    const text = bar.querySelector(".sud-bar__text"), btn = bar.querySelector(".sud-bar__undo");
    let shown = null;
    btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); const id = shown; if (id) onUndo(id); });
    return {
      el: bar,
      button: btn,
      get shown() { return shown; },
      show(id, name) {
        shown = id;
        const t = "\u201c" + (name || "Untitled") + "\u201d deleted";
        text.textContent = t; text.title = t;
        btn.setAttribute("aria-label", "Undo: put back \u201c" + (name || "Untitled") + "\u201d");
        btn.tabIndex = 0;
        bar.classList.add("show");
      },
      hide() {
        if (!shown) return;
        const hadFocus = doc.activeElement === btn;
        shown = null; btn.tabIndex = -1; bar.classList.remove("show");
        if (hadFocus) btn.blur();
      }
    };
  }

  root.StudioUndoDelete = { create, createBar, readKept, WAIT_MS };
})(typeof window !== "undefined" ? window : globalThis);

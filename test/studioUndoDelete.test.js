// Undo for deleting an Art Space picture or a Sound Space song (owner, 2026-12-31). assets/lib/studioUndoDelete.js is a
// classic script; it is run here against a stub, and the two apps are checked for how they use it.
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../assets/lib/studioUndoDelete.js", import.meta.url), "utf8");
const root = {};
new Function("window", "globalThis", src)(root, root);
const U = root.StudioUndoDelete;
const art = readFileSync(new URL("../assets/apps/art-studio.html", import.meta.url), "utf8");
const sound = readFileSync(new URL("../assets/apps/sound-space.html", import.meta.url), "utf8");

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
}
function clock() {
  let t = 0, n = 0;
  const timers = new Map();
  return {
    now: () => t,
    later: (fn, ms) => { const id = ++n; timers.set(id, { fn, at: t + ms }); return id; },
    cancel: (id) => timers.delete(id),
    tick(ms) { t += ms; [...timers].filter(([, x]) => x.at <= t).forEach(([id, x]) => { timers.delete(id); x.fn(); }); }
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

let storage, c, runs, result, changes;
const make = (extra) => U.create(Object.assign({
  key: "k", storage, now: c.now, later: c.later, cancel: c.cancel,
  run: async (id, how) => { runs.push([id, how.leaving]); return result(id, how); },
  onChange: () => { changes++; }
}, extra || {}));
beforeEach(() => { storage = memStorage(); c = clock(); runs = []; result = () => true; changes = 0; });

describe("a delete waits 5 seconds", () => {
  it("is hidden at once, written down, and runs only when 5 seconds pass", async () => {
    const q = make();
    expect(U.WAIT_MS).toBe(5000);
    q.add("song-1", "My song");
    expect(q.isGone("song-1")).toBe(true);
    expect(q.has("song-1")).toBe(true);
    expect(q.latest()).toEqual({ id: "song-1", name: "My song" });
    expect(JSON.parse(storage.getItem("k")).map((r) => r.id)).toEqual(["song-1"]);
    c.tick(4999); await flush();
    expect(runs).toEqual([]);
    c.tick(1); await flush();
    expect(runs).toEqual([["song-1", false]]);
    expect(storage.getItem("k")).toBe(null);
    expect(q.has("song-1")).toBe(false);
    expect(q.isGone("song-1")).toBe(true);            // deleted for good this visit: never painted again
    expect(q.latest()).toBe(null);
  });
  it("Undo puts it back and nothing is deleted", async () => {
    const q = make();
    q.add("a", "A");
    expect(q.undo("a")).toBe(true);
    expect(q.isGone("a")).toBe(false);
    expect(storage.getItem("k")).toBe(null);
    c.tick(6000); await flush();
    expect(runs).toEqual([]);
    expect(q.undo("a")).toBe(false);                   // nothing left to undo
  });
  it("several deletes each wait on their own clock, each with its own Undo; the bar shows the latest", async () => {
    const q = make();
    q.add("a", "A"); c.tick(1000);
    q.add("b", "B"); c.tick(1000);
    q.add("c", "C");
    expect(q.latest().id).toBe("c");
    expect(q.undo("b")).toBe(true);
    c.tick(3000); await flush();
    expect(runs).toEqual([["a", false]]);
    expect(q.latest().id).toBe("c");
    c.tick(2000); await flush();
    expect(runs).toEqual([["a", false], ["c", false]]);
    expect(q.isGone("b")).toBe(false);
    expect(changes).toBeGreaterThan(3);
  });
  it("refuses ids that aren't clean and doesn't start the same delete twice", async () => {
    const q = make();
    expect(q.add("<x>", "bad")).toBe(null);
    q.add("a", "A"); q.add("a", "A");
    c.tick(5000); await flush();
    expect(runs).toEqual([["a", false]]);
  });
});

describe("leaving before the 5 seconds are up", () => {
  it("flush runs every waiting delete at once as the page closes", async () => {
    const q = make();
    q.add("a", "A"); q.add("b", "B");
    await q.flush({ leaving: true });
    expect(runs).toEqual([["a", true], ["b", true]]);
    c.tick(6000); await flush();
    expect(runs.length).toBe(2);                       // the timers were stopped
  });
  it("a delete that isn't done for good stays written down and is finished on the next load", async () => {
    result = (id, how) => !how.leaving;                // a keepalive request has no answer
    const q = make();
    q.add("a", "A");
    await q.flush({ leaving: true });
    expect(q.isGone("a")).toBe(true);
    expect(JSON.parse(storage.getItem("k")).map((r) => r.id)).toEqual(["a"]);
    /* the next load: a new page with the same localStorage */
    runs = [];
    const next = make();
    expect(next.isGone("a")).toBe(true);               // still hidden before it finishes
    await next.resume();
    expect(runs).toEqual([["a", false]]);
    expect(storage.getItem("k")).toBe(null);
  });
  it("the page closing before any flush: the written-down delete is finished on the next load", async () => {
    make().add("a", "A");                               // the page is gone; its timer never fired
    const next = make();
    await next.resume();
    expect(runs).toEqual([["a", false]]);
    expect(storage.getItem("k")).toBe(null);
  });
  it("a failed delete stays written down; a broken record is ignored", async () => {
    result = () => { throw new Error("offline"); };
    const q = make();
    q.add("a", "A");
    c.tick(5000); await flush(); await flush();
    expect(JSON.parse(storage.getItem("k")).map((r) => r.id)).toEqual(["a"]);
    storage.setItem("k", "not json");
    expect(U.readKept(storage, "k")).toEqual([]);
    storage.setItem("k", JSON.stringify([{ id: "ok-1" }, { id: "<bad>" }, null, { id: "ok-1" }]));
    expect(U.readKept(storage, "k").map((r) => r.id)).toEqual(["ok-1"]);
  });
  it("works with no storage at all", async () => {
    storage = null;
    const q = make();
    q.add("a", "A");
    expect(q.isGone("a")).toBe(true);
    c.tick(5000); await flush();
    expect(runs).toEqual([["a", false]]);
  });
});

describe("the bar", () => {
  it("has aria-live, a 44px blue Undo pill, decelerating motion and respects reduced motion", () => {
    const css = src.match(/const CSS = ([\s\S]*?);\n/)[1];
    expect(src).toMatch(/aria-live", "polite"/);
    expect(css).toMatch(/\.sud-bar__undo\{[^}]*min-height:44px/);
    expect(css).toMatch(/\.sud-bar__undo\{[^}]*background:#1273B0/);
    expect(css).toMatch(/\.sud-bar__undo\{[^}]*border-radius:999px/);
    expect(css).toMatch(/cubic-bezier\(\.2,\.7,\.3,1\)/);
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\.sud-bar,\.sud-bar__undo\{transition:none\}/);
    expect(src).toContain("\\u201d deleted");
    expect(src).not.toMatch(/AudioContext|oscillator/i);
    expect(src).not.toMatch(/localStorage\.clear/);
  });
});

describe.each([["Art Space", art, "artUndo", "ccs-art-pending-deletes"], ["Sound Space", sound, "songUndo", "ccs-sound-pending-deletes"]])("%s", (_name, html, q, key) => {
  it("loads the helper and keeps its own record", () => {
    expect(html).toContain('<script src="../lib/studioUndoDelete.js"></script>');
    expect(html).toContain('key: "' + key + '"');
    expect(html).toContain(q + ".resume();");
  });
  it("deletes with Undo, not an are-you-sure box", () => {
    expect(html).not.toMatch(/ask\("Delete this (picture|song)\?"/);
    expect(html).toMatch(new RegExp(q + "\\.add\\(id, "));
  });
  it("runs waiting deletes when the page closes, the tab is hidden or the app is closed", () => {
    expect(html).toMatch(new RegExp('addEventListener\\("pagehide", \\(\\) => \\{ ' + q + '\\.flush\\(\\{ leaving: true \\}\\)'));
    expect(html).toMatch(new RegExp("if \\(document\\.hidden\\)\\{ " + q + "\\.flush\\(\\{ leaving: true \\}\\)"));
    expect(html).toMatch(new RegExp("Promise\\.race\\(\\[" + q + "\\.flush\\(\\{ leaving: true \\}\\), wait\\(600\\)\\]\\)"));
  });
  it("hides waiting deletes from Home and from the files still coming down", () => {
    expect((html.match(new RegExp(q + "\\.isGone\\(", "g")) || []).length).toBeGreaterThanOrEqual(2);
  });
  it("lets go of the file's lock when this tab holds it", () => {
    expect(html).toMatch(/(artLock|songLock)\.current === id\) (artLock|songLock)\.release\(/);
  });
});

// Sound Space's saving: songs keep in this browser (IndexedDB "ccs-sound-space", store "songs") and, for a
// signed-in member, in their account through the site's soundCloudCall bridge. These tests run the real
// assets/apps/sound-space/cloud.js against a stubbed host and the in-memory store (Node has no IndexedDB).
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { loadSS } from "./helpers/soundSpace.js";

const read = (p) => {
  const u = new URL(p, import.meta.url);
  return existsSync(u) ? readFileSync(u, "utf8") : "";
};
const page = read("../assets/apps/sound-space.html");
const site = read("../index.html");

const SS = () => loadSS("model.js", "cloud.js");
const meta = (id, updatedMs, deleted = false) => ({ id, title: id, updatedMs, deleted });
const song = (M, id, updatedMs, title = "My song") => Object.assign(M.newSong({ title }), { id, updatedMs });

/** A stand-in for the site's soundCloudCall: an account kept in a Map, with the server's rules for stale puts. */
function fakeAccount(email = "grownup@example.test") {
  const rows = new Map();
  const calls = [];
  let down = false, slow = false, hook = null;
  const call = async (action, extra) => {
    calls.push({ action, extra });
    if (hook) await hook(action, extra);       // what the grown-up does while this call is on its way
    if (down) return { ok: false, error: "network" };
    if (action === "put" && slow) return { ok: false, error: "slow_down" };
    if (action === "list") return { ok: true, email, items: [...rows.values()].map((r) => ({ id: r.id, title: r.title, thumb: "", updated: r.updated, deleted: r.deleted })) };
    if (action === "get") { const r = rows.get(extra.id); return r && !r.deleted ? { ok: true, project: JSON.parse(JSON.stringify(r.data)), updated: r.updated } : { ok: false, error: "not_found" }; }
    if (action === "put") {
      const p = extra.project, old = rows.get(p.id);
      if (old && old.updated >= p.updatedMs) return { ok: true, stale: true, updated: old.updated, deleted: old.deleted };
      const { thumb, ...data } = p;
      rows.set(p.id, { id: p.id, title: p.title, data, thumb, updated: p.updatedMs, deleted: false });
      return { ok: true, updated: p.updatedMs };
    }
    if (action === "delete") { const r = rows.get(extra.id); if (r) Object.assign(r, { deleted: true, data: null, title: "", updated: 9e12 }); return { ok: true, updated: 9e12 }; }
    if (action === "usage") return { ok: true, email, songs: [...rows.values()].filter((r) => !r.deleted).length, bytes: 10, maxSongs: 200, maxBytes: 20_000_000 };
    return { ok: false, error: "unknown" };
  };
  return { rows, calls, call, set down(v) { down = v; }, set slow(v) { slow = v; }, set hook(f) { hook = f; } };
}

describe("Sound Space saving (cloud.js)", () => {
  it("newer wins on both sides and a deleted song stays deleted", () => {
    const { mergeSongLists } = SS().cloud;
    // 1. the account has a newer copy of one song, this browser a newer copy of another
    const a = mergeSongLists([meta("a", 100), meta("b", 300)], [meta("a", 200), meta("b", 250)]);
    expect(a.map((m) => [m.id, m.updatedMs])).toEqual([["b", 300], ["a", 200]]);
    expect(a.find((m) => m.id === "a").from).toBe("remote");
    expect(a.find((m) => m.id === "b").from).toBe("local");
    // 2. a song deleted in the account after it was last changed here goes from this browser too
    expect(mergeSongLists([meta("c", 100), meta("d", 50)], [meta("c", 150, true)]).map((m) => m.id)).toEqual(["d"]);
    // 3. a song deleted here stays deleted, even though the account still has an older live copy
    expect(mergeSongLists([meta("e", 500, true)], [meta("e", 400)])).toEqual([]);
    // and a change made after a delete elsewhere brings the song back (the newer one wins)
    expect(mergeSongLists([meta("f", 900)], [meta("f", 800, true)]).map((m) => m.id)).toEqual(["f"]);
    // on a tie, the delete wins
    expect(mergeSongLists([meta("g", 700)], [meta("g", 700, true)])).toEqual([]);
  });

  it("plans a sync: what to fetch, send, remove here and delete in the account", () => {
    const { syncPlan } = SS().cloud;
    const plan = syncPlan(
      [meta("newer-there", 1), meta("newer-here", 9), meta("gone-there", 1), meta("deleted-here", 9, true), meta("only-here", 5), meta("old-tomb", 3, true), meta("same", 4)],
      [meta("newer-there", 2), meta("newer-here", 8), meta("gone-there", 2, true), meta("deleted-here", 8), meta("only-there", 6), meta("same", 4)],
    );
    expect(plan.download.sort()).toEqual(["newer-there", "only-there"]);
    expect(plan.upload.sort()).toEqual(["newer-here", "only-here"]);
    expect(plan.removeLocal.sort()).toEqual(["gone-there", "old-tomb"]);
    expect(plan.deleteRemote).toEqual(["deleted-here"]);
    // the open song and another grown-up's songs are left alone
    const skip = syncPlan([meta("open", 1), meta("theirs", 9)], [meta("open", 2)], { skip: (id) => id === "open" || id === "theirs" });
    expect(skip).toEqual({ download: [], upload: [], removeLocal: [], deleteRemote: [] });
  });

  it("keeps songs in the same database and store, falling back to memory when the browser blocks it", async () => {
    const C = SS().cloud;
    expect(C.DB_NAME).toBe("ccs-sound-space");
    expect(C.DB_STORE).toBe("songs");
    const st = await C.openStore();          // Node: no IndexedDB, so the memory store, and it says so
    expect(st.ok).toBe(false);
    await st.put({ id: "s1", title: "One", updatedMs: 1 });
    await st.put({ id: "s2", title: "Two", updatedMs: 2 });
    expect((await st.get("s1")).title).toBe("One");
    expect((await st.list()).map((r) => r.id).sort()).toEqual(["s1", "s2"]);
    await st.remove("s1");
    expect(await st.get("s1")).toBe(null);
    const blocked = await C.openStore({ open() { throw new Error("SecurityError"); } });
    expect(blocked.ok).toBe(false);
    expect(await blocked.list()).toEqual([]);
  });

  it("finds the site only when it offers Sound Space's own bridge", () => {
    const C = SS().cloud;
    const me = {};
    me.parent = me;
    expect(C.host(me)).toBe(null);                                                  // opened on its own
    const site = { soundCloudCall() {}, artCloudSignedIn() { return true; } };
    expect(C.host({ parent: site })).toBe(site);
    expect(C.host({ parent: { artCloudCall() {}, artCloudSignedIn() {} } })).toBe(null); // Art Space's bridge only
    const crossOrigin = { get parent() { throw new Error("blocked"); } };
    expect(C.host(crossOrigin)).toBe(null);
  });

  it("autosaves 1.5 seconds after the last change, and says where the song is saved", () => {
    const C = SS().cloud;
    expect(C.AUTOSAVE_MS).toBe(1500);
    expect(C.STATUS.DEVICE).toBe("Saved on this device");
    expect(C.STATUS.ACCOUNT).toBe("Saved to your account");
    expect(C.putStatus({ ok: true, updated: 5 })).toEqual({ text: "Saved to your account", bad: false });
    for (const r of [null, { ok: false, error: "network" }, { ok: false, error: "full" }, { ok: false, error: "too_big" }, { ok: false, error: "storage_full" }, { ok: false, error: "slow_down" }, { ok: true, stale: true }]) {
      expect(C.putStatus(r).text, JSON.stringify(r)).toMatch(/^Saved on this device/);
    }
    expect(C.putStatus({ ok: false, error: "full" }).bad).toBe(true);
    // an account that is full says so in maroon (full: true); other errors stay plain red
    expect(C.putStatus({ ok: false, error: "full" }).full).toBe(true);
    expect(C.putStatus({ ok: false, error: "storage_full" })).toMatchObject({ bad: true, full: true });
    expect(C.putStatus({ ok: false, error: "too_big" })).toEqual({ text: "Saved on this device. It’s too big for your account.", bad: true });
    // what goes to the account: the song and a small picture, never who owns it here or a delete marker
    const sent = C.forCloud({ id: "x", title: "T", updatedMs: 3, owner: "a@example.test", deleted: false, tracks: [] }, "data:image/svg+xml;base64,PHN2Zy8+");
    expect(sent).toEqual({ id: "x", title: "T", updatedMs: 3, tracks: [], thumb: "data:image/svg+xml;base64,PHN2Zy8+" });
    expect(C.forCloud({ id: "x", tracks: [] }, "x".repeat(70000)).thumb).toBe(undefined);   // too big to send
  });

  describe("syncing with the account", () => {
    async function setup() {
      const S = SS(), M = S.model, C = S.cloud;
      const store = await C.openStore();
      const acct = fakeAccount();
      const accept = (p) => { const v = M.validateSong(p, new Set()); return v.ok ? v.song : null; };
      const sync = (opts) => C.syncSongs(Object.assign({ store, call: acct.call, accept }, opts));
      return { M, C, store, acct, sync };
    }

    it("faster loading: says which songs are coming, brings them down four at a time, and reports each as it lands (owner, 2026-11-28)", async () => {
      const { M, acct, sync } = await setup();
      for (let i = 0; i < 9; i++) acct.rows.set("song-" + i, { id: "song-" + i, title: "Song " + i, data: song(M, "song-" + i, 100 + i), thumb: "", updated: 100 + i, deleted: false });
      let busy = 0, most = 0;
      acct.hook = async (action) => { if (action !== "get") return; busy++; most = Math.max(most, busy); await new Promise((r) => setTimeout(r, 5)); busy--; };
      const planned = [], landed = [];
      const r = await sync({ onPlan: (items) => planned.push(...items.map((it) => it.id)), onItem: (id, ok) => landed.push([id, ok]) });
      expect(r.ok).toBe(true);
      expect(planned.sort()).toEqual(Array.from({ length: 9 }, (_, i) => "song-" + i).sort());
      expect(landed).toHaveLength(9);
      expect(landed.every(([, ok]) => ok)).toBe(true);
      expect(most).toBe(4);
    });

    it("a song that can't be read still reports, so its loading card goes away", async () => {
      const { M, acct, sync } = await setup();
      acct.rows.set("bad", { id: "bad", title: "Bad", data: { nope: true }, thumb: "", updated: 50, deleted: false });
      const landed = [];
      await sync({ onItem: (id, ok) => landed.push([id, ok]) });
      expect(landed).toEqual([["bad", false]]);
    });

    it("sends songs made here, and a song saved here is then in the account", async () => {
      const { M, store, acct, sync } = await setup();
      await store.put(song(M, "song-one", 1000, "Here first"));
      const r = await sync();
      expect(r.ok).toBe(true);
      expect(r.email).toBe("grownup@example.test");
      expect(acct.rows.get("song-one").title).toBe("Here first");
      expect(acct.rows.get("song-one").data.owner).toBe(undefined);
      expect(r.inAccount.get("song-one")).toBe(1000);
      expect((await store.get("song-one")).owner).toBe("grownup@example.test");
    });

    it("songs from the account come in with or without Reverb and Sustain, and older ones have them off", async () => {
      const { M, store, acct, sync } = await setup();
      const old = song(M, "before-fx", 1000, "Older song");
      M.addTrack(old, "piano");
      delete old.tracks[0].reverb; delete old.tracks[0].sustain;
      const fx = song(M, "with-fx", 1000, "Newer song");
      Object.assign(M.addTrack(fx, "piano"), { reverb: 2, sustain: true });
      await acct.call("put", { project: old });
      await acct.call("put", { project: fx });
      const r = await sync();
      expect(r.ok).toBe(true);
      expect((await store.get("before-fx")).tracks[0]).toMatchObject({ reverb: 0, sustain: false });
      expect((await store.get("with-fx")).tracks[0]).toMatchObject({ reverb: 2, sustain: true });
      expect(page).toMatch(/accept: p => \{ const v = M\.validateSong\(p, CATALOG_IDS\); return v\.ok \? v\.song : null; \}/);
    });

    it("a newer copy in the account replaces the one here", async () => {
      const { M, store, acct, sync } = await setup();
      await store.put(song(M, "song-two", 1000, "Old title"));
      await acct.call("put", { project: song(M, "song-two", 2000, "New title") });
      const r = await sync();
      expect(r.changed).toBe(true);
      const here = await store.get("song-two");
      expect(here.title).toBe("New title");
      expect(here.updatedMs).toBe(2000);
      expect(acct.calls.filter((c) => c.action === "put")).toHaveLength(1);   // nothing sent back up
    });

    it("a song deleted here is deleted in the account and stays deleted", async () => {
      const { M, C, store, acct, sync } = await setup();
      await store.put(song(M, "song-three", 1000));
      await sync();
      expect(acct.rows.get("song-three").deleted).toBe(false);
      await store.put(C.tombstone("song-three", 5000));
      expect(await store.get("song-three")).toMatchObject({ deleted: true });
      await sync();
      expect(acct.rows.get("song-three").deleted).toBe(true);
      expect(await store.get("song-three")).toBe(null);       // the marker is cleared once the account has it
      await sync();
      expect(await store.get("song-three")).toBe(null);       // and it never comes back
      expect(acct.rows.get("song-three").deleted).toBe(true);
    });

    it("a song deleted in another browser goes from here", async () => {
      const { M, store, acct, sync } = await setup();
      await store.put(song(M, "song-four", 1000));
      await sync();
      await acct.call("delete", { id: "song-four" });
      const r = await sync();
      expect(r.changed).toBe(true);
      expect(await store.get("song-four")).toBe(null);
    });

    it("leaves the open song, another grown-up's songs, and copies it can't read alone", async () => {
      const { M, store, acct, sync } = await setup();
      await store.put(song(M, "open-one", 1000, "Open"));
      await store.put(Object.assign(song(M, "theirs", 1000), { owner: "someone-else@example.test" }));
      await acct.call("put", { project: song(M, "open-one", 2000, "Changed elsewhere") });
      acct.rows.set("broken", { id: "broken", title: "x", data: { id: "broken", nope: true }, updated: 10, deleted: false });
      await sync({ isOpen: (id) => id === "open-one" });
      expect((await store.get("open-one")).title).toBe("Open");
      expect(acct.rows.has("theirs")).toBe(false);
      expect(await store.get("broken")).toBe(null);
    });

    it("does nothing when the account can't be reached", async () => {
      const { M, store, acct, sync } = await setup();
      await store.put(song(M, "song-five", 1000));
      acct.down = true;
      const r = await sync();
      expect(r.ok).toBe(false);
      expect(await store.get("song-five")).toMatchObject({ id: "song-five" });
    });
  });
});

describe("fix round 1: deletes during a sync, the save rate, and whose songs go where", () => {
  async function setup(email) {
    const S = SS(), M = S.model, C = S.cloud;
    const store = await C.openStore();
    const acct = fakeAccount(email);
    const accept = (p) => { const v = M.validateSong(p, new Set()); return v.ok ? v.song : null; };
    const sync = (opts) => C.syncSongs(Object.assign({ store, call: acct.call, accept }, opts));
    return { M, C, store, acct, sync };
  }
  /** The grown-up deletes a song on Home, the way the page does it (once, while the given call is on its way). */
  function deleteDuring(C, store, acct, action, id, syncBusy) {
    let done = false;
    acct.hook = async (a) => {
      if (done || a !== action) return;
      done = true;
      await C.deleteSong({ store, id, call: acct.call, syncBusy: () => syncBusy });
    };
  }

  for (const busy of [true, false]) {
    it(`a song deleted while a sync is uploading stays deleted (marker ${busy ? "kept for the next sync" : "cleared at once"})`, async () => {
      const { M, C, store, acct, sync } = await setup();
      await store.put(song(M, "song-a", 1000, "Sent first"));
      await store.put(song(M, "song-b", 1000, "Deleted mid-sync"));
      deleteDuring(C, store, acct, "put", "song-b", busy);
      await sync();
      acct.hook = null;
      expect(acct.rows.has("song-b")).toBe(false);                          // never sent to the account
      const here = await store.get("song-b");
      expect(here === null || here.deleted === true).toBe(true);            // and not written back here
      expect((await store.list()).filter((r) => !r.deleted).map((r) => r.id)).toEqual(["song-a"]);
      await sync();
      expect(await store.get("song-b")).toBe(null);                         // the next sync clears any marker
      expect(acct.rows.has("song-b")).toBe(false);
    });
  }

  it("a song deleted while its newer copy downloads stays deleted", async () => {
    const { M, C, store, acct, sync } = await setup();
    await store.put(song(M, "song-x", 1000, "Here"));
    await acct.call("put", { project: song(M, "song-x", 2000, "There") });
    // the account has already answered with the song when the grown-up deletes it here
    let done = false;
    const call = async (a, x) => {
      const r = await acct.call(a, x);
      if (a === "get" && !done) { done = true; await C.deleteSong({ store, id: "song-x", call: acct.call, syncBusy: () => false }); }
      return r;
    };
    await sync({ call });
    expect(await store.get("song-x")).toBe(null);
    expect(acct.rows.get("song-x").deleted).toBe(true);
  });

  it("a newer save made during a sync is not overwritten by the sync's older copy", async () => {
    const { M, store, acct, sync } = await setup();
    await store.put(song(M, "song-a", 1000));
    await store.put(song(M, "song-b", 1000, "Old"));
    let done = false;
    acct.hook = async (a) => { if (a === "put" && !done){ done = true; await store.put(song(M, "song-b", 5000, "Newer")); } };
    await sync();
    acct.hook = null;
    const b = await store.get("song-b");
    expect(b).toMatchObject({ title: "Newer", updatedMs: 5000 });
    expect(b.owner).toBe(undefined);   // the sync didn't claim a copy it didn't send
  });

  it("with nobody signed in, a delete removes the song outright, unless an account has it", async () => {
    const { M, C, store } = await setup();
    await store.put(song(M, "local-only", 1000));
    await store.put(Object.assign(song(M, "in-account", 1000), { owner: "grownup@example.test" }));
    await C.deleteSong({ store, id: "local-only", call: null });
    expect(await store.list().then((l) => l.map((r) => r.id))).not.toContain("local-only");   // no marker left
    await C.deleteSong({ store, id: "in-account", call: null });
    // its account still has it, so a marker waits for that account's next sync (then is cleared)
    expect(await store.get("in-account")).toMatchObject({ deleted: true, owner: "grownup@example.test" });
  });

  it("signed in, a delete reaches the account and leaves nothing behind (or a marker when the account can't be reached)", async () => {
    const { M, C, store, acct } = await setup();
    await acct.call("put", { project: song(M, "song-a", 1000) });
    await store.put(song(M, "song-a", 1000));
    await C.deleteSong({ store, id: "song-a", call: acct.call });
    expect(acct.rows.get("song-a").deleted).toBe(true);
    expect(await store.get("song-a")).toBe(null);
    await store.put(song(M, "song-b", 1000));
    acct.down = true;
    await C.deleteSong({ store, id: "song-b", call: acct.call });
    expect(await store.get("song-b")).toMatchObject({ deleted: true });
  });

  it("a song that belongs to an account only goes to that account, and not while the account is unknown", async () => {
    const { M, C, store, acct, sync } = await setup("");
    expect(C.mine("", "")).toBe(true);                       // made here, never in an account: goes to whoever signs in
    expect(C.mine("", "b@example.test")).toBe(true);
    expect(C.mine("a@example.test", "")).toBe(false);        // the account isn't known yet
    expect(C.mine("a@example.test", "b@example.test")).toBe(false);
    expect(C.mine("a@example.test", "a@example.test")).toBe(true);
    await store.put(Object.assign(song(M, "theirs", 1000), { owner: "a@example.test" }));
    await store.put(song(M, "fresh", 1000));
    await sync();                                             // the account answered without saying whose it is
    expect(acct.rows.has("theirs")).toBe(false);
    expect(acct.rows.has("fresh")).toBe(true);
  });

  it("saves to the account at most every 10 seconds, and a slow down holds every save until it ends", () => {
    const C = SS().cloud;
    expect(C.PUSH_GAP_MS).toBe(10000);
    expect(3600000 / C.PUSH_GAP_MS).toBeLessThanOrEqual(600 * 0.6);   // leaves room under the server's 600 an hour
    let t = 50_000;
    const gate = C.createPushGate({ now: () => t });
    expect(gate.delay(false)).toBe(0);
    gate.sent();
    t += 1000;
    expect(gate.delay(false)).toBe(9000);     // a change waits for the gap
    expect(gate.delay(true)).toBe(0);         // leaving the song may send at once
    gate.result({ ok: false, error: "slow_down" });
    expect(gate.delay(true)).toBe(C.RETRY_MS);   // but not during a slow down: nothing goes before it ends
    expect(gate.delay(false)).toBe(C.RETRY_MS);
    gate.result({ ok: true });                   // nothing shortens it
    t += C.RETRY_MS - 1;
    expect(gate.delay(true)).toBe(1);
    t += 1;
    expect(gate.delay(true)).toBe(0);
  });

  it("a sync's uploads count against the same saves, and stop at a slow down", async () => {
    const { M, C, store, acct, sync } = await setup();
    let t = 1_000_000;
    const gate = C.createPushGate({ now: () => t });
    for (const id of ["song-1", "song-2", "song-3"]) await store.put(song(M, id, 1000));
    acct.slow = true;
    await sync({ gate });
    expect(acct.calls.filter((c) => c.action === "put")).toHaveLength(1);   // the first slow down stops the rest
    expect(gate.delay(true)).toBe(C.RETRY_MS);
    acct.slow = false;
    await sync({ gate });
    expect(acct.calls.filter((c) => c.action === "put")).toHaveLength(1);   // still held: nothing sent
    t += C.RETRY_MS;
    await sync({ gate });
    expect(acct.rows.size).toBe(3);
    expect(gate.delay(false)).toBe(C.PUSH_GAP_MS);                          // and the open song's next save waits the gap
  });

  it("the page uses the gate, the delete and the account check from cloud.js", () => {
    expect(page).toContain("const pushGate = C.createPushGate();");
    expect(page).toMatch(/pushTimer = setTimeout\(pushNow, pushGate\.delay\(false\)\)/);
    expect(page).toMatch(/const wait = pushGate\.delay\(true\);/);
    expect(page).toContain("pushGate.result(r);");
    expect(page).not.toContain("C.RETRY_MS");                 // the gate holds slow downs, not a timer of its own
    expect(page).toContain("const mineToPush = () => C.mine(songOwner, cloud.email);");
    expect(page).toMatch(/gate: pushGate/);
    expect(page).toMatch(/C\.deleteSong\(\{ store: st, id, call, syncBusy: \(\) => !!syncing \}\)/);
    expect(page).toMatch(/const call = !cloud\.on\(\) \? null\s+: leaving \? \(a, x\) => \{ cloud\.call\(a, Object\.assign\(\{\}, x, \{ keepalive: true \}\)\); return \{ ok: false \}; \}\s+: \(a, x\) => cloud\.call\(a, x\);/);   // the page closing (Undo, 2026-12-31): the marker stays for the next sync
    // the account is known from the moment the sign-in is checked, and forgotten when it ends or changes
    expect(page).toMatch(/r = await w\.soundCloudCall\("list"\);[^]*?cloud\.setEmail\(r && r\.ok \? r\.email : ""\);/);
    const lost = page.slice(page.indexOf("function cloudLost("), page.indexOf("\n}", page.indexOf("function cloudLost(")));
    expect(lost).toContain('cloud.setEmail("");');
    const check = page.slice(page.indexOf("async function checkCode("), page.indexOf("\n}", page.indexOf("async function checkCode(")));
    expect(check).toContain('cloud.setEmail("");');
  });
});

describe("Sound Space page uses cloud.js", () => {
  it("loads the module and keeps every song in the module's store", () => {
    expect(page).toContain('<script src="sound-space/cloud.js"></script>');
    expect(page).toMatch(/C\.openStore\(\)/);
    expect(page).not.toContain("indexedDB.open(");
    // autosave waits for the module's 1.5 seconds
    expect(page).toMatch(/saveTimer = setTimeout\(saveNow, C\.AUTOSAVE_MS\)/);
  });

  it("only talks to the account through Sound Space's own bridge, and says so only when it worked", () => {
    expect(page).toMatch(/host\(\)\{ return C\.host\(window\); \}/);
    expect(page).toContain('w.soundCloudCall(action, extra)');
    expect(page).not.toMatch(/artCloudCall\(/);
    // "Saved to your account" only ever comes from a put the account accepted, or a sync that found it there
    const claims = page.split("C.STATUS.ACCOUNT").length - 1;
    expect(claims).toBe(1);
    expect(page).toMatch(/accountHas\.get\(song\.id\) === song\.updatedMs\) setStatus\(C\.STATUS\.ACCOUNT, false\)/);
    expect(page).not.toContain('"Saved to your account"');
  });
});

describe("the site bridges Sound Space to its own function and counter, and keeps Art Space's counts separate", () => {
  it("has soundCloudCall, soundCount and the app parameter on artSignInCode", () => {
    expect(site).toContain('functions.invoke("sound-cloud"');
    expect(site).toContain('rpc("sound_space_count"');
    expect(site).toMatch(/async function artSignInCode\(email, code, app = "art"\)\{/);
    const fn = site.slice(site.indexOf("async function artSignInCode("), site.indexOf("\n}\n", site.indexOf("async function artSignInCode(")));
    expect(fn).toMatch(/if \(app === "sound"\) soundCount\("signed_in"\); else artCount\("signed_in"\);/);
    // the sound bridge carries the same sign-in as Art Space's, and forgets it the same way
    const call = site.slice(site.indexOf("async function soundCloudCall("), site.indexOf("\n}\n", site.indexOf("async function soundCloudCall(")));
    expect(call).toContain("const session = portalSavedSession();");
    expect(call).toContain('if (res.data.error === "no_session" && portalSavedSession() === session) artCloudForget();');
    const count = site.slice(site.indexOf("function soundCount("), site.indexOf("\n}\n", site.indexOf("function soundCount(")));
    expect(count).toContain("if (portalIsAdmin()) return;");
    // Art Space's own bridge and counter are unchanged
    expect(site).toContain('sb.functions.invoke("art-cloud", { body: Object.assign({}, extra || {}, { action: action, session: session }) });');
    expect(site).toContain('try { sb.rpc("art_studio_count", { ev: ev }).then(() => {}, () => {}); } catch(_e){ /* a lost count never matters */ }');
  });
});

/** The source of one top-level function in the page, from "function name(" to its closing brace. */
function pageFn(name) {
  const m = new RegExp("\\n(?:async )?function " + name + "\\(").exec(page);
  if (!m) throw new Error("no function " + name);
  const open = page.indexOf("{", page.indexOf(")", m.index));
  let depth = 0;
  for (let j = open; j < page.length; j++) {
    const c = page[j];
    if (c === '"' || c === "'" || c === "`") { for (j++; j < page.length && page[j] !== c; j++) if (page[j] === "\\") j++; continue; }
    if (c === "/" && page[j + 1] === "*") { j = page.indexOf("*/", j) + 1; continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return page.slice(m.index + 1, j + 1);
  }
  throw new Error("unclosed " + name);
}

describe("undo and redo after the song went to the account (the page's own commit, undo and redo)", () => {
  /** The page's real commit, replaceSong, undo and redo, on a stub screen, with a clock the test moves. Every save
      (queueSave) goes to this browser's store; push() sends the song as it is now to the account, like the page's
      autosave does after its 10-second gap. */
  async function editor() {
    const S = SS(), M = S.model, C = S.cloud;
    const store = await C.openStore();
    const acct = fakeAccount();
    const accept = (p) => { const v = M.validateSong(p, new Set(["piano"])); return v.ok ? v.song : null; };
    const clock = { now: 1_000 };
    const saves = [];
    const body = "let song = null, hist = null, stash = {}, sel = null, openTrack = null, player = null, voices = null, lesson = null;\n"
      + "const trackById = id => song && song.tracks.find(t => t.id === id) || null;\n"
      + "const busy = () => false; const renderAll = () => {}, renderUndo = () => {}, sheetChanged = () => {}, ensureLoaded = () => {};\n"
      + "const queueSave = () => saves.push(JSON.parse(JSON.stringify(song)));\n"
      + ["nextStamp", "commit", "replaceSong", "undo", "redo"].map(pageFn).join("\n")
      + "\nreturn { commit, undo, redo, open(s){ song = s; hist = M.createHistory(100); hist.push(song); }, get song(){ return song; } };";
    const ed = new Function("M", "Date", "saves", body)(M, { now: () => clock.now }, saves);
    const saveHere = async () => { await store.put(Object.assign({}, saves[saves.length - 1], { owner: "grownup@example.test" })); };
    const push = async () => acct.call("put", { project: C.forCloud(await store.get(ed.song.id)) });
    const sync = () => C.syncSongs({ store, call: acct.call, accept });
    return { M, C, store, acct, ed, clock, saveHere, push, sync };
  }

  it("an undo made after the change reached the account wins: it is sent, and Home's sync keeps it", async () => {
    const { M, store, acct, ed, clock, saveHere, push, sync } = await editor();
    const s = Object.assign(M.newSong({ title: "Undo me" }), { id: "undo-song", updatedMs: 1_000 });
    ed.open(s);
    ed.commit(); await saveHere(); await push();                 // the song as it opened, in the account
    clock.now = 20_000;
    M.addTrack(ed.song, "piano"); ed.commit(); await saveHere();
    expect((await push()).stale).toBe(undefined);                 // the new track reached the account (T2)
    expect(acct.rows.get("undo-song").data.tracks).toHaveLength(1);
    clock.now = 40_000;
    ed.undo(); await saveHere();                                  // the kid presses Undo
    expect(ed.song.tracks).toHaveLength(0);
    expect(ed.song.updatedMs).toBe(40_000);                       // the undone song is the newest copy now
    const sent = await push();
    expect(sent.stale).toBe(undefined);                           // the account takes it, it doesn't say "newer copy"
    expect(acct.rows.get("undo-song").data.tracks).toHaveLength(0);
    await sync();                                                 // back to Home
    expect((await store.get("undo-song")).tracks).toHaveLength(0); // the undone track stays gone
    expect(acct.rows.get("undo-song").updated).toBe(40_000);
  });

  it("an undo that never reached the account is sent by the sync on Home, and redo wins the same way", async () => {
    const { M, store, acct, ed, clock, saveHere, push, sync } = await editor();
    ed.open(Object.assign(M.newSong({ title: "Redo me" }), { id: "redo-song", updatedMs: 1_000 }));
    clock.now = 5_000;
    M.addTrack(ed.song, "piano"); ed.commit(); await saveHere(); await push();
    clock.now = 9_000;
    ed.undo(); await saveHere();                                  // the 10-second gap: no push before Home
    let plan = (await sync());
    expect(plan.ok).toBe(true);
    expect(acct.rows.get("redo-song").data.tracks).toHaveLength(0); // the sync sent the undo up, it didn't bring T2 back
    expect((await store.get("redo-song")).tracks).toHaveLength(0);
    clock.now = 12_000;
    ed.redo(); await saveHere();
    expect(ed.song.tracks).toHaveLength(1);
    expect(ed.song.updatedMs).toBe(12_000);
    await sync();
    expect(acct.rows.get("redo-song").data.tracks).toHaveLength(1);
    expect((await store.get("redo-song")).tracks).toHaveLength(1);
  });

  it("a restored copy is never older than the copy it replaces, even when the clock is behind", async () => {
    const { M, ed, clock } = await editor();
    ed.open(Object.assign(M.newSong(), { id: "clock-song", updatedMs: 1_000 }));
    clock.now = 50_000; M.addTrack(ed.song, "piano"); ed.commit();
    clock.now = 30_000;                                           // the computer's clock went back
    ed.undo();
    expect(ed.song.updatedMs).toBe(50_001);
    ed.commit();
    expect(ed.song.updatedMs).toBe(50_002);                       // and so is a change made after it
  });
});

describe("song locks in the app (owner, 2026-11-16)", () => {
  const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  it("keeps one lock id per browser tab, the same after a reload", () => {
    const { cloud: C } = SS();
    const st = memStorage();
    const a = C.lockHolder(st), b = C.lockHolder(st);
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(b).toBe(a);
    expect(C.lockHolder(memStorage())).not.toBe(a);
    expect(C.lockHolder(null)).toMatch(/^[A-Za-z0-9_-]{8,64}$/);   // no storage: still a lock id for this page
  });
  it("says plainly that the song is open somewhere else", () => {
    const { cloud: C } = SS();
    const m = C.lockedMessage("Moon Groove");
    expect(m.title).toBe("This song is open on another device");
    expect(m.text).toContain("“Moon Groove” is open right now on another device or browser tab.");
    expect(m.text).toContain("unlocks by itself in about a minute");
    expect(C.LOCK_RENEW_MS).toBe(25000);
  });
  /** a lock helper with a fake server, timers run by hand */
  function rig(answers) {
    const { cloud: C } = SS();
    const calls = [], timers = [], lost = [];
    const call = async (action, extra) => { calls.push({ action, ...extra }); const a = answers[action]; return typeof a === "function" ? a(extra) : a; };
    const lock = C.createSongLock({ call, holder: "tab-one-12345678", every: (fn, ms) => { timers.push({ fn, ms, on: true }); return timers.length; }, stop: (n) => { if (timers[n - 1]) timers[n - 1].on = false; }, onLost: (id) => lost.push(id) });
    return { lock, calls, timers, lost };
  }
  it("takes the lock before a song opens, renews it every 25 seconds and lets go when the song closes", async () => {
    const { lock, calls, timers } = rig({ lock: { ok: true }, unlock: { ok: true } });
    expect(await lock.take("song-a")).toBe("ok");
    expect(lock.current).toBe("song-a");
    expect(calls[0]).toEqual({ action: "lock", id: "song-a", holder: "tab-one-12345678" });
    expect(timers[0].ms).toBe(25000);
    await timers[0].fn();
    expect(calls.filter((c) => c.action === "lock")).toHaveLength(2);
    await lock.release();
    expect(calls.at(-1)).toEqual({ action: "unlock", id: "song-a", holder: "tab-one-12345678" });
    expect(timers[0].on).toBe(false);
    expect(lock.current).toBe(null);
  });
  it("answers locked when another tab has the song, and holds nothing", async () => {
    const { lock, timers } = rig({ lock: { ok: false, error: "locked" } });
    expect(await lock.take("song-b")).toBe("locked");
    expect(lock.current).toBe(null);
    expect(timers).toHaveLength(0);
  });
  it("never keeps anyone out of their own song when the account can't answer", async () => {
    for (const r of [{ ok: false, error: "network" }, { ok: false, error: "no_session" }, null]) {
      const { lock } = rig({ lock: r });
      expect(await lock.take("song-c")).toBe("ok");
    }
  });
  it("tells the app when another tab took the song after this one's lock ran out", async () => {
    let n = 0;
    const { lock, timers, lost } = rig({ lock: () => (++n === 1 ? { ok: true } : { ok: false, error: "locked" }), unlock: { ok: true } });
    await lock.take("song-d");
    await timers[0].fn();
    expect(lost).toEqual(["song-d"]);
    expect(lock.current).toBe(null);
    expect(timers[0].on).toBe(false);
  });
  it("lets go of a song when the page closes, in a way that still reaches the account", async () => {
    const { lock, calls } = rig({ lock: { ok: true }, unlock: { ok: true } });
    await lock.take("song-e");
    lock.release({ keepalive: true });
    expect(calls.at(-1)).toEqual({ action: "unlock", id: "song-e", holder: "tab-one-12345678", keepalive: true });
  });
});

describe("the app and the site use the song lock (owner, 2026-11-16)", () => {
  it("locks a song from Recent before opening it, and shows the message when it's open elsewhere", () => {
    const fn = page.split("async function openStored(id){")[1].split("\n}\n")[0];
    expect(fn).toContain("await songLock.take(id)");
    expect(fn).toContain("C.lockedMessage(");
    expect(fn).toContain('"Try again"');
  });
  it("locks any song it opens, lets go on Home, and on leaving the page", () => {
    expect(page).toContain("songLock.release()");
    expect(page).toMatch(/addEventListener\("pagehide"[^\n]*songLock\.release\(\{ keepalive: true \}\)/);
    expect(page.split("async function showHome(){")[1].split("\n}\n")[0]).toContain("songLock.release()");
  });
  it("the site's bridge can send a last unlock as the page closes", () => {
    const fn = site.split("async function soundCloudCall(action, extra){")[1].split("\n}\n")[0];
    expect(fn).toContain("keepalive: true");
    expect(fn).toContain("/functions/v1/sound-cloud");
  });
});

describe("Home shows songs open somewhere else as locked (owner, 2026-11-18)", () => {
  it("asks the account which songs are open in another tab, and never locks a card because of a lost connection", async () => {
    const { cloud: C } = SS();
    const calls = [];
    const ids = await C.lockedElsewhere(async (a, x) => { calls.push({ a, ...x }); return { ok: true, ids: ["s1", 7, "s2"] }; }, "tab-one-12345678");
    expect(calls).toEqual([{ a: "locks", holder: "tab-one-12345678" }]);
    expect([...ids]).toEqual(["s1", "s2"]);
    expect((await C.lockedElsewhere(async () => { throw new Error("offline"); }, "tab-one-12345678")).size).toBe(0);
    expect((await C.lockedElsewhere(async () => ({ ok: false, error: "network" }), "tab-one-12345678")).size).toBe(0);
  });
  it("greys the card and puts a lock where the trash can was", () => {
    const fn = page.split("function songCardFoot(s, locked){")[1].split("\n}\n")[0];
    expect(fn).toContain('<span class="art__lock" role="img"');
    expect(fn).toContain('<i data-lucide="lock"></i>');
    expect(fn).toContain('data-del="');
    expect(page).toMatch(/\.art--locked \.art__open > \*\{[^}]*grayscale/);
    expect(page).toContain('el.classList.toggle("art--locked", locked);');
  });
  it("checks again while Home is showing, and the locked song still says why when it's picked", () => {
    expect(page).toContain("const ids = cloud.on() && songLock ? await C.lockedElsewhere((a, x) => cloud.call(a, x), songLock.holder) : new Set();");
    expect(page).toMatch(/setInterval\(\(\) => \{ if \(\$\("#editor"\)\.hidden && !document\.hidden\) paintLocks\(\); \}, 20000\);/);
    expect(page.split("async function openStored(id){")[1].split("\n}\n")[0]).toContain("C.lockedMessage(");
  });
});

// The kiosk Edge Function (owner, 2026-12-17; spec docs/superpowers/specs/2026-12-17-game-kiosk-design.md): hello,
// event (plays and QR scans), email (a tablet patron's "Email me these games" / "Send me this game") and share (an
// admin emails a restaurant's developer the embed code). The real function code runs against a small in-memory
// database; fetch is replaced, so nothing is sent anywhere and only made-up addresses on example.test are used.
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";

const db = { tables: {}, rate: {}, admin: false };
const clone = (v) => JSON.parse(JSON.stringify(v));
const field = (row, col) => {
  const m = /^data->>(\w+)$/.exec(col);
  return m ? (row.data || {})[m[1]] : row[col];
};
class Q {
  constructor(t){ this.t = t; this.f = []; this.op = "select"; this.one = false; }
  select(){ return this; }
  eq(c, v){ this.f.push((r) => String(field(r, c)) === String(v)); return this; }
  gte(c, v){ this.f.push((r) => String(field(r, c)) >= String(v)); return this; }
  is(c, v){ this.f.push((r) => (field(r, c) ?? null) === v); return this; }
  limit(){ return this; }
  order(){ return this; }
  maybeSingle(){ this.one = true; return this; }
  insert(p){ this.op = "insert"; this.p = p; return this; }
  update(p){ this.op = "update"; this.p = p; return this; }
  then(ok, bad){ return Promise.resolve(this.run()).then(ok, bad); }
  run(){
    const rows = (db.tables[this.t] = db.tables[this.t] || []);
    if (this.op === "insert"){ for (const r of [].concat(this.p)) rows.push(this.t === "kiosk_email_sends" ? Object.assign({ at: new Date().toISOString() }, clone(r)) : clone(r));   /* the table's default now() */ return { data: null, error: null }; }
    const hit = rows.filter((r) => this.f.every((f) => f(r)));
    if (this.op === "update"){ for (const r of hit) Object.assign(r, clone(this.p)); return { data: null, error: null }; }
    return this.one ? { data: hit[0] ? clone(hit[0]) : null, error: null } : { data: hit.map(clone), error: null };
  }
}
vi.mock("jsr:@supabase/supabase-js@2", () => ({
  createClient: () => ({
    from: (t) => new Q(t),
    rpc: async (name, a) => {
      if (name === "is_active_admin") return { data: db.admin, error: null };
      if (name === "rate_take"){
        const k = a.p_bucket + "|" + a.p_key;
        db.rate[k] = (db.rate[k] || 0) + 1;
        return { data: db.rate[k] <= a.p_max, error: null };
      }
      return { data: null, error: null };
    },
    auth: { getUser: async () => db.admin ? { data: { user: { email: "owner@example.test" } }, error: null } : { data: null, error: { message: "no" } } },
  }),
}));

let handler, fn, turnstileOk, mails, resendFails;
const ENV = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "svc",
  RESEND_API_KEY: "re", RESEND_FROM: "Chike's Creative Space <hello@example.test>", TURNSTILE_SECRET: "ts" };
const call = async (body) => (await handler(new Request("https://fn/kiosk", { method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" } }))).json();
const ADDR = "parent@example.test";

beforeAll(async () => {
  globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
  globalThis.fetch = vi.fn(async (url, init) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: turnstileOk, action: "kiosk_email" }));
    if (String(url).includes("resend")){
      if (resendFails){ resendFails--; return new Response("{}", { status: 500 }); }
      mails.push(JSON.parse(init.body)); return new Response("{}", { status: 200 });
    }
    return new Response("{}", { status: 404 });
  });
  fn = await import("../supabase/functions/kiosk/index.ts");
});
beforeEach(() => {
  turnstileOk = true; mails = []; resendFails = 0; db.rate = {}; db.admin = false;
  db.tables = {
    kiosks: [
      { id: "kiosk-joes-diner", data: { name: "Joe's Diner", code: "joes-diner", on: true, show: "free", sharedLog: [] } },
      { id: "kiosk-closed-cafe", data: { name: "Closed Cafe", code: "closed-cafe", on: false } },
    ],
    kiosk_events: [], kiosk_email_sends: [], blocked_senders: [],
    meta: [{ id: "global", data: { brand: { postalAddress: "PO Box 1, Atlanta, GA" } } }],
    games: [
      { id: "game-maze-quest", data: { title: "Maze Quest", status: "published", interactive: true, kind: "embed", path: "games/maze-quest.html", cover: { src: "assets/games/maze.jpg" }, summary: "Find the way out." } },
      { id: "game-golden-door-dash", data: { title: "Golden Door", status: "published", interactive: true, kind: "members", cover: { src: "assets/games/golden-door-dash.jpg" }, summary: "Jump to the door." } },
      { id: "game-draft", data: { title: "Draft", status: "draft", interactive: true, kind: "embed", path: "games/x.html" } },
    ],
    stories: [
      { id: "story-question-mark", data: { title: "The Question Mark", status: "published", pages: [{}], card: { src: "assets/books/q.jpg" } } },
    ],
  };
});

describe("hello", () => {
  it("says whether a kiosk is on, and what it shows", async () => {
    expect(await call({ action: "hello", code: "joes-diner" })).toEqual({ ok: true, on: true, show: "free" });
    expect(await call({ action: "hello", code: "closed-cafe" })).toEqual({ ok: true, on: false, show: "all" });
    expect(await call({ action: "hello", code: "nobody-here" })).toEqual({ ok: true, on: false, show: "all" });
    expect(await call({ action: "hello", code: "Bad Code!" })).toEqual({ ok: true, on: false, show: "all" });
  });
});

describe("event", () => {
  it("counts a play on a kiosk that is on", async () => {
    expect(await call({ action: "event", code: "joes-diner", kind: "play", type: "game", item: "game-maze-quest" })).toEqual({ ok: true });
    expect(db.tables.kiosk_events).toEqual([{ code: "joes-diner", kind: "play", type: "game", item: "game-maze-quest" }]);
  });
  it("ignores a kiosk that is off, an unknown kind, and too many from one connection", async () => {
    expect((await call({ action: "event", code: "closed-cafe", kind: "play" })).skipped).toBe(true);
    expect((await call({ action: "event", code: "joes-diner", kind: "view" })).skipped).toBe(true);
    for (let i = 0; i < 120; i++) await call({ action: "event", code: "joes-diner", kind: "qr", item: "/play" });
    expect((await call({ action: "event", code: "joes-diner", kind: "qr", item: "/play" })).skipped).toBe(true);
    expect(db.tables.kiosk_events.length).toBe(120);
  });
});

describe("email", () => {
  const ask = (extra) => call(Object.assign({ action: "email", code: "joes-diner", what: "games", email: ADDR, turnstile: "tok" }, extra));
  it("sends the games email to the typed address and keeps only a hash of it", async () => {
    expect(await ask()).toEqual({ ok: true });
    expect(mails.length).toBe(1);
    expect(mails[0].to).toBe(ADDR);
    expect(mails[0].html).toContain("https://www.chikescreativespace.com/play");
    expect(db.tables.kiosk_events).toEqual([{ code: "joes-diner", kind: "email", type: "games", item: null }]);
    expect(db.tables.kiosk_email_sends.length).toBe(1);
    expect(db.tables.kiosk_email_sends[0].hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(db.tables.kiosk_email_sends)).not.toContain(ADDR);
    expect(JSON.stringify(db.tables.kiosk_events)).not.toContain(ADDR);
  });
  it("sends the same email to the same address only once a day, and 3 a day in all", async () => {
    await ask();
    expect(await ask()).toEqual({ ok: false, error: "limit" });
    expect((await ask({ what: "books" })).ok).toBe(true);
    expect((await ask({ what: "game", item: "game-golden-door-dash" })).ok).toBe(true);
    expect(await ask({ what: "book", item: "story-question-mark" })).toEqual({ ok: false, error: "limit" });
    expect(mails.length).toBe(3);
  });
  it("lets a grown-up try again after a missing postal address or a failed send (review finding 4)", async () => {
    db.tables.meta[0].data.brand.postalAddress = "";
    expect(await ask()).toEqual({ ok: false, error: "address" });
    db.tables.meta[0].data.brand.postalAddress = "PO Box 1, Atlanta, GA";
    resendFails = 1;
    expect(await ask()).toEqual({ ok: false, error: "send" });
    expect(await ask()).toEqual({ ok: true });
    expect(mails.length).toBe(1);
  });
  it("sends one game's page, telling a family-account game is free with an account", async () => {
    expect(await ask({ what: "game", item: "game-golden-door-dash" })).toEqual({ ok: true });
    expect(mails[0].html).toContain("https://www.chikescreativespace.com/play/game-golden-door-dash");
    expect(mails[0].html).toContain("free family account");
    expect(await ask({ what: "game", item: "game-draft" })).toEqual({ ok: false, error: "item" });
  });
  it("refuses a kiosk that is off, a bad address, a failed bot check and a missing postal address", async () => {
    expect(await ask({ code: "closed-cafe" })).toEqual({ ok: false, error: "off" });
    expect(await ask({ email: "not-an-email" })).toEqual({ ok: false, error: "email" });
    turnstileOk = false;
    expect(await ask()).toEqual({ ok: false, error: "turnstile" });
    turnstileOk = true;
    db.tables.meta[0].data.brand.postalAddress = "";
    expect(await ask()).toEqual({ ok: false, error: "address" });
    expect(mails.length).toBe(0);
  });
  it("answers a blocked address quietly and sends nothing", async () => {
    db.tables.blocked_senders.push({ id: "b1", data: { email: ADDR } });
    expect(await ask()).toEqual({ ok: true });
    expect(mails.length).toBe(0);
  });
});

describe("share", () => {
  it("never calls the business a restaurant (owner, 2026-12-17)", () => {
    const src = readFileSync(new URL("../supabase/functions/kiosk/index.ts", import.meta.url), "utf8");
    expect(src.split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n")).not.toMatch(/restaurant/i);
  });
  it("is for admins only", async () => {
    const r = await call({ action: "share", code: "joes-diner", to: "dev@example.test" });
    expect(r.ok).toBe(false);
    expect(mails.length).toBe(0);
  });
  it("emails the developer the embed code and logs who it went to", async () => {
    db.admin = true;
    const r = await call({ action: "share", code: "joes-diner", to: "dev@example.test", note: "Thanks!" });
    expect(r.ok).toBe(true);
    expect(mails[0].to).toBe("dev@example.test");
    expect(mails[0].html).toContain(fn.esc(fn.embedCode("joes-diner").iframe));
    expect(mails[0].html).toContain("Thanks!");
    expect(r.sharedLog[0]).toMatchObject({ to: "dev@example.test", by: "owner@example.test" });
    expect(db.tables.kiosks[0].data.sharedLog.length).toBe(1);
  });
});

describe("the emails and the embed code", () => {
  it("the patron email uses the site's words and never list words", () => {
    const html = fn.kioskEmailHtml("games", [{ id: "game-maze-quest", title: "Maze Quest", cover: { src: "assets/games/maze.jpg" }, free: true, kind: "game" }],
      { postalAddress: "PO Box 1, Atlanta, GA" }, "https://www.chikescreativespace.com");
    expect(html).toContain("free family account");
    expect(html).toContain("PO Box 1, Atlanta, GA");
    expect(html).toContain("We won't email you again unless you join.");
    expect(html).toContain("https://www.chikescreativespace.com/play");
    expect(html).not.toMatch(/subscriber|mailing list|donat/i);
  });
  it("builds the iframe line the developer pastes", () => {
    expect(fn.embedCode("joes-diner").iframe).toBe('<iframe src="https://www.chikescreativespace.com/kiosk/joes-diner" title="Chike\'s Creative Space" width="100%" height="100%" style="border:0" allow="fullscreen; autoplay"></iframe>');
    expect(fn.embedCode("joes-diner").link).toBe("https://www.chikescreativespace.com/kiosk/joes-diner");
    expect(fn.embedCode("joes-diner").listener).toBeUndefined();   // no Back to menu any more (owner, 2026-12-17)
    expect(fn.shareEmailHtml("joes-diner", "", { postalAddress: "x" }, "https://www.chikescreativespace.com")).not.toMatch(/Back to menu/);
    expect(fn.isKioskCode("joes-diner")).toBe(true);
    expect(fn.isKioskCode("Joes Diner")).toBe(false);
    expect(fn.isKioskCode("a".repeat(41))).toBe(false);
  });
});

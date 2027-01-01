// Float the Board on the server (built, not deployed): supabase/ar-links.sql, and kid-progress's ar_link (a child's
// 7-day link code, made with the family's session), ar_link_info (the avatar and grade for the start card, never the name, by
// code) and ar_summary (one summary per session, by code or by session). Runs the REAL function
// (supabase/functions/kid-progress/index.ts) against an in-memory database, and the real SQL in PGlite.
// All addresses are made-up ones on example.test.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { QUIZ } from "../assets/lib/floatBoard.js";

const db = vi.hoisted(() => ({ tables: {}, rate: { allow: true, calls: [] }, missingSeconds: false }));
vi.mock("jsr:@supabase/supabase-js@2", () => {
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const cmp = (x, y) => { const a = Date.parse(x), b = Date.parse(y); if (typeof x === "string" && !isNaN(a) && !isNaN(b)) return a - b; return x < y ? -1 : x > y ? 1 : 0; };
  /* primary keys the real tables have, so a second insert of the same key fails as Postgres does */
  const PK = { ar_sessions: "session_id", ar_links: "code_hash" };
  class Q {
    constructor(t) { this.t = t; this.op = "select"; this.f = []; this.one = false; this.ord = null; this.lim = null; this.rng = null; this.ret = false; }
    select(c) { if (this.op !== "select") this.ret = true; else this.cols = c; return this; }
    insert(v) { this.op = "insert"; this.v = v; return this; }
    update(v) { this.op = "update"; this.v = v; return this; }
    delete() { this.op = "delete"; return this; }
    upsert(v, o) { this.op = "upsert"; this.v = v; this.on = o.onConflict.split(","); return this; }
    eq(c, v) { this.f.push((r) => r[c] === v); return this; }
    gt(c, v) { this.f.push((r) => r[c] != null && cmp(r[c], v) > 0); return this; }
    gte(c, v) { this.f.push((r) => r[c] != null && cmp(r[c], v) >= 0); return this; }
    in(c, vs) { this.f.push((r) => vs.includes(r[c])); return this; }
    or() { return this; }
    order(c, o) { this.ord = { c, asc: !o || o.ascending !== false }; return this; }
    limit(n) { this.lim = n; return this; }
    range(from, to) { this.rng = [from, to]; return this; }
    maybeSingle() { this.one = true; return this; }
    single() { this.one = true; return this; }
    then(a, b) { return Promise.resolve(this.run()).then(a, b); }
    run() {
      if (db.missingSeconds && this.t === "child_game_answers" && ((this.cols && /seconds/.test(this.cols)) || (this.op === "insert" && this.v && "seconds" in this.v)))
        return { data: null, error: { message: "Could not find the 'seconds' column of 'child_game_answers' in the schema cache" } };
      const rows = (db.tables[this.t] = db.tables[this.t] || []);
      const hit = (r) => this.f.every((f) => f(r));
      if (this.op === "update") { const ch = rows.filter(hit); ch.forEach((r) => Object.assign(r, copy(this.v))); return { data: this.ret ? ch.map(copy) : null, error: null }; }
      if (this.op === "delete") { db.tables[this.t] = rows.filter((r) => !hit(r)); return { data: null, error: null }; }
      if (this.op === "insert") {
        const list = Array.isArray(this.v) ? this.v : [this.v];
        const pk = PK[this.t];
        for (const v of list) if (pk && rows.some((r) => r[pk] === v[pk])) return { data: null, error: { code: "23505", message: `duplicate key value violates unique constraint "${this.t}_pkey"` } };
        const added = list.map((v) => {
          const row = copy(v);
          if (this.t === "child_game_answers") { row.id = rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1; row.at = row.at || new Date().toISOString(); }
          rows.push(row); return row;
        });
        return { data: this.ret ? (this.one ? copy(added[0]) : added.map(copy)) : null, error: null };
      }
      if (this.op === "upsert") {
        const same = rows.find((r) => this.on.every((k) => r[k] === this.v[k]));
        if (same) Object.assign(same, copy(this.v)); else rows.push(copy(this.v));
        return { data: null, error: null };
      }
      let found = rows.filter(hit).map(copy);
      if (this.ord) { const { c, asc } = this.ord; found.sort((x, y) => cmp(x[c], y[c]) * (asc ? 1 : -1)); }
      if (this.rng) found = found.slice(this.rng[0], this.rng[1] + 1);
      if (this.lim !== null) found = found.slice(0, this.lim);
      if (this.one) return { data: found[0] ?? null, error: null };
      return { data: found, error: null };
    }
  }
  return {
    createClient: () => ({
      from: (t) => new Q(t),
      rpc: async (name, args) => {
        if (name === "child_days_add") {
          const rows = (db.tables.child_days = db.tables.child_days || []);
          let d = rows.find((x) => x.child_id === args.p_child && x.day === args.p_day && x.kind === args.p_kind && x.item_id === args.p_item);
          if (!d) { d = { child_id: args.p_child, day: args.p_day, kind: args.p_kind, item_id: args.p_item, done: false, answers: 0, right_count: 0 }; rows.push(d); }
          d.done = d.done || args.p_done; d.answers += args.p_answers; d.right_count += args.p_right;
          return { data: null, error: null };
        }
        db.rate.calls.push({ name, args }); return { data: name === "rate_take" ? db.rate.allow : null, error: null };
      },
    }),
  };
});

let handler;
const TOKEN_A = "a".repeat(40), TOKEN_B = "b".repeat(40);
const A_CHILD = "11111111-1111-4111-8111-111111111111", B_CHILD = "33333333-3333-4333-8333-333333333333";
async function sha(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function call(body) {
  const res = await handler(new Request("https://fn.example.test/kid-progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, ...(await res.json()) };
}
const table = (t) => db.tables[t] || [];
const linkFor = async (child = A_CHILD, session = TOKEN_A) => call({ action: "ar_link", session, child, activity: "float-the-board" });
let sid = 0;
/** A valid summary, as the page builds it (assets/lib/floatBoard.js buildSummary). */
const summary = (o = {}) => ({
  sessionId: "session-" + String(++sid).padStart(12, "0"), band: "g23", path: "card", finished: true,
  concepts: {
    power_ground: { solved: true, own: true, attempts: 2, hints: 0, seconds: 40 },
    resistor: { solved: true, own: false, attempts: 3, hints: 1, seconds: 95 },
    input_output: { solved: true, own: true, attempts: 1, hints: 0, seconds: 20 },
  },
  quiz: { qid: "quiz-g23", given: "Slows the electricity down", correct: true },
  ...o,
});

beforeAll(async () => {
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: "service" })[k] }, serve: (h) => { handler = h; } };
  await import("../supabase/functions/kid-progress/index.ts");
});
beforeEach(async () => {
  vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
  const later = "2100-01-01T00:00:00Z";
  db.tables = {
    subscribers: [
      { id: "sub-a", data: { email: "a@example.test", status: "published" } },
      { id: "sub-b", data: { email: "b@example.test", status: "published" } },
    ],
    portal_sessions: [
      { token_hash: await sha(TOKEN_A), subscriber_id: "sub-a", expires_at: later },
      { token_hash: await sha(TOKEN_B), subscriber_id: "sub-b", expires_at: later },
    ],
    children: [
      { id: A_CHILD, subscriber_id: "sub-a", name: "Kiyah", grade: 2, grade_year: 2026, created_at: "2026-09-01T00:00:00Z" },
      { id: B_CHILD, subscriber_id: "sub-b", name: "Zed", grade: 4, grade_year: 2026, created_at: "2026-09-03T00:00:00Z" },
    ],
  };
  db.rate.allow = true; db.rate.calls.length = 0; db.missingSeconds = false;
});
afterEach(() => { vi.useRealTimers(); });

describe("ar_link: a child's code, made with the family's session", () => {
  it("returns a 128-bit code that works for 7 days, kept only as its hash", async () => {
    const r = await linkFor();
    expect(r.ok).toBe(true);
    expect(r.code).toMatch(/^[0-9a-f]{32}$/);
    expect(Date.parse(r.expires) - Date.now()).toBe(7 * 86400000);
    const rows = table("ar_links");
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ code_hash: await sha(r.code), subscriber_id: "sub-a", child_id: A_CHILD, activity: "float-the-board" });
    expect(JSON.stringify(rows)).not.toContain(r.code);
  });
  it("only for the family's own child, this activity, and a session", async () => {
    expect((await linkFor(B_CHILD)).error).toBe("not_found");
    expect((await call({ action: "ar_link", session: TOKEN_A, child: A_CHILD, activity: "other" })).error).toBe("invalid");
    expect((await call({ action: "ar_link", child: A_CHILD, activity: "float-the-board" })).error).toBe("no_session");
    expect(table("ar_links").length).toBe(0);
  });
});

describe("ar_link_info: the start card's avatar and grade, never the name", () => {
  it("a good code gives today's grade and the avatar, never the nickname", async () => {
    const { code } = await linkFor();
    const r = await call({ action: "ar_link_info", code });
    expect(r).toMatchObject({ ok: true, grade: 2 });
    expect(r).toHaveProperty("avatar");
    expect(r).not.toHaveProperty("first_name");
    expect(JSON.stringify(r)).not.toContain("Kiyah");
  });
  it("an unknown or odd code gives invalid_code", async () => {
    expect((await call({ action: "ar_link_info", code: "0".repeat(32) })).error).toBe("invalid_code");
    expect((await call({ action: "ar_link_info", code: "not a code" })).error).toBe("invalid_code");
    expect((await call({ action: "ar_link_info" })).error).toBe("invalid_code");
  });
});

describe("ar_summary", () => {
  it("with an unknown code records nothing: invalid_code", async () => {
    const r = await call({ action: "ar_summary", code: "f".repeat(32), summary: summary() });
    expect(r.error).toBe("invalid_code");
    expect(table("child_game_answers").length).toBe(0);
    expect(table("ar_sessions").length).toBe(0);
  });
  it("expired and replaced codes: invalid_code", async () => {
    const first = await linkFor();
    const second = await linkFor();
    expect(table("ar_links").length).toBe(1);
    expect((await call({ action: "ar_summary", code: first.code, summary: summary() })).error).toBe("invalid_code");
    expect((await call({ action: "ar_link_info", code: first.code })).error).toBe("invalid_code");
    expect((await call({ action: "ar_summary", code: second.code, summary: summary() })).ok).toBe(true);
    vi.setSystemTime(new Date(Date.now() + 7 * 86400000 + 1000));
    expect((await call({ action: "ar_summary", code: second.code, summary: summary() })).error).toBe("invalid_code");
    expect((await call({ action: "ar_link_info", code: second.code })).error).toBe("invalid_code");
  });
  it("a valid summary writes 4 answer rows (engineering, with seconds) and marks the activity done", async () => {
    const { code } = await linkFor();
    const r = await call({ action: "ar_summary", code, summary: summary(), day: "2026-11-30" });
    expect(r).toMatchObject({ ok: true });
    const rows = table("child_game_answers");
    expect(rows.length).toBe(4);
    for (const x of rows) expect(x).toMatchObject({ child_id: A_CHILD, game: "float-the-board", subject: "engineering", level: "g23" });
    const by = Object.fromEntries(rows.map((x) => [x.qid, x]));
    expect(by.power_ground).toMatchObject({ correct: true, tries: 2, hints: 0, seconds: 40, question: "Connect power to ground through the LED", skill: "Power and ground" });
    /* solved after a hint: right, with the hint counted (the report shows it as "after a hint", not missed) */
    expect(by.resistor).toMatchObject({ correct: true, tries: 3, hints: 1, seconds: 95, question: "Put the resistor before the LED" });
    expect(by.input_output).toMatchObject({ correct: true, tries: 1, seconds: 20, question: "Press the button to turn the LED on" });
    expect(by["quiz-g23"]).toMatchObject({ correct: true, question: "What does the resistor do?", answer: "Slows the electricity down", given: "Slows the electricity down" });
    expect(table("child_progress")).toEqual([expect.objectContaining({ child_id: A_CHILD, kind: "activity", item_id: "act-float-the-board", times: 1 })]);
    const days = table("child_days");
    expect(days.find((d) => d.kind === "game")).toMatchObject({ item_id: "float-the-board", answers: 4, right_count: 4, day: "2026-11-30" });
    expect(days.find((d) => d.kind === "activity")).toMatchObject({ item_id: "act-float-the-board", done: true });
  });
  it("left mid-challenge: only the ideas reached, and the activity is not marked done", async () => {
    const { code } = await linkFor();
    const s = summary({ finished: false, quiz: null, concepts: {
      power_ground: { solved: false, own: false, attempts: 1, hints: 0, seconds: 10 },
      resistor: { solved: false, own: false, attempts: 0, hints: 0, seconds: 0 },
      input_output: { solved: false, own: false, attempts: 0, hints: 0, seconds: 0 },
    } });
    expect((await call({ action: "ar_summary", code, summary: s })).ok).toBe(true);
    expect(table("child_game_answers").map((x) => x.qid)).toEqual(["power_ground"]);
    expect(table("child_progress").length).toBe(0);
  });
  it("duplicate session id: the second one records nothing", async () => {
    const { code } = await linkFor();
    const s = summary();
    expect((await call({ action: "ar_summary", code, summary: s })).ok).toBe(true);
    expect((await call({ action: "ar_summary", code, summary: s })).error).toBe("duplicate");
    expect(table("child_game_answers").length).toBe(4);
    expect(table("child_progress")[0].times).toBe(1);
  });
  it("out-of-range or odd summaries: invalid, nothing written", async () => {
    const { code } = await linkFor();
    const bad = [
      summary({ band: "k3" }), summary({ path: "vr" }), summary({ sessionId: "x" }), summary({ extra: 1 }),
      summary({ quiz: { qid: "quiz-g23", given: "Something else", correct: false } }),
      summary({ quiz: { qid: "quiz-g23", given: "Slows the electricity down", correct: false } }),
      summary({ quiz: { qid: "quiz-k1", given: "LED", correct: true } }),
    ];
    const s = summary(); s.concepts.resistor.attempts = 51; bad.push(s);
    const h = summary(); h.concepts.resistor.hints = 21; bad.push(h);
    const t = summary(); t.concepts.resistor.seconds = 3601; bad.push(t);
    const u = summary(); u.concepts.ohms = u.concepts.resistor; bad.push(u);
    for (const b of bad) expect((await call({ action: "ar_summary", code, summary: b })).error).toBe("invalid");
    expect((await call({ action: "ar_summary", code, summary: "nope" })).error).toBe("invalid");
    expect(table("child_game_answers").length).toBe(0);
    expect(table("ar_sessions").length).toBe(0);
  });
  it("takes every band's quiz choices, the right one only as correct", async () => {
    const { code } = await linkFor();
    for (const band of ["k1", "g23", "g45"]) for (const given of QUIZ[band].choices) {
      const correct = given === QUIZ[band].choices[QUIZ[band].answer];
      const r = await call({ action: "ar_summary", code, summary: summary({ band, quiz: { qid: "quiz-" + band, given, correct } }) });
      expect(r.ok).toBe(true);
    }
  });
  it("is rate limited per child: 10 an hour", async () => {
    const { code } = await linkFor();
    db.rate.allow = false;
    expect((await call({ action: "ar_summary", code, summary: summary() })).error).toBe("slow_down");
    const take = db.rate.calls.find((c) => c.args.p_bucket === "ar_summary");
    expect(take.args).toMatchObject({ p_key: A_CHILD, p_max: 10, p_window_seconds: 3600 });
    expect(table("child_game_answers").length).toBe(0);
  });
  it("without a code: the family's session and its own child", async () => {
    expect((await call({ action: "ar_summary", session: TOKEN_A, child: A_CHILD, summary: summary() })).ok).toBe(true);
    expect((await call({ action: "ar_summary", session: TOKEN_A, child: B_CHILD, summary: summary() })).error).toBe("not_found");
    expect((await call({ action: "ar_summary", child: A_CHILD, summary: summary() })).error).toBe("no_session");
    expect(table("child_game_answers").length).toBe(4);
  });
  it("keeps the answers before the seconds column exists", async () => {
    db.missingSeconds = true;
    const { code } = await linkFor();
    expect((await call({ action: "ar_summary", code, summary: summary() })).ok).toBe(true);
    expect(table("child_game_answers").length).toBe(4);
  });
});

describe("a code stops when the family leaves the list", () => {
  it("ar_summary and ar_link_info give invalid_code once the member is no longer published", async () => {
    const { code } = await linkFor();
    db.tables.subscribers[0].data.status = "unsubscribed";
    expect((await call({ action: "ar_summary", code, summary: summary() })).error).toBe("invalid_code");
    expect((await call({ action: "ar_link_info", code })).error).toBe("invalid_code");
    expect(table("child_game_answers").length).toBe(0);
  });
});

describe("the report carries the seconds", () => {
  it("answer rows with seconds come back with sec", async () => {
    const { code } = await linkFor();
    await call({ action: "ar_summary", code, summary: summary() });
    const r = await call({ action: "report", session: TOKEN_A, child: A_CHILD });
    const pg = r.answerRows.find((x) => x.q === "power_ground");
    expect(pg.sec).toBe(40);
    expect(r.answerRows.find((x) => x.q === "quiz-g23").sec).toBeUndefined();
  });
});

describe("the parent question lines", () => {
  it("have no em dash", () => {
    const src = readFileSync(new URL("../supabase/functions/kid-progress/index.ts", import.meta.url), "utf8");
    const block = src.split("const AR_LINES")[1].split("\n};")[0];
    expect(block.length).toBeGreaterThan(100);
    expect(block).not.toContain("—");
    expect(src).not.toContain("—");
  });
});

describe("supabase/ar-links.sql", () => {
  const read = (name) => readFileSync(new URL(`../supabase/${name}`, import.meta.url), "utf8");
  let pg;
  const q = async (text, params) => (await pg.query(text, params)).rows;
  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`
      create role anon; create role authenticated; create role service_role;
      create function is_active_admin() returns boolean language sql stable as $$ select false $$;
      create table subscribers (id text primary key, data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      grant usage on schema public to anon, authenticated, service_role;
    `);
    await pg.exec(read("kid-progress.sql"));
    await pg.exec(read("game-answers.sql"));
    await pg.exec(read("ar-links.sql"));
    await pg.exec(read("ar-links.sql"));    /* safe to run again */
  }, 60000);
  it("creates both tables with row level security and no browser grants", async () => {
    for (const t of ["ar_links", "ar_sessions"]) {
      const [r] = await q("select relrowsecurity from pg_class where relname = $1", [t]);
      expect(r.relrowsecurity).toBe(true);
      for (const role of ["anon", "authenticated"]) {
        const [g] = await q("select has_table_privilege($1, $2, 'select') as s, has_table_privilege($1, $2, 'insert') as i", [role, "public." + t]);
        expect(g).toEqual({ s: false, i: false });
      }
      expect(await q("select * from pg_policies where tablename = $1", [t])).toEqual([]);
    }
  });
  it("adds the seconds column, 0 to 3600", async () => {
    const [c] = await q("select data_type from information_schema.columns where table_name = 'child_game_answers' and column_name = 'seconds'");
    expect(c.data_type).toBe("integer");
  });
  it("a code and a session go with their child", async () => {
    await pg.exec("insert into subscribers (id, data) values ('sub-a', '{}')");
    const [{ id }] = await q("insert into children (subscriber_id, name, grade, grade_year) values ('sub-a', 'Kiyah', 2, 2026) returning id");
    await q("insert into ar_links (code_hash, subscriber_id, child_id, activity, expires_at) values ($1, 'sub-a', $2, 'float-the-board', now() + interval '7 days')", ["a".repeat(64), id]);
    await q("insert into ar_sessions (session_id, child_id) values ('session-000000000001', $1)", [id]);
    await expect(q("insert into ar_sessions (session_id, child_id) values ('session-000000000001', $1)", [id])).rejects.toThrow();
    await expect(q("insert into child_game_answers (child_id, game, qid, subject, correct, seconds) values ($1, 'float-the-board', 'resistor', 'engineering', true, 3601)", [id])).rejects.toThrow();
    await q("delete from children where id = $1", [id]);
    expect(await q("select * from ar_links")).toEqual([]);
    expect(await q("select * from ar_sessions")).toEqual([]);
  });
});

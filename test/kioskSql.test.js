// Game kiosk tables (owner, 2026-12-17; spec docs/superpowers/specs/2026-12-17-game-kiosk-design.md). Restaurants'
// kiosks, what happened on them (plays, QR scans, emails) and the email limits. Runs the real SQL in PGlite.
import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../supabase/kiosks.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");
let db;
const q = async (s, p) => (await db.query(s, p)).rows;

describe("kiosks.sql, as written", () => {
  it("lets only active admins read and change kiosks", () => {
    expect(sql).toMatch(/create table if not exists kiosks \(\s*id text primary key,\s*data jsonb not null/);
    expect(sql).toMatch(/alter table kiosks enable row level security/);
    expect(sql).toMatch(/revoke all on kiosks from public, anon/);
    for (const op of ["select", "insert", "update", "delete"]) {
      expect(sql).toMatch(new RegExp('create policy "admin ' + op + '" on kiosks for ' + op + " to authenticated[^;]*is_active_admin\\(\\)"));
    }
  });
  it("lets admins only read kiosk_events, and nobody but the function touch kiosk_email_sends", () => {
    expect(sql).toMatch(/revoke all on kiosk_events from public, anon, authenticated/);
    expect(sql).toMatch(/grant select on kiosk_events to authenticated/);
    expect(sql).toMatch(/create policy "admin read" on kiosk_events for select to authenticated using \(is_active_admin\(\)\)/);
    expect(sql).toMatch(/revoke all on kiosk_email_sends from public, anon, authenticated/);
    expect(sql).not.toMatch(/grant [^;]* on kiosk_email_sends to/);
  });
  it("never keeps an email address, only a hash", () => {
    const sends = sql.match(/create table if not exists kiosk_email_sends \(([\s\S]*?)\n\);/)[1];   // the columns only
    expect(sends).toMatch(/hash text not null/);
    expect(sends).not.toMatch(/email/);
  });
});

describe("kiosks.sql, run", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create function is_active_admin() returns boolean language sql stable as $$ select true $$;
      create publication supabase_realtime;`);
    await db.exec(sql);
    await db.exec(sql);   // safe to run twice
  });
  it("refuses an unknown kind of event", async () => {
    let err = null;
    try { await db.exec(`insert into kiosk_events (code, kind) values ('joes-diner', 'view')`); } catch (e) { err = e; }
    expect(err).not.toBeNull();
  });
  it("counts each kiosk's plays, scans and emails for the last 30 days and all time", async () => {
    await db.exec(`insert into kiosk_events (code, kind, type, item, at) values
      ('joes-diner','play','game','game-maze-quest', now()),
      ('joes-diner','play','game','game-word-quest', now() - interval '3 days'),
      ('joes-diner','play','game','game-word-quest', now() - interval '40 days'),
      ('joes-diner','play','book','story-question-mark', now()),
      ('joes-diner','qr',null,'/play', now()),
      ('other-cafe','email','games',null, now());`);
    const rows = await q(`select code, kind, coalesce(type,'') as type, last30::int as last30, total::int as total from kiosk_counts() order by code, kind, type`);
    expect(rows).toEqual([
      { code: "joes-diner", kind: "play", type: "book", last30: 1, total: 1 },
      { code: "joes-diner", kind: "play", type: "game", last30: 2, total: 3 },
      { code: "joes-diner", kind: "qr", type: "", last30: 1, total: 1 },
      { code: "other-cafe", kind: "email", type: "games", last30: 1, total: 1 },
    ]);
  });
  it("refuses counts to anyone who isn't an admin", async () => {
    await db.exec(`create or replace function is_active_admin() returns boolean language sql stable as $$ select false $$;`);
    let err = null;
    try { await q(`select * from kiosk_counts()`); } catch (e) { err = e; }
    expect(String(err && err.message)).toMatch(/admins only/);
  });
});

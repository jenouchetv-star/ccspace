// Blocked senders are kept 12 months (compliance review 2026-12-31, owner 2027-01-01): a daily database job deletes
// older rows, nobody can call it through the API, and the Privacy Policy says so.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../supabase/blocked-senders-retention.sql", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("blocked senders retention", () => {
  it("deletes rows older than 12 months", () => {
    expect(sql).toContain("delete from public.blocked_senders where created_at < now() - interval '12 months';");
  });
  it("runs once a day inside the database, and re-running replaces the job", () => {
    expect(sql).toContain("select cron.unschedule(jobid) from cron.job where jobname = 'purge-old-blocked-senders';");
    expect(sql).toContain("select cron.schedule('purge-old-blocked-senders', '17 3 * * *', $$select public.purge_old_blocked_senders();$$);");
    expect(sql).not.toMatch(/net\.http_post/);
  });
  it("cannot be called through the API", () => {
    expect(sql).toContain("revoke all on function public.purge_old_blocked_senders() from public, anon, authenticated;");
    expect(sql).toContain("set search_path = public");
  });
  it("is in the Privacy Policy's list of how long things are kept", () => {
    const at = html.indexOf('{ h:"How long we keep it"');
    const section = html.slice(at, html.indexOf("]}", at));
    expect(section).toContain("The email address, IP address and message of someone blocked for sending abuse: deleted after 12 months.");
  });
});

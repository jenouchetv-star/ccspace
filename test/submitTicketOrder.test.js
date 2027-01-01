// Security review 2026-12-31 (M3): a filter match records a permanent block, so Turnstile and the per-connection
// limit must run first; otherwise anyone could get a real parent's email or any IP blocked without passing Turnstile.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../supabase/functions/submit-ticket/index.ts", import.meta.url), "utf8");
const body = src.slice(src.indexOf("Deno.serve("));

describe("submit-ticket order", () => {
  it("checks Turnstile and the per-connection limit before any block is recorded", () => {
    const blockedCheck = body.indexOf("await isBlocked(adminClient, email, ip)");
    const turnstile = body.indexOf("challenges.cloudflare.com/turnstile/v0/siteverify");
    const rate = body.indexOf('p_bucket: "ticket_ip"');
    const record = body.indexOf("await recordBlock(");
    expect(blockedCheck).toBeGreaterThan(0);
    expect(turnstile).toBeGreaterThan(blockedCheck);
    expect(rate).toBeGreaterThan(turnstile);
    expect(record).toBeGreaterThan(rate);
  });
  it("writes tickets with the service role (the public key can no longer insert)", () => {
    expect(body).toContain('await adminClient.from("support_tickets").insert(');
    expect(body).not.toContain("anonClient");
  });
});

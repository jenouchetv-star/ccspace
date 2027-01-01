// report-client-error: the sender's IP is salted and hashed inside the function before the rate limit sees it
// (compliance review 2026-12-31, checklist section 13).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const src = readFileSync(new URL("../supabase/functions/report-client-error/index.ts", import.meta.url), "utf8");

describe("report-client-error: IP hashed before the rate limit", () => {
  it("passes only the salted hash to rate_take, never the raw address", () => {
    expect(src).toMatch(/const ip = await ipHash\(rawIp, salt\)/);
    expect(src).toMatch(/take\("error_ip", ip, 10\)/);
    expect(src).not.toMatch(/take\("error_ip", rawIp/);
    expect(src).toMatch(/const salt = Deno\.env\.get\("PORTAL_LINK_SECRET"\) \|\| SERVICE_ROLE_KEY/);
  });

  it("ipHash is SHA-256 of ip|salt as hex, and the salt changes it", async () => {
    const body = src.match(/export async function ipHash[\s\S]*?\r?\n}\r?\n/)[0]
      .replace("export ", "").replace(/: string/g, "").replace(": Promise<string>", "");
    const ipHash = new Function("crypto", "TextEncoder", body + "; return ipHash;")(webcrypto, TextEncoder);
    const a = await ipHash("203.0.113.7", "salt-one");
    const b = await ipHash("203.0.113.7", "salt-two");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
    const want = Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode("203.0.113.7|salt-one"))).toString("hex");
    expect(a).toBe(want);
    expect(a).not.toContain("203.0.113.7");
  });
});

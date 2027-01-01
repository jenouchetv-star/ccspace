// The List-Unsubscribe headers on newsletters and the one-click unsubscribe function they point at
// (compliance review 2026-12-31). Runs the REAL supabase/functions/unsubscribe against a small stand-in database;
// every id is made up and nothing is sent anywhere.
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { listUnsubscribeHeaders, oneClickUrl, unsubscribeSig } from "../supabase/functions/_shared/list-unsubscribe.ts";

const ENV = {
  SUPABASE_URL: "https://project.example.test",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
  PORTAL_LINK_SECRET: "portal-secret-for-tests-0123456789",
  SITE_URL: "https://site.example.test",
};

/* A tiny stand-in for the database, just what the function uses: rpc() and delete().eq() on portal_sessions. */
const db = vi.hoisted(() => ({ rpcCalls: [], sessions: [] }));
vi.mock("jsr:@supabase/supabase-js@2", () => ({
  createClient: () => ({
    rpc: async (name, args) => { db.rpcCalls.push({ name, args }); return { data: null, error: null }; },
    from: (table) => ({
      delete: () => ({
        eq: async (col, val) => {
          if (table === "portal_sessions") db.sessions = db.sessions.filter((r) => r[col] !== val);
          return { error: null };
        },
      }),
    }),
  }),
}));
const rpcCalls = db.rpcCalls;

/** The footer link's signature, worked out here on its own (the same as _shared/portal.ts signUnsubscribe). */
async function footerSig(id) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(ENV.PORTAL_LINK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode("unsubscribe|" + id)));
  return Buffer.from(sig).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

describe("the headers on each newsletter", () => {
  it("are the one-click pair, pointing at the unsubscribe function with the subscriber's own signature", async () => {
    const h = await listUnsubscribeHeaders(ENV.SUPABASE_URL, ENV.PORTAL_LINK_SECRET, "sub-1");
    expect(Object.keys(h)).toEqual(["List-Unsubscribe", "List-Unsubscribe-Post"]);
    expect(h["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(h["List-Unsubscribe"]).toBe(`<https://project.example.test/functions/v1/unsubscribe?id=sub-1&sig=${encodeURIComponent(await footerSig("sub-1"))}>`);
  });
  it("sign the same way as the footer link", async () => {
    for (const id of ["sub-1", "sub-abc-123", 'odd"<id>']) expect(await unsubscribeSig(ENV.PORTAL_LINK_SECRET, id)).toBe(await footerSig(id));
  });
  it("escape the id in the address", async () => {
    expect(await oneClickUrl(ENV.SUPABASE_URL + "/", ENV.PORTAL_LINK_SECRET, "a b&c")).toMatch(/\/functions\/v1\/unsubscribe\?id=a%20b%26c&sig=/);
  });
  it("are left off when the link secret or the project address is missing", async () => {
    expect(await listUnsubscribeHeaders(ENV.SUPABASE_URL, "", "sub-1")).toEqual({});
    expect(await listUnsubscribeHeaders(ENV.SUPABASE_URL, "short", "sub-1")).toEqual({});
    expect(await listUnsubscribeHeaders("", ENV.PORTAL_LINK_SECRET, "sub-1")).toEqual({});
  });
});

describe("the unsubscribe function", () => {
  let handler;
  const at = async (method, id, sig, body) => {
    const q = new URLSearchParams();
    if (id !== undefined) q.set("id", id);
    if (sig !== undefined) q.set("sig", sig);
    return handler(new Request("https://fn.example.test/unsubscribe?" + q, {
      method, redirect: "manual",
      ...(body ? { body, headers: { "content-type": "application/x-www-form-urlencoded" } } : {}),
    }));
  };

  beforeAll(async () => {
    globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
    await import("../supabase/functions/unsubscribe/index.ts");
    expect(typeof handler).toBe("function");
  });
  beforeEach(() => {
    db.rpcCalls.length = 0;
    db.sessions = [{ token_hash: "t1", subscriber_id: "sub-1" }, { token_hash: "t2", subscriber_id: "sub-2" }];
  });

  it("stops newsletters on the mail app's one-click POST, and leaves the family signed in", async () => {
    const res = await at("POST", "sub-1", await footerSig("sub-1"), "List-Unsubscribe=One-Click");
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/unsubscribed/);
    expect(rpcCalls).toEqual([{ name: "unsubscribe_newsletter", args: { target_id: "sub-1" } }]);
    expect(db.sessions).toHaveLength(2);   // stopping emails never signs the family out
  });

  it("changes nothing for a wrong, missing or someone else's signature", async () => {
    for (const [id, sig] of [["sub-1", "nope"], ["sub-1", undefined], [undefined, await footerSig("sub-1")], ["sub-2", await footerSig("sub-1")]]) {
      const res = await at("POST", id, sig, "List-Unsubscribe=One-Click");
      expect(res.status, String(id) + " " + String(sig)).toBe(400);
    }
    expect(rpcCalls).toEqual([]);
    expect(db.sessions).toHaveLength(2);
  });

  it("never unsubscribes on a GET (link scanners open links): it sends the person to the site's confirm page", async () => {
    const sig = await footerSig("sub-1");
    const res = await at("GET", "sub-1", sig);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`https://site.example.test/#/unsubscribe/sub-1/${encodeURIComponent(sig)}`);
    expect(rpcCalls).toEqual([]);
    const bare = await at("GET");
    expect(bare.headers.get("location")).toBe("https://site.example.test");
  });

  it("refuses everything when the link secret is not set", async () => {
    const saved = ENV.PORTAL_LINK_SECRET;
    const sig = await footerSig("sub-1");
    ENV.PORTAL_LINK_SECRET = "";
    try {
      expect((await at("POST", "sub-1", sig, "List-Unsubscribe=One-Click")).status).toBe(400);
    } finally { ENV.PORTAL_LINK_SECRET = saved; }
    expect(rpcCalls).toEqual([]);
  });

  it("only takes POST and GET", async () => {
    expect((await at("PUT", "sub-1", "x")).status).toBe(405);
  });
});

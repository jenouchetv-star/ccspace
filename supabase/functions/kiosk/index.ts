// Chike's Creative Space - kiosk Edge Function
//
// The game kiosk on restaurant menu tablets (owner, 2026-12-17; spec docs/superpowers/specs/2026-12-17-game-kiosk-design.md).
// A restaurant's developer embeds https://www.chikescreativespace.com/kiosk/<code> in their menu app (kiosk/index.html);
// that page and index.html call this function with a plain fetch:
//
//   hello  {code}                          is this kiosk on, and does it show all games or free games only
//   event  {code, kind, type?, item?}      count a play (a free game or book opened) or a QR scan (index.html, when a
//                                          page opens with ?k=<code>&from=qr)
//   email  {code, what, item?, email, turnstile}
//                                          "Email me these games / books" (what games|books) or "Send me this game /
//                                          book" (what game|book, item = its id). Sent only to the address typed on
//                                          the tablet. Never signs anyone up. Only a SHA-256 of the address is kept.
//   share  {code, to, note?}               Admin -> Kiosks "Share this code": emails the embed code to the restaurant's
//                                          developer. Signed-in active admins only; the owner presses Send.
//
// Limits (rate_take, the same counter send-card uses): events 120 an hour per connection; emails: the same email to
// the same address once a day, 3 a day per address, 150 a day per kiosk, 300 a day for all kiosks; share 20 a day.
// Like every marketing email, nothing is sent while Brand settings has no postal address.
//
// Deploy (after the site push and supabase/kiosks.sql): npx supabase functions deploy kiosk --no-verify-jwt
// Secrets: TURNSTILE_SECRET, RESEND_API_KEY, RESEND_FROM, SUPABASE_SERVICE_ROLE_KEY (all already set for send-card).

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

export const SITE = "https://www.chikescreativespace.com";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACTION = "kiosk_email";

export function esc(s: string) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function clientIp(req: Request) {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") || "unknown";
}

/** A kiosk code: lowercase letters, numbers and single dashes, at most 40 characters (the same rule as assets/lib/kiosk.js). */
export function isKioskCode(s: string) {
  return typeof s === "string" && s.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
}

/** What the developer pastes. Kept identical to KioskLib.embedCode (assets/lib/kiosk.js); test/kioskLib.test.js checks. */
export function embedCode(code: string) {
  const link = `${SITE}/kiosk/${code}`;
  return {
    iframe: `<iframe src="${link}" title="Chike's Creative Space" width="100%" height="100%" style="border:0" allow="fullscreen; autoplay"></iframe>`,
    link,
    listener: [
      `window.addEventListener("message", function (e) {`,
      `  if (e.origin !== "${SITE}" || !e.data || e.data.ccsKiosk !== "close") return;`,
      `  /* close the games window here */`,
      `});`,
    ].join("\n"),
  };
}

type Brand = { site?: string; email?: string; postalAddress?: string };
type Item = { id: string; title: string; summary?: string; cover?: { src?: string }; free: boolean; kind: "game" | "book" };

/* the same free / family-account rule as KioskLib.splitItems */
function gameItem(row: { id: string; data: Record<string, unknown> }): Item | null {
  const d = row.data || {};
  if (d.status !== "published" || !d.interactive) return null;
  if (/camera|webcam/i.test(String(d.note || "") + " " + ([] as unknown[]).concat(d.tags || []).join(" "))) return null;
  const members = d.kind === "members";
  if (!members && !d.path && !d.hasFile) return null;
  return { id: row.id, title: String(d.title || ""), summary: String(d.summary || ""), cover: (d.cover as Item["cover"]) || {}, free: !members, kind: "game" };
}
function bookItem(row: { id: string; data: Record<string, unknown> }): Item | null {
  const d = row.data || {};
  if (d.status !== "published") return null;
  const members = d.kind === "members";
  const pages = Array.isArray(d.pages) && (d.pages as unknown[]).length > 0;
  if (!members && !pages) return null;
  return { id: row.id, title: String(d.title || ""), summary: String(d.blurb || d.summary || ""), cover: (d.card || d.cover || {}) as Item["cover"], free: !members, kind: "book" };
}

const font = "font-family:Arial,Helvetica,sans-serif;";
function shell(title: string, inner: string, footer: string, brand: Brand, origin: string) {
  const address = String(brand.postalAddress || "").trim();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#FAF4E6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF4E6;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#1B2A32;padding:18px 28px;">
  <img src="${esc(origin)}/assets/brand/logo-email.png" height="34" alt="Chike's Creative Space" style="display:block;border:0;height:34px;">
</td></tr>
<tr><td style="padding:30px 28px 8px;${font}color:#3E464C;">${inner}</td></tr>
<tr><td style="padding:18px 28px 24px;border-top:1px solid #E6DFD0;${font}font-size:12px;line-height:1.7;color:#616A70;">
  Chike's Creative Space, Atlanta, Georgia<br>${esc(address)}<br>${footer}
</td></tr>
</table>
</td></tr></table></body></html>`;
}
const para = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${esc(t)}</p>`;
const button = (href: string, label: string, primary = true) =>
  `<a href="${esc(href)}" style="display:inline-block;margin:0 10px 10px 0;padding:13px 22px;border-radius:12px;${font}font-size:15px;font-weight:700;text-decoration:none;`
  + (primary ? "background:#1273B0;color:#ffffff;" : "background:#EEF1F4;color:#1E2226;") + `">${esc(label)}</a>`;
const coverUrl = (origin: string, src = "") => /^https?:/.test(src) ? src : `${origin}/${String(src).replace(/^\/+/, "")}`;
const FOOTER = "You got this email because you asked for it on a Chike's Creative Space tablet. We won't email you again unless you join.";
const ABOUT = "Chike's Creative Space helps kids from kindergarten to 5th grade turn ideas into creations. Chike and friends bring STEAMM to life (science, technology, engineering, art, math and music) with games, picture books read out loud, videos and a Creative Studio for art and music. A free family account adds a progress report for each child.";

/** The patron's email: all games or all books (a row of covers), or one game or book. */
export function kioskEmailHtml(what: "games" | "books" | "game" | "book", items: Item[], brand: Brand, origin: string) {
  const join = button(`${origin}/join`, "Make a free family account", false);
  if (what === "games" || what === "books") {
    const games = what === "games";
    const covers = items.filter((i) => i.cover && i.cover.src).slice(0, 6).map((i) =>
      `<td style="padding:0 6px 10px 0;width:33%;vertical-align:top;"><a href="${esc(`${origin}/${games ? "play" : "stories"}/${i.id}`)}" style="text-decoration:none;color:#1E2226;">`
      + `<img src="${esc(coverUrl(origin, i.cover!.src))}" width="180" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:10px;">`
      + `<span style="display:block;margin-top:6px;${font}font-size:13px;font-weight:700;">${esc(i.title)}</span></a></td>`);
    const rows = [covers.slice(0, 3), covers.slice(3, 6)].filter((r) => r.length).map((r) => `<tr>${r.join("")}</tr>`).join("");
    return shell(games ? "The games from the tablet" : "The books from the tablet",
      `<h1 style="margin:0 0 12px;font-size:23px;line-height:1.3;color:#1E2226;">${games ? "Here are the games from the tablet" : "Here are the books from the tablet"}</h1>`
      + para(ABOUT)
      + (rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 14px;">${rows}</table>` : "")
      + para(games ? "Every game is free to play. Some open with a free family account." : "Every book is free to read, and Read to me reads it out loud.")
      + `<div>${button(`${origin}/${games ? "play" : "stories"}`, games ? "Play the games" : "Read the books")}${join}</div>`,
      FOOTER, brand, origin);
  }
  const it = items[0];
  const game = what === "game";
  const href = `${origin}/${game ? "play" : "stories"}/${it.id}`;
  return shell(it.title,
    `<h1 style="margin:0 0 12px;font-size:23px;line-height:1.3;color:#1E2226;">${esc(it.title)}, from the tablet</h1>`
    + (it.cover && it.cover.src ? `<a href="${esc(href)}"><img src="${esc(coverUrl(origin, it.cover.src))}" width="544" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:12px;margin:0 0 14px;"></a>` : "")
    + (it.summary ? para(it.summary) : "")
    + (it.free ? "" : para(`${it.title} is free with a free family account. Making one only takes your email address.`))
    + `<div>${button(href, (game ? "Play " : "Read ") + it.title)}${it.free ? "" : join}</div>`
    + para(ABOUT),
    FOOTER, brand, origin);
}

/** To the restaurant's developer: what to paste, and how Back to menu works. */
export function shareEmailHtml(code: string, note: string, brand: Brand, origin: string) {
  const c = embedCode(code);
  const pre = (t: string) => `<pre style="margin:0 0 16px;padding:12px 14px;background:#F3F5F7;border-radius:10px;font-family:Consolas,Menlo,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-all;color:#1E2226;">${esc(t)}</pre>`;
  return shell("Chike's Creative Space kiosk code",
    `<h1 style="margin:0 0 12px;font-size:23px;line-height:1.3;color:#1E2226;">The Chike's Creative Space games for your tablets</h1>`
    + (note ? para(note) : "")
    + para("This puts our free learning games and picture books on your menu tablets. Show it from your own Games button, as large as the tablet's screen (at least 768 by 600).")
    + `<p style="margin:0 0 6px;font-size:15px;font-weight:700;color:#1E2226;">1. Paste this where the games should open</p>` + pre(c.iframe)
    + `<p style="margin:0 0 6px;font-size:15px;font-weight:700;color:#1E2226;">2. Close it when someone taps Back to menu</p>`
    + para("Our Back to menu button sends your page a message. Add this to your page and close the games window where it says so:") + pre(c.listener)
    + `<p style="margin:0 0 6px;font-size:15px;font-weight:700;color:#1E2226;">If your app can't embed a page</p>`
    + para("Open this link from your Games button instead:") + pre(c.link)
    + para(`Questions? Reply to this email or write to ${String(brand.email || "info@chikescreativespace.com")}.`),
    "You got this email because someone at Chike's Creative Space sent you the code for your business's tablets.", brand, origin);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch (_e) { return json({ ok: false, error: "invalid" }, 400); }

  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const code = String(body.code ?? "");
  const kiosk = async () => {
    if (!isKioskCode(code)) return null;
    const { data } = await db.from("kiosks").select("id, data").eq("id", "kiosk-" + code).maybeSingle();
    return data ? (data as { id: string; data: Record<string, unknown> }) : null;
  };
  const take = async (bucket: string, key: string, max: number, secs: number) => {
    const { data, error } = await db.rpc("rate_take", { p_bucket: bucket, p_key: key, p_max: max, p_window_seconds: secs });
    return !error && data !== false;
  };
  const brandOf = async () => {
    const { data: meta } = await db.from("meta").select("data").eq("id", "global").maybeSingle();
    return (((meta?.data as Record<string, unknown> | undefined)?.brand) ?? {}) as Brand;
  };
  const origin = (Deno.env.get("SITE_URL") || SITE).replace(/\/+$/, "");
  const send = (to: string, subject: string, html: string, brand: Brand) => fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("RESEND_FROM"), to, replyTo: String(brand.email || "info@chikescreativespace.com"), subject, html }),
  });

  if (body.action === "hello") {
    const k = await kiosk();
    return json({ ok: true, on: !!(k && k.data.on === true), show: k && k.data.show === "free" ? "free" : "all" });
  }

  if (body.action === "event") {
    const kind = String(body.kind ?? "");
    if (kind !== "play" && kind !== "qr") return json({ ok: true, skipped: true });
    const k = await kiosk();
    if (!k || k.data.on !== true) return json({ ok: true, skipped: true });
    if (!(await take("kiosk_event_ip", await sha256Hex("kiosk|" + clientIp(req)), 120, 3600))) return json({ ok: true, skipped: true });
    const type = body.type === "game" || body.type === "book" ? body.type : null;
    const item = typeof body.item === "string" && body.item.length <= 120 ? body.item : null;
    await db.from("kiosk_events").insert({ code, kind, type, item });
    return json({ ok: true });
  }

  if (body.action === "email") {
    const what = String(body.what ?? "");
    if (!["games", "books", "game", "book"].includes(what)) return json({ ok: false, error: "invalid" }, 400);
    const k = await kiosk();
    if (!k || k.data.on !== true) return json({ ok: false, error: "off" }, 404);
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email)) return json({ ok: false, error: "email" }, 400);
    const token = String(body.turnstile ?? "");
    if (!token || token.length > 2048) return json({ ok: false, error: "turnstile" }, 400);

    /* a blocked address or connection gets the same quiet answer as a good one, and nothing is sent */
    const ip = clientIp(req);
    const [byEmail, byIp] = await Promise.all([
      db.from("blocked_senders").select("id").eq("data->>email", email).limit(1),
      db.from("blocked_senders").select("id").eq("data->>ip", ip).limit(1),
    ]);
    if ((byEmail.data && byEmail.data.length) || (byIp.data && byIp.data.length)) return json({ ok: true });

    let verify: { success?: boolean; action?: string } = {};
    try {
      const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({ secret: Deno.env.get("TURNSTILE_SECRET") || "", response: token, remoteip: ip }),
      });
      verify = await r.json();
    } catch (_e) { return json({ ok: false, error: "turnstile" }, 502); }
    if (!verify.success || verify.action !== ACTION) return json({ ok: false, error: "turnstile" }, 400);

    /* what goes in it, read here so a visitor can't change it */
    const one = what === "game" || what === "book";
    const table = what.startsWith("game") ? "games" : "stories";
    const toItem = table === "games" ? gameItem : bookItem;
    let items: Item[];
    if (one) {
      const id = String(body.item ?? "");
      const { data: row } = id && id.length <= 120 ? await db.from(table).select("id, data").eq("id", id).maybeSingle() : { data: null };
      const it = row ? toItem(row as { id: string; data: Record<string, unknown> }) : null;
      if (!it) return json({ ok: false, error: "item" }, 404);
      items = [it];
    } else {
      const { data: rows } = await db.from(table).select("id, data").eq("data->>status", "published");
      const all = ((rows ?? []) as { id: string; data: Record<string, unknown> }[]).map(toItem).filter(Boolean) as Item[];
      items = k.data.show === "free" ? all.filter((i) => i.free) : all;
    }
    const itemId = one ? items[0].id : "";

    /* the postal address first, so a missing one never uses up a family's tries (review finding 4) */
    const brand = await brandOf();
    if (!String(brand.postalAddress || "").trim()) return json({ ok: false, error: "address" }, 503);

    /* "already got this today" counts only emails that really went out, so a failed send can be tried again */
    const hash = await sha256Hex("kiosk|" + email);
    let same = db.from("kiosk_email_sends").select("id").eq("hash", hash).eq("what", what)
      .gte("at", new Date(Date.now() - 86400_000).toISOString());
    same = itemId ? same.eq("item", itemId) : same.is("item", null);
    const { data: sent } = await same.limit(1);
    if (sent && sent.length) return json({ ok: false, error: "limit" }, 429);
    for (const [bucket, key, max] of [
      ["kiosk_mail_addr", hash, 3],
      ["kiosk_mail_code", code, 150],
      ["kiosk_mail_all", "all", 300],
    ] as [string, string, number][]) {
      if (!(await take(bucket, key, max, 86400))) return json({ ok: false, error: "limit" }, 429);
    }
    const subject = what === "games" ? "The games from the tablet" : what === "books" ? "The books from the tablet" : `${items[0].title}, from the tablet`;
    const res = await send(email, subject + " | Chike's Creative Space", kioskEmailHtml(what as "games", items, brand, origin), brand);
    if (!res.ok) return json({ ok: false, error: "send" }, 502);
    await db.from("kiosk_email_sends").insert({ hash, what, item: itemId || null, code });
    await db.from("kiosk_events").insert({ code, kind: "email", type: what, item: itemId || null });
    return json({ ok: true });
  }

  if (body.action === "share") {
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: who, error: whoErr } = await caller.auth.getUser();
    if (whoErr || !who?.user) return json({ ok: false, error: "Not signed in" }, 401);
    const { data: isAdmin, error: adminErr } = await caller.rpc("is_active_admin");
    if (adminErr || isAdmin !== true) return json({ ok: false, error: "Not authorized" }, 403);
    const k = await kiosk();
    if (!k) return json({ ok: false, error: "That kiosk wasn't found" }, 404);
    const to = String(body.to ?? "").trim().toLowerCase();
    if (to.length > 254 || !EMAIL_RE.test(to)) return json({ ok: false, error: "That email address doesn't look right" }, 400);
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (!(await take("kiosk_share", "all", 20, 86400))) return json({ ok: false, error: "That's 20 today. Try again tomorrow." }, 429);
    const brand = await brandOf();
    if (!String(brand.postalAddress || "").trim()) return json({ ok: false, error: "Add a postal address in Settings first" }, 503);
    const res = await send(to, `Chike's Creative Space games for ${String(k.data.name || "your tablets")}`, shareEmailHtml(code, note, brand, origin), brand);
    if (!res.ok) return json({ ok: false, error: "The email didn't send. Try again later." }, 502);
    const sharedLog = [{ to, by: String(who.user.email || ""), at: new Date().toISOString() }]
      .concat(Array.isArray(k.data.sharedLog) ? k.data.sharedLog as { to: string; by: string; at: string }[] : []).slice(0, 20);
    await db.from("kiosks").update({ data: { ...k.data, sharedLog } }).eq("id", k.id);
    return json({ ok: true, sharedLog });
  }

  return json({ ok: false, error: "Unknown action" }, 400);
});

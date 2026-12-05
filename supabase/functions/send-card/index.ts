// Chike's Creative Space - send-card Edge Function
//
// The admins' business cards (owner, 2026-12-03): the QR code on the back of Jeno's or LeeAndria's card opens
// /bizcards/<slug> (index.html, viewCardPage), where "Save this business card" asks for the visitor's own email. This
// function emails them that person's card: the card picture with a View card button (back to /bizcards/<slug>,
// owner 2026-12-05), a short hello, what the site makes, buttons to the site, YouTube and Instagram,
// and the card owner's sign-off. It never signs anyone up (the page's optional "news" box goes through the portal's
// own double opt-in), and it saves each request in card_requests (admin-only, Admin -> Card requests).
//
// Guards, in order: a known card, a real-looking email, not a blocked sender, Cloudflare Turnstile (action
// "card_request", the widget on /card/<slug>), then rate limits: 5 an hour per connection, 2 a day per email
// address, 300 a day for the whole site. It refuses to send while Brand settings has no postal address (the
// marketing-email law needs one), the same rule as the newsletter.
//
// Deploy: npx supabase functions deploy send-card --no-verify-jwt   (called with a plain fetch, no sign-in)
// Secrets: TURNSTILE_SECRET, RESEND_API_KEY, RESEND_FROM, SUPABASE_SERVICE_ROLE_KEY (all already set for
//   submit-ticket / notify). Table: card_requests (supabase/card-requests.sql).

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/* the same people as CARD_PEOPLE in assets/lib/business-card.js */
export const CARD_PEOPLE: Record<string, { name: string; first: string; formal: string }> = {
  jeno: { name: "Jeno Uche", first: "Jeno", formal: "Mr. Jeno Uche" },
  leeandria: { name: "LeeAndria Anusiem", first: "LeeAndria", formal: "LeeAndria Anusiem" },
  kel: { name: "Kel Anusiem", first: "Kel", formal: "Kel Anusiem" },
  danielle: { name: "Danielle Anusiem", first: "Danielle", formal: "Danielle Anusiem" },
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACTION = "card_request";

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

type Brand = { site?: string; email?: string; postalAddress?: string; youtube?: string; instagram?: string };

/** The card email. Built here so a visitor can't change what it says. */
export function cardEmailHtml(slug: string, brand: Brand, origin: string) {
  const p = CARD_PEOPLE[slug];
  const site = String(brand.site || "chikescreativespace.com").replace(/^www\./, "");
  const contact = String(brand.email || "info@chikescreativespace.com");
  const yt = String(brand.youtube || "https://www.youtube.com/@ChikesCreativeSpace");
  const ig = String(brand.instagram || "https://www.instagram.com/chikescreativespace/");
  const address = String(brand.postalAddress || "").trim();
  const cardLink = `${origin}/bizcards/${slug}`;   /* the card in 3D, with its links (the email's View card button) */
  const font = "font-family:Arial,Helvetica,sans-serif;";
  const btn = (href: string, label: string, primary: boolean) =>
    `<td style="padding:0 10px 10px 0;"><a href="${esc(href)}" style="display:inline-block;padding:13px 22px;border-radius:12px;${font}font-size:15px;font-weight:700;text-decoration:none;` +
    (primary ? "background:#1273B0;color:#ffffff;" : "background:#EEF1F4;color:#1E2226;") + `">${esc(label)}</a></td>`;
  const li = (t: string) => `<li style="margin:0 0 6px;">${esc(t)}</li>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(p.first)}'s card</title></head>
<body style="margin:0;padding:0;background:#FAF4E6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF4E6;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#1B2A32;padding:18px 28px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td><img src="${esc(origin)}/assets/brand/logo-email.png" height="34" alt="Chike's Creative Space" style="display:block;border:0;height:34px;"></td>
    <td align="right" style="${font}font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#E2B84A;">Make it real.</td>
  </tr></table>
</td></tr>
<tr><td style="padding:30px 28px 8px;${font}color:#3E464C;">
  <a href="${esc(cardLink)}" style="text-decoration:none;"><img src="${esc(origin)}/assets/email/card/${esc(slug)}.png" width="230" alt="${esc(p.name)}'s business card" style="display:block;margin:0 auto 16px;width:230px;max-width:70%;height:auto;border:0;border-radius:14px;"></a>
  <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto 28px;"><tr>
    <td><a href="${esc(cardLink)}" style="display:inline-block;padding:12px 26px;border-radius:12px;${font}font-size:15px;font-weight:700;text-decoration:none;background:#1273B0;color:#ffffff;">View card</a></td>
  </tr></table>
  <h1 style="margin:0 0 12px;font-size:23px;line-height:1.3;color:#1E2226;">Thanks for scanning my card!</h1>
  <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Chike's Creative Space helps kids turn ideas into creations, creations into discoveries, and discoveries into confidence.</p>
  <p style="margin:0 0 10px;font-size:15px;line-height:1.6;">Chike and friends bring STEAMM to life (science, technology, engineering, art, math and music):</p>
  <ul style="margin:0 0 18px;padding-left:20px;font-size:15px;line-height:1.6;">
    ${li("Online games, activities and lessons for kindergarten to 5th grade")}
    ${li("Picture books, read out loud")}
    ${li("Videos, plus a Creative Studio for art and music")}
    ${li("A free family account with a progress report for each child")}
  </ul>
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    ${btn(origin, "Visit " + site, true)}${btn(yt, "YouTube", false)}${btn(ig, "Instagram", false)}
  </tr></table>
  <p style="margin:8px 0 0;font-size:15px;line-height:1.6;">Questions? Just reply, or write to <a href="mailto:${esc(contact)}" style="color:#1273B0;">${esc(contact)}</a>.</p>
  <p style="margin:24px 0 6px;font-size:15px;line-height:1.6;color:#1E2226;">Best Regards,<br><b>${esc(p.formal)}</b></p>
</td></tr>
<tr><td style="padding:18px 28px 24px;border-top:1px solid #E6DFD0;${font}font-size:12px;line-height:1.7;color:#616A70;">
  Chike's Creative Space, Atlanta, Georgia<br>${esc(address)}<br>
  You got this email because you asked for this card at ${esc(site)}/bizcards/${esc(slug)}. We won't email you again unless you join our news.
</td></tr>
</table>
</td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

  let body: { slug?: string; email?: string; news?: boolean; turnstileToken?: string };
  try { body = await req.json(); } catch (_e) { return json({ ok: false, error: "invalid" }, 400); }
  const slug = String(body.slug ?? "").toLowerCase();
  const email = String(body.email ?? "").trim().toLowerCase();
  const token = String(body.turnstileToken ?? "");
  if (!CARD_PEOPLE[slug]) return json({ ok: false, error: "no_card" }, 404);
  if (email.length > 254 || !EMAIL_RE.test(email)) return json({ ok: false, error: "invalid_email" }, 400);
  if (!token || token.length > 2048) return json({ ok: false, error: "bot_check" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = clientIp(req);

  /* a blocked address or connection gets the same quiet answer as a good one, and nothing is sent */
  const [byEmail, byIp] = await Promise.all([
    db.from("blocked_senders").select("id").eq("data->>email", email).limit(1),
    db.from("blocked_senders").select("id").eq("data->>ip", ip).limit(1),
  ]);
  if ((byEmail.data && byEmail.data.length) || (byIp.data && byIp.data.length)) return json({ ok: true });

  /* Turnstile, for this form only */
  let verify: { success?: boolean; action?: string } = {};
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret: Deno.env.get("TURNSTILE_SECRET") || "", response: token, remoteip: ip }),
    });
    verify = await r.json();
  } catch (_e) { return json({ ok: false, error: "bot_check" }, 502); }
  if (!verify.success || verify.action !== ACTION) return json({ ok: false, error: "bot_check" }, 400);

  /* limits: per connection, per address, and for the whole site */
  const ipKey = await sha256Hex("card|" + ip), emailKey = await sha256Hex("card|" + email);
  for (const [bucket, key, max, secs] of [["card_ip", ipKey, 5, 3600], ["card_email_day", emailKey, 2, 86400], ["card_all_day", "all", 300, 86400]] as [string, string, number, number][]) {
    const { data, error } = await db.rpc("rate_take", { p_bucket: bucket, p_key: key, p_max: max, p_window_seconds: secs });
    if (error) return json({ ok: false, error: "busy" }, 500);
    if (data === false) return json({ ok: false, error: "too_many" }, 429);
  }

  /* the postal address must be in Brand settings, as for every marketing email */
  const { data: meta } = await db.from("meta").select("data").eq("id", "global").maybeSingle();
  const brand = (((meta?.data as Record<string, unknown> | undefined)?.brand) ?? {}) as Brand;
  if (!String(brand.postalAddress || "").trim()) return json({ ok: false, error: "not_ready" }, 503);

  const origin = (Deno.env.get("SITE_URL") || "https://www.chikescreativespace.com").replace(/\/+$/, "");
  const p = CARD_PEOPLE[slug];
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("RESEND_FROM"), to: email, replyTo: String(brand.email || "info@chikescreativespace.com"),
      subject: `${p.first}'s card from Chike's Creative Space`, html: cardEmailHtml(slug, brand, origin),
    }),
  });
  if (!res.ok) return json({ ok: false, error: "send_failed" }, 502);

  const id = "card-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  await db.from("card_requests").insert({ id, data: { email, card: slug, news: !!body.news, at: new Date().toISOString(), ip: ipKey } });
  return json({ ok: true });
});

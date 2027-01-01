// Chike's Creative Space - notify Edge Function
//
// TRANSACTIONAL mail only - never commercial/marketing mail. Under
// CAN-SPAM, a message's primary purpose decides which rules apply, and
// mixing the two categories in one code path is exactly how a
// transactional message accidentally ends up needing (and missing) an
// unsubscribe link and a postal address, or how a promotional one
// accidentally skips them. Keep it that way: sends two kinds of email via
// Resend, both automatic responses to an action the recipient just took,
// neither one advertising anything -
//   - a new-ticket alert to the site's own inbox, whenever a row lands in
//     support_tickets (the Grown-Ups contact form and the business inquiry
//     form both write there) - an internal notification, not sent to a
//     member of the public at all
//   - a welcome email to a new subscriber, whenever a row lands in
//     subscribers (the newsletter form) - confirms the subscription
//     action itself, nothing more; the moment a "welcome" email starts
//     advertising specific content or products, it stops being
//     transactional and belongs in send-newsletter/emailShell() instead.
//     The welcome email still ends with the same footer as every newsletter
//     (website, contact address, postal address, why they are receiving it,
//     Family Portal link and an unsubscribe link) - see subscriberFooter()
//     below. Compliance review 2026-12-31 (owner OK): the postal address is
//     always printed (no address on file, no welcome: it is logged instead),
//     the unsubscribe link is the same signed one-click link as a
//     newsletter's (/unsubscribe/<id>/<signature>, signed with
//     PORTAL_LINK_SECRET exactly as _shared/portal.ts signUnsubscribe does),
//     and there is no "If this wasn't you" line, since the family has
//     already confirmed by the time this goes out.
//
// The actual marketing/commercial path lives entirely elsewhere - see
// send-newsletter and send-scheduled-newsletters (Resend batch sends
// through index.html's emailShell() template). Keep the footer lines here
// in step with emailShell()'s footer.
//
// This function is never called from index.html. It is called from inside
// Postgres itself, by the two AFTER INSERT triggers appended to
// migration.sql (search that file for "notify Edge Function triggers") -
// see that block for exactly how each insert reaches this function.
//
// Deploy: npx supabase functions deploy notify
// Secrets this needs (Studio -> Edge Functions -> notify -> Secrets, or the
// CLI - see the deployment notes handed to the user, not committed here):
//   RESEND_API_KEY     - from resend.com, once your sending domain is verified
//   RESEND_FROM         - the verified "from" address, e.g. hello@chikescreativespace.com
//   ADMIN_NOTIFY_EMAIL  - where new-ticket alerts are sent (defaults to RESEND_FROM if unset)
//   PORTAL_LINK_SECRET  - the same secret the portal function checks unsubscribe links with
//                          (without it the link is the plain one, and the page asks for the email)
//   WEBHOOK_SECRET       - a random string you make up; must match the one
//                          baked into the trigger SQL, so nothing but that
//                          trigger can ever call this function successfully

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

async function sendEmail(to: string, subject: string, html: string, replyTo?: string) {
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
  const RESEND_FROM = Deno.env.get("RESEND_FROM")!;
  const payload: Record<string, unknown> = { from: RESEND_FROM, to, subject, html };
  // So "Reply" in the admin's own inbox goes to the visitor who actually
  // wrote in, not back to the site's own no-reply-style sending address.
  if (replyTo) payload.replyTo = replyTo;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Resend ${res.status}: ${detail}`);
  }
}

function escapeHtml(s: string) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** The subscriber's one-click unsubscribe link, signed like a newsletter's: HMAC-SHA256 of "unsubscribe|<id>" with
    PORTAL_LINK_SECRET, base64url without padding (the same as _shared/portal.ts signUnsubscribe, which the portal
    function checks). Without the secret it is the plain link, and the page asks for the email address. */
async function unsubscribeLink(siteOrigin: string, subscriberId: string): Promise<string> {
  const base = `${siteOrigin}/#/unsubscribe/${encodeURIComponent(subscriberId)}`;
  const secret = Deno.env.get("PORTAL_LINK_SECRET") ?? "";
  if (secret.length < 24) return base;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode("unsubscribe|" + subscriberId)));
  let s = "";
  for (const b of sig) s += String.fromCharCode(b);
  return base + "/" + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** The footer under every email a subscriber receives - the same lines as the
    newsletter footer (emailShell() in index.html). The site, contact address and
    postal address come from Admin -> Settings -> Brand settings (meta "global"),
    so there is one place to change them. Returns null when no postal address is on file (or the settings cannot
    be read): the footer always prints one, so the caller sends nothing rather than a footer without it. */
async function subscriberFooter(subscriberId: string): Promise<string | null> {
  const siteOrigin = (Deno.env.get("SITE_URL") || "https://www.chikescreativespace.com").replace(/\/+$/, "");
  let brand: Record<string, unknown> = {};
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data } = await db.from("meta").select("data").eq("id", "global").maybeSingle();
    brand = ((data?.data as Record<string, unknown> | undefined)?.brand ?? {}) as Record<string, unknown>;
  } catch (_e) {
    // no settings: no postal address, so no footer (see below)
  }
  const site = String(brand.site || "www.chikescreativespace.com");
  const contact = String(brand.email || "info@chikescreativespace.com");
  const address = String(brand.postalAddress || "").trim();
  if (!address) return null;
  // "For the latest updates, follow us on ..." - the same fixed row as the newsletter footer (emailFollowBlock() in index.html).
  const follow = ([["YouTube", brand.youtube, "social-youtube.png"], ["Facebook", brand.facebook, "social-facebook.png"], ["Instagram", brand.instagram, "social-instagram.png"]] as [string, unknown, string][])
    .filter((l) => String(l[1] ?? "").startsWith("https://"));
  const followHtml = follow.length
    ? `<p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#1E2226;">For the latest updates, follow us on</p>` +
      `<p style="margin:0 0 22px;">` + follow.map((l) =>
        `<a href="${escapeHtml(String(l[1]))}" style="display:inline-block;margin:4px 9px;color:#1E2226;font-size:14px;font-weight:700;text-decoration:none;">` +
        `<img src="${escapeHtml(siteOrigin)}/assets/brand/${l[2]}" width="32" height="32" alt="" style="vertical-align:middle;border:0;margin-right:8px;">${l[0]}</a>`).join("") + `</p>`
    : "";
  const unsubscribe = subscriberId ? await unsubscribeLink(siteOrigin, subscriberId) : siteOrigin;
  const line = "margin:0 0 6px;";
  return `<div style="margin-top:28px;padding-top:18px;border-top:1px solid #dddddd;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.7;color:#5B6673;text-align:center;">` +
    followHtml +
    `<p style="${line}"><a href="${escapeHtml(siteOrigin)}" style="color:#1E2226;font-weight:700;text-decoration:none;">${escapeHtml(site)}</a></p>` +
    `<p style="${line}">Questions? <a href="mailto:${escapeHtml(contact)}" style="color:#1E2226;">${escapeHtml(contact)}</a></p>` +
    `<p style="${line}font-weight:700;">${escapeHtml(address)}</p>` +
    `<p style="${line}">You\u2019re receiving this because you made a free family account on Chike\u2019s Creative Space.</p>` +
    `<p style="${line}"><a href="${escapeHtml(siteOrigin)}/family" style="color:#1E2226;font-weight:700;">Family Portal</a> &ndash; stories, videos and games that come with your free family account</p>` +
    `<p style="margin:0;"><a href="${escapeHtml(unsubscribe)}" style="color:#5B6673;text-decoration:underline;">Unsubscribe</a></p>` +
    `</div>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // The one thing standing between this function and anyone on the open
  // internet: a shared secret only the trigger SQL and this function know,
  // never sent to or readable from the browser.
  const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET")!;
  const suppliedSecret = req.headers.get("x-webhook-secret") ?? "";
  if (!WEBHOOK_SECRET || suppliedSecret !== WEBHOOK_SECRET) {
    return json({ error: "Not authorized" }, 401);
  }

  let body: { table?: string; record?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }
  const table = body.table;
  const record = body.record ?? {};

  try {
    if (table === "support_tickets") {
      const adminTo = Deno.env.get("ADMIN_NOTIFY_EMAIL") || Deno.env.get("RESEND_FROM")!;
      const from = String(record.from ?? "contact");
      const subject = String(record.subject ?? "(no subject)");
      const msgBody = String(record.body ?? "");
      const replyEmail = String(record.email ?? "");
      const type = String(record.type ?? "");
      // submit-ticket sets this when its self-harm word list matches -
      // see supabase/functions/submit-ticket/index.ts. Never blocked or
      // rejected there, just flagged, so the alert email needs to say so
      // plainly rather than reading like any other contact message.
      const flagged = Boolean(record.flagged);
      const flagReason = String(record.flagReason ?? "");
      const kindLabel = from === "business" ? "business inquiry" : from === "report" ? "problem report" : "contact";
      await sendEmail(
        adminTo,
        (flagged ? "URGENT - please review: " : `New ${kindLabel} message: `) + subject,
        (flagged
          ? `<p style="background:#fdecea;color:#b00;font-weight:bold;padding:10px;border-radius:6px">` +
            escapeHtml(flagReason || "This message was automatically flagged for possible self-harm language.") +
            `</p>`
          : "") +
          `<p><b>From:</b> ${escapeHtml(replyEmail)}</p>` +
          (type ? `<p><b>Type:</b> ${escapeHtml(type)}</p>` : "") +
          `<p><b>Subject:</b> ${escapeHtml(subject)}</p>` +
          `<p>${escapeHtml(msgBody).replace(/\n/g, "<br>")}</p>` +
          `<p style="color:#888;font-size:.85em">Reply directly to this email to write back to ${escapeHtml(replyEmail)}, or open /admin/support.</p>`,
        replyEmail
      );
      return json({ ok: true, sent: "ticket-alert" });
    }

    if (table === "subscribers") {
      // An address that has not been confirmed yet gets no welcome: the only email it should get is the
      // confirm link from the portal function. The welcome goes out when it is confirmed (see
      // supabase/double-opt-in.sql, which fires this function again at that moment).
      if (String(record.status ?? "") === "pending") return json({ ok: true, sent: "none", reason: "not confirmed yet" });
      const to = String(record.email ?? "");
      if (!to) return json({ error: "No email on this record" }, 400);
      const footer = await subscriberFooter(String(record.id ?? ""));
      if (!footer) {
        // every email to a family prints the postal address; without one on file, send nothing and say so in the logs
        console.error("notify: welcome not sent, no postal address in Admin -> Settings -> Brand settings");
        return json({ ok: true, sent: "none", reason: "no postal address on file" });
      }
      await sendEmail(
        to,
        "Welcome to Chike's Creative Space",
        `<p>Thanks for joining Chike's Creative Space! You'll hear from us when a new episode, activity, or story goes up.</p>` +
          footer
      );
      return json({ ok: true, sent: "welcome" });
    }

    return json({ error: `Unknown table: ${table}` }, 400);
  } catch (err) {
    // Never let a Resend failure show up as a broken insert to the visitor -
    // this function's caller (the trigger, see migration.sql) doesn't roll
    // the insert back on a non-2xx response either way, but log clearly so
    // a silent email failure doesn't stay silent.
    console.error("notify failed:", err);
    return json({ error: (err as Error).message }, 500);
  }
});

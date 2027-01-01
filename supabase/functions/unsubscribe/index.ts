// Chike's Creative Space - unsubscribe Edge Function: the one-click link in a newsletter's List-Unsubscribe header
// (compliance review 2026-12-31; the headers come from _shared/list-unsubscribe.ts).
//
//   POST ?id=<subscriber id>&sig=<signature>   (RFC 8058: body "List-Unsubscribe=One-Click", sent by Gmail, Yahoo,
//        Apple Mail and others when the person presses the mail app's own Unsubscribe button)
//        A good signature takes the address off the list at once, the same way the footer link does:
//        unsubscribe_newsletter() (a no-op when already off the list): newsletters stop, the family account and its
//        sign-ins stay (compliance review 2026-12-31). -> 200
//        A missing or wrong signature changes nothing. -> 400
//   GET  the same address opened in a browser (some mail apps do that instead): never unsubscribes by itself, since
//        link scanners open links too. It sends the person to the site's own unsubscribe page for this
//        subscriber, which asks for one click. -> 303
//
// Only the signature decides: it is made for one subscriber id with PORTAL_LINK_SECRET, so knowing an id is not
// enough. The answer is the same whether or not the id is on the list.
// Deploy with verify_jwt off (a mail app sends no Supabase key).
// Needs: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PORTAL_LINK_SECRET, SITE_URL (optional).

import { createClient } from "jsr:@supabase/supabase-js@2";
import { unsubscribeSig } from "../_shared/list-unsubscribe.ts";

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** The same length and the same bytes, compared without stopping early. */
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const id = (url.searchParams.get("id") ?? "").trim();
  const sig = (url.searchParams.get("sig") ?? "").trim();
  const secret = Deno.env.get("PORTAL_LINK_SECRET") ?? "";
  const siteOrigin = (Deno.env.get("SITE_URL") || "https://www.chikescreativespace.com").replace(/\/+$/, "");

  if (req.method === "GET") {
    const to = id && id.length <= 80
      ? `${siteOrigin}/#/unsubscribe/${encodeURIComponent(id)}${sig && sig.length <= 100 ? "/" + encodeURIComponent(sig) : ""}`
      : siteOrigin;
    return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store" } });
  }
  if (req.method !== "POST") return text("Method not allowed", 405);

  if (!id || id.length > 80 || !sig || sig.length > 100 || secret.length < 24) return text("This unsubscribe link is not valid.", 400);
  if (!sameText(await unsubscribeSig(secret, id), sig)) return text("This unsubscribe link is not valid.", 400);

  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await db.rpc("unsubscribe_newsletter", { target_id: id });
    if (error) throw new Error(error.message);
    return text("You are unsubscribed. You will not get any more newsletters from Chike's Creative Space. Your free family account stays.", 200);
  } catch (e) {
    console.error("unsubscribe:", e instanceof Error ? e.message : e);
    return text("Something went wrong. Please try the Unsubscribe link at the bottom of the email.", 500);
  }
});

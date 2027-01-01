// Chike's Creative Space - the List-Unsubscribe headers on every newsletter (compliance review 2026-12-31, owner:
// "add the List-Unsubscribe header to newsletters"). Gmail and Yahoo ask bulk senders for these (RFC 2369 and
// RFC 8058): the mail app shows its own "Unsubscribe" button next to the sender, and pressing it POSTs
// "List-Unsubscribe=One-Click" to the link below, which takes the address off the list at once.
//
// The link points at the unsubscribe Edge Function (supabase/functions/unsubscribe), not the site's
// /#/unsubscribe page: the part after # never reaches a server, so a page link cannot take a POST. It carries the
// same signature as the footer link ("unsubscribe|<id>", HMAC-SHA256 with PORTAL_LINK_SECRET, base64url with no
// padding; _shared/portal.ts signUnsubscribe), so it only works for the one address it was sent to.

/** The signature on a subscriber's unsubscribe links. */
export async function unsubscribeSig(secret: string, subscriberId: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode("unsubscribe|" + subscriberId)));
  let s = "";
  for (const b of sig) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** The one-click address for a subscriber: <SUPABASE_URL>/functions/v1/unsubscribe?id=<id>&sig=<sig>. */
export async function oneClickUrl(supabaseUrl: string, secret: string, subscriberId: string): Promise<string> {
  const base = supabaseUrl.replace(/\/+$/, "") + "/functions/v1/unsubscribe";
  return `${base}?id=${encodeURIComponent(subscriberId)}&sig=${encodeURIComponent(await unsubscribeSig(secret, subscriberId))}`;
}

/** The headers to put on one recipient's newsletter, for Resend's `headers` field. Empty without the link secret
    (or the project address): a header whose link cannot work is worse than none. */
export async function listUnsubscribeHeaders(supabaseUrl: string, secret: string, subscriberId: string): Promise<Record<string, string>> {
  if (!supabaseUrl || secret.length < 24 || !subscriberId) return {};
  return {
    "List-Unsubscribe": `<${await oneClickUrl(supabaseUrl, secret, subscriberId)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

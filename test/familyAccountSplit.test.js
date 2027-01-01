// Stopping emails and deleting a family account are two different things (compliance review 2026-12-31, owner
// 2027-01-01: "go with your picks and build it"): the join forms ask for the newsletter separately, unsubscribing
// keeps the account, and the Family Portal's Your account can erase everything straight away.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../supabase/family-account-split.sql", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const fnBody = (name) => sql.split("function public." + name)[1].split("\n$$;")[0];
const jsBody = (name) => html.split("function " + name + "(")[1].split("\n}\n")[0];

describe("the database side", () => {
  it("stopping emails only turns the newsletter off: the account, its status and its sign-ins stay", () => {
    const un = fnBody("unsubscribe_newsletter(target_id text)");
    expect(un).toContain("jsonb_build_object('newsletter', false, 'newsletterOffAt', now(), 'updatedAt', now())");
    expect(un).not.toMatch(/delete from/i);
    expect(un).not.toContain("jsonb_build_object('status'");   // it reads the status, never changes it
  });

  it("deleting erases the sign-ins first, then the rows without a foreign key, then the family (the cascades take the rest)", () => {
    const del = fnBody("delete_family_account(target_id text)");
    const at = (s) => { const i = del.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    const sessions = at("delete from portal_sessions where subscriber_id = target_id;");
    at("delete from portal_tokens where subscriber_id = target_id or email_hash in (v_hash, 'code:' || v_hash);");
    at("delete from tv_links where paired_by = target_id;");
    at("delete from card_requests where lower(data->>'email') = sub_email;");
    at("delete from kiosk_email_sends where hash = encode(sha256(convert_to('kiosk|' || sub_email, 'UTF8')), 'hex');");
    at("delete from support_tickets where lower(coalesce(data->>'email', '')) = sub_email;");
    const family = at("delete from subscribers where id = target_id;");
    expect(sessions).toBeLessThan(family);
    // the live database has no notifications table: neither function writes to it
    expect(sql).not.toMatch(/insert into notifications/);
  });

  it("neither can be called through the API", () => {
    expect(sql).toContain("revoke execute on function public.unsubscribe_newsletter(text) from public, anon, authenticated;");
    expect(sql).toContain("revoke execute on function public.delete_family_account(text) from public, anon, authenticated;");
    expect((sql.match(/security definer set search_path = public/g) || []).length).toBe(2);
  });
});

describe("the join forms", () => {
  it("ask for the account and the newsletter as two choices, the newsletter one never ticked", () => {
    const box = jsBody("adultCheckHTML");
    expect(box).toContain('name="adult" required>');
    expect(box).toContain('name="newsletter">');
    expect(box).not.toContain("checked");
    const send = html.split('if (act === "newsletter-submit"){')[1].split("\n  }\n")[0];
    expect(send).toContain('newsletter: !!(form.elements["newsletter"] && form.elements["newsletter"].checked),');
  });
});

describe("the Family Portal's Your account", () => {
  it("shows both boxes to a signed-in family, never to an admin preview", () => {
    expect(jsBody("viewNewsletter")).toContain(': portalAccountHTML());');   // My Account, its own page (2027-01-01); an admin sees a note
    const acct = jsBody("portalAccountHTML");
    expect(acct).toContain('<h3 id="acct-news-title">Newsletter emails</h3>');
    expect(acct).toContain("<h3>Delete family account</h3>");
    expect(acct).toContain('data-act="account-newsletter"');
    expect(acct).toContain("Type your email address to confirm.");
  });

  it("deletes only after the account's own email is typed, and the server checks it again", () => {
    const del = html.split('if (act === "account-delete-confirm"){')[1].split("\n  }\n")[0];
    expect(del).toContain("email.toLowerCase() !== P.email.toLowerCase()");
    expect(del).toContain('portalCall("delete_account", { session: P.session || portalSavedSession(), email: email })');
    expect(del).toContain('portalSaveSession(""); progressForget();');
  });

  it("stopping emails from the footer keeps the family signed in", () => {
    const foot = html.split('if (act === "portal-unsubscribe"){')[1].split("\n  }\n")[0];
    expect(foot).not.toContain("portalSignOut();\n      toast(\"You’re unsubscribed");
    expect(foot).toContain("Your family account stays.");
  });

  it("the Privacy Policy says how both work", () => {
    expect(html).toContain("Stopping newsletter emails changes only the emails. The family account, the children's work and sign-in stay.");
    expect(html).toContain("Deleting your family account (My Account, in the Family Portal) erases it straight away");
    expect(html).not.toContain("Leaving the mailing list deletes the account's Art Space pictures and ends sign-in.");
  });
});

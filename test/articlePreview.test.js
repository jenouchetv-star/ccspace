import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* Draft article previews behind a PIN, and links inside article paragraphs (owner, 2026-12-10) */
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sql = readFileSync(new URL("../supabase/article-share.sql", import.meta.url), "utf8");

/* the source of one top-level function in index.html */
const fnSource = name => {
  const start = html.indexOf("\nfunction " + name + "(");
  expect(start).toBeGreaterThan(0);
  return html.slice(start, html.indexOf("\n}\n", start) + 3);
};
const E = v => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const articleLinksHTML = new Function(fnSource("articleLinksHTML") + "\nreturn articleLinksHTML;")();
const parseRoute = new Function("CREATE_NAV", "STUDIO_APPS", fnSource("parseRoute") + "\nreturn parseRoute;")([], []);
const articlePreviewProblem = new Function(fnSource("articlePreviewProblem") + "\nreturn articlePreviewProblem;")();

describe("links in article paragraphs", () => {
  it("turns [words](/page) into a link to that page of the site", () => {
    expect(articleLinksHTML(E("Our [screen-free games](/play/offline) each come with a printable")))
      .toBe('Our <a href="#/play/offline">screen-free games</a> each come with a printable');
  });
  it("links only addresses on this site", () => {
    for (const s of ["[x](https://example.com)", "[x](javascript:alert(1))", "[x](//evil.com)", "[x](/a b)"]){
      expect(articleLinksHTML(E(s))).not.toContain("<a ");
    }
  });
  it("keeps the words escaped", () => {
    expect(articleLinksHTML(E("[<b>hi</b>](/play)"))).toBe('<a href="#/play">&lt;b&gt;hi&lt;/b&gt;</a>');
  });
});

describe("the preview page", () => {
  it("lives at /preview/<article id>", () => {
    expect(parseRoute("/preview/art-active-play")).toEqual({ name: "article-preview", params: { id: "art-active-play" }, query: {} });
    expect(parseRoute("/preview").name).toBe("preview");
  });
  it("is kept out of search engines", () => {
    expect(html).toMatch(/\^\\\/\(admin\|newsletter\|family\|card\|bizcards\|preview\)/);
  });
  it("explains each refusal in plain words", () => {
    expect(articlePreviewProblem("wrong_pin")).toMatch(/PIN didn't work/);
    expect(articlePreviewProblem("used_up")).toMatch(/used up/);
    expect(articlePreviewProblem("slow")).toMatch(/Wait 10 minutes/);
    expect(articlePreviewProblem(undefined)).toMatch(/Check your connection/);
  });
  it("skips the view count, Share button and Read next", () => {
    const page = fnSource("articlePageHTML");
    expect(page).toContain("const others = preview ? []");
    expect(page).toContain('const shareBtn = preview ? ""');
    expect(fnSource("viewArticlePreview")).not.toContain("noteView");
  });
});

describe("supabase/article-share.sql", () => {
  it("lets visitors read published articles only, without calling the admin check they may not run", () => {
    const anon = sql.match(/create policy "public read" on public\.articles for select to anon\s+using \(([^;]+)\);/);
    expect(anon && anon[1]).toBe("(data ->> 'status') = 'published'");
    expect(sql).not.toMatch(/to anon, authenticated\s+using \(\(data ->> 'status'\) = 'published' or/);
  });
  it("never shows the PIN hash, and counts a use only after the PIN matches", () => {
    expect(sql).toContain("grant select (article_id, uses, max_uses, fails, created_at, updated_at) on public.article_shares to authenticated");
    const fn = sql.slice(sql.indexOf("function public.article_preview"));
    expect(fn.indexOf("'wrong_pin'")).toBeLessThan(fn.indexOf("set uses = uses + 1"));
    expect(fn).toContain("if s.uses >= s.max_uses or s.fails >= 50 then return jsonb_build_object('error', 'used_up')");
    expect(fn).toContain("public.rate_take('article-preview', ip, 10, 600)");
  });
  it("lets only admins set a PIN", () => {
    expect(sql).toContain("revoke all on function public.article_share_set(text, text, int) from public, anon;");
    expect(sql).toMatch(/article_share_set[\s\S]*if not public\.is_active_admin\(\) then raise exception/);
  });
});

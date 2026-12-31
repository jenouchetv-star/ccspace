// Site friction, part 2 (owner, 2026-12-31): "Who's creating today?" as a bottom sheet on phones that stops popping up
// once dismissed, and the Join / Contact / Business inquiries / Report a problem forms keep what was typed.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => { const i = index.indexOf("function " + name + "("); return index.slice(i, index.indexOf("\n}\n", i)); };
const formBranch = (act, next) => index.split('if (act === "' + act + '"){')[1].split('if (act === "' + next + '"){')[0];

/* the form-draft helpers, run for real against a stand-in localStorage */
function draftKit(store){
  const src = index.slice(index.indexOf("const FORM_DRAFT_KINDS"), index.indexOf("document.addEventListener(\"input\", (e) => {\n  const t = e.target;\n  if (!t || !t.closest || FORM_DRAFT_FIELDS"));
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { throw new Error("never clear()"); }
  };
  return new Function("localStorage", "document", "undoToast",
    src + "\nreturn { formDraftKind, formDraftBoxes, formDraftRead, formDraftWrite, formDraftClear, formDraftSave };")(localStorage, {}, () => {});
}
const box = (name, type, value, tag) => ({ name, type, value: value || "", tagName: tag || (type === "textarea" ? "TEXTAREA" : "INPUT") });
const form = (act, els) => ({ getAttribute: (a) => (a === "data-act" ? act : null), elements: Object.fromEntries(els.map(e => [e.name, e])) });

describe("form drafts", () => {
  it("knows the four forms and nothing else", () => {
    const k = draftKit({});
    expect(k.formDraftKind(form("newsletter-submit", []))).toBe("join");
    expect(k.formDraftKind(form("ticket-submit", []))).toBe("contact");
    expect(k.formDraftKind(form("business-ticket-submit", []))).toBe("business");
    expect(k.formDraftKind(form("report-problem-submit", []))).toBe("report");
    expect(k.formDraftKind(form("newsletter-code", []))).toBe("");
    expect(k.formDraftKind(form("portal-unsubscribe", []))).toBe("");
  });
  it("keeps only the name, email and message boxes: never a password, a code, a subject or a hidden box", () => {
    const store = {};
    const k = draftKit(store);
    k.formDraftSave(form("ticket-submit", [
      box("subject", "text", "Hi"), box("email", "email", "pat@school.org"), box("body", "textarea", "A question about Shapes"),
      box("code", "text", "123456"), box("website", "text", "spam"), box("password", "password", "secret")
    ]));
    expect(JSON.parse(store.ccs_form_draft_contact)).toEqual({ email: "pat@school.org", body: "A question about Shapes" });
    const store2 = {};
    draftKit(store2).formDraftSave(form("newsletter-submit", [box("name", "password", "secret"), box("email", "hidden", "x@y.z")]));
    expect(store2).toEqual({});
  });
  it("reads back, skips broken data, and forgets on clear (only its own key)", () => {
    const store = { other: "keep", ccs_form_draft_report: JSON.stringify({ body: "Broke", email: "", code: "999999" }), ccs_form_draft_join: "{bad" };
    const k = draftKit(store);
    expect(k.formDraftRead("report")).toEqual({ body: "Broke" });
    expect(k.formDraftRead("join")).toBe(null);
    expect(k.formDraftRead("business")).toBe(null);
    k.formDraftClear("report");
    expect(store).toEqual({ other: "keep", ccs_form_draft_join: "{bad" });
  });
  it("removes the draft when every box is emptied", () => {
    const store = { ccs_form_draft_business: JSON.stringify({ body: "x" }) };
    draftKit(store).formDraftWrite("business", { body: "  ", email: "" });
    expect(store).toEqual({});
  });
  it("saves half a second after typing stops, and puts drafts back into drawn forms with a Clear link", () => {
    expect(index).toContain("FORM_DRAFT_TIMERS[kind] = setTimeout(() => formDraftSave(form), 500);");
    const r = fn("formDraftRestore");
    expect(r).toContain("Draft restored.");
    expect(r).toContain('class="draft-note__clear">Clear</button>');
    expect(r).toContain("!String(el.value || \"\").trim()");     /* never over something already typed */
    expect(r).toContain('undoToast("Draft cleared"');
    expect(index).not.toMatch(/localStorage\.clear\(\)/);
  });
  it("forgets the draft only after a successful send", () => {
    const join = formBranch("newsletter-submit", "portal-unsubscribe");
    expect(join.indexOf('formDraftClear("join")')).toBeGreaterThan(join.indexOf("if (!sent || !sent.ok)"));
    const biz = formBranch("business-ticket-submit", "ticket-submit");
    expect(biz).toContain('if (error){ joinFieldError(form, error); return; }\n    formDraftClear("business");');
    const contact = formBranch("ticket-submit", "report-problem-submit");
    expect(contact).toContain('if (error){ joinFieldError(form, error); return; }\n    formDraftClear("contact");');
    const report = formBranch("report-problem-submit", "block-sender");
    expect(report).toContain('if (error){ joinFieldError(form, error); return; }\n    formDraftClear("report");');
  });
  it("styles Clear as a blue 44px link", () => {
    expect(index).toMatch(/\.draft-note__clear\{[^}]*min-height:44px[^}]*color:#1273B0/);
  });
});

describe("Who's creating today? on phones and the nagging", () => {
  it("is a bottom sheet up to 767px, only for the picker (not the quiz card)", () => {
    const css = index.slice(index.indexOf(".who__grab, .who__close{ display:none; }"), index.indexOf("/* \"We made it!\" under an activity's steps */"));
    expect(css).toContain("@media (max-width:767px){");
    expect(css).toContain("#who-root .who__card{");
    expect(css).toContain("animation:who-sheet-up .34s var(--mo-ease-out) both;");
    expect(css).toMatch(/#who-root \.who__close\{[^}]*width:44px; height:44px;/);
    expect(css).toContain("@media (max-width:767px) and (prefers-reduced-motion: reduce){");
    expect(css).not.toMatch(/\.quiz/);
  });
  it("has a grab handle and a close button in the card", () => {
    const h = fn("progressWhoHTML");
    expect(h).toContain('<div class="who__grab" aria-hidden="true"></div>');
    expect(h).toContain('class="who__close" data-who-close aria-label="Close"');
  });
  it("backdrop, Escape, the close button and a drag down all count as dismissed", () => {
    const o = fn("openWhoIsPlaying");
    expect(o).toContain("const dismiss = () => { whoSetDismissed(true); done(); };");
    expect(o).toContain("if (ev.target === box) dismiss();");
    expect(o).toContain('if (ev.key === "Escape"){ ev.stopPropagation(); dismiss(); return; }');
    expect(o).toContain('if (ev.target.closest("[data-who-close]")){ dismiss(); return; }');
    expect(o).toContain("whoSheetDrag(box, dismiss);");
    expect(o).toContain("whoSetDismissed(false);");
  });
  it("doesn't open by itself again this visit once dismissed; the name tag and We made it! still open it", () => {
    const r = fn("progressRecord");
    expect(r).toContain("if (!o.pressed && whoDismissed()) return;");
    expect(fn("whoSetDismissed")).toContain("sessionStorage.setItem(WHO_DISMISSED_KEY, \"1\")");
    expect(index).toContain('"who-open": () => openWhoIsPlaying(),');
  });
});

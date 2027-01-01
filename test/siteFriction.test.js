// Site friction reducers (owner, 2026-12-31: "extend the friction reducers to the older lessons too and to other parts of
// the site to improve usability"): Keep going on Lessons, Undo instead of "are you sure?", one save status line in the
// Family Portal's child forms, problems written under the box they are about, and 44px targets.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fn = (name) => { const i = index.indexOf("function " + name + "("); return index.slice(i, index.indexOf("\n}\n", i)); };
const handler = (act) => { const i = index.indexOf('  "' + act + '": '); return index.slice(i, index.indexOf("\n  },\n", i)); };
const formBranch = (act, next) => index.split('if (act === "' + act + '"){')[1].split('if (act === "' + next + '"){')[0];

/* the resume reader, run for real against a stand-in localStorage */
function resumeKit(store, opts){
  const o = Object.assign({ shown: () => true, access: true }, opts);
  const src = index.slice(index.indexOf("const LESSON_RESUME_KEYS"), index.indexOf("/** The row above the subject tabs"));
  const localStorage = { getItem: (k) => (k in store ? store[k] : null) };
  const LESSONS = [
    { id:"tell-time", title:"Tell Time with Chike" },
    { id:"water-cycle-workshop", title:"Water Cycle Workshop" },
    { id:"comic-strip-creator", title:"Comic Strip Creator", account:true },
    { id:"shapes", title:"Shapes with Kiyah" },
    { id:"pattern-parade", title:"Pattern Parade" }
  ];
  return new Function("localStorage", "LESSONS", "lessonShown", "portalHasAccess",
    src + "\nreturn { lessonResumeKey, lessonResumeRead, learnResumes, lessonPartLabel };")(localStorage, LESSONS, o.shown, () => o.access);
}

describe("Keep going on the Lessons page", () => {
  it("sits above the subject tabs", () => {
    const v = fn("viewLearn");
    expect(v).toContain("+ learnResumeHTML()\n    + learnTabsHTML(s ? s.id : \"\")");
  });
  it("reads ccs-<id>-resume, and Water Cycle Workshop's shorter key", () => {
    const k = resumeKit({});
    expect(k.lessonResumeKey("tell-time")).toBe("ccs-tell-time-resume");
    expect(k.lessonResumeKey("water-cycle-workshop")).toBe("ccs-water-cycle-resume");
  });
  it("skips anything that doesn't read, and shows the 3 most recent", () => {
    const k = resumeKit({
      "ccs-tell-time-resume": JSON.stringify({ part: 2, name: "Lock It Together", grade: 2, t: 300 }),
      "ccs-water-cycle-resume": JSON.stringify({ part: 1, band: "2-3", taught: [] }),
      "ccs-comic-strip-creator-resume": JSON.stringify({ part: 0, t: 500 }),
      "ccs-shapes-resume": "{not json",
      "ccs-pattern-parade-resume": JSON.stringify({ part: "x" })
    });
    const list = k.learnResumes();
    expect(list.map(r => r.l.id)).toEqual(["comic-strip-creator", "tell-time", "water-cycle-workshop"]);
    expect(k.lessonPartLabel(list[1])).toBe("Part 3: Lock It Together");
    expect(k.lessonPartLabel(list[2])).toBe("Part 2");
  });
  it("shows only lessons the person can see and open", () => {
    const store = { "ccs-tell-time-resume": JSON.stringify({ part: 0, t: 1 }), "ccs-comic-strip-creator-resume": JSON.stringify({ part: 1, t: 2 }) };
    expect(resumeKit(store, { shown: (l) => l.id !== "tell-time" }).learnResumes().map(r => r.l.id)).toEqual(["comic-strip-creator"]);
    expect(resumeKit(store, { access: false }).learnResumes().map(r => r.l.id)).toEqual(["tell-time"]);
    expect(resumeKit({ "ccs-tell-time-resume": "[1,2]" }).learnResumes()).toEqual([]);
    expect(fn("learnResumes")).toContain("lessonShown(l)");
  });
  it("has a blue Continue pill and an x with Undo on each card", () => {
    const h = fn("learnResumeHTML");
    expect(h).toContain('class="learn-resume__go" data-act="open-lesson"');
    expect(h).toContain('data-act="learn-resume-hide"');
    expect(h).toContain("aria-label=\"Remove ' + E(l.title) + ' from Keep going\"");
    expect(index).toContain(".learn-resume__go{ flex:none; min-height:44px;");
    expect(index).toMatch(/\.learn-resume__go\{[^}]*background:#1273B0/);
    expect(index).toContain(".learn-resume__x{ flex:none; display:grid; place-items:center; width:44px; height:44px;");
    const hide = fn("learnResumeHide");
    expect(hide).toContain("localStorage.removeItem(key)");
    expect(hide).toContain("undoToast(l.title + \" removed from Keep going\"");
    expect(hide).toContain("localStorage.setItem(key, raw)");
    expect(index).toContain('"learn-resume-hide": (el) => learnResumeHide(');
  });
  it("updates when a lesson closes, and an admin can continue a draft", () => {
    expect(fn("closeGameStage")).toContain('if (document.querySelector(".learn-tabs")) learnResumePaint();');
    expect(fn("openLesson")).toContain("if (!l || !lessonShown(l)) return;");
  });
});

describe("Undo instead of are you sure", () => {
  it("has one Undo bar that lasts 5 seconds, with 44px buttons", () => {
    const u = fn("undoToast");
    expect(index).toContain("const UNDO_MS = 5000;");
    expect(u).toContain('class="toast__undo"');
    expect(u).toContain('wrap.querySelectorAll(".toast--undo").forEach(t => t.remove())');
    expect(u).toContain("if (used) return;");
    expect(index).toMatch(/\.toast__undo\{[^}]*min-height:44px[^}]*background:#1273B0/);
    expect(index).toContain(".toast__x{ flex:none; display:grid; place-items:center; width:44px; height:44px;");
  });
  it("removes at once with Undo: cart, history, story builder pages and layers, page lists, portal photos", () => {
    expect(handler("cart-remove")).toContain("undoToast(");
    expect(handler("clear-recent")).toContain('undoToast("History cleared"');
    for (const act of ["story-build-delete-page", "story-build-delete-layer", "page-list-delete-item", "portal-photo-del"]){
      expect(handler(act)).toContain("undoToast(");
      expect(handler(act)).not.toContain("confirmDelete(");
    }
    expect(handler("story-build-delete-page")).toContain('undoToast("Page removed", storyBuilderUndo)');
  });
  it("keeps a real question for a child's whole profile, cloud records and admins", () => {
    expect(fn("progressChildrenHTML")).toContain("This can’t be undone.");
    expect(index).toContain('"progress-remove-yes": (el) => progressRemoveChild(');
    expect(handler("del-record")).toContain("confirmDelete(");
    expect(handler("launch-delete-task")).toContain("confirmDelete(");
  });
});

describe("one save status line in the Family Portal's child forms", () => {
  it("says Saving, then Saved, or the problem with Try again, in the form", () => {
    const c = fn("progressChildrenHTML");
    expect(c).toContain("Saving…</p>");
    expect(c).toContain('class="pr-save pr-save--bad"');
    expect(c).toContain('ic("triangle-alert")');
    expect(c).toContain("Try again</button>");
    expect(c).toContain("status(c.id) + '</form></li>'");
    expect(c).toContain("status(\"\") + '</form></li>'");
    expect(c).not.toContain('<p class="pr-msg" role="alert">');
    const s = fn("progressSaveChild");
    expect(s).not.toContain("toast(");
    expect(s).toContain('text: id ? "Saved" : "Saved. " + name + " is added."');
    expect(s).toContain("Couldn’t save. Check your connection, then try again.");
  });
  it("marks the box a problem is about and puts the cursor back in it", () => {
    const s = fn("progressSaveChild");
    expect(s).toContain('return fix("Type your child’s nickname as one word, up to 24 letters.", "name");');
    expect(s).toContain('return fix("Pick a school grade.", "grade");');
    expect(fn("progressFocusField")).toContain("f.focus()");
    expect(fn("progressChildrenHTML")).toContain("' aria-invalid=\"true\" aria-describedby=\"pr-save-'");
  });
});

describe("problems written under the box", () => {
  it("checks an email box when it is left, without moving the cursor", () => {
    expect(index).toContain('const CHECKED_FORMS = ["newsletter-submit", "ticket-submit", "business-ticket-submit", "report-problem-submit"];');
    expect(index).toContain("if (problem) joinFieldError(form, problem, box, true);");
    expect(fn("joinFieldError")).toContain('if (!noFocus && control && typeof control.focus === "function") control.focus();');
  });
  it("writes contact, business and report problems under their boxes, not in a toast", () => {
    for (const [a, b] of [["ticket-submit", "report-problem-submit"], ["business-ticket-submit", "ticket-submit"], ["report-problem-submit", "block-sender"]]){
      const br = formBranch(a, b);
      expect(br).not.toContain('toast(');
      expect(br).toContain("joinFieldError(form, ");
    }
    expect(formBranch("ticket-submit", "report-problem-submit")).toContain('joinFieldError(form, "Add your message.", form.elements["body"])');
    /* the browser's own bubbles (gone in a moment, away from the box) are off, so these words show instead */
    for (const f of ['data-act="ticket-submit" novalidate>', 'data-act="business-ticket-submit" novalidate>', '<form data-act="report-problem-submit" novalidate>', '<form class="auth__form" data-act="newsletter-code" data-auth="\' + mode + \'" novalidate>'])
      expect(index).toContain(f);
  });
  it("writes a wrong code under the code box", () => {
    const br = formBranch("newsletter-code", "business-ticket-submit");
    expect(br).toContain('joinFieldError(form, "Type the 6 numbers from the email.", codeBox)');
    expect(br).not.toContain('toast("Type the 6 numbers');
  });
  it("keeps the email suggestions loaded", () => {
    expect(index).toContain("email-suggest.js");
  });
});

describe("phones", () => {
  it("lifts the toasts above the bottom bar", () => {
    expect(index).toContain(".toast-wrap{ bottom:calc(18px + var(--bottom-nav-h, 0px));");
  });
});

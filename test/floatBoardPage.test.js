// Float the Board's AR page, /ar/float-the-board/ (owner, 2026-11-30: its own page, no sign-in; mockup parts 3-11):
// only the site's own files at run time, the camera only after the grown-up check, one summary at most and only from a
// child's code or a signed-in device, quiet motion, the service worker letting the page load on its own.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { makeReporter } from "../assets/ar/float-the-board/report.js";
import { makeGrownUpGate } from "../assets/ar/float-the-board/gate.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const page = read("ar/float-the-board/index.html");
const card = read("ar/float-the-board/card.html");
const app = read("assets/ar/float-the-board/app.js");
const sw = read("sw.js");

const summary = (o = {}) => ({
  sessionId: "0f8e2c1a-1b2c-4d5e-8f90-123456789abc", band: "g23", path: "nocam", finished: true,
  concepts: {
    power_ground: { solved: true, own: true, attempts: 2, hints: 0, seconds: 30 },
    resistor: { solved: true, own: true, attempts: 2, hints: 0, seconds: 30 },
    input_output: { solved: true, own: true, attempts: 1, hints: 0, seconds: 5 },
  },
  quiz: { qid: "quiz-g23", given: "Slows the electricity down", correct: true }, ...o,
});

describe("only the site's own files at run time", () => {
  for (const [name, html] of [["the page", page], ["the card", card]]) {
    it(name + " loads scripts only from /assets/", () => {
      const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
      expect(srcs.length).toBeGreaterThan(0);
      for (const s of srcs) expect(s.startsWith("/assets/"), s).toBe(true);
      expect(html).not.toMatch(/<script[^>]*src="https?:/);
      expect(html).not.toMatch(/unpkg|jsdelivr|cdnjs/);
    });
  }
  it("the import map points only at /assets/vendor/", () => {
    const map = JSON.parse(page.split('<script type="importmap">')[1].split("</script>")[0]);
    const targets = Object.values(map.imports);
    expect(targets.length).toBeGreaterThan(1);
    for (const t of targets) expect(t.startsWith("/assets/vendor/"), t).toBe(true);
  });
  it("the app imports only the site's own modules", () => {
    const imports = [...app.matchAll(/(?:import|from)\s*\(?\s*"([^"]+)"/g)].map((m) => m[1]);
    for (const s of imports) expect(/^(\/assets\/|\.\.?\/|three)/.test(s), s).toBe(true);
    expect(app).not.toMatch(/https?:\/\/(?!wdctkfhwygwwulipwnys\.supabase\.co)/);
  });
});

describe("the camera waits for a grown-up", () => {
  it("every camera start goes through afterGrownUpCheck", () => {
    expect(app).toContain("function startCardAR(");
    expect(app).toContain("function startSurfaceAR(");
    const calls = app.split("\n").filter((l) => /\b(startCardAR|startSurfaceAR)\(/.test(l) && !/function (startCardAR|startSurfaceAR)\(/.test(l));
    expect(calls.length).toBeGreaterThan(0);
    for (const l of calls) expect(l, l.trim()).toContain("afterGrownUpCheck(");
    expect(app).not.toMatch(/getUserMedia\(/);
  });
  it("the gate runs the camera only after a right answer, and asks once", async () => {
    const ask = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const gate = makeGrownUpGate({ ask });
    const start = vi.fn(() => "started");
    expect(await gate.afterGrownUpCheck(start)).toBe(null);
    expect(start).not.toHaveBeenCalled();
    expect(await gate.afterGrownUpCheck(start)).toBe("started");
    expect(await gate.afterGrownUpCheck(start)).toBe("started");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(gate.passed).toBe(true);
  });
  it("fallback on camera denied: the card that can't start goes quietly to no camera", () => {
    const fn = app.split("function startCardAR(")[1].split("\nfunction ")[0];
    expect(fn).toContain('fallbackFrom("card"');
    expect(app).toContain("The camera is off for this site. You can still play without it.");
  });
});

describe("one summary, only for a child", () => {
  it("plain QR records nothing: no code and no session sends nothing", () => {
    const post = vi.fn();
    const r = makeReporter({ code: "", session: "", child: "", post });
    expect(r.canSave).toBe(false);
    expect(r.send(summary()).state).toBe("guest");
    expect(post).not.toHaveBeenCalled();
  });
  it("Just me (a session, no child) sends nothing", () => {
    const post = vi.fn();
    expect(makeReporter({ code: "", session: "s".repeat(40), child: "grownup", post }).send(summary()).state).toBe("guest");
    expect(post).not.toHaveBeenCalled();
  });
  it("a child's code sends once, never twice", () => {
    const post = vi.fn(() => Promise.resolve({ ok: true }));
    const r = makeReporter({ code: "a".repeat(32), post, today: () => "2026-11-30" });
    expect(r.send(summary(), { leaving: true }).state).toBe("sent");
    expect(r.send(summary()).state).toBe("already");
    expect(post).toHaveBeenCalledTimes(1);
    const [body, opts] = post.mock.calls[0];
    expect(body).toMatchObject({ action: "ar_summary", code: "a".repeat(32), day: "2026-11-30" });
    expect(body.session).toBeUndefined();
    expect(opts).toEqual({ keepalive: true });
  });
  it("a signed-in device sends with its session and picked child", () => {
    const post = vi.fn(() => Promise.resolve({ ok: true }));
    const child = "11111111-1111-4111-8111-111111111111";
    makeReporter({ session: "s".repeat(40), child, post }).send(summary());
    expect(post.mock.calls[0][0]).toMatchObject({ action: "ar_summary", session: "s".repeat(40), child });
  });
  it("an odd summary is not sent and does not use up the session", () => {
    const post = vi.fn(() => Promise.resolve({ ok: true }));
    const r = makeReporter({ code: "a".repeat(32), post });
    expect(r.send(summary({ band: "k3" })).state).toBe("invalid");
    expect(r.send(summary()).state).toBe("sent");
    expect(post).toHaveBeenCalledTimes(1);
  });
  it("the page sends on finish and when the page goes away after the challenge started", () => {
    expect(app).toContain('addEventListener("pagehide"');
    const leave = app.split('addEventListener("pagehide"')[1].split("});")[0];
    expect(leave).toContain("challengeStarted");
    expect(leave).toContain("leaving: true");
  });
});

describe("quiet, safe and kind", () => {
  it("handles prefers-reduced-motion (no bob, no moving current)", () => {
    expect(page).toContain("@media (prefers-reduced-motion: reduce)");
    expect(app).toContain('matchMedia("(prefers-reduced-motion: reduce)")');
  });
  it("only recorded voice at 80%, no made-up sounds", () => {
    expect(app).not.toMatch(/createOscillator|AudioContext|speechSynthesis/);
    expect(app).toContain("volume = 0.8");
  });
  it("taps only: no drag to turn", () => {
    expect(app).not.toMatch(/pointermove|OrbitControls/);
    expect(page + app).not.toContain("Drag to turn");
  });
  it("has a 5-minute break reminder", () => {
    expect(app).toContain("5 * 60 * 1000");
    expect(app).toContain("Time to rest your eyes and stretch");
  });
  it("never names the real board's maker, no em dashes, no emojis", () => {
    for (const t of [page, card, app]) {
      expect(t).not.toMatch(/raspberry/i);
      expect(t).not.toContain("—");
      expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
  it("says Make it bigger and Print the card on the card path", () => {
    expect(app).toContain("Make it bigger");
    expect(app).toContain("Print the card");
  });
});

describe("the service worker", () => {
  it("lets /ar/float-the-board load as its own page", () => {
    const line = sw.split("\n").find((l) => l.includes("play\\/controller") && l.includes("test(url.pathname)"));
    const re = new RegExp(line.match(/\/(\^.+?)\/\.test\(url\.pathname\)/)[1]);
    expect(re.test("/ar/float-the-board/")).toBe(true);
    expect(re.test("/ar/float-the-board/card.html")).toBe(true);
    expect(re.test("/tv")).toBe(true);
    expect(re.test("/art")).toBe(false);
  });
  it("keeps the page and its files after the first visit", () => {
    expect(sw).toContain('"CACHE_AR"');
    expect(app).toContain('"CACHE_AR"');
  });
});

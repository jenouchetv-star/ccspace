// The camera relay for sealed games (index.html): pictures go only to the frame that asked, and only while it still
// holds the page it asked from (compliance review 2026-12-31). A sealed frame has no origin to address, so postMessage
// says "*"; what keeps pictures in the game is that the relay stops the moment the frame loads anything else.
// Runs the real relay code from index.html against small stand-ins for the page, the frame and the camera.
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const from = html.indexOf("const FRAME_LOADS = new WeakMap();");
const stopAt = html.indexOf('else if (d.ccsCamera === "stop" && CamRelay.win === ev.source) camRelayStop();', from);
const src = html.slice(from, html.indexOf("\n});\n", stopAt) + 5);

let env;
function setup() {
  const docListeners = [], winListeners = [];
  const tracks = [];
  let tick = null;
  const env = {
    sent: [], tracks, gumCalls: 0, confirm: async () => true,
    tick: () => tick && tick(),
    frames: [],
    frame(attrs = { srcdoc: "<p>game</p>" }) {
      const win = { postMessage: (m) => env.sent.push(m) };
      const f = { tagName: "IFRAME", isConnected: true, contentWindow: win, attrs: { sandbox: "allow-scripts", ...attrs },
        getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } };
      env.frames.push(f);
      return f;
    },
    load(f) { for (const l of docListeners) if (l.type === "load") l.fn({ target: f }); },
    message(f, data) { for (const l of winListeners) l({ data, source: f.contentWindow }); },
    flush: () => new Promise((r) => setTimeout(r, 0)),
  };
  const document = {
    addEventListener: (type, fn) => docListeners.push({ type, fn }),
    querySelectorAll: (sel) => (sel === "iframe[sandbox]" ? env.frames : []),
    createElement: () => ({ muted: false, playsInline: false, setAttribute() {}, readyState: 0, videoWidth: 640, videoHeight: 480,
      play() { this.readyState = 2; return Promise.resolve(); } }),
  };
  const window = { addEventListener: (type, fn) => { if (type === "message") winListeners.push(fn); }, createImageBitmap: true };
  const navigator = { mediaDevices: { getUserMedia: async () => {
    env.gumCalls++; const t = { stopped: false, stop() { this.stopped = true; } }; tracks.push(t); return { getTracks: () => [t] };
  } } };
  const createImageBitmap = async () => ({ closed: false, close() { this.closed = true; } });
  const setInterval = (fn) => { tick = fn; return 1; };
  const clearInterval = () => { tick = null; };
  new Function("document", "window", "navigator", "createImageBitmap", "setInterval", "clearInterval", "env",
    src + "\ncamRelayConfirm = () => env.confirm();")(document, window, navigator, createImageBitmap, setInterval, clearInterval, env);
  return env;
}

const frames = (e) => e.sent.filter((m) => m.ccsCameraFrame);
const said = (e) => e.sent.filter((m) => m.ccsCamera).map((m) => m.ccsCamera);

beforeEach(() => { env = setup(); });

describe("the camera relay", () => {
  it("sends pictures to the game that asked, one after each 'next'", async () => {
    const f = env.frame();
    env.load(f);
    env.message(f, { ccsCamera: "start" });
    await env.flush(); await env.flush();
    expect(said(env)).toEqual(["asking", "started"]);
    env.tick(); await env.flush();
    env.tick(); await env.flush();                       // waiting for 'next': no second picture yet
    expect(frames(env)).toHaveLength(1);
    env.message(f, { ccsCamera: "next" });
    env.tick(); await env.flush();
    expect(frames(env)).toHaveLength(2);
  });

  it("stops the camera the moment the frame loads another page, and sends nothing more", async () => {
    const f = env.frame();
    env.load(f);
    env.message(f, { ccsCamera: "start" });
    await env.flush(); await env.flush();
    env.tick(); await env.flush();
    expect(frames(env)).toHaveLength(1);
    env.load(f);                                         // the frame went somewhere else
    expect(env.tracks[0].stopped).toBe(true);
    env.message(f, { ccsCamera: "next" });
    env.tick(); await env.flush();
    expect(frames(env)).toHaveLength(1);
  });

  it("lets a game that asks before its own first load finishes keep the camera through that load", async () => {
    const f = env.frame();
    env.message(f, { ccsCamera: "start" });              // no load yet
    env.load(f);                                         // its own first load, while the page is asking
    await env.flush(); await env.flush();
    expect(said(env)).toEqual(["asking", "started"]);
    env.tick(); await env.flush();
    expect(frames(env)).toHaveLength(1);
    env.load(f);                                         // a second load is a new page
    expect(env.tracks[0].stopped).toBe(true);
  });

  it("never starts the camera when the frame moves on while the grown-up is being asked", async () => {
    const f = env.frame();
    env.load(f);
    let answer;
    env.confirm = () => new Promise((r) => { answer = r; });
    env.message(f, { ccsCamera: "start" });
    await env.flush();
    env.load(f);                                         // moved on before Allow
    answer(true);
    await env.flush(); await env.flush();
    expect(env.gumCalls).toBe(0);
    expect(said(env)).toEqual(["asking"]);
  });

  it("stops when the frame's page is swapped (a new srcdoc) or the frame leaves the page", async () => {
    const f = env.frame();
    env.load(f);
    env.message(f, { ccsCamera: "start" });
    await env.flush(); await env.flush();
    f.attrs.srcdoc = "<p>something else</p>";
    env.tick(); await env.flush();
    expect(frames(env)).toHaveLength(0);
    expect(env.tracks[0].stopped).toBe(true);

    const g = env.frame({ srcdoc: "<p>two</p>" });
    env.load(g);
    env.message(g, { ccsCamera: "start" });
    await env.flush(); await env.flush();
    g.isConnected = false;
    env.tick(); await env.flush();
    expect(env.tracks[1].stopped).toBe(true);
  });

  it("ignores a frame that is not sealed (it has the site's own storage)", async () => {
    const f = env.frame({ srcdoc: "x", sandbox: "allow-scripts allow-same-origin" });
    env.load(f);
    env.message(f, { ccsCamera: "start" });
    await env.flush();
    expect(env.sent).toEqual([]);
  });
});

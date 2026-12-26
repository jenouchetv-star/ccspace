// CCS 3D kit: the ?perf=1 frame counter, for the owner to measure on their own computers. A small box in the
// top-left corner: frames a second (1 s average), draw calls, triangles and the picture quality. Owner-only (it
// shows only with the switch), so it is plain and unbranded.
export function mountPerf(renderer, doc = document) {
  const box = doc.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:8px;top:8px;z-index:2147483600;padding:6px 9px;border-radius:8px;"
    + "background:rgba(0,0,0,.72);color:#fff;font:600 12px/1.45 system-ui,sans-serif;pointer-events:none;white-space:pre";
  doc.body.appendChild(box);
  let time = 0, frames = 0, fps = 0;
  const api = {
    tier: "",
    frame(dt) {
      if (dt > 0) { time += dt; frames++; }
      if (time >= 1) { fps = frames / time; time = 0; frames = 0; }
      const r = renderer.info.render;
      box.textContent = Math.round(fps) + " fps\n" + r.calls + " draw calls\n" + Math.round(r.triangles / 1000) + "k triangles"
        + (api.tier ? "\n" + api.tier : "");
    },
    remove() { box.remove(); },
  };
  return api;
}

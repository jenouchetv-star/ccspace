// CCS 3D kit: the owner's switches. ?look=new turns on the new look (checkpoints go live behind it, so families
// keep the current look until the owner says so); ?perf=1 shows the frame counter. A sealed game (srcdoc, no
// address of its own) gets them from the site as window.CCS_FLAGS (index.html withFlags).
export function readFlags(win = globalThis) {
  const set = (win && win.CCS_FLAGS) || null;
  let look = set && set.look, perf = set && set.perf;
  if (!set) {
    let q = null;
    try { q = new URLSearchParams((win && win.location && win.location.search) || ""); } catch (e) { q = null; }
    look = q && q.get("look");
    perf = q && q.get("perf") === "1";
  }
  return { look: look === "new" ? "new" : "old", perf: !!perf };
}

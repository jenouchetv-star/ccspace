/* Float the Board: who a session's summary goes to, and sending it once (spec "Reporting").
   - A child's code (the child QR's ?k=): the summary goes to that child, with the code (kid-progress ar_summary).
   - A device signed in to the Family Portal with a child picked: with the session and that child.
   - Anything else (a plain QR, the printed card, "Just me", a visitor): a guest. Nothing is sent at all.
   At most one summary per session: a second send, on finish after leaving or the other way round, does nothing.
   post(body, { keepalive }) does the call; keepalive is set when the page is going away, so it still arrives. */
import { validateSummary } from "../../lib/floatBoard.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[0-9a-f]{32}$/;
const localDay = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

/** The ideas a sent summary already counted: the ones the child reached (solved, or tried). */
export function reportedConcepts(summary) {
  const c = (summary && summary.concepts) || {};
  return Object.keys(c).filter((id) => c[id] && (c[id].solved || c[id].attempts > 0));
}
/** When a summary already went (the tab was hidden mid-challenge) and the child came back and finished: the finish
    goes as a new session with only what wasn't counted yet, so nothing is counted twice and the quiz and the done
    mark still arrive. Ideas already counted are sent as not reached (kid-progress keeps no row for those). */
export function followUpSummary(summary, counted, sessionId) {
  const concepts = {};
  for (const [id, c] of Object.entries(summary.concepts)) {
    concepts[id] = counted.includes(id) ? { solved: false, own: false, attempts: 0, hints: 0, seconds: 0 } : { ...c };
  }
  return { ...summary, sessionId, concepts };
}

export function makeReporter({ code = "", session = "", child = "", post, today = localDay } = {}) {
  const mode = CODE.test(String(code || "")) ? "code" : (String(session || "").length >= 20 && UUID.test(String(child || "")) ? "session" : "guest");
  let sent = false;
  return {
    mode,
    canSave: mode !== "guest",
    get sent() { return sent; },
    /** -> { state: "guest" | "invalid" | "already" | "sent", done?: Promise } */
    send(summary, { leaving = false } = {}) {
      if (mode === "guest") return { state: "guest" };
      if (sent) return { state: "already" };
      const v = validateSummary(summary);
      if (!v.ok) return { state: "invalid" };
      sent = true;
      const body = mode === "code"
        ? { action: "ar_summary", code, summary: v.value, day: today() }
        : { action: "ar_summary", session, child, summary: v.value, day: today() };
      let done;
      try { done = Promise.resolve(post(body, { keepalive: !!leaving })); } catch (e) { done = Promise.reject(e); }
      return { state: "sent", done };
    },
  };
}

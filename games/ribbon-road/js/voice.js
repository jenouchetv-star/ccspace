// Ribbon Road: plays the recorded voice clips (Kokoro, see lines.js) at 80% volume, one after another.
// Silent when the site's sound is off. A new line is dropped while one is still playing, unless it is forced
// (errand and race lines, arrivals): then it cuts in.

/** Is the site's sound on? (a sealed frame gets the setting as window.CCS_SOUND) */
export function soundOn() {
  if (window.CCS_SOUND) return window.CCS_SOUND === "on";
  try { return localStorage.getItem("ccs-sound") === "on"; } catch (e) { return false; }
}

/** { say(keys, force) -> true when it started, stop(), busy } */
export function makeVoice(base, isOn = soundOn) {
  let queue = [], cur = null, playing = false;
  function next() {
    const k = queue.shift();
    if (!k) { playing = false; cur = null; return; }
    const a = new Audio(base + k + ".mp3");
    cur = a; a.volume = 0.8;
    a.onended = () => { if (cur === a) next(); };
    a.onerror = () => { if (cur === a) next(); };
    const p = a.play();
    if (p && p.catch) p.catch(() => { if (cur === a) { playing = false; cur = null; queue = []; } });   /* the browser blocked it */
  }
  function stop() { queue = []; if (cur) { const a = cur; cur = null; a.pause(); } playing = false; }
  return {
    say(keys, force) {
      if (!keys || !keys.length || !isOn()) return false;
      if (playing && !force) return false;
      stop(); queue = keys.slice(); playing = true; next();
      return true;
    },
    stop,
    get busy() { return playing; },
  };
}

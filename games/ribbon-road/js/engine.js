// Ribbon Road: the engine sound. One recorded loop (the owner's pick, "Motor Loop", Pixabay; no city sound) played
// with Web Audio so it loops without a gap. It plays faster (higher) as the car speeds up and a little louder while
// boosting. Silent when the site's sound is off, and it fades out on the menus and the pause screen.
import { TUNE, MPS } from "./drive.js";
import { soundOn } from "./voice.js";

const STREET_TOP = TUNE.maxMph * MPS;

/** playback rate for a speed in m/s: 0.75 at a stop, 1.45 at the street top speed, never above 1.9 */
export function enginePitch(speed) {
  return Math.min(1.9, 0.75 + 0.7 * (Math.abs(speed) / STREET_TOP));
}

/** loudness: 0.22 at idle up to 0.35 at the street top speed, +0.05 while boosting, 0 when not driving */
export function engineGain(speed, boosting, running) {
  if (!running) return 0;
  return 0.22 + 0.13 * Math.min(1, Math.abs(speed) / STREET_TOP) + (boosting ? 0.05 : 0);
}

/** { update(speed, boosting, running), stop() }. Loads the sound the first time it is needed. */
export function makeEngine(url, isOn = soundOn) {
  let ctx = null, gain = null, src = null, loading = false, failed = false;
  async function start() {
    loading = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
      src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(gain); src.start();
    } catch (e) { failed = true; }
    loading = false;
  }
  return {
    update(speed, boosting, running) {
      const on = running && isOn();
      if (!ctx) { if (on && !loading && !failed) start(); return; }
      if (!src) return;
      if (on && ctx.state === "suspended") ctx.resume();
      const t = ctx.currentTime;
      gain.gain.setTargetAtTime(on ? engineGain(speed, boosting, true) : 0, t, 0.12);
      src.playbackRate.setTargetAtTime(enginePitch(speed), t, 0.08);
    },
    stop() { if (gain && ctx) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); },
  };
}

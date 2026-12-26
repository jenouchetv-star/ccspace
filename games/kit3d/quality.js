// CCS 3D kit: picture quality. Pure (no DOM, no three), so the tests drive it.
// - qualityGovernor: drops one step when the game runs slowly. Over each 3 seconds of play, if the average is
//   under 28 frames a second, it steps down (high -> medium -> low). It never steps up by itself (the player can
//   pick a higher quality in the pause menu). A very long frame (a hidden tab, a pause) is skipped.
// - TIERS: what each quality turns on. Distances are in meters, tuned by measurement.
// - frameMeter + pickStartTier: the start check. Each visit the game measures its first moments behind the loading
//   screen and starts on Low if the device can't hold 30 fps, otherwise Medium. High is only ever the player's pick,
//   and a tier the player picked is always kept (owner-approved design, 2026-12-26).
const STEPS = ["low", "medium", "high"];
export const SLOW_FPS = 28, WINDOW = 3, SKIP = 0.5;
export const START_FPS = 30;

export const TIERS = {
  low: { pixelRatio: 1, shadows: false, shadowSize: 0, detailDistance: 160, drawDistance: 650 },
  medium: { pixelRatio: 1.25, shadows: true, shadowSize: 1024, detailDistance: 300, drawDistance: 900 },
  high: { pixelRatio: 1.5, shadows: true, shadowSize: 2048, detailDistance: 480, drawDistance: 1200 },
};

export function qualityGovernor({ startAt = "medium" } = {}) {
  let i = Math.max(0, STEPS.indexOf(startAt)), time = 0, frames = 0;
  return {
    frame(dt) {
      if (!(dt > 0) || dt > SKIP) return STEPS[i];
      time += dt; frames++;
      if (time >= WINDOW) {
        if (frames / time < SLOW_FPS && i > 0) i--;
        time = 0; frames = 0;
      }
      return STEPS[i];
    },
    get quality() { return STEPS[i]; },
  };
}

/** Averages frame rate over `seconds` of real frames; frame(dt) returns true once it has enough. */
export function frameMeter({ seconds = 1.5, skip = SKIP } = {}) {
  let time = 0, frames = 0, done = false;
  return {
    frame(dt) {
      if (done) return true;
      if (!(dt > 0) || dt > skip) return false;
      time += dt; frames++;
      if (time >= seconds - 1e-9) done = true;
      return done;
    },
    get avgFps() { return time > 0 ? frames / time : 0; },
  };
}

export function pickStartTier({ saved, picked, avgFps }) {
  if (picked && STEPS.includes(saved)) return saved;
  return avgFps < START_FPS ? "low" : "medium";
}

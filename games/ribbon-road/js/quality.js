// Ribbon Road: drops the picture quality one step when the game runs slowly. Pure (no DOM), so the tests drive it.
// Over each 3 seconds of play, if the average is under 28 frames a second, it steps down (high -> medium -> low).
// It never steps up by itself (the player can pick a higher quality in the pause menu). A very long frame (a hidden
// tab, a pause) is skipped, so coming back never counts as slow.
const STEPS = ["low", "medium", "high"];
export const SLOW_FPS = 28, WINDOW = 3, SKIP = 0.5;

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

// Ribbon Road: keyboard, game controller (games/pad-kit.js) and touch, read into one input each frame.
// The read functions are pure so the tests check them; makeInput wires them to the page.
// Input = { steer: -1..1, gas: 0..1, brake: 0..1, handbrake, boost, map, reset, pause, view } (map, reset, pause, view are presses).

export const NONE = Object.freeze({ steer: 0, gas: 0, brake: 0, handbrake: false, boost: false, map: false, reset: false, pause: false, view: false });
const BTN = { A: 0, X: 2, Y: 3, RB: 5, BACK: 8, START: 9 };
const DEAD = 0.12;

/** From pad-kit's state. An unplugged controller gives nothing held. */
export function padInput(s) {
  if (!s || !s.connected) return NONE;
  const x = Math.abs(s.x || 0) < DEAD ? 0 : Math.max(-1, Math.min(1, s.x));
  return { steer: x, gas: Math.max(0, Math.min(1, s.rt || 0)), brake: Math.max(0, Math.min(1, s.lt || 0)),
    handbrake: !!s.down(BTN.A), boost: !!s.down(BTN.RB), reset: !!s.hit(BTN.Y), map: !!s.hit(BTN.BACK), pause: !!s.hit(BTN.START), view: !!s.hit(BTN.X) };
}

/** From the keys held now and the keys pressed since the last frame (KeyboardEvent.code values). */
export function keyInput(held, pressed) {
  const h = (...k) => k.some((c) => held.has(c)), p = (...k) => k.some((c) => pressed.has(c));
  return { steer: (h("ArrowRight", "KeyD") ? 1 : 0) - (h("ArrowLeft", "KeyA") ? 1 : 0), gas: h("ArrowUp", "KeyW") ? 1 : 0,
    brake: h("ArrowDown", "KeyS") ? 1 : 0, handbrake: h("Space"), boost: h("ShiftLeft", "ShiftRight"), map: p("KeyM"), reset: p("KeyR"), pause: p("Escape", "KeyP"), view: p("KeyV", "KeyC") };
}

/** All three together: the strongest steer, the most gas and brake, any button. */
export function mergeInput(...all) {
  const out = { ...NONE };
  for (const i of all) {
    if (!i) continue;
    if (Math.abs(i.steer) > Math.abs(out.steer)) out.steer = i.steer;
    out.gas = Math.max(out.gas, i.gas); out.brake = Math.max(out.brake, i.brake);
    for (const b of ["handbrake", "boost", "map", "reset", "pause", "view"]) out[b] = out[b] || !!i[b];
  }
  return out;
}

/** Wires the page: keys on window, pad-kit if loaded, touch buttons by id (tLeft, tRight, tGas, tBrake, tMap).
    read() returns this frame's Input and clears the presses. */
export function makeInput(doc = document) {
  const held = new Set(), pressed = new Set();
  const GAME_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);
  addEventListener("keydown", (e) => { if (GAME_KEYS.has(e.code)) e.preventDefault(); if (!e.repeat) pressed.add(e.code); held.add(e.code); });
  addEventListener("keyup", (e) => held.delete(e.code));
  addEventListener("blur", () => held.clear());
  let pad = null;
  if (window.CCSPad) window.CCSPad.onFrame((s) => { pad = s.menu ? null : s; });
  const touch = { ...NONE }, touchPress = { map: false };
  const hold = (id, on, off) => {
    const el = doc.getElementById(id);
    if (!el) return;
    /* "down" lets the page show the pedal or arrow pressed in */
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); el.classList.add("down"); on(); });
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(ev, () => { el.classList.remove("down"); off(); });
  };
  hold("tLeft", () => (touch.steer = -1), () => touch.steer < 0 && (touch.steer = 0));
  hold("tRight", () => (touch.steer = 1), () => touch.steer > 0 && (touch.steer = 0));
  hold("tGas", () => (touch.gas = 1), () => (touch.gas = 0));
  hold("tBrake", () => (touch.brake = 1), () => (touch.brake = 0));
  hold("tBoost", () => (touch.boost = true), () => (touch.boost = false));
  hold("tMap", () => (touchPress.map = true), () => {});
  return {
    read() {
      const m = mergeInput(keyInput(held, pressed), padInput(pad), { ...touch, map: touchPress.map });
      pressed.clear(); touchPress.map = false;
      return m;
    },
    clear() { held.clear(); pressed.clear(); Object.assign(touch, NONE); },
  };
}

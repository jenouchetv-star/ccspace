/* Float the Board: where everything sits on the board, shared by the model script (scripts/float-board-model.mjs) and
   the AR page (app.js). Drawn in the mockup's own units (docs/mockups/float-the-board, the board() drawing): x along
   the board (0 to 52), y toward the child (the board 0 to 21, the breadboard strip 25 to 37), z up. W() turns a point
   into three.js units: y up, the whole thing about 1 unit wide and centred. */

export const S = 1 / 52;
/** A point in the mockup's units, in three.js units. */
export const W = (x, y, z) => [(x - 26) * S, z * S, (y - 18.5) * S];

/** The board's 20 pins along each long edge. */
export const px = (i) => 3.5 + i * 2.37;
export const PWR = px(18), GND = px(5), BTN = px(2);

/** Where each tappable part is (for its ring, its number chip and the hint glow), in the mockup's units. */
export const SPOT = {
  power: [PWR, 20.3, 2.3],
  ground: [GND, 20.3, 2.3],
  resistor: [37, 31.5, 5],
  led: [27, 31.5, 6.2],
  button: [8.5, 31.5, 5.5],
  strip: [18, 34, 3],
};
/** How big each part's tap ring is, in the mockup's units. */
export const RING = { power: 3.4, ground: 3.4, resistor: 5.2, led: 4.3, button: 4.3, strip: 4.6 };

/** The 4-5 pin names shown beside the pins. */
export const PIN_LABELS = [[PWR, "GP15", 15.6], [GND, "GND", 10.5], [BTN, "GP14", 17.5]];

/** The path electricity runs along once the circuit is built: out of power, through the resistor and the LED, and
    back to ground (the mockup's current path). */
export const CURRENT_PATH = [
  [PWR, 20.6, 2.3], [PWR, 22.3, 6.4], [PWR, 24, 7.8], [PWR, 25.8, 6.7], [PWR, 27.5, 3.05], [PWR, 31.5, 3.05],
  [42.2, 31.5, 3.05], [41.6, 31.5, 4.7], [32.4, 31.5, 4.7], [31.8, 31.5, 3.05], [29.4, 31.5, 3.05], [27, 31.5, 4.2],
  [24.6, 31.5, 3.05], [GND, 31.5, 3.05], [GND, 27.5, 3.05], [GND, 25.8, 6.7], [GND, 24, 7.8], [GND, 22.3, 6.4],
  [GND, 20.6, 2.3],
];

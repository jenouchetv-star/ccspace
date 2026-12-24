// Ribbon Road: where a house's front door, garage door, windows and driveway go. Pure (no three.js) so tests import it.
// u runs along the front wall from its middle (meters), y is height above the ground.
// Owner 2026-12-24: doors never overlap windows, and a garage door always has a driveway.

export const WIN = { w: 1.1, h: 1.3 };
const FLOOR = 3.8, SILL = 0.9, GAP = 0.3;

/** The front of a house w meters wide and h tall (3.8 = one floor, 7.6 = two).
    { door:{u,w,h}, garage:{u,w,h}|null, windows:[{u,y}], driveway:{u,w}|null } */
export function houseFront(w, h, hasGarage) {
  const door = { u: -w * 0.12, w: 1.1, h: 2.2 };
  const garage = hasGarage ? { u: w * 0.3, w: 3, h: 2.4 } : null;
  const doors = [door, ...(garage ? [garage] : [])];
  const slots = [];
  for (let u = -w / 2 + 1.2; u <= w / 2 - 1.2 + 1e-6; u += 2.2) slots.push(u);
  const windows = [];
  const floors = Math.max(1, Math.round(h / FLOOR));
  for (let f = 0; f < floors; f++) {
    const y = f * FLOOR + SILL + WIN.h / 2;
    for (const u of slots) {
      const hit = f === 0 && doors.some((d) => u - WIN.w / 2 - GAP < d.u + d.w / 2 && d.u - d.w / 2 < u + WIN.w / 2 + GAP);
      if (!hit) windows.push({ u, y });
    }
  }
  return { door, garage, windows, driveway: garage ? { u: garage.u, w: garage.w + 0.6 } : null };
}

/** Windows on a plain wall (the sides and the back): evenly spaced, every floor. */
export function wallWindows(len, h) {
  const n = Math.max(1, Math.floor((len - 1.6) / 2.4)), step = len / (n + 1), out = [];
  const floors = Math.max(1, Math.round(h / FLOOR));
  for (let f = 0; f < floors; f++) for (let i = 1; i <= n; i++) out.push({ u: -len / 2 + i * step, y: f * FLOOR + SILL + WIN.h / 2 });
  return out;
}

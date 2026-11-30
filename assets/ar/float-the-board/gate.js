/* Float the Board: the grown-up check before the camera (spec "Safety and access"; mockup part 4). Every way that
   turns the camera on runs through afterGrownUpCheck(start): the check is shown first (ask() resolves true after the
   right tap, false for "Play without the camera"), once per visit. Nothing reaches the camera before it passes. */
export function makeGrownUpGate({ ask }) {
  let passed = false;
  return {
    get passed() { return passed; },
    async afterGrownUpCheck(start) {
      if (!passed) {
        const ok = await ask();
        if (!ok) return null;
        passed = true;
      }
      return start();
    },
  };
}

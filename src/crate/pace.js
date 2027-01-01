// Watches frame times and decides when to trade resolution for smoothness.
// Feed it every frame gap in milliseconds; it answers "lower", "restore" or null.
const WINDOW = 30; // frames averaged per decision
const SLOW = 24; // ms; anything above this misses 40 fps
const STEPS = 4; // most times resolution is lowered

export function createPacer() {
  let sum = 0;
  let count = 0;
  let before = 0; // average gap before the last step down
  let steps = 0;
  let settled = false;

  return (gap) => {
    if (settled || gap > 1000) return null;
    sum += gap;
    count += 1;
    if (count < WINDOW && sum < 3000) return null;
    const average = sum / count;
    sum = 0;
    count = 0;
    if (before && average > before * 0.9) {
      // Fewer pixels did not help, so the device is capped (low power mode
      // holds phones at 30 fps) and may as well look its best.
      settled = true;
      return "restore";
    }
    if (average <= SLOW) {
      before = 0;
      return null;
    }
    before = average;
    steps += 1;
    settled = steps === STEPS;
    return "lower";
  };
}

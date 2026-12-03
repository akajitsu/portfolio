// ─── Hyperspace timing ───────────────────────────────────────────────────────
// Pure maths (no React, no three.js) shared by the arrival (ArrivalSequence)
// and fast travel's jump (HyperspaceJump), so the two move alike: how fast
// the ship goes through hyperspace over time, and so how far it still has to
// go. The distance is integrated in advance from the speed curve, so however
// uneven the frame rate, the ship ends exactly where it should.

/** How fast the stars rush past at full speed (world units per second). */
export const HYPERSPACE_SPEED = 420;

/** How far ahead of its true place the ship is drawn while still deep in the tunnel (hidden by it)… */
export const LEAD_HIDDEN = 85;
/** …and once it has come forward out of the light, before the camera catches up as it slows. */
export const LEAD_EMERGED = 22;

export type Span = readonly [number, number];

/** Speeds up over `accelerate`, holds full speed until `cruiseUntil`, then eases to a stop at `stop` (seconds). */
export type SpeedCurve = { accelerate: Span; cruiseUntil: number; stop: number };

export const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
/** Progress 0…1 through [a, b] at time t. */
export const span = (t: number, [a, b]: Span) => clamp01((t - a) / (b - a));
export const easeIn2 = (x: number) => x * x;
export const easeOut2 = (x: number) => 1 - (1 - x) * (1 - x);
export const easeOut3 = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

/** Speed through hyperspace at time t, 0…1. */
export function speedAt(c: SpeedCurve, t: number) {
  if (t < c.accelerate[0]) return 0;
  if (t < c.accelerate[1]) return easeIn2(span(t, c.accelerate));
  if (t < c.cruiseUntil) return 1;
  return 1 - easeOut3(span(t, [c.cruiseUntil, c.stop]));
}

/** Distance still to travel at time t (world units), from the speed curve: a lookup built once. */
export function distanceTable(c: SpeedCurve, steps = 600) {
  const dt = c.stop / steps;
  const remaining = new Float64Array(steps + 1);
  for (let i = steps - 1; i >= 0; i--) {
    const v = (speedAt(c, i * dt) + speedAt(c, (i + 1) * dt)) / 2;
    remaining[i] = remaining[i + 1] + v * HYPERSPACE_SPEED * dt;
  }
  return (t: number) => {
    const x = clamp01(t / c.stop) * steps;
    const i = Math.min(Math.floor(x), steps - 1);
    return remaining[i] + (remaining[i + 1] - remaining[i]) * (x - i);
  };
}

// ─── The shuttlecock in flight ───────────────────────────────────────────────
// In the arena's own coordinates: its centre at the origin, its ground at
// y = 0; the net across the middle along z (at x = 0); you play from the −x
// half, the rival from the +x half. No three.js — the scene draws this.
//
// A shuttle is all drag: light, with a skirt of feathers, it slows hard
// (terminal speed about 6.7 m/s) and drops steeply — the drag goes with the
// square of its speed. Shots are solved by simulating that flight: for a
// given launch angle, the speed that lands it on the target.

export const COURT_Y = 0.16; // the court's surface
export const NET_TOP = 1.55; // the tape
export const NET_HALF = 3.3; // the net's posts, either side
export const HALF_LENGTH = 6.7; // centre to baseline
export const HALF_WIDTH = 3.05; // centre to sideline
export const SHORT_LINE = 1.98; // the short service line, from the net
export const GRAVITY = 9.81;
/** Drag: g / (terminal speed)². */
export const DRAG = GRAVITY / (6.7 * 6.7);
const STEP = 1 / 240;

export type Vec = { x: number; y: number; z: number };

/** Advances a shuttle (in place) by `dt`; returns what it ran into on the way, if anything. */
export function stepShuttle(p: Vec, v: Vec, dt: number): "net" | "floor" | null {
  let left = dt;
  while (left > 1e-9) {
    const h = Math.min(STEP, left);
    left -= h;
    const s = Math.hypot(v.x, v.y, v.z);
    const k = DRAG * s;
    v.x -= v.x * k * h;
    v.y -= (v.y * k + GRAVITY) * h;
    v.z -= v.z * k * h;
    const px = p.x;
    p.x += v.x * h;
    p.y += v.y * h;
    p.z += v.z * h;
    // Across the net's line: over the tape, or into the net.
    if ((px < 0) !== (p.x < 0) && Math.abs(p.z) < NET_HALF && p.y < NET_TOP + 0.03) {
      p.x = px < 0 ? -0.04 : 0.04;
      v.x *= -0.15;
      v.z *= 0.3;
      v.y = Math.min(v.y, 0);
      return "net";
    }
    if (p.y <= COURT_Y) {
      p.y = COURT_Y;
      return "floor";
    }
  }
  return null;
}

export type Flight = { landing: Vec; time: number; net: boolean; overNet: number | null };

/** Where a shuttle from `p` at `v` comes down (or that it hits the net), without moving it. */
export function flight(p: Vec, v: Vec, maxTime = 6): Flight {
  const q = { ...p };
  const w = { ...v };
  let t = 0;
  let overNet: number | null = null;
  while (t < maxTime) {
    const px = q.x;
    const hit = stepShuttle(q, w, 1 / 120);
    t += 1 / 120;
    if ((px < 0) !== (q.x < 0) && overNet === null) overNet = q.y;
    if (hit === "net") return { landing: { ...q, y: COURT_Y }, time: t, net: true, overNet: null };
    if (hit === "floor") return { landing: { ...q }, time: t, net: false, overNet };
  }
  return { landing: { ...q }, time: t, net: false, overNet };
}

/** Is a landing spot inside the court (the outer lines count as in)? */
export const isIn = (x: number, z: number) => Math.abs(x) <= HALF_LENGTH + 0.02 && Math.abs(z) <= HALF_WIDTH + 0.02;

/**
 * The launch velocity that lands a shuttle hit from `from` on `target`
 * (x, z on the floor), launched `angle` radians above level (negative: a
 * smash, down at the floor). If that path would catch the net, the angle
 * rises until it clears. Speeds are bounded (no one hits harder than `max`).
 */
export function solveShot(from: Vec, target: { x: number; z: number }, angle: number, max = 75): Vec {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d;
  const uz = dz / d;
  const launch = (a: number, s: number): Vec => ({ x: ux * Math.cos(a) * s, y: Math.sin(a) * s, z: uz * Math.cos(a) * s });
  const crossesNet = (from.x < 0) !== (target.x < 0);
  let a = angle;
  let best: Vec = launch(a, max);
  for (let tries = 0; tries < 14; tries++) {
    // Bisect the speed on how far along the line it lands.
    let lo = 1;
    let hi = max;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const f = flight(from, launch(a, mid));
      const along = (f.landing.x - from.x) * ux + (f.landing.z - from.z) * uz;
      // A net catch counts as short.
      if (f.net || along < d) lo = mid;
      else hi = mid;
    }
    best = launch(a, hi);
    const f = flight(from, best);
    if (!crossesNet || (!f.net && (f.overNet ?? 0) > NET_TOP + 0.06)) return best;
    a += 0.07; // catches the net: a little higher
  }
  return best;
}

/**
 * Where to meet a shuttle: the first point on its way down where it's at a
 * comfortable height to hit (`height` over the floor), else where it lands.
 */
export function meetingPoint(p: Vec, v: Vec, height = 1.3): Vec & { time: number } {
  const q = { ...p };
  const w = { ...v };
  let t = 0;
  while (t < 6) {
    const hit = stepShuttle(q, w, 1 / 120);
    t += 1 / 120;
    if (hit) return { ...q, time: t };
    if (w.y < 0 && q.y <= COURT_Y + height) return { ...q, time: t };
  }
  return { ...q, time: t };
}

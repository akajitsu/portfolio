import { COURT_Y, HALF_LENGTH, HALF_WIDTH, solveShot, stepShuttle, type Vec } from "@/explore/planets/game/badminton/physics";

// ─── Choosing shots, and getting to the shuttle ──────────────────────────────
// Pure functions shared by the rival and by your own racket: you choose
// when to swing and which kind of shot; where it goes follows from that and
// from how well you met it. `side` is the hitter's: −1 for you (the −x
// half), +1 for the rival.

/** How far a player reaches with the racket, across the floor, and how high. */
export const REACH = 1.05;
export const REACH_LOW = 0.15;
export const REACH_HIGH = 2.65;

export type ShotKind = "clear" | "lift" | "drop" | "smash" | "serve";

/** Whether a shuttle at `p` is on `side`'s half and within reach of a player at (x, z). */
export function inReach(p: Vec, x: number, z: number, side: -1 | 1) {
  const h = p.y - COURT_Y;
  return p.x * side > 0.05 && h >= REACH_LOW && h <= REACH_HIGH && Math.hypot(p.x - x, p.z - z) <= REACH;
}

/**
 * Which shot a swing makes. A drop is asked for; otherwise it depends on the
 * shuttle: overhead and not too deep, a smash; low, a lift; else a clear.
 */
export function shotKind(asked: "hit" | "drop", p: Vec): ShotKind {
  if (asked === "drop") return "drop";
  const h = p.y - COURT_Y;
  if (h > 1.75 && Math.abs(p.x) < HALF_LENGTH - 1.3) return "smash";
  if (h < 0.85) return "lift";
  return "clear";
}

/** How cleanly the shuttle was met: 1 square in the middle of the racket's reach, less at the stretch or scraped off the floor. */
export function contact(p: Vec, x: number, z: number) {
  const d = Math.hypot(p.x - x, p.z - z);
  const h = p.y - COURT_Y;
  let q = 1 - Math.max(0, d - 0.65) / (REACH - 0.65 + 1e-6) * 0.55;
  if (h < 0.5) q -= 0.3;
  return Math.max(0.15, Math.min(1, q));
}

/**
 * Where a shot is aimed on the other half: deep for clears and lifts, just
 * over the net for drops, mid-court and steep for smashes. `across` is
 * where across the court (−1…1, the receiver's left / right as the hitter
 * sees it); `miss` scatters it (metres), which can put it out.
 */
export function aimFor(kind: ShotKind, side: -1 | 1, across: number, miss: number, rand: () => number) {
  const depth = { clear: 5.7, lift: 5.2, drop: 1.6, smash: 3.8, serve: 4.9 }[kind];
  const other = -side;
  // The hitter faces the other half: their left is −z for you (facing +x), +z for the rival.
  const z = -side * across * (HALF_WIDTH - 0.75);
  const angle = rand() * Math.PI * 2;
  const r = miss * Math.sqrt(rand());
  return { x: other * depth + Math.cos(angle) * r, z: z + Math.sin(angle) * r * 0.8 };
}

/** Launch angle for each shot (smashes go down). */
export const ANGLES: Record<ShotKind, number> = { clear: 0.78, lift: 0.95, drop: 0.25, smash: -0.16, serve: 0.92 };

/** The velocity for a shot from `p` of this kind at this target. */
export function shoot(p: Vec, kind: ShotKind, target: { x: number; z: number }) {
  // From deep in the court a clear needs a flatter launch to reach.
  const angle = kind === "clear" && Math.abs(p.x) > 4.5 ? 0.68 : ANGLES[kind];
  return solveShot(p, target, angle, kind === "smash" ? 60 : 75);
}

/**
 * Where to go to meet a shuttle: the first point on its path (from now) that
 * a player at `from`, moving at `speed` after a `delay`, can reach in time,
 * on their own half and within racket height; else the spot it lands.
 */
export function intercept(p: Vec, v: Vec, from: { x: number; z: number }, side: -1 | 1, speed: number, delay: number) {
  const q = { ...p };
  const w = { ...v };
  let t = 0;
  let last = { x: q.x, z: q.z, t: 0 };
  while (t < 6) {
    const hit = stepShuttle(q, w, 1 / 60);
    t += 1 / 60;
    last = { x: q.x, z: q.z, t };
    if (hit) break;
    const h = q.y - COURT_Y;
    if (q.x * side > 0.2 && h > REACH_LOW + 0.15 && h < REACH_HIGH - 0.2 && (w.y < 0 || h < 1.6)) {
      const need = Math.max(0, Math.hypot(q.x - from.x, q.z - from.z) - REACH * 0.6) / speed + delay;
      if (need <= t) return { x: q.x, z: q.z, t, reachable: true };
    }
  }
  return { ...last, reachable: false };
}

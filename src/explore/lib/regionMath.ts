// ─── Region maths ────────────────────────────────────────────────────────────
// Where the ship is in the universe: which star system, how far from the
// nearest one, and how fast it may cruise there. Pure (the region list is
// passed in), so it can be unit-tested with Node.
import type { Region, RegionId } from "@/explore/types/world";

type RegionShape = Pick<Region, "id" | "center" | "radius">;

/**
 * In open space the ship cruises faster, up to `max` × its normal top speed,
 * reached `ramp` units beyond the nearest system's edge. Inside a system it
 * flies at its normal (landmark) speed, so precise flying is unchanged.
 */
export const CRUISE = { max: 3.2, ramp: 60 } as const;

/** Leaving a system takes a little more distance than entering it (no flicker at the edge). */
export const LEAVE_FACTOR = 1.12;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** The nearest system, by distance from its edge (so a big system wins over a small one equally far). */
export function nearestRegion<T extends RegionShape>(list: readonly T[], x: number, z: number) {
  let region = list[0];
  let edge = Infinity;
  let distance = Infinity;
  for (const r of list) {
    const d = Math.hypot(x - r.center[0], z - r.center[1]);
    if (d - r.radius < edge) {
      edge = d - r.radius;
      distance = d;
      region = r;
    }
  }
  /** `distance` from its centre; `edge` from its rim (negative inside). */
  return { region, distance, edge };
}

/** The system the ship is in, or null in open space. Pass the current one for hysteresis. */
export function regionAt(list: readonly RegionShape[], x: number, z: number, current: RegionId | null = null): RegionId | null {
  if (current) {
    const r = list.find((q) => q.id === current);
    if (r && Math.hypot(x - r.center[0], z - r.center[1]) < r.radius * LEAVE_FACTOR) return current;
  }
  for (const r of list) {
    if (Math.hypot(x - r.center[0], z - r.center[1]) < r.radius) return r.id;
  }
  return null;
}

/** Top-speed multiplier at (x, z): 1 inside a system, easing up to CRUISE.max in open space. */
export function cruiseFactor(list: readonly RegionShape[], x: number, z: number) {
  const { edge } = nearestRegion(list, x, z);
  return 1 + (CRUISE.max - 1) * smoothstep(0, CRUISE.ramp, edge);
}

// ─── Autopilot route planning ────────────────────────────────────────────────
// Pure maths (no React, no three.js) so it can be unit-tested with Node.
//
// A trip is a cubic Bézier on the chart plane: it leaves along the ship's
// nose, and arrives at a parking spot just outside the destination, moving
// toward it — so the ship ends up facing the landmark. While travelling the
// ship lifts above the chart in a smooth arc, which clears every landmark,
// so the route never needs obstacle avoidance.

export type Point = { x: number; z: number };

export type RouteTarget = {
  position: readonly [number, number, number];
  arrivalDistance: number;
  approach?: readonly [number, number];
};

export type Route = {
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
  /** Peak height above the flight altitude, reached mid-trip. */
  lift: number;
  /** Trip length in seconds. */
  duration: number;
  /** Heading on arrival (facing the destination). */
  finalHeading: number;
  /** Straight-line distance from start to the parking spot. */
  distance: number;
};

export type Bounds = { cx: number; cz: number; radius: number };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Keep a control point inside the chart, so the path never swings off the map. */
function within(p: Point, b: Bounds): Point {
  const dx = p.x - b.cx;
  const dz = p.z - b.cz;
  const r = Math.hypot(dx, dz);
  if (r <= b.radius) return p;
  return { x: b.cx + (dx / r) * b.radius, z: b.cz + (dz / r) * b.radius };
}

/** Where the ship parks for a destination, approaching from `from`. */
export function parkingSpot(from: Point, target: RouteTarget) {
  const cx = target.position[0];
  const cz = target.position[2];
  let ax: number;
  let az: number;
  if (target.approach) {
    [ax, az] = target.approach;
  } else {
    ax = from.x - cx;
    az = from.z - cz;
    const len = Math.hypot(ax, az);
    if (len < 1e-3) {
      ax = 0;
      az = 1;
    } else {
      ax /= len;
      az /= len;
    }
  }
  return {
    spot: { x: cx + ax * target.arrivalDistance, z: cz + az * target.arrivalDistance },
    /** Unit vector from the destination toward the parking spot. */
    side: { x: ax, z: az },
    // Facing the destination: forward = −side, and forward = (−sin h, −cos h).
    heading: Math.atan2(ax, az),
  };
}

export function planRoute(from: Point & { heading: number }, target: RouteTarget, bounds: Bounds): Route {
  const { spot, side, heading } = parkingSpot(from, target);
  const distance = Math.hypot(spot.x - from.x, spot.z - from.z);
  const lead = clamp(distance * 0.32, 2, 26);
  const fx = -Math.sin(from.heading);
  const fz = -Math.cos(from.heading);
  return {
    p0: { x: from.x, z: from.z },
    p1: within({ x: from.x + fx * lead, z: from.z + fz * lead }, bounds),
    p2: within({ x: spot.x + side.x * lead, z: spot.z + side.z * lead }, bounds),
    p3: spot,
    lift: clamp(distance * 0.12, 0.5, 13),
    // Short hops within a system as before; long crossings between systems
    // take a little longer, but much less than their length would suggest.
    duration: clamp(1.4 + Math.min(distance, 100) / 24 + Math.max(distance - 100, 0) / 120, 2.2, 8.5),
    finalHeading: heading,
    distance,
  };
}

/** Position and direction of travel at t ∈ 0…1, plus height above the flight altitude. */
export function sampleRoute(r: Route, t: number) {
  const u = 1 - t;
  const b0 = u * u * u;
  const b1 = 3 * u * u * t;
  const b2 = 3 * u * t * t;
  const b3 = t * t * t;
  const x = b0 * r.p0.x + b1 * r.p1.x + b2 * r.p2.x + b3 * r.p3.x;
  const z = b0 * r.p0.z + b1 * r.p1.z + b2 * r.p2.z + b3 * r.p3.z;
  // Derivative of the cubic.
  const d0 = 3 * u * u;
  const d1 = 6 * u * t;
  const d2 = 3 * t * t;
  const tx = d0 * (r.p1.x - r.p0.x) + d1 * (r.p2.x - r.p1.x) + d2 * (r.p3.x - r.p2.x);
  const tz = d0 * (r.p1.z - r.p0.z) + d1 * (r.p2.z - r.p1.z) + d2 * (r.p3.z - r.p2.z);
  // Rise quickly, cruise, descend gently: sin(πt) shaped, a little fuller.
  const y = r.lift * Math.pow(Math.sin(Math.PI * t), 0.7);
  return { x, z, tx, tz, y };
}

/** The heading closest to `previous` that points along (tx, tz) — no sudden 2π jumps. */
export function headingAlong(tx: number, tz: number, previous: number) {
  if (Math.hypot(tx, tz) < 1e-6) return previous;
  const h = Math.atan2(-tx, -tz);
  return previous + wrapAngle(h - previous);
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

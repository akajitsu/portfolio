// ─── Ship flight model ───────────────────────────────────────────────────────
// Arcade flight on the star-chart plane: no realistic space physics, just a
// small vessel that's easy and satisfying to steer.
//
//  • Throttle accelerates along the nose; releasing it glides to a stop.
//  • Pulling back brakes hard, then reverses slowly.
//  • Turning eases in and out (no snap), and works even when stopped.
//  • Velocity "grips" toward the nose quickly, so it never feels slippery.
//  • Boost is unlimited: held, it eases the ship up to a higher (capped) top
//    speed; released, the ship glides back down to normal speed. No fuel,
//    no cooldown.
//  • Colliders are vertical cylinders (x, z, radius); the ship slides around
//    them with a gentle bump. Heading for the world's edge, the ship brakes
//    smoothly to a stop just inside it (a wall stands behind that, for
//    anything the brake doesn't catch).
//  • In open space between star systems the caller passes a `cruise`
//    multiplier (see lib/regionMath.ts): top speed and acceleration scale up,
//    and entering a system eases the ship back down to landmark speed.
//
// Pure and dependency-free (no React, no three.js) so it can be unit-tested
// directly with Node. All rates are per second and frame-rate independent.

export type ShipInput = {
  /** −1 (reverse) … 1 (forward). */
  throttle: number;
  /** −1 (right) … 1 (left). */
  turn: number;
  boost: boolean;
};

export type ShipState = {
  x: number;
  z: number;
  /** Yaw in radians. 0 faces north (−z); positive turns left. */
  heading: number;
  vx: number;
  vz: number;
  /** Signed speed along the nose. */
  speed: number;
  yawRate: number;
  /** Boost is held (and the ship isn't braking or reversing). */
  boosting: boolean;
};

export type Collider = { x: number; z: number; radius: number };

export type WorldBounds = {
  cx: number;
  cz: number;
  /** Past this radius, heading outward, the ship brakes to a stop before `hard`. */
  soft: number;
  /** The ship never goes past this radius. */
  hard: number;
};

export const SHIP = {
  radius: 1.1,
  maxSpeed: 12,
  reverseMaxSpeed: 5,
  boostMaxSpeed: 26,
  /** Boost's top speed never exceeds this, even cruising in open space (where top speeds scale up). */
  boostCeiling: 64,
  accel: 14,
  boostAccel: 34,
  /** How gently boost eases into its top speed (instead of hitting it). */
  boostEase: 4,
  reverseAccel: 9,
  brake: 30,
  /** Exponential glide-to-stop rate when coasting. */
  drag: 1.4,
  /** How fast an over-speed (after boost) eases back down. */
  overspeedDecay: 1.8,
  maxYawRate: 1.9,
  yawResponse: 7,
  /** How fast velocity aligns with the nose. Higher = less drift. */
  grip: 6,
  /** Turning is a touch slower while boosting (steady at speed, still responsive). */
  boostTurnScale: 0.85,
  /** Bounciness of collisions (0 = slide, 1 = full bounce). */
  restitution: 0.2,
  /** Braking toward the world's edge, units/s²: steady enough to stop from top speed between `soft` and `hard`. */
  edgeBrake: 60,
  /** …stopping this far inside the hard edge. */
  edgeMargin: 1,
} as const;

/** Unit vector the nose points along. */
export const forwardX = (heading: number) => -Math.sin(heading);
export const forwardZ = (heading: number) => -Math.cos(heading);

export function createShipState(x: number, z: number, heading = 0): ShipState {
  return { x, z, heading, vx: 0, vz: 0, speed: 0, yawRate: 0, boosting: false };
}

/** Fraction of the way to a target after `dt`, for exponential smoothing at `rate`. */
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Advances the ship by `dt` seconds. Mutates `s`. `cruise` (≥ 1) scales the
 * top speed and acceleration — 1 near landmarks, more in open space.
 */
export function stepShip(s: ShipState, input: ShipInput, dt: number, colliders: readonly Collider[], bounds: WorldBounds, cruise = 1) {
  // Long frames (a background tab, a hitch) are capped, then split into small
  // steps so collisions stay solid at any frame rate.
  let remaining = Math.min(dt, 0.1);
  while (remaining > 1e-6) {
    const h = Math.min(remaining, 1 / 60);
    substep(s, input, h, colliders, bounds, Math.max(1, cruise));
    remaining -= h;
  }
}

function substep(s: ShipState, input: ShipInput, dt: number, colliders: readonly Collider[], b: WorldBounds, cruise: number) {
  const throttleIn = clamp(input.throttle, -1, 1);
  const turnIn = clamp(input.turn, -1, 1);

  // ── Boost: unlimited, for as long as it's held (not while braking or reversing) ──
  s.boosting = input.boost && throttleIn >= 0;

  // ── Speed along the nose ──
  const throttle = s.boosting ? 1 : throttleIn;
  // A partial throttle (the touch stick pushed halfway) cruises at a matching
  // partial speed, so slow, precise flying near a landmark is easy. Keys are
  // always full throttle.
  const top = s.boosting ? Math.min(SHIP.boostMaxSpeed * cruise, SHIP.boostCeiling) : SHIP.maxSpeed * Math.max(throttle, 0) * cruise;
  if (throttle > 0) {
    if (s.speed < 0) s.speed = Math.min(0, s.speed + SHIP.brake * dt);
    else if (s.speed < top) {
      const step = (s.boosting ? SHIP.boostAccel : SHIP.accel) * throttle * cruise * dt;
      // Boost eases into its top speed rather than hitting it.
      s.speed = Math.min(top, s.speed + (s.boosting ? Math.min(step, (top - s.speed) * ease(SHIP.boostEase, dt)) : step));
    }
    // Over the top speed (boost released, or entering a star system): ease back down.
    else s.speed = top + (s.speed - top) * Math.exp(-SHIP.overspeedDecay * dt);
  } else if (throttle < 0) {
    if (s.speed > 0) s.speed = Math.max(0, s.speed - SHIP.brake * -throttle * Math.sqrt(cruise) * dt);
    else s.speed = Math.max(-SHIP.reverseMaxSpeed, s.speed - SHIP.reverseAccel * -throttle * dt);
  } else {
    s.speed *= Math.exp(-SHIP.drag * dt);
    if (Math.abs(s.speed) < 0.02) s.speed = 0;
  }

  // ── Turning ──
  const yawTarget = turnIn * SHIP.maxYawRate * (s.boosting ? SHIP.boostTurnScale : 1);
  s.yawRate += (yawTarget - s.yawRate) * ease(SHIP.yawResponse, dt);
  s.heading += s.yawRate * dt;

  const fx = forwardX(s.heading);
  const fz = forwardZ(s.heading);

  // ── Velocity grips toward the nose ──
  const g = ease(SHIP.grip, dt);
  s.vx += (fx * s.speed - s.vx) * g;
  s.vz += (fz * s.speed - s.vz) * g;

  // ── Braking toward the world's edge ──
  // Moving outward (forward or in reverse), the outward speed allowed shrinks
  // with the room left — a steady deceleration that stops just inside the
  // edge — so even a held boost comes to a smooth halt. Moving along the edge
  // or back inward is unaffected.
  const ox = s.x - b.cx;
  const oz = s.z - b.cz;
  const or = Math.hypot(ox, oz);
  if (or > b.soft) {
    const nx = ox / or;
    const nz = oz / or;
    const allowed = Math.sqrt(2 * SHIP.edgeBrake * Math.max(0, b.hard - SHIP.edgeMargin - or));
    const out = s.vx * nx + s.vz * nz;
    if (out > allowed) {
      s.vx -= nx * (out - allowed);
      s.vz -= nz * (out - allowed);
    }
    // The throttle's speed follows suit (the engines, camera and speed lines read it).
    const facing = Math.sign(s.speed) * (fx * nx + fz * nz);
    if (facing > 0 && Math.abs(s.speed) * facing > allowed) s.speed = (Math.sign(s.speed) * allowed) / facing;
  }

  s.x += s.vx * dt;
  s.z += s.vz * dt;

  // ── Collisions: slide around landmarks with a soft bump ──
  // Only the velocity pointing into the obstacle is removed, so a glancing
  // hit slides smoothly around it while a head-on one holds at the surface.
  for (const c of colliders) {
    const dx = s.x - c.x;
    const dz = s.z - c.z;
    const min = c.radius + SHIP.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2);
    const nx = d > 1e-5 ? dx / d : -fx;
    const nz = d > 1e-5 ? dz / d : -fz;
    s.x = c.x + nx * min;
    s.z = c.z + nz * min;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) {
      s.vx -= vn * nx * (1 + SHIP.restitution);
      s.vz -= vn * nz * (1 + SHIP.restitution);
    }
  }

  // ── World edge: the wall behind the brake ──
  // (Catches what the brake can't: a sideways drift, a push off a landmark.)
  const ex = s.x - b.cx;
  const ez = s.z - b.cz;
  const r = Math.hypot(ex, ez);
  if (r > b.hard) {
    const nx = ex / r;
    const nz = ez / r;
    s.x = b.cx + nx * b.hard;
    s.z = b.cz + nz * b.hard;
    const vr = s.vx * nx + s.vz * nz;
    if (vr > 0) {
      s.vx -= vr * nx;
      s.vz -= vr * nz;
    }
  }
}

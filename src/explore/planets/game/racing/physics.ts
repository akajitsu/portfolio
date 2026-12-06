import { CIRCUIT } from "@/explore/planets/game/layout";

// ─── The circuit and the car ─────────────────────────────────────────────────
// In the circuit's own coordinates: its centre at the origin, x east, z
// south. The track is an oval (half-axes A × B) of tarmac WIDTH wide, with a
// low barrier a little way off each edge. You race clockwise as seen on a
// north-up map — west along the south straight, through the start line at
// the oval's southmost point (parameter t = π/2), north, east and back.
//
// The car is an arcade model with real momentum: the engine pushes along
// its nose, drag and rolling resistance hold it back, and the front wheels
// turn it (a bicycle model). The tyres can only pull so hard sideways (about
// 1.3 g on the tarmac, less on the grass, far less with the handbrake: it
// drifts), so a bend taken too fast slides the car wide: brake for the ends.

export const A = CIRCUIT.a;
export const B = CIRCUIT.b;
export const WIDTH = CIRCUIT.width;
/** The barriers stand this far off the track's edges. */
export const RUNOFF = 2.2;
export const LAPS = 3;
/** The start line's place on the oval. */
export const T_START = Math.PI / 2;
/** The start gantry just past the line: across the south straight at this x, its posts outside the barriers, its beam this high. */
export const GANTRY = { x: -2.4, half: WIDTH / 2 + RUNOFF + 0.55, height: 4.6 };
/** The gap in the outer barrier where the path from the plaza comes in (x from…to, on the south straight); closed by a gate while you race. */
export const GATE = { x0: -1.6, x1: 1.6 };

/** The car: half its width and length (m), and how it drives. */
export const CAR = {
  halfWidth: 0.85,
  halfLength: 1.5,
  wheelbase: 1.7,
  engine: 14, // m/s² from rest
  topSpeed: 34, // where the engine runs out (drag holds it to about 27 m/s, ~97 km/h)
  brake: 14,
  reverseTop: 7,
  rolling: 1.0,
  drag: 0.004, // × v²
  steerMax: 0.55,
  steerRate: 3.2, // rad/s the wheel turns
  /** The most sideways force the tyres give (m/s²): on tarmac, with the handbrake on, on the grass. */
  grip: 13,
  driftGrip: 4.5,
  grassGrip: 6,
  grassDrag: 5,
};

export type Car = { x: number; z: number; heading: number; vx: number; vz: number; steer: number; /** Unwrapped progress round the oval (radians of t since the start line). */ progress: number; t: number };
export type Controls = { throttle: number; brake: number; steer: number; handbrake: boolean };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The oval's point at parameter t, and its outward normal there. */
export function ovalAt(t: number) {
  const x = Math.cos(t) * A;
  const z = Math.sin(t) * B;
  const nx = Math.cos(t) * B;
  const nz = Math.sin(t) * A;
  const n = Math.hypot(nx, nz);
  return { x, z, nx: nx / n, nz: nz / n };
}

/** The nearest point of the oval's centre line to (x, z): its parameter, and how far out (+) or in (−) from it (x, z) is. */
export function nearest(x: number, z: number) {
  let t = Math.atan2(z / B, x / A);
  // Newton on the distance from the point to the curve.
  for (let i = 0; i < 6; i++) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = c * A;
    const pz = s * B;
    const dx = -s * A; // dp/dt
    const dz = c * B;
    const f = (px - x) * dx + (pz - z) * dz;
    const df = dx * dx + dz * dz + (px - x) * -c * A + (pz - z) * -s * B;
    if (Math.abs(df) < 1e-9) break;
    t -= f / df;
  }
  const p = ovalAt(t);
  return { t, offset: (x - p.x) * p.nx + (z - p.z) * p.nz, ...p };
}

/** Where the car starts: on the south straight, a few metres behind the line, pointing along the track (west, toward −x). */
export function gridCar(): Car {
  const t = Math.acos(6 / A);
  const p = ovalAt(t);
  return { x: p.x, z: p.z, heading: headingAlong(t), vx: 0, vz: 0, steer: 0, progress: wrap(t - T_START), t };
}

export type StepResult = { offTrack: boolean; hit: number };

/** Drives the car for `dt` seconds; returns whether it's on the grass and how hard it hit a barrier (m/s into it). */
export function drive(car: Car, c: Controls, dt: number): StepResult {
  const fx = -Math.sin(car.heading);
  const fz = -Math.cos(car.heading);
  const rx = Math.cos(car.heading);
  const rz = -Math.sin(car.heading);
  let vLong = car.vx * fx + car.vz * fz;
  let vLat = car.vx * rx + car.vz * rz;

  const here = nearest(car.x, car.z);
  const offTrack = Math.abs(here.offset) > WIDTH / 2;

  // The wheel turns toward what's asked, less far at speed.
  const limit = CAR.steerMax / (1 + Math.abs(vLong) / 13);
  const want = c.steer * limit;
  car.steer += Math.max(-CAR.steerRate * dt, Math.min(CAR.steerRate * dt, want - car.steer));

  // Along the nose: engine, brakes (or reverse, from a stop), resistance.
  let a = 0;
  if (c.throttle > 0) a += c.throttle * CAR.engine * Math.max(0, 1 - Math.max(0, vLong) / CAR.topSpeed);
  if (c.brake > 0) {
    if (vLong > 0.4) a -= c.brake * CAR.brake;
    else a -= c.brake * CAR.engine * 0.6 * Math.max(0, 1 + vLong / CAR.reverseTop);
  }
  if (c.handbrake) a -= Math.sign(vLong) * 4;
  const resist = CAR.rolling + CAR.drag * vLong * vLong + (offTrack ? CAR.grassDrag * Math.min(1, Math.abs(vLong) / 4) : 0);
  const before = vLong;
  vLong += a * dt;
  // Resistance slows, never reverses.
  const slow = resist * dt;
  vLong = Math.abs(vLong) <= slow ? (c.throttle || c.brake ? vLong : 0) : vLong - Math.sign(vLong) * slow;
  if (!c.throttle && !c.brake && Math.sign(vLong) !== Math.sign(before) && before !== 0) vLong = 0;

  // The tyres pull the sideways slide back — but only so hard (less on grass, far less with the
  // handbrake): take a corner too fast and the car turns but carries on wide, sliding.
  const grip = c.handbrake ? CAR.driftGrip : offTrack ? CAR.grassGrip : CAR.grip;
  vLat -= Math.sign(vLat) * Math.min(Math.abs(vLat), grip * dt);

  // Turning: a bicycle model, as far as the front tyres' grip allows — and more with the handbrake
  // (the rear lets go, the tail swings round, and the slide's held back only weakly: a drift).
  const front = offTrack ? CAR.grassGrip : CAR.grip;
  const maxYaw = (front * 1.25) / Math.max(1, Math.abs(vLong));
  const yaw = Math.max(-maxYaw, Math.min(maxYaw, (vLong * Math.tan(car.steer)) / CAR.wheelbase)) * (c.handbrake ? 1.4 : 1);
  car.vx = fx * vLong + rx * vLat;
  car.vz = fz * vLong + rz * vLat;
  car.heading = wrap(car.heading - yaw * dt);
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // The barriers: either side of the track, a little way off it. How close the car's middle can
  // come depends on how it's turned: side-on, half its width; nose-in, half its length.
  let hit = 0;
  const after = nearest(car.x, car.z);
  const hf = -Math.sin(car.heading) * after.nx - Math.cos(car.heading) * after.nz;
  const hr = Math.cos(car.heading) * after.nx - Math.sin(car.heading) * after.nz;
  const reach = CAR.halfWidth * Math.abs(hr) + CAR.halfLength * Math.abs(hf);
  const outer = WIDTH / 2 + RUNOFF - reach;
  if (Math.abs(after.offset) > outer) {
    const side = Math.sign(after.offset);
    const nx = after.nx * side;
    const nz = after.nz * side;
    // Back inside, and the speed into the wall bounces off it (softly), with a scrape along it.
    const over = Math.abs(after.offset) - outer;
    car.x -= nx * over;
    car.z -= nz * over;
    const into = car.vx * nx + car.vz * nz;
    if (into > 0) {
      hit = into;
      car.vx -= 1.35 * into * nx;
      car.vz -= 1.35 * into * nz;
      const scrape = Math.max(0.55, 1 - into * 0.04);
      car.vx *= scrape;
      car.vz *= scrape;
    }
  }

  // Progress round the oval (backwards counts back).
  car.progress += wrap(after.t - car.t);
  car.t = after.t;
  return { offTrack, hit };
}

/** The track's direction (the way you race) at parameter t, as a unit vector. */
export function along(t: number) {
  const x = -Math.sin(t) * A;
  const z = Math.cos(t) * B;
  const n = Math.hypot(x, z);
  return { x: x / n, z: z / n };
}

/** The heading that points along the track (the way you race) at parameter t. */
export const headingAlong = (t: number) => {
  const d = along(t);
  return Math.atan2(-d.x, -d.z);
};

/** Back on the track after a spin or a crash: on the racing line where you are, pointing the right way, stopped. */
export function rescue(car: Car) {
  const n = nearest(car.x, car.z);
  const keep = Math.max(-WIDTH / 2 + 1.2, Math.min(WIDTH / 2 - 1.2, n.offset));
  car.x = n.x + n.nx * keep;
  car.z = n.z + n.nz * keep;
  car.heading = headingAlong(n.t);
  car.vx = car.vz = 0;
  car.steer = 0;
  car.progress += wrap(n.t - car.t);
  car.t = n.t;
}

/** Laps completed (the start line crossed going forward, all the way round). */
export const lapsDone = (car: Car) => Math.max(0, Math.floor(car.progress / (Math.PI * 2)));

/** Speed along the nose (m/s; negative reversing). */
export const forwardSpeed = (car: Car) => car.vx * -Math.sin(car.heading) + car.vz * -Math.cos(car.heading);

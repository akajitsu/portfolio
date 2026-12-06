import * as CANNON from "cannon-es";

// ─── The court, the hoop and the ball, as rigid bodies (cannon-es) ───────────
// In the court's own coordinates: the site's centre at the origin, its ground
// at y = 0, the hoop on the north side (−z). No three.js here — the scene
// draws what this computes (and it runs on its own, for tuning and tests).

export const COURT_Y = 0.16; // the court's surface
export const BALL_R = 0.12;
export const RIM = { x: 0, y: 3.05, z: -6.75, r: 0.23, tube: 0.02 };
export const BOARD = { y: 3.35, z: -7.05, w: 0.9, h: 0.525, d: 0.03 };
export const POLE = { z: -7.4, half: 0.13, height: 3.6 };
/** The three-point line: an arc this far out round this point. */
export const ARC = { z: -6.4, r: 6.64 };
/** Where the shooter may stand (and how close to the rim). */
export const AREA = { x: 7.1, z0: -6.4, z1: 6.6, nearRim: 0.95 };
export const GRAVITY = 9.82;
/** The ball leaves the hands this high over the floor, this far in front. */
export const RELEASE_UP = 1.62;
export const RELEASE_AHEAD = 0.22;
/** The range of release speeds, for placing the sweet spot on the meter (close shots low, deep shots high). */
export const SPEED_MIN = 4.5;
export const SPEED_MAX = 12.5;
export const SWEET_MIN = 0.1;
export const SWEET_MAX = 0.92;
const AIM_DEEP = 0.06;

/**
 * The release speed the meter gives. Right on the sweet spot it's the ideal
 * shot; a little off, a little short or long (the rim may still be kind);
 * further off, much shorter or longer. Real basketball is this unforgiving
 * only a few centimetres either way — the meter spreads that over a timing
 * window a person can hit, tighter from further out.
 */
export function meterSpeed(power: number, ideal: { speed: number; power: number; d: number }) {
  const e = power - ideal.power;
  return Math.max(2, ideal.speed + meterSlope(ideal.d) * e + 40 * e * e * e);
}
const meterSlope = (d: number) => 1.2 + d * 0.07;

/** The stretch of the meter that drops in (about −3 / +6 cm/s around the ideal speed), to draw as the sweet spot. */
export function sweetSpot(ideal: { power: number; d: number }) {
  const s = meterSlope(ideal.d);
  return { lo: ideal.power - 0.03 / s, hi: ideal.power + 0.06 / s };
}

/** Outside the arc (or beyond it in the corners): three points. */
export const isThree = (x: number, z: number) => Math.hypot(x - RIM.x, z - ARC.z) > ARC.r;

/** Where the ball leaves the hands, for a shooter standing at (x, z) facing the rim. */
export function releasePoint(x: number, z: number, lift = 0) {
  const dx = RIM.x - x;
  const dz = RIM.z - z;
  const d = Math.hypot(dx, dz) || 1;
  return { x: x + (dx / d) * RELEASE_AHEAD, y: COURT_Y + RELEASE_UP + lift, z: z + (dz / d) * RELEASE_AHEAD };
}

/**
 * The shot that drops through the middle of the rim from `from`: a little
 * steeper than the gentlest arc that gets there (a steep ball sees more of
 * the hoop), and the speed that carries it. `power` is that speed on the
 * meter (0…1, may be out of range from very far or very close).
 */
export function idealShot(from: { x: number; y: number; z: number }) {
  const dx = RIM.x - from.x;
  const dz = RIM.z - from.z;
  const d = Math.max(0.05, Math.hypot(dx, dz));
  const h = RIM.y - from.y;
  const angle = Math.min(1.35, Math.PI / 4 + Math.atan2(h, d) / 2 + 0.06);
  const c = Math.cos(angle);
  const t = Math.tan(angle);
  // Aimed a touch past the middle, as shooters do: a hair short catches the front of the rim.
  const reach = d + AIM_DEEP;
  const denom = 2 * c * c * (reach * t - h);
  const speed = denom > 0 ? Math.sqrt((GRAVITY * reach * reach) / denom) : SPEED_MAX;
  const power = Math.max(SWEET_MIN, Math.min(SWEET_MAX, (speed - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)));
  return { d, angle, speed, power, dirX: dx / d, dirZ: dz / d };
}

// Who collides with whom.
const WORLD = 1;
const BALL = 2;
const PLAYER = 4;

export type Court = ReturnType<typeof createCourt>;
export type ShotEvent = { kind: "make" | "miss"; rim: boolean; board: boolean };

export function createCourt() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0) });
  (world.solver as CANNON.GSSolver).iterations = 12;
  const floorMat = new CANNON.Material("floor");
  const rimMat = new CANNON.Material("rim");
  const boardMat = new CANNON.Material("board");
  const ballMat = new CANNON.Material("ball");
  const playerMat = new CANNON.Material("player");
  world.addContactMaterial(new CANNON.ContactMaterial(ballMat, floorMat, { friction: 0.6, restitution: 0.78 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ballMat, rimMat, { friction: 0.25, restitution: 0.5 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ballMat, boardMat, { friction: 0.3, restitution: 0.62 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ballMat, playerMat, { friction: 0.3, restitution: 0.3 }));

  const fixed = (material: CANNON.Material, shape: CANNON.Shape, at: [number, number, number]) => {
    const b = new CANNON.Body({ mass: 0, material, shape, collisionFilterGroup: WORLD, collisionFilterMask: BALL });
    b.position.set(...at);
    world.addBody(b);
    return b;
  };
  const floor = fixed(floorMat, new CANNON.Box(new CANNON.Vec3(30, 0.5, 30)), [0, COURT_Y - 0.5, 0]);
  const board = fixed(boardMat, new CANNON.Box(new CANNON.Vec3(BOARD.w, BOARD.h, BOARD.d)), [0, BOARD.y, BOARD.z]);
  fixed(boardMat, new CANNON.Box(new CANNON.Vec3(POLE.half, POLE.height / 2, POLE.half)), [0, POLE.height / 2, POLE.z]);
  // The rim: a ring of small spheres, close enough that no ball slips between.
  const rim = new CANNON.Body({ mass: 0, material: rimMat, collisionFilterGroup: WORLD, collisionFilterMask: BALL });
  const RIM_BALLS = 28;
  for (let i = 0; i < RIM_BALLS; i++) {
    const a = (i / RIM_BALLS) * Math.PI * 2;
    rim.addShape(new CANNON.Sphere(RIM.tube), new CANNON.Vec3(Math.cos(a) * RIM.r, 0, Math.sin(a) * RIM.r));
  }
  rim.position.set(RIM.x, RIM.y, RIM.z);
  world.addBody(rim);

  const ball = new CANNON.Body({ mass: 0.6, material: ballMat, shape: new CANNON.Sphere(BALL_R), linearDamping: 0, angularDamping: 0.1, collisionFilterGroup: BALL, collisionFilterMask: 0 });
  ball.position.set(0, COURT_Y + 1, 0);
  world.addBody(ball);

  // The shooter, so a ball dropping on them bounces off.
  const player = new CANNON.Body({ type: CANNON.Body.KINEMATIC, material: playerMat, shape: new CANNON.Cylinder(0.3, 0.3, 1.35, 10), collisionFilterGroup: PLAYER, collisionFilterMask: BALL });
  player.position.set(0, COURT_Y + 0.675, 0);
  world.addBody(player);

  /** The ball's flight since it left the hands: what it touched, and how it ended. */
  const run = { live: false, time: 0, rim: false, board: false, floor: false, scored: false, px: 0, py: 0, pz: 0, free: 0 };
  ball.addEventListener("collide", (e: { body: CANNON.Body }) => {
    if (!run.live) return;
    if (e.body === rim) run.rim = true;
    else if (e.body === board) run.board = true;
    else if (e.body === floor) run.floor = true;
  });

  const loose = () => {
    // Rolling to a stop on the court after the shot (air drag only in flight would leave it rolling forever).
    ball.linearDamping = 0.35;
  };

  return {
    world,
    ball,
    run,
    /** In the hands: out of the physics, wherever the scene holds it. */
    hold(x: number, y: number, z: number) {
      ball.collisionFilterMask = 0;
      ball.position.set(x, y, z);
      ball.velocity.setZero();
      ball.angularVelocity.setZero();
      run.live = false;
      run.free = 0;
    },
    /** Shoots from (x, y, z) toward the rim at `speed`, at the ideal angle, with backspin. */
    shoot(from: { x: number; y: number; z: number }, speed: number) {
      const s = idealShot(from);
      ball.position.set(from.x, from.y, from.z);
      ball.velocity.set(s.dirX * Math.cos(s.angle) * speed, Math.sin(s.angle) * speed, s.dirZ * Math.cos(s.angle) * speed);
      ball.angularVelocity.set(-s.dirZ * 7, 0, s.dirX * 7); // backspin
      ball.linearDamping = 0;
      ball.collisionFilterMask = WORLD; // clear of the shooter's own body as it leaves
      ball.wakeUp();
      Object.assign(run, { live: true, time: 0, rim: false, board: false, floor: false, scored: false, px: from.x, py: from.y, pz: from.z, free: 0.25 });
    },
    /** A pass to (x, y, z), arriving in `time` seconds (the rebounder sending it back). */
    pass(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, time = 0.8) {
      ball.position.set(from.x, Math.max(from.y, COURT_Y + BALL_R), from.z);
      ball.velocity.set((to.x - from.x) / time, (to.y - from.y) / time + 0.5 * GRAVITY * time, (to.z - from.z) / time);
      ball.angularVelocity.setZero();
      ball.linearDamping = 0;
      ball.collisionFilterMask = WORLD; // straight into the hands, not off the body
      ball.wakeUp();
      run.live = false;
      run.free = time + 0.3;
    },
    /** Where the shooter is (and how fast they're moving), for the ball to bounce off. */
    movePlayer(x: number, z: number, dt: number) {
      const p = player.position;
      const k = dt > 0 ? 1 / dt : 0;
      player.velocity.set((x - p.x) * k, 0, (z - p.z) * k);
      if (dt <= 0) p.set(x, COURT_Y + 0.675, z);
    },
    /** Advances the world; reports a shot that went in, or one that's over without. */
    step(dt: number): ShotEvent | null {
      world.step(1 / 240, dt, 12);
      const p = ball.position;
      const v = ball.velocity;
      let event: ShotEvent | null = null;
      // Clear of the shooter for a moment after leaving (or reaching) the hands, then solid to them again.
      if (run.free > 0) {
        run.free -= dt;
        if (run.free <= 0 && ball.collisionFilterMask !== 0) ball.collisionFilterMask = WORLD | PLAYER;
      }
      if (run.live) {
        run.time += dt;
        // Through the hoop: down across the rim's plane, inside the ring.
        if (!run.scored && run.py > RIM.y && p.y <= RIM.y && v.y < 0) {
          const t = (run.py - RIM.y) / Math.max(1e-6, run.py - p.y);
          const x = run.px + (p.x - run.px) * t;
          const z = run.pz + (p.z - run.pz) * t;
          if (Math.hypot(x - RIM.x, z - RIM.z) < RIM.r) {
            run.scored = true;
            run.live = false;
            event = { kind: "make", rim: run.rim, board: run.board };
            loose();
          }
        }
        if (run.live && (run.floor || run.time > 5 || p.y < -2)) {
          run.live = false;
          event = { kind: "miss", rim: run.rim, board: run.board };
          loose();
        }
      }
      // The net catches the ball: it slows and drops straight through.
      const dx = p.x - RIM.x;
      const dz = p.z - RIM.z;
      if (p.y < RIM.y && p.y > RIM.y - 0.45 && dx * dx + dz * dz < RIM.r * RIM.r) {
        const k = Math.exp(-7 * dt);
        v.x = v.x * k - dx * (1 - k) * 4;
        v.z = v.z * k - dz * (1 - k) * 4;
        v.y *= Math.exp(-1.5 * dt);
      }
      run.px = p.x;
      run.py = p.y;
      run.pz = p.z;
      return event;
    },
  };
}

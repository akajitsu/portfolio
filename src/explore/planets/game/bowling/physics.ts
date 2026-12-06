import * as CANNON from "cannon-es";

// ─── The lane, the ball and the pins, as rigid bodies (cannon-es) ───────────
// In Bowling Island's own coordinates: the lane runs toward −x along z = 0;
// you bowl from its east end at the pins on the deck at its west end. No
// three.js here — the scene draws what this computes (and it can run on its
// own, for tuning and tests).

export const LANE_Y = 0.2; // the lane's surface
export const LANE_HALF = 0.85;
export const GUTTER_Z = 1.02;
export const BALL_R = 0.17;
export const BALL_START = 5.4;
export const HEAD_PIN = -8.25;
export const PIN_GAP = 0.49;
const PIN_ROW = PIN_GAP * Math.cos(Math.PI / 6);
/** A pin's body sits this far above its base (its weight is low in it). */
export const PIN_COM = 0.2;
export const DECK_END = -10.2;
export const ANGLE_MAX = 0.075;
export const OFFSET_MAX = 0.6;

/** The ten spots, by pin number: 1 at the front, 7–10 across the back (2, 4, 7 on the bowler's left, +z). */
export const SPOTS: [number, number][] = [];
for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) SPOTS.push([HEAD_PIN - row * PIN_ROW, (row / 2 - i) * PIN_GAP]);

/** Ball speed (units/s) for a power of 0…1. */
export const ballSpeed = (power: number) => 6.5 + power * 8.5;

export type Lane = ReturnType<typeof createLane>;

export function createLane() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.allowSleep = true;
  (world.solver as CANNON.GSSolver).iterations = 16;
  const laneMat = new CANNON.Material("lane");
  const ballMat = new CANNON.Material("ball");
  const pinMat = new CANNON.Material("pin");
  world.defaultContactMaterial.friction = 0.3;
  world.defaultContactMaterial.restitution = 0.2;
  world.addContactMaterial(new CANNON.ContactMaterial(ballMat, laneMat, { friction: 0.04, restitution: 0.05 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ballMat, pinMat, { friction: 0.12, restitution: 0.6 }));
  world.addContactMaterial(new CANNON.ContactMaterial(pinMat, pinMat, { friction: 0.15, restitution: 0.6 }));
  world.addContactMaterial(new CANNON.ContactMaterial(pinMat, laneMat, { friction: 0.25, restitution: 0.3 }));

  const fixed = (half: [number, number, number], at: [number, number, number]) => {
    const b = new CANNON.Body({ mass: 0, material: laneMat, shape: new CANNON.Box(new CANNON.Vec3(...half)) });
    b.position.set(...at);
    world.addBody(b);
  };
  fixed([7, 0.1, LANE_HALF], [-1, 0.1, 0]); // the lane
  fixed([7, 0.08, 0.16], [-1, 0.08, GUTTER_Z]); // the gutters
  fixed([7, 0.08, 0.16], [-1, 0.08, -GUTTER_Z]);
  fixed([7, 0.15, 0.04], [-1, 0.3, 1.22]); // their outer walls
  fixed([7, 0.15, 0.04], [-1, 0.3, -1.22]);
  fixed([1.2, 0.1, 1.3], [-9, 0.1, 0]); // the pin deck
  fixed([0.2, 0.7, 1.6], [-10.4, 0.7, 0]); // the back wall
  fixed([1.3, 0.35, 0.05], [-9, 0.55, 1.35]); // kickbacks either side of the deck
  fixed([1.3, 0.35, 0.05], [-9, 0.55, -1.35]);
  fixed([30, 0.5, 30], [0, -1.5, 0]); // anything that falls off lands here

  const ball = new CANNON.Body({ mass: 7, material: ballMat, shape: new CANNON.Sphere(BALL_R), linearDamping: 0.02, angularDamping: 0.04 });
  ball.position.set(BALL_START, LANE_Y + BALL_R, 0);
  world.addBody(ball);

  const pins = SPOTS.map(() => {
    const b = new CANNON.Body({ mass: 1.5, material: pinMat, linearDamping: 0.05, angularDamping: 0.1, sleepSpeedLimit: 0.06, sleepTimeLimit: 0.4 });
    // A tapered column from the base to the head; its weight sits low.
    b.addShape(new CANNON.Cylinder(0.052, 0.066, 0.58, 10), new CANNON.Vec3(0, 0.29 - PIN_COM, 0));
    return b;
  });
  const inWorld = SPOTS.map(() => false);

  /** The ball's run: in the gutter yet, its hook, how long it's rolled / been still. */
  const run = { gutter: false, hook: 0, time: 0, still: 0 };
  const up = new CANNON.Vec3(0, 1, 0);
  const tilt = new CANNON.Vec3();

  return {
    world,
    ball,
    pins,
    inWorld,
    run,
    /** Puts the standing pins on their spots and takes the others away. */
    rack(standing: boolean[]) {
      pins.forEach((b, i) => {
        if (standing[i]) {
          b.position.set(SPOTS[i][0], LANE_Y + PIN_COM, SPOTS[i][1]);
          b.quaternion.set(0, 0, 0, 1);
          b.velocity.setZero();
          b.angularVelocity.setZero();
          if (!inWorld[i]) world.addBody(b);
          inWorld[i] = true;
          b.sleep();
        } else if (inWorld[i]) {
          world.removeBody(b);
          inWorld[i] = false;
        }
      });
    },
    /** Whether exactly these pins stand, upright on their spots. */
    racked(standing: boolean[]) {
      return pins.every((b, i) => {
        if (inWorld[i] !== standing[i]) return false;
        if (!standing[i]) return true;
        const dx = b.position.x - SPOTS[i][0];
        const dz = b.position.z - SPOTS[i][1];
        b.quaternion.vmult(up, tilt);
        return dx * dx + dz * dz < 1e-4 && tilt.y > 0.999;
      });
    },
    /** The ball in hand at the line, `offset` across. */
    hold(offset: number) {
      ball.position.set(BALL_START, LANE_Y + BALL_R, offset);
      ball.velocity.setZero();
      ball.angularVelocity.setZero();
      ball.sleep();
    },
    /** Bowls: from `offset` across, `angle` off straight (+ toward +z), at `power`, with `spin` (−1…1). */
    bowl(offset: number, angle: number, power: number, spin: number) {
      // Everything awake: a sleeping pin would meet the ball like a wall.
      ball.wakeUp();
      for (const p of pins) p.wakeUp();
      const speed = ballSpeed(power);
      ball.position.set(BALL_START, LANE_Y + BALL_R, offset);
      ball.velocity.set(-Math.cos(angle) * speed, 0, Math.sin(angle) * speed);
      ball.angularVelocity.set(0, 0, speed / BALL_R); // rolling (about z, toward −x)
      run.hook = spin;
      run.gutter = false;
      run.time = 0;
      run.still = 0;
    },
    /** Advances the world; true once the ball's run is over (in the pit, stopped, or out of time). */
    step(dt: number) {
      world.step(1 / 120, dt, 8);
      run.time += dt;
      const p = ball.position;
      // The hook: the spin bites once the ball has skidded a while.
      if (!run.gutter && p.x < 2 && p.x > HEAD_PIN + 0.4 && run.hook) ball.velocity.z += run.hook * 1.25 * dt;
      // Off the lane's edge: into the gutter, and along it to the end.
      if (!run.gutter && p.x > HEAD_PIN + 0.2 && Math.abs(p.z) > LANE_HALF + 0.01) run.gutter = true;
      if (run.gutter && p.x > DECK_END) {
        p.z = Math.sign(p.z) * GUTTER_Z;
        ball.velocity.z = 0;
      }
      run.still = ball.velocity.length() < 0.2 ? run.still + dt : 0;
      return p.x < DECK_END + 0.25 || run.still > 0.5 || run.time > 7 || p.y < -0.5;
    },
    /** Which pins stand: upright and still on the deck. */
    standing() {
      return pins.map((b, i) => {
        if (!inWorld[i]) return false;
        b.quaternion.vmult(up, tilt);
        return tilt.y > 0.82 && b.position.y > LANE_Y + PIN_COM - 0.1;
      });
    },
  };
}

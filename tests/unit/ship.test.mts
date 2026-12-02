// Unit tests for src/explore/lib/shipPhysics.ts — run with: npm test

const mod = await import("../../src/explore/lib/shipPhysics.ts");
const { createShipState, stepShip, SHIP } = mod;

const bounds = { cx: 0, cz: -20, soft: 84, hard: 90 };
const idle = { throttle: 0, turn: 0, boost: false };
const fwd = { throttle: 1, turn: 0, boost: false };
let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const run = (s: any, input: any, seconds: number, dt = 1 / 60, colliders: any[] = []) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) stepShip(s, input, dt, colliders, bounds);
  return s;
};

// 1. Acceleration: reaches cruise speed in about a second, never exceeds it.
{
  const s = createShipState(0, 40);
  run(s, fwd, 0.5);
  const half = s.speed;
  run(s, fwd, 1.5);
  check("accelerates", half > 5 && half < SHIP.maxSpeed, `speed after 0.5s = ${half.toFixed(2)}`);
  check("caps at cruise speed", Math.abs(s.speed - SHIP.maxSpeed) < 1e-6, `speed after 2s = ${s.speed.toFixed(2)}`);
  check("moves north (−z)", s.z < 40 - 15 && Math.abs(s.x) < 1e-6, `z ${s.z.toFixed(2)}, x ${s.x.toFixed(3)}`);
}

// 2. Natural deceleration: glides, then stops.
{
  const s = run(createShipState(0, 40), fwd, 2);
  run(s, idle, 1);
  const after1 = s.speed;
  run(s, idle, 4);
  check("glides when released", after1 > 1 && after1 < SHIP.maxSpeed * 0.4, `speed 1s after release = ${after1.toFixed(2)}`);
  check("comes to rest", s.speed === 0, `speed 5s after release = ${s.speed}`);
}

// 3. Braking is firm; reverse is slow.
{
  const s = run(createShipState(0, 40), fwd, 2);
  run(s, { throttle: -1, turn: 0, boost: false }, 0.5);
  check("brakes quickly", s.speed <= 0, `speed after 0.5s braking = ${s.speed.toFixed(2)}`);
  run(s, { throttle: -1, turn: 0, boost: false }, 3);
  check("reverse capped", Math.abs(s.speed + SHIP.reverseMaxSpeed) < 1e-6, `reverse speed = ${s.speed.toFixed(2)}`);
}

// 4. Turning eases in, works while stopped, and a half turn takes ~1.6s.
{
  const s = createShipState(0, 40);
  run(s, { throttle: 0, turn: 1, boost: false }, 0.05);
  const early = s.yawRate;
  run(s, { throttle: 0, turn: 1, boost: false }, 1.6);
  check("turn eases in (no snap)", early > 0 && early < SHIP.maxYawRate * 0.5, `yaw rate after 50ms = ${early.toFixed(2)}`);
  check("turns in place", s.heading > Math.PI * 0.85 && s.heading < Math.PI * 1.05, `heading after ~1.65s = ${((s.heading * 180) / Math.PI).toFixed(0)}°`);
  run(s, idle, 0.6);
  check("turn eases out", Math.abs(s.yawRate) < 0.05, `yaw rate 0.6s after release = ${s.yawRate.toFixed(3)}`);
}

// 5. Not slippery: after a 90° turn at speed, velocity follows the nose.
{
  const s = run(createShipState(0, 40), fwd, 2);
  run(s, { throttle: 1, turn: 1, boost: false }, 0.83);
  run(s, fwd, 0.5);
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
  const vlen = Math.hypot(s.vx, s.vz);
  const align = (s.vx * fx + s.vz * fz) / vlen;
  check("velocity follows the nose", align > 0.99, `alignment 0.5s after turn = ${align.toFixed(4)}`);
}

// 6. Boost is unlimited: no fuel, no cooldown. Held, it eases up to a capped
//    top speed and stays there; released, the ship eases back to normal speed.
{
  const OPEN = { cx: 0, cz: 0, soft: 1e6, hard: 1e6 + 10 };
  const fly = (s: any, input: any, seconds: number, cruise = 1, each?: (s: any) => void) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
      stepShip(s, input, 1 / 60, [], OPEN, cruise);
      each?.(s);
    }
    return s;
  };
  const boost = { throttle: 0, turn: 0, boost: true };
  const s = fly(createShipState(0, 60), fwd, 2);
  fly(s, boost, 1);
  const boosted = s.speed;
  let off = 0;
  fly(s, boost, 30, 1, (st) => !st.boosting && off++);
  check("boost speeds up", boosted > SHIP.maxSpeed + 8, `speed after 1s boost = ${boosted.toFixed(2)}`);
  check("boost never runs out (held 30s)", off === 0 && Math.abs(s.speed - SHIP.boostMaxSpeed) < 0.05, `frames without boost: ${off}; speed ${s.speed.toFixed(2)}`);
  check("no fuel, reserve or cooldown in the ship's state", !("boostEnergy" in s) && !("boostCooldown" in s) && !("boostLocked" in s), Object.keys(s).join(", "));

  // Eases into its top speed (no kink when it gets there), with no jolts.
  const speeds: number[] = [];
  fly(fly(createShipState(0, 60), fwd, 4), { throttle: 1, turn: 0, boost: true }, 3, 1, (st) => speeds.push(st.speed));
  const accel = speeds.slice(1).map((v, i) => (v - speeds[i]) * 60);
  const nearTop = accel[speeds.findIndex((v) => v > SHIP.boostMaxSpeed - 1)];
  const jerk = Math.max(...accel.slice(1).map((a, i) => Math.abs(a - accel[i])));
  check("boost eases into its top speed", accel[3] > 25 && nearTop < accel[3] * 0.4 && jerk < 30, `accel ${accel[3].toFixed(1)} → ${nearTop.toFixed(1)} u/s² near the top; largest change per frame ${jerk.toFixed(1)}`);

  const e = fly(createShipState(0, 60), { throttle: 1, turn: 0, boost: true }, 1);
  fly(e, fwd, 0.3);
  const easing = e.speed;
  fly(e, fwd, 1.7);
  check("over-speed eases (not snaps) back to cruise", easing > SHIP.maxSpeed + 5 && Math.abs(e.speed - SHIP.maxSpeed) < 1.5, `0.3s after boost: ${easing.toFixed(1)}, 2s after: ${e.speed.toFixed(2)}`);

  let peak = 0;
  fly(createShipState(0, 0), { throttle: 1, turn: 0, boost: true }, 20, 3.2, (st) => (peak = Math.max(peak, st.speed)));
  check("open space: boost is capped", peak <= SHIP.boostCeiling + 1e-6 && peak > SHIP.boostCeiling * 0.97, `peak ${peak.toFixed(2)} (cap ${SHIP.boostCeiling})`);

  const braking = fly(createShipState(0, 60), fwd, 2);
  fly(braking, { throttle: -1, turn: 0, boost: true }, 0.3);
  check("no boost while braking", !braking.boosting && braking.speed < SHIP.maxSpeed, `boosting=${braking.boosting}, speed ${braking.speed.toFixed(2)}`);

  const turning = fly(createShipState(0, 60), { throttle: 1, turn: 1, boost: true }, 3);
  check("turning stays responsive while boosting", Math.abs(turning.yawRate - SHIP.maxYawRate * SHIP.boostTurnScale) < 0.01, `${turning.yawRate.toFixed(2)} rad/s`);
}

// 7. Collisions: flying straight at a landmark never enters it; ship slides.
{
  const collider = { x: 0, z: 20, radius: 5 };
  const s = createShipState(0, 40);
  let minDist = Infinity;
  for (let t = 0; t < 4; t += 1 / 60) {
    stepShip(s, fwd, 1 / 60, [collider], bounds);
    minDist = Math.min(minDist, Math.hypot(s.x - collider.x, s.z - collider.z));
  }
  check("never penetrates a collider", minDist >= collider.radius + SHIP.radius - 1e-6, `closest approach ${minDist.toFixed(3)} (limit ${collider.radius + SHIP.radius})`);
  check("head-on: held at the surface", Math.hypot(s.vx, s.vz) < 0.5, `actual velocity while pressed against it = ${Math.hypot(s.vx, s.vz).toFixed(3)}`);
  const glancing = createShipState(1.5, 40);
  run(glancing, fwd, 5, 1 / 60, [collider]);
  check("glancing hit slides past", glancing.z < 10, `z after 5s glancing = ${glancing.z.toFixed(1)}`);
}

// 8. World edge: never escapes, even boosting straight out.
{
  const s = createShipState(0, -80); // near the north edge, facing north
  let maxR = 0;
  for (let t = 0; t < 8; t += 1 / 60) {
    stepShip(s, { throttle: 1, turn: 0, boost: true }, 1 / 60, [], bounds);
    maxR = Math.max(maxR, Math.hypot(s.x - bounds.cx, s.z - bounds.cz));
  }
  check("contained by the world edge", maxR <= bounds.hard + 1e-6, `max radius ${maxR.toFixed(2)} (hard ${bounds.hard})`);

  // At full open-space boost, nose-first: a steady brake to a stop just inside the edge.
  const big = { cx: 0, cz: 0, soft: 460, hard: 498 };
  const b = createShipState(0, -300, 0);
  let furthest = 0;
  let hardest = 0;
  let prev = 0;
  for (let t = 0; t < 15; t += 1 / 60) {
    stepShip(b, { throttle: 1, turn: 0, boost: true }, 1 / 60, [], big, 3.2);
    furthest = Math.max(furthest, Math.hypot(b.x, b.z));
    if (prev > 3) hardest = Math.max(hardest, (prev - b.speed) * 60); // (the last crawl to rest isn't a jolt)
    prev = b.speed;
  }
  check("held boost at the edge: a smooth stop just inside", b.speed < 0.5 && furthest <= big.hard - SHIP.edgeMargin + 0.05 && hardest < SHIP.edgeBrake * 1.6, `stopped at ${furthest.toFixed(2)} (edge ${big.hard}), hardest braking ${hardest.toFixed(1)} u/s²`);
  const r = createShipState(0, -470, Math.PI); // facing south, reversing north toward the edge
  let rFar = 0;
  for (let t = 0; t < 15; t += 1 / 60) {
    stepShip(r, { throttle: -1, turn: 0, boost: false }, 1 / 60, [], big, 3.2);
    rFar = Math.max(rFar, Math.hypot(r.x, r.z));
  }
  check("reversing into the edge: stops just inside it", rFar <= big.hard - SHIP.edgeMargin + 0.05 && Math.abs(r.speed) < 0.5, `furthest ${rFar.toFixed(2)}, speed ${r.speed.toFixed(2)}`);
}

// 9. Frame-rate independence: 30 fps and 144 fps give nearly the same path.
{
  const a = run(createShipState(0, 40), { throttle: 1, turn: 0.4, boost: false }, 3, 1 / 30);
  const b = run(createShipState(0, 40), { throttle: 1, turn: 0.4, boost: false }, 3, 1 / 144);
  const gap = Math.hypot(a.x - b.x, a.z - b.z);
  check("frame-rate independent", gap < 0.5, `position difference 30 vs 144 fps after 3s = ${gap.toFixed(3)}`);
}

// 10. Big hitch: a 2-second frame is capped, not a teleport.
{
  const s = run(createShipState(0, 40), fwd, 2);
  const z0 = s.z;
  stepShip(s, fwd, 2, [], bounds);
  check("long frames are capped", z0 - s.z < SHIP.maxSpeed * 0.1 + 1e-6, `moved ${(z0 - s.z).toFixed(2)} in one 2s frame`);
}

// 12. Analog throttle (the touch stick): a partial push cruises at a partial speed.
{
  const s = run(createShipState(0, 40), { throttle: 0.5, turn: 0, boost: false }, 3);
  check("half throttle cruises at half speed", Math.abs(s.speed - SHIP.maxSpeed * 0.5) < 0.05, `speed ${s.speed.toFixed(2)}`);
  run(s, { throttle: 1, turn: 0, boost: false }, 2);
  const full = s.speed;
  run(s, { throttle: 0.25, turn: 0, boost: false }, 3);
  check("easing off the stick slows smoothly to the new speed", full > 11.9 && Math.abs(s.speed - SHIP.maxSpeed * 0.25) < 0.3, `${full.toFixed(2)} → ${s.speed.toFixed(2)}`);
  const b = run(createShipState(0, 40), { throttle: 0.3, turn: 0, boost: true }, 1);
  check("boost still reaches boost speed from a partial push", b.speed > SHIP.maxSpeed * 1.5, `speed ${b.speed.toFixed(2)}`);
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);

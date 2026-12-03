// Unit tests for src/explore/lib/hyperspace.ts: the speed and distance
// curves shared by the arrival and fast travel's jump — run with: npm test
const { distanceTable, speedAt, HYPERSPACE_SPEED } = await import("../../src/explore/lib/hyperspace.ts");

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};

// The arrival's curve (ArrivalSequence) and the jump's (HyperspaceJump).
const ARRIVAL = { accelerate: [1.2, 3.0], cruiseUntil: 4.0, stop: 6.3 } as const;
const JUMP = { accelerate: [0.15, 1.0], cruiseUntil: 1.9, stop: 4.2 } as const;

for (const [name, c] of [
  ["arrival", ARRIVAL],
  ["jump", JUMP],
] as const) {
  const left = distanceTable(c);
  check(`${name}: at rest before it starts and when it stops`, speedAt(c, c.accelerate[0] - 0.01) === 0 && speedAt(c, c.stop) === 0, `speed ${speedAt(c, 0)} → ${speedAt(c, c.stop)}`);
  check(`${name}: full speed through the cruise`, speedAt(c, (c.accelerate[1] + c.cruiseUntil) / 2) === 1, "1");
  // Never faster than the speed allows, never backwards, and nothing left at the end.
  let ok = true;
  let prev = left(0);
  const dt = 1 / 240;
  for (let t = dt; t <= c.stop + 1e-9; t += dt) {
    const d = left(t);
    const moved = prev - d;
    if (moved < -1e-9 || moved > HYPERSPACE_SPEED * dt * 1.001) ok = false;
    prev = d;
  }
  check(`${name}: the ship only ever moves forward, at the curve's speed`, ok, "sampled at 240 Hz");
  check(`${name}: it ends exactly on its mark`, left(c.stop) === 0 && left(c.stop + 1) === 0, `${left(c.stop)} units left`);
}

// The arrival hasn't changed by moving into the shared module: its total run-in.
const arrival = distanceTable(ARRIVAL)(0);
check("arrival: same run-in as before (≈ 913 units)", Math.abs(arrival - 913.5) < 2, `${arrival.toFixed(1)} units`);

// The jump's drop out is the arrival's, to the frame: same speed and distance left at every moment.
const shift = ARRIVAL.cruiseUntil - JUMP.cruiseUntil;
const a = distanceTable(ARRIVAL);
const j = distanceTable(JUMP);
let worst = 0;
for (let t = JUMP.cruiseUntil; t <= JUMP.stop; t += 0.01) {
  worst = Math.max(worst, Math.abs(speedAt(JUMP, t) - speedAt(ARRIVAL, t + shift)), Math.abs(j(t) - a(t + shift)) / 100);
}
check("the jump drops out of hyperspace exactly as the arrival does", worst < 0.01, `largest difference ${worst.toFixed(4)}`);

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);

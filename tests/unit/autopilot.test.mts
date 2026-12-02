// Unit tests for src/lib/autopilot.ts, against the real destination layout — run with: npm test
const { planRoute, sampleRoute, parkingSpot, headingAlong } = await import("../../src/explore/lib/autopilot.ts");

// Mirrors src/data/destinations.ts (positions, radii) and the colliders the landmarks register.
const D = {
  welcome: { position: [0, 0, 46], interactionRadius: 10, arrivalDistance: 9, colliders: [[0, 0, 5.4]] },
  projects: {
    position: [-170, 0, -170], interactionRadius: 18, arrivalDistance: 16.5,
    // hub + every point the two orbiting planets can occupy (orbit radius, collider radius)
    colliders: [[0, 0, 4]], orbits: [[8.5, 1.7 * 1.6], [12.3, 1.35 * 1.5]],
  },
  experience: { position: [120, 3, -320], interactionRadius: 16, arrivalDistance: 13, colliders: [] },
  knowledge: { position: [-130, 2, -520], interactionRadius: 15, arrivalDistance: 10.5, colliders: [], orbits: [[5, 1]] },
  contact: { position: [30, 1.5, -705], interactionRadius: 12, arrivalDistance: 8, approach: [0, 1], colliders: [[-5.25, 0, 0.6], [5.25, 0, 0.6]] },
};
const SHIP_R = 1.1;
// WORLD_BOUNDS.soft − 2, as the Autopilot passes it.
const bounds = { cx: 0, cz: -330, radius: 458 };
let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};

// Start points: the spawn, inside every system, open space between them, and near the chart's rim.
const starts = [
  { x: 0, z: 59, heading: 0 },
  { x: -150, z: -150, heading: 1.2 },
  { x: 140, z: -300, heading: -2 },
  { x: -110, z: -500, heading: Math.PI },
  { x: 40, z: -700, heading: 0.4 },
  { x: 0, z: -250, heading: 2.5 },
  { x: 380, z: -330, heading: -1.6 },
  { x: -300, z: -620, heading: 0.9 },
];

for (const [id, d] of Object.entries(D)) {
  let worstClear = Infinity;
  let worstInside = -Infinity;
  let maxDuration = 0;
  let minDuration = Infinity;
  let facingErr = 0;
  for (const s of starts) {
    const r = planRoute(s, d, bounds);
    const cx = d.position[0], cz = d.position[2];
    const dist = Math.hypot(r.p3.x - cx, r.p3.z - cz);
    worstInside = Math.max(worstInside, dist - d.interactionRadius);
    for (const [ox, oz, rad] of d.colliders) worstClear = Math.min(worstClear, Math.hypot(r.p3.x - (cx + ox), r.p3.z - (cz + oz)) - (rad + SHIP_R));
    for (const [orbit, rad] of d.orbits ?? []) worstClear = Math.min(worstClear, Math.abs(dist - orbit) - (rad + SHIP_R));
    maxDuration = Math.max(maxDuration, r.duration);
    minDuration = Math.min(minDuration, r.duration);
    // Facing the centre on arrival?
    const fx = -Math.sin(r.finalHeading), fz = -Math.cos(r.finalHeading);
    const toC = [(cx - r.p3.x) / dist, (cz - r.p3.z) / dist];
    facingErr = Math.max(facingErr, 1 - (fx * toC[0] + fz * toC[1]));
    // End of the path arrives moving toward the centre too.
    const end = sampleRoute(r, 0.999);
    const tl = Math.hypot(end.tx, end.tz);
    facingErr = Math.max(facingErr, 1 - ((end.tx / tl) * toC[0] + (end.tz / tl) * toC[1]));
  }
  check(`${id}: parks inside its reach`, worstInside < 0, `worst ${(-worstInside).toFixed(2)} units inside the ${d.interactionRadius}-unit radius`);
  check(`${id}: parks clear of every collider`, worstClear > 0, `closest clearance ${worstClear === Infinity ? "n/a (no colliders)" : worstClear.toFixed(2)}`);
  check(`${id}: arrives facing it`, facingErr < 1e-3, `max misalignment ${facingErr.toExponential(1)}`);
  check(`${id}: trip length 2.2–8.5 s`, minDuration >= 2.2 && maxDuration <= 8.5, `${minDuration.toFixed(1)}–${maxDuration.toFixed(1)} s`);
}

// The path starts where the ship is, leaving along its nose, and lifts off the chart.
{
  const s = { x: 0, z: 59, heading: 0 };
  const r = planRoute(s, D.contact, bounds);
  const a = sampleRoute(r, 0), b = sampleRoute(r, 0.001), mid = sampleRoute(r, 0.5), end = sampleRoute(r, 1);
  check("starts at the ship", Math.hypot(a.x - s.x, a.z - s.z) < 1e-9, `(${a.x}, ${a.z})`);
  // Direction of travel at t = 0 (the curve's tangent), vs the nose (0, −1).
  const tl = Math.hypot(a.tx, a.tz);
  const along = (a.tx / tl) * 0 + (a.tz / tl) * -1;
  check("leaves along the nose", along > 1 - 1e-9 && b.z < a.z, `starting direction · nose = ${along.toFixed(9)}`);
  check("lifts above the chart mid-trip, lands level", mid.y > 8 && Math.abs(a.y) < 1e-9 && Math.abs(end.y) < 1e-9, `mid height ${mid.y.toFixed(1)}`);
  check("the gate is approached from the south", Math.abs(r.p3.x - 30) < 1e-9 && r.p3.z > -705, `parks at (${r.p3.x}, ${r.p3.z})`);
  check("a crossing of the whole universe stays under 8.5 s", r.duration <= 8.5 && r.duration > 7, `${r.distance.toFixed(0)} units in ${r.duration.toFixed(1)} s`);
}

// Short hops inside a system stay quick, as before the universe grew.
{
  const r = planRoute({ x: -170, z: -140, heading: 0 }, D.projects, bounds);
  check("a short hop inside a system stays short", r.duration < 3.2, `${r.distance.toFixed(1)} units in ${r.duration.toFixed(2)} s`);
}

// Heading unwrapping: no 2π jumps.
{
  let h = 3.1;
  const h2 = headingAlong(Math.sin(3.2) * -1, Math.cos(3.2) * -1, h); // a direction just past π
  check("heading never jumps by 2π", Math.abs(h2 - h) < 0.2, `${h.toFixed(2)} → ${h2.toFixed(2)}`);
}

// Parking side: from the east you park on the east side.
{
  const p = parkingSpot({ x: -80, z: -170 }, D.projects);
  check("parks on the side you came from", p.spot.x > -170 && Math.abs(p.spot.z + 170) < 1e-9, `(${p.spot.x.toFixed(1)}, ${p.spot.z.toFixed(1)})`);
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);

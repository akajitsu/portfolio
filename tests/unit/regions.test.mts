// Unit tests for src/lib/regionMath.ts and cruising in src/lib/shipPhysics.ts — run with: npm test
const { cruiseFactor, nearestRegion, regionAt, CRUISE, LEAVE_FACTOR } = await import("../../src/explore/lib/regionMath.ts");
const { createShipState, stepShip, SHIP } = await import("../../src/explore/lib/shipPhysics.ts");

// Mirrors src/data/regions.ts (id, centre, radius) and the world bounds in src/data/destinations.ts.
const REGIONS = [
  { id: "origin", center: [0, 46], radius: 72 },
  { id: "nebula", center: [-170, -170], radius: 80 },
  { id: "frontier", center: [120, -320], radius: 76 },
  { id: "knowledge", center: [-130, -520], radius: 76 },
  { id: "outer", center: [30, -705], radius: 80 },
] as const;
const WORLD = { cx: 0, cz: -330, radius: 500 };
const bounds = { cx: WORLD.cx, cz: WORLD.cz, soft: WORLD.radius - 40, hard: WORLD.radius - 2 };

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};

// ── Layout ──
{
  let overlap = Infinity;
  for (let i = 0; i < REGIONS.length; i++)
    for (let j = i + 1; j < REGIONS.length; j++) {
      const a = REGIONS[i], b = REGIONS[j];
      overlap = Math.min(overlap, Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) - a.radius - b.radius);
    }
  check("systems are separated by open space", overlap > 60, `smallest gap between system rims ${overlap.toFixed(0)} units`);
  const inside = REGIONS.every((r) => Math.hypot(r.center[0] - WORLD.cx, r.center[1] - WORLD.cz) + r.radius < bounds.soft + 10);
  check("every system lies inside the world", inside, `soft edge at ${bounds.soft}`);
  const legs = REGIONS.slice(1).map((r, i) => Math.hypot(r.center[0] - REGIONS[i].center[0], r.center[1] - REGIONS[i].center[1]));
  check("each leg of the journey is a real crossing (200–400 units)", legs.every((l) => l > 200 && l < 400), legs.map((l) => l.toFixed(0)).join(", "));
}

// ── Which system am I in? ──
{
  check("the spawn point is in the Origin System", regionAt(REGIONS, 0, 59) === "origin", String(regionAt(REGIONS, 0, 59)));
  check("halfway between systems is open space", regionAt(REGIONS, -85, -62) === null, String(regionAt(REGIONS, -85, -62)));
  const r = REGIONS[1];
  const justOut = r.center[0] + r.radius * 1.05;
  check("leaving takes a little extra distance (no flicker)", regionAt(REGIONS, justOut, r.center[1], "nebula") === "nebula" && regionAt(REGIONS, justOut, r.center[1]) === null, `at ${(r.radius * 1.05).toFixed(0)} units out`);
  check("and you do leave past the hysteresis", regionAt(REGIONS, r.center[0] + r.radius * (LEAVE_FACTOR + 0.01), r.center[1], "nebula") === null, `LEAVE_FACTOR ${LEAVE_FACTOR}`);
  const n = nearestRegion(REGIONS, 100, -300);
  check("nearest system", n.region.id === "frontier" && n.edge < 0, `${n.region.id}, ${n.edge.toFixed(1)} from its rim`);
}

// ── Cruise factor ──
{
  check("normal speed inside a system", cruiseFactor(REGIONS, 0, 46) === 1 && cruiseFactor(REGIONS, 30, 30) === 1, `${cruiseFactor(REGIONS, 30, 30)}`);
  const mid = cruiseFactor(REGIONS, 250, -100);
  check("full cruise in open space", Math.abs(mid - CRUISE.max) < 1e-9, `×${mid.toFixed(2)}`);
  let prev = 1;
  let monotonic = true;
  for (let d = 0; d <= CRUISE.ramp + 10; d += 2) {
    const f = cruiseFactor(REGIONS, 72 + d, 46);
    if (f < prev - 1e-9) monotonic = false;
    prev = f;
  }
  check("eases up smoothly from a system's rim", monotonic && prev === CRUISE.max, `reaches ×${prev.toFixed(2)} ${CRUISE.ramp} units out`);
}

// ── Flying with cruise ──
const run = (s: any, input: any, seconds: number, cruise: number) => {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) stepShip(s, input, 1 / 60, [], bounds, cruise);
  return s;
};
{
  const s = run(createShipState(250, -100), { throttle: 1, turn: 0, boost: false }, 4, CRUISE.max);
  check("cruises much faster in open space", Math.abs(s.speed - SHIP.maxSpeed * CRUISE.max) < 1e-6, `top speed ${s.speed.toFixed(1)} (×${CRUISE.max})`);
  // Entering a system: cruise drops to 1 and the ship eases down, without a jolt.
  let maxDrop = 0;
  let prev = s.speed;
  for (let i = 0; i < 180; i++) {
    stepShip(s, { throttle: 1, turn: 0, boost: false }, 1 / 60, [], bounds, 1);
    maxDrop = Math.max(maxDrop, prev - s.speed);
    prev = s.speed;
  }
  check("eases back to landmark speed on entering a system", Math.abs(s.speed - SHIP.maxSpeed) < 0.2 && maxDrop < 1.5, `now ${s.speed.toFixed(2)}, largest drop per frame ${maxDrop.toFixed(2)}`);
  const b = run(createShipState(250, -100), { throttle: 1, turn: 0, boost: true }, 1.5, CRUISE.max);
  check("boost scales with cruise too", b.speed > SHIP.boostMaxSpeed * 1.5, `speed ${b.speed.toFixed(1)}`);
  const c = run(createShipState(250, -100), { throttle: 1, turn: 0, boost: false }, 4, 1);
  check("cruise 1 is the classic flight model", Math.abs(c.speed - SHIP.maxSpeed) < 1e-6, `speed ${c.speed.toFixed(2)}`);
}

// The edge still stops a ship at full cruise.
{
  const s = createShipState(WORLD.cx + 400, WORLD.cz, -Math.PI / 2); // heading east, toward the rim
  let maxR = 0;
  for (let i = 0; i < 60 * 12; i++) {
    stepShip(s, { throttle: 1, turn: 0, boost: true }, 1 / 60, [], bounds, CRUISE.max);
    maxR = Math.max(maxR, Math.hypot(s.x - WORLD.cx, s.z - WORLD.cz));
  }
  check("never passes the world's edge, even at full cruise", maxR <= bounds.hard + 1e-6, `furthest ${maxR.toFixed(2)} (hard edge ${bounds.hard})`);
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);

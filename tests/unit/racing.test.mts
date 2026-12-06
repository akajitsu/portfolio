// Unit tests for racing (src/explore/planets/game/racing): the car's handling on the circuit, the
// barriers, laps and the race's clock and records — run with: npm test
const { A, B, CAR, LAPS, RUNOFF, WIDTH, along, drive, forwardSpeed, gridCar, headingAlong, lapsDone, nearest, ovalAt, rescue } = await import("../../src/explore/planets/game/racing/physics.ts");
const { lapClock, lapDone, race, startRace, tickCountdown, useRacing } = await import("../../src/explore/planets/game/racing/state.ts");

type Car = ReturnType<typeof gridCar>;
let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const dt = 1 / 120;
const free = { throttle: 0, brake: 0, steer: 0, handbrake: false };

/** A driver: steers for a point ahead on the racing line; with `brakes`, slows for the bend ahead to what the grip allows (× `push`). */
function lapsBy({ brakes, push = 1, cruise = Infinity }: { brakes: boolean; push?: number; cruise?: number }) {
  const car = gridCar();
  let time = 0;
  let hits = 0;
  let top = 0;
  const times: number[] = [];
  let last = 0;
  while (time < 120 && lapsDone(car) < LAPS) {
    const n = nearest(car.x, car.z);
    const target = ovalAt(n.t + 0.35);
    const want = Math.atan2(-(target.x - car.x), -(target.z - car.z));
    const err = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading));
    const v = forwardSpeed(car);
    let limit = cruise;
    if (brakes) {
      // The tightest bend in the next ~25 m: the speed its radius allows at this grip.
      let k = 0;
      for (let s = 0; s < 1; s += 0.1) {
        const t = n.t + s;
        const dx = -Math.sin(t) * A, dz = Math.cos(t) * B, ddx = -Math.cos(t) * A, ddz = -Math.sin(t) * B;
        k = Math.max(k, Math.abs(dx * ddz - dz * ddx) / Math.pow(dx * dx + dz * dz, 1.5));
      }
      limit = Math.min(limit, Math.sqrt((CAR.grip * push) / k));
    }
    const r = drive(car, { throttle: v < limit ? 1 : 0, brake: v > limit + 1 ? 1 : 0, steer: Math.max(-1, Math.min(1, -err * 3)), handbrake: false }, dt);
    if (r.hit > 0.5) hits++;
    top = Math.max(top, v);
    time += dt;
    if (lapsDone(car) > times.length) {
      times.push(time - last);
      last = time;
    }
  }
  return { times, hits, top, laps: lapsDone(car) };
}

// The circuit: the grid is just behind the line, pointing the way round.
const grid = gridCar();
check("the grid is a few metres before the line, facing along the track", grid.progress < 0 && grid.progress > -0.4 && Math.abs(grid.heading - headingAlong(grid.t)) < 1e-9, `progress ${grid.progress.toFixed(3)}`);
const probe = ovalAt(2.2);
const off = nearest(probe.x + probe.nx * 2.5, probe.z + probe.nz * 2.5);
check("nearest() finds the point and the offset off the line", Math.abs(off.t - 2.2) < 1e-4 && Math.abs(off.offset - 2.5) < 1e-4, `t ${off.t.toFixed(5)}, offset ${off.offset.toFixed(5)}`);

// Driving: braking for the bends gets round cleanly; flat out slides into the barriers.
const clean = lapsBy({ brakes: true });
check("braking for the bends: three laps, no barrier hit", clean.laps === LAPS && clean.hits === 0, `laps ${clean.times.map((t) => t.toFixed(2)).join(" / ")} s, top ${(clean.top * 3.6).toFixed(0)} km/h`);
check("…at a lap time of 10–15 s and a top speed of 60–100 km/h", clean.times.every((t) => t > 10 && t < 15) && clean.top * 3.6 > 60 && clean.top * 3.6 < 100);
const flat = lapsBy({ brakes: false });
check("flat out, never braking, the car slides wide into the barriers", flat.hits > 0, `${flat.hits} barrier contacts`);
const late = lapsBy({ brakes: true, push: 1.8 });
const steady = lapsBy({ brakes: false, cruise: 9 });
check("braking late is slower than braking right; dawdling slower still", late.times[2] > clean.times[2] && steady.times[2] > clean.times[2], `late ${late.times[2]?.toFixed(2)} s, at 9 m/s ${steady.times[2]?.toFixed(2)} s, right ${clean.times[2].toFixed(2)} s`);

// The barriers hold: driven straight at the outer one, flat out, the car stops at it.
{
  const car = gridCar();
  car.heading = Math.PI; // facing south, straight at the outer barrier
  let worst = 0;
  for (let i = 0; i < 360; i++) {
    drive(car, { ...free, throttle: 1 }, dt);
    worst = Math.max(worst, nearest(car.x, car.z).offset);
  }
  check("nose-first into the barrier: the car's front stops at it", worst <= WIDTH / 2 + RUNOFF - CAR.halfLength + 0.02, `centre reached ${worst.toFixed(2)} m out, the barrier at ${(WIDTH / 2 + RUNOFF).toFixed(2)}`);
}

// Brakes and engine: about 1.5 g of braking; reverse from a stop; coasting comes to rest.
{
  const car = gridCar();
  const d = along(car.t);
  car.x += d.x * -4;
  car.z += d.z * -4;
  car.vx = d.x * 25;
  car.vz = d.z * 25;
  for (let i = 0; i < 60; i++) drive(car, { ...free, brake: 1 }, dt);
  const decel = (25 - forwardSpeed(car)) / 0.5;
  check("braking from 90 km/h slows the car at 1–2 g", decel > 9.8 && decel < 19.6, `${(decel / 9.8).toFixed(2)} g`);
  for (let i = 0; i < 600; i++) drive(car, { ...free, brake: 1 }, dt);
  check("holding the brake from a stop reverses (slowly)", forwardSpeed(car) < -2 && forwardSpeed(car) >= -CAR.reverseTop, `${forwardSpeed(car).toFixed(2)} m/s`);
  for (let i = 0; i < 1200; i++) drive(car, free, dt);
  check("coasting, it rolls to a stop", Math.abs(forwardSpeed(car)) < 1e-6);
}

// The handbrake lets the tail slide: the same turn at the same speed slides far more with it.
{
  const slide = (handbrake: boolean) => {
    const car = gridCar();
    const d = along(car.t);
    car.vx = d.x * 15;
    car.vz = d.z * 15;
    let most = 0;
    for (let i = 0; i < 60; i++) {
      drive(car, { ...free, steer: -1, handbrake }, dt);
      most = Math.max(most, Math.abs(car.vx * Math.cos(car.heading) - car.vz * Math.sin(car.heading)));
    }
    return most;
  };
  const grip = slide(false);
  const drift = slide(true);
  check("the handbrake makes it drift", drift > grip * 1.5 && drift > 2, `sideways ${grip.toFixed(1)} m/s gripping, ${drift.toFixed(1)} m/s with the handbrake`);
}

// The wrong way round never counts.
{
  const car = gridCar();
  car.heading += Math.PI;
  for (let i = 0; i < 720; i++) drive(car, { ...free, throttle: 1 }, dt);
  check("driving the wrong way: no laps, progress goes back", lapsDone(car) === 0 && car.progress < -0.5, `progress ${car.progress.toFixed(2)}`);
}

// Rescue: back on the tarmac where you were, pointing the right way, stopped, progress kept.
{
  const car: Car = gridCar();
  const p = ovalAt(3.4);
  Object.assign(car, { x: p.x + p.nx * 5, z: p.z + p.nz * 5, heading: 1.2, vx: 7, vz: -3, t: 3.4, progress: 3.4 - Math.PI / 2 });
  const before = car.progress;
  rescue(car);
  const after = nearest(car.x, car.z);
  check("rescue: on the tarmac, the right way, stopped, progress kept", Math.abs(after.offset) < WIDTH / 2 && Math.abs(car.heading - headingAlong(after.t)) < 1e-9 && car.vx === 0 && car.vz === 0 && Math.abs(car.progress - before) < 0.01);
}

// The race: the lights, the laps, the records.
check("lap clock reads m:ss.hh", lapClock(83.456) === "1:23.46" && lapClock(5) === "0:05.00" && lapClock(59.999) === "1:00.00", `${lapClock(83.456)}, ${lapClock(5)}, ${lapClock(59.999)}`);
startRace();
const calls: string[] = [useRacing.getState().call?.text ?? ""];
for (let i = 0; i < 4 * 60; i++) {
  const before = useRacing.getState().call?.n;
  if (useRacing.getState().phase === "countdown") tickCountdown(1 / 60);
  const c = useRacing.getState().call;
  if (c && c.n !== before) calls.push(c.text);
}
check("the lights: 3, 2, 1, Go!", calls.join(" ") === "3 2 1 Go!" && useRacing.getState().phase === "racing", calls.join(" "));
lapDone(12.3);
check("lap 1 done: on lap 2, its time called (a best, the first)", useRacing.getState().lap === 2 && useRacing.getState().call?.text === "Best lap! 0:12.30" && useRacing.getState().best.lap === 12.3);
lapDone(25.1);
check("a slower lap: on the final lap, no best", useRacing.getState().lap === 3 && useRacing.getState().call?.text === "Final lap · 0:12.80" && useRacing.getState().best.lap === 12.3);
lapDone(36.9);
const end = useRacing.getState();
check("three laps: finished, the total and the records", end.phase === "finished" && Math.abs((end.total ?? 0) - 36.9) < 1e-9 && end.records.race && end.records.lap && Math.abs((end.best.lap ?? 0) - 11.8) < 1e-9, `total ${end.total}, best lap ${end.best.lap}`);
startRace();
check("again: a fresh race (the best kept)", useRacing.getState().phase === "countdown" && useRacing.getState().laps.length === 0 && race.clock === 0 && useRacing.getState().best.race !== null);

console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);

// Unit tests for the basketball physics (src/explore/planets/game/basketball/physics.ts) — run with: npm test
// Real rigid-body shots (cannon-es) from round the court: right on the sweet spot they drop in, well off it they miss.
const { createCourt, idealShot, isThree, meterSpeed, releasePoint, sweetSpot, ARC, RIM } = await import("../../src/explore/planets/game/basketball/physics.ts");

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};

/** Shoots from (x, z) at the meter's `power`; how it ended. */
function shoot(x: number, z: number, power: (ideal: ReturnType<typeof idealShot>) => number) {
  const court = createCourt();
  const from = releasePoint(x, z);
  const ideal = idealShot(from);
  court.shoot(from, meterSpeed(power(ideal), ideal));
  for (let i = 0; i < 60 * 6; i++) {
    const e = court.step(1 / 60);
    if (e) return e;
  }
  return null;
}

const SPOTS: [string, number, number][] = [
  ["close", 0.6, -5.3],
  ["free throw", 0, -2.3],
  ["elbow", 2.4, -2.6],
  ["wing three", 5.2, -1.6],
  ["top of the key three", 0, 0.6],
  ["corner three", 6.9, -6.0],
  ["deep", 0, 6.0],
];

for (const [name, x, z] of SPOTS) {
  const sweet = shoot(x, z, (s) => s.power);
  check(`${name}: on the sweet spot, it drops in`, sweet?.kind === "make", JSON.stringify(sweet));
  const middle = shoot(x, z, (s) => (sweetSpot(s).lo + sweetSpot(s).hi) / 2);
  check(`${name}: the middle of the gold band drops in`, middle?.kind === "make", JSON.stringify(middle));
  const short = shoot(x, z, (s) => s.power - 0.15);
  const long = shoot(x, z, (s) => s.power + 0.3);
  check(`${name}: well short or long, it misses`, short?.kind === "miss" && long?.kind === "miss", `${short?.kind} / ${long?.kind}`);
}

// Close in, the band sits low on the meter; from deep, high.
const lowBand = idealShot(releasePoint(0.6, -5.3)).power;
const highBand = idealShot(releasePoint(0, 6)).power;
check("the sweet spot rises with distance", lowBand < 0.25 && highBand > 0.8, `${lowBand.toFixed(2)} → ${highBand.toFixed(2)}`);

// The arc: two inside, three beyond (and in the corners).
check("inside the arc is two", !isThree(0, -2.3) && !isThree(3, -4));
check("beyond the arc is three", isThree(0, ARC.z + ARC.r + 0.2) && isThree(6.9, -6.0));

// An air ball touches nothing; a short miss off the front of the rim reports the rim.
const air = shoot(0, -2.3, () => 0);
check("a weak shot is an air ball (touches nothing)", air?.kind === "miss" && !air.rim && !air.board, JSON.stringify(air));
const front = shoot(0, -2.3, (s) => s.power - 0.06);
check("a little short hits the rim and stays out", front?.kind === "miss" && front.rim, JSON.stringify(front));

// The rebounder's pass reaches where it's thrown.
const court = createCourt();
court.pass({ x: RIM.x, y: 0.3, z: RIM.z + 1 }, { x: 0, y: 1.16, z: -2.3 }, 0.8);
let closest = Infinity;
for (let i = 0; i < 60; i++) {
  court.step(1 / 60);
  const p = court.ball.position;
  closest = Math.min(closest, Math.hypot(p.x, p.y - 1.16, p.z + 2.3));
}
check("a pass back arrives at the hands", closest < 0.3, `closest ${closest.toFixed(2)}`);

console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);

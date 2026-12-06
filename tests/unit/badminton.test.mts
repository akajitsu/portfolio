// Unit tests for badminton (src/explore/planets/game/badminton): the shuttle's flight, the shots, the
// rival's footwork and the scoring — run with: npm test
const { COURT_Y, NET_TOP, flight, isIn, solveShot, stepShuttle } = await import("../../src/explore/planets/game/badminton/physics.ts");
const { aimFor, inReach, intercept, shoot, shotKind } = await import("../../src/explore/planets/game/badminton/ai.ts");
const { winner } = await import("../../src/explore/planets/game/badminton/state.ts");

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const fixed = () => 0.5;

// Drag: a shuttle dropped from high falls at no more than about 6.7 m/s.
const p = { x: -3, y: 30, z: 0 };
const v = { x: 0, y: 0, z: 0 };
for (let i = 0; i < 600; i++) stepShuttle(p, v, 1 / 120);
check("terminal speed ~6.7 m/s (all drag)", Math.abs(-v.y - 6.7) < 0.15, `${(-v.y).toFixed(2)} m/s`);

// Each shot, from either half, lands on its target and clears the net.
for (const kind of ["clear", "lift", "drop", "smash", "serve"] as const) {
  for (const side of [-1, 1] as const) {
    const h = kind === "smash" ? 2.3 : kind === "lift" ? 0.6 : kind === "serve" ? 0.75 : 1.8;
    const from = { x: side * (kind === "serve" ? 3 : 4), y: COURT_Y + h, z: 0.6 * side };
    const target = aimFor(kind, side, 0.7, 0, fixed);
    const f = flight(from, shoot(from, kind, target));
    const err = Math.hypot(f.landing.x - target.x, f.landing.z - target.z);
    check(`${kind} from the ${side < 0 ? "your" : "rival's"} half lands on target, over the net`, !f.net && err < 0.12 && (f.overNet ?? 0) > NET_TOP && isIn(f.landing.x, f.landing.z), `err ${err.toFixed(3)} m, over the tape at ${f.overNet?.toFixed(2)}`);
  }
}

// Hit flat and low, it catches the net and drops on the hitter's side.
const low = { x: -2, y: COURT_Y + 0.6, z: 0 };
const into = flight(low, { x: 9, y: 0.3, z: 0 });
check("hit flat from low, it's into the net", into.net && into.landing.x < 0, JSON.stringify(into.landing));
// The solver lifts a would-be net shot until it clears.
const lifted = flight(low, solveShot(low, { x: 1.2, z: 0 }, 0));
check("asked for a flat drop from low, the solver lifts it over", !lifted.net && (lifted.overNet ?? 0) > NET_TOP, `over at ${lifted.overNet?.toFixed(2)}`);

// Lines: in on the line, out beyond.
check("on the lines is in", isIn(6.7, 3.05) && isIn(-6.7, -3.05) && isIn(0.5, 0));
check("beyond them is out", !isIn(6.9, 0) && !isIn(0, 3.2) && !isIn(-7, -3.2));

// What a swing does.
check("overhead and mid-court, a hit is a smash", shotKind("hit", { x: -3, y: COURT_Y + 2.2, z: 0 }) === "smash");
check("from the very back, overhead is a clear", shotKind("hit", { x: -6.2, y: COURT_Y + 2.2, z: 0 }) === "clear");
check("low down, a hit is a lift", shotKind("hit", { x: -3, y: COURT_Y + 0.5, z: 0 }) === "lift");
check("a drop is a drop", shotKind("drop", { x: -3, y: COURT_Y + 2.2, z: 0 }) === "drop");
check("in reach: your half, close, racket height", inReach({ x: -3, y: COURT_Y + 1.2, z: 0.5 }, -3.3, 0, -1) && !inReach({ x: 3, y: COURT_Y + 1.2, z: 0 }, 3, 0, -1) && !inReach({ x: -3, y: COURT_Y + 3, z: 0 }, -3, 0, -1));

// The rival's footwork: a clear to its back court can be met from the middle; a drop to the far corner, from the back, can't.
const clearFrom = { x: -4, y: COURT_Y + 1.8, z: 0 };
const toBack = intercept(clearFrom, shoot(clearFrom, "clear", { x: 5.7, z: -1.8 }), { x: 3.6, z: 0 }, 1, 4.3, 0.26);
check("the rival can meet a clear from the middle", toBack.reachable && toBack.x > 3.5, `(${toBack.x.toFixed(1)}, ${toBack.z.toFixed(1)}) at ${toBack.t.toFixed(2)} s`);
const dropFrom = { x: -2, y: COURT_Y + 1.8, z: 0 };
const toFront = intercept(dropFrom, shoot(dropFrom, "drop", { x: 1.3, z: 2.6 }), { x: 6.3, z: -2.6 }, 1, 3.3, 0.38);
check("…but an easy rival at the back can't reach a drop to the far front corner", !toFront.reachable);

// Scoring: to 11 by two, at most 15.
check("11–9 wins", winner(11, 9) === "you" && winner(9, 11) === "rival");
check("11–10 goes on", winner(11, 10) === null);
check("12–10 wins", winner(12, 10) === "you");
check("14–14 goes on; 15–14 wins", winner(14, 14) === null && winner(15, 14) === "you" && winner(14, 15) === "rival");

console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);

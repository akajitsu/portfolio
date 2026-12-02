// Unit tests for src/lib/adaptiveQuality.ts — run with: npm test

const { createGovernor, sampleFrame, GOVERNOR } = await import("../../src/explore/lib/adaptiveQuality.ts");
let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};

/** Runs `seconds` of frames at `fps` (optionally with a hitch every n frames); returns every event. */
function run(g: any, clock: { now: number }, seconds: number, fps: number | ((level: string) => number), hitchEvery = 0, hitchMs = 0) {
  const events: any[] = [];
  let n = 0;
  const end = clock.now + seconds * 1000;
  while (clock.now < end) {
    n += 1;
    const ms = hitchEvery && n % hitchEvery === 0 ? hitchMs : 1000 / (typeof fps === "function" ? fps(g.level) : fps);
    clock.now += ms;
    const e = sampleFrame(g, ms, clock.now);
    if (e) events.push({ ...e, at: clock.now });
  }
  return events;
}

// 1. A smooth desktop stays on high.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  const ev = run(g, c, 60, 60);
  check("smooth: no changes", ev.length === 0 && g.level === "high", `events ${ev.length}, level ${g.level}, fps ${g.fps.toFixed(0)}`);
}

// 2. Occasional big hitches (GC, shader compile) don't count: the median ignores them.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  const ev = run(g, c, 60, 60, 20, 180);
  check("hitches alone never step down", ev.length === 0, `events ${JSON.stringify(ev)}`);
}

// 3. Sustained 30 fps steps down one level at a time, waiting to settle in between.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  const ev = run(g, c, 30, 30);
  const changes = ev.filter((e) => e.type === "change");
  check("slow: high → medium → low", changes.map((e) => e.level).join(",") === "medium,low", changes.map((e) => `${e.level}@${(e.at / 1000).toFixed(1)}s`).join(" "));
  const first = changes[0]?.at ?? 0;
  check("first step after settle + 2 slow windows (~7 s)", first >= 6900 && first <= 7300, `${(first / 1000).toFixed(2)} s`);
  const gap = (changes[1]?.at ?? 0) - first;
  check("next step waits for the new preset to settle", gap >= GOVERNOR.settleMs + 2 * GOVERNOR.windowMs - 50, `${(gap / 1000).toFixed(2)} s later`);
  check("…then reports struggling, once", ev.filter((e) => e.type === "struggling").length === 1, ev.map((e) => e.type).join(","));
}

// 4. A brief slow patch (one window) doesn't trigger a change.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  run(g, c, 10, 60);
  const ev = [...run(g, c, 2.1, 30), ...run(g, c, 20, 60)];
  check("one slow window is forgiven", ev.length === 0 && g.level === "high", `events ${ev.length}`);
}

// 5. Recovers: after stepping down, a long smooth stretch steps back up (to the ceiling, no higher).
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  run(g, c, 8, 30); // → medium
  const atMedium = g.level;
  const ev = run(g, c, 40, 60);
  check("recovers to high after ~20 s smooth", atMedium === "medium" && g.level === "high", `${atMedium} → ${g.level} (${ev.map((e) => e.level ?? e.type).join(",")})`);
  run(g, c, 60, 60);
  check("never above the ceiling", g.level === "high", g.level);
}

// 6. No flip-flopping: a preset that failed twice isn't tried again.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  const levels: string[] = [];
  // Struggles on high, perfectly smooth on medium, for four minutes.
  for (const e of run(g, c, 240, (level) => (level === "high" ? 30 : 60))) if (e.type === "change") levels.push(e.level);
  check("tries high again at most once more, then stays on medium", levels.join(",") === "medium,high,medium" && g.level === "medium", levels.join(","));
}

// 7. Phones: start on medium with a medium ceiling — never climbs to high, however smooth.
{
  const c = { now: 0 };
  const g = createGovernor("medium", "medium", c.now);
  const ev = run(g, c, 90, 60);
  check("phone ceiling respected", ev.length === 0 && g.level === "medium", g.level);
}

// 8. Long frames (background tab) are ignored, not counted as slow.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  run(g, c, 5, 60);
  // A ten-second absence every ~3 s of use.
  const ev = run(g, c, 120, 60, 180, 10000);
  check("tab switches don't count", ev.length === 0 && g.level === "high", `events ${ev.length}`);
}

// 8b. …but a device that's simply very slow (1 fps) is still measured and stepped down.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  const ev = run(g, c, 60, 1);
  check("1 fps still steps down", ev.filter((e) => e.type === "change").map((e) => e.level).join(",") === "medium,low", ev.map((e) => e.level ?? e.type).join(","));
}

// 9. Settling at start: early slow frames (shaders compiling) don't count.
{
  const c = { now: 0 };
  const g = createGovernor("high", "high", c.now);
  const ev = [...run(g, c, 2.9, 20), ...run(g, c, 30, 60)];
  check("start-up settle period", ev.length === 0, `events ${ev.length}`);
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);

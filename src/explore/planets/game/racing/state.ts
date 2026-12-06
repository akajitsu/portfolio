import { create } from "zustand";
import { LAPS } from "@/explore/planets/game/racing/physics";

// ─── Racing: three laps against the clock ────────────────────────────────────
// On the grid you can look round and rev; Start runs the lights (3, 2, 1,
// Go!) and the clock. Each time round, the lap's time is called out; after
// three, the race is over: the total, each lap, and the best on this device.
// The scene drives the car (./physics) and runs the clock; this keeps the
// times.

export type RacePhase = "grid" | "countdown" | "racing" | "finished";

/** The lights: one second each, then Go. */
export const COUNTDOWN = 3;

type Best = { lap: number | null; race: number | null };

type RaceState = {
  phase: RacePhase;
  /** The lap you're on (1…LAPS). */
  lap: number;
  /** Each finished lap's time (s). */
  laps: number[];
  /** The whole race (s), once it's over. */
  total: number | null;
  /** A call-out ("3", "Go!", "Lap 2 — 0:24.31", "Best lap!"), with a counter so the same call shows again. */
  call: { text: string; n: number; tone: "gold" | "cool" | "warm" } | null;
  best: Best;
  /** This race set a new best (lap, race), for the result card. */
  records: { lap: boolean; race: boolean };
};

const BEST_KEY = "astra.racing.best";
const readBest = (): Best => {
  try {
    const v = JSON.parse(localStorage.getItem(BEST_KEY) ?? "null") as Partial<Best> | null;
    const ok = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
    return { lap: ok(v?.lap), race: ok(v?.race) };
  } catch {
    return { lap: null, race: null };
  }
};
const saveBest = (best: Best) => {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Private mode: the best just isn't kept.
  }
};

export const useRacing = create<RaceState>(() => ({
  phase: "grid",
  lap: 1,
  laps: [],
  total: null,
  call: null,
  best: typeof window === "undefined" ? { lap: null, race: null } : readBest(),
  records: { lap: false, race: false },
}));

/**
 * The clocks and requests, read by the scene every frame (and the timing
 * board by the overlay): plain values, no re-renders.
 */
export const race = {
  /** Seconds since Go (the race clock). */
  clock: 0,
  /** When the lap you're on began (on the race clock). */
  lapStart: 0,
  /** Seconds left of the lights. */
  countdown: COUNTDOWN,
  /** Speed (m/s, along the nose) for the speedometer. */
  speed: 0,
  /** Back to the grid, set by Start / Restart; the scene moves the car and clears it. */
  toGrid: true,
  /** Put the car back on the track (R / the Reset button); the scene clears it. */
  rescue: false,
};

/** Touch pedals and the drift button (keyboard and the stick go through the walk input). */
export const pads = { gas: false, brake: false, drift: false };

const call = (text: string, tone: "gold" | "cool" | "warm" = "gold") => ({ text, n: (useRacing.getState().call?.n ?? 0) + 1, tone });

/** 0:24.31 */
export function lapClock(s: number) {
  // To the hundredth first, so 59.999 reads 1:00.00, not 0:60.00.
  const cs = Math.round(s * 100);
  const m = Math.floor(cs / 6000);
  return `${m}:${((cs - m * 6000) / 100).toFixed(2).padStart(5, "0")}`;
}

/** To the grid and the lights: the car's put on the line, the countdown starts. */
export function startRace() {
  race.clock = 0;
  race.lapStart = 0;
  race.countdown = COUNTDOWN;
  race.toGrid = true;
  race.rescue = false;
  useRacing.setState({ phase: "countdown", lap: 1, laps: [], total: null, records: { lap: false, race: false }, call: call(String(COUNTDOWN), "warm") });
}

/** The scene, each frame of the lights: calls each number and Go. */
export function tickCountdown(dt: number) {
  const before = Math.ceil(race.countdown);
  race.countdown -= dt;
  const now = Math.ceil(race.countdown);
  if (race.countdown <= 0) {
    race.countdown = 0;
    race.clock = 0;
    race.lapStart = 0;
    useRacing.setState({ phase: "racing", call: call("Go!", "gold") });
  } else if (now !== before) useRacing.setState({ call: call(String(now), "warm") });
}

/** The scene: the car crossed the line, a lap done (`time` on the race clock, to the frame's fraction). */
export function lapDone(time: number) {
  const s = useRacing.getState();
  if (s.phase !== "racing") return;
  const lapTime = time - race.lapStart;
  race.lapStart = time;
  const laps = [...s.laps, lapTime];
  const fastest = s.best.lap === null || lapTime < s.best.lap;
  const best: Best = { ...s.best, lap: fastest ? lapTime : s.best.lap };
  const records = { ...s.records, lap: s.records.lap || fastest };

  if (laps.length >= LAPS) {
    const total = laps.reduce((a, b) => a + b, 0);
    const quickest = s.best.race === null || total < s.best.race;
    if (quickest) best.race = total;
    if (fastest || quickest) saveBest(best);
    useRacing.setState({ phase: "finished", laps, total, best, records: { lap: records.lap, race: quickest }, call: call(quickest ? "Record!" : "Finish!", "gold") });
    return;
  }
  if (fastest) saveBest(best);
  const final = laps.length === LAPS - 1;
  const text = fastest ? `Best lap! ${lapClock(lapTime)}` : `${final ? "Final lap" : `Lap ${laps.length + 1}`} · ${lapClock(lapTime)}`;
  useRacing.setState({ lap: laps.length + 1, laps, best, records, call: call(text, fastest ? "gold" : "cool") });
}

/** A short warning from the scene ("Wrong way"). */
export function warn(text: string) {
  useRacing.setState({ call: call(text, "warm") });
}

export function rescueCar() {
  const phase = useRacing.getState().phase;
  if (phase === "racing" || phase === "grid") race.rescue = true;
}

/** Leaving: the race is dropped (half a race isn't worth keeping); come back to the grid. */
export function leaveRacing() {
  race.clock = 0;
  race.lapStart = 0;
  race.countdown = COUNTDOWN;
  race.speed = 0;
  race.toGrid = true;
  race.rescue = false;
  pads.gas = pads.brake = pads.drift = false;
  const s = useRacing.getState();
  useRacing.setState({ phase: s.phase === "finished" ? "finished" : "grid", call: null, ...(s.phase === "finished" ? {} : { lap: 1, laps: [], total: null }) });
}

import { create } from "zustand";

// ─── Basketball: a 60-second shootout ────────────────────────────────────────
// Warm up as long as you like, then start the clock: two points inside the
// arc, three beyond it, as many as you can in a minute. A shot in the air
// when the buzzer goes still counts. The scene runs the ball (./physics);
// this keeps the score, the clock and the shot meter.

export type HoopsPhase = "warmup" | "play" | "buzzer" | "over";

export const SHOOTOUT_SECONDS = 60;

type HoopsState = {
  phase: HoopsPhase;
  points: number;
  made: number;
  shots: number;
  streak: number;
  bestStreak: number;
  /** Whole seconds left on the clock (for the display; the scene keeps the exact time). */
  seconds: number;
  /** The last shot, called out ("Swish!", "Off the rim"…), with a counter so the same call shows again. */
  call: { text: string; n: number; good: boolean } | null;
  best: number | null;
  /** The ball's in your hands. */
  holding: boolean;
};

const BEST_KEY = "astra.basketball.best";
const readBest = () => {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};

export const useHoops = create<HoopsState>(() => ({
  phase: "warmup",
  points: 0,
  made: 0,
  shots: 0,
  streak: 0,
  bestStreak: 0,
  seconds: SHOOTOUT_SECONDS,
  call: null,
  best: typeof window === "undefined" ? null : readBest(),
  holding: true,
}));

/**
 * The shooter's controls and the clock, read by the scene every frame (and
 * the meter by the overlay): plain values, no re-renders.
 */
export const hoop = {
  /** 0…1, swinging while you hold the shot. */
  power: 0,
  charging: false,
  /** When the hold began (ms), for the meter's swing. */
  heldSince: 0,
  /** Set on release; the scene shoots and clears it. */
  throwAt: null as number | null,
  /** The sweet spot on the meter from where you stand (lo…hi), and whether it's a three from there. */
  sweetLo: 0.4,
  sweetHi: 0.45,
  three: false,
  /** Seconds left on the clock. */
  clock: SHOOTOUT_SECONDS,
  /** The shot in the air counts toward the shootout (it left your hands while the clock ran). */
  counts: false,
  /** Asked for the ball back (E / the Ball button); the scene passes it and clears this. */
  wantBall: false,
};

/** The meter's swing, ms from empty to full (and back). */
export const METER_PERIOD = 1300;

export function startCharge() {
  const s = useHoops.getState();
  if (!s.holding || s.phase === "over" || s.phase === "buzzer" || hoop.charging || hoop.throwAt !== null) return;
  hoop.charging = true;
  hoop.heldSince = performance.now();
  hoop.power = 0;
}
export function release() {
  if (!hoop.charging) return;
  swingMeter();
  hoop.charging = false;
  const s = useHoops.getState();
  if (!s.holding || s.phase === "over") return;
  hoop.throwAt = hoop.power;
  hoop.counts = s.phase === "play";
  useHoops.setState({ holding: false, shots: s.shots + (hoop.counts ? 1 : 0) });
}
/** The meter swings up and down while held (so timing the release matters), by the clock, not the frame rate. */
export function swingMeter() {
  if (!hoop.charging) return;
  const t = ((performance.now() - hoop.heldSince) / METER_PERIOD) % 2;
  hoop.power = t < 1 ? t : 2 - t;
}
export function callForBall() {
  if (!useHoops.getState().holding) hoop.wantBall = true;
}

/** A shot is over: in or out, what it touched, and whether it was a three. */
export function shotResult({ made, rim, board, three }: { made: boolean; rim: boolean; board: boolean; three: boolean }) {
  const s = useHoops.getState();
  const counts = hoop.counts;
  hoop.counts = false;
  const n = (s.call?.n ?? 0) + 1;
  let text: string;
  if (made) {
    const swish = !rim && !board;
    if (counts && s.phase === "buzzer") text = "Buzzer beater!";
    else if (three) text = swish ? "Swish — three!" : "Three!";
    else text = swish ? "Swish!" : board ? "Off the glass!" : "In!";
  } else text = !rim && !board ? "Air ball" : rim ? "Off the rim" : "Off the backboard";
  if (!counts) {
    useHoops.setState({ call: { text, n, good: made } });
    return;
  }
  const streak = made ? s.streak + 1 : 0;
  const points = s.points + (made ? (three ? 3 : 2) : 0);
  if (made && streak >= 3 && streak % 3 === 0 && s.phase === "play") text = `${streak} in a row!`;
  const next: Partial<HoopsState> = { points, made: s.made + (made ? 1 : 0), streak, bestStreak: Math.max(s.bestStreak, streak), call: { text, n, good: made } };
  if (s.phase === "buzzer") Object.assign(next, finish(points, s.best));
  useHoops.setState(next);
}

/** The clock ran out (the scene calls this): over now, or once the shot in the air comes down. */
export function buzzer(shotInAir: boolean) {
  const s = useHoops.getState();
  if (s.phase !== "play") return;
  hoop.charging = false;
  hoop.power = 0;
  hoop.clock = 0;
  if (shotInAir && hoop.counts) useHoops.setState({ phase: "buzzer", seconds: 0 });
  else useHoops.setState({ seconds: 0, ...finish(s.points, s.best) });
}

function finish(points: number, best: number | null): Partial<HoopsState> {
  if (best === null || points > best) {
    best = points;
    try {
      localStorage.setItem(BEST_KEY, String(points));
    } catch {
      // Private mode: the best just isn't kept.
    }
  }
  return { phase: "over", best };
}

/** Starts (or restarts) the 60-second shootout, the ball in your hands. */
export function startShootout() {
  hoop.charging = false;
  hoop.power = 0;
  hoop.throwAt = null;
  hoop.counts = false;
  hoop.wantBall = false;
  hoop.clock = SHOOTOUT_SECONDS;
  useHoops.setState({ phase: "play", points: 0, made: 0, shots: 0, streak: 0, bestStreak: 0, seconds: SHOOTOUT_SECONDS, call: null, holding: true });
}

/** Leaving: the clock stops; come back and it's a fresh warm-up (a minute's shootout isn't worth keeping half-played). */
export function leaveHoops() {
  hoop.charging = false;
  hoop.power = 0;
  hoop.throwAt = null;
  hoop.counts = false;
  hoop.wantBall = false;
  hoop.clock = SHOOTOUT_SECONDS;
  const s = useHoops.getState();
  useHoops.setState({ phase: s.phase === "over" ? "over" : "warmup", seconds: SHOOTOUT_SECONDS, holding: true, call: null, ...(s.phase === "over" ? {} : { points: 0, made: 0, shots: 0, streak: 0, bestStreak: 0 }) });
}

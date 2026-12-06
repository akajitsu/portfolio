import { create } from "zustand";
import { ANGLE_MAX, OFFSET_MAX } from "@/explore/planets/game/bowling/physics";
import { callBall, progress, scoreCard } from "@/explore/planets/game/bowling/score";

// ─── Bowling: the game between the balls ─────────────────────────────────────
// The scene runs the physics (ball, pins, lane); this keeps the score, whose
// turn in the frame it is, which pins stand, and what you're aiming. Kept for
// the visit: leave mid-game and the card (and the standing pins) are waiting.

export type BowlPhase = "aim" | "rolling" | "settling" | "over";

type BowlingState = {
  rolls: number[];
  phase: BowlPhase;
  /** Which of the ten pins stand (by their number, 1…10, index 0…9). */
  standing: boolean[];
  /** The last ball, called out ("Strike!", "7 pins"…), with a counter so the same call shows again. */
  call: { text: string; n: number } | null;
  best: number | null;
};

const BEST_KEY = "astra.bowling.best";
const readBest = () => {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};

export const useBowling = create<BowlingState>(() => ({
  rolls: [],
  phase: "aim",
  standing: Array(10).fill(true),
  call: null,
  best: typeof window === "undefined" ? null : readBest(),
}));

/**
 * The bowler's controls, read by the scene every frame. Where on the lane
 * the ball starts (offset, across), which way it's aimed (angle), and the
 * power meter while you hold the throw.
 */
export const aim = {
  /** Across the lane, units from its centre. */
  offset: 0,
  /** Radians off straight down the lane (+ toward +z). */
  angle: 0,
  /** 0…1, swinging while you hold. */
  power: 0,
  charging: false,
  /** When the hold began (ms), for the meter's swing. */
  heldSince: 0,
  /** Set on release; the scene throws and clears it. */
  throwAt: null as number | null,
  /** Spin that curves the ball, −1…1 (+ hooks toward +z). */
  spin: 0,
};


export function nudge(d: number) {
  if (useBowling.getState().phase !== "aim") return;
  aim.offset = Math.max(-OFFSET_MAX, Math.min(OFFSET_MAX, aim.offset + d));
}
export function turn(d: number) {
  if (useBowling.getState().phase !== "aim") return;
  aim.angle = Math.max(-ANGLE_MAX, Math.min(ANGLE_MAX, aim.angle + d));
}
export function setSpin(s: number) {
  aim.spin = Math.max(-1, Math.min(1, s));
}
export function startCharge() {
  if (useBowling.getState().phase !== "aim" || aim.charging) return;
  aim.charging = true;
  aim.heldSince = performance.now();
  aim.power = 0;
}
export function release() {
  if (!aim.charging) return;
  swingMeter();
  aim.charging = false;
  aim.throwAt = Math.max(0.12, aim.power);
  useBowling.setState({ phase: "rolling" });
}
/** The meter swings up and down while held (so timing the release matters), by the clock, not the frame rate. */
export function swingMeter() {
  if (!aim.charging) return;
  const t = ((performance.now() - aim.heldSince) / 1300) % 2;
  aim.power = t < 1 ? t : 2 - t;
}

/** A ball is done: how many it knocked down, which still stand, and whether it went in the gutter. */
export function scoreBall(standingAfter: boolean[], gutter: boolean) {
  const s = useBowling.getState();
  const before = s.standing.filter(Boolean).length;
  const after = standingAfter.filter(Boolean).length;
  const knocked = Math.max(0, before - after);
  const p = progress(s.rolls);
  const rolls = [...s.rolls, knocked];
  const next = progress(rolls);
  const text = callBall(knocked, before, p.fresh, gutter);
  let best = s.best;
  if (next.over) {
    const total = scoreCard(rolls).total;
    if (best === null || total > best) {
      best = total;
      try {
        localStorage.setItem(BEST_KEY, String(total));
      } catch {
        // Private mode: the best just isn't kept.
      }
    }
  }
  useBowling.setState({
    rolls,
    standing: next.fresh ? Array(10).fill(true) : standingAfter,
    phase: next.over ? "over" : "aim",
    call: { text, n: (s.call?.n ?? 0) + 1 },
    best,
  });
  aim.power = 0;
}

export function restartBowling() {
  aim.offset = 0;
  aim.angle = 0;
  aim.spin = 0;
  aim.power = 0;
  aim.charging = false;
  aim.throwAt = null;
  useBowling.setState({ rolls: [], phase: "aim", standing: Array(10).fill(true), call: null });
}

/** Leaving mid-ball: the ball is lost, the pins as they stood before it. */
export function leaveBowling() {
  aim.charging = false;
  aim.throwAt = null;
  const s = useBowling.getState();
  if (s.phase === "rolling" || s.phase === "settling") useBowling.setState({ phase: "aim" });
}

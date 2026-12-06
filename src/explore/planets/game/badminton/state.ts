import { create } from "zustand";

// ─── Badminton: a game to 11 against the rival ───────────────────────────────
// Rally scoring: every rally wins someone a point, and the winner serves
// next (from the right when their score is even). First to 11, by two —
// at 14 all, the next point wins. The scene plays the rallies (./physics,
// ./ai); this keeps the score and the serve, and what to call out.

export type Side = "you" | "rival";
export type BadmintonPhase = "serve" | "rally" | "point" | "over";
export type Level = "easy" | "medium" | "hard";

export const TARGET = 11;
export const CAP = 15;

/** How quick and how careful the rival is. */
/**
 * How quick and how careful the rival is: its speed (m/s), how long it takes
 * to read your shot (s), how far its shots stray (m), how often it smashes
 * a high one or drops, how often it rightly leaves one that's going out,
 * and how often it simply fluffs one (more often returning a smash).
 */
export const LEVELS: Record<Level, { name: string; speed: number; delay: number; recover: number; error: number; smash: number; drop: number; judge: number; flub: number }> = {
  easy: { name: "Easy", speed: 3.3, delay: 0.38, recover: 0.35, error: 1.05, smash: 0.15, drop: 0.2, judge: 0.5, flub: 0.12 },
  medium: { name: "Medium", speed: 4.3, delay: 0.26, recover: 0.25, error: 0.6, smash: 0.45, drop: 0.3, judge: 0.8, flub: 0.06 },
  hard: { name: "Hard", speed: 5.4, delay: 0.16, recover: 0.15, error: 0.3, smash: 0.75, drop: 0.35, judge: 0.95, flub: 0.03 },
};

type BadmintonState = {
  phase: BadmintonPhase;
  server: Side;
  you: number;
  rival: number;
  /** The last point, called out ("Smash!", "Out"…), with a counter so the same call shows again. */
  call: { text: string; n: number; good: boolean } | null;
  level: Level;
  /** Games won and lost on this device. */
  record: { won: number; lost: number };
};

const RECORD_KEY = "astra.badminton.record";
const readRecord = () => {
  try {
    const v = JSON.parse(localStorage.getItem(RECORD_KEY) ?? "null");
    return v && Number.isFinite(v.won) && Number.isFinite(v.lost) ? { won: v.won, lost: v.lost } : { won: 0, lost: 0 };
  } catch {
    return { won: 0, lost: 0 };
  }
};

export const useBadminton = create<BadmintonState>(() => ({
  phase: "serve",
  server: "you",
  you: 0,
  rival: 0,
  call: null,
  level: "medium",
  record: typeof window === "undefined" ? { won: 0, lost: 0 } : readRecord(),
}));

/** Your racket, read by the scene every frame. */
export const swing = {
  /** Set by a press (Space / click: "hit"; F / right-click: "drop"); the scene starts the swing and clears it. */
  asked: null as "hit" | "drop" | null,
};

export function askSwing(kind: "hit" | "drop") {
  const s = useBadminton.getState();
  if (s.phase === "over" || s.phase === "point") return;
  swing.asked = kind;
}

/** Who has won, if anyone: 11 by two, or 15. */
export function winner(you: number, rival: number): Side | null {
  const hi = Math.max(you, rival);
  if (hi >= CAP || (hi >= TARGET && Math.abs(you - rival) >= 2)) return you > rival ? "you" : "rival";
  return null;
}

/** A rally is over: the point, why (for the call-out), and what's next. */
export function scorePoint(to: Side, why: string) {
  const s = useBadminton.getState();
  const you = s.you + (to === "you" ? 1 : 0);
  const rival = s.rival + (to === "rival" ? 1 : 0);
  const n = (s.call?.n ?? 0) + 1;
  const won = winner(you, rival);
  const next: Partial<BadmintonState> = { you, rival, server: to, phase: won ? "over" : "point", call: { text: why, n, good: to === "you" } };
  if (won) {
    const record = { won: s.record.won + (won === "you" ? 1 : 0), lost: s.record.lost + (won === "rival" ? 1 : 0) };
    next.record = record;
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(record));
    } catch {
      // Private mode: the record just isn't kept.
    }
  }
  useBadminton.setState(next);
}

/** The next rally: the server serves. */
export function toServe() {
  if (useBadminton.getState().phase === "point") useBadminton.setState({ phase: "serve" });
}
export function rallyStarted() {
  useBadminton.setState({ phase: "rally" });
}

export function setLevel(level: Level) {
  useBadminton.setState({ level });
}

export function restartBadminton() {
  swing.asked = null;
  useBadminton.setState({ phase: "serve", server: "you", you: 0, rival: 0, call: null });
}

/** Leaving mid-rally: the rally's off (replayed when you come back); the score stays. */
export function leaveBadminton() {
  swing.asked = null;
  const s = useBadminton.getState();
  if (s.phase === "rally" || s.phase === "point") useBadminton.setState({ phase: "serve" });
}

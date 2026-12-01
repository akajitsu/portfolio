// ─── Adaptive quality ("auto" graphics) ──────────────────────────────────────
// Watches the frame rate and steps the graphics preset down when the device
// can't keep up, and back up when it clearly can. Pure and dependency-free
// (no React, no three.js) so it can be unit-tested with Node.
//
// It's careful not to over-react:
//  • it judges two-second windows by their *median* frame time, so a single
//    hitch (a garbage collection, a shader compiling) never counts;
//  • a frame longer than 2.5 s (returning to a background tab, a debugger
//    pause) throws the window away instead of counting as slow — but a
//    device that's merely very slow (say 1 fps) is still measured;
//  • after every change it waits a few seconds for the new preset to settle;
//  • it never raises quality above the device's ceiling, and gives up trying
//    a preset that has already failed twice — so it can't flip back and forth.
// If even the lowest preset struggles, it says so once ("struggling"), so the
// interface can offer the portfolio's own pages instead.

export type Level = "low" | "medium" | "high";
const ORDER: readonly Level[] = ["low", "medium", "high"];

export const GOVERNOR = {
  /** Length of one measurement window. */
  windowMs: 2000,
  /** Pause after start-up and after each change, while the new preset settles. */
  settleMs: 3000,
  /** A window this slow (median fps) counts against the current preset… */
  slowFps: 45,
  /** …and this many slow windows in a row step it down. */
  slowWindows: 2,
  /** Windows at least this smooth count toward stepping back up… */
  smoothFps: 56,
  /** …after this long without a slow window. */
  smoothForMs: 20000,
  /** A preset that has been stepped down from this many times isn't tried again. */
  maxFailures: 2,
  /** Slow windows at the lowest preset before reporting "struggling". */
  strugglingWindows: 3,
  /** Frames longer than this aren't a measurement (tab hidden, debugger). */
  ignoreFrameMs: 2500,
} as const;

export type Governor = {
  level: Level;
  /** Never step above this (the device's first guess). */
  ceiling: Level;
  failures: Record<Level, number>;
  frames: number[];
  windowStart: number;
  settleUntil: number;
  slow: number;
  smoothMs: number;
  struggling: number;
  reported: boolean;
  /** The last window's median frame rate, for display and debugging. */
  fps: number;
};

export type GovernorEvent = { type: "change"; level: Level } | { type: "struggling" } | null;

export function createGovernor(level: Level, ceiling: Level, now: number): Governor {
  return {
    level,
    ceiling: ORDER.indexOf(ceiling) < ORDER.indexOf(level) ? level : ceiling,
    failures: { low: 0, medium: 0, high: 0 },
    frames: [],
    windowStart: now,
    settleUntil: now + GOVERNOR.settleMs,
    slow: 0,
    smoothMs: 0,
    struggling: 0,
    reported: false,
    fps: 0,
  };
}

function median(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function restartWindow(g: Governor, now: number) {
  g.frames = [];
  g.windowStart = now;
}

function changeTo(g: Governor, level: Level, now: number): GovernorEvent {
  g.level = level;
  g.slow = 0;
  g.smoothMs = 0;
  g.settleUntil = now + GOVERNOR.settleMs;
  restartWindow(g, now);
  return { type: "change", level };
}

/** After a pause: wait to settle again before measuring (keeps what it has learned). */
export function settle(g: Governor, now: number) {
  g.settleUntil = now + GOVERNOR.settleMs;
  g.slow = 0;
  g.smoothMs = 0;
  restartWindow(g, now);
}

/**
 * Feed one frame: how long it took (ms) and the current time (ms). Returns a
 * change to make, "struggling" (once), or null. Mutates `g`.
 */
export function sampleFrame(g: Governor, frameMs: number, now: number): GovernorEvent {
  if (now < g.settleUntil || frameMs > GOVERNOR.ignoreFrameMs || frameMs <= 0) {
    restartWindow(g, now);
    return null;
  }
  g.frames.push(frameMs);
  const elapsed = now - g.windowStart;
  if (elapsed < GOVERNOR.windowMs) return null;

  g.fps = 1000 / median(g.frames);
  restartWindow(g, now);
  const i = ORDER.indexOf(g.level);

  if (g.fps < GOVERNOR.slowFps) {
    g.smoothMs = 0;
    g.slow += 1;
    if (g.slow < GOVERNOR.slowWindows) return null;
    if (i > 0) {
      g.failures[g.level] += 1;
      return changeTo(g, ORDER[i - 1], now);
    }
    g.struggling += 1;
    if (!g.reported && g.struggling >= GOVERNOR.strugglingWindows) {
      g.reported = true;
      return { type: "struggling" };
    }
    return null;
  }

  g.slow = 0;
  g.struggling = 0;
  if (g.fps < GOVERNOR.smoothFps) {
    g.smoothMs = 0;
    return null;
  }
  g.smoothMs += elapsed;
  const up = ORDER[i + 1];
  if (up && i < ORDER.indexOf(g.ceiling) && g.failures[up] < GOVERNOR.maxFailures && g.smoothMs >= GOVERNOR.smoothForMs) {
    return changeTo(g, up, now);
  }
  return null;
}

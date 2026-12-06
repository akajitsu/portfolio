// ─── Ten-pin scoring ─────────────────────────────────────────────────────────
// Ten frames. A strike (all ten with the first ball) scores 10 plus the next
// two balls; a spare (all ten with two) scores 10 plus the next ball; an open
// frame scores its pins. The tenth frame gives the bonus balls a strike or
// spare earns there (up to three balls), with a fresh rack after each strike
// or spare.

export type FrameView = {
  /** What each ball shows on the card: "X", "/", "-", or a number. */
  marks: string[];
  /** Running total once it can be known, else null. */
  total: number | null;
};

export type Progress = {
  /** 0…9 while playing; 10 once the game is over. */
  frame: number;
  /** Which ball of the frame is next (0, 1 or 2). */
  ball: number;
  /** Whether the next ball gets a fresh rack of ten. */
  fresh: boolean;
  /** Pins standing for the next ball. */
  standing: number;
  over: boolean;
};

/** Splits the balls into frames: where each frame starts and its balls. */
function split(rolls: readonly number[]) {
  const frames: { start: number; balls: number[] }[] = [];
  let i = 0;
  for (let f = 0; f < 10; f++) {
    if (i >= rolls.length) {
      frames.push({ start: i, balls: [] });
      continue;
    }
    if (f < 9) {
      const n = rolls[i] === 10 ? 1 : 2;
      frames.push({ start: i, balls: rolls.slice(i, i + n) });
      i += n;
    } else {
      frames.push({ start: i, balls: rolls.slice(i, i + 3) });
      i += 3;
    }
  }
  return frames;
}

const mark = (n: number) => (n === 0 ? "-" : String(n));

/** The score card: each frame's marks and running total. */
export function scoreCard(rolls: readonly number[]): { frames: FrameView[]; total: number } {
  const frames = split(rolls);
  let running = 0;
  let known = true;
  const views: FrameView[] = frames.map(({ start, balls }, f) => {
    let marks: string[] = [];
    let value: number | null = null;
    const next = (k: number) => rolls[start + k];
    if (f < 9) {
      if (balls[0] === 10) {
        marks = ["", "X"];
        if (next(1) !== undefined && next(2) !== undefined) value = 10 + next(1) + next(2);
      } else if (balls.length === 2 && balls[0] + balls[1] === 10) {
        marks = [mark(balls[0]), "/"];
        if (next(2) !== undefined) value = 10 + next(2);
      } else {
        marks = balls.map(mark);
        if (balls.length === 2) value = balls[0] + balls[1];
      }
    } else {
      // The tenth: each ball against what was standing.
      let rack = 10;
      balls.forEach((b, k) => {
        const fresh = rack === 10;
        if (fresh && b === 10) marks.push("X");
        else if (!fresh && b === rack) marks.push("/");
        else marks.push(mark(b));
        rack = rack - b === 0 ? 10 : rack - b;
        if (k === 1 && balls[0] !== 10 && balls[0] + balls[1] < 10) rack = 0; // open: no third ball
      });
      const complete = balls.length === 3 || (balls.length === 2 && balls[0] + balls[1] < 10);
      if (complete) value = balls.reduce((a, b) => a + b, 0);
    }
    if (value === null) known = false;
    if (known && value !== null) running += value;
    return { marks, total: known && value !== null ? running : null };
  });
  return { frames: views, total: running };
}

/** Where the game is: which frame and ball come next, and what's standing for it. */
export function progress(rolls: readonly number[]): Progress {
  const frames = split(rolls);
  for (let f = 0; f < 10; f++) {
    const { balls } = frames[f];
    if (f < 9) {
      if (balls.length === 0) return { frame: f, ball: 0, fresh: true, standing: 10, over: false };
      if (balls[0] !== 10 && balls.length === 1) return { frame: f, ball: 1, fresh: false, standing: 10 - balls[0], over: false };
      continue;
    }
    const [a, b] = balls;
    if (balls.length === 0) return { frame: 9, ball: 0, fresh: true, standing: 10, over: false };
    if (balls.length === 1) return a === 10 ? { frame: 9, ball: 1, fresh: true, standing: 10, over: false } : { frame: 9, ball: 1, fresh: false, standing: 10 - a, over: false };
    if (balls.length === 2) {
      if (a === 10 && b === 10) return { frame: 9, ball: 2, fresh: true, standing: 10, over: false };
      if (a === 10) return { frame: 9, ball: 2, fresh: false, standing: 10 - b, over: false };
      if (a + b === 10) return { frame: 9, ball: 2, fresh: true, standing: 10, over: false };
    }
  }
  return { frame: 10, ball: 0, fresh: false, standing: 0, over: true };
}

/** What to call a ball: "Strike!", "Spare!", "Gutter", "7 pins"… */
export function callBall(knocked: number, standingBefore: number, fresh: boolean, gutter: boolean) {
  if (fresh && knocked === 10) return "Strike!";
  if (!fresh && knocked === standingBefore && standingBefore > 0) return "Spare!";
  if (knocked === 0) return gutter ? "Gutter ball" : "Missed them all";
  return knocked === 1 ? "1 pin" : `${knocked} pins`;
}

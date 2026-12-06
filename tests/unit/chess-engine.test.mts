// Unit tests for the Game Planet's chess opponent (src/explore/planets/game/chess/engine.ts) — run with: npm test
const { bestMove, LEVELS } = await import("../../src/explore/planets/game/chess/engine.ts");
const { Chess } = await import("chess.js");

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};
type Level = keyof typeof LEVELS;
const levels = Object.keys(LEVELS) as Level[];

// Mate in one, for every level: a level may waver, never past a mate it sees.
const mate1 = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4"; // Qxf7#
for (const level of levels) {
  const m = bestMove(mate1, level);
  check(`${level}: plays the mate in one`, m?.from === "f3" && m?.to === "f7", JSON.stringify(m));
}

// Mate in two for the strongest level, checked by brute force: after its
// move, every reply must allow a mate in one.
{
  const fen = "kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1";
  const m = bestMove(fen, "hard");
  const g = new Chess(fen);
  g.move(m!);
  const forced = g.isCheckmate() || g.moves({ verbose: true }).every((reply) => {
    g.move(reply);
    const mates = g.moves({ verbose: true }).some((x) => {
      g.move(x);
      const mate = g.isCheckmate();
      g.undo();
      return mate;
    });
    g.undo();
    return mates;
  });
  check("hard: plays a forced mate in two", forced, JSON.stringify(m));
}

// A free queen: medium and hard take it.
const hanging = "rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"; // Nxh4 wins the queen
for (const level of ["medium", "hard"] as Level[]) {
  const m = bestMove(hanging, level);
  check(`${level}: takes a free queen`, m?.from === "f3" && m?.to === "h4", JSON.stringify(m));
}

// Doesn't give its queen away: every move it picks keeps material level at depth 2+.
{
  const fen = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
  let bad = 0;
  for (let i = 0; i < 5; i++) {
    const m = bestMove(fen, "medium")!;
    const g = new Chess(fen);
    g.move(m);
    // Can black now capture the queen for free?
    const caps = g.moves({ verbose: true }).filter((x) => x.captured === "q");
    if (caps.length) bad++;
  }
  check("medium: never leaves its queen en prise in the opening", bad === 0, `${bad} of 5`);
}

// Game over: no move.
check("no move when checkmated", bestMove("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3", "hard") === null);
check("no move in stalemate", bestMove("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", "hard") === null);

// Time: the strongest level answers within its budget (plus a margin).
{
  const t0 = performance.now();
  bestMove(new Chess().fen(), "hard");
  const ms = performance.now() - t0;
  check("hard answers in time from the opening", ms < LEVELS.hard.ms + 900, `${ms.toFixed(0)} ms`);
  const t1 = performance.now();
  bestMove("r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7", "hard");
  const ms2 = performance.now() - t1;
  check("hard answers in time in a busy middlegame", ms2 < LEVELS.hard.ms + 900, `${ms2.toFixed(0)} ms`);
}

// A whole game, easy against medium: every move legal, and it ends or runs on cleanly.
{
  const g = new Chess();
  let illegal = 0;
  let plies = 0;
  while (!g.isGameOver() && plies < 120) {
    const m = bestMove(g.fen(), g.turn() === "w" ? "medium" : "easy");
    if (!m) break;
    try {
      g.move(m);
    } catch {
      illegal++;
      break;
    }
    plies++;
  }
  check("a full game: every move legal", illegal === 0, `${plies} plies, ${g.isCheckmate() ? "checkmate" : g.isDraw() ? "draw" : g.isGameOver() ? "over" : "unfinished"}`);
}

console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);

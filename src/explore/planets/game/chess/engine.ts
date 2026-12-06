import { Chess } from "chess.js";

// ─── The chess opponent ──────────────────────────────────────────────────────
// A small classic engine: alpha-beta search with captures searched to quiet
// positions, ordered captures first, iterative deepening against a time
// budget, and an evaluation of material plus where each piece stands
// (piece-square tables). chess.js generates the legal moves; the search uses
// its internal move list and make / undo (no SAN or FEN per node), which is
// many times faster than its public API — chess.js is pinned to an exact
// version in package.json for that reason, and if those internals are ever
// missing the search falls back to the public API.

export type Level = "easy" | "medium" | "hard";
export type EngineMove = { from: string; to: string; promotion?: string };

/** How each level plays: search depth, time budget, and how much it wavers. */
export const LEVELS: Record<Level, { depth: number; ms: number; quiesce: number; noise: number; label: string }> = {
  easy: { depth: 1, ms: 300, quiesce: 0, noise: 160, label: "Easy" },
  medium: { depth: 2, ms: 800, quiesce: 4, noise: 30, label: "Medium" },
  hard: { depth: 5, ms: 1800, quiesce: 6, noise: 0, label: "Hard" },
};

type Piece = { type: string; color: "w" | "b" };
type Internal = { color: "w" | "b"; from: number; to: number; piece: string; captured?: string; promotion?: string; flags: number };
type Internals = {
  _moves(o: { legal: boolean }): Internal[];
  _makeMove(m: Internal): void;
  _undoMove(): unknown;
  _board: (Piece | undefined)[];
  _turn: "w" | "b";
  _isKingAttacked(c: "w" | "b"): boolean;
};

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;

// Piece-square tables, white's view, a8 first (the well-known "simplified
// evaluation" tables). Black reads them mirrored.
// prettier-ignore
const PST: Record<string, number[]> = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  // The king walks out once the queens are off: centre it in the endgame.
  ke: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
};

const CAPTURE = 2 | 8; // chess.js flags: capture, en passant
const PROMOTION = 16;
const FILES = "abcdefgh";
const algebraic = (sq: number) => FILES[sq & 15] + (8 - (sq >> 4));

/** Plays one move for the side to move in `fen`, at `level`. Null if the game is over. */
export function bestMove(fen: string, level: Level): EngineMove | null {
  const chess = new Chess(fen);
  const raw = chess as unknown as Internals;
  const fast = typeof raw._moves === "function" && typeof raw._makeMove === "function" && typeof raw._undoMove === "function" && Array.isArray(raw._board);
  return fast ? searchFast(raw, level) : searchPublic(chess, level);
}

// ─── Fast path: chess.js internals ───────────────────────────────────────────

function searchFast(c: Internals, level: Level): EngineMove | null {
  const cfg = LEVELS[level];
  const root = c._moves({ legal: true });
  if (!root.length) return null;
  if (root.length === 1) return toMove(root[0]);
  const deadline = now() + cfg.ms;
  let nodes = 0;
  let stop = false;

  const evaluate = () => {
    const board = c._board;
    let score = 0;
    let queens = 0;
    let minors = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const p = board[sq];
      if (!p) continue;
      if (p.type === "q") queens++;
      else if (p.type !== "p" && p.type !== "k") minors++;
    }
    const endgame = queens === 0 || (queens <= 2 && minors <= 2);
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const p = board[sq];
      if (!p) continue;
      const row = sq >> 4;
      const file = sq & 7;
      const idx = (p.color === "w" ? row : 7 - row) * 8 + file;
      const table = p.type === "k" && endgame ? PST.ke : PST[p.type];
      const v = VALUE[p.type] + table[idx];
      score += p.color === "w" ? v : -v;
    }
    return c._turn === "w" ? score : -score;
  };

  const order = (moves: Internal[], first?: Internal) => {
    const key = (m: Internal) => {
      if (first && m.from === first.from && m.to === first.to && m.promotion === first.promotion) return 1e6;
      let k = 0;
      if (m.flags & CAPTURE) k += 10 * VALUE[m.captured ?? "p"] - VALUE[m.piece] / 10 + 1000;
      if (m.flags & PROMOTION) k += VALUE[m.promotion ?? "q"];
      return k;
    };
    return moves.map((m) => [key(m), m] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  };

  const timeUp = () => {
    if ((++nodes & 1023) === 0 && now() > deadline) stop = true;
    return stop;
  };

  const quiesce = (alpha: number, beta: number, depth: number): number => {
    const stand = evaluate();
    if (depth <= 0 || timeUp()) return stand;
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const caps = order(c._moves({ legal: true }).filter((m) => m.flags & (CAPTURE | PROMOTION)));
    for (const m of caps) {
      c._makeMove(m);
      const s = -quiesce(-beta, -alpha, depth - 1);
      c._undoMove();
      if (stop) return alpha;
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    return alpha;
  };

  const search = (depth: number, alpha: number, beta: number, ply: number): number => {
    if (timeUp()) return 0;
    if (depth <= 0) {
      // A position where the side to move is checkmated is never "quiet".
      if (c._isKingAttacked(c._turn) && c._moves({ legal: true }).length === 0) return -MATE + ply;
      return cfg.quiesce ? quiesce(alpha, beta, cfg.quiesce) : evaluate();
    }
    const moves = c._moves({ legal: true });
    if (!moves.length) return c._isKingAttacked(c._turn) ? -MATE + ply : 0;
    for (const m of order(moves)) {
      c._makeMove(m);
      const s = -search(depth - 1, -beta, -alpha, ply + 1);
      c._undoMove();
      if (stop) return alpha;
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    return alpha;
  };

  // Iterative deepening: each finished depth gives a full ranking of the
  // root moves; the next depth searches the best one first.
  // Levels that waver need every root move's true score (a full window);
  // the strongest level only needs the best, so it narrows the window as it
  // goes. Moves start shuffled so equally good ones vary from game to game.
  const exact = cfg.noise > 0;
  let ranked: { m: Internal; s: number }[] = shuffle(root).map((m) => ({ m, s: 0 }));
  for (let depth = 1; depth <= cfg.depth; depth++) {
    const scored: { m: Internal; s: number }[] = [];
    let alpha = -MATE - 1;
    for (const m of order(ranked.map((r) => r.m), ranked[0]?.m)) {
      c._makeMove(m);
      const s = -search(depth - 1, -MATE - 1, exact ? MATE + 1 : -alpha, 1);
      c._undoMove();
      if (stop) break;
      scored.push({ m, s });
      if (s > alpha) alpha = s;
    }
    if (stop && scored.length < root.length) break; // keep the last full ranking
    ranked = scored.sort((a, b) => b.s - a.s);
    if (ranked[0].s > MATE - 100) break; // a mate is found: no need to look deeper
  }
  return toMove(pick(ranked, cfg.noise));
}

function shuffle<T>(list: T[]): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const toMove = (m: Internal): EngineMove => ({ from: algebraic(m.from), to: algebraic(m.to), ...(m.promotion ? { promotion: m.promotion } : {}) });

/** The best move, give or take the level's wavering (never misses a mate it has seen). */
function pick<T>(ranked: { m: T; s: number }[], noise: number): T {
  if (ranked[0].s > MATE - 100 || noise <= 0) return ranked[0].m;
  let best = ranked[0];
  let bestScore = -Infinity;
  for (const r of ranked) {
    const s = r.s + (Math.random() * 2 - 1) * noise;
    if (s > bestScore) {
      bestScore = s;
      best = r;
    }
  }
  return best.m;
}

// ─── Fallback: chess.js public API (slower, shallower) ──────────────────────

function searchPublic(chess: Chess, level: Level): EngineMove | null {
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  const score = () => {
    let s = 0;
    for (const row of chess.board()) for (const p of row) if (p) s += (p.color === "w" ? 1 : -1) * VALUE[p.type];
    return chess.turn() === "w" ? s : -s;
  };
  const ranked = moves.map((m) => {
    chess.move(m);
    let s: number;
    if (chess.isCheckmate()) s = MATE;
    else if (chess.isDraw()) s = 0;
    else {
      // One reply deep: assume their best capture.
      let worst = Infinity;
      for (const r of chess.moves({ verbose: true })) {
        chess.move(r);
        // Their reply made: it's our move again, so score() is from our side.
        worst = Math.min(worst, chess.isCheckmate() ? -MATE : score());
        chess.undo();
      }
      s = worst === Infinity ? 0 : worst;
    }
    chess.undo();
    return { m: { from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}) } as EngineMove, s };
  });
  ranked.sort((a, b) => b.s - a.s);
  return pick(ranked, LEVELS[level].noise);
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

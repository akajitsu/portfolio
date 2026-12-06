import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";
import { create } from "zustand";
import { LEVELS, bestMove, type EngineMove, type Level } from "@/explore/planets/game/chess/engine";

// ─── The chess game ──────────────────────────────────────────────────────────
// One game, kept for the visit: leave the pavilion mid-game and it's still
// there when you sit back down. chess.js is the referee (legal moves, check,
// mate, draws); the board's pieces keep their identities so a move can glide
// across the board and a capture can go to the side tray.

export type ChessPiece = {
  id: number;
  type: PieceSymbol;
  color: Color;
  /** Where it stands; null once captured. */
  square: Square | null;
  /** Its place in the captured tray (by the order taken), or −1 on the board. */
  tray: number;
};

export type ChessStatus = "playing" | "checkmate" | "stalemate" | "repetition" | "insufficient" | "fifty";

type ChessState = {
  pieces: ChessPiece[];
  turn: Color;
  /** You play white; the stars play black. */
  player: Color;
  selected: Square | null;
  targets: { to: Square; capture: boolean }[];
  last: { from: Square; to: Square } | null;
  /** The king in check, if one is. */
  check: Square | null;
  status: ChessStatus;
  winner: Color | null;
  thinking: boolean;
  level: Level;
  /** Moves so far, in algebraic notation. */
  history: string[];
  /** A pawn reached the last rank: which piece should it become? */
  promotion: { from: Square; to: Square } | null;
  /** Keyboard play: the square the arrow keys are on, and whether to show it. */
  cursor: Square;
  cursorShown: boolean;
};

const FILES = "abcdefgh";
export const squareAt = (file: number, rank: number) => `${FILES[file]}${rank}` as Square;
export const fileOf = (sq: Square) => FILES.indexOf(sq[0]);
export const rankOf = (sq: Square) => Number(sq[1]);

const game = new Chess();

function freshPieces(): ChessPiece[] {
  // Rebuilt from the position and the history: what's on the board, and
  // everything taken so far, in the order it was taken.
  const pieces: ChessPiece[] = [];
  let id = 0;
  for (const row of game.board()) for (const p of row) if (p) pieces.push({ id: id++, type: p.type, color: p.color, square: p.square, tray: -1 });
  const trays = { w: 0, b: 0 };
  for (const m of game.history({ verbose: true })) {
    if (!m.captured) continue;
    const color: Color = m.color === "w" ? "b" : "w";
    pieces.push({ id: id++, type: m.captured, color, square: null, tray: trays[color]++ });
  }
  return pieces;
}

function derive(): Pick<ChessState, "turn" | "check" | "status" | "winner" | "history"> {
  const turn = game.turn();
  let check: Square | null = null;
  if (game.inCheck()) {
    for (const row of game.board()) for (const p of row) if (p && p.type === "k" && p.color === turn) check = p.square;
  }
  let status: ChessStatus = "playing";
  if (game.isCheckmate()) status = "checkmate";
  else if (game.isStalemate()) status = "stalemate";
  else if (game.isInsufficientMaterial()) status = "insufficient";
  else if (game.isThreefoldRepetition()) status = "repetition";
  else if (game.isDrawByFiftyMoves()) status = "fifty";
  return { turn, check, status, winner: status === "checkmate" ? (turn === "w" ? "b" : "w") : null, history: game.history() };
}

/** Moves the pieces for a move just played: the capture to its tray, castling's rook, a promotion. */
function applyMove(pieces: ChessPiece[], m: Move): ChessPiece[] {
  const next = pieces.map((p) => ({ ...p }));
  const at = (sq: string) => next.find((p) => p.square === sq);
  const take = (sq: string) => {
    const p = at(sq);
    if (!p) return;
    p.tray = next.filter((q) => q.square === null && q.color === p.color).length;
    p.square = null;
  };
  if (m.isEnPassant()) take(m.to[0] + m.from[1]);
  else if (m.captured) take(m.to);
  const mover = at(m.from);
  if (mover) {
    mover.square = m.to;
    if (m.promotion) mover.type = m.promotion;
  }
  const rank = m.from[1];
  if (m.isKingsideCastle()) {
    const rook = at(`h${rank}`);
    if (rook) rook.square = `f${rank}` as Square;
  } else if (m.isQueensideCastle()) {
    const rook = at(`a${rank}`);
    if (rook) rook.square = `d${rank}` as Square;
  }
  return next;
}

export const useChess = create<ChessState>(() => ({
  pieces: freshPieces(),
  ...derive(),
  player: "w",
  selected: null,
  targets: [],
  last: null,
  thinking: false,
  level: "medium",
  promotion: null,
  cursor: "e2",
  cursorShown: false,
}));

const set = useChess.setState;
const get = useChess.getState;

function play(move: { from: Square; to: Square; promotion?: string }) {
  let m: Move;
  try {
    m = game.move(move);
  } catch {
    return false;
  }
  set((s) => ({ pieces: applyMove(s.pieces, m), last: { from: m.from, to: m.to }, selected: null, targets: [], promotion: null, ...derive() }));
  return true;
}

// ─── Your moves ──────────────────────────────────────────────────────────────

/** Click / tap / Enter on a square: pick a piece up, move it, or put it down. */
export function selectSquare(square: Square) {
  const s = get();
  if (s.status !== "playing" || s.thinking || s.promotion || s.turn !== s.player) return;
  const target = s.targets.find((t) => t.to === square);
  if (s.selected && target) {
    const piece = game.get(s.selected);
    const last = s.player === "w" ? "8" : "1";
    if (piece?.type === "p" && square[1] === last) {
      set({ promotion: { from: s.selected, to: square } });
      return;
    }
    if (play({ from: s.selected, to: square })) theirTurn();
    return;
  }
  const piece = game.get(square);
  if (piece && piece.color === s.player && square !== s.selected) {
    const targets = game.moves({ square, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured }));
    // One entry per square (the four promotions share theirs).
    const seen = new Set<string>();
    set({ selected: square, targets: targets.filter((t) => !seen.has(t.to) && seen.add(t.to)) });
    return;
  }
  set({ selected: null, targets: [] });
}

/** The piece a promoting pawn becomes (null puts the pawn back). */
export function choosePromotion(piece: "q" | "r" | "b" | "n" | null) {
  const p = get().promotion;
  if (!p) return;
  if (!piece) {
    set({ promotion: null });
    return;
  }
  if (play({ ...p, promotion: piece })) theirTurn();
}

/** Arrow keys walk a cursor over the board (from your side of it). */
export function moveCursor(dFile: number, dRank: number) {
  const s = get();
  const f = Math.max(0, Math.min(7, fileOf(s.cursor) + dFile));
  const r = Math.max(1, Math.min(8, rankOf(s.cursor) + dRank));
  set({ cursor: squareAt(f, r), cursorShown: true });
}
export const hideCursor = () => get().cursorShown && set({ cursorShown: false });

export function setLevel(level: Level) {
  set({ level });
}

/** Takes back your last move (and the reply to it). */
export function undo() {
  const s = get();
  if (s.thinking || s.history.length === 0) return;
  // Back to the last position where it was your move.
  game.undo();
  if (game.turn() !== s.player) game.undo();
  set({ pieces: freshPieces(), ...derive(), selected: null, targets: [], promotion: null, last: lastOf() });
}

export function restart() {
  request++;
  game.reset();
  set({ pieces: freshPieces(), ...derive(), selected: null, targets: [], promotion: null, last: null, thinking: false, cursor: "e2" });
}

/** Sets up a position (for automated checks, through the debug hooks). */
export function loadPosition(fen: string) {
  request++;
  game.load(fen);
  set({ pieces: freshPieces(), ...derive(), selected: null, targets: [], promotion: null, last: null, thinking: false });
  theirTurn();
}
export const currentFen = () => game.fen();

const lastOf = () => {
  const h = game.history({ verbose: true });
  const m = h[h.length - 1];
  return m ? { from: m.from, to: m.to } : null;
};

// ─── The stars' moves ────────────────────────────────────────────────────────

let worker: Worker | null = null;
let request = 0;
/** The stars never answer instantly: a moment to see your move land first. */
const MIN_THINK = 650;

function getWorker() {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./ai.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; move: EngineMove | null }>) => answer(e.data.id, e.data.move);
    worker.onerror = () => {
      // Couldn't start a worker here: think on the page instead.
      worker?.terminate();
      worker = null;
      noWorker = true;
      if (get().thinking) theirTurn(true);
    };
  } catch {
    noWorker = true;
    worker = null;
  }
  return worker;
}
let noWorker = false;
let asked = 0;

function theirTurn(retry = false) {
  const s = get();
  if (s.status !== "playing" || s.turn === s.player || (s.thinking && !retry)) return;
  const id = ++request;
  asked = performance.now();
  set({ thinking: true });
  const fen = game.fen();
  const w = noWorker ? null : getWorker();
  if (w) w.postMessage({ id, fen, level: s.level });
  else setTimeout(() => answer(id, bestMove(fen, s.level)), 30);
}

function answer(id: number, move: EngineMove | null) {
  if (id !== request) return; // restarted or left since
  const wait = Math.max(0, MIN_THINK - (performance.now() - asked));
  setTimeout(() => {
    if (id !== request) return;
    set({ thinking: false });
    if (!move) {
      // The engine failed (it shouldn't): never leave the game stuck — any legal move will do.
      const all = game.moves({ verbose: true });
      if (!all.length) return;
      const m = all[Math.floor(Math.random() * all.length)];
      move = { from: m.from, to: m.to, promotion: m.promotion };
    }
    play(move as { from: Square; to: Square; promotion?: string });
  }, wait);
}

/** Sitting down at the board: if it's the stars' move, they think. */
export function resume() {
  theirTurn();
}

/** Getting up: the stars stop thinking (and pick it up again when you're back). */
export function pause() {
  request++;
  set({ thinking: false, selected: null, targets: [], cursorShown: false });
  worker?.terminate();
  worker = null;
}

export const levelNames = Object.fromEntries(Object.entries(LEVELS).map(([k, v]) => [k, v.label])) as Record<Level, string>;
export type { Level };

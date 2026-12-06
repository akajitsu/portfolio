"use client";

import { Undo2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { EASE } from "@/explore/lib/motion";
import { cn } from "@/explore/lib/utils";
import GameFrame from "@/explore/planets/game/GameFrame";
import { choosePromotion, levelNames, moveCursor, restart, selectSquare, setLevel, undo, useChess, type ChessStatus, type Level } from "@/explore/planets/game/chess/state";
import { useWorld } from "@/explore/store/world";

const ENDINGS: Record<Exclude<ChessStatus, "playing">, string> = {
  checkmate: "Checkmate",
  stalemate: "Draw — stalemate",
  repetition: "Draw — threefold repetition",
  insufficient: "Draw — not enough pieces to mate",
  fifty: "Draw — fifty moves without a capture or pawn move",
};

/** Chess: whose move it is, the level, the moves so far, take-back, promotion, and the result. */
export default function ChessOverlay() {
  const status = useChess((s) => s.status);
  const turn = useChess((s) => s.turn);
  const player = useChess((s) => s.player);
  const thinking = useChess((s) => s.thinking);
  const check = useChess((s) => s.check);
  const winner = useChess((s) => s.winner);
  const history = useChess((s) => s.history);
  const level = useChess((s) => s.level);
  const promotion = useChess((s) => s.promotion);
  const setActivity = useWorld((s) => s.setActivity);

  // Keyboard play: arrows walk the board, Enter or Space picks up / puts down.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && el !== document.body && el.tagName !== "CANVAS") return; // a control has focus: it gets the keys
      const step = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (step) {
        e.preventDefault();
        if (!useChess.getState().cursorShown) moveCursor(0, 0);
        else moveCursor(step[0], step[1]);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const s = useChess.getState();
        if (!s.cursorShown) moveCursor(0, 0);
        else selectSquare(s.cursor);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const over = status !== "playing";
  const yours = turn === player;
  const line = over ? ENDINGS[status as Exclude<ChessStatus, "playing">] : thinking ? "The stars are thinking…" : yours ? (check ? "Check — your move" : "Your move") : "The stars to move";

  // Moves in pairs: 1. e4 e5  2. Nf3 …
  const pairs: [number, string, string | undefined][] = [];
  for (let i = 0; i < history.length; i += 2) pairs.push([i / 2 + 1, history[i], history[i + 1]]);

  return (
    <GameFrame
      title="Chess"
      onRestart={restart}
      status={
        <span className="flex items-center gap-2" role="status" aria-live="polite">
          <span className={cn("inline-block h-2.5 w-2.5 rounded-full", over ? "bg-cream/40" : yours && !thinking ? "bg-[#f6eedd] shadow-[0_0_0_2px_rgba(226,184,102,0.6)]" : "animate-pulse bg-[#3b4390] shadow-[0_0_0_2px_rgba(226,184,102,0.6)]")} aria-hidden="true" />
          <span data-testid="chess-status" className={cn(check && !over && "text-[#ffb4a8]")}>
            {line}
          </span>
        </span>
      }
    >
      {/* The side panel: sides, level, moves, take-back */}
      <motion.aside
        className="astra-glass pointer-events-auto fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-40 rounded-2xl p-3 text-cream sm:bottom-auto sm:left-6 sm:right-auto sm:top-1/2 sm:w-64 sm:-translate-y-1/2 sm:p-4"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0, transition: { duration: 0.5, delay: 0.15, ease: EASE } }}
        aria-label="Chess controls"
      >
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className={cn("flex items-center gap-2", yours && !over && "font-semibold")}>
            <span className="h-3 w-3 rounded-full bg-[#f6eedd]" aria-hidden="true" /> You (white)
          </span>
          <span className={cn("flex items-center gap-2", !yours && !over && "font-semibold")}>
            <span className="h-3 w-3 rounded-full bg-[#252a5c] ring-1 ring-gold/60" aria-hidden="true" /> Stars
          </span>
        </div>

        <fieldset className="mt-3">
          <legend className="text-[0.6rem] font-semibold uppercase tracking-[0.24em] text-gold/85">Difficulty</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-full bg-white/5 p-1" role="radiogroup" aria-label="Difficulty">
            {(Object.keys(levelNames) as Level[]).map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={level === l}
                onClick={() => setLevel(l)}
                className={cn("rounded-full px-2 py-1 text-xs transition-colors", level === l ? "bg-gold/90 font-semibold text-[#1a1430]" : "text-cream/75 hover:text-cream")}
                data-testid={`chess-level-${l}`}
              >
                {levelNames[l]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-3 hidden sm:block">
          <p className="text-[0.6rem] font-semibold uppercase tracking-[0.24em] text-gold/85">Moves</p>
          <ol className="mt-1.5 max-h-40 overflow-y-auto font-mono text-xs leading-6 text-cream/85" data-testid="chess-moves">
            {pairs.length === 0 && <li className="font-sans text-cream/55">No moves yet — white starts.</li>}
            {pairs.map(([n, w, b]) => (
              <li key={n} className="grid grid-cols-[2rem_1fr_1fr]">
                <span className="text-cream/45">{n}.</span>
                <span>{w}</span>
                <span>{b ?? ""}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <button type="button" onClick={undo} disabled={thinking || history.length === 0} className="astra-button astra-button--quiet shrink-0 whitespace-nowrap !py-1.5 !text-xs disabled:opacity-40" data-testid="chess-undo">
            <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
            Take back
          </button>
          <p className="text-[0.65rem] leading-snug text-cream/55 sm:w-full">
            <span className="touch-ui:hidden">Click a piece, then a lit square. Or arrows + Enter.</span>
            <span className="hidden touch-ui:inline">Tap a piece, then a lit square.</span>
          </p>
        </div>
      </motion.aside>

      {/* A pawn on the last rank: choose what it becomes */}
      <AnimatePresence>
        {promotion && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-[#0b0d1f]/40 px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div role="dialog" aria-modal="true" aria-labelledby="promote-title" className="astra-glass rounded-2xl p-5 text-center text-cream">
              <p id="promote-title" className="font-display text-lg font-extrabold">Promote your pawn</p>
              <div className="mt-4 flex gap-2">
                {(
                  [
                    ["q", "Queen", "♕"],
                    ["r", "Rook", "♖"],
                    ["b", "Bishop", "♗"],
                    ["n", "Knight", "♘"],
                  ] as const
                ).map(([p, name, glyph], i) => (
                  <button key={p} type="button" autoFocus={i === 0} onClick={() => choosePromotion(p)} className="astra-button astra-button--quiet flex-col !gap-1 !px-4 !py-3">
                    <span className="text-3xl leading-none" aria-hidden="true">
                      {glyph}
                    </span>
                    <span className="text-xs">{name}</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => choosePromotion(null)} className="mt-3 text-xs text-cream/60 underline-offset-4 hover:underline">
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The result */}
      <AnimatePresence>
        {over && (
          <motion.div
            className="pointer-events-none fixed inset-x-0 top-1/2 z-40 flex -translate-y-1/2 justify-center px-4"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.5, delay: 0.6, ease: EASE } }}
            exit={{ opacity: 0 }}
          >
            <div className="astra-glass pointer-events-auto w-full max-w-sm rounded-2xl p-6 text-center text-cream" role="alertdialog" aria-labelledby="chess-result" data-testid="chess-result">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">{ENDINGS[status as Exclude<ChessStatus, "playing">]}</p>
              <p id="chess-result" className="mt-2 font-display text-2xl font-extrabold">
                {status === "checkmate" ? (winner === player ? "You win!" : "The stars win") : "A draw"}
              </p>
              <p className="mt-1 text-sm text-cream/65">
                {Math.ceil(history.length / 2)} {Math.ceil(history.length / 2) === 1 ? "move" : "moves"} · {levelNames[level]}
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <button type="button" onClick={restart} className="astra-button !text-xs" autoFocus>
                  Play again
                </button>
                <button type="button" onClick={() => setActivity(null)} className="astra-button astra-button--quiet !text-xs">
                  Leave the board
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GameFrame>
  );
}

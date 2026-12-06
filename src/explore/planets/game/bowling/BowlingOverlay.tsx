"use client";

import { ChevronLeft, ChevronRight, RotateCcw, RotateCw } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "@/explore/lib/utils";
import GameFrame from "@/explore/planets/game/GameFrame";
import { CallOut, HoldButton, HowTo, ResultCard } from "@/explore/planets/game/controls";
import { progress, scoreCard } from "@/explore/planets/game/bowling/score";
import { aim, nudge, release, restartBowling, setSpin, startCharge, turn, useBowling } from "@/explore/planets/game/bowling/state";
import { useWorld } from "@/explore/store/world";

/** Bowling: the score card, the power meter, aim and hook controls, and the final score. */
export default function BowlingOverlay() {
  const rolls = useBowling((s) => s.rolls);
  const phase = useBowling((s) => s.phase);
  const call = useBowling((s) => s.call);
  const best = useBowling((s) => s.best);
  const setActivity = useWorld((s) => s.setActivity);
  const card = scoreCard(rolls);
  const at = progress(rolls);

  const status = at.over ? (
    <span>
      Final score <strong data-testid="bowling-total">{card.total}</strong>
    </span>
  ) : (
    <span data-testid="bowling-status">
      Frame {at.frame + 1} · Ball {at.ball + 1}
      {phase === "rolling" ? " · rolling…" : ""}
      <span className="ml-2 text-cream/60">Score {card.total}</span>
    </span>
  );

  return (
    <GameFrame title="Bowling" status={status} onRestart={restartBowling}>
      <ScoreCard />
      <PowerMeter />
      <CallOut text={call?.text ?? null} n={call?.n ?? 0} tone={call?.text === "Strike!" || call?.text === "Spare!" ? "gold" : "cool"} />

      {phase === "aim" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(2.6rem+env(safe-area-inset-bottom))] z-40 flex items-end justify-between gap-3 px-3 sm:justify-center sm:gap-6">
          <div className="pointer-events-auto flex items-center gap-2">
            <HoldButton label="Move the ball left" onHold={(dt) => nudge(dt * 0.9)} className="h-11 w-11" testId="bowl-left">
              <ChevronLeft aria-hidden="true" className="h-5 w-5" />
            </HoldButton>
            <span className="text-[0.6rem] uppercase tracking-[0.22em] text-cream/60">Move</span>
            <HoldButton label="Move the ball right" onHold={(dt) => nudge(-dt * 0.9)} className="h-11 w-11" testId="bowl-right">
              <ChevronRight aria-hidden="true" className="h-5 w-5" />
            </HoldButton>
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <HoldButton label="Aim more to the left" onHold={(dt) => turn(dt * 0.08)} className="h-11 w-11">
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
            </HoldButton>
            <span className="text-[0.6rem] uppercase tracking-[0.22em] text-cream/60">Aim</span>
            <HoldButton label="Aim more to the right" onHold={(dt) => turn(-dt * 0.08)} className="h-11 w-11">
              <RotateCw aria-hidden="true" className="h-4 w-4" />
            </HoldButton>
          </div>
          <Hook />
          <div className="pointer-events-auto hidden touch-ui:block">
            <HoldButton label="Hold to bowl, release to throw" onStart={startCharge} onEnd={release} className="h-20 w-20 text-xs font-semibold uppercase tracking-[0.16em] text-warm-yellow" testId="bowl-throw">
              Bowl
            </HoldButton>
          </div>
        </div>
      )}

      <HowTo
        stay
        keys={
          <>
            Point at the lane to aim · <kbd className="astra-kbd">A</kbd>/<kbd className="astra-kbd">D</kbd> move · <kbd className="astra-kbd">Q</kbd>/<kbd className="astra-kbd">E</kbd> angle · hold <kbd className="astra-kbd">Space</kbd> or the mouse, let go to bowl
          </>
        }
        touch={<>Tap the lane to aim · hold Bowl and let go at the power you want</>}
      />

      <AnimatePresence>
        {at.over && (
          <ResultCard
            testId="bowling-result"
            eyebrow="Game over"
            title={`${card.total} points`}
            detail={<>{best !== null && <>Best on this device: {best}</>}</>}
            onAgain={restartBowling}
            onLeave={() => setActivity(null)}
          />
        )}
      </AnimatePresence>
    </GameFrame>
  );
}

/** Ten frames: each ball's mark and the running total. */
function ScoreCard() {
  const rolls = useBowling((s) => s.rolls);
  const card = scoreCard(rolls);
  const at = progress(rolls);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--game-top,4.4rem)+0.75rem)] z-30 flex justify-center px-2">
      <ol className="astra-glass flex overflow-hidden rounded-xl text-cream" aria-label="Score card" data-testid="bowling-card">
        {card.frames.map((f, i) => (
          <li key={i} className={cn("flex w-8 flex-col border-l border-white/10 first:border-l-0 sm:w-11", i === at.frame && !at.over && "bg-gold/15", i === 9 && "w-11 sm:w-14")}>
            <span className="border-b border-white/10 py-0.5 text-center text-[0.55rem] text-cream/50">{i + 1}</span>
            <span className="flex justify-end gap-0.5 px-0.5 pt-0.5 font-mono text-[0.6rem] sm:text-xs">
              {(i === 9 ? [0, 1, 2] : [0, 1]).map((k) => (
                <span key={k} className={cn("w-3 text-center sm:w-3.5", f.marks[k] === "X" || f.marks[k] === "/" ? "text-warm-yellow" : "")}>
                  {f.marks[k] ?? ""}
                </span>
              ))}
            </span>
            <span className="pb-1 text-center font-display text-xs font-bold sm:text-sm">{f.total ?? ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The meter's fill at rest: a sliver, not nothing. Drawn from the start, the
 * browser's first drawing of the gradient (which costs a moment) happens as
 * the game opens, not as you begin your first throw.
 */
const FILL_REST = 0.015;

/** The power meter: swings up and down while the throw is held. */
function PowerMeter() {
  const fill = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (fill.current) fill.current.style.transform = `scaleY(${Math.max(FILL_REST, aim.power).toFixed(3)})`;
      if (box.current) box.current.style.opacity = aim.charging ? "1" : "0.45";
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={box} className="pointer-events-none fixed right-[calc(1rem+env(safe-area-inset-right))] top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-2 transition-opacity" aria-hidden="true">
      <span className="text-[0.55rem] uppercase tracking-[0.24em] text-cream/70">Power</span>
      <div className="astra-glass relative h-40 w-4 overflow-hidden rounded-full sm:h-52">
        <div ref={fill} className="absolute inset-x-0 bottom-0 h-full origin-bottom rounded-full bg-gradient-to-t from-[#5fd3a6] via-[#f3c66b] to-[#ff6b5c]" style={{ transform: `scaleY(${FILL_REST})` }} />
      </div>
    </div>
  );
}

/** Hook: none, or curving left / right as the ball nears the pins. */
function Hook() {
  const choices = [
    [1, "Left"],
    [0, "None"],
    [-1, "Right"],
  ] as const;
  // Local state is enough: the scene reads `aim.spin` itself.
  const ref = useRef<HTMLDivElement>(null);
  const pick = (v: number) => {
    setSpin(v);
    ref.current?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.v) === v)));
  };
  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1">
      <span className="text-[0.55rem] uppercase tracking-[0.22em] text-cream/60">Hook</span>
      <div ref={ref} role="radiogroup" aria-label="Hook" className="astra-glass flex rounded-full p-1">
        {choices.map(([v, name]) => (
          <button
            key={name}
            type="button"
            role="radio"
            data-v={v}
            aria-checked={aim.spin === v}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(v)}
            className="rounded-full px-2.5 py-1 text-[0.65rem] text-cream/75 aria-checked:bg-gold/90 aria-checked:font-semibold aria-checked:text-[#1a1430]"
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

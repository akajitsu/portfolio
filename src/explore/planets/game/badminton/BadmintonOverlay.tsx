"use client";

import { AnimatePresence } from "motion/react";
import { cn } from "@/explore/lib/utils";
import { mixWalk, walkTouch } from "@/explore/planets/core/runtime";
import GameFrame from "@/explore/planets/game/GameFrame";
import { CallOut, HowTo, ResultCard, Stick } from "@/explore/planets/game/controls";
import { LEVELS, TARGET, askSwing, restartBadminton, setLevel, useBadminton, type Level } from "@/explore/planets/game/badminton/state";
import { useWorld } from "@/explore/store/world";

/** Badminton: the score and the serve, the rival's level, the swing buttons on touch, and the result. */
export default function BadmintonOverlay() {
  const phase = useBadminton((s) => s.phase);
  const server = useBadminton((s) => s.server);
  const you = useBadminton((s) => s.you);
  const rival = useBadminton((s) => s.rival);
  const call = useBadminton((s) => s.call);
  const level = useBadminton((s) => s.level);
  const record = useBadminton((s) => s.record);
  const setActivity = useWorld((s) => s.setActivity);

  const status = (
    <span data-testid="badminton-status">
      {phase === "over" ? "Game over" : phase === "serve" ? (server === "you" ? "Your serve" : "The rival serves") : phase === "rally" ? "Rally" : "Point"}
      <span className="ml-2 text-cream/60">First to {TARGET}</span>
    </span>
  );

  return (
    <GameFrame title="Badminton" status={status} onRestart={restartBadminton}>
      <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--game-top,4.4rem)+0.75rem)] z-30 flex justify-center px-2">
        <div className="astra-glass flex items-center gap-4 rounded-xl px-4 py-1.5 text-cream" data-testid="badminton-score" aria-label={`You ${you}, rival ${rival}`}>
          <Score name="You" points={you} serving={server === "you" && phase !== "over"} />
          <span className="text-cream/40">–</span>
          <Score name="Rival" points={rival} serving={server === "rival" && phase !== "over"} />
        </div>
      </div>

      <CallOut text={call?.text ?? null} n={call?.n ?? 0} tone={call?.good ? "gold" : "cool"} />

      {/* The rival's level */}
      <div className="astra-glass pointer-events-auto fixed left-[calc(1rem+env(safe-area-inset-left))] top-[calc(var(--game-top,4.4rem)+4.8rem)] z-30 rounded-2xl p-2.5 text-cream sm:left-6 sm:top-1/2 sm:-translate-y-1/2">
        <p className="px-1 text-[0.6rem] font-semibold uppercase tracking-[0.24em] text-gold/85" id="badminton-level">
          Rival
        </p>
        <div className="mt-1.5 flex flex-col gap-1" role="radiogroup" aria-labelledby="badminton-level">
          {(Object.keys(LEVELS) as Level[]).map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={level === l}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setLevel(l)}
              className={cn("rounded-full px-3 py-1 text-left text-xs transition-colors", level === l ? "bg-gold/90 font-semibold text-[#1a1430]" : "text-cream/75 hover:text-cream")}
              data-testid={`badminton-level-${l}`}
            >
              {LEVELS[l].name}
            </button>
          ))}
        </div>
      </div>

      {/* Touch: a stick to run, Hit and Drop */}
      {phase !== "over" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(2.4rem+env(safe-area-inset-bottom))] z-40 hidden items-end justify-between px-[calc(1.25rem+env(safe-area-inset-left))] touch-ui:flex">
          <Stick
            label="Move"
            testId="badminton-stick"
            onMove={(x, y, full) => {
              walkTouch.right = x;
              walkTouch.forward = y;
              walkTouch.sprint = full;
              mixWalk();
            }}
          />
          <div className="pointer-events-auto flex items-end gap-3">
            <button type="button" onPointerDown={() => askSwing("drop")} className="astra-glass grid h-14 w-14 touch-none select-none place-items-center rounded-full text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-cream" data-testid="badminton-drop">
              Drop
            </button>
            <button type="button" onPointerDown={() => askSwing("hit")} className="astra-glass grid h-20 w-20 touch-none select-none place-items-center rounded-full text-xs font-semibold uppercase tracking-[0.16em] text-warm-yellow" data-testid="badminton-hit">
              Hit
            </button>
          </div>
        </div>
      )}

      <HowTo
        stay
        keys={
          <>
            <kbd className="astra-kbd">W</kbd>
            <kbd className="astra-kbd">A</kbd>
            <kbd className="astra-kbd">S</kbd>
            <kbd className="astra-kbd">D</kbd> run · <kbd className="astra-kbd">Space</kbd> or click to hit (overhead, a smash) · <kbd className="astra-kbd">F</kbd> or right-click to drop · lean <kbd className="astra-kbd">A</kbd>/<kbd className="astra-kbd">D</kbd> as you hit to aim
          </>
        }
        touch={<>Run with the stick · Hit as it reaches you (overhead, a smash) · Drop for a soft one</>}
      />

      <AnimatePresence>
        {phase === "over" && (
          <ResultCard
            testId="badminton-result"
            eyebrow="Game over"
            title={you > rival ? `You win ${you}–${rival}` : `The rival wins ${rival}–${you}`}
            detail={
              <>
                Against the {LEVELS[level].name.toLowerCase()} rival · on this device: {record.won} won, {record.lost} lost
              </>
            }
            onAgain={restartBadminton}
            onLeave={() => setActivity(null)}
          />
        )}
      </AnimatePresence>
    </GameFrame>
  );
}

function Score({ name, points, serving }: { name: string; points: number; serving: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn("h-1.5 w-1.5 rounded-full", serving ? "bg-warm-yellow" : "bg-transparent")} aria-hidden="true" />
      <span className="text-[0.6rem] uppercase tracking-[0.22em] text-cream/60">{name}</span>
      <span className="font-display text-xl font-extrabold tabular-nums">{points}</span>
    </div>
  );
}

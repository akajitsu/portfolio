"use client";

import { AnimatePresence } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "@/explore/lib/utils";
import { mixWalk, walkTouch } from "@/explore/planets/core/runtime";
import GameFrame from "@/explore/planets/game/GameFrame";
import { CallOut, HoldButton, HowTo, ResultCard, Stick } from "@/explore/planets/game/controls";
import { callForBall, hoop, release, startCharge, startShootout, useHoops } from "@/explore/planets/game/basketball/state";
import { useWorld } from "@/explore/store/world";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Basketball: the clock and the score, the shot meter, the warm-up's Start, and the final score. */
export default function BasketballOverlay() {
  const phase = useHoops((s) => s.phase);
  const points = useHoops((s) => s.points);
  const made = useHoops((s) => s.made);
  const shots = useHoops((s) => s.shots);
  const seconds = useHoops((s) => s.seconds);
  const streak = useHoops((s) => s.streak);
  const bestStreak = useHoops((s) => s.bestStreak);
  const best = useHoops((s) => s.best);
  const call = useHoops((s) => s.call);
  const holding = useHoops((s) => s.holding);
  const setActivity = useWorld((s) => s.setActivity);

  // Enter starts the shootout from the warm-up.
  useEffect(() => {
    if (phase !== "warmup") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "BUTTON" || t.tagName === "INPUT")) return;
      e.preventDefault();
      startShootout();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const status =
    phase === "warmup" ? (
      <span data-testid="hoops-status">Warm-up · not counting yet</span>
    ) : (
      <span data-testid="hoops-status">
        {phase === "over" ? "Final" : phase === "buzzer" ? "Buzzer!" : clock(seconds)} · <strong data-testid="hoops-points">{points}</strong> pts
      </span>
    );

  const pct = shots ? Math.round((made / shots) * 100) : 0;

  return (
    <GameFrame title="Basketball" status={status} onRestart={startShootout}>
      {phase !== "warmup" && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--game-top,4.4rem)+0.75rem)] z-30 flex justify-center px-2">
          <div className="astra-glass flex items-stretch divide-x divide-white/10 rounded-xl text-center text-cream" data-testid="hoops-board">
            <Cell label="Time" value={phase === "play" ? clock(seconds) : "0:00"} warn={phase === "play" && seconds <= 10} />
            <Cell label="Points" value={String(points)} />
            <Cell label="Made" value={`${made}/${shots}`} />
            <Cell label="Streak" value={String(streak)} />
          </div>
        </div>
      )}

      <ShotMeter />
      <CallOut text={call?.text ?? null} n={call?.n ?? 0} tone={call?.good ? "gold" : "cool"} />

      {phase === "warmup" && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--game-top,4.4rem)+0.9rem)] z-30 flex justify-center px-3">
          <div className="astra-glass pointer-events-auto flex max-w-md flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-cream">
            <p className="text-sm text-cream/85">Warm up as long as you like, then go for a minute.</p>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={startShootout} className="astra-button !py-1.5 !text-xs" data-testid="hoops-start">
              Start the 60-second shootout
              <kbd className="astra-kbd ml-1 h-5 min-w-5 text-[0.55rem] touch-ui:hidden">Enter</kbd>
            </button>
          </div>
        </div>
      )}

      {/* Touch: a stick to move, Shoot (hold, let go in the gold), and the ball back */}
      {phase !== "over" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(2.4rem+env(safe-area-inset-bottom))] z-40 hidden items-end justify-between px-[calc(1.25rem+env(safe-area-inset-left))] touch-ui:flex">
          <Stick
            label="Move"
            testId="hoops-stick"
            onMove={(x, y, full) => {
              walkTouch.right = x;
              walkTouch.forward = y;
              walkTouch.sprint = full;
              mixWalk();
            }}
          />
          <div className="pointer-events-auto flex items-end gap-3">
            {!holding && (
              <button type="button" onClick={callForBall} className="astra-glass grid h-14 w-14 place-items-center rounded-full text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-cream" data-testid="hoops-ball">
                Ball
              </button>
            )}
            <HoldButton label="Hold to shoot, let go in the gold" onStart={startCharge} onEnd={release} className="h-20 w-20 text-xs font-semibold uppercase tracking-[0.16em] text-warm-yellow" testId="hoops-shoot">
              Shoot
            </HoldButton>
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
            <kbd className="astra-kbd">D</kbd> move · <kbd className="astra-kbd">Shift</kbd> run · hold <kbd className="astra-kbd">Space</kbd> or the mouse, let go in the gold to shoot · <kbd className="astra-kbd">E</kbd> ball back
          </>
        }
        touch={<>Move with the stick · hold Shoot and let go in the gold</>}
      />

      <AnimatePresence>
        {phase === "over" && (
          <ResultCard
            testId="hoops-result"
            eyebrow="Time's up"
            title={`${points} points`}
            detail={
              <>
                {made} of {shots} shots ({pct}%) · best streak {bestStreak}
                {best !== null && (
                  <>
                    <br />
                    Best on this device: {best}
                  </>
                )}
              </>
            }
            onAgain={startShootout}
            onLeave={() => setActivity(null)}
          />
        )}
      </AnimatePresence>
    </GameFrame>
  );
}

function Cell({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex min-w-14 flex-col px-3 py-1 sm:min-w-16">
      <span className="text-[0.55rem] uppercase tracking-[0.22em] text-cream/55">{label}</span>
      <span className={cn("font-display text-base font-extrabold tabular-nums sm:text-lg", warn && "text-[#ffb08a]")}>{value}</span>
    </div>
  );
}

/** The meter's fill at rest: a sliver, not nothing (see ShotMeter). */
const FILL_REST = 0.015;

/** The shot meter: swings up and down while the shot is held; the gold band is where it drops in from here. */
function ShotMeter() {
  const fill = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const three = useRef<HTMLSpanElement>(null);
  // The fill's gradient and the band's glow are drawn from the start, barely
  // there (a sliver, a faint halo): the browser's first drawing of each costs a
  // moment, and it's better spent as the game opens than in the middle of a shot.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const lo = Math.max(0, hoop.sweetLo);
      const hi = Math.min(1, hoop.sweetHi);
      if (fill.current) fill.current.style.transform = `scaleY(${Math.max(FILL_REST, hoop.power).toFixed(3)})`;
      if (band.current) {
        band.current.style.bottom = `${(lo * 100).toFixed(2)}%`;
        band.current.style.height = `${((hi - lo) * 100).toFixed(2)}%`;
        const inside = hoop.charging && hoop.power >= lo && hoop.power <= hi;
        band.current.style.boxShadow = `0 0 14px 3px rgba(246, 212, 138, ${inside ? 0.9 : 0.03})`;
      }
      if (box.current) box.current.style.opacity = hoop.charging ? "1" : "0.55";
      if (three.current) three.current.style.opacity = hoop.three ? "1" : "0";
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={box} className="pointer-events-none fixed right-[calc(1rem+env(safe-area-inset-right))] top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-2 transition-opacity" aria-hidden="true" data-testid="hoops-meter">
      <span ref={three} className="rounded-full bg-gold/90 px-1.5 text-[0.55rem] font-bold text-[#1a1430] transition-opacity">
        3PT
      </span>
      <span className="text-[0.55rem] uppercase tracking-[0.24em] text-cream/70">Shot</span>
      <div className="astra-glass relative h-40 w-4 overflow-hidden rounded-full sm:h-52">
        <div ref={fill} className="absolute inset-x-0 bottom-0 h-full origin-bottom rounded-full bg-gradient-to-t from-[#7fb6ff] via-[#c7d5ff] to-[#ff8a7a] opacity-80" style={{ transform: `scaleY(${FILL_REST})` }} />
        <div ref={band} className="absolute inset-x-0 rounded-sm border-y border-[#fff1c8] bg-[#f6d48a]/85 transition-shadow" />
      </div>
    </div>
  );
}

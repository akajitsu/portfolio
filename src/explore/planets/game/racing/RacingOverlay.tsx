"use client";

import { AnimatePresence } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/explore/lib/utils";
import { mixWalk, walkTouch } from "@/explore/planets/core/runtime";
import GameFrame from "@/explore/planets/game/GameFrame";
import { CallOut, HoldButton, HowTo, ResultCard, Stick } from "@/explore/planets/game/controls";
import { LAPS } from "@/explore/planets/game/racing/physics";
import { lapClock, pads, race, rescueCar, startRace, useRacing } from "@/explore/planets/game/racing/state";
import { useWorld } from "@/explore/store/world";

/** The speedometer's full sweep (km/h). */
const DIAL_TOP = 110;

/** Racing: the timing board, the speedometer, practice's Start, the pedals on touch, and the result. */
export default function RacingOverlay() {
  const phase = useRacing((s) => s.phase);
  const lap = useRacing((s) => s.lap);
  const laps = useRacing((s) => s.laps);
  const total = useRacing((s) => s.total);
  const best = useRacing((s) => s.best);
  const records = useRacing((s) => s.records);
  const call = useRacing((s) => s.call);
  const setActivity = useWorld((s) => s.setActivity);

  // Enter starts the race from practice.
  useEffect(() => {
    if (phase !== "grid") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "BUTTON" || t.tagName === "INPUT")) return;
      e.preventDefault();
      startRace();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  // Let go of the pedals if the overlay goes (the scene clears them too).
  useEffect(
    () => () => {
      pads.gas = pads.brake = pads.drift = false;
    },
    [],
  );

  const status = (
    <span data-testid="racing-status">
      {phase === "grid" ? "Practice · not timed" : phase === "countdown" ? "On the grid" : phase === "racing" ? `Lap ${lap} of ${LAPS}` : "Finished"}
    </span>
  );

  const fastest = laps.length ? Math.min(...laps) : null;

  return (
    <GameFrame title="Racing" status={status} onRestart={startRace}>
      {phase !== "grid" && <TimingBoard lap={lap} finishedTotal={total} lastLap={laps.length ? laps[laps.length - 1] : null} best={best.lap} phase={phase} />}

      <Speedometer />
      <CallOut text={call?.text ?? null} n={call?.n ?? 0} tone={call?.tone ?? "gold"} />

      {phase === "grid" && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--game-top,4.4rem)+0.9rem)] z-30 flex justify-center px-3">
          <div className="astra-glass pointer-events-auto flex max-w-md flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-cream">
            <p className="text-sm text-cream/85">Drive round as you like, then go for three timed laps.</p>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={startRace} className="astra-button !py-1.5 !text-xs" data-testid="racing-start">
              Start the race
              <kbd className="astra-kbd ml-1 h-5 min-w-5 text-[0.55rem] touch-ui:hidden">Enter</kbd>
            </button>
          </div>
        </div>
      )}

      {/* Touch: a stick to steer (forward and back for gas and brake too), the pedals, drift, and back on the track */}
      {phase !== "finished" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(2.4rem+env(safe-area-inset-bottom))] z-40 hidden items-end justify-between px-[calc(1.25rem+env(safe-area-inset-left))] touch-ui:flex">
          <Stick
            label="Steer"
            testId="racing-stick"
            onMove={(x, y) => {
              walkTouch.right = x;
              walkTouch.forward = y;
              walkTouch.sprint = false;
              mixWalk();
            }}
          />
          <div className="pointer-events-auto flex items-end gap-2.5">
            <div className="flex flex-col items-center gap-2.5">
              <button type="button" onClick={rescueCar} className="astra-glass grid h-11 w-11 place-items-center rounded-full text-[0.55rem] font-semibold uppercase tracking-[0.14em] text-cream/85" data-testid="racing-reset" aria-label="Back on the track">
                Reset
              </button>
              <HoldButton label="Drift (handbrake)" onStart={() => (pads.drift = true)} onEnd={() => (pads.drift = false)} className="h-14 w-14 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-cream" testId="racing-drift">
                Drift
              </HoldButton>
            </div>
            <HoldButton label="Brake (hold, and reverse from a stop)" onStart={() => (pads.brake = true)} onEnd={() => (pads.brake = false)} className="h-16 w-16 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-[#ffb08a]" testId="racing-brake">
              Brake
            </HoldButton>
            <HoldButton label="Accelerate (hold)" onStart={() => (pads.gas = true)} onEnd={() => (pads.gas = false)} className="h-20 w-20 text-xs font-semibold uppercase tracking-[0.16em] text-warm-yellow" testId="racing-gas">
              Gas
            </HoldButton>
          </div>
        </div>
      )}

      <HowTo
        stay
        keys={
          <>
            <kbd className="astra-kbd">W</kbd> / <kbd className="astra-kbd">↑</kbd> accelerate · <kbd className="astra-kbd">S</kbd> / <kbd className="astra-kbd">↓</kbd> brake, reverse · <kbd className="astra-kbd">A</kbd> <kbd className="astra-kbd">D</kbd> steer · <kbd className="astra-kbd">Space</kbd> drift · <kbd className="astra-kbd">R</kbd> back on track
          </>
        }
        touch={<>Brake before the bends</>}
      />

      <AnimatePresence>
        {phase === "finished" && total !== null && (
          <ResultCard
            testId="racing-result"
            eyebrow={records.race ? "Chequered flag · a new record" : "Chequered flag"}
            title={lapClock(total)}
            detail={
              <>
                <span className="mt-1 flex flex-wrap justify-center gap-x-3" data-testid="racing-laps">
                  {laps.map((t, i) => (
                    <span key={i} className={cn("tabular-nums", t === fastest && "font-semibold text-warm-yellow")}>
                      Lap {i + 1} {lapClock(t)}
                    </span>
                  ))}
                </span>
                {(best.race !== null || best.lap !== null) && (
                  <span className="mt-2 block">
                    Best on this device: {best.race !== null && <>race {lapClock(best.race)}</>}
                    {best.race !== null && best.lap !== null && " · "}
                    {best.lap !== null && <>lap {lapClock(best.lap)}</>}
                  </span>
                )}
              </>
            }
            onAgain={startRace}
            onLeave={() => setActivity(null)}
          />
        )}
      </AnimatePresence>
    </GameFrame>
  );
}

/** Lap, the lap's time and the race's (running; the last lap's and the total at the end), and the best lap: live off the race clock, no re-renders. */
function TimingBoard({ lap, finishedTotal, lastLap, best, phase }: { lap: number; finishedTotal: number | null; lastLap: number | null; best: number | null; phase: string }) {
  const lapTime = useRef<HTMLSpanElement>(null);
  const totalTime = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const running = phase === "racing";
      const t = finishedTotal ?? (running ? race.clock : 0);
      if (totalTime.current) totalTime.current.textContent = lapClock(t);
      if (lapTime.current) lapTime.current.textContent = lapClock(running ? race.clock - race.lapStart : phase === "finished" ? (lastLap ?? 0) : 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, finishedTotal, lastLap]);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--game-top,4.4rem)+0.75rem)] z-30 flex justify-center px-2">
      <div className="astra-glass flex items-stretch divide-x divide-white/10 rounded-xl text-center text-cream" data-testid="racing-board">
        <Cell label="Lap">
          <span data-testid="racing-lap">{phase === "finished" ? LAPS : lap}</span>/{LAPS}
        </Cell>
        <Cell label="Lap time">
          <span ref={lapTime} data-testid="racing-laptime">
            0:00.00
          </span>
        </Cell>
        <Cell label="Race">
          <span ref={totalTime} data-testid="racing-total">
            0:00.00
          </span>
        </Cell>
        <Cell label="Best lap">
          <span data-testid="racing-best">{best === null ? "—" : lapClock(best)}</span>
        </Cell>
      </div>
    </div>
  );
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-14 flex-col px-2.5 py-1 sm:min-w-20 sm:px-3">
      <span className="text-[0.55rem] uppercase tracking-[0.22em] text-cream/55">{label}</span>
      <span className="font-display text-sm font-extrabold tabular-nums sm:text-lg">{children}</span>
    </div>
  );
}

/** A dial: the arc fills with speed, the number in km/h ("R" reversing). */
function Speedometer() {
  const arc = useRef<SVGPathElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const LEN = Math.PI * 34;
  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const tick = () => {
      const kmh = Math.abs(race.speed) * 3.6;
      const rounded = Math.round(kmh);
      if (arc.current) arc.current.style.strokeDashoffset = String(LEN * (1 - Math.min(1, kmh / DIAL_TOP)));
      if (num.current && rounded !== shown) {
        shown = rounded;
        num.current.textContent = race.speed < -0.5 ? `R ${rounded}` : String(rounded);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [LEN]);
  return (
    <div className="pointer-events-none fixed bottom-[calc(2.6rem+env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 touch-ui:bottom-[calc(10rem+env(safe-area-inset-bottom))] touch-ui:left-auto touch-ui:right-[calc(1.25rem+env(safe-area-inset-right))] touch-ui:translate-x-0" data-testid="racing-speed" aria-hidden="true">
      <div className="astra-glass relative flex h-[4.6rem] w-32 flex-col items-center justify-end rounded-t-full rounded-b-2xl pb-1.5">
        <svg viewBox="0 0 80 44" className="absolute inset-x-2 top-1.5 h-auto w-[calc(100%-1rem)]">
          <path d="M 6 40 A 34 34 0 0 1 74 40" fill="none" stroke="rgba(246, 239, 221, 0.14)" strokeWidth="5" strokeLinecap="round" />
          <path ref={arc} d="M 6 40 A 34 34 0 0 1 74 40" fill="none" stroke="url(#racing-dial)" strokeWidth="5" strokeLinecap="round" strokeDasharray={LEN} strokeDashoffset={LEN} />
          <defs>
            <linearGradient id="racing-dial" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#7fb6ff" />
              <stop offset="0.6" stopColor="#f6d48a" />
              <stop offset="1" stopColor="#ff8a7a" />
            </linearGradient>
          </defs>
        </svg>
        <span ref={num} className="relative font-display text-2xl font-extrabold leading-none tabular-nums text-cream" data-testid="racing-kmh">
          0
        </span>
        <span className="relative text-[0.5rem] uppercase tracking-[0.3em] text-cream/55">km/h</span>
      </div>
    </div>
  );
}

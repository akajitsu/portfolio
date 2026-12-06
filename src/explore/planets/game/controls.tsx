"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { EASE } from "@/explore/lib/motion";
import { cn } from "@/explore/lib/utils";

// ─── On-screen controls the mini-games share ────────────────────────────────

/**
 * A button that acts for as long as it's held (finger or mouse), every
 * frame, with the time since the last frame. A key press on it (Enter or
 * Space) acts once. It never takes focus on press, so the keyboard keeps
 * steering the game.
 */
export function HoldButton({ onHold, onStart, onEnd, label, children, className, testId }: { onHold?: (dt: number) => void; onStart?: () => void; onEnd?: () => void; label: string; children: ReactNode; className?: string; testId?: string }) {
  const frame = useRef(0);
  const held = useRef(false);
  const stop = () => {
    if (!held.current) return;
    held.current = false;
    cancelAnimationFrame(frame.current);
    onEnd?.();
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      className={cn("astra-glass grid touch-none select-none place-items-center rounded-full text-cream transition-colors active:border-gold/70 active:text-warm-yellow", className)}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = true;
        onStart?.();
        let last = performance.now();
        const tick = (now: number) => {
          if (!held.current) return;
          onHold?.(Math.min(0.05, (now - last) / 1000));
          last = now;
          frame.current = requestAnimationFrame(tick);
        };
        frame.current = requestAnimationFrame(tick);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        e.stopPropagation();
        onStart?.();
        onHold?.(0.12);
        onEnd?.();
      }}
    >
      {children}
    </button>
  );
}

const STICK_REACH = 46;

/**
 * A thumb stick for touch screens: `onMove(x, y)` with each −1…1 (right and
 * up are +; `full` once pushed to the edge), and back to the centre on
 * release. For fingers only (hidden from screen readers; the keys do the same).
 */
export function Stick({ onMove, label, testId, className }: { onMove: (x: number, y: number, full: boolean) => void; label: string; testId?: string; className?: string }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const place = (dx: number, dy: number, animate: boolean) => {
    if (!knob.current) return;
    knob.current.style.transition = animate ? "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    knob.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  };
  const steer = (x: number, y: number) => {
    if (!base.current) return;
    const r = base.current.getBoundingClientRect();
    let dx = x - (r.left + r.width / 2);
    let dy = y - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > STICK_REACH) {
      dx *= STICK_REACH / len;
      dy *= STICK_REACH / len;
    }
    place(dx, dy, false);
    moveRef.current(dx / STICK_REACH, -dy / STICK_REACH, len > STICK_REACH * 0.95);
  };
  const end = () => {
    pointer.current = null;
    place(0, 0, true);
    moveRef.current(0, 0, false);
  };
  // Let go if the game ends under the thumb.
  useEffect(() => () => moveRef.current(0, 0, false), []);
  return (
    <div
      ref={base}
      aria-hidden="true"
      className={cn("pointer-events-auto relative h-32 w-32 touch-none select-none [-webkit-touch-callout:none]", className)}
      onPointerDown={(e) => {
        if (pointer.current !== null) return;
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        steer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => e.pointerId === pointer.current && steer(e.clientX, e.clientY)}
      onPointerUp={(e) => e.pointerId === pointer.current && end()}
      onPointerCancel={(e) => e.pointerId === pointer.current && end()}
      onLostPointerCapture={(e) => e.pointerId === pointer.current && end()}
      data-testid={testId}
    >
      <svg viewBox="-70 -70 140 140" className="absolute inset-0 h-full w-full">
        <circle r="66" fill="rgba(7, 12, 29, 0.36)" stroke="rgba(226, 184, 102, 0.38)" strokeWidth="1" />
        <circle r="46" fill="none" stroke="rgba(226, 184, 102, 0.16)" strokeWidth="1" strokeDasharray="2 5" />
      </svg>
      <div ref={knob} className="astra-glass absolute left-1/2 top-1/2 -ml-7 -mt-7 h-14 w-14 rounded-full" />
      <span className="absolute inset-x-0 -bottom-5 text-center text-[0.55rem] uppercase tracking-[0.3em] text-cream/45">{label}</span>
    </div>
  );
}

/** A big centred call-out ("Strike!", "Swish!", "Lap 2"), shown briefly each time `n` changes. */
export function CallOut({ text, n, tone = "gold" }: { text: string | null; n: number; tone?: "gold" | "cool" | "warm" }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[34%] z-40 flex justify-center">
      <AnimatePresence mode="popLayout">
        {text && (
          <motion.p
            key={n}
            className={cn(
              "font-display text-4xl font-extrabold tracking-tight drop-shadow-[0_4px_18px_rgba(10,8,30,0.55)] sm:text-6xl",
              tone === "gold" && "text-warm-yellow",
              tone === "cool" && "text-[#bfe6ff]",
              tone === "warm" && "text-[#ffb08a]",
            )}
            initial={{ opacity: 0, scale: 0.7, y: 10 }}
            animate={{ opacity: [0, 1, 1, 0], scale: [0.7, 1.08, 1, 0.98], y: [10, 0, 0, -8], transition: { duration: 1.9, times: [0, 0.15, 0.75, 1], ease: EASE } }}
            exit={{ opacity: 0 }}
          >
            {text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The end of a game: the result, the best, play again or leave. */
export function ResultCard({ eyebrow, title, detail, onAgain, onLeave, testId }: { eyebrow: string; title: string; detail?: ReactNode; onAgain: () => void; onLeave: () => void; testId?: string }) {
  return (
    <motion.div
      className="pointer-events-none fixed inset-x-0 top-1/2 z-40 flex -translate-y-1/2 justify-center px-4"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: 0.5, delay: 0.4, ease: EASE } }}
      exit={{ opacity: 0 }}
    >
      <div className="astra-glass pointer-events-auto w-full max-w-sm rounded-2xl p-6 text-center text-cream" role="alertdialog" aria-labelledby={`${testId ?? "game"}-title`} data-testid={testId}>
        <p className="text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">{eyebrow}</p>
        <p id={`${testId ?? "game"}-title`} className="mt-2 font-display text-2xl font-extrabold">
          {title}
        </p>
        {detail && <div className="mt-1 text-sm text-cream/70">{detail}</div>}
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" onClick={onAgain} className="astra-button !text-xs" autoFocus>
            Play again
          </button>
          <button type="button" onClick={onLeave} className="astra-button astra-button--quiet !text-xs">
            Leave
          </button>
        </div>
      </div>
    </motion.div>
  );
}

/** A small "how to play" line that fades after a while (or stays, if `stay`). */
export function HowTo({ keys, touch, stay = false }: { keys: ReactNode; touch: ReactNode; stay?: boolean }) {
  return (
    <motion.p
      className="pointer-events-none fixed inset-x-0 bottom-[calc(0.9rem+env(safe-area-inset-bottom))] z-30 px-4 text-center text-xs tracking-[0.04em] text-cream/75"
      initial={{ opacity: 0 }}
      animate={{ opacity: stay ? 1 : [0, 1, 1, 0], transition: stay ? { delay: 0.6 } : { duration: 12, times: [0, 0.05, 0.85, 1] } }}
    >
      <span className="touch-ui:hidden">{keys}</span>
      <span className="hidden touch-ui:inline">{touch}</span>
    </motion.p>
  );
}

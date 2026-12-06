"use client";

import { ArrowUp, LogOut, Pause } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { planets } from "@/explore/data/planets";
import { useTouchUI } from "@/explore/hooks/useTouchUI";
import { EASE } from "@/explore/lib/motion";
import { planetVeil } from "@/explore/lib/planetVeil";
import { cn } from "@/explore/lib/utils";
import { interact, mixWalk, walkInput, walkTouch } from "@/explore/planets/core/runtime";
import { selectWalking, useWorld } from "@/explore/store/world";

/**
 * The warm light that closes in while landing or taking off, with the
 * planet's name. Its opacity is set every frame by PlanetTransition.
 */
export function PlanetVeil() {
  const root = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLParagraphElement>(null);
  const tagline = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    planetVeil.attach({ root: root.current, name: name.current, tagline: tagline.current });
    return () => planetVeil.detach();
  }, []);
  return (
    <div
      ref={root}
      aria-hidden="true"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center"
      style={{
        opacity: 0,
        visibility: "hidden",
        background: "radial-gradient(ellipse at 50% 55%, #fff1d2 0%, #f6c98a 38%, #d98a5c 72%, #8a4a5c 100%)",
      }}
    >
      <p ref={name} className="font-display text-4xl font-extrabold tracking-tight text-[#4a2a3a] sm:text-5xl" />
      <p ref={tagline} className="mt-2 text-sm uppercase tracking-[0.3em] text-[#6b3e48]/80" />
    </div>
  );
}

/**
 * On a planet: the few controls over the view — which planet, pause, leave —
 * the prompt for what the explorer is next to, a short controls hint, and on
 * touch screens a walking stick with jump and interact buttons.
 */
export default function PlanetHUD() {
  const surface = useWorld((s) => s.surface);
  const walking = useWorld(selectWalking);
  const prompt = useWorld((s) => s.planetPrompt);
  const setPaused = useWorld((s) => s.setPaused);
  const leavePlanet = useWorld((s) => s.leavePlanet);
  const touch = useTouchUI();
  const show = !!surface && walking;
  const planet = surface ? planets[surface.planet] : null;

  // A controls hint for the first moments on a planet.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!show) return;
    setHint(true);
    const t = setTimeout(() => setHint(false), 7000);
    return () => clearTimeout(t);
  }, [show, surface?.planet]);

  return (
    <AnimatePresence>
      {show && planet && (
        <motion.div key="planet-hud" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.6, delay: 0.4, ease: EASE } }} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
          {/* Where you are, and the way back to space */}
          <div className="pointer-events-none fixed left-[calc(1rem+env(safe-area-inset-left))] top-[calc(4.25rem+env(safe-area-inset-top))] z-20 sm:left-6 sm:top-[4.75rem]">
            <p className="astra-eyebrow">On the surface</p>
            <p className="mt-1 font-display text-lg font-extrabold text-cream">{planet.name}</p>
          </div>
          <div className="fixed right-[calc(1rem+env(safe-area-inset-right))] top-[calc(1rem+env(safe-area-inset-top))] z-20 flex items-center gap-2 sm:right-6 sm:top-6">
            <button type="button" onClick={() => leavePlanet()} className="astra-glass flex items-center gap-2 rounded-full py-2 pl-3 pr-3.5 text-[0.62rem] uppercase tracking-[0.22em] text-cream/85 transition-colors hover:text-cream">
              <LogOut aria-hidden="true" className="h-4 w-4 text-gold" />
              Leave planet
            </button>
            <button type="button" data-focus-return="pause" onClick={() => setPaused(true)} className="astra-glass grid h-10 w-10 place-items-center rounded-full text-cream/85 transition-colors hover:text-cream">
              <Pause aria-hidden="true" className="h-4 w-4 text-gold" />
              <span className="sr-only">Pause and settings (Escape)</span>
            </button>
          </div>

          {/* What the explorer is next to */}
          <div className={cn("pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4", touch ? "bottom-[calc(10rem+env(safe-area-inset-bottom))]" : "bottom-20")}>
            <AnimatePresence mode="wait">
              {prompt && (
                <motion.button
                  key={prompt.id}
                  type="button"
                  onClick={() => interact()}
                  className="astra-glass pointer-events-auto flex max-w-md items-center gap-3 rounded-full py-2 pl-2 pr-5 text-left"
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: EASE } }}
                  exit={{ opacity: 0, y: 6, transition: { duration: 0.18 } }}
                >
                  <span className={cn("astra-kbd", touch && "hidden")} aria-hidden="true">
                    E
                  </span>
                  <span className={cn("h-7 items-center rounded-full bg-gold/15 px-2.5 text-[0.6rem] uppercase tracking-[0.2em] text-warm-yellow", touch ? "inline-flex" : "hidden")} aria-hidden="true">
                    Tap
                  </span>
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="text-[0.6rem] font-semibold uppercase tracking-[0.24em] text-gold/90">{prompt.verb}</span>
                    <span className="truncate text-base font-semibold text-cream">{prompt.label}</span>
                    {prompt.description && <span className="truncate text-xs text-cream/60">{prompt.description}</span>}
                  </span>
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* How to move, for the first moments */}
          <AnimatePresence>
            {hint && !touch && (
              <motion.p
                className="pointer-events-none fixed inset-x-0 bottom-6 z-20 text-center text-xs tracking-[0.08em] text-cream/70"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { delay: 0.8 } }}
                exit={{ opacity: 0, transition: { duration: 0.6 } }}
              >
                <kbd className="astra-kbd">W</kbd> <kbd className="astra-kbd">A</kbd> <kbd className="astra-kbd">S</kbd> <kbd className="astra-kbd">D</kbd> walk · drag to look · <kbd className="astra-kbd">Shift</kbd> run ·{" "}
                <kbd className="astra-kbd">Space</kbd> jump · <kbd className="astra-kbd">E</kbd> interact
              </motion.p>
            )}
          </AnimatePresence>

          {touch && <TouchWalk />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const REACH = 52;

/** Touch: a walking stick (push it all the way to run), a jump button and an interact button. */
function TouchWalk() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const prompt = useWorld((s) => s.planetPrompt);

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
    if (len > REACH) {
      dx *= REACH / len;
      dy *= REACH / len;
    }
    place(dx, dy, false);
    walkTouch.forward = -dy / REACH;
    walkTouch.right = dx / REACH;
    walkTouch.sprint = len > REACH * 0.95;
    mixWalk();
  };
  const end = () => {
    pointer.current = null;
    setActive(false);
    place(0, 0, true);
    walkTouch.forward = walkTouch.right = 0;
    walkTouch.sprint = false;
    mixWalk();
  };
  useEffect(() => end, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex select-none items-end justify-between pb-[calc(1.5rem+env(safe-area-inset-bottom))] pl-[calc(1.25rem+env(safe-area-inset-left))] pr-[calc(1.25rem+env(safe-area-inset-right))]">
      <div
        ref={base}
        className="pointer-events-auto relative h-34 w-34 touch-none"
        onPointerDown={(e) => {
          if (pointer.current !== null) return;
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          setActive(true);
          steer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => e.pointerId === pointer.current && steer(e.clientX, e.clientY)}
        onPointerUp={(e) => e.pointerId === pointer.current && end()}
        onPointerCancel={(e) => e.pointerId === pointer.current && end()}
        onLostPointerCapture={(e) => e.pointerId === pointer.current && end()}
        data-testid="walk-stick"
      >
        <svg viewBox="-70 -70 140 140" className={cn("absolute inset-0 h-full w-full transition-opacity duration-300", active ? "opacity-100" : "opacity-80")}>
          <circle r="66" fill="rgba(7, 12, 29, 0.36)" stroke="rgba(226, 184, 102, 0.38)" strokeWidth="1" />
          <circle r="46" fill="none" stroke="rgba(226, 184, 102, 0.16)" strokeWidth="1" strokeDasharray="2 5" />
        </svg>
        <div ref={knob} className={cn("astra-glass absolute left-1/2 top-1/2 -ml-7 -mt-7 grid h-14 w-14 place-items-center rounded-full", active && "border-gold/70")}>
          <RayStarGlyph rays={4} className="h-6 w-6 text-gold/80" />
        </div>
        <span className="absolute inset-x-0 -bottom-5 text-center text-[0.55rem] uppercase tracking-[0.3em] text-cream/45">Walk</span>
      </div>
      <div className="pointer-events-auto flex items-end gap-3">
        {prompt && (
          <button type="button" onClick={() => interact()} className="astra-glass grid h-14 w-14 place-items-center rounded-full text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-warm-yellow" data-testid="interact-button">
            {prompt.verb}
          </button>
        )}
        <button
          type="button"
          onPointerDown={() => {
            walkInput.jump = true;
          }}
          className="astra-glass grid h-16 w-16 place-items-center rounded-full text-cream"
          data-testid="jump-button"
        >
          <ArrowUp aria-hidden="true" className="h-6 w-6 text-gold" />
          <span className="sr-only">Jump</span>
        </button>
      </div>
    </div>
  );
}

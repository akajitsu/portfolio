"use client";

import { ArrowUp, LogOut, Pause } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { planets } from "@/explore/data/planets";
import { useTouchUI } from "@/explore/hooks/useTouchUI";
import { EASE } from "@/explore/lib/motion";
import { cutsceneControls } from "@/explore/lib/cine";
import { planetVeil } from "@/explore/lib/planetVeil";
import { cn } from "@/explore/lib/utils";
import { explorer, interact, mixWalk, walkInput, walkTouch } from "@/explore/planets/core/runtime";
import { selectWalking, useWorld } from "@/explore/store/world";

/** The puffs streaming past in the clouds: how many, and each one's own size and place in the stream. */
const PUFFS = Array.from({ length: 22 }, (_, i) => ({ phase: (i * 0.618034) % 1, size: 0.75 + ((i * 7) % 5) * 0.12, seed: i * 12.9898 + 1 }));
const fract = (x: number) => x - Math.floor(x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Flying through the clouds, landing on a planet or leaving it: a cloud wash
 * thickening (or thinning) with puffs streaming out past the view, tinted
 * the planet's own colours — and round the cutscene a letterbox, the
 * planet's name and a Skip button. PlanetTransition and the surface
 * Cutscene set it every frame (src/explore/lib/planetVeil.ts).
 */
export function PlanetVeil() {
  const root = useRef<HTMLDivElement>(null);
  const wash = useRef<HTMLDivElement>(null);
  const puffs = useRef<(HTMLDivElement | null)[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLParagraphElement>(null);
  const tagline = useRef<HTMLParagraphElement>(null);
  const skip = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    planetVeil.attach({
      root: root.current,
      wash: wash.current,
      puffs: puffs.current.filter((p): p is HTMLDivElement => !!p),
      top: top.current,
      bottom: bottom.current,
      caption: caption.current,
      name: name.current,
      tagline: tagline.current,
      skip: skip.current,
    });
    // The stream of puffs runs only while the clouds (or the letterbox) are up.
    let raf = 0;
    let t = 0;
    let last = 0;
    const cycles = PUFFS.map(() => -1);
    const angles = PUFFS.map(() => 0);
    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      t += dt * 0.5 * planetVeil.speed;
      const v = planetVeil.value;
      const dens = planetVeil.plain ? 0 : smoothstep(0.02, 0.4, v);
      const vmax = Math.max(window.innerWidth, window.innerHeight);
      PUFFS.forEach((p, i) => {
        const el = puffs.current[i];
        if (!el) return;
        const life = t + p.phase;
        const cycle = Math.floor(life);
        if (cycle !== cycles[i]) {
          cycles[i] = cycle;
          angles[i] = fract(Math.sin(p.seed + cycle * 78.233) * 43758.5453) * Math.PI * 2;
        }
        const l = life - cycle;
        // Out from the middle of the view, speeding up and swelling as they pass (as if flown through).
        const d = (0.03 + Math.pow(l, 1.7) * 0.95) * vmax;
        const x = Math.cos(angles[i]) * d;
        const y = Math.sin(angles[i]) * d * 0.8;
        const sc = (0.16 + Math.pow(l, 1.4) * 1.9) * p.size;
        const o = dens * smoothstep(0, 0.16, l) * (1 - smoothstep(0.6, 1, l));
        // Drawn out along the way it streams (more so as it rushes past), like a wisp flown through.
        const stretch = 1.25 + l * 0.7;
        const turn = (Math.atan2(y, x) * 180) / Math.PI;
        el.style.opacity = o.toFixed(3);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(1)}deg) scale(${(sc * stretch).toFixed(3)}, ${(sc / Math.sqrt(stretch)).toFixed(3)})`;
      });
      if (v > 0.002 || planetVeil.cinemaValue > 0.002) raf = requestAnimationFrame(tick);
      else {
        raf = 0;
        last = 0;
      }
    };
    const start = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const off = planetVeil.onShow(start);
    if (planetVeil.value > 0.002 || planetVeil.cinemaValue > 0.002) start();
    return () => {
      off();
      cancelAnimationFrame(raf);
      planetVeil.detach();
    };
  }, []);

  return (
    <div ref={root} className="fixed inset-0 z-[60] overflow-hidden" style={{ visibility: "hidden", pointerEvents: "none" }}>
      <div ref={wash} aria-hidden="true" className="absolute inset-0" style={{ opacity: 0 }} />
      <div aria-hidden="true" className="absolute left-1/2 top-1/2">
        {PUFFS.map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              puffs.current[i] = el;
            }}
            className="absolute -left-[30vmax] -top-[30vmax] h-[60vmax] w-[60vmax] rounded-full will-change-transform"
            style={{ opacity: 0 }}
          />
        ))}
      </div>
      {/* The letterbox */}
      <div ref={top} aria-hidden="true" className="absolute inset-x-0 top-0 h-[9vh] max-h-24 bg-[#05060c]" style={{ transform: "translateY(-100%)" }} />
      <div ref={bottom} className="absolute inset-x-0 bottom-0 flex h-[9vh] max-h-24 items-center justify-end bg-[#05060c] px-5 pb-[env(safe-area-inset-bottom)] sm:px-8" style={{ transform: "translateY(100%)" }}>
        <button
          ref={skip}
          type="button"
          tabIndex={-1}
          onClick={() => cutsceneControls.request()}
          className="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs uppercase tracking-[0.22em] text-cream/75 transition-colors hover:text-cream focus-visible:text-cream"
          style={{ opacity: 0, pointerEvents: "none" }}
          data-testid="cutscene-skip"
        >
          Skip
          <kbd className="astra-kbd hidden sm:inline-block">Esc</kbd>
        </button>
      </div>
      {/* The planet's name, over the scene */}
      <div ref={caption} className="absolute inset-x-0 bottom-[calc(min(9vh,6rem)+1.75rem)] text-center" style={{ opacity: 0 }}>
        <p ref={name} className="font-display text-3xl font-extrabold tracking-tight text-[#fff6e8] drop-shadow-[0_2px_14px_rgba(40,20,30,0.55)] sm:text-5xl" />
        <p ref={tagline} className="mt-2 text-xs uppercase tracking-[0.3em] text-[#fff1dc]/85 drop-shadow-[0_1px_8px_rgba(40,20,30,0.6)] sm:text-sm" />
      </div>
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
                <kbd className="astra-kbd">Space</kbd> jump, again to fly (hold to rise) · <kbd className="astra-kbd">E</kbd> interact
              </motion.p>
            )}
          </AnimatePresence>

          <CapeLight touch={touch} />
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
        {/* Tap: jump (in the air, a wingbeat). Hold: in the air, rise on the cape. */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            walkInput.jump = true;
            walkTouch.lift = true;
            mixWalk();
          }}
          onPointerUp={() => {
            walkTouch.lift = false;
            mixWalk();
          }}
          onPointerCancel={() => {
            walkTouch.lift = false;
            mixWalk();
          }}
          className="astra-glass grid h-16 w-16 touch-none place-items-center rounded-full text-cream"
          data-testid="jump-button"
        >
          <ArrowUp aria-hidden="true" className="h-6 w-6 text-gold" />
          <span className="sr-only">Jump, or fly in the air (hold to rise)</span>
        </button>
      </div>
    </div>
  );
}

/**
 * The cape's light while flying: five wedges in an arc, spent rising and
 * filled again on the ground. Shown only in the air (or while refilling);
 * written straight to the elements each frame.
 */
function CapeLight({ touch }: { touch: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const wedges = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const e = explorer;
      const show = e.flying || e.energy < 0.999 ? 1 : 0;
      if (root.current && show !== shown) {
        shown = show;
        root.current.style.opacity = String(show);
      }
      wedges.current.forEach((w, i) => {
        if (!w) return;
        const fill = Math.max(0, Math.min(1, e.energy * 5 - i));
        w.style.opacity = String(0.22 + 0.78 * fill);
        w.style.transform = `rotate(${(i - 2) * 16}deg) translateY(-1.6rem) scale(${0.7 + 0.3 * fill})`;
      });
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div
      ref={root}
      aria-hidden="true"
      data-testid="cape-light"
      className={cn("pointer-events-none fixed inset-x-0 z-20 flex justify-center transition-opacity duration-500", touch ? "bottom-[calc(13rem+env(safe-area-inset-bottom))]" : "bottom-16")}
      style={{ opacity: 0 }}
    >
      <div className="relative h-8 w-8">
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            ref={(el) => {
              wedges.current[i] = el;
            }}
            className="absolute left-1/2 top-full -ml-[0.3rem] h-3 w-[0.6rem] origin-[50%_2.2rem] rounded-[50%_50%_40%_40%] bg-gradient-to-b from-[#fff6d6] to-[#7fb6ff] shadow-[0_0_10px_rgba(160,200,255,0.8)]"
          />
        ))}
      </div>
    </div>
  );
}

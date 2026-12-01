"use client";

import { ChevronsUp } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { useTouchUI } from "@/explore/hooks/useTouchUI";
import { EASE } from "@/explore/lib/motion";
import { mixInput, touchInput } from "@/explore/lib/ship";
import { cn } from "@/explore/lib/utils";
import { selectPiloting, useWorld } from "@/explore/store/world";

/** How far the knob travels from the centre (px). */
const REACH = 46;
/** Ignore tiny wobbles near the centre. */
const DEAD_ZONE = 0.14;

const stillPiloting = () => selectPiloting(useWorld.getState());

function release() {
  touchInput.throttle = 0;
  touchInput.turn = 0;
  touchInput.boost = false;
  mixInput();
}

/** −1…1 with a dead zone, rescaled so just past the dead zone is just above zero. */
function shape(v: number, curve = 1) {
  const a = Math.abs(v);
  if (a < DEAD_ZONE) return 0;
  return Math.sign(v) * Math.pow(Math.min(1, (a - DEAD_ZONE) / (1 - DEAD_ZONE)), curve);
}

/**
 * Touch flight controls, shown on phones and tablets (and on any device once
 * it's touched) while flying freely:
 *  • a stick on the left — push up to fly forward (further = faster), down to
 *    brake and reverse, left and right to turn;
 *  • Boost on the right — hold it, for as long as you like.
 * The interaction prompt moves just above Boost, under the right thumb (see
 * InteractionPrompt), and the map and pause buttons sit in the top-right
 * corner. Both controls take multi-touch: steer and boost at the same time.
 *
 * They write to `touchInput`, mixed with the keyboard into `pilotInput`, so
 * the flight model is the same for every input. Hidden (and released) the
 * moment a panel, the map, the autopilot or the pause menu takes over.
 */
export default function MobileControls() {
  const touch = useTouchUI();
  const piloting = useWorld(selectPiloting);
  const show = touch && piloting;

  useEffect(() => {
    if (!show) release();
  }, [show]);
  useEffect(() => release, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="touch-controls"
          // Screen readers and keyboards have the map and the keys;
          // these are for fingers only.
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex select-none items-end justify-between pb-[calc(1.5rem+env(safe-area-inset-bottom))] pl-[calc(1.25rem+env(safe-area-inset-left))] pr-[calc(1.25rem+env(safe-area-inset-right))]"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.6, delay: 0.3, ease: EASE } }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          data-testid="touch-controls"
        >
          <Joystick />
          <BoostButton />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [active, setActive] = useState(false);

  const place = (dx: number, dy: number, animate: boolean) => {
    if (!knob.current) return;
    knob.current.style.transition = animate ? "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    knob.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  };

  const steer = (clientX: number, clientY: number) => {
    if (!base.current) return;
    if (!stillPiloting()) return end();
    const r = base.current.getBoundingClientRect();
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > REACH) {
      dx *= REACH / len;
      dy *= REACH / len;
    }
    place(dx, dy, false);
    // Up is forward; left turns left (positive turn). Turning is a little
    // gentler near the centre for fine corrections.
    touchInput.throttle = -shape(dy / REACH);
    touchInput.turn = -shape(dx / REACH, 1.3);
    mixInput();
  };

  const end = () => {
    pointer.current = null;
    setActive(false);
    place(0, 0, true);
    touchInput.throttle = 0;
    touchInput.turn = 0;
    mixInput();
  };

  return (
    <div
      ref={base}
      className="pointer-events-auto relative h-34 w-34 touch-none [-webkit-touch-callout:none]"
      onPointerDown={(e) => {
        if (pointer.current !== null) return;
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        steer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === pointer.current) steer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerId === pointer.current) end();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === pointer.current) end();
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId === pointer.current) end();
      }}
      data-testid="joystick"
    >
      {/* The rim: a small star-chart compass, north (forward) marked in gold. */}
      <svg viewBox="-70 -70 140 140" className={cn("absolute inset-0 h-full w-full transition-opacity duration-300", active ? "opacity-100" : "opacity-80")}>
        <circle r="66" fill="rgba(7, 12, 29, 0.42)" stroke="rgba(226, 184, 102, 0.38)" strokeWidth="1" />
        <circle r="46" fill="none" stroke="rgba(226, 184, 102, 0.16)" strokeWidth="1" strokeDasharray="2 5" />
        {Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const long = i % 4 === 0;
          const r0 = long ? 56 : 60;
          return (
            <line
              key={i}
              x1={Math.sin(a) * r0}
              y1={-Math.cos(a) * r0}
              x2={Math.sin(a) * 65}
              y2={-Math.cos(a) * 65}
              stroke={i === 0 ? "#f6d48a" : "rgba(243, 227, 189, 0.35)"}
              strokeWidth={long ? 1.4 : 0.8}
            />
          );
        })}
        <path d="M -5 -50 L 0 -57 L 5 -50" fill="none" stroke="#f6d48a" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div
        ref={knob}
        className={cn(
          "astra-glass absolute left-1/2 top-1/2 -ml-7 -mt-7 grid h-14 w-14 place-items-center rounded-full transition-[border-color,box-shadow] duration-300",
          active && "border-gold/70 shadow-[0_0_24px_rgba(226,184,102,0.35)]",
        )}
      >
        <RayStarGlyph rays={4} className={cn("h-6 w-6 transition-colors", active ? "text-warm-yellow" : "text-gold/80")} />
      </div>
      <span className="absolute inset-x-0 -bottom-5 text-center text-[0.55rem] uppercase tracking-[0.3em] text-cream/45">Fly</span>
    </div>
  );
}

/** Hold to boost, for as long as you like (no reserve to watch: the ring just lights up while held). */
function BoostButton() {
  const pointer = useRef<number | null>(null);
  const [held, setHeld] = useState(false);

  const press = (on: boolean) => {
    setHeld(on);
    touchInput.boost = on && stillPiloting();
    mixInput();
  };

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={cn(
          "pointer-events-auto relative grid h-20 w-20 touch-none place-items-center rounded-full transition-transform duration-150 [-webkit-touch-callout:none]",
          held && "scale-95",
        )}
        onPointerDown={(e) => {
          if (pointer.current !== null) return;
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          press(true);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== pointer.current) return;
          pointer.current = null;
          press(false);
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== pointer.current) return;
          pointer.current = null;
          press(false);
        }}
        onLostPointerCapture={(e) => {
          if (e.pointerId !== pointer.current) return;
          pointer.current = null;
          press(false);
        }}
        data-testid="boost"
      >
        <svg viewBox="-40 -40 80 80" className="absolute inset-0 h-full w-full">
          <circle r="38" fill={held ? "rgba(226, 184, 102, 0.2)" : "rgba(7, 12, 29, 0.5)"} stroke="rgba(226, 184, 102, 0.25)" strokeWidth="1" />
          <circle
            r="36"
            fill="none"
            stroke="#f6d48a"
            strokeWidth={held ? 2.5 : 1.5}
            className={cn("transition-[opacity,stroke-width] duration-200", held ? "opacity-100" : "opacity-60")}
          />
        </svg>
        <ChevronsUp aria-hidden="true" className={cn("relative h-7 w-7 transition-colors", held ? "text-warm-yellow" : "text-gold")} />
      </div>
      <span className="text-[0.55rem] uppercase tracking-[0.3em] text-cream/45">Boost</span>
    </div>
  );
}

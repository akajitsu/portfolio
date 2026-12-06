"use client";

import { AnimatePresence, motion } from "motion/react";
import { worldById } from "@/explore/data/worlds";
import { interactionVerb } from "@/explore/lib/interactables";
import { EASE } from "@/explore/lib/motion";
import { targetKey, useWorld } from "@/explore/store/world";


/**
 * "E · Explore The Planet of Projects" — appears whenever the ship is close
 * enough to something. It's a real button too, so mouse and touch users can
 * simply click or tap it. With the touch controls it's the dedicated
 * interaction button: it sits just above Boost, under the right thumb.
 */
export default function InteractionPrompt() {
  const target = useWorld((s) => s.target);
  const nearWorld = useWorld((s) => s.nearWorld);
  const free = useWorld((s) => s.phase === "exploring" && s.panel === null && s.travel === null && !s.mapOpen && !s.paused && !s.orbit && !s.surface);
  const enterPlanet = useWorld((s) => s.enterPlanet);
  const openPanel = useWorld((s) => s.openPanel);
  const setOrbit = useWorld((s) => s.setOrbit);
  // A destination or item in reach comes first; otherwise a world close enough to orbit.
  const world = !target && nearWorld ? worldById[nearWorld] : undefined;
  const show = free && (!!target || !!world);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4 sm:bottom-20 touch-ui:bottom-[calc(8.75rem+env(safe-area-inset-bottom))] touch-ui:justify-end touch-ui:pr-[calc(1rem+env(safe-area-inset-right))] touch-ui:sm:bottom-[calc(8.75rem+env(safe-area-inset-bottom))]">
      <AnimatePresence mode="wait">
        {show && (target || world) && (
          <motion.button
            key={target ? targetKey(target) : `world:${world!.id}`}
            data-label-avoid
            type="button"
            onClick={() => (target ? openPanel({ destination: target.destination, item: target.item }) : world!.enter ? enterPlanet(world!.enter) : setOrbit(world!.id))}
            className="astra-glass pointer-events-auto flex min-w-0 items-center gap-3 rounded-full py-2 pl-2 pr-5 text-left touch-ui:max-w-[calc(100vw-11.5rem)] touch-ui:gap-2 touch-ui:pr-4"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: EASE } }}
            exit={{ opacity: 0, y: 6, scale: 0.98, transition: { duration: 0.2 } }}
          >
            <span className="astra-kbd touch-ui:hidden" aria-hidden="true">
              E
            </span>
            <span className="hidden h-7 items-center rounded-full bg-gold/15 px-2.5 text-[0.6rem] uppercase tracking-[0.2em] text-warm-yellow touch-ui:inline-flex" aria-hidden="true">
              Tap
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-[0.6rem] font-semibold uppercase tracking-[0.24em] text-gold/90">{target ? interactionVerb(target.destination, target.item) : world!.enter ? "Land on" : "Orbit"}</span>
              <span className="truncate text-base font-semibold text-cream touch-ui:text-sm">{target ? target.label : world!.name}</span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

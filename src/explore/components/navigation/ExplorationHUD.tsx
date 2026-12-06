"use client";

import { Map as MapIcon, Pause } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import SoundControl from "@/explore/components/interface/SoundControl";
import { destinationById } from "@/explore/data/destinations";
import { regionOf } from "@/explore/data/regions";
import { jumpControls } from "@/explore/lib/director";
import { EASE } from "@/explore/lib/motion";
import { useWorld } from "@/explore/store/world";

/**
 * The few controls kept over the universe while exploring: sound, the map
 * and pause (settings). No meters (boost is unlimited) and nothing that names
 * where to go next: the destinations' own labels do that, and the map shows
 * the rest. Bottom-right normally; with the touch layout it moves to the
 * top-right corner (the thumbs need the bottom), and sound lives in the
 * pause menu.
 */
export default function ExplorationHUD() {
  const show = useWorld((s) => s.phase === "exploring" && s.panel === null && !s.mapOpen && !s.paused && !s.orbit && !s.surface);
  const setMapOpen = useWorld((s) => s.setMapOpen);
  const setPaused = useWorld((s) => s.setPaused);
  const travelling = useWorld((s) => s.travel !== null);

  return (
    <>
      <AnimatePresence>
        {show && (
          <motion.div
            data-label-avoid
            className="fixed bottom-5 right-5 z-20 flex items-center gap-3 sm:bottom-6 sm:right-6 touch-ui:bottom-auto touch-ui:right-[calc(0.75rem+env(safe-area-inset-right))] touch-ui:top-[calc(1rem+env(safe-area-inset-top))] touch-ui:gap-1.5 touch-ui:sm:bottom-auto touch-ui:sm:right-[calc(1.25rem+env(safe-area-inset-right))] touch-ui:sm:top-[calc(1.25rem+env(safe-area-inset-top))]"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.8, delay: 0.6, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
          >
            <div className="touch-ui:hidden">
              <SoundControl />
            </div>
            <button
              type="button"
              data-focus-return="map"
              onClick={() => setMapOpen(true)}
              className="astra-glass flex items-center gap-2 rounded-full py-2 pl-3 pr-3.5 text-[0.62rem] uppercase tracking-[0.25em] text-cream/80 transition-colors hover:text-cream touch-ui:grid touch-ui:h-11 touch-ui:w-11 touch-ui:place-items-center touch-ui:p-0"
            >
              <MapIcon aria-hidden="true" className="h-4 w-4 text-gold" />
              <span className="touch-ui:sr-only">Map</span>
              <kbd className="astra-kbd h-5 min-w-5 text-[0.6rem] touch-ui:hidden">M</kbd>
            </button>
            {!travelling && (
              <button
                type="button"
                data-focus-return="pause"
                onClick={() => setPaused(true)}
                className="astra-glass flex items-center gap-2 rounded-full py-2 pl-3 pr-2.5 text-cream/80 transition-colors hover:text-cream touch-ui:grid touch-ui:h-11 touch-ui:w-11 touch-ui:place-items-center touch-ui:p-0"
              >
                <Pause aria-hidden="true" className="h-4 w-4 text-gold" />
                {/* Named "Pause and settings Esc" with a keyboard, as the Map button is "Map M": the visible key is part of the name. */}
                <span className="sr-only">Pause and settings</span>
                <kbd className="astra-kbd h-5 min-w-5 text-[0.55rem] touch-ui:hidden">Esc</kbd>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <TravelStatus />
    </>
  );
}

/** "Autopilot · Bound for …" while travelling, with a way to take the controls back. */
function TravelStatus() {
  const travel = useWorld((s) => (s.mapOpen ? null : s.travel));
  const cancel = useWorld((s) => s.cancelTravel);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 sm:bottom-auto sm:top-8">
      <AnimatePresence>
        {travel && (
          <motion.div
            key="travel"
            data-label-avoid
            className="astra-glass pointer-events-auto flex items-center gap-4 rounded-full py-2 pl-5 pr-2"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.3 } }}
          >
            <span className="flex flex-col leading-tight">
              <span className="text-[0.58rem] font-semibold uppercase tracking-[0.3em] text-gold">{travel.jump ? "Fast travel" : "Autopilot"}</span>
              <span className="text-base font-semibold text-cream">
                {travel.jump ? `Jumping to the ${regionOf[travel.destination].name}` : `Bound for ${destinationById[travel.destination].name}`}
              </span>
            </span>
            <span className="hidden text-[0.6rem] uppercase tracking-[0.2em] text-cream/50 lg:inline touch-ui:hidden">{travel.jump ? "Esc to skip" : "W A S D to take over"}</span>
            <button
              type="button"
              // A jump plays through (like the arrival); Skip hurries on to the drop out of hyperspace.
              onClick={travel.jump ? () => jumpControls.skip() : cancel}
              className="rounded-full border border-cream/20 px-3 py-1.5 text-[0.6rem] uppercase tracking-[0.25em] text-cream/75 transition-colors hover:border-gold/60 hover:text-cream"
            >
              {travel.jump ? (
                <>
                  Skip<span className="sr-only"> the jump</span>
                </>
              ) : (
                "Stop"
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

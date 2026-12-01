"use client";

import { AnimatePresence, motion } from "motion/react";
import { arrivalControls } from "@/explore/lib/director";
import { useWorld } from "@/explore/store/world";

/**
 * A discreet way through the hyperspace arrival for anyone who'd rather not
 * wait: it jumps ahead to the drop out of hyperspace (Escape, Enter or Space
 * do the same — see useInteractionKeys).
 */
export default function ArrivalSkip() {
  const arriving = useWorld((s) => s.phase === "intro");
  return (
    <AnimatePresence>
      {arriving && (
        <motion.button
          type="button"
          onClick={() => arrivalControls.skip()}
          className="fixed bottom-5 right-5 z-40 rounded-full px-3 py-2 text-[0.6rem] font-semibold uppercase tracking-[0.28em] text-cream/45 transition-colors hover:text-cream sm:bottom-7 sm:right-7"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.8, duration: 0.8 } }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
        >
          Skip
          <span className="sr-only"> the arrival</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

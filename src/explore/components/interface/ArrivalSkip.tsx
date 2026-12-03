"use client";

import { Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSoundToggle } from "@/explore/components/interface/SoundControl";
import { audio } from "@/explore/lib/audio";
import { arrivalControls } from "@/explore/lib/director";
import { useWorld } from "@/explore/store/world";

/**
 * Two discreet controls in the corner while the universe opens:
 *  • Sound: it plays from the start, so it can be turned off from the start
 *    (the status bar's speaker takes over once flying). Where the browser is
 *    holding sound back until a click, it says so, and starts it.
 *  • Skip: a way through the hyperspace arrival for anyone who'd rather not
 *    wait — it jumps ahead to the drop out of hyperspace (Escape, Enter or
 *    Space do the same, see useInteractionKeys).
 */
export default function ArrivalSkip() {
  const phase = useWorld((s) => s.phase);
  return (
    <div className="fixed bottom-5 right-5 z-[55] flex items-center gap-1 sm:bottom-7 sm:right-7">
      <AnimatePresence>{phase !== "exploring" && <ArrivalSound key="sound" />}</AnimatePresence>
      <AnimatePresence>
        {phase === "intro" && (
          <motion.button
            key="skip"
            type="button"
            onClick={() => arrivalControls.skip()}
            className="rounded-full px-3 py-2 text-[0.6rem] font-semibold uppercase tracking-[0.28em] text-cream/45 transition-colors hover:text-cream"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.8, duration: 0.8 } }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
          >
            Skip
            <span className="sr-only"> the arrival</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function ArrivalSound() {
  const { on, waiting, toggle } = useSoundToggle();
  const label = !on ? "Turn sound on" : waiting ? "Play sound" : "Turn sound off";
  return (
    <motion.button
      type="button"
      data-sound-control
      onClick={() => {
        // Held back by the browser: this click is what lets it start.
        if (useWorld.getState().sound.on && audio.waitingForGesture) audio.start(true);
        else toggle();
      }}
      aria-label={label}
      title={label}
      className="flex items-center gap-2 rounded-full px-3 py-2 text-[0.6rem] font-semibold uppercase tracking-[0.28em] text-cream/45 transition-colors hover:text-cream"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { delay: 0.8, duration: 0.8 } }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
    >
      {on ? <Volume2 aria-hidden="true" className="h-3.5 w-3.5" /> : <VolumeX aria-hidden="true" className="h-3.5 w-3.5" />}
      {on && waiting && <span aria-hidden="true">Play sound</span>}
    </motion.button>
  );
}

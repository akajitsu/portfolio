"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { selectPiloting, useWorld } from "@/explore/store/world";

const Key = ({ children }: { children: React.ReactNode }) => <kbd className="astra-kbd">{children}</kbd>;

/** How long the hint stays once the visitor is flying. */
const HINT_MS = 12000;

/**
 * How to fly with the keyboard, shown on wide screens for the first few
 * seconds of flying in each visit, then gone (the pause menu lists every
 * control for good). It wraps rather than reach the controls on the right
 * (whose pause button shows its own Esc key). Hidden with the touch layout,
 * where the controls label themselves (see MobileControls).
 */
export default function ControlsHint() {
  const piloting = useWorld(selectPiloting);
  const [expired, setExpired] = useState(false);
  // Needs that long of uninterrupted flying: a panel opened early doesn't use it up.
  useEffect(() => {
    if (!piloting || expired) return;
    const t = setTimeout(() => setExpired(true), HINT_MS);
    return () => clearTimeout(t);
  }, [piloting, expired]);
  const show = piloting && !expired;
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="pointer-events-none fixed bottom-6 left-10 z-20 hidden max-w-[calc(100vw-37rem)] flex-wrap items-center gap-x-5 gap-y-2 text-[0.62rem] uppercase tracking-[0.22em] text-cream/50 lg:flex touch-ui:hidden!"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 1, delay: 1.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
        >
          <span className="flex items-center gap-1.5">
            <Key>W</Key>
            <Key>A</Key>
            <Key>S</Key>
            <Key>D</Key>
            <span className="ml-1">Fly</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Key>Space</Key>
            <span className="ml-1">Boost</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Key>E</Key>
            <span className="ml-1">Interact</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Key>M</Key>
            <span className="ml-1">Map</span>
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { EASE } from "@/explore/lib/motion";
import { selectPiloting, useWorld } from "@/explore/store/world";

/**
 * Shown once if "auto" graphics has already stepped down to Low and the
 * device still can't keep up: a gentle pointer to the portfolio itself, which
 * has everything without the 3D. Dismissible; never shown with a preset the
 * visitor picked themselves.
 */
export default function SlowDeviceNotice() {
  const slow = useWorld((s) => s.slowDevice && s.qualityMode === "auto");
  const piloting = useWorld(selectPiloting);
  const [dismissed, setDismissed] = useState(false);
  const show = slow && piloting && !dismissed;

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[8.75rem] z-30 flex justify-center px-4 xl:top-8">
      <AnimatePresence>
        {show && (
          <motion.div
            key="slow"
            className="astra-glass pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl py-3 pl-5 pr-2"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.25 } }}
          >
            <p className="text-[0.82rem] leading-snug text-cream/80">
              This device is working hard to draw the universe.{" "}
              <Link href="/" className="text-warm-yellow underline decoration-gold/40 underline-offset-4">
                The portfolio
              </Link>{" "}
              has everything, without the 3D.
            </p>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream/60 transition-colors hover:text-cream"
            >
              <X aria-hidden="true" className="h-4 w-4" />
              <span className="sr-only">Dismiss</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

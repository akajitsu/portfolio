"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { destinationById, destinations } from "@/explore/data/destinations";
import { EASE } from "@/explore/lib/motion";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

const SHOW_MS = 4600;

/**
 * Announces each new discovery at the top of the screen — "New discovery ·
 * 2 of 5 · The Planet of Projects" — then fades. Doesn't block flying.
 * Screen readers hear it too (polite live region).
 */
export default function DiscoveryToast() {
  const discovered = useWorld((s) => s.discovered);
  const panelOpen = useWorld((s) => s.panel !== null);
  const seen = useRef(discovered.length);
  const [current, setCurrent] = useState<{ id: DestinationId; count: number } | null>(null);

  // Opening a panel dismisses the card, so the two never overlap.
  useEffect(() => {
    if (panelOpen) setCurrent(null);
  }, [panelOpen]);

  useEffect(() => {
    if (discovered.length <= seen.current) return;
    seen.current = discovered.length;
    setCurrent({ id: discovered[discovered.length - 1], count: discovered.length });
  }, [discovered]);

  // Each card fades on its own clock, whatever else changes meanwhile.
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setCurrent(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [current]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-36 z-30 flex justify-center px-4 sm:top-8">
      <AnimatePresence>
        {current && (
          <motion.div
            key={current.id}
            data-label-avoid
            className="astra-glass flex items-center gap-4 rounded-2xl py-3 pl-3 pr-6"
            initial={{ opacity: 0, y: -10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.7, ease: EASE } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.5 } }}
          >
            <RayStarGlyph rays={8} className="h-10 w-10 shrink-0 text-warm-yellow" />
            <div>
              <p className="text-[0.6rem] font-medium uppercase tracking-[0.24em] text-gold">
                New discovery · {current.count} of {destinations.length}
              </p>
              <p className="font-display text-lg font-bold leading-tight text-cream">{destinationById[current.id].name}</p>
              <p className="text-sm text-cream/60">{destinationById[current.id].tagline}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { seededRandom } from "@/explore/lib/utils";
import { useWorld } from "@/explore/store/world";

/** A moment of quiet before the arrival starts, even when the world is ready at once. */
const MIN_DARK_MS = 700;

/**
 * While the universe loads: darkness, and small gold and white stars
 * appearing one by one — no title, no words. When the world is ready it
 * fades away onto the same darkness in the 3D scene, where the stars begin
 * to move (the hyperspace arrival, see ArrivalSequence). Screen readers hear
 * a short status instead.
 */
export default function LoadingSky({ worldReady }: { worldReady: boolean }) {
  const phase = useWorld((s) => s.phase);
  const setPhase = useWorld((s) => s.setPhase);
  const reduced = useWorld((s) => s.reducedMotion);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), MIN_DARK_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (phase === "loading" && worldReady && waited) setPhase("intro");
  }, [phase, worldReady, waited, setPhase]);

  const stars = useMemo(() => {
    const rand = seededRandom(19);
    return Array.from({ length: 70 }, (_, i) => ({
      left: rand() * 100,
      top: rand() * 100,
      size: 1 + Math.pow(rand(), 4) * 2.4,
      delay: 0.2 + i * 0.04 + rand() * 0.6,
      gold: rand() > 0.45,
      twinkle: 2.5 + rand() * 3,
    }));
  }, []);

  return (
    <AnimatePresence>
      {phase === "loading" && (
        <motion.div
          key="loading-sky"
          className="fixed inset-0 z-50 overflow-hidden bg-[#02040b]"
          exit={{ opacity: 0, transition: { duration: reduced ? 0.3 : 0.9, ease: "easeOut" } }}
        >
          {stars.map((s, i) => (
            <motion.span
              key={i}
              aria-hidden="true"
              className="absolute rounded-full"
              style={{
                left: `${s.left}%`,
                top: `${s.top}%`,
                width: s.size,
                height: s.size,
                background: s.gold ? "#f6d48a" : "#fff6e6",
                boxShadow: `0 0 ${s.size * 3}px ${s.gold ? "rgba(246,212,138,0.7)" : "rgba(255,246,230,0.6)"}`,
                animation: reduced ? undefined : `astra-twinkle ${s.twinkle}s ease-in-out ${s.delay + 1}s infinite`,
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.85, transition: { duration: 1.2, delay: reduced ? 0 : s.delay } }}
            />
          ))}
          <p role="status" className="sr-only">
            {worldReady ? "The universe is ready." : "Loading the universe…"}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

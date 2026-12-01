"use client";

import { useFrame } from "@react-three/fiber";
import { worldTime } from "@/explore/lib/time";
import { useWorld } from "@/explore/store/world";

/**
 * Advances the shared world clock once per frame. Mount it first inside the
 * Canvas so every other frame callback sees this frame's time. Reduced motion
 * slows the clock to a near stop, calming every ambient animation at once.
 */
export default function WorldClock() {
  const reducedMotion = useWorld((s) => s.reducedMotion);
  const scale = reducedMotion ? 0.08 : 1;
  useFrame((_, delta) => {
    // Clamp so returning to a background tab doesn't jump the universe forward.
    worldTime.value += Math.min(delta, 0.1) * scale;
  });
  return null;
}

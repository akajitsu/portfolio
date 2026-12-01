"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { createGovernor, sampleFrame, settle, type Governor } from "@/explore/lib/adaptiveQuality";
import { deviceQuality } from "@/explore/lib/quality";
import { useWorld } from "@/explore/store/world";

/** Live governor state, for `?debug` (see DebugStats). */
export const governorDebug: { current: Governor | null } = { current: null };

/**
 * "Auto" graphics: measures the frame rate while the universe is on screen
 * and steps the preset down (or back up) through the store. The decisions
 * live in lib/adaptiveQuality.ts. Does nothing with a fixed preset, during
 * loading (shaders compiling), or while paused or the map is open (no frames are drawn then). Renders nothing.
 */
export default function QualityGovernor() {
  const governor = useRef<Governor | null>(null);
  const last = useRef(0);

  useFrame(() => {
    const s = useWorld.getState();
    const now = performance.now();
    if (s.qualityMode !== "auto" || s.phase === "loading") {
      governor.current = null;
      governorDebug.current = null;
      return;
    }
    // Paused: nothing to measure. Afterwards, settle again but keep what was learned.
    if (s.paused || s.mapOpen) {
      last.current = 0;
      return;
    }
    // (Re)start after switching to auto, or if the preset was changed elsewhere.
    if (!governor.current || governor.current.level !== s.quality) {
      governor.current = createGovernor(s.quality, deviceQuality(), now);
      governorDebug.current = governor.current;
      last.current = now;
      return;
    }
    if (last.current === 0) {
      settle(governor.current, now);
      last.current = now;
      return;
    }
    const event = sampleFrame(governor.current, now - last.current, now);
    last.current = now;
    if (event?.type === "change") s.setQuality(event.level);
    else if (event?.type === "struggling") s.setSlowDevice(true);
  });

  return null;
}

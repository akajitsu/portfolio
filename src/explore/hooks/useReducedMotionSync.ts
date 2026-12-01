import { useEffect, useLayoutEffect } from "react";
import { readSettings } from "@/explore/lib/settings";
import { useWorld } from "@/explore/store/world";

const QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Keeps the store's motion settings right: follows the device's
 * reduced-motion setting, restores the visitor's saved override from the
 * pause menu, and mirrors the effective choice onto <html data-motion> so
 * CSS transitions follow it too (see globals.css). Runs before the first
 * paint after hydration, so nothing animates that shouldn't.
 */
export function useReducedMotionSync() {
  useLayoutEffect(() => {
    const s = useWorld.getState();
    const mq = window.matchMedia(QUERY);
    s.setSystemReducedMotion(mq.matches);
    const saved = readSettings().motion;
    if (saved) s.setMotionPreference(saved, false);
    const update = () => useWorld.getState().setSystemReducedMotion(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const preference = useWorld((s) => s.motionPreference);
  useEffect(() => {
    const root = document.documentElement;
    if (preference === "system") delete root.dataset.motion;
    else root.dataset.motion = preference;
    // Leaving the 3D exploration: the portfolio's pages have their own motion handling.
    return () => {
      delete root.dataset.motion;
    };
  }, [preference]);
}

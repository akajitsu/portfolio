import type { MotionPreference, QualityMode } from "@/explore/types/world";

// ─── Remembered settings ─────────────────────────────────────────────────────
// Graphics, motion and cursor choices from the pause menu, kept between visits.
// (Sound has its own key, see SoundDirector.) Storage can be unavailable
// (private browsing, blocked cookies): then settings simply aren't remembered.

const KEY = "astra:settings";

export type SavedSettings = { graphics?: QualityMode; motion?: MotionPreference; /** The celestial cursor (on unless turned off). */ cursor?: boolean };

const GRAPHICS = new Set<unknown>(["auto", "low", "medium", "high"]);
const MOTION = new Set<unknown>(["system", "reduce", "full"]);

export function readSettings(): SavedSettings {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as Record<string, unknown>;
    return {
      graphics: GRAPHICS.has(v.graphics) ? (v.graphics as QualityMode) : undefined,
      motion: MOTION.has(v.motion) ? (v.motion as MotionPreference) : undefined,
      cursor: typeof v.cursor === "boolean" ? v.cursor : undefined,
    };
  } catch {
    return {};
  }
}

export function saveSettings(patch: SavedSettings) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readSettings(), ...patch }));
  } catch {
    // Not remembered this time; nothing else depends on it.
  }
}

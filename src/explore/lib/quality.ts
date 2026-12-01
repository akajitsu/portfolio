import { readSettings } from "@/explore/lib/settings";
import { probeWebGL } from "@/explore/lib/webgl";
import type { QualityLevel, QualityMode, QualityPreset } from "@/explore/types/world";

// ─── Graphics presets ────────────────────────────────────────────────────────
// Everything that scales with device power is read from here, so a preset
// change is one store update. Counts are per layer; each layer is one draw call.

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    dpr: [1, 1],
    skyStars: 1400,
    skyGoldStars: 36,
    fieldStars: 120,
    dust: 500,
    cloudLayers: 3,
    bloom: false,
    multisampling: 0,
    asteroids: 30,
    meteorEvery: [9, 18],
    planetTexture: 256,
    beltRocks: 90,
    planetSegments: 48,
    galaxies: 2,
  },
  medium: {
    dpr: [1, 1.5],
    skyStars: 2800,
    skyGoldStars: 60,
    fieldStars: 220,
    dust: 1100,
    cloudLayers: 5,
    bloom: true,
    multisampling: 0,
    asteroids: 50,
    meteorEvery: [6, 13],
    planetTexture: 512,
    beltRocks: 220,
    planetSegments: 72,
    galaxies: 3,
  },
  high: {
    dpr: [1, 2],
    skyStars: 4200,
    skyGoldStars: 90,
    fieldStars: 340,
    dust: 1800,
    cloudLayers: 7,
    bloom: true,
    multisampling: 4,
    asteroids: 80,
    meteorEvery: [4, 10],
    planetTexture: 1024,
    beltRocks: 420,
    planetSegments: 112,
    galaxies: 4,
  },
};

export const isQualityLevel = (v: unknown): v is QualityLevel => v === "low" || v === "medium" || v === "high";

/** Lowest to highest, for stepping up and down. */
export const QUALITY_ORDER: readonly QualityLevel[] = ["low", "medium", "high"];

/**
 * The best first guess for this device, before anything is measured:
 *  • drawing in software (no graphics acceleration) → low
 *  • a phone or tablet with little memory → low
 *  • other phones and tablets → medium (battery and heat matter there too)
 *  • everything else → high
 * In "auto" mode this is also the ceiling: auto never raises quality above it.
 */
export function deviceQuality(): QualityLevel {
  if (typeof window === "undefined") return "high";
  if (probeWebGL().software) return "low";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (!coarse) return "high";
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return memory !== undefined && memory <= 2 ? "low" : "medium";
}

/**
 * Where graphics start. An explicit `?quality=` URL parameter wins for this
 * visit (handy for testing; it isn't remembered); then the visitor's saved
 * choice from the pause menu; otherwise "auto", starting from the device guess.
 */
export function initialGraphics(): { mode: QualityMode; quality: QualityLevel } {
  if (typeof window === "undefined") return { mode: "auto", quality: "high" };
  const param = new URLSearchParams(window.location.search).get("quality");
  const mode: QualityMode = isQualityLevel(param) ? param : (readSettings().graphics ?? "auto");
  return { mode, quality: mode === "auto" ? deviceQuality() : mode };
}

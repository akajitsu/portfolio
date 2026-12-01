// ─── ASTRA palette ───────────────────────────────────────────────────────────
// One place for every colour the 3D scene uses. The HTML interface mirrors
// these as CSS tokens in globals.css.

export const PALETTE = {
  // Primary — the night
  void: "#03050c",
  midnight: "#070c1d",
  navy: "#0d1530",
  navyLift: "#16214a",

  // Accent — the gold
  antiqueGold: "#c39a4e",
  gold: "#e2b866",
  warmYellow: "#f6d48a",
  champagne: "#f3e3bd",

  // Secondary
  lavender: "#9d93c4",
  dustyBlue: "#7d90bf",
  cream: "#f6efdd",
} as const;

/** Colour of the fog and the sky at the horizon — they must match. */
export const FOG_COLOR = "#0a1129";
// Thin enough that neighbouring systems loom out of the haze a couple of
// hundred units away (their suns ignore fog and show from anywhere).
export const FOG_DENSITY = 0.0042;

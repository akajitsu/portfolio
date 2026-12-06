import type { ComponentType } from "react";
import { HALLS, type HallId } from "@/explore/planets/steam/layout";

// ─── The Steam Planet's halls, as activities ─────────────────────────────────
// Opening a hall (at its arch, or the Observatory at the centre) is an
// activity like a mini-game: walking pauses, the camera frames the hall, and
// its panel opens over the view. All the panels share one code chunk.

export type SteamHall = "observatory" | HallId;

export const STEAM_HALLS: Record<SteamHall, { name: string; blurb: string }> = {
  observatory: { name: "The Observatory", blurb: "My Steam profile" },
  ...HALLS,
};

export const isSteamHall = (id: string | null): id is SteamHall => !!id && id in STEAM_HALLS;

export const loadSteamOverlay = (): Promise<{ default: ComponentType }> => import("@/explore/planets/steam/SteamOverlay");

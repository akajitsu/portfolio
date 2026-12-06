import type { ComponentType } from "react";
import { SITES, type SiteId } from "@/explore/planets/game/layout";

// ─── The Game Planet's mini-games ────────────────────────────────────────────
// Each game is two halves, both loaded only when it starts (their own code
// chunks), sharing the game's state:
//   Scene   — inside the 3D view, at the game's site; it owns the camera and
//             the game's input while it runs.
//   Overlay — the game's interface over the view (score, controls, result,
//             restart, leave), drawn with the rest of the page's interface.
// The explorer stays where they stood; leaving a game returns them there.

export type Activity = {
  id: SiteId;
  name: string;
  blurb: string;
  scene: () => Promise<{ default: ComponentType }>;
  overlay: () => Promise<{ default: ComponentType }>;
};

export const activities: Record<SiteId, Activity> = {
  chess: {
    id: "chess",
    name: SITES.chess.name,
    blurb: SITES.chess.blurb,
    scene: () => import("@/explore/planets/game/chess/ChessScene"),
    overlay: () => import("@/explore/planets/game/chess/ChessOverlay"),
  },
  bowling: {
    id: "bowling",
    name: SITES.bowling.name,
    blurb: SITES.bowling.blurb,
    scene: () => import("@/explore/planets/game/bowling/BowlingScene"),
    overlay: () => import("@/explore/planets/game/bowling/BowlingOverlay"),
  },
  basketball: {
    id: "basketball",
    name: SITES.basketball.name,
    blurb: SITES.basketball.blurb,
    scene: () => import("@/explore/planets/game/basketball/BasketballScene"),
    overlay: () => import("@/explore/planets/game/basketball/BasketballOverlay"),
  },
  badminton: {
    id: "badminton",
    name: SITES.badminton.name,
    blurb: SITES.badminton.blurb,
    scene: () => import("@/explore/planets/game/badminton/BadmintonScene"),
    overlay: () => import("@/explore/planets/game/badminton/BadmintonOverlay"),
  },
  racing: {
    id: "racing",
    name: SITES.racing.name,
    blurb: SITES.racing.blurb,
    scene: () => import("@/explore/planets/game/racing/RacingScene"),
    overlay: () => import("@/explore/planets/game/racing/RacingOverlay"),
  },
};

export const isActivity = (id: string | null): id is SiteId => !!id && id in activities;

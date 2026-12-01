import type { DestinationId } from "@/explore/types/world";

// ─── What the pointer is over in the 3D scene ────────────────────────────────
// The celestial cursor is an HTML layer and can't see into the canvas, so the
// scene reports here as the pointer moves onto and off things: a landmark's
// hit target (see HitTarget) or a game's card (see GameGallery). Read every
// frame by CelestialCursor; no re-renders.

export type SceneHover =
  | { kind: "destination"; destination: DestinationId; item?: string }
  | { kind: "game"; slug: string; name: string; genre: string };

export const sceneHover: { current: SceneHover | null } = { current: null };

/** Whether the ship is close enough to the games' cards for a click to open one (set by GameGallery). */
export const gallery = { near: false };

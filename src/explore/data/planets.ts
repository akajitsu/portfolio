import type { ComponentType } from "react";
import type { PlanetId } from "@/explore/store/world";

// ─────────────────────────────────────────────────────────────────────────────
//  PLANETS YOU CAN LAND ON — the universe's walkable worlds.
//
//  Each is a world in src/explore/data/worlds.ts (`enter` names it here), so
//  it's drawn and approached like every other planet; landing loads its
//  surface (src/explore/planets/<id>/) only then, as its own code chunk.
//
//  To add one: give it an id in PlanetId (store/world.ts), a world with
//  `enter` in worlds.ts, and an entry here whose `load` imports its scene.
// ─────────────────────────────────────────────────────────────────────────────

/** What every planet's scene is given. */
export type PlanetSceneProps = {
  /** Call once the surface can be shown (Surface does this for you). */
  onReady: () => void;
};

export type PlanetDef = {
  id: PlanetId;
  /** Its world in space (src/explore/data/worlds.ts). */
  world: string;
  name: string;
  /** Shown in the light as you land. */
  tagline: string;
  load: () => Promise<{ default: ComponentType<PlanetSceneProps> }>;
};

export const planets: Record<PlanetId, PlanetDef> = {
  game: {
    id: "game",
    world: "game-planet",
    name: "Game Planet",
    tagline: "A sunset world of games",
    load: () => import("@/explore/planets/game/GamePlanet"),
  },
  steam: {
    id: "steam",
    world: "steam-planet",
    name: "Steam Planet",
    tagline: "A floating archive of a gamer's life",
    load: () => import("@/explore/planets/steam/SteamPlanet"),
  },
};

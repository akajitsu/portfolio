"use client";

import { Suspense, lazy, type ComponentType, type LazyExoticComponent } from "react";
import { activities, isActivity } from "@/explore/planets/game/activities";
import { STEAM_HALLS, isSteamHall, loadSteamOverlay } from "@/explore/planets/steam/halls";
import { useWorld } from "@/explore/store/world";

const overlays = new Map<string, LazyExoticComponent<ComponentType>>();
/** The Steam halls share one panel (it reads which hall is open). */
const STEAM = "steam";

/** The interface of the mini-game being played, or the Steam hall that's open (loaded when it starts), over the 3D view. */
export default function ActivityLayer() {
  const activity = useWorld((s) => (s.surface?.stage === "exploring" ? s.activity : null));
  const game = isActivity(activity);
  if (!game && !isSteamHall(activity)) return null;
  const key = game ? activity : STEAM;
  let Overlay = overlays.get(key);
  if (!Overlay) {
    Overlay = lazy(game ? activities[activity].overlay : loadSteamOverlay);
    overlays.set(key, Overlay);
  }
  const name = game ? activities[activity].name : STEAM_HALLS[activity].name;
  return (
    <Suspense
      fallback={
        <p className="astra-glass fixed left-1/2 top-4 z-40 -translate-x-1/2 rounded-full px-4 py-2 text-xs uppercase tracking-[0.24em] text-cream/80">Loading {name}…</p>
      }
    >
      <Overlay />
    </Suspense>
  );
}

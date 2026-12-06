"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { destinationById, destinations } from "@/explore/data/destinations";
import { regions } from "@/explore/data/regions";
import { regionAt } from "@/explore/lib/regionMath";
import { getInteractables } from "@/explore/lib/interactables";
import { nearby, ship } from "@/explore/lib/ship";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

/** Leaving takes a little more distance than arriving, so the state never flickers at the edge. */
const LEAVE_FACTOR = 1.1;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Works out where the ship is, relative to the destinations.
 *  • Every frame: the nearest destination and a 0…1 framing weight for the
 *    camera (written to the plain `nearby` object — no re-renders).
 *  • On change only, copied into the store for the interface:
 *      – which destination the ship is inside (labels, discovery);
 *      – the interaction target: the nearest item within reach (a project
 *        planet, an experience star, a skill crystal) or else the
 *        destination itself. This is what pressing E opens.
 *  • The first time the ship enters a destination while exploring, it's
 *    discovered.
 *  • Which star system (region) the ship is in; entering one while exploring
 *    marks it visited, which opens it to fast travel.
 */
export default function ProximityTracker() {
  const inside = useRef<DestinationId | null>(null);
  const lastTargetKey = useRef("");

  useFrame(() => {
    const store = useWorld.getState();
    // Passing over a destination on autopilot neither discovers nor targets it.
    const exploring = store.phase === "exploring" && store.travel === null;

    const region = regionAt(regions, ship.x, ship.z, store.region);
    if (region !== store.region) store.setRegion(region);
    if (region && exploring && !store.visited.includes(region)) store.visit(region);

    let best = destinations[0];
    let bestDist = Infinity;
    for (const d of destinations) {
      const dist = Math.hypot(ship.x - d.position[0], ship.z - d.position[2]);
      if (dist < bestDist) {
        best = d;
        bestDist = dist;
      }
    }
    const r = best.interactionRadius;
    nearby.id = best.id;
    nearby.weight = 1 - smoothstep(r * 0.6, r * 1.3, bestDist);

    // Inside a destination?
    const current = inside.current;
    const currentDest = current ? destinationById[current] : undefined;
    let next: DestinationId | null = null;
    if (currentDest && Math.hypot(ship.x - currentDest.position[0], ship.z - currentDest.position[2]) < currentDest.interactionRadius * LEAVE_FACTOR) {
      next = current;
    } else if (bestDist < r) {
      next = best.id;
    }
    if (next !== current) {
      inside.current = next;
      store.setNearDestination(next);
    }
    if (next && exploring && !store.discovered.includes(next)) store.discover(next);
    // Reaching the destination you set a course for completes the course.
    if (next && exploring && store.course === next) store.setCourse(null);

    // The interaction target (only while exploring).
    let key = "";
    let item: { item: string; label: string } | null = null;
    if (next && exploring && !store.surface) {
      let itemDist = Infinity;
      for (const it of getInteractables()) {
        if (it.destination !== next) continue;
        const dist = Math.hypot(ship.x - it.x, ship.z - it.z);
        if (dist < it.radius && dist < itemDist) {
          itemDist = dist;
          item = it;
        }
      }
      key = `${next}:${item?.item ?? ""}`;
    }
    if (key !== lastTargetKey.current) {
      lastTargetKey.current = key;
      store.setTarget(
        next && exploring ? { destination: next, item: item?.item, label: item?.label ?? destinationById[next].name } : null,
      );
    }
  });

  return null;
}

import type { Collider } from "@/explore/lib/shipPhysics";

// ─── Collider registry ───────────────────────────────────────────────────────
// Landmarks register simple cylinder colliders (x, z, radius) here; moving
// ones (orbiting planets, drifting crystals) update their x/z every frame.
// The ship's flight model reads the list directly — no physics engine needed.

const colliders: Collider[] = [];

export function addCollider(c: Collider) {
  colliders.push(c);
  return () => {
    const i = colliders.indexOf(c);
    if (i >= 0) colliders.splice(i, 1);
  };
}

export const getColliders = (): readonly Collider[] => colliders;

import * as THREE from "three";

// ─── Close orbit of a world ──────────────────────────────────────────────────
// Live, per-frame state shared by the worlds (inside the Canvas), the camera
// and the orbit panel (HTML). Plain mutable objects, like the ship's state.

/** Each world's live centre, radius and spinning surface (registered by <WorldBody />). */
export const worldRuntime: Record<string, { center: THREE.Vector3; radius: number; surface: THREE.Object3D | null; sun: THREE.Vector3 }> = {};

/** The orbit camera: angles around the world being orbited, and where it's easing to. */
export const orbitView = {
  yaw: 0,
  pitch: 0.3,
  /** Camera distance, in world radii. */
  distance: 2.7,
  /** Set while easing toward a chosen landmark (cleared when the visitor turns the view). */
  follow: null as string | null,
  /** The landmark picked in the panel (its marker brightens). */
  selected: null as string | null,
  /** Where the view drifts to on arrival (toward the sunlit side), until the visitor takes over. */
  goal: null as { yaw: number; pitch: number } | null,
};

const tmp = new THREE.Vector3();

/** A landmark's position in the world right now (it turns with its planet). */
export function landmarkWorldPosition(worldId: string, local: THREE.Vector3, out = new THREE.Vector3()) {
  const rt = worldRuntime[worldId];
  if (!rt?.surface) return out.set(0, 0, 0);
  return rt.surface.localToWorld(out.copy(local));
}

/** Yaw and pitch that look at a world point from outside (for following a landmark). */
export function anglesToward(worldId: string, point: THREE.Vector3) {
  const rt = worldRuntime[worldId];
  tmp.copy(point).sub(rt.center).normalize();
  return { yaw: Math.atan2(tmp.x, tmp.z), pitch: Math.asin(THREE.MathUtils.clamp(tmp.y, -1, 1)) };
}

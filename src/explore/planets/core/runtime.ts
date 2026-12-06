import * as THREE from "three";

// ─── Planet surface runtime ──────────────────────────────────────────────────
// Per-frame state for walking on a planet, kept in plain objects (like the
// ship's, src/explore/lib/ship.ts) so React never re-renders per frame. The
// controller writes the explorer; the camera, the character model, the
// interaction zones and the mini-games read it.
//
// Coordinates are the planet's own: x/z on the ground, y up, the landing site
// near the origin. The planet's scene is placed at SURFACE_ORIGIN in the
// world, far below the universe (out of the camera's reach), so nothing of
// space ever shows through while you walk.

/** Where planet surfaces are laid out in the world (far below the universe). */
export const SURFACE_ORIGIN = new THREE.Vector3(0, -4000, 0);

export type Explorer = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Facing, radians (0 = toward −z). */
  heading: number;
  grounded: boolean;
  /** Horizontal speed, units per second (for the walk / run animation). */
  speed: number;
  /** Seconds since the explorer last left the ground (jump / fall animation). */
  airTime: number;
  /** 0…1 burst when landing (squash), decays. */
  landed: number;
  /** 0…1 while reaching out to interact, decays. */
  reach: number;
  /** 0 = visible, 1 = gone (boarding the ship). */
  fade: number;
  /** A mini-game is moving the explorer itself (its player): the walking controller lets go. */
  puppet: boolean;
  /** The floor under them when it isn't the ground (a raised court), for the shadow; null on the ground. */
  floor: number | null;
};

export const explorer: Explorer = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, grounded: true, speed: 0, airTime: 0, landed: 0, reach: 0, fade: 0, puppet: false, floor: null };

/** The explorer's right hand (set by its model), for a mini-game to put something in: a racket. */
export const explorerHand = { current: null as THREE.Group | null };

/** What the walker is asking for: keyboard and touch both write here. */
export const walkInput = {
  /** −1…1, forward is +. */
  forward: 0,
  /** −1…1, right is +. */
  right: 0,
  sprint: false,
  /** Set by a key press / tap; the controller consumes it. */
  jump: false,
};
/** Each source's own share (so keyboard and touch don't cancel each other). */
export const walkKeys = { forward: 0, right: 0, sprint: false };
export const walkTouch = { forward: 0, right: 0, sprint: false };
export function mixWalk() {
  walkInput.forward = Math.max(-1, Math.min(1, walkKeys.forward + walkTouch.forward));
  walkInput.right = Math.max(-1, Math.min(1, walkKeys.right + walkTouch.right));
  walkInput.sprint = walkKeys.sprint || walkTouch.sprint;
}
export function releaseWalk() {
  walkKeys.forward = walkKeys.right = walkTouch.forward = walkTouch.right = 0;
  walkKeys.sprint = walkTouch.sprint = false;
  walkInput.jump = false;
  mixWalk();
}

/** The third-person camera's orbit around the explorer. */
export const cameraRig = {
  /** Around the explorer, radians (0 = looking toward −z). */
  yaw: 0,
  /** Up / down, radians (positive looks down at the explorer). */
  pitch: 0.32,
  /** Preferred distance (wheel / pinch zoom). */
  distance: 7.5,
  /** Set to cut straight to the explorer on the next frame (arrival). */
  snap: true,
};

// ─── The ground and what stands on it ────────────────────────────────────────

/** Ground height at (x, z). Each planet sets its own (analytic, cheap). */
export let heightAt: (x: number, z: number) => number = () => 0;
export function setHeightField(fn: (x: number, z: number) => number) {
  heightAt = fn;
}

/** Something solid: a round post (r) or a box (half extents w, d), from y0 up to y1. */
export type Collider =
  | { kind: "circle"; x: number; z: number; r: number; y0?: number; y1?: number }
  | { kind: "box"; x: number; z: number; w: number; d: number; rot?: number; y0?: number; y1?: number };

const colliders = new Set<Collider>();
export function addCollider(c: Collider) {
  colliders.add(c);
  return () => void colliders.delete(c);
}
export const getColliders = () => colliders;

/**
 * The walkable area: the explorer is kept inside this circle (around the
 * origin), and out of ground lower than `deep` (deep water: shallows can be
 * waded, deep water can't).
 */
export const bounds = { radius: 120, deep: -Infinity };

// ─── Interaction zones ───────────────────────────────────────────────────────

/** Something the explorer can walk up to and use (press E / tap the prompt). */
export type Zone = {
  id: string;
  x: number;
  z: number;
  /** How close the explorer must be. */
  radius: number;
  /** "Play", "Board", "View"… */
  verb: string;
  label: string;
  description?: string;
  /** What happens on E / tap. */
  act: () => void;
};

const zones = new Map<string, Zone>();
export function addZone(zone: Zone) {
  zones.set(zone.id, zone);
  return () => {
    if (zones.get(zone.id) === zone) zones.delete(zone.id);
  };
}
export const getZones = () => zones;

/** The zone the explorer is in right now (kept up to date by PlanetInteractions). */
export const current = { zone: null as Zone | null };

/** Called by E / Enter, and by tapping the prompt. */
export function interact() {
  const z = current.zone;
  if (!z) return;
  explorer.reach = 1;
  z.act();
}

/** Puts the explorer at a spot, facing `heading`, with the camera behind. */
export function placeExplorer(x: number, z: number, heading: number) {
  explorer.x = x;
  explorer.z = z;
  explorer.y = heightAt(x, z);
  explorer.vx = explorer.vy = explorer.vz = 0;
  explorer.heading = heading;
  explorer.grounded = true;
  explorer.speed = 0;
  explorer.airTime = 0;
  explorer.fade = 0;
  cameraRig.yaw = heading;
  cameraRig.pitch = 0.32;
  cameraRig.snap = true;
}

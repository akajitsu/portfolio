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
  /** Flying on the cape (in the air, wings out), until landing. */
  flying: boolean;
  /** The cape's light, 0…1: spent rising, filled again on the ground. */
  energy: number;
  /** Counts wingbeats (the model starts a flap each time it goes up). */
  flaps: number;
};

export const explorer: Explorer = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, grounded: true, speed: 0, airTime: 0, landed: 0, reach: 0, fade: 0, puppet: false, floor: null, flying: false, energy: 1, flaps: 0 };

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
  /** Jump held down (keyboard or touch): in the air, rising on the cape. */
  lift: false,
};
/** Each source's own share (so keyboard and touch don't cancel each other). */
export const walkKeys = { forward: 0, right: 0, sprint: false, lift: false };
export const walkTouch = { forward: 0, right: 0, sprint: false, lift: false };
export function mixWalk() {
  walkInput.forward = Math.max(-1, Math.min(1, walkKeys.forward + walkTouch.forward));
  walkInput.right = Math.max(-1, Math.min(1, walkKeys.right + walkTouch.right));
  walkInput.sprint = walkKeys.sprint || walkTouch.sprint;
  walkInput.lift = walkKeys.lift || walkTouch.lift;
}
export function releaseWalk() {
  walkKeys.forward = walkKeys.right = walkTouch.forward = walkTouch.right = 0;
  walkKeys.sprint = walkTouch.sprint = walkKeys.lift = walkTouch.lift = false;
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

/**
 * A cutscene on the surface (the ship landing, or taking off): while
 * `active`, it moves the camera itself (aimed at `look`, planet
 * coordinates) and, while `ship.active`, flies the ship; the third-person
 * camera waits, then carries on from where it was left.
 */
export const cutscene = {
  active: false,
  look: new THREE.Vector3(),
  ship: { active: false, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, thrust: 0 },
};

// ─── The ground and what stands on it ────────────────────────────────────────

/** Ground height at (x, z). Each planet sets its own (analytic, cheap). */
export let heightAt: (x: number, z: number) => number = () => 0;
export function setHeightField(fn: (x: number, z: number) => number) {
  heightAt = fn;
}

/**
 * Something solid, from y0 up to y1 (no y0: from the ground; no y1: no top):
 * a round post (r), a box (half extents w, d, turned by rot), or a ring (a
 * hoop of radius r, w either side of it: a ring of pictures, a colonnade's
 * lintel). Soft things (leaves) stop the explorer but not the camera.
 */
type Span = { y0?: number; y1?: number; soft?: boolean };
export type Collider =
  | ({ kind: "circle"; x: number; z: number; r: number } & Span)
  | ({ kind: "box"; x: number; z: number; w: number; d: number; rot?: number } & Span)
  | ({ kind: "ring"; x: number; z: number; r: number; w: number } & Span);

const colliders = new Set<Collider>();
export function addCollider(c: Collider) {
  colliders.add(c);
  return () => void colliders.delete(c);
}
export const getColliders = () => colliders;

/** Is (x, z) within a solid thing's footprint (grown by `pad`)? */
export function within(c: Collider, x: number, z: number, pad = 0) {
  if (c.kind === "circle") return Math.hypot(x - c.x, z - c.z) < c.r + pad;
  if (c.kind === "ring") return Math.abs(Math.hypot(x - c.x, z - c.z) - c.r) < c.w + pad;
  const rot = c.rot ?? 0;
  const px = x - c.x;
  const pz = z - c.z;
  const lx = px * Math.cos(rot) - pz * Math.sin(rot);
  const lz = px * Math.sin(rot) + pz * Math.cos(rot);
  return Math.abs(lx) < c.w + pad && Math.abs(lz) < c.d + pad;
}

/**
 * What the explorer would stand on at (x, z), coming down from height y: the
 * ground, or the top of something solid they're above (a roof, a rail, the
 * ship) — so they land on it rather than sinking through.
 */
export function floorAt(x: number, z: number, y: number) {
  let h = heightAt(x, z);
  for (const c of colliders) {
    if (c.y1 === undefined || c.y1 <= h || y < c.y1 - 0.06) continue;
    if (within(c, x, z)) h = c.y1;
  }
  return h;
}

/**
 * The walkable area: the explorer is kept inside this circle (around the
 * origin), and out of ground lower than `deep` (deep water: shallows can be
 * waded, deep water can't).
 */
export const bounds = {
  radius: 120,
  deep: -Infinity,
  /** Flying: no higher than this. */
  ceiling: 30,
  /** Flying over deep water or the void: an updraft holds you up here (and carries you back to land). */
  cushion: 0,
};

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
  explorer.flying = false;
  explorer.energy = 1;
  cameraRig.yaw = heading;
  cameraRig.pitch = 0.32;
  cameraRig.snap = true;
}

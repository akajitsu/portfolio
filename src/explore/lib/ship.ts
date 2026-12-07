import { destinationById, FLIGHT_ALTITUDE } from "@/explore/data/destinations";
import { createShipState, type ShipInput } from "@/explore/lib/shipPhysics";
import type { DestinationId } from "@/explore/types/world";

// ─── Live ship state ─────────────────────────────────────────────────────────
// Per-frame values shared by the ship, the camera and the proximity tracker.
// Deliberately plain mutable objects (not React or zustand state): they change
// every frame, and nothing should re-render because of them. Anything the
// HTML interface needs (e.g. the nearest destination) is copied into the
// zustand store only when it actually changes.

/** The one ship. Reset on spawn. */
export const ship = createShipState(0, 0);

/**
 * The pilot's current commands, as the flight model reads them. Don't write
 * here directly: each input device writes its own source below and calls
 * `mixInput()`, so the keyboard and the touch controls can be used together
 * (a touchscreen laptop) without one cancelling the other.
 */
export const pilotInput: ShipInput = { throttle: 0, turn: 0, boost: false };

/** What the keyboard is asking for (src/hooks/useShipControls.ts). */
export const keyInput: ShipInput = { throttle: 0, turn: 0, boost: false };
/** What the touch joystick and boost button are asking for (src/components/navigation/MobileControls.tsx). */
export const touchInput: ShipInput = { throttle: 0, turn: 0, boost: false };

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

/** Combines every input source into `pilotInput`. Call after changing a source. */
export function mixInput() {
  pilotInput.throttle = clamp1(keyInput.throttle + touchInput.throttle);
  pilotInput.turn = clamp1(keyInput.turn + touchInput.turn);
  pilotInput.boost = keyInput.boost || touchInput.boost;
}

/** The nearest destination and how strongly the camera should frame it (0…1). */
export const nearby: { id: DestinationId | null; weight: number } = { id: null, weight: 0 };

/**
 * Scripted flight (the welcome sequence's fly-in, the autopilot): while
 * `active`, the flight model is paused and whoever drives the sequence sets
 * the ship's position directly. `thrust` (0…1) drives the engine visuals;
 * `altitude` lifts the ship above the chart (the autopilot's arc) — when the
 * override ends it eases back down to the flight altitude by itself. `lead`
 * draws the ship this far ahead of where it really is (the hyperspace
 * arrival brings it forward out of the tunnel); the camera follows its true place.
 */
export const shipOverride = {
  active: false,
  thrust: 0,
  altitude: 0,
  lead: 0,
  /** Extra nose-up (+) / nose-down (−) and roll (+ banks left) on top of the ship's own, for a filmed flight. */
  pitch: 0,
  roll: 0,
  /** Set by a scripted flight that moves the ship: called first thing in the ship's frame, so the ship, the camera and everything else see this frame's position. */
  drive: null as null | ((dt: number) => void),
};

/** The ship's current height (flight altitude plus any autopilot lift). */
export const shipHeight = () => FLIGHT_ALTITUDE + shipOverride.altitude;

export { FLIGHT_ALTITUDE };

/**
 * Where the ship starts: just south of the Welcome Star, facing it.
 * `?focus=<destination id>` starts it in front of another destination instead
 * (a development aid for checking a single landmark).
 */
export function spawnPoint() {
  const param = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("focus") : null;
  const target = (param && param in destinationById ? param : "welcome") as DestinationId;
  const d = destinationById[target];
  return { x: d.position[0], z: d.position[2] + d.interactionRadius + 3, heading: 0 };
}

/**
 * Places the ship at its spawn point, once per visit. If the 3D view has to
 * restart (the graphics driver reset it), the ship stays where it was.
 */
let spawned = false;
export function spawnShipOnce() {
  if (spawned) return;
  spawned = true;
  const p = spawnPoint();
  resetShip(p.x, p.z, p.heading);
}

export function resetShip(x: number, z: number, heading: number) {
  Object.assign(ship, createShipState(x, z, heading));
  for (const source of [keyInput, touchInput]) {
    source.throttle = 0;
    source.turn = 0;
    source.boost = false;
  }
  mixInput();
  nearby.id = null;
  nearby.weight = 0;
}

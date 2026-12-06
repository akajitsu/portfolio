// ─── Camera director ─────────────────────────────────────────────────────────
// Blend weights and effect levels for cinematic moments. GSAP or the
// sequences tween these numbers; the CameraController composes the final
// shot every frame:
//
//   follow shot (behind the ship)
//     → blended toward the focus shot (framing an open panel's landmark) by focusBlend
//     → blended toward the orbit shot (close to a world) by orbitBlend
//
// There is no separate intro camera: the hyperspace arrival (see
// ArrivalSequence) flies the ship itself, and the follow camera simply rides
// along — so when the ship stops, the camera is already the gameplay camera.
//
// Keeping animation on plain numbers (never on the camera itself) means the
// shots can't fight over the camera.

export const director = {
  /** 0 = following the ship, 1 = framing the open panel's landmark. */
  focusBlend: 0,
  /** Set to cut the follow camera straight to the ship (no easing this frame). */
  snapFollow: false,
  /** 0 = following the ship, 1 = in close orbit around a world. */
  orbitBlend: 0,
  /**
   * Deep in a fast-travel jump's tunnel, where none of the universe would
   * show: it isn't drawn at all (see HyperspaceJump).
   */
  worldHidden: false,
  /**
   * On a planet's surface: the universe is put away, the ship parked, and the
   * planet's own camera and lighting take over (see PlanetTransition).
   */
  onPlanet: false,
  /** The hyperspace arrival and fast travel's jump, each 0…1 (see ArrivalSequence, HyperspaceJump and Hyperspace). */
  hyperspace: {
    /** 0 = the tunnel at its usual distance; 1 = closed in tight around the ship, hiding everything near it too (a jump leaving a system). */
    near: 0,
    /** Speed through hyperspace: stretches the stars, widens the view. */
    speed: 0,
    /** The dark tunnel hiding the universe (1) until the ship drops out of it (0). */
    veil: 0,
    /** How bright the stars and streaks are. */
    stars: 0,
    /** The light at the far end of the tunnel. */
    glow: 0,
  },
};

/**
 * Set by the arrival (inside the Canvas) so the HTML skip button and the
 * keyboard can finish it at once.
 */
export const arrivalControls = { skip: () => {} };

/** Set by fast travel's jump, so the status bar's Skip and the keyboard can hurry it along. */
export const jumpControls = { skip: () => {} };

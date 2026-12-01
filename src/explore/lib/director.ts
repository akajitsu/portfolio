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
  /** 0…1: a fast-travel jump in progress (widens the view; the flash peaks at 1). */
  warp: 0,
  /** 0 = following the ship, 1 = in close orbit around a world. */
  orbitBlend: 0,
  /** The hyperspace arrival, each 0…1 (see ArrivalSequence and Hyperspace). */
  hyperspace: {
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

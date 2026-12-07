import * as THREE from "three";

// ─── Cutscenes ───────────────────────────────────────────────────────────────
// The landing and take-off are filmed: whoever runs the scene sets a shot
// here each frame, and the cameras follow it.
//
// In space, CameraController blends its own shot toward `cine` by `blend`
// (0 = its usual follow camera, 1 = the cutscene's shot), so the scene can
// ease in and hand back without a cut. On a planet's surface the cutscene
// moves the camera itself (src/explore/planets/core/Cutscene.tsx).

/** The cutscene's shot in space: where the camera is, what it looks at, its lens. */
export const cine = {
  blend: 0,
  pos: new THREE.Vector3(),
  look: new THREE.Vector3(),
  fov: 50,
  /** Seconds into the scene that's playing (for checks: frames can be caught at a moment of the scene). */
  clock: 0,
};

/**
 * Skipping a cutscene (Escape / Enter / Space, or the Skip button). The scene
 * that's playing sets `skip`; a skip pressed while the planet is still
 * loading is remembered (`queued`) and the next scene starts already over.
 */
export const cutsceneControls = {
  skip: null as null | (() => void),
  queued: false,
  request() {
    if (this.skip) this.skip();
    else this.queued = true;
  },
};

"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { arrivalControls, director } from "@/explore/lib/director";
import { distanceTable, easeInOut, easeOut2, LEAD_EMERGED, LEAD_HIDDEN, span, speedAt } from "@/explore/lib/hyperspace";
import { ship, shipOverride, spawnPoint } from "@/explore/lib/ship";
import { forwardX, forwardZ } from "@/explore/lib/shipPhysics";
import { useWorld } from "@/explore/store/world";

// ─── The arrival ─────────────────────────────────────────────────────────────
// How visitors enter the universe: out of hyperspace, into the Origin System.
//
//   0.0 s   darkness; small gold and white stars appear
//   1.2 s   the ship accelerates: stars stretch into streaks, the view widens
//   3.0 s   full hyperspace: a tunnel of gold and pale-blue light; the ship
//           comes forward out of the light at the far end
//   4.0 s   it drops out: streaks shorten, the tunnel thins away to reveal
//           the system, the ship slows
//   6.3 s   it comes to rest at its starting point — controls are live
//
// No separate camera: the ship itself flies the whole way along its line of
// arrival, and the ordinary follow camera rides behind it. Everything is a
// function of elapsed time, and the distance still to go is integrated in
// advance from the speed curve, so however uneven the frame rate, the ship
// ends exactly on its starting point and the camera exactly where gameplay
// puts it. Then the controls simply switch on — no cut, no hand-over.

const T = {
  appear: [0.1, 1.2],
  accelerate: [1.2, 3.0],
  cruiseUntil: 4.0,
  stop: 6.3,
  reveal: [4.2, 5.6],
  fadeStars: [5.0, 6.1],
  emerge: [2.6, 4.0],
  settle: [4.0, 6.1],
  /** Skipping jumps to here: the drop out of hyperspace, which still lands seamlessly. */
  skipTo: 4.2,
} as const;

/** Where the ship (and so the camera) is at time t, and how it looks. */
function frameAt(t: number) {
  const speed = speedAt(T, t);
  const stars = easeInOut(span(t, T.appear)) * (1 - easeInOut(span(t, T.fadeStars)));
  const veil = 1 - easeInOut(span(t, T.reveal));
  const lead =
    t < T.emerge[0] ? LEAD_HIDDEN : t < T.emerge[1] ? LEAD_HIDDEN + (LEAD_EMERGED - LEAD_HIDDEN) * easeOut2(span(t, T.emerge)) : LEAD_EMERGED * (1 - easeOut2(span(t, T.settle)));
  return { speed, stars, veil, glow: speed * speed, lead };
}

export default function ArrivalSequence() {
  const phase = useWorld((s) => s.phase);
  const remaining = useMemo(() => distanceTable(T), []);
  const spawn = useMemo(() => spawnPoint(), []);
  // start: when the arrival began (performance.now() ms), or null before then.
  // Not a negative sentinel: skipping and reduced motion move start back in
  // time, which takes it below zero when the page loaded moments ago.
  const run = useRef<{ start: number | null; done: boolean }>({ start: null, done: false });

  const place = (distance: number) => {
    // Along the line of arrival: behind the starting point, facing it.
    ship.x = spawn.x - forwardX(spawn.heading) * distance;
    ship.z = spawn.z - forwardZ(spawn.heading) * distance;
    ship.heading = spawn.heading;
    ship.vx = ship.vz = ship.yawRate = 0;
  };

  const finish = () => {
    if (run.current.done) return;
    run.current.done = true;
    place(0);
    ship.speed = 0;
    ship.boosting = false;
    Object.assign(director.hyperspace, { speed: 0, veil: 0, stars: 0, glow: 0 });
    shipOverride.active = false;
    shipOverride.thrust = 0;
    shipOverride.lead = 0;
    director.snapFollow = true;
    useWorld.getState().setPhase("exploring");
  };

  // Before the first frame: wait in the dark, far out along the line of
  // arrival (or, when skipping straight in with ?focus=, nothing to do).
  useState(() => {
    // Decided by the URL alone: the store may still hold a previous visit's
    // phase at this point (Experience resets it for each visit).
    if (new URLSearchParams(window.location.search).has("focus")) {
      run.current.done = true;
      return null;
    }
    Object.assign(director.hyperspace, { speed: 0, veil: 1, stars: 0, glow: 0, near: 0 });
    // Coming back for another visit: no leftover panel framing, orbit or jump.
    director.focusBlend = 0;
    director.orbitBlend = 0;
    director.worldHidden = false;
    shipOverride.active = true;
    shipOverride.thrust = 0.3;
    shipOverride.lead = LEAD_HIDDEN;
    place(remaining(0));
    director.snapFollow = true;
    return null;
  });

  useEffect(() => {
    arrivalControls.skip = () => {
      const r = run.current;
      if (r.done || r.start === null) return;
      const t = (performance.now() - r.start) / 1000;
      // Jump ahead to the drop out of hyperspace: still seamless, just sooner.
      if (t < T.skipTo) r.start = performance.now() - T.skipTo * 1000;
    };
    return () => {
      arrivalControls.skip = () => {};
    };
  }, []);

  useEffect(() => {
    if (phase !== "intro" || run.current.start !== null || run.current.done) return;
    // Reduced motion: no rush of stars — the tunnel simply clears around the
    // ship, already at rest where it starts.
    if (useWorld.getState().reducedMotion) {
      place(0);
      shipOverride.lead = 0;
      director.snapFollow = true;
      run.current.start = performance.now() - (T.reveal[0] + 0.4) * 1000;
      Object.assign(director.hyperspace, { stars: 0, speed: 0 });
      return;
    }
    run.current.start = performance.now();
  }, [phase]);

  useFrame(() => {
    const r = run.current;
    if (r.done || r.start === null) return;
    const t = (performance.now() - r.start) / 1000;
    if (t >= T.stop) {
      finish();
      return;
    }
    const f = frameAt(t);
    const reduced = useWorld.getState().reducedMotion;
    Object.assign(director.hyperspace, reduced ? { speed: 0, stars: 0, glow: 0, veil: f.veil } : { speed: f.speed, stars: f.stars, glow: f.glow, veil: f.veil });
    if (!reduced) {
      place(remaining(t));
      shipOverride.lead = f.lead;
    }
    // Engines: idling in the dark, roaring through hyperspace (at rest with reduced motion).
    const speed = reduced ? 0 : f.speed;
    ship.speed = speed * 26;
    ship.boosting = speed > 0.4;
    shipOverride.thrust = 0.3 + 0.7 * speed;
    // The follow camera rides along exactly (it would trail behind at this speed).
    director.snapFollow = true;
  });

  return null;
}

"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { destinationById, WORLD_CENTER } from "@/explore/data/destinations";
import { parkingSpot, wrapAngle } from "@/explore/lib/autopilot";
import { director, jumpControls } from "@/explore/lib/director";
import { distanceTable, easeInOut, easeOut2, LEAD_EMERGED, span, speedAt, type Span } from "@/explore/lib/hyperspace";
import { ship, shipOverride } from "@/explore/lib/ship";
import { forwardX, forwardZ } from "@/explore/lib/shipPhysics";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

// ─── Fast travel's jump ──────────────────────────────────────────────────────
// A short hyperspace cutscene from one system to another, made of the same
// pieces as the arrival (ArrivalSequence), and ending exactly as it does:
//
//   0.0 s   the engines spool up: stars appear and begin to stretch, the view
//           widens, and the tunnel closes in around the ship, hiding the
//           system it's leaving
//   0.6 s   in hyperspace (where the universe isn't drawn at all): the ship
//           surges ahead toward the light; out of sight, it crosses to the
//           destination's line of arrival
//   1.9 s   it drops out, just as the arrival does: streaks shorten, the
//           tunnel thins away to reveal the destination, the ship slows
//   4.2 s   at rest just outside the destination, facing it
//
// The ship comes in the way the arrival brings it into the universe: from
// the dark beyond the edge, toward the destination (or, for a destination
// with a side to arrive on, as the Final Gateway has, from that side).
// Escape (or the status bar's Skip) hurries on to the drop out. Reduced
// motion: no rush of stars — the tunnel closes, then clears around the ship
// already at rest at the destination.

const J = {
  appear: [0, 0.5],
  accelerate: [0.15, 1.0],
  close: [0.05, 0.6],
  surge: [0.6, 1.3],
  cruiseUntil: 1.9,
  stop: 4.2,
  // The drop out: the arrival's last 2.3 s, to the frame.
  reveal: [2.1, 3.5],
  fadeStars: [2.9, 4.0],
  settle: [1.9, 4.0],
} as const satisfies Record<string, Span | number>;

const CALM = { close: [0, 0.45] as Span, reveal: [0.65, 1.65] as Span, stop: 1.7 };

type Jump = {
  destination: DestinationId;
  /** When it began (performance.now() ms); moved back to skip ahead. */
  start: number;
  spot: { x: number; z: number };
  /** Facing the destination on arrival. */
  heading: number;
  crossed: boolean;
  skip: boolean;
  calm: boolean;
};

/** Where and facing which way the ship arrives at a destination by jump. */
function arrivalAt(id: DestinationId) {
  const d = destinationById[id];
  const ox = d.position[0] - WORLD_CENTER[0];
  const oz = d.position[2] - WORLD_CENTER[2];
  const len = Math.hypot(ox, oz) || 1;
  // From far out beyond the destination, on the side away from the centre.
  return parkingSpot({ x: d.position[0] + (ox / len) * 1000, z: d.position[2] + (oz / len) * 1000 }, d);
}

export default function HyperspaceJump() {
  const travel = useWorld((s) => s.travel);
  const remaining = useMemo(() => distanceTable(J), []);
  const jump = useRef<Jump | null>(null);

  /** Along the line of arrival, `distance` short of the parking spot, facing it. */
  const place = (j: Jump, distance: number) => {
    ship.x = j.spot.x - forwardX(ship.heading) * distance;
    ship.z = j.spot.z - forwardZ(ship.heading) * distance;
    ship.vx = ship.vz = ship.yawRate = 0;
  };

  const cross = (j: Jump) => {
    if (j.crossed) return;
    j.crossed = true;
    ship.heading = ship.heading + wrapAngle(j.heading - ship.heading);
    shipOverride.altitude = 0;
  };

  /** Levels back to rest, the universe drawn, the ship handed back. */
  const settle = () => {
    Object.assign(director.hyperspace, { speed: 0, veil: 0, stars: 0, glow: 0, near: 0 });
    director.worldHidden = false;
    ship.boosting = false;
    shipOverride.active = false;
    shipOverride.thrust = 0;
    shipOverride.lead = 0;
  };

  const finish = (j: Jump) => {
    cross(j);
    place(j, 0);
    ship.speed = 0;
    settle();
    director.snapFollow = true;
    jump.current = null;
    useWorld.getState().arrive();
  };

  useEffect(() => {
    if (!travel?.jump) {
      // Ended some other way mid-jump (the universe was left): put everything back.
      if (jump.current) {
        jump.current = null;
        settle();
      }
      return;
    }
    const { spot, heading } = arrivalAt(travel.destination);
    ship.vx = ship.vz = ship.yawRate = 0;
    shipOverride.active = true;
    shipOverride.thrust = 0.3;
    jump.current = {
      destination: travel.destination,
      start: performance.now(),
      spot,
      heading,
      crossed: false,
      skip: false,
      calm: useWorld.getState().reducedMotion,
    };
  }, [travel]);

  useEffect(() => {
    jumpControls.skip = () => {
      if (jump.current) jump.current.skip = true;
    };
    return () => {
      jumpControls.skip = () => {};
      if (jump.current) {
        jump.current = null;
        settle();
      }
    };
  }, []);

  useFrame(() => {
    const j = jump.current;
    if (!j) return;
    let t = (performance.now() - j.start) / 1000;

    if (j.calm) {
      if (t >= CALM.stop) return finish(j);
      const closing = t < CALM.close[1];
      const veil = closing ? easeInOut(span(t, CALM.close)) : 1 - easeInOut(span(t, CALM.reveal));
      Object.assign(director.hyperspace, { speed: 0, stars: 0, glow: 0, veil, near: closing ? 1 : 0 });
      director.worldHidden = !closing && t < CALM.reveal[0];
      if (!closing) {
        cross(j);
        place(j, 0);
        director.snapFollow = true;
      }
      ship.speed = 0;
      shipOverride.thrust = 0.3;
      return;
    }

    // Hurrying along: once the tunnel has closed, straight on to the drop out.
    if (j.skip && t >= J.close[1] && t < J.reveal[0]) {
      j.start -= (J.reveal[0] - t) * 1000;
      t = J.reveal[0];
    }
    if (t >= J.stop) return finish(j);

    const speed = speedAt(J, t);
    const closing = t < J.close[1];
    Object.assign(director.hyperspace, {
      speed,
      stars: easeInOut(span(t, J.appear)) * (1 - easeInOut(span(t, J.fadeStars))),
      glow: speed * speed,
      veil: closing ? easeInOut(span(t, J.close)) : 1 - easeInOut(span(t, J.reveal)),
      near: closing ? 1 : 0,
    });
    director.worldHidden = !closing && t < J.reveal[0];
    // Surging ahead into hyperspace; the camera catches up as it slows.
    shipOverride.lead = t < J.cruiseUntil ? LEAD_EMERGED * easeInOut(span(t, J.surge)) : LEAD_EMERGED * (1 - easeOut2(span(t, J.settle)));
    if (!closing) {
      // Out of sight now: on the line of arrival, held at the start of the
      // drop out until it begins (nothing passes by unseen on the way).
      cross(j);
      place(j, remaining(Math.max(t, J.reveal[0])));
      director.snapFollow = true;
    }
    // Engines: spooling up, roaring through hyperspace, easing off.
    ship.speed = speed * 26;
    ship.boosting = speed > 0.4;
    shipOverride.thrust = 0.3 + 0.7 * speed;
  });

  return null;
}

"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";
import { destinationById, WORLD_BOUNDS } from "@/explore/data/destinations";
import { headingAlong, planRoute, sampleRoute, wrapAngle, type Route } from "@/explore/lib/autopilot";
import { director } from "@/explore/lib/director";
import { ship, shipOverride } from "@/explore/lib/ship";
import { forwardX, forwardZ, SHIP } from "@/explore/lib/shipPhysics";
import { useWorld } from "@/explore/store/world";

/**
 * Flies the ship to a destination chosen on the map.
 *
 * The ship lifts off along its nose, arcs above the star chart (clearing every
 * landmark), and settles just outside the destination facing it — then the
 * store's `arrive()` opens the panel if one was asked for. GSAP drives the
 * trip's progress with an ease-in-out, so it accelerates and slows naturally;
 * banking, engine glow, exhaust and the wings' boost sweep all follow from
 * the speed and turn rate written here.
 *
 * Fast travel (`travel.jump`, for systems already visited) skips the flight:
 * a short lunge into a flash of light, out of which the ship arrives.
 *
 * Choosing somewhere else mid-trip re-plans from where the ship is. Any
 * flight key cancels (see useInteractionKeys): the ship keeps its momentum and
 * the controls are yours. Reduced motion: no flight — the ship is simply
 * placed at the destination and the camera cuts to it.
 */
/** Fast travel: seconds into the flash, and back out of it at the destination. */
const JUMP_IN = 0.6;
const JUMP_OUT = 1.1;

export default function Autopilot() {
  const travel = useWorld((s) => s.travel);
  const tween = useRef<gsap.core.Animation | null>(null);
  const progress = useRef({ t: 0 });
  const last = useRef({ x: 0, z: 0, y: 0, heading: 0, time: 0 });

  useEffect(() => {
    if (!travel) {
      // Cancelled mid-trip: hand the ship back with its momentum.
      if (tween.current) {
        tween.current.kill();
        tween.current = null;
        const along = ship.vx * forwardX(ship.heading) + ship.vz * forwardZ(ship.heading);
        ship.speed = Math.max(0, Math.min(along, SHIP.maxSpeed));
        ship.boosting = false;
        ship.yawRate = 0;
        shipOverride.active = false;
        shipOverride.thrust = 0;
        if (director.warp > 0) gsap.to(director, { warp: 0, duration: 0.4, overwrite: "auto" });
      }
      return;
    }

    tween.current?.kill();
    const route: Route = planRoute(
      { x: ship.x, z: ship.z, heading: ship.heading },
      destinationById[travel.destination],
      { cx: WORLD_BOUNDS.cx, cz: WORLD_BOUNDS.cz, radius: WORLD_BOUNDS.soft - 2 },
    );

    const land = () => {
      ship.x = route.p3.x;
      ship.z = route.p3.z;
      ship.heading = ship.heading + wrapAngle(route.finalHeading - ship.heading);
      ship.vx = ship.vz = ship.speed = ship.yawRate = 0;
      ship.boosting = false;
      shipOverride.active = false;
      shipOverride.thrust = 0;
      tween.current = null;
      useWorld.getState().arrive();
    };

    if (useWorld.getState().reducedMotion) {
      shipOverride.altitude = 0;
      director.snapFollow = true;
      land();
      return;
    }

    // Fast travel: the engines spool up and the view stretches into a flash
    // of light; the ship comes out of it at the destination.
    if (travel.jump) {
      shipOverride.active = true;
      const fx = { lunge: 0 };
      const start = { x: ship.x, z: ship.z };
      const tl = gsap.timeline();
      tl.to(director, { warp: 1, duration: JUMP_IN, ease: "power2.in", overwrite: "auto" }, 0);
      tl.to(
        fx,
        {
          lunge: 1,
          duration: JUMP_IN,
          ease: "power3.in",
          onUpdate: () => {
            // A short lunge along the nose as the jump begins.
            ship.x = start.x + forwardX(ship.heading) * fx.lunge * 14;
            ship.z = start.z + forwardZ(ship.heading) * fx.lunge * 14;
            ship.speed = 12 + fx.lunge * 60;
            ship.boosting = true;
            shipOverride.thrust = 1;
          },
        },
        0,
      );
      tl.call(
        () => {
          shipOverride.altitude = 0;
          director.snapFollow = true;
          land();
        },
        undefined,
        JUMP_IN,
      );
      tl.to(director, { warp: 0, duration: JUMP_OUT, ease: "power2.out" }, JUMP_IN);
      tween.current = tl;
      return;
    }

    shipOverride.active = true;
    progress.current.t = 0;
    last.current = { x: ship.x, z: ship.z, y: shipOverride.altitude, heading: ship.heading, time: performance.now() };
    const startLift = shipOverride.altitude;

    tween.current = gsap.to(progress.current, {
      t: 1,
      duration: route.duration,
      ease: "power2.inOut",
      onUpdate: () => {
        const t = progress.current.t;
        const p = sampleRoute(route, t);
        const now = performance.now();
        const dt = Math.max((now - last.current.time) / 1000, 1e-3);
        const heading = headingAlong(p.tx, p.tz, ship.heading);

        ship.vx = (p.x - last.current.x) / dt;
        ship.vz = (p.z - last.current.z) / dt;
        ship.speed = Math.hypot(ship.vx, ship.vz);
        ship.yawRate = (heading - last.current.heading) / dt;
        ship.x = p.x;
        ship.z = p.z;
        ship.heading = heading;
        // Fast enough mid-trip: the wings sweep back and the camera widens, as on boost.
        ship.boosting = ship.speed > SHIP.maxSpeed * 1.3;
        shipOverride.altitude = p.y + startLift * (1 - t);
        shipOverride.thrust = Math.min(1, 0.35 + ship.speed / 25);

        last.current = { x: p.x, z: p.z, y: p.y, heading, time: now };
      },
      onComplete: land,
    });
  }, [travel]);

  useEffect(
    () => () => {
      tween.current?.kill();
    },
    [],
  );

  return null;
}

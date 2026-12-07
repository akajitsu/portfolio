"use client";

import { useFrame } from "@react-three/fiber";
import { useRef, useState } from "react";
import * as THREE from "three";
import Particles, { type ParticlesApi } from "@/explore/components/experience/primitives/Particles";
import ShipModel, { ENGINE, type ShipParts } from "@/explore/components/experience/ship/ShipModel";
import { WORLD_BOUNDS } from "@/explore/data/destinations";
import { regions } from "@/explore/data/regions";
import { useShipControls } from "@/explore/hooks/useShipControls";
import { getColliders } from "@/explore/lib/colliders";
import { director } from "@/explore/lib/director";
import { cruiseFactor } from "@/explore/lib/regionMath";
import { FLIGHT_ALTITUDE, pilotInput, ship, shipOverride, spawnShipOnce } from "@/explore/lib/ship";
import { SHIP, stepShip } from "@/explore/lib/shipPhysics";
import { clamp } from "@/explore/lib/utils";
import { selectPiloting, useWorld } from "@/explore/store/world";

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const tmp = new THREE.Vector3();
/** Hot pink-white at the nozzle, magenta, fading to violet. */
const EXHAUST_COLORS = { hot: "#ffe3f6", warm: "#ff4fc8", cool: "#8a5cff" };

/**
 * The player's ship: runs the flight model each frame, places the model, and
 * drives everything that makes it feel alive — banking into turns, nose lift
 * under acceleration, an idle float, and twin engines whose magenta glow,
 * light on the hull and pink exhaust all follow the throttle and flare on
 * boost.
 */
export default function Spaceship() {
  // Flight controls are live only while exploring with no panel open.
  useShipControls(useWorld(selectPiloting));
  const reducedMotion = useWorld((s) => s.reducedMotion);
  const quality = useWorld((s) => s.quality);

  // Spawn before the first frame (the camera reads the ship on its first frame).
  // Once per visit: if the 3D view restarts, the ship stays where it was.
  useState(() => {
    spawnShipOnce();
    return null;
  });

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const parts = useRef<ShipParts>({}).current;
  const exhaust = useRef<ParticlesApi>(null);
  const fx = useRef({ clock: 0, bank: 0, pitch: 0, prevSpeed: 0, prevAltitude: 0, emitDebt: 0, thrust: 0, boost: 0, side: 0 }).current;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    // A filmed flight moves the ship first, so everything this frame sees where it is.
    shipOverride.drive?.(dt);
    // During a scripted sequence the sequence places the ship; otherwise fly.
    // Between systems the ship may cruise much faster (lib/regionMath.ts).
    if (!shipOverride.active) stepShip(ship, pilotInput, delta, getColliders(), WORLD_BOUNDS, cruiseFactor(regions, ship.x, ship.z));

    if (!root.current || !body.current) return;
    // Parked on a planet's surface (the planet draws its own, landed).
    root.current.visible = !director.onPlanet;
    if (director.onPlanet) return;
    // After an autopilot arc, settle back down to the flight altitude.
    if (!shipOverride.active && shipOverride.altitude !== 0) {
      shipOverride.altitude *= Math.exp(-2.5 * dt);
      if (Math.abs(shipOverride.altitude) < 0.01) shipOverride.altitude = 0;
    }
    const climb = (shipOverride.altitude - fx.prevAltitude) / Math.max(dt, 1e-3);
    fx.prevAltitude = shipOverride.altitude;
    root.current.position.set(ship.x - Math.sin(ship.heading) * shipOverride.lead, FLIGHT_ALTITUDE + shipOverride.altitude, ship.z - Math.cos(ship.heading) * shipOverride.lead);
    root.current.rotation.y = ship.heading;

    fx.clock += dt;
    const motion = reducedMotion ? 0.25 : 1;
    const speedN = Math.abs(ship.speed) / SHIP.maxSpeed;

    // Bank into turns (more at speed), lift the nose when accelerating.
    const bankTarget = clamp(ship.yawRate * (0.2 + 0.16 * Math.min(speedN, 1.5)), -0.55, 0.55) * (reducedMotion ? 0.5 : 1);
    fx.bank += (bankTarget - fx.bank) * ease(5, dt);
    const accel = (ship.speed - fx.prevSpeed) / Math.max(dt, 1e-3);
    fx.prevSpeed = ship.speed;
    // Nose up when accelerating or climbing, down when braking or descending.
    fx.pitch += (clamp(accel * 0.01 + climb * 0.04, -0.2, 0.2) - fx.pitch) * ease(4, dt);
    const bob = (Math.sin(fx.clock * 1.7) * 0.08 + Math.sin(fx.clock * 0.9 + 1) * 0.04) * motion;
    body.current.rotation.set(fx.pitch + shipOverride.pitch, 0, fx.bank + shipOverride.roll);
    body.current.position.y = bob;

    // Engine response: thrust follows throttle and speed; boost on top.
    const thrustTarget = shipOverride.active ? shipOverride.thrust : clamp(Math.max(speedN, pilotInput.throttle > 0 ? 0.65 : 0), 0, 1);
    fx.thrust += (thrustTarget - fx.thrust) * ease(6, dt);
    fx.boost += ((ship.boosting ? 1 : 0) - fx.boost) * ease(ship.boosting ? 8 : 3, dt);

    // Twin engines: nozzles brighten (and bloom) with thrust, flare on boost,
    // and their magenta light washes over the rear of the hull.
    const flicker = 1 + Math.sin(fx.clock * 31) * 0.04 + Math.sin(fx.clock * 17.3) * 0.03;
    if (parts.nozzles) parts.nozzles.uniforms.uIntensity.value = (1.05 + fx.thrust * 1.3 + fx.boost * 2.2) * flicker;
    if (parts.body) parts.body.uniforms.uEngine.value = (0.35 + fx.thrust * 0.75 + fx.boost * 1.1) * flicker;
    for (const g of [parts.glowL, parts.glowR]) {
      const m = g?.material as THREE.ShaderMaterial | undefined;
      if (!m) continue;
      m.uniforms.uIntensity.value = (0.3 + fx.thrust * 0.55 + fx.boost * 1.2) * flicker;
      m.uniforms.uSize.value = 1.3 + fx.thrust * 0.6 + fx.boost * 1.4;
    }
    // Wingtip lights blink (steady with reduced motion).
    parts.navs?.color.copy(ENGINE.nav).multiplyScalar(reducedMotion ? 1.5 : Math.sin(fx.clock * 3.1) > 0.7 ? 2.6 : 0.6);

    // Exhaust: a gentle idle trickle, a steady stream under thrust, a burst on
    // boost — alternating between the two pods.
    const api = exhaust.current;
    // (Not while still arriving out of hyperspace: left behind at that speed,
    // the puffs would rush past the camera.)
    const arriving = shipOverride.lead > 0.5 || director.hyperspace.speed > 0.02;
    if (api && parts.exhaustL && parts.exhaustR && !arriving) {
      api.setTime(fx.clock);
      fx.emitDebt += (10 + fx.thrust * 50 + fx.boost * 80) * dt;
      const bx = Math.sin(ship.heading);
      const bz = Math.cos(ship.heading);
      while (fx.emitDebt >= 1) {
        fx.emitDebt -= 1;
        fx.side = 1 - fx.side;
        (fx.side ? parts.exhaustR : parts.exhaustL).getWorldPosition(tmp);
        const push = 1.8 + Math.random() * 1.4 + fx.boost * 3.5;
        api.emit(
          tmp.x + (Math.random() - 0.5) * 0.12,
          tmp.y + (Math.random() - 0.5) * 0.12,
          tmp.z + (Math.random() - 0.5) * 0.12,
          bx * push + ship.vx * 0.35 + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.4,
          bz * push + ship.vz * 0.35 + (Math.random() - 0.5) * 0.5,
          0.35 + Math.random() * 0.35 + fx.boost * 0.4,
          0.15 + Math.random() * 0.11 + fx.boost * 0.16,
        );
      }
    }
  });

  return (
    <>
      <group ref={root}>
        <group ref={body}>
          <ShipModel parts={parts} />
        </group>
      </group>
      <Particles ref={exhaust} count={quality === "low" ? 90 : 180} colors={EXHAUST_COLORS} renderOrder={1000} />
    </>
  );
}

"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, lazy, useEffect, useRef, type ComponentType, type LazyExoticComponent } from "react";
import { planets, type PlanetSceneProps } from "@/explore/data/planets";
import { approachRadius, worldById, worldCenter } from "@/explore/data/worlds";
import { director } from "@/explore/lib/director";
import { planetVeil } from "@/explore/lib/planetVeil";
import { FLIGHT_ALTITUDE, resetShip, ship, shipHeight, shipOverride } from "@/explore/lib/ship";
import { explorer, releaseWalk } from "@/explore/planets/core/runtime";
import { useWorld, type PlanetId } from "@/explore/store/world";

/** Seconds of the ship's descent toward the planet. */
const LANDING = 2.1;
/** The warm light closes in over the last part of the descent. */
const VEIL_IN = 0.9;
/** …and opens again once the planet (or space) is ready. */
const VEIL_OUT = 1.1;
/** Boarding: the explorer steps in and the light closes. */
const BOARDING = 1.0;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Landing on a planet and taking off again, without leaving the page:
 *
 *  landing   The ship turns toward the planet and descends to its near side
 *            (the chase camera follows); a warm light closes in.
 *  arriving  Behind the light the universe is put away, the ship parked, and
 *            the planet's surface loads and compiles (its own code chunk).
 *  exploring The light opens on the explorer beside the landed ship.
 *  leaving   The explorer boards; the light closes; space comes back with
 *            the ship just outside the planet, facing away, ready to fly.
 *
 * Everything else (what's discovered and visited, settings, sound) is kept.
 */
export default function PlanetTransition() {
  const run = useRef({
    stage: null as string | null,
    t: 0,
    from: { x: 0, z: 0, heading: 0, altitude: 0 },
    /** Where the ship was before landing: it leaves on that side. */
    side: { x: 0, z: 1 },
    revealing: 0,
  }).current;

  // Leaving /explore mid-planet: put everything back for the next visit.
  useEffect(
    () => () => {
      director.onPlanet = false;
      director.worldHidden = false;
      shipOverride.active = false;
      planetVeil.set(0);
      releaseWalk();
    },
    [],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = useWorld.getState();
    const surface = s.surface;
    const stage = surface?.stage ?? null;
    if (stage !== run.stage) {
      run.stage = stage;
      run.t = 0;
      if (stage === "landing" && surface) start(surface.planet);
    }
    run.t += dt;

    if (!surface) {
      // Back in space: the light opens.
      if (run.revealing > 0) {
        run.revealing = Math.max(0, run.revealing - dt / VEIL_OUT);
        planetVeil.set(smooth(0, 1, run.revealing));
      }
      return;
    }
    const world = worldById[planets[surface.planet].world];
    const c = worldCenter(world);

    if (stage === "landing") {
      const k = easeInOut(Math.min(1, run.t / LANDING));
      // The near side of the planet, just above its surface.
      const tx = c[0] + run.side.x * (world.radius + 1.8);
      const tz = c[2] + run.side.z * (world.radius + 1.8);
      const px = ship.x;
      const pz = ship.z;
      ship.x = run.from.x + (tx - run.from.x) * k;
      ship.z = run.from.z + (tz - run.from.z) * k;
      ship.speed = Math.min(20, Math.hypot(ship.x - px, ship.z - pz) / Math.max(dt, 1e-3));
      // Nose toward the planet; down to its equator.
      const face = Math.atan2(run.side.x, run.side.z);
      ship.heading = run.from.heading + wrap(face - run.from.heading) * Math.min(1, k * 1.6);
      shipOverride.altitude = run.from.altitude + (c[1] - FLIGHT_ALTITUDE - run.from.altitude) * k;
      shipOverride.thrust = 0.4 + 0.6 * (1 - k);
      planetVeil.set(smooth(LANDING - VEIL_IN, LANDING, run.t));
      if (run.t >= LANDING) {
        planetVeil.set(1);
        director.worldHidden = true;
        director.onPlanet = true;
        ship.speed = 0;
        s.setSurfaceStage("arriving");
      }
    } else if (stage === "arriving") {
      planetVeil.set(1);
    } else if (stage === "exploring") {
      planetVeil.set(1 - smooth(0, VEIL_OUT, run.t));
    } else if (stage === "leaving") {
      explorer.fade = smooth(0.05, 0.6, run.t);
      planetVeil.set(smooth(0.2, BOARDING, run.t));
      if (run.t >= BOARDING + 0.1) {
        planetVeil.set(1);
        finish(surface.planet);
        run.revealing = 1;
        s.returnToSpace();
      }
    }
  });

  /** The landing starts: note where the ship was, take the controls. */
  function start(planet: PlanetId) {
    const world = worldById[planets[planet].world];
    const c = worldCenter(world);
    let dx = ship.x - c[0];
    let dz = ship.z - c[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    run.side = { x: dx, z: dz };
    run.from = { x: ship.x, z: ship.z, heading: ship.heading, altitude: shipHeight() - FLIGHT_ALTITUDE };
    shipOverride.active = true;
    planetVeil.title(planets[planet].name, planets[planet].tagline);
  }

  /** Back to space: the ship just outside the planet, on the side it came from, facing away. */
  function finish(planet: PlanetId) {
    const world = worldById[planets[planet].world];
    const c = worldCenter(world);
    const out = approachRadius(world) + 4;
    const x = c[0] + run.side.x * out;
    const z = c[2] + run.side.z * out;
    resetShip(x, z, Math.atan2(-run.side.x, -run.side.z));
    shipOverride.active = false;
    shipOverride.altitude = 0;
    shipOverride.thrust = 0;
    director.onPlanet = false;
    director.worldHidden = false;
    director.snapFollow = true;
    explorer.fade = 0;
    releaseWalk();
    planetVeil.title("", "");
  }

  return <PlanetHost />;
}

const scenes = new Map<PlanetId, LazyExoticComponent<ComponentType<PlanetSceneProps>>>();

/** The planet's surface, loaded on landing (its own code chunk) and gone on leaving. */
function PlanetHost() {
  const surface = useWorld((s) => s.surface);
  if (!surface || surface.stage === "landing") return null;
  let Scene = scenes.get(surface.planet);
  if (!Scene) {
    Scene = lazy(planets[surface.planet].load);
    scenes.set(surface.planet, Scene);
  }
  return (
    <Suspense fallback={null}>
      <Scene
        onReady={() => {
          const s = useWorld.getState();
          if (s.surface?.stage === "arriving") s.setSurfaceStage("exploring");
        }}
      />
    </Suspense>
  );
}

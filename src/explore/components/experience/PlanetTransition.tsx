"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, lazy, useEffect, useRef, type ComponentType, type LazyExoticComponent } from "react";
import * as THREE from "three";
import { planets, type PlanetSceneProps } from "@/explore/data/planets";
import { approachRadius, worldById, worldCenter } from "@/explore/data/worlds";
import { cine, cutsceneControls } from "@/explore/lib/cine";
import { director } from "@/explore/lib/director";
import { planetVeil } from "@/explore/lib/planetVeil";
import { FLIGHT_ALTITUDE, resetShip, ship, shipHeight, shipOverride } from "@/explore/lib/ship";
import { cutscene, explorer, releaseWalk } from "@/explore/planets/core/runtime";
import { useWorld, type PlanetId } from "@/explore/store/world";

/** Seconds swinging round the planet into orbit… */
const ORBIT = 3.6;
/** …and diving down into its clouds. */
const DIVE = 1.7;
/** Leaving: out of the clouds and away from the planet. */
const EMERGE = 2.8;
/** Reduced motion: the clouds simply fade in or out. */
const FADE = 0.7;
/** How far round the planet the orbit swings (radians). */
const SWING = 3.4;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const fwd = new THREE.Vector3();

function bezier(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number) {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u * u)
    .addScaledVector(b, 3 * u * u * t)
    .addScaledVector(c, 3 * u * t * t)
    .addScaledVector(d, t * t * t);
}

/**
 * Landing on a planet and taking off again, without leaving the page — filmed:
 *
 *  landing    The ship swings into orbit round the planet (a wide shot, the
 *             planet and the ship sweeping round it), then dives (the camera
 *             chasing) down into its clouds.
 *  arriving   Behind the clouds the universe is put away and the planet's
 *             surface loads and compiles (its own code chunk).
 *  descending (The planet's own Cutscene: out of the clouds, the ship comes
 *  leaving     down and lands, the explorer steps out; and later back aboard,
 *              lift-off, up into the clouds.)
 *  departing  Space again: the ship bursts out of the planet's clouds and
 *             climbs away, and the usual follow camera takes over.
 *
 * Skippable (Escape, Enter, Space, or Skip). With reduced motion the clouds
 * simply fade in and out. Everything else (what's discovered and visited,
 * settings, sound) is kept.
 */
export default function PlanetTransition() {
  const run = useRef({
    stage: null as string | null,
    t: 0,
    plain: false,
    /** The side of the planet the ship came from (it leaves that way). */
    side: { x: 0, z: 1 },
    from: { heading: 0 },
    // The orbit: round the centre from angle a0 (radius r0, height y0) by `dir`.
    c: new THREE.Vector3(),
    R: 9,
    a0: 0,
    r0: 20,
    y0: 0,
    dir: 1,
    // The dive (and the climb out): a curve from b0 to b3.
    b0: new THREE.Vector3(),
    b1: new THREE.Vector3(),
    b2: new THREE.Vector3(),
    b3: new THREE.Vector3(),
    pos: new THREE.Vector3(),
    prev: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    heading: 0,
    pitch: 0,
    roll: 0,
    camWide: new THREE.Vector3(),
    camLook: new THREE.Vector3(),
  }).current;

  // Leaving /explore mid-planet: put everything back for the next visit.
  useEffect(
    () => () => {
      director.onPlanet = false;
      director.worldHidden = false;
      shipOverride.active = false;
      shipOverride.drive = null;
      shipOverride.pitch = shipOverride.roll = 0;
      cine.blend = 0;
      cutscene.active = false;
      cutsceneControls.skip = null;
      cutsceneControls.queued = false;
      planetVeil.set(0);
      planetVeil.cinema(0);
      planetVeil.caption(0);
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
      const was = run.stage;
      run.stage = stage;
      run.t = 0;
      if (stage === "landing" && surface) startLanding(surface.planet, s.reducedMotion);
      else if (stage === "departing" && surface) startDeparting(surface.planet, s.reducedMotion);
      else if (stage === "arriving") {
        cutsceneControls.skip = null;
        shipOverride.drive = null;
      } else if (stage === null && was === "departing") finish();
    }
  });

  // ── Landing: into orbit, then down into the clouds ──

  /** Where the orbit has the ship at τ (0…1 of the orbit). */
  function orbitAt(out: THREE.Vector3, tau: number) {
    const t = clamp01(tau);
    const a = run.a0 + run.dir * SWING * (2 * t * t - t * t * t);
    const r = run.r0 + (run.R * 1.2 - run.r0) * smooth(0, 1, Math.min(1, t * 1.5));
    const y = run.y0 + (run.c.y + run.R * 0.75 - run.y0) * smooth(0, 1, t);
    return out.set(run.c.x + Math.cos(a) * r, y, run.c.z + Math.sin(a) * r);
  }

  /** The whole landing flight: the orbit, then the dive (t in seconds). */
  function landingAt(out: THREE.Vector3, t: number) {
    if (t <= ORBIT) return orbitAt(out, t / ORBIT);
    return bezier(out, run.b0, run.b1, run.b2, run.b3, clamp01((t - ORBIT) / DIVE));
  }

  function startLanding(planet: PlanetId, reduced: boolean) {
    const def = planets[planet];
    const world = worldById[def.world];
    const c = worldCenter(world);
    run.c.set(c[0], c[1], c[2]);
    run.R = world.radius;
    let dx = ship.x - c[0];
    let dz = ship.z - c[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    run.side = { x: dx, z: dz };
    run.from.heading = ship.heading;
    run.a0 = Math.atan2(dz, dx);
    run.r0 = len;
    run.y0 = shipHeight();
    // Round the way the ship is already facing.
    const fx = -Math.sin(ship.heading);
    const fz = -Math.cos(ship.heading);
    run.dir = fx * -Math.sin(run.a0) + fz * Math.cos(run.a0) >= 0 ? 1 : -1;
    // The dive: on from the orbit's end, curving in to a point ahead on the upper side of the planet.
    orbitAt(run.b0, 1);
    orbitAt(v1, 1 - 1e-3);
    const speed = v2.subVectors(run.b0, v1).multiplyScalar(1 / (1e-3 * ORBIT));
    run.b1.copy(run.b0).addScaledVector(speed, DIVE / 3);
    const aEnd = run.a0 + run.dir * SWING;
    const aT = aEnd + run.dir * 0.55;
    const phi = 0.3;
    v1.set(Math.cos(aT) * Math.cos(phi), Math.sin(phi), Math.sin(aT) * Math.cos(phi));
    run.b3.copy(run.c).addScaledVector(v1, run.R);
    run.b2.copy(run.c).addScaledVector(v1, run.R * 1.75);
    run.pos.set(ship.x, run.y0, ship.z);
    run.prev.copy(run.pos);
    run.heading = ship.heading;
    run.pitch = run.roll = 0;
    run.plain = reduced;

    ship.yawRate = 0;
    shipOverride.active = true;
    shipOverride.lead = 0;
    planetVeil.title(def.name, def.tagline);
    planetVeil.tint(def.clouds);
    planetVeil.setPlain(reduced);
    planetVeil.caption(0);
    cine.pos.copy(run.pos);
    cine.look.copy(run.c);
    cine.blend = 0;
    cutsceneControls.queued = false;
    cutsceneControls.skip = () => {
      // Straight into the clouds.
      run.t = reduced ? FADE : ORBIT + DIVE;
    };
    shipOverride.drive = (dt) => landing(dt);
  }

  function landing(dt: number) {
    const s = useWorld.getState();
    if (s.surface?.stage !== "landing") return;
    run.t += dt;
    const t = run.t;
    cine.clock = t;
    if (run.plain) {
      // Reduced motion: the ship waits; the clouds fade in.
      planetVeil.set(smooth(0, FADE, t));
      if (t >= FADE) intoClouds();
      return;
    }
    const end = ORBIT + DIVE;
    const k = Math.min(t, end);
    run.prev.copy(run.pos);
    landingAt(run.pos, k);
    // Which way it's going (from the path itself, so the nose always leads).
    landingAt(v1, Math.max(0, k - 0.02));
    landingAt(v2, Math.min(end, k + 0.02));
    run.vel.subVectors(v2, v1).multiplyScalar(1 / 0.04);
    const flat = Math.hypot(run.vel.x, run.vel.z);
    if (flat > 0.05) {
      const want = Math.atan2(-run.vel.x, -run.vel.z);
      // From where it pointed, turning onto the path over the first moments.
      const h = run.from.heading + wrap(want - run.from.heading) * smooth(0, 0.9, t);
      const yawRate = wrap(h - run.heading) / Math.max(dt, 1e-3);
      run.heading = h;
      run.roll += (THREE.MathUtils.clamp(yawRate * 0.2, -0.45, 0.45) - run.roll) * ease(4, dt);
    }
    run.pitch += (THREE.MathUtils.clamp(Math.atan2(run.vel.y, flat), -0.9, 0.5) * smooth(0, 0.9, t) - run.pitch) * ease(5, dt);

    ship.x = run.pos.x;
    ship.z = run.pos.z;
    ship.vx = run.vel.x;
    ship.vz = run.vel.z;
    ship.speed = Math.min(30, run.vel.length());
    ship.heading = run.heading;
    ship.yawRate = 0;
    shipOverride.altitude = run.pos.y - FLIGHT_ALTITUDE;
    shipOverride.pitch = run.pitch;
    shipOverride.roll = run.roll;
    shipOverride.thrust = t < ORBIT ? 0.55 + 0.2 * smooth(0, ORBIT, t) : 1;

    // The shots: wide while it swings round (the camera turning after it, the planet and the ship in frame),
    // then chasing it down.
    // (On a tall screen, a phone held upright, the wide shot stands further back and looks nearer the
    // planet's middle, so the planet and the ship both still fit across it.)
    const tall = clamp01((1.3 - window.innerWidth / Math.max(1, window.innerHeight)) / 0.8);
    const tau = clamp01(t / ORBIT);
    const aCam = run.a0 + run.dir * (SWING * (2 * tau * tau - tau * tau * tau) * 0.78 - 0.75);
    const rc = run.R * 3.1 * (1 + tall * 1.05);
    run.camWide.set(run.c.x + Math.cos(aCam) * rc, run.c.y + run.R * 1.05 * (1 + tall * 0.6), run.c.z + Math.sin(aCam) * rc);
    run.camLook.copy(run.c).lerp(run.pos, 0.55 - tall * 0.2);
    fwd.copy(run.vel).normalize();
    v1.copy(run.pos).addScaledVector(fwd, -6.2);
    v1.y += 1.9;
    v2.copy(run.pos).addScaledVector(fwd, 8);
    const chase = smooth(ORBIT - 0.8, ORBIT + 0.45, t);
    cine.pos.copy(run.camWide).lerp(v1, chase);
    cine.look.copy(run.camLook).lerp(v2, chase);
    cine.fov = 46 + tall * 6 + chase * (14 - tall * 4);
    cine.blend = smooth(0, 1.1, t);
    planetVeil.cinema(smooth(0, 0.8, t));

    // Into the clouds: thicker the nearer the planet, nothing but cloud at its surface.
    const d = run.pos.distanceTo(run.c);
    planetVeil.stream(1.9);
    planetVeil.set(t < ORBIT ? 0 : Math.max(smooth(run.R * 1.5, run.R * 1.02, d), smooth(end - 0.35, end, t)));
    if (t >= end) intoClouds();
  }

  /** Nothing but cloud: put the universe away and load the planet. */
  function intoClouds() {
    planetVeil.set(1);
    director.worldHidden = true;
    director.onPlanet = true;
    ship.speed = 0;
    ship.vx = ship.vz = 0;
    shipOverride.drive = null;
    shipOverride.pitch = shipOverride.roll = 0;
    shipOverride.thrust = 0.4;
    useWorld.getState().setSurfaceStage("arriving");
  }

  // ── Departing: out of the clouds and away ──

  function startDeparting(planet: PlanetId, reduced: boolean) {
    const world = worldById[planets[planet].world];
    const c = worldCenter(world);
    run.c.set(c[0], c[1], c[2]);
    run.R = world.radius;
    run.plain = reduced;
    const { x: sx, z: sz } = run.side;
    const out = approachRadius(world) + 4;
    // From the planet's surface on the side it came in by, straight out, then levelling off facing away.
    v1.set(sx, 0.35, sz).normalize();
    run.b0.copy(run.c).addScaledVector(v1, run.R * 1.0);
    run.b1.copy(run.c).addScaledVector(v1, run.R * 2.1);
    run.b3.set(run.c.x + sx * out, FLIGHT_ALTITUDE, run.c.z + sz * out);
    run.b2.copy(run.b3).add(v2.set(-sx * 8, 0, -sz * 8));
    run.pos.copy(run.b0);
    run.prev.copy(run.b0);
    // Facing away from the planet: forward (−sin h, −cos h) along the side it leaves by.
    run.heading = Math.atan2(-sx, -sz);
    run.pitch = 0;
    run.roll = 0;

    // Space again (the planet's surface is put away behind the clouds).
    director.onPlanet = false;
    director.worldHidden = false;
    shipOverride.active = true;
    shipOverride.lead = 0;
    ship.yawRate = 0;
    explorer.fade = 0;
    releaseWalk();
    cutsceneControls.queued = false;
    cutsceneControls.skip = () => {
      run.t = reduced ? FADE : EMERGE;
    };
    if (reduced) {
      // The ship is simply there, outside the planet; the clouds fade.
      place(run.b3, run.heading);
      cine.blend = 0;
      director.snapFollow = true;
    } else depart(0);
    shipOverride.drive = (dt) => depart(dt);
  }

  function place(p: THREE.Vector3, heading: number) {
    ship.x = p.x;
    ship.z = p.z;
    ship.heading = wrap(heading);
    shipOverride.altitude = p.y - FLIGHT_ALTITUDE;
  }

  function depart(dt: number) {
    const s = useWorld.getState();
    if (s.surface?.stage !== "departing") return;
    const before = run.t;
    run.t += dt;
    const t = run.t;
    cine.clock = t;
    if (run.plain) {
      planetVeil.set(1 - smooth(0, FADE, t));
      if (t >= FADE) s.returnToSpace();
      return;
    }
    const k = easeOut(clamp01(t / EMERGE));
    bezier(run.pos, run.b0, run.b1, run.b2, run.b3, k);
    bezier(v1, run.b0, run.b1, run.b2, run.b3, Math.max(0, k - 0.01));
    bezier(v2, run.b0, run.b1, run.b2, run.b3, Math.min(1, k + 0.01));
    run.vel.subVectors(v2, v1);
    const flat = Math.hypot(run.vel.x, run.vel.z);
    if (flat > 1e-4) run.heading = Math.atan2(-run.vel.x, -run.vel.z);
    const climb = THREE.MathUtils.clamp(Math.atan2(run.vel.y, flat), -0.4, 0.8) * (1 - smooth(EMERGE - 0.8, EMERGE, t));
    run.pitch = dt > 0 ? run.pitch + (climb - run.pitch) * ease(6, dt) : climb;
    place(run.pos, run.heading);
    // Speed for the engines and the exhaust (the path slows as it levels off).
    const speed = dt > 0 ? run.pos.distanceTo(run.prev) / dt : 0;
    run.prev.copy(run.pos);
    fwd.copy(run.vel).normalize();
    ship.vx = fwd.x * speed;
    ship.vz = fwd.z * speed;
    ship.speed = Math.min(30, speed);
    ship.yawRate = 0;
    shipOverride.pitch = run.pitch;
    shipOverride.roll = 0;
    shipOverride.thrust = 1 - 0.55 * smooth(0, EMERGE, t);

    // The shot: ahead of it and to the side, looking back at it bursting out of the clouds with the planet
    // behind; then swinging round behind it as the usual follow camera takes over. (That camera starts
    // following only now, well clear of the planet: from its surface it would be caught inside it.)
    const HAND = EMERGE - 1.05;
    if (before < HAND && t >= HAND) director.snapFollow = true;
    // (Swinging round it, not cutting across it: the shot circles from ahead to the side, then on toward
    // behind as the follow camera takes over, so the blend between them never passes close by the ship.)
    v3.set(-fwd.z, 0, fwd.x).normalize();
    const turn = 0.53 + 0.92 * smooth(0.5, HAND, t) + 0.55 * smooth(HAND, EMERGE, t);
    const out = 9.9 - 0.9 * smooth(0.5, HAND, t);
    v1.copy(run.pos).addScaledVector(fwd, Math.cos(turn) * out).addScaledVector(v3, Math.sin(turn) * out);
    v1.y += 1.4 + smooth(0.5, EMERGE, t);
    v2.copy(run.pos).addScaledVector(fwd, -2.5 + 4.5 * smooth(0.5, EMERGE, t));
    cine.pos.copy(v1);
    cine.look.copy(v2);
    cine.fov = 54 - 4 * smooth(0, EMERGE, t);
    cine.blend = t < HAND ? 1 : 1 - smooth(HAND, EMERGE, t);
    planetVeil.stream(1.6);
    planetVeil.set(1 - smooth(0, 1.15, t));
    planetVeil.cinema(1 - smooth(EMERGE - 0.9, EMERGE, t));
    planetVeil.caption(0);
    if (t >= EMERGE) s.returnToSpace();
  }

  /** Back in space with the controls: the ship where the climb left it, facing away. */
  function finish() {
    shipOverride.drive = null;
    shipOverride.active = false;
    shipOverride.thrust = 0;
    shipOverride.pitch = shipOverride.roll = 0;
    const heading = ship.heading;
    const altitude = shipOverride.altitude;
    resetShip(ship.x, ship.z, heading);
    // (The flight altitude comes back by itself: the ship settles from any leftover lift.)
    shipOverride.altitude = altitude;
    cine.blend = 0;
    cutsceneControls.skip = null;
    cutsceneControls.queued = false;
    planetVeil.set(0);
    planetVeil.cinema(0);
    planetVeil.caption(0);
    planetVeil.title("", "");
    explorer.fade = 0;
    releaseWalk();
  }

  return <PlanetHost />;
}

const scenes = new Map<PlanetId, LazyExoticComponent<ComponentType<PlanetSceneProps>>>();

/** The planet's surface, loaded behind the clouds on landing (its own code chunk) and gone on leaving. */
function PlanetHost() {
  const surface = useWorld((s) => s.surface);
  if (!surface || surface.stage === "landing" || surface.stage === "departing") return null;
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
          if (s.surface?.stage === "arriving") s.setSurfaceStage("descending");
        }}
      />
    </Suspense>
  );
}

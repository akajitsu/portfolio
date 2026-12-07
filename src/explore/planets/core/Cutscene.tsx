"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cine, cutsceneControls } from "@/explore/lib/cine";
import { planetVeil } from "@/explore/lib/planetVeil";
import { shipOverride } from "@/explore/lib/ship";
import { SURFACE_ORIGIN, cameraRig, cutscene, explorer, heightAt, placeExplorer } from "@/explore/planets/core/runtime";
import { useWorld } from "@/explore/store/world";

// ─── Arriving on a planet, and leaving it, filmed ────────────────────────────
//
// Coming down: out of the clouds, high over the planet, the ship sweeps down
// toward its landing place, slows, hovers and settles; the explorer steps out
// beside it and walks a few steps, and the camera comes round behind them —
// the moment it's yours, the cutscene is over (the third-person camera takes
// over from exactly where this one is).
//
// Leaving: the explorer steps aboard, the engines come up, the ship lifts,
// tilts and climbs away into the sky, and the clouds close in.

/** The way down: out of the clouds, the swoop, the hover, touchdown (seconds). */
const D = { clear: 1.3, swoop: 3.4, settle: 4.4, out: 4.5, walk: 5.0 };
/** The way up: aboard, engines, lift, the climb, into the clouds. */
const U = { board: 0.9, spool: 1.2, hover: 2.0, climb: 4.6, clouds: 3.5 };
/** Reduced motion: the clouds just fade. */
const FADE = 0.7;
/** How high the ship rides over the ground when parked. */
const RIDE = 0.55;
const WALK = 3.1;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function bezier(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number) {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u * u)
    .addScaledVector(b, 3 * u * u * t)
    .addScaledVector(c, 3 * u * t * t)
    .addScaledVector(d, t * t * t);
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();

type Spot = { x: number; z: number; heading: number };

export default function Cutscene({ ship, spawn }: { ship: Spot; spawn: Spot }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const run = useRef({
    stage: null as string | null,
    t: 0,
    plain: false,
    skipped: false,
    // The ship's flight (planet coordinates).
    p0: new THREE.Vector3(),
    p1: new THREE.Vector3(),
    p2: new THREE.Vector3(),
    p3: new THREE.Vector3(),
    pos: new THREE.Vector3(),
    prev: new THREE.Vector3(),
    // The camera's move.
    c0: new THREE.Vector3(),
    c1: new THREE.Vector3(),
    c2: new THREE.Vector3(),
    c3: new THREE.Vector3(),
    cam: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fromCam: new THREE.Vector3(),
    fromLook: new THREE.Vector3(),
    fov: 55,
    /** Where the explorer steps out (beside the ship, on the side toward where they'll stand). */
    door: { x: 0, z: 0 },
    walkFrom: { x: 0, y: 0, z: 0 },
    /** Leaving: which side of the ship the camera watches from (the side it's already on). */
    camSide: 1,
    walkTime: 1,
    pitch: 0,
  }).current;

  // The landing site's frame: forward (the way the ship points), its side toward the spawn, and up.
  const geo = useRef(
    (() => {
      const fx = -Math.sin(ship.heading);
      const fz = -Math.cos(ship.heading);
      // Right of the ship: (cos h, −sin h). The side the explorer steps out on (toward the spawn).
      const rx = Math.cos(ship.heading);
      const rz = -Math.sin(ship.heading);
      const side = (spawn.x - ship.x) * rx + (spawn.z - ship.z) * rz >= 0 ? 1 : -1;
      const pad = new THREE.Vector3(ship.x, heightAt(ship.x, ship.z) + RIDE, ship.z);
      return { fx, fz, sx: rx * side, sz: rz * side, pad };
    })(),
  ).current;

  useEffect(
    () => () => {
      cutscene.active = false;
      cutscene.ship.active = false;
      explorer.puppet = false;
      if (cutsceneControls.skip === skipRef.current) cutsceneControls.skip = null;
    },
    [],
  );
  const skipRef = useRef<(() => void) | null>(null);

  /** A point near the landing site: so far forward, to the side, up. */
  const at = (out: THREE.Vector3, f: number, s: number, u: number) => out.set(geo.pad.x + geo.fx * f + geo.sx * s, geo.pad.y + u, geo.pad.z + geo.fz * f + geo.sz * s);

  function setupDescent() {
    // The ship: from high behind, sweeping down and in, to hover over its place.
    at(run.p0, -44, -6, 30);
    at(run.p1, -26, -4, 14);
    at(run.p2, -10, 0, 2.6);
    at(run.p3, 0, 0, 2.4);
    // The camera: from just behind the ship (as it leaves the clouds), round and down to the side, low.
    at(run.c0, -53, -7.5, 33.5);
    at(run.c1, -36, 2, 15);
    at(run.c2, -6, 13, 7);
    at(run.c3, 4.5, 10.5, 2.4);
    run.c3.y = Math.max(run.c3.y, heightAt(run.c3.x, run.c3.z) + 1.4);
    run.door = { x: geo.pad.x + geo.sx * 1.95 + geo.fx * 0.2, z: geo.pad.z + geo.sz * 1.95 + geo.fz * 0.2 };
    run.walkTime = Math.max(0.6, Math.hypot(spawn.x - run.door.x, spawn.z - run.door.z) / WALK);
    run.pos.copy(run.p0);
    run.prev.copy(run.p0);
    run.look.copy(run.p0);
    run.cam.copy(run.c0);
    run.fov = 50;
  }

  function shipPose(pos: THREE.Vector3, heading: number, pitch: number, roll: number, thrust: number) {
    const s = cutscene.ship;
    s.active = true;
    s.x = pos.x;
    s.y = pos.y;
    s.z = pos.z;
    s.heading = heading;
    s.pitch = pitch;
    s.roll = roll;
    s.thrust = thrust;
    shipOverride.thrust = thrust;
  }

  function shoot(pos: THREE.Vector3, look: THREE.Vector3, fov: number) {
    camera.position.copy(pos).add(SURFACE_ORIGIN);
    camera.lookAt(look.x + SURFACE_ORIGIN.x, look.y + SURFACE_ORIGIN.y, look.z + SURFACE_ORIGIN.z);
    cutscene.look.copy(look);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  /** Where the third-person camera will be, behind the explorer (so the hand-over is seamless). */
  function followPose(outPos: THREE.Vector3, outLook: THREE.Vector3) {
    const e = explorer;
    const cp = Math.cos(cameraRig.pitch);
    const d = cameraRig.distance;
    outLook.set(e.x, e.y + 1.25, e.z);
    outPos.set(e.x + Math.sin(cameraRig.yaw) * cp * d, e.y + 1.25 + Math.sin(cameraRig.pitch) * d, e.z + Math.cos(cameraRig.yaw) * cp * d);
    outPos.y = Math.max(outPos.y, heightAt(outPos.x, outPos.z) + 0.45);
  }

  /** The landing's over (or skipped): parked, the explorer at their place, the controls theirs. */
  function landed() {
    cutscene.ship.active = false;
    cutscene.active = false;
    explorer.puppet = false;
    shipOverride.thrust = 0.1;
    planetVeil.set(0);
    planetVeil.cinema(0);
    planetVeil.caption(0);
    cutsceneControls.skip = null;
    useWorld.getState().setSurfaceStage("exploring");
  }

  function skipDescent() {
    placeExplorer(spawn.x, spawn.z, spawn.heading);
    landed();
  }

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const s = useWorld.getState();
    const stage = s.surface?.stage ?? null;
    if (stage !== run.stage) {
      run.stage = stage;
      run.t = 0;
      run.plain = s.reducedMotion;
      if (stage === "arriving") setupDescent();
      if (stage === "descending") {
        if (run.plain || cutsceneControls.queued) {
          cutsceneControls.queued = false;
          if (!run.plain) {
            skipDescent();
            return;
          }
        }
        skipRef.current = skipDescent;
        cutsceneControls.skip = skipDescent;
      }
      if (stage === "leaving") {
        run.fromCam.copy(camera.position).sub(SURFACE_ORIGIN);
        // (What the third-person camera was looking at: the explorer.)
        run.fromLook.set(explorer.x, explorer.y + 1.25, explorer.z);
        run.fov = camera.fov;
        run.walkFrom = { x: explorer.x, y: explorer.y, z: explorer.z };
        // The door on the explorer's own side of the ship (never walking through it), the camera staying on its side.
        const ox = explorer.x - geo.pad.x;
        const oz = explorer.z - geo.pad.z;
        const ol = Math.hypot(ox, oz) || 1;
        run.door = { x: geo.pad.x + (ox / ol) * 1.95, z: geo.pad.z + (oz / ol) * 1.95 };
        run.camSide = (run.fromCam.x - geo.pad.x) * geo.sx + (run.fromCam.z - geo.pad.z) * geo.sz >= 0 ? 1 : -1;
        run.pitch = 0;
        const skip = () => {
          planetVeil.set(1);
          cutsceneControls.skip = null;
          useWorld.getState().setSurfaceStage("departing");
        };
        skipRef.current = skip;
        cutsceneControls.skip = skip;
        explorer.puppet = true;
        explorer.flying = false;
        cutscene.active = !run.plain;
      }
    }
    run.t += dt;
    const t = run.t;
    cine.clock = t;

    if (stage === "arriving") {
      // Behind the clouds: hold the first frame of the way down.
      cutscene.active = !run.plain;
      explorer.fade = run.plain ? 0 : 1;
      if (!run.plain) {
        shipPose(run.p0, ship.heading, -0.3, 0, 0.9);
        shoot(run.c0, run.p0, 50);
      }
      return;
    }

    if (stage === "descending") {
      if (run.plain) {
        // Reduced motion: already landed; the clouds fade.
        cutscene.active = false;
        explorer.fade = 0;
        planetVeil.set(1 - smooth(0, FADE, t));
        if (t >= FADE) landed();
        return;
      }
      descend(t, dt);
      return;
    }

    if (stage === "leaving") {
      if (run.plain) {
        explorer.fade = smooth(0, 0.5, t);
        planetVeil.set(smooth(0.1, FADE, t));
        if (t >= FADE) {
          cutsceneControls.skip = null;
          useWorld.getState().setSurfaceStage("departing");
        }
        return;
      }
      ascend(t, dt);
    }
  });

  function descend(t: number, dt: number) {
    cutscene.active = true;
    // Out of the clouds.
    planetVeil.stream(1);
    planetVeil.set(1 - smooth(0, D.clear, t));
    planetVeil.cinema(1 - smooth(D.walk + run.walkTime - 0.9, D.walk + run.walkTime + 0.3, t));
    planetVeil.caption(smooth(0.9, 1.7, t) * (1 - smooth(D.swoop + 0.4, D.settle + 0.4, t)));

    // The ship: the swoop (fast out of the clouds, slowing to a hover), then down onto its place.
    let pitch = 0;
    let roll = 0;
    let thrust = 0.25;
    run.prev.copy(run.pos);
    if (t < D.swoop) {
      const k = 1 - Math.pow(1 - t / D.swoop, 2.2);
      bezier(run.pos, run.p0, run.p1, run.p2, run.p3, k);
      bezier(v1, run.p0, run.p1, run.p2, run.p3, Math.min(1, k + 0.01));
      v1.sub(run.pos);
      const flat = Math.hypot(v1.x, v1.z);
      pitch = THREE.MathUtils.clamp(Math.atan2(v1.y, flat) * 0.6, -0.5, 0.2);
      // Nose up to slow down, at the end of the swoop.
      pitch += 0.24 * smooth(D.swoop - 1.3, D.swoop - 0.4, t);
      roll = Math.sin(t * 1.5) * 0.14 * (1 - smooth(D.swoop - 1.4, D.swoop - 0.4, t));
      thrust = 0.95 - 0.35 * smooth(0, D.swoop, t);
    } else {
      const k = smooth(D.swoop, D.settle, t);
      run.pos.copy(run.p3);
      // Down onto its place, with the faintest bounce.
      run.pos.y = run.p3.y + (geo.pad.y - run.p3.y) * k + Math.sin(k * Math.PI) * 0.12 * (1 - k);
      pitch = 0.24 * (1 - smooth(D.swoop, D.settle - 0.3, t));
      thrust = 0.6 - 0.45 * k;
    }
    run.pitch += (pitch - run.pitch) * ease(6, dt);
    shipPose(run.pos, ship.heading, run.pitch, roll, thrust);

    // The explorer: out beside the ship, then a few steps to their place.
    const e = explorer;
    if (t < D.out) {
      e.fade = 1;
      e.puppet = true;
      placeAt(run.door.x, run.door.z, Math.atan2(-(spawn.x - run.door.x), -(spawn.z - run.door.z)), 0);
    } else {
      e.puppet = true;
      e.fade = 1 - smooth(D.out, D.out + 0.45, t);
      const w = clamp01((t - D.walk) / run.walkTime);
      // Steady walking (easing in and out), toward their place, turning to face its way at the end.
      const k = w * w * (3 - 2 * w);
      const x = run.door.x + (spawn.x - run.door.x) * k;
      const z = run.door.z + (spawn.z - run.door.z) * k;
      const toward = Math.atan2(-(spawn.x - run.door.x), -(spawn.z - run.door.z));
      const heading = toward + wrap(spawn.heading - toward) * smooth(0.75, 1, w);
      const speed = t > D.walk && w < 1 ? WALK * 6 * w * (1 - w) : 0;
      placeAt(x, z, heading, Math.min(WALK * 1.4, speed));
    }

    // The camera: from behind the ship coming out of the clouds, round and down to the side, watching it land;
    // then round behind the explorer, exactly where the third-person camera will take over.
    const m = smooth(0, D.settle - 0.2, t);
    bezier(run.cam, run.c0, run.c1, run.c2, run.c3, m);
    run.cam.y = Math.max(run.cam.y, heightAt(run.cam.x, run.cam.z) + 1.2);
    v2.copy(run.pos);
    v2.y -= 0.2;
    run.look.lerp(v2, t < 0.05 ? 1 : ease(5, dt));
    const end = D.walk + run.walkTime + 0.35;
    const hand = smooth(D.out + 0.1, end, t);
    if (hand > 0) {
      cameraRig.yaw = spawn.heading;
      cameraRig.pitch = 0.32;
      followPose(v1, v3);
      run.cam.lerp(v1, hand);
      v2.copy(run.look).lerp(v3, hand);
      shoot(run.cam, v2, 50 + 5 * hand);
    } else shoot(run.cam, run.look, 50);
    if (t >= end) {
      // Theirs: the third-person camera carries on from here.
      e.x = spawn.x;
      e.z = spawn.z;
      e.heading = spawn.heading;
      e.speed = 0;
      e.fade = 0;
      cameraRig.yaw = spawn.heading;
      cameraRig.pitch = 0.32;
      cameraRig.snap = true;
      landed();
    }
  }

  function placeAt(x: number, z: number, heading: number, speed: number) {
    const e = explorer;
    e.x = x;
    e.z = z;
    e.y = heightAt(x, z);
    e.vx = e.vy = e.vz = 0;
    e.heading = heading;
    e.speed = speed;
    e.grounded = true;
    e.flying = false;
    e.airTime = 0;
  }

  function ascend(t: number, dt: number) {
    cutscene.active = true;
    planetVeil.cinema(smooth(0, 0.7, t));
    planetVeil.caption(0);
    planetVeil.stream(1.3);
    planetVeil.set(smooth(U.clouds, U.climb, t));

    // Aboard: a few quick steps to the door (if not right there), and in.
    const e = explorer;
    const dx = run.door.x - run.walkFrom.x;
    const dz = run.door.z - run.walkFrom.z;
    const dist = Math.hypot(dx, dz);
    const w = clamp01(t / Math.max(0.2, Math.min(U.board - 0.3, dist / 3.6)));
    if (dist > 0.05 && w < 1) {
      placeAt(run.walkFrom.x + dx * w, run.walkFrom.z + dz * w, Math.atan2(-dx, -dz), 3.6);
      // (Down from wherever they were — a step, or out of the air.)
      e.y = run.walkFrom.y + (e.y - run.walkFrom.y) * smooth(0, 1, w);
    } else e.speed = 0;
    e.fade = smooth(U.board - 0.4, U.board, t);

    // The ship: engines up, a lift to hover, then the climb away (speeding up), nose up then levelling.
    let thrust = 0.15;
    let pitch = 0;
    if (t < U.hover) {
      thrust = 0.15 + 0.6 * smooth(U.spool - 0.4, U.hover, t);
      run.pos.copy(geo.pad);
      run.pos.y += 1.6 * smooth(U.spool, U.hover, t);
      pitch = 0.08 * smooth(U.spool, U.hover, t);
    } else {
      const k = Math.pow(clamp01((t - U.hover) / (U.climb - U.hover)), 1.9);
      at(run.p0, 0, 0, 1.6);
      at(run.p1, 2, 0, 8);
      at(run.p2, 22, 0, 20);
      at(run.p3, 56, 2, 40);
      bezier(run.pos, run.p0, run.p1, run.p2, run.p3, k);
      thrust = 1;
      pitch = 0.42 * smooth(U.hover, U.hover + 0.6, t) - 0.18 * smooth(U.hover + 1.2, U.climb, t);
    }
    run.pitch += (pitch - run.pitch) * ease(5, dt);
    shipPose(run.pos, ship.heading, run.pitch, 0, thrust);

    // The camera: round to the side to watch it go, turning up after it as it climbs.
    at(v1, 5, 11 * run.camSide, 3.2);
    v1.y = Math.max(v1.y, heightAt(v1.x, v1.z) + 1.4);
    v1.y += 4 * smooth(U.hover, U.climb, t);
    const m = smooth(0, 1.4, t);
    run.cam.copy(run.fromCam).lerp(v1, m);
    v2.copy(run.pos);
    run.look.copy(run.fromLook).lerp(v2, m);
    shoot(run.cam, run.look, run.fov + (50 - run.fov) * m);

    if (t >= U.climb) {
      planetVeil.set(1);
      cutsceneControls.skip = null;
      useWorld.getState().setSurfaceStage("departing");
    }
  }

  return null;
}

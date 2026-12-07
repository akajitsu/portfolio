"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { destinationById } from "@/explore/data/destinations";
import { getColliders } from "@/explore/lib/colliders";
import { cine } from "@/explore/lib/cine";
import { director } from "@/explore/lib/director";
import { findInteractable } from "@/explore/lib/interactables";
import { anglesToward, landmarkWorldPosition, orbitView, worldRuntime } from "@/explore/lib/orbit";
import { surfacePoint } from "@/explore/lib/planetBake";
import { worldById } from "@/explore/data/worlds";
import { nearby, ship, shipHeight } from "@/explore/lib/ship";
import { forwardX, forwardZ, SHIP } from "@/explore/lib/shipPhysics";
import { clamp } from "@/explore/lib/utils";
import { useWorld, type OpenPanel } from "@/explore/store/world";

const BASE_FOV = 50;
const BASE_DISTANCE = 9.5;
const BASE_HEIGHT = 3.4;
const LOOK_AHEAD = 5;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 1.8;
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN_2D = new THREE.Vector2();
/** How far the focus shot swings off the ship's line of approach (radians). */
const SHOT_SWING = 0.62;
const tmpForward = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const tmpMark = new THREE.Vector3();
/** Orbit: camera distance range (in world radii) and how high or low it may swing. */
const ORBIT_MIN = 1.55;
const ORBIT_MAX = 3.6;
const PITCH_LIMIT = 1.2;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** How quickly the follow camera's position and aim catch up (per second). */
const FOLLOW_RATE = 3.4;
const LOOK_RATE = 7;
/** Above this speed (a little over normal flight), the follow starts leading the ship… */
const LEAD_FROM = SHIP.maxSpeed * 1.2;
/** …cancelling this share of the extra trail, so boosting keeps the ship steadily framed. */
const LAG_CANCEL = 0.7;
const tmpLead = new THREE.Vector3();
const tmpLeadLook = new THREE.Vector3();

/**
 * The one camera. Every frame it composes three shots:
 *
 *  1. Follow — trails behind and above the ship with a slight lag; pulls back
 *     with speed and widens on boost; near a destination it rises and turns
 *     partly toward the landmark. Mouse wheel / trackpad sets the distance.
 *  2. Focus — when a panel opens, frames its landmark (or the chosen planet,
 *     star or crystal) in the part of the screen the panel leaves free.
 *  3. Orbit — circling a world up close (arrow keys, A/D/W/S, drag, scroll);
 *     picking a landmark swings the view round to it.
 *
 * The hyperspace arrival needs no shot of its own: the ship flies in and the
 * follow shot rides along (snapped each frame), widening with the speed.
 *
 * GSAP eases the blend weights between them (lib/director.ts), so every
 * transition is smooth and nothing ever snaps. Reduced motion: cuts instead
 * of camera flights, and no field-of-view effects.
 */
export default function CameraController() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);

  const rig = useMemo(
    () => ({
      position: new THREE.Vector3(),
      look: new THREE.Vector3(),
      desired: new THREE.Vector3(),
      desiredLook: new THREE.Vector3(),
      focus: new THREE.Vector3(),
      // The framed shot of an open panel's landmark (smoothed, so switching items glides).
      shotPos: new THREE.Vector3(),
      shotLook: new THREE.Vector3(),
      shotDesiredPos: new THREE.Vector3(),
      shotDesiredLook: new THREE.Vector3(),
      shotReady: false,
      shotDir: new THREE.Vector2(0, 1),
      lastPanel: null as OpenPanel | null,
      finalPos: new THREE.Vector3(),
      finalLook: new THREE.Vector3(),
      zoom: 1,
      zoomTarget: 1,
      started: false,
      orbitWorld: null as string | null,
      orbitPos: new THREE.Vector3(),
      orbitLook: new THREE.Vector3(),
      keys: { left: false, right: false, up: false, down: false },
      drag: null as { x: number; y: number; id: number } | null,
    }),
    [],
  );

  // Scroll / pinch-zoom on a trackpad adjusts the follow distance (only while flying).
  useEffect(() => {
    const el = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      const s = useWorld.getState();
      if (s.orbit) {
        orbitView.distance = clamp(orbitView.distance * Math.exp(e.deltaY * 0.0012), ORBIT_MIN, ORBIT_MAX);
        return;
      }
      if (s.phase !== "exploring" || s.panel) return;
      rig.zoomTarget = clamp(rig.zoomTarget * Math.exp(e.deltaY * 0.0012), ZOOM_MIN, ZOOM_MAX);
    };
    el.addEventListener("wheel", onWheel, { passive: true });
    return () => el.removeEventListener("wheel", onWheel);
  }, [gl, rig]);

  // Touch screens: a two-finger pinch on the universe does the same
  // (spread apart to come closer). The page itself doesn't zoom here — the
  // canvas has touch-action: none — but the panels still can.
  useEffect(() => {
    const el = gl.domElement;
    const touches = new Map<number, { x: number; y: number }>();
    let startSpread = 0;
    let startZoom = 1;
    const spread = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        startSpread = spread();
        startZoom = rig.zoomTarget;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const s = useWorld.getState();
      if (touches.size !== 2 || startSpread < 10 || s.phase !== "exploring" || s.panel) return;
      rig.zoomTarget = clamp(startZoom * (startSpread / Math.max(spread(), 1)), ZOOM_MIN, ZOOM_MAX);
    };
    const onUp = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) startSpread = 0;
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, [gl, rig]);

  // Orbit controls: arrow keys or A/D/W/S turn the view; dragging the
  // universe (mouse or one finger) does the same. Either stops following a landmark.
  useEffect(() => {
    const el = gl.domElement;
    const KEYS: Record<string, "left" | "right" | "up" | "down"> = {
      ArrowLeft: "left",
      KeyA: "left",
      ArrowRight: "right",
      KeyD: "right",
      ArrowUp: "up",
      KeyW: "up",
      ArrowDown: "down",
      KeyS: "down",
    };
    const onKey = (e: KeyboardEvent) => {
      const k = KEYS[e.code];
      if (!k) return;
      if (e.type === "keyup") {
        rig.keys[k] = false;
        return;
      }
      const s = useWorld.getState();
      // Only in orbit, and not when a key has a job where focus is (typing, a slider).
      const t = e.target as HTMLElement | null;
      if (!s.orbit || s.panel || s.mapOpen || s.paused || (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
      rig.keys[k] = true;
      orbitView.follow = null;
      orbitView.goal = null;
    };
    const onDown = (e: PointerEvent) => {
      if (!useWorld.getState().orbit || (e.pointerType === "mouse" && e.button !== 0)) return;
      rig.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      const d = rig.drag;
      if (!d || d.id !== e.pointerId) return;
      orbitView.yaw -= (e.clientX - d.x) * 0.006;
      orbitView.pitch = clamp(orbitView.pitch + (e.clientY - d.y) * 0.005, -PITCH_LIMIT, PITCH_LIMIT);
      d.x = e.clientX;
      d.y = e.clientY;
      orbitView.follow = null;
      orbitView.goal = null;
    };
    const onUp = (e: PointerEvent) => {
      if (rig.drag?.id === e.pointerId) rig.drag = null;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [gl, rig]);

  // Entering a world's orbit: start from the direction the camera already
  // looks from, so the swing in is smooth; leaving eases back to the ship.
  useEffect(
    () =>
      useWorld.subscribe((s, prev) => {
        if (s.orbit === prev.orbit) return;
        const quick = s.reducedMotion ? 0 : undefined;
        if (s.orbit) {
          const rt = worldRuntime[s.orbit];
          orbitView.goal = null;
          if (rt) {
            tmpMark.copy(camera.position).sub(rt.center).normalize();
            orbitView.yaw = Math.atan2(tmpMark.x, tmpMark.z);
            orbitView.pitch = clamp(Math.asin(tmpMark.y), -0.2, 0.7);
            // Drift round toward the terminator — half in sunlight — the world's best side.
            tmpRight.copy(rt.sun).sub(rt.center).normalize();
            tmpMark.add(tmpRight).normalize();
            orbitView.goal = { yaw: Math.atan2(tmpMark.x, tmpMark.z), pitch: clamp(Math.asin(tmpMark.y) + 0.25, -0.2, 0.7) };
          }
          orbitView.distance = 2.7;
          orbitView.follow = null;
          orbitView.selected = null;
          rig.orbitWorld = s.orbit;
          gsap.to(director, { orbitBlend: 1, duration: quick ?? 2, ease: "power2.inOut", overwrite: "auto" });
        } else {
          orbitView.follow = null;
          orbitView.selected = null;
          rig.keys = { left: false, right: false, up: false, down: false };
          rig.drag = null;
          gsap.to(director, { orbitBlend: 0, duration: quick ?? 1.6, ease: "power2.inOut", overwrite: "auto" });
        }
      }),
    [rig, camera],
  );

  // Panels opening / closing ease the camera into and out of the focus shot.
  useEffect(
    () =>
      useWorld.subscribe((s, prev) => {
        if (s.panel === prev.panel) return;
        const quick = s.reducedMotion ? 0 : undefined;
        if (s.panel && !prev.panel) {
          rig.lastPanel = s.panel;
          // Frame the landmark from roughly the side the ship approached from,
          // swung ~35° off that line so the ship never sits in front of it.
          const c = focusCenter(s.panel, rig.focus);
          rig.shotDir.set(ship.x - c.x, ship.z - c.z);
          if (rig.shotDir.lengthSq() < 1e-4) rig.shotDir.set(0, 1);
          rig.shotDir.normalize().rotateAround(ORIGIN_2D, SHOT_SWING);
          rig.shotReady = false;
          gsap.to(director, { focusBlend: 1, duration: quick ?? 1.5, ease: "power2.inOut", overwrite: "auto" });
        } else if (s.panel) {
          rig.lastPanel = s.panel; // switched item within the panel: the shot glides over
        } else {
          gsap.to(director, { focusBlend: 0, duration: quick ?? 1.3, ease: "power2.inOut", overwrite: "auto" });
        }
      }),
    [rig],
  );

  useFrame((_, delta) => {
    // On a planet's surface its own third-person camera takes over.
    if (director.onPlanet) return;
    const dt = Math.min(delta, 0.1);
    rig.zoom += (rig.zoomTarget - rig.zoom) * ease(6, dt);

    // ── 1. Follow ──
    const fx = forwardX(ship.heading);
    const fz = forwardZ(ship.heading);
    const speedN = clamp(Math.abs(ship.speed) / SHIP.maxSpeed, 0, 2.2);
    const w = nearby.weight;
    // Narrow (portrait) screens see less sideways, so the camera sits further back.
    const portrait = camera.aspect < 1 ? 1 + (1 - camera.aspect) * 0.9 : 1;
    const distance = (BASE_DISTANCE + speedN * 0.7 + w * 2.5) * rig.zoom * portrait;
    const height = (BASE_HEIGHT + w * 1.6) * (0.6 + 0.4 * rig.zoom) * Math.sqrt(portrait);
    const shipY = shipHeight();
    rig.desired.set(ship.x - fx * distance, shipY + height, ship.z - fz * distance);
    rig.desiredLook.set(ship.x + fx * LOOK_AHEAD, shipY + 1, ship.z + fz * LOOK_AHEAD);
    if (nearby.id && w > 0) {
      const d = destinationById[nearby.id];
      rig.focus.set(d.position[0], d.position[1] + 1, d.position[2]);
      rig.desiredLook.lerp(rig.focus, w * 0.35);
    }
    if (!rig.started || director.snapFollow) {
      rig.position.copy(rig.desired);
      rig.look.copy(rig.desiredLook);
      rig.started = true;
      director.snapFollow = false;
    } else {
      // An eased follow trails a moving ship by speed ÷ rate. That trail is
      // what makes speed feel like speed — up to a point: above normal flying
      // speed most of the extra is cancelled by leading the target, so a held
      // boost (or open-space cruising) keeps the ship steadily framed instead
      // of dwindling into the distance.
      const v = Math.hypot(ship.vx, ship.vz);
      const lead = v > LEAD_FROM ? (LAG_CANCEL * (v - LEAD_FROM)) / v : 0;
      tmpLead.set(ship.vx, 0, ship.vz).multiplyScalar(lead / FOLLOW_RATE).add(rig.desired);
      tmpLeadLook.set(ship.vx, 0, ship.vz).multiplyScalar(lead / LOOK_RATE).add(rig.desiredLook);
      rig.position.lerp(tmpLead, ease(FOLLOW_RATE, dt));
      rig.look.lerp(tmpLeadLook, ease(LOOK_RATE, dt));
    }
    // Keep the follow camera out of landmarks (same cylinders the ship collides with).
    for (const c of getColliders()) {
      const dx = rig.position.x - c.x;
      const dz = rig.position.z - c.z;
      const min = c.radius + 1.5;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        rig.position.x = c.x + (dx / d) * min;
        rig.position.z = c.z + (dz / d) * min;
      }
    }
    rig.position.y = Math.max(rig.position.y, shipY + 0.8);
    rig.finalPos.copy(rig.position);
    rig.finalLook.copy(rig.look);

    // ── 2. Focus ──
    if (director.focusBlend > 0 && rig.lastPanel) {
      composeShot(rig.lastPanel);
      if (!rig.shotReady) {
        rig.shotPos.copy(rig.shotDesiredPos);
        rig.shotLook.copy(rig.shotDesiredLook);
        rig.shotReady = true;
      } else {
        rig.shotPos.lerp(rig.shotDesiredPos, ease(2.6, dt));
        rig.shotLook.lerp(rig.shotDesiredLook, ease(2.6, dt));
      }
      rig.finalPos.lerp(rig.shotPos, director.focusBlend);
      rig.finalLook.lerp(rig.shotLook, director.focusBlend);
    }

    // ── 3. Orbit ──
    if (director.orbitBlend > 0 && rig.orbitWorld && worldRuntime[rig.orbitWorld]) {
      composeOrbit(rig.orbitWorld, dt);
      rig.finalPos.lerp(rig.orbitPos, director.orbitBlend);
      rig.finalLook.lerp(rig.orbitLook, director.orbitBlend);
    }

    // ── 4. A cutscene's shot (landing on a planet, leaving it) ──
    if (cine.blend > 0) {
      rig.finalPos.lerp(cine.pos, cine.blend);
      rig.finalLook.lerp(cine.look, cine.blend);
    }

    camera.position.copy(rig.finalPos);
    camera.lookAt(rig.finalLook);

    // Hyperspace: the faintest tremor at full speed (none with reduced motion).
    const hyper = director.hyperspace.speed;
    if (hyper > 0.01 && !useWorld.getState().reducedMotion) {
      const tt = performance.now() / 1000;
      camera.position.x += Math.sin(tt * 37.1) * 0.035 * hyper;
      camera.position.y += Math.sin(tt * 29.3 + 1.7) * 0.03 * hyper;
    }

    const s = useWorld.getState();
    // (A fast-travel jump frames like the arrival: only hyperspace widens the view.)
    const flying = s.phase === "exploring" && !s.panel && !s.orbit && !s.reducedMotion && !s.travel?.jump;
    // Cruising between systems widens the view a little more.
    const cruising = THREE.MathUtils.smoothstep(Math.abs(ship.speed), SHIP.maxSpeed * 1.2, SHIP.maxSpeed * 3);
    // Boosting widens the view as the ship actually gathers speed (and not while held still, e.g. at the world's edge).
    const boostView = ship.boosting ? clamp((Math.abs(ship.speed) - SHIP.maxSpeed) / (SHIP.boostMaxSpeed - SHIP.maxSpeed), 0, 1) : 0;
    let fovTarget =
      (flying ? BASE_FOV + boostView * 7 + Math.min(speedN, 1) * 1.5 + cruising * 5 : BASE_FOV) +
      (s.reducedMotion ? 0 : hyper * 26);
    if (cine.blend > 0) fovTarget += (cine.fov - fovTarget) * cine.blend;
    if (Math.abs(camera.fov - fovTarget) > 0.01) {
      // Hyperspace (and a cutscene) track the lens closely; everything else eases.
      camera.fov += (fovTarget - camera.fov) * (hyper > 0.001 || cine.blend > 0.001 ? 1 : ease(2.5, dt));
      camera.updateProjectionMatrix();
    }
  });

  /**
   * The orbit shot: on a sphere around the world, turned by the controls or
   * easing toward a chosen landmark, aimed so the world sits in the part of
   * the screen the orbit panel leaves free.
   */
  function composeOrbit(id: string, dt: number) {
    const rt = worldRuntime[id];
    const k = rig.keys;
    orbitView.yaw += ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * 1.1 * dt;
    orbitView.pitch = clamp(orbitView.pitch + ((k.up ? 1 : 0) - (k.down ? 1 : 0)) * 0.9 * dt, -PITCH_LIMIT, PITCH_LIMIT);
    const world = worldById[id];
    const mark = orbitView.follow ? world?.landmarks.find((l) => l.id === orbitView.follow) : undefined;
    if (mark) {
      // Follow the landmark round as the world turns.
      const p = landmarkWorldPosition(id, surfacePoint(mark.lat, mark.lon, tmpMark), tmpMark);
      const a = anglesToward(id, p);
      const e = ease(2.2, dt);
      orbitView.yaw += wrapAngle(a.yaw - orbitView.yaw) * e;
      orbitView.pitch += (clamp(a.pitch, -0.9, 0.9) - orbitView.pitch) * e;
    } else if (orbitView.goal) {
      const e = ease(0.7, dt);
      orbitView.yaw += wrapAngle(orbitView.goal.yaw - orbitView.yaw) * e;
      orbitView.pitch += (orbitView.goal.pitch - orbitView.pitch) * e;
    }
    const aspect = camera.aspect;
    const wide = aspect >= 0.9;
    const dist = rt.radius * orbitView.distance * (wide ? 1 : 1 + (1 - aspect) * 1.1);
    const cp = Math.cos(orbitView.pitch);
    rig.orbitPos.set(rt.center.x + Math.sin(orbitView.yaw) * cp * dist, rt.center.y + Math.sin(orbitView.pitch) * dist, rt.center.z + Math.cos(orbitView.yaw) * cp * dist);
    // Leave room for the panel: shift the aim so the world sits left (wide) or high (narrow).
    const forward = tmpForward.copy(rt.center).sub(rig.orbitPos).normalize();
    const right = tmpRight.crossVectors(forward, UP).normalize();
    const camUp = tmpUp.crossVectors(right, forward);
    const tanV = Math.tan(THREE.MathUtils.degToRad(BASE_FOV) / 2);
    rig.orbitLook.copy(rt.center);
    if (wide) rig.orbitLook.addScaledVector(right, 0.36 * dist * tanV * aspect);
    else rig.orbitLook.addScaledVector(camUp, -0.38 * dist * tanV);
  }

  /** Where to look for a panel: the chosen item if it has one, else the landmark. */
  function focusCenter(p: OpenPanel, out: THREE.Vector3) {
    const it = findInteractable(p.destination, p.item);
    if (it) return out.set(it.x, it.y, it.z);
    const d = destinationById[p.destination];
    return out.set(d.position[0] + d.focusOffset[0], d.position[1] + d.focusOffset[1], d.position[2] + d.focusOffset[2]);
  }

  /**
   * The framed shot: far enough back to fit the landmark in the screen area
   * the panel leaves free (left part on wide screens, top part on phones),
   * aimed so the landmark sits in the middle of that free area.
   */
  function composeShot(p: OpenPanel) {
    const center = focusCenter(p, rig.focus);
    const it = findInteractable(p.destination, p.item);
    const radius = it ? it.frameRadius : destinationById[p.destination].frameRadius;
    const tanV = Math.tan(THREE.MathUtils.degToRad(BASE_FOV) / 2);
    const aspect = camera.aspect;
    const wide = aspect >= 0.9;
    // Fraction of the screen left visible beside the panel (side panel vs bottom sheet).
    const freeW = wide ? 0.55 : 1;
    const freeH = wide ? 1 : 0.38;
    const dist = Math.max(radius / (tanV * freeH), radius / (tanV * aspect * freeW)) * 1.12;
    rig.shotDesiredPos.set(center.x + rig.shotDir.x * dist, center.y + dist * 0.4, center.z + rig.shotDir.y * dist);

    const forward = tmpForward.copy(center).sub(rig.shotDesiredPos).normalize();
    const right = tmpRight.crossVectors(forward, UP).normalize();
    const camUp = tmpUp.crossVectors(right, forward);
    rig.shotDesiredLook.copy(center);
    if (wide) rig.shotDesiredLook.addScaledVector(right, 0.37 * dist * tanV * aspect);
    else rig.shotDesiredLook.addScaledVector(camUp, -0.45 * dist * tanV);
  }

  return null;
}

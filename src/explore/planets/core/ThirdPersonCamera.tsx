"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { selectWalking, useWorld } from "@/explore/store/world";
import { SURFACE_ORIGIN, cameraRig, explorer, getColliders, heightAt } from "@/explore/planets/core/runtime";

const MIN_PITCH = -0.2;
const MAX_PITCH = 1.15;
const MIN_DIST = 3.2;
const MAX_DIST = 15;
/** The point the camera looks at, above the explorer's feet. */
const EYE = 1.25;
/** Keep the camera this far off the ground and out of walls. */
const CLEAR = 0.45;

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const tmp = new THREE.Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The third-person camera: behind and a little above the explorer, turned by
 * dragging (mouse, finger or pen) and zoomed with the wheel or a pinch. When
 * you walk without touching it, it drifts back behind you. It never goes
 * through the ground or a wall: it comes in closer instead, and eases back
 * out when the way is clear.
 */
export default function ThirdPersonCamera({ fov = 55 }: { fov?: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const state = useRef({ lastDrag: -10, t: 0, dist: cameraRig.distance, pos: new THREE.Vector3(), look: new THREE.Vector3() }).current;

  // Dragging on the view turns the camera; the wheel and a pinch zoom it.
  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const down = (e: PointerEvent) => {
      if (!selectWalking(useWorld.getState())) return;
      if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) cameraRig.distance = THREE.MathUtils.clamp(cameraRig.distance * (pinch / d), MIN_DIST, MAX_DIST);
        pinch = d;
        return;
      }
      const touch = e.pointerType === "touch";
      cameraRig.yaw = wrap(cameraRig.yaw - dx * (touch ? 0.008 : 0.0055));
      cameraRig.pitch = THREE.MathUtils.clamp(cameraRig.pitch + dy * (touch ? 0.006 : 0.0045), MIN_PITCH, MAX_PITCH);
      state.lastDrag = state.t;
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      if (!selectWalking(useWorld.getState())) return;
      e.preventDefault();
      cameraRig.distance = THREE.MathUtils.clamp(cameraRig.distance * (1 + Math.sign(e.deltaY) * 0.1), MIN_DIST, MAX_DIST);
    };
    const menu = (e: Event) => e.preventDefault(); // right-drag looks around too
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", menu);
    };
  }, [gl, state]);

  // The planet's own lens; the universe's comes back when we leave.
  useEffect(() => {
    const before = camera.fov;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    return () => {
      camera.fov = before;
      camera.updateProjectionMatrix();
    };
  }, [camera, fov]);

  useFrame((_, delta) => {
    // A game in progress owns the camera; coming back, glide in from where it left it.
    if (useWorld.getState().activity) {
      state.pos.copy(camera.position).sub(SURFACE_ORIGIN);
      return;
    }
    const dt = Math.min(delta, 1 / 30);
    state.t += dt;
    const e = explorer;

    // Walking without touching the camera: it drifts back behind the explorer.
    if (e.speed > 1.2 && state.t - state.lastDrag > 1.6) {
      cameraRig.yaw = wrap(cameraRig.yaw + wrap(e.heading - cameraRig.yaw) * ease(0.9 * Math.min(1, e.speed / 4), dt));
    }

    const tx = e.x;
    const ty = e.y + EYE;
    const tz = e.z;
    const cp = Math.cos(cameraRig.pitch);
    const bx = Math.sin(cameraRig.yaw) * cp;
    const by = Math.sin(cameraRig.pitch);
    const bz = Math.cos(cameraRig.yaw) * cp;

    // How far back the camera can go before it meets the ground or something solid.
    let reach = cameraRig.distance;
    const steps = 18;
    for (let i = 1; i <= steps; i++) {
      const d = (cameraRig.distance * i) / steps;
      const x = tx + bx * d;
      const y = ty + by * d;
      const z = tz + bz * d;
      if (y < heightAt(x, z) + CLEAR || blocked(x, y, z)) {
        reach = Math.max(MIN_DIST * 0.5, (cameraRig.distance * (i - 1)) / steps - 0.1);
        break;
      }
    }
    // In at once when something is in the way; back out gently.
    state.dist = reach < state.dist ? reach : state.dist + (reach - state.dist) * ease(2.5, dt);

    const px = tx + bx * state.dist;
    const py = Math.max(ty + by * state.dist, heightAt(tx + bx * state.dist, tz + bz * state.dist) + CLEAR);
    const pz = tz + bz * state.dist;
    if (cameraRig.snap) {
      state.pos.set(px, py, pz);
      state.look.set(tx, ty, tz);
      cameraRig.snap = false;
    } else {
      state.pos.lerp(tmp.set(px, py, pz), ease(14, dt));
      state.look.lerp(tmp.set(tx, ty, tz), ease(18, dt));
    }

    camera.position.copy(state.pos).add(SURFACE_ORIGIN);
    camera.lookAt(state.look.x + SURFACE_ORIGIN.x, state.look.y + SURFACE_ORIGIN.y, state.look.z + SURFACE_ORIGIN.z);
  });

  return null;
}

/** Is this point inside something solid (a post or a wall, below its top)? */
function blocked(x: number, y: number, z: number) {
  for (const c of getColliders()) {
    if (c.y1 !== undefined && y > c.y1) continue;
    if (c.y0 !== undefined && y < c.y0) continue;
    if (c.kind === "circle") {
      if (Math.hypot(x - c.x, z - c.z) < c.r + CLEAR * 0.5) return true;
    } else {
      const rot = c.rot ?? 0;
      const px = x - c.x;
      const pz = z - c.z;
      const lx = px * Math.cos(rot) - pz * Math.sin(rot);
      const lz = px * Math.sin(rot) + pz * Math.cos(rot);
      if (Math.abs(lx) < c.w + CLEAR * 0.5 && Math.abs(lz) < c.d + CLEAR * 0.5) return true;
    }
  }
  return false;
}

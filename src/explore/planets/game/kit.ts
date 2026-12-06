"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { SURFACE_ORIGIN, cameraRig, explorer, heightAt } from "@/explore/planets/core/runtime";

// ─── What every mini-game shares ─────────────────────────────────────────────

/**
 * Holds the explorer's place while a game runs and gives it back after:
 * leaving a game puts you where you stood, facing the way you faced, with the
 * camera behind you as it was. `puppet` lets the game move the explorer (when
 * the explorer is its player); `hide` takes them out of view (in the car).
 */
export function useGameSession({ puppet = false, hide = false }: { puppet?: boolean; hide?: boolean } = {}) {
  // A layout effect: it runs before the game's first frame, which may already move the explorer.
  useLayoutEffect(() => {
    const saved = { x: explorer.x, z: explorer.z, heading: explorer.heading, yaw: cameraRig.yaw, pitch: cameraRig.pitch };
    explorer.puppet = puppet;
    explorer.vx = explorer.vy = explorer.vz = 0;
    explorer.speed = 0;
    if (hide) explorer.fade = 1;
    return () => {
      explorer.puppet = false;
      explorer.floor = null;
      explorer.fade = 0;
      explorer.x = saved.x;
      explorer.z = saved.z;
      explorer.y = heightAt(saved.x, saved.z);
      explorer.vx = explorer.vy = explorer.vz = 0;
      explorer.speed = 0;
      explorer.grounded = true;
      explorer.airTime = 0;
      explorer.heading = saved.heading;
      cameraRig.yaw = saved.yaw;
      cameraRig.pitch = saved.pitch;
    };
    // Once per game: the options never change while it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Where a game wants its camera this frame, in the planet's coordinates. */
export type Shot = { pos: THREE.Vector3; look: THREE.Vector3 };
export type ShotContext = { dt: number; aspect: number; time: number };

const dir = new THREE.Vector3();
const lookAt = new THREE.Vector3();

/**
 * The game's camera. `aim` fills in where the camera should be and what it
 * looks at; the camera glides there (from wherever it was, so starting a game
 * is a smooth move in, not a cut) and follows at `rate`.
 */
export function useGameCamera(aim: (shot: Shot, ctx: ShotContext) => void, rate = 5) {
  const camera = useThree((s) => s.camera);
  const st = useRef({ started: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), want: { pos: new THREE.Vector3(), look: new THREE.Vector3() }, ctx: { dt: 0, aspect: 1, time: 0 } }).current;
  const aimRef = useRef(aim);
  aimRef.current = aim;

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    st.ctx.dt = dt;
    st.ctx.aspect = state.size.width / Math.max(1, state.size.height);
    st.ctx.time += dt;
    aimRef.current(st.want, st.ctx);
    if (!st.started) {
      // Start from the walking camera, looking where it looked.
      st.started = true;
      st.pos.copy(camera.position).sub(SURFACE_ORIGIN);
      camera.getWorldDirection(dir);
      st.look.copy(st.pos).addScaledVector(dir, st.want.pos.distanceTo(st.want.look));
    }
    const k = 1 - Math.exp(-rate * dt);
    st.pos.lerp(st.want.pos, k);
    st.look.lerp(st.want.look, k);
    camera.position.copy(st.pos).add(SURFACE_ORIGIN);
    camera.lookAt(lookAt.copy(st.look).add(SURFACE_ORIGIN));
  });
}

/** Distance that fits a span of `width` across a camera of `fov` degrees at this aspect. */
export function fitDistance(width: number, height: number, aspect: number, fov = 55) {
  const v = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  return Math.max(height / 2 / v, width / 2 / (v * aspect));
}

/** Keyboard keys held right now, for games that steer (cleared when the game ends). */
export function useHeldKeys(codes: readonly string[]) {
  const held = useRef(new Set<string>()).current;
  useEffect(() => {
    const wanted = new Set(codes);
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (!wanted.has(e.code) || typing(e)) return;
      held.add(e.code);
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => held.delete(e.code);
    const clear = () => held.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      held.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return held;
}

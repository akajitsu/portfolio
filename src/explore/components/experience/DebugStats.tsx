"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { cameraRig, current as currentZone, explorer, getColliders as getSurfaceColliders } from "@/explore/planets/core/runtime";
import { planetVeil } from "@/explore/lib/planetVeil";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { governorDebug } from "@/explore/components/experience/QualityGovernor";
import { meteorControls } from "@/explore/components/experience/ShootingStars";
import { discoveries } from "@/explore/data/discoveries";
import { destinations } from "@/explore/data/destinations";
import { regions } from "@/explore/data/regions";
import { worlds } from "@/explore/data/worlds";
import { director } from "@/explore/lib/director";
import { audio } from "@/explore/lib/audio";
import { getColliders } from "@/explore/lib/colliders";
import { cine } from "@/explore/lib/cine";
import { keyInput, nearby, pilotInput, ship, shipOverride, touchInput } from "@/explore/lib/ship";
import { useWorld } from "@/explore/store/world";

/**
 * Development aid, active only with `?debug` in the URL: logs draw calls,
 * triangles and GPU resources for a full frame (scene + post-processing
 * passes) once the world has settled, and exposes live ship state on
 * `window.__astra`. Renders nothing.
 */
export default function DebugStats() {
  const gl = useThree((s) => s.gl);
  const getState = useThree((s) => s.get);
  const frames = useRef(0);
  const enabled = useRef(false);

  useEffect(() => {
    enabled.current = new URLSearchParams(window.location.search).has("debug");
    if (!enabled.current) return;
    gl.info.autoReset = false;
    // Live state for automated checks (e.g. "did W move the ship?").
    const v = new THREE.Vector3();
    (window as unknown as { __astra: unknown }).__astra = {
      ship,
      override: shipOverride,
      // The landing / take-off cutscene: its shot in space, and how far into the scene it is.
      cine,
      pilotInput,
      keyInput,
      touchInput,
      nearby,
      governor: () => governorDebug.current,
      // GPU resources right now (for leak checks across quality changes).
      memory: () => ({ ...gl.info.memory, programs: gl.info.programs?.length ?? 0 }),
      // Each compiled shader program: its material type and how many objects use it.
      programs: () => (gl.info.programs ?? []).map((p) => `${p.name}·${p.usedTimes}·${p.cacheKey.length}:${p.cacheKey.slice(0, 120)}`),
      // Simulate the graphics driver taking the context away.
      loseContext: () => gl.getContext().getExtension("WEBGL_lose_context")?.loseContext(),
      frameloop: () => getState().frameloop,
      camera: () => getState().camera.position,
      fov: () => (getState().camera as THREE.PerspectiveCamera).fov,
      frameCount: () => frames.current,
      colliders: getColliders,
      // The universe's layout, so tests can read positions instead of hard-coding them.
      layout: { destinations, regions, worlds, discoveries },
      director,
      store: useWorld.getState,
      scene: () => getState().scene,
      // On a planet's surface: the explorer, the camera rig and what's in reach.
      planet: () => ({ explorer: { ...explorer }, camera: { ...cameraRig }, zone: currentZone.zone?.id ?? null, onPlanet: director.onPlanet, veil: planetVeil.value }),
      // The explorer itself, to place them for a check (e.g. beside a game), and the camera around them.
      explorer,
      cameraRig,
      // What's solid on the surface (for clipping checks).
      solids: () => [...getSurfaceColliders()],
      audio,
      launchMeteor: () => meteorControls.launch(),
      // Where a world point appears on screen, in CSS pixels (for click tests).
      project: (x: number, y: number, z: number) => {
        const { camera, size } = getState();
        v.set(x, y, z).project(camera);
        return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height, v.z];
      },
    };
    return () => {
      gl.info.autoReset = true;
      delete (window as unknown as { __astra?: unknown }).__astra;
    };
  }, [gl, getState]);

  useFrame(() => {
    if (!enabled.current) return;
    frames.current += 1;
    // Counters accumulate over the previous frame's render calls; read, then reset.
    // Frame 8: shaders have compiled and every layer has drawn at least once.
    if (frames.current === 8) {
      const { render, memory, programs } = gl.info;
      console.info(
        `[astra] frame: ${render.calls} draw calls, ${render.triangles} triangles, ${render.points} points, ${render.lines} lines · ` +
          `${memory.geometries} geometries, ${memory.textures} textures, ${programs?.length ?? "?"} shader programs`,
      );
    }
    gl.info.reset();
  });

  return null;
}

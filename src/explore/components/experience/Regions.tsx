"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { director } from "@/explore/lib/director";
import { useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { regionById, regions } from "@/explore/data/regions";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { ambience } from "@/explore/lib/ambience";
import { FOG_COLOR } from "@/explore/lib/constants";
import { nearestRegion } from "@/explore/lib/regionMath";
import { billboardFragment, billboardVertex } from "@/explore/shaders/billboard";
import { worldTime } from "@/explore/lib/time";
import type { Region, RegionId } from "@/explore/types/world";

// ─── Star systems in the scene ───────────────────────────────────────────────

/**
 * A system's detail is drawn only while the camera is within this distance of
 * its rim. Beyond it, fog has all but hidden it anyway; the system's sun
 * still marks where it is.
 */
export const AWAKE_RANGE = 270;

/** Which systems are drawn right now (read by anything that can skip work when its system sleeps). */
export const regionAwake: Record<RegionId, boolean> = { origin: true, nebula: true, frontier: true, knowledge: true, outer: true };

/**
 * Wraps one star system's content and stops drawing it while the camera is
 * far away (lazy by distance). Hidden objects still run their frame logic
 * (colliders, orbits), which costs next to nothing; what's saved is the
 * drawing. Lights are never placed inside: hiding a light would change the
 * light count, which makes three.js recompile every lit shader (a hitch).
 */
export function RegionGroup({ region, children }: { region: RegionId; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const r = regionById[region];
  useFrame(({ camera }) => {
    const d = Math.hypot(camera.position.x - r.center[0], camera.position.z - r.center[1]);
    const awake = d < r.radius + AWAKE_RANGE;
    regionAwake[region] = awake;
    if (ref.current && ref.current.visible !== awake) ref.current.visible = awake;
  });
  return <group ref={ref}>{children}</group>;
}

const QUAD = new THREE.PlaneGeometry(1, 1);

/** Height of each system's sun above the plane (distant labels sit just below it). */
export const SUN_Y = 26;

/**
 * One system's sun on the horizon: a soft glow high above it, seen only from
 * other systems (where its own landmarks are asleep or lost in the fog), so
 * a distant system's name never floats over empty space. No beam, no rays:
 * it reads as a far-off star, not a marker.
 */
function RegionSun({ region }: { region: Region }) {
  const color = useMemo(() => new THREE.Color(region.accent), [region.accent]);
  const glow = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: billboardVertex,
        fragmentShader: billboardFragment,
        uniforms: {
          uTime: worldTime,
          uSize: { value: 34 },
          uColor: { value: color },
          uRays: { value: 0 },
          uRot: { value: 0 },
          uRotSpeed: { value: 0 },
          uCore: { value: 0.05 },
          uHalo: { value: 0.5 },
          uFalloff: { value: 6 },
          uRayAmount: { value: 0 },
          uIntensity: { value: 0 },
          uPulse: { value: 0.06 },
          uPhase: { value: region.number },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [color, region.number],
  );

  useFrame(({ camera }) => {
    const d = Math.hypot(camera.position.x - region.center[0], camera.position.z - region.center[1]);
    // Invisible inside the system (its landmarks speak for themselves), a quiet glow from afar.
    glow.uniforms.uIntensity.value = 0.5 * THREE.MathUtils.smoothstep(d, region.radius * 0.9, region.radius * 2.2);
  });

  return <mesh geometry={QUAD} material={glow} position={[region.center[0], SUN_Y, region.center[1]]} frustumCulled={false} renderOrder={-3} />;
}

/** Every system's sun, for finding your way across open space without guide lines. */
export function RegionSuns() {
  return (
    <>
      {regions.map((r) => (
        <RegionSun key={r.id} region={r} />
      ))}
    </>
  );
}

const DEEP_SPACE = new THREE.Color(FOG_COLOR);
const tint = new THREE.Color();

/**
 * The light and air of the system the camera is in. One point light travels
 * to the nearest system's star and takes on its colour and strength (one
 * light, never more: the light count must stay fixed). The fog, background
 * and sky horizon take on the system's tint, easing back to deep-space navy
 * between systems.
 */
export function RegionAmbience() {
  const light = useRef<THREE.PointLight>(null);
  const scene = useThree((s) => s.scene);
  const state = useRef({ current: null as RegionId | null, level: 0 });

  useFrame(({ camera }, delta) => {
    // On a planet's surface the planet tints the air and light itself.
    if (director.onPlanet) {
      if (light.current) light.current.intensity = 0;
      return;
    }
    const dt = Math.min(delta, 0.1);
    const { region, edge } = nearestRegion(regions, camera.position.x, camera.position.z);
    // 1 inside the system, fading to 0 a little way out into open space.
    const presence = 1 - THREE.MathUtils.smoothstep(edge, 0, 90);

    // The light: fade out, move to the new system, fade back in.
    const s = state.current;
    const l = light.current;
    if (l) {
      if (s.current !== region.id) {
        s.level = Math.max(0, s.level - dt * 3);
        if (s.level === 0 || s.current === null) {
          s.current = region.id;
          const r = regionById[region.id];
          l.color.set(r.light.color);
          l.distance = r.light.distance;
          l.position.set(r.center[0] + r.light.offset[0], r.light.offset[1], r.center[1] + r.light.offset[2]);
        }
      } else {
        s.level = Math.min(1, s.level + dt * 2);
      }
      const r = regionById[s.current ?? region.id];
      l.intensity = r.light.intensity * s.level * (s.current === region.id ? Math.max(presence, 0.15) : 1);
    }

    // The air: deep space between systems, the system's own tint inside one.
    tint.set(region.ambience);
    const target = tint.lerp(DEEP_SPACE, 1 - presence);
    ambience.color.lerp(target, 1 - Math.exp(-1.5 * dt));
    if (scene.fog) scene.fog.color.copy(ambience.color);
    if (scene.background instanceof THREE.Color) scene.background.copy(ambience.color);
  });

  return <pointLight ref={light} decay={2} intensity={0} />;
}

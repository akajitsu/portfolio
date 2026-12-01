"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { worldTime } from "@/explore/lib/time";
import { billboardFragment, billboardVertex } from "@/explore/shaders/billboard";

// One quad geometry shared by every billboard in the world.
const QUAD = new THREE.PlaneGeometry(1, 1);

type Props = {
  position?: [number, number, number];
  /** Diameter in world units. */
  size: number;
  color: string;
  /** Overall brightness; values above ~1 bloom. */
  intensity?: number;
  /** Even ray count; 0 for a round glow. */
  rays?: number;
  /** Core radius (0 = no core, just halo/rays). */
  core?: number;
  halo?: number;
  /** Halo tightness: larger = smaller halo. */
  falloff?: number;
  rayAmount?: number;
  rotation?: number;
  rotationSpeed?: number;
  /** Gentle breathing amount, 0…1. */
  pulse?: number;
  phase?: number;
  renderOrder?: number;
  /** Access to the mesh, e.g. to animate `material.uniforms.uIntensity` per frame. */
  ref?: React.Ref<THREE.Mesh>;
};

/**
 * A camera-facing star glyph or glow in world units. Faces the camera in the
 * vertex shader, so it costs no per-frame JavaScript.
 */
export default function BillboardStar({
  position,
  size,
  color,
  intensity = 1,
  rays = 0,
  core = 0,
  halo = 0.6,
  falloff = 9,
  rayAmount = 1,
  rotation = 0,
  rotationSpeed = 0,
  pulse = 0,
  phase = 0,
  renderOrder,
  ref,
}: Props) {
  const linearColor = useMemo(() => new THREE.Color(color), [color]);

  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: billboardVertex,
        fragmentShader: billboardFragment,
        uniforms: {
          uTime: worldTime,
          uSize: { value: size },
          uColor: { value: linearColor },
          uRays: { value: rays },
          uRot: { value: rotation },
          uRotSpeed: { value: rotationSpeed },
          uCore: { value: core },
          uHalo: { value: halo },
          uFalloff: { value: falloff },
          uRayAmount: { value: rayAmount },
          uIntensity: { value: intensity },
          uPulse: { value: pulse },
          uPhase: { value: phase },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [size, linearColor, rays, rotation, rotationSpeed, core, halo, falloff, rayAmount, intensity, pulse, phase],
  );

  return <mesh ref={ref} position={position} geometry={QUAD} material={material} frustumCulled={false} renderOrder={renderOrder} />;
}

"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { atmosphereFragment, atmosphereVertex } from "@/explore/shaders/surfaces";

const SPHERE = new THREE.SphereGeometry(1, 48, 32);

type Props = {
  radius: number;
  color: string;
  intensity?: number;
  /** Higher = thinner rim. */
  power?: number;
  /** Access to the mesh, e.g. to animate `material.uniforms.uIntensity`. */
  ref?: React.Ref<THREE.Mesh>;
};

/** A soft fresnel rim of light around a sphere of the given radius. */
export default function Atmosphere({ radius, color, intensity = 1.2, power = 3, ref }: Props) {
  const linearColor = useMemo(() => new THREE.Color(color), [color]);
  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: atmosphereVertex,
        fragmentShader: atmosphereFragment,
        uniforms: {
          uColor: { value: linearColor },
          uPower: { value: power },
          uIntensity: { value: intensity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [linearColor, power, intensity],
  );
  return <mesh ref={ref} geometry={SPHERE} material={material} scale={radius * 1.07} />;
}

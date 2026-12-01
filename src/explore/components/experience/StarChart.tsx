"use client";

import * as THREE from "three";
import { WORLD_CENTER, WORLD_RADIUS } from "@/explore/data/destinations";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { chartFragment, chartVertex } from "@/explore/shaders/surfaces";

const FLOOR_Y = -8;

/**
 * The edge of the universe: one faint graduated rim far beneath the ship,
 * where it's turned back — so the boundary is never a surprise. Nothing is
 * drawn under the star systems themselves (the environment stays clean).
 * Only the rim's narrow band is drawn, so the vast empty middle costs nothing.
 */
export default function StarChart() {
  const geometry = useDisposable(() => new THREE.RingGeometry(WORLD_RADIUS - 4, WORLD_RADIUS + 2, 256, 1).rotateX(-Math.PI / 2), []);
  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: chartVertex,
        fragmentShader: chartFragment,
        uniforms: {
          uColor: { value: new THREE.Color(PALETTE.antiqueGold) },
          uCenter: { value: new THREE.Vector2(WORLD_CENTER[0], WORLD_CENTER[2]) },
          uRadius: { value: WORLD_RADIUS },
          uOpacity: { value: 0.12 },
        },
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  return <mesh geometry={geometry} material={material} position={[WORLD_CENTER[0], FLOOR_Y, WORLD_CENTER[2]]} renderOrder={-4} />;
}

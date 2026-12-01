"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";

type Faded = { material: THREE.Material; base: number };

/**
 * Fades its contents with the camera's distance: fully drawn within `near`,
 * gone beyond `far` (hidden outright there, so it costs nothing). For detail
 * that only belongs up close — lines especially: they're drawn a fixed number
 * of pixels wide, so from across the universe they'd stay sharp strokes in
 * the sky. Each material's own opacity is its full-strength value.
 */
export default function DistanceFade({ near, far, children }: { near: number; far: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const faded = useRef<Faded[] | null>(null);
  const centre = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    // Children mount with the group, so their materials are all there on the first frame.
    if (!faded.current) {
      const found: Faded[] = [];
      g.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const material of Array.isArray(m) ? m : m ? [m] : []) {
          if (!found.some((f) => f.material === material)) found.push({ material, base: material.opacity });
        }
      });
      faded.current = found;
    }
    g.getWorldPosition(centre);
    const f = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(centre), near, far);
    g.visible = f > 0.002;
    // Written every frame (a handful of materials): a re-render can't leave a stale opacity behind.
    for (const { material, base } of faded.current) material.opacity = base * f;
  });

  return <group ref={group}>{children}</group>;
}

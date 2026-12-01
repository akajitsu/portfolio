import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, type RefObject } from "react";
import * as THREE from "three";
import { addCollider } from "@/explore/lib/colliders";
import type { Collider } from "@/explore/lib/shipPhysics";

const tmp = new THREE.Vector3();

/**
 * Makes an object solid to the ship: a vertical cylinder of `radius` centred
 * on the object's world position, kept up to date every frame (so orbiting
 * and drifting objects work without extra code).
 */
export function useCollider(ref: RefObject<THREE.Object3D | null>, radius: number) {
  const collider = useMemo<Collider>(() => ({ x: 1e9, z: 1e9, radius }), [radius]);

  useEffect(() => addCollider(collider), [collider]);

  useFrame(() => {
    const obj = ref.current;
    if (!obj) return;
    obj.getWorldPosition(tmp);
    collider.x = tmp.x;
    collider.z = tmp.z;
  });
}

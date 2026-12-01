import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, type RefObject } from "react";
import * as THREE from "three";
import { addInteractable, type Interactable } from "@/explore/lib/interactables";

const tmp = new THREE.Vector3();

type Options = Omit<Interactable, "x" | "y" | "z">;

/**
 * Registers an object the ship can interact with (see lib/interactables.ts),
 * keeping its world position current every frame so moving items work.
 */
export function useInteractable(ref: RefObject<THREE.Object3D | null>, { destination, item, label, radius, frameRadius }: Options) {
  const entry = useMemo<Interactable>(
    () => ({ destination, item, label, radius, frameRadius, x: 1e9, y: 0, z: 1e9 }),
    [destination, item, label, radius, frameRadius],
  );

  useEffect(() => addInteractable(entry), [entry]);

  useFrame(() => {
    const obj = ref.current;
    if (!obj) return;
    obj.getWorldPosition(tmp);
    entry.x = tmp.x;
    entry.y = tmp.y;
    entry.z = tmp.z;
  });
}

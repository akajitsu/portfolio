"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import Floating from "@/explore/components/experience/primitives/Floating";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { worldTime } from "@/explore/lib/time";
import type { Destination } from "@/explore/types/world";

// The 3D version of ASTRA's engraved star glyph: long rays toward the 12
// vertices of an icosahedron, short rays toward the 20 vertices of its dual
// dodecahedron. Evenly spread, so it reads as a radiant burst from any angle.
const PHI = (1 + Math.sqrt(5)) / 2;
const signs = (v: number[]) =>
  v.reduce<number[][]>((acc, x) => acc.flatMap((p) => (x === 0 ? [[...p, 0]] : [[...p, x], [...p, -x]])), [[]]);
const ICOSA = [[0, 1, PHI], [1, PHI, 0], [PHI, 0, 1]].flatMap(signs);
const DODECA = [[1, 1, 1], [0, 1 / PHI, PHI], [1 / PHI, PHI, 0], [PHI, 0, 1 / PHI]].flatMap(signs);
const RAYS: { dir: THREE.Vector3; length: number; width: number }[] = [
  ...ICOSA.map((d) => ({ dir: new THREE.Vector3(...d).normalize(), length: 4.8, width: 0.3 })),
  ...DODECA.map((d) => ({ dir: new THREE.Vector3(...d).normalize(), length: 2.3, width: 0.2 })),
];

const UP = new THREE.Vector3(0, 1, 0);

/**
 * The Welcome Star — where every journey begins. A faceted gold star with a
 * blazing core, wrapped in two slowly turning orbital rings.
 */
export default function WelcomeStar({ destination }: { destination: Destination }) {
  const anchor = useRef<THREE.Group>(null);
  useCollider(anchor, 5.4); // the spikes reach ~5.35
  const star = useRef<THREE.Group>(null);
  const spikes = useRef<THREE.InstancedMesh>(null);
  const ringA = useRef<THREE.Group>(null);
  const ringB = useRef<THREE.Group>(null);

  // A four-sided spike with its base at the origin and tip at +1 on Y.
  const spikeGeometry = useDisposable(() => new THREE.ConeGeometry(1, 1, 4, 1).translate(0, 0.5, 0), []);
  const coreColor = useMemo(() => new THREE.Color("#fff0cc").multiplyScalar(3.2), []);

  useLayoutEffect(() => {
    const mesh = spikes.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    RAYS.forEach((r, i) => {
      q.setFromUnitVectors(UP, r.dir);
      m.compose(r.dir.clone().multiplyScalar(0.55), q, new THREE.Vector3(r.width, r.length, r.width));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  useFrame(() => {
    const t = worldTime.value;
    if (star.current) {
      star.current.rotation.y = t * 0.12;
      star.current.rotation.x = Math.sin(t * 0.07) * 0.25;
    }
    if (ringA.current) ringA.current.rotation.z = t * 0.22;
    if (ringB.current) ringB.current.rotation.z = -t * 0.16;
  });

  return (
    <group ref={anchor} position={destination.position}>
      <Floating amplitude={0.4} speed={0.45}>
        <group ref={star}>
          <instancedMesh ref={spikes} args={[spikeGeometry, undefined, RAYS.length]}>
            <meshStandardMaterial
              color="#e9c47a"
              metalness={1}
              roughness={0.26}
              emissive="#c8913c"
              emissiveIntensity={0.5}
              flatShading
            />
          </instancedMesh>
          <mesh>
            <icosahedronGeometry args={[0.95, 2]} />
            <meshBasicMaterial color={coreColor} toneMapped={false} />
          </mesh>
        </group>

        <BillboardStar size={9} color={PALETTE.warmYellow} halo={0.95} falloff={7} intensity={0.85} pulse={0.08} />
        <BillboardStar size={24} color={PALETTE.gold} halo={0.3} falloff={6} intensity={0.28} />

        <group rotation={[1.15, 0.3, 0]}>
          <group ref={ringA}>
            <mesh>
              <torusGeometry args={[4.6, 0.04, 8, 200]} />
              <meshStandardMaterial color={PALETTE.gold} metalness={1} roughness={0.3} emissive={PALETTE.gold} emissiveIntensity={1.4} />
            </mesh>
            {[0, 2.1, 4.2].map((a) => (
              <mesh key={a} position={[Math.cos(a) * 4.6, Math.sin(a) * 4.6, 0]}>
                <sphereGeometry args={[0.14, 16, 12]} />
                <meshBasicMaterial color={coreColor} toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>
        <group rotation={[-0.85, -0.5, 0.4]}>
          <group ref={ringB}>
            <mesh>
              <torusGeometry args={[5.5, 0.03, 8, 220]} />
              <meshStandardMaterial color={PALETTE.champagne} metalness={1} roughness={0.3} emissive={PALETTE.gold} emissiveIntensity={1.1} />
            </mesh>
            {[1, 3.6].map((a) => (
              <mesh key={a} position={[Math.cos(a) * 5.5, Math.sin(a) * 5.5, 0]}>
                <sphereGeometry args={[0.1, 16, 12]} />
                <meshBasicMaterial color={coreColor} toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>

        <HitTarget destination="welcome" radius={4.6} />
      </Floating>
    </group>
  );
}

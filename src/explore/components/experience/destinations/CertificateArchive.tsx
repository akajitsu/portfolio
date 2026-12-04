"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import DistanceFade from "@/explore/components/experience/primitives/DistanceFade";
import Floating from "@/explore/components/experience/primitives/Floating";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import { certificates } from "@/explore/data/achievements";
import { useInteractable } from "@/explore/hooks/useInteractable";
import { PALETTE } from "@/explore/lib/constants";
import { ARCHIVE_ITEM } from "@/explore/lib/interactables";
import { useWorld } from "@/explore/store/world";
import type { Destination } from "@/explore/types/world";

/**
 * Where the archive floats, from the Constellation of Experience's centre:
 * west of the figure and a little north, in view as the ship arrives from the
 * Nebula, inside the destination's reach (so E and clicks work there).
 */
export const ARCHIVE_OFFSET: [number, number, number] = [-13, 1, -4];

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/**
 * The Certificate Archive: a small floating observatory beside the
 * Constellation of Experience — an armillary of three turning gold rings with
 * a lamp at its heart, and one golden plate for each certificate in
 * src/data/certificates.ts circling inside it. Fly close (or click it) to
 * open the archive; the map can also take you straight to it. Plain unlit
 * materials, a handful of meshes: nothing heavy, and no certificate images
 * are loaded here — only when the archive's panel is opened.
 */
export default function CertificateArchive({ destination }: { destination: Destination }) {
  const anchor = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group>(null);
  const plates = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.Mesh>(null);
  const glow = useRef(0);
  const count = Math.max(certificates.length, 1);

  useInteractable(anchor, { destination: "experience", item: ARCHIVE_ITEM, label: "Certificate Archive", radius: 4.6, frameRadius: 4.2 });

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = useWorld.getState();
    const still = s.reducedMotion;
    const active =
      (s.target?.destination === "experience" && s.target.item === ARCHIVE_ITEM) || (s.panel?.destination === "experience" && s.panel.item === ARCHIVE_ITEM);
    glow.current += ((active ? 1 : 0) - glow.current) * ease(4, dt);
    if (!still) {
      if (rings.current) {
        const [a, b, c] = rings.current.children;
        a.rotation.z += dt * 0.12;
        b.rotation.x += dt * 0.09;
        c.rotation.y += dt * 0.15;
      }
      if (plates.current) plates.current.rotation.y += dt * (0.18 + glow.current * 0.25);
    }
    const mat = lamp.current?.material as THREE.ShaderMaterial | undefined;
    if (mat) {
      mat.uniforms.uIntensity.value = 1.5 + glow.current * 1.4;
      mat.uniforms.uSize.value = 3.4 * (1 + glow.current * 0.3);
    }
  });

  const [x, y, z] = destination.position;
  return (
    <group position={[x + ARCHIVE_OFFSET[0], y + ARCHIVE_OFFSET[1], z + ARCHIVE_OFFSET[2]]}>
      <Floating amplitude={0.3} speed={0.35} phase={4}>
        <group ref={anchor}>
          {/* The lamp at the heart — what you see from across the system */}
          <BillboardStar ref={lamp} size={3.4} color={PALETTE.warmYellow} rays={8} core={0.14} halo={0.55} rayAmount={0.9} intensity={1.5} pulse={0.1} phase={1.7} />
          {/* Up close: the armillary and the plates */}
          <DistanceFade near={60} far={120}>
            <group ref={rings}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[2.3, 0.04, 8, 96]} />
                <meshBasicMaterial color={PALETTE.gold} transparent opacity={0.85} depthWrite={false} />
              </mesh>
              <mesh rotation={[0.35, 0, 0.9]}>
                <torusGeometry args={[2.05, 0.03, 8, 96]} />
                <meshBasicMaterial color={PALETTE.antiqueGold} transparent opacity={0.75} depthWrite={false} />
              </mesh>
              <mesh rotation={[1.1, 0.4, 0]}>
                <torusGeometry args={[2.55, 0.025, 8, 96]} />
                <meshBasicMaterial color={PALETTE.champagne} transparent opacity={0.5} depthWrite={false} />
              </mesh>
            </group>
            <group ref={plates}>
              {Array.from({ length: count }, (_, i) => {
                const a = (i / count) * Math.PI * 2;
                return (
                  <group key={i} position={[Math.sin(a) * 1.25, -0.1 + (i % 2) * 0.25, Math.cos(a) * 1.25]} rotation={[0, a, 0]}>
                    {/* A certificate: a pale plate in a gold frame */}
                    <mesh position={[0, 0, -0.01]}>
                      <planeGeometry args={[0.98, 0.76]} />
                      <meshBasicMaterial color={PALETTE.gold} transparent opacity={0.9} side={THREE.DoubleSide} depthWrite={false} />
                    </mesh>
                    <mesh>
                      <planeGeometry args={[0.86, 0.64]} />
                      <meshBasicMaterial color={PALETTE.champagne} transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
                    </mesh>
                  </group>
                );
              })}
            </group>
          </DistanceFade>
          <HitTarget destination="experience" item={ARCHIVE_ITEM} radius={2.7} />
        </group>
      </Floating>
    </group>
  );
}

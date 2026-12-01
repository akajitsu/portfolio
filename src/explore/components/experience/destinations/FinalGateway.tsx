"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import Floating from "@/explore/components/experience/primitives/Floating";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import OrbitPath from "@/explore/components/experience/primitives/OrbitPath";
import StarPoints, { type StarData } from "@/explore/components/experience/primitives/StarPoints";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { worldTime } from "@/explore/lib/time";
import { createCloudTexture } from "@/explore/lib/textures";
import type { Destination } from "@/explore/types/world";

const RIM = 5;
const TICKS = 72;
const ZODIAC = 12;

/** An invisible collider on one side of the gate's rim. */
function GatePost({ x }: { x: number }) {
  const ref = useRef<THREE.Object3D>(null);
  useCollider(ref, 0.6);
  return <object3D ref={ref} position={[x, 0, 0]} />;
}

/** The twelve stars of the zodiac ring, as one star layer. */
function zodiacStars(): StarData {
  const c = new THREE.Color();
  const d: StarData = {
    positions: new Float32Array(ZODIAC * 3),
    colors: new Float32Array(ZODIAC * 3),
    sizes: new Float32Array(ZODIAC),
    rays: new Float32Array(ZODIAC),
    phases: new Float32Array(ZODIAC),
    rotations: new Float32Array(ZODIAC),
  };
  for (let i = 0; i < ZODIAC; i++) {
    const a = (i / ZODIAC) * Math.PI * 2;
    d.positions.set([Math.cos(a) * 6.6, Math.sin(a) * 6.6, 0], i * 3);
    c.set(i % 3 === 0 ? PALETTE.warmYellow : PALETTE.gold).multiplyScalar(i % 3 === 0 ? 2 : 1.4);
    d.colors.set([c.r, c.g, c.b], i * 3);
    d.sizes[i] = i % 3 === 0 ? 1.5 : 1;
    d.rays[i] = i % 3 === 0 ? 8 : 4;
    d.phases[i] = i * 0.9;
    d.rotations[i] = a;
  }
  return d;
}

/**
 * The Final Destination: an astrolabe-like gate. A gold rim, a graduated dial
 * and a ring of twelve zodiac stars turn against each other around a veil of
 * warm light, with a bright star at its heart. It faces south, toward
 * travellers arriving from the rest of the universe.
 */
export default function FinalGateway({ destination }: { destination: Destination }) {
  const dial = useRef<THREE.Group>(null);
  const zodiacRing = useRef<THREE.Group>(null);
  const swirl = useRef<THREE.Mesh>(null);
  const ticks = useRef<THREE.InstancedMesh>(null);

  const stars = useMemo(zodiacStars, []);
  const cloud = useDisposable(() => createCloudTexture(57), []);
  const veil = useDisposable(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(255,255,255,0.35)");
    g.addColorStop(0.92, "rgba(255,255,255,0.12)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  }, []);

  useLayoutEffect(() => {
    const mesh = ticks.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < TICKS; i++) {
      const a = (i / TICKS) * Math.PI * 2;
      const long = i % 6 === 0;
      const len = long ? 0.55 : 0.28;
      const r = RIM + 0.2 + len / 2;
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
      m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0), q, new THREE.Vector3(long ? 0.06 : 0.035, len, 0.04));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  useFrame(() => {
    const t = worldTime.value;
    if (dial.current) dial.current.rotation.z = t * 0.05;
    if (zodiacRing.current) zodiacRing.current.rotation.z = -t * 0.035;
    if (swirl.current) swirl.current.rotation.z = t * 0.12;
  });

  return (
    <group position={destination.position}>
      <Floating amplitude={0.3} speed={0.4} phase={3}>
        {/* Where the rim crosses the flight plane: solid, so the ship flies through the middle. */}
        <GatePost x={-RIM - 0.25} />
        <GatePost x={RIM + 0.25} />

        {/* Rim and outer hairline */}
        <mesh>
          <torusGeometry args={[RIM, 0.12, 16, 240]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={1} roughness={0.25} emissive={PALETTE.gold} emissiveIntensity={0.9} />
        </mesh>
        <mesh>
          <torusGeometry args={[RIM + 1.05, 0.035, 8, 240]} />
          <meshStandardMaterial color={PALETTE.champagne} metalness={1} roughness={0.3} emissive={PALETTE.gold} emissiveIntensity={1.2} />
        </mesh>

        {/* Graduated dial */}
        <group ref={dial}>
          <instancedMesh ref={ticks} args={[undefined, undefined, TICKS]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={PALETTE.gold} metalness={1} roughness={0.3} emissive={PALETTE.gold} emissiveIntensity={1} />
          </instancedMesh>
        </group>

        {/* Ring of zodiac stars */}
        <group ref={zodiacRing}>
          <StarPoints data={stars} attenuate twinkle={0.6} />
        </group>

        {/* Inner dashed circle */}
        <group rotation={[Math.PI / 2, 0, 0]}>
          <OrbitPath radius={4.3} dashed opacity={0.5} color={PALETTE.champagne} />
        </group>

        {/* The veil of light, with a slowly turning swirl */}
        <mesh>
          <circleGeometry args={[4.3, 64]} />
          <meshBasicMaterial
            color={PALETTE.gold}
            alphaMap={veil}
            transparent
            opacity={0.18}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh ref={swirl} position={[0, 0, 0.02]}>
          <circleGeometry args={[4.3, 64]} />
          <meshBasicMaterial
            color={PALETTE.champagne}
            alphaMap={cloud}
            transparent
            opacity={0.32}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* The heart of the gate */}
        <BillboardStar size={7} color={PALETTE.warmYellow} rays={8} core={0.12} halo={0.6} rayAmount={1.2} intensity={2.2} pulse={0.1} rotationSpeed={0.04} />
        <BillboardStar size={30} color={PALETTE.gold} halo={0.28} falloff={5} intensity={0.5} />
        <HitTarget destination="contact" radius={4.4} />
      </Floating>
    </group>
  );
}

"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { Group, Mesh, MeshStandardMaterial, ShaderMaterial } from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import Floating from "@/explore/components/experience/primitives/Floating";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import NebulaCloud, { makeCloudSprites } from "@/explore/components/experience/primitives/NebulaCloud";
import { skillCategories } from "@/explore/data/skills";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { useInteractable } from "@/explore/hooks/useInteractable";
import { PALETTE } from "@/explore/lib/constants";
import { QUALITY_PRESETS } from "@/explore/lib/quality";
import { worldTime } from "@/explore/lib/time";
import { createCloudTexture } from "@/explore/lib/textures";
import { useWorld } from "@/explore/store/world";
import type { Destination } from "@/explore/types/world";

// Light tints so every crystal stands out against the blue cloud.
const CRYSTAL_COLORS = [PALETTE.warmYellow, "#c3cdf0", PALETTE.lavender, PALETTE.champagne];

/**
 * The Nebula of Knowledge: a soft lavender-and-blue cloud with one crystal
 * per skill category (from src/data/skills.ts) turning slowly inside it.
 * Phase 3 fills each crystal with its actual technologies.
 */
export default function KnowledgeNebula({ destination }: { destination: Destination }) {
  const quality = useWorld((s) => s.quality);
  const preset = QUALITY_PRESETS[quality];
  const ring = useRef<Group>(null);
  const texture = useDisposable(() => createCloudTexture(31), []);

  const sprites = useMemo(
    () =>
      makeCloudSprites({
        count: preset.cloudLayers * 2,
        seed: 9,
        spread: [9, 4, 9],
        scale: [10, 20],
        alpha: [0.2, 0.42],
        // No gold here: additive gold over navy turns muddy brown.
        colors: [PALETTE.lavender, PALETTE.dustyBlue, PALETTE.dustyBlue, PALETTE.navyLift, "#5a4f8f"],
      }),
    [preset.cloudLayers],
  );

  const crystals = useMemo(
    () =>
      skillCategories.map((c, i) => {
        const a = (i / skillCategories.length) * Math.PI * 2;
        return {
          id: c.id,
          title: c.title,
          position: [Math.cos(a) * 5, Math.sin(i * 1.9) * 1.4, Math.sin(a) * 5] as [number, number, number],
          color: CRYSTAL_COLORS[i % CRYSTAL_COLORS.length],
          phase: i * 1.6,
        };
      }),
    [],
  );

  useFrame(() => {
    if (ring.current) ring.current.rotation.y = worldTime.value * 0.06;
  });

  return (
    <group position={destination.position}>
      <NebulaCloud sprites={sprites} texture={texture} intensity={0.9} />
      <BillboardStar size={20} color={PALETTE.dustyBlue} halo={0.35} falloff={4} intensity={0.4} />

      <group ref={ring}>
        {crystals.map((c) => (
          <CrystalSlot key={c.id} id={c.id} title={c.title} position={c.position} color={c.color} phase={c.phase} />
        ))}
      </group>
    </group>
  );
}

type SlotProps = { id: string; title: string; position: [number, number, number]; color: string; phase: number };

/**
 * One skill category's crystal on the slowly turning ring: solid to the ship,
 * and something to visit — it brightens and spins faster when targeted.
 */
function CrystalSlot({ id, title, position, color, phase }: SlotProps) {
  const slot = useRef<Group>(null);
  const glow = useRef(0);
  const halo = useRef<Mesh>(null);
  useCollider(slot, 1);
  useInteractable(slot, { destination: "knowledge", item: id, label: title, radius: 3.8, frameRadius: 4 });

  useFrame((_, delta) => {
    const s = useWorld.getState();
    const active = (s.target?.destination === "knowledge" && s.target.item === id) || (s.panel?.destination === "knowledge" && s.panel.item === id);
    glow.current += ((active ? 1 : 0) - glow.current) * (1 - Math.exp(-4 * Math.min(delta, 0.1)));
    const mat = halo.current?.material as ShaderMaterial | undefined;
    if (mat) mat.uniforms.uIntensity.value = 0.7 + glow.current * 1.1;
  });

  return (
    <group ref={slot} position={position}>
      <Floating amplitude={0.45} speed={0.6} phase={phase}>
        <Crystal color={color} phase={phase} glow={glow} />
        <BillboardStar ref={halo} size={3.4} color={color} halo={0.55} falloff={7} intensity={0.7} />
        <HitTarget destination="knowledge" item={id} radius={1.4} />
      </Floating>
    </group>
  );
}

function Crystal({ color, phase, glow }: { color: string; phase: number; glow: React.RefObject<number> }) {
  const mesh = useRef<Group>(null);
  const material = useRef<MeshStandardMaterial>(null);
  const spin = useRef(phase);
  const lastT = useRef(worldTime.value);
  useFrame(() => {
    const dt = worldTime.value - lastT.current;
    lastT.current = worldTime.value;
    spin.current += dt * (0.4 + glow.current * 1.4);
    if (mesh.current) mesh.current.rotation.y = spin.current;
    if (material.current) material.current.emissiveIntensity = 0.45 + glow.current * 0.9;
  });
  return (
    <group ref={mesh}>
      <mesh scale={[0.75, 1.15, 0.75]}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial ref={material} color={color} emissive={color} emissiveIntensity={0.45} metalness={0.25} roughness={0.12} flatShading />
      </mesh>
    </group>
  );
}

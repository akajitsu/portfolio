"use client";

import { Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import Floating from "@/explore/components/experience/primitives/Floating";
import DistanceFade from "@/explore/components/experience/primitives/DistanceFade";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import RevealLine from "@/explore/components/experience/primitives/RevealLine";
import { journey } from "@/explore/data/experience";
import { useInteractable } from "@/explore/hooks/useInteractable";
import { PALETTE } from "@/explore/lib/constants";
import { useWorld } from "@/explore/store/world";
import type { TimelineEntry, TimelineKind } from "@/explore/types/portfolio";
import type { Destination } from "@/explore/types/world";

/** Each kind of milestone gets its own star glyph. */
const KIND_RAYS: Record<TimelineKind, number> = {
  education: 8,
  leadership: 8,
  work: 6,
  project: 6,
  learning: 4,
  milestone: 4,
};

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/**
 * The Constellation of Experience: one star per journey entry, joined in
 * order from the oldest (low, left) to the newest (high, right), rising like
 * a path. Not-yet-written milestones sit at the tip as dim, unlit stars.
 * Each lit star can be visited: fly close (or click it) to read about it.
 * Entries come from src/data/experience.ts.
 */
export default function ExperienceConstellation({ destination }: { destination: Destination }) {
  const stars = useMemo(() => {
    // Keep each entry's index in `journey` — it's how panels refer to it.
    const indexed = journey.map((entry, index) => ({ entry, index }));
    const real = indexed.filter((e) => !e.entry.placeholder).reverse();
    const future = indexed.filter((e) => e.entry.placeholder);
    const ordered = [...real, ...future];
    const n = ordered.length;
    return ordered.map(({ entry, index }, i) => {
      const t = n > 1 ? i / (n - 1) : 0.5;
      const position = new THREE.Vector3(-9 + 18.5 * t, -1.5 + 9 * t + Math.sin(i * 2.1) * 1.4, Math.sin(i * 1.7) * 2.2);
      return { entry, index, order: i, position };
    });
  }, []);

  const segments = useMemo(
    () =>
      stars.slice(0, -1).map((s, i) => {
        const next = stars[i + 1];
        const dir = next.position.clone().sub(s.position).normalize();
        return {
          key: i,
          points: [s.position.clone().addScaledVector(dir, 0.9), next.position.clone().addScaledVector(dir, -0.9)] as [THREE.Vector3, THREE.Vector3],
          toFuture: !!next.entry.placeholder,
        };
      }),
    [stars],
  );

  return (
    <group position={destination.position}>
      <Floating amplitude={0.25} speed={0.3} phase={2}>
        {stars.map((s) =>
          s.entry.placeholder ? (
            <BillboardStar key={s.index} position={s.position.toArray()} size={2.3} color={PALETTE.dustyBlue} core={0.15} halo={0.4} intensity={0.8} />
          ) : (
            <MilestoneStar key={s.index} entry={s.entry} index={s.index} order={s.order} position={s.position} />
          ),
        )}
        {/* The figure's lines only up close: from other systems the stars alone mark it. */}
        <DistanceFade near={70} far={150}>
          {segments.map((s) => (
            <Line
              key={s.key}
              points={s.points}
              color={s.toFuture ? PALETTE.dustyBlue : PALETTE.champagne}
              lineWidth={s.toFuture ? 1 : 1.1}
              transparent
              opacity={s.toFuture ? 0.35 : 0.22}
              depthWrite={false}
              dashed={s.toFuture}
              dashSize={0.5}
              gapSize={0.4}
            />
          ))}
          {/* Discovering the constellation draws its lines in, star by star, oldest to newest. */}
          {segments
            .filter((s) => !s.toFuture)
            .map((s, i) => (
              <RevealLine key={`lit-${s.key}`} points={s.points} destination="experience" color={PALETTE.warmYellow} lineWidth={2.1} delay={0.4 + i * 0.55} duration={0.7} />
            ))}
        </DistanceFade>
      </Floating>
    </group>
  );
}

/** One lit milestone: a star you can fly to, click, and read about. */
function MilestoneStar({ entry, index, order, position }: { entry: TimelineEntry; index: number; order: number; position: THREE.Vector3 }) {
  const anchor = useRef<THREE.Group>(null);
  const star = useRef<THREE.Mesh>(null);
  const glow = useRef(0);
  const item = String(index);
  const base = 1.5;

  useInteractable(anchor, { destination: "experience", item, label: entry.title, radius: 4.2, frameRadius: 5 });

  useFrame((_, delta) => {
    const s = useWorld.getState();
    const active =
      (s.target?.destination === "experience" && s.target.item === item) || (s.panel?.destination === "experience" && s.panel.item === item);
    glow.current += ((active ? 1 : 0) - glow.current) * ease(4, Math.min(delta, 0.1));
    const mat = star.current?.material as THREE.ShaderMaterial | undefined;
    if (mat) {
      mat.uniforms.uIntensity.value = base + glow.current * 1.4;
      mat.uniforms.uSize.value = (entry.current ? 4.6 : 3.6) * (1 + glow.current * 0.25);
    }
  });

  return (
    <group ref={anchor} position={position}>
      <BillboardStar
        ref={star}
        size={entry.current ? 4.6 : 3.6}
        color={entry.current ? PALETTE.warmYellow : PALETTE.gold}
        rays={KIND_RAYS[entry.kind]}
        core={0.13}
        halo={0.5}
        rayAmount={1.1}
        intensity={base}
        rotation={order * 0.7}
        pulse={0.12}
        phase={order * 1.3}
      />
      <HitTarget destination="experience" item={item} radius={1.5} />
    </group>
  );
}

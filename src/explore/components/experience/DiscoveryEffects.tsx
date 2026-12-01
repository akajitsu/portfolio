"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import Particles, { type ParticlesApi } from "@/explore/components/experience/primitives/Particles";
import { destinations } from "@/explore/data/destinations";
import { PALETTE } from "@/explore/lib/constants";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

const SPARK_COLORS = { hot: "#fff4d6", warm: PALETTE.warmYellow, cool: PALETTE.gold, hotBoost: 2.6 };
const SPARKS_PER_DISCOVERY = 90;

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** A quick rise and slow fade: the shape of a discovery flare over time (seconds). */
const flareCurve = (t: number) => (1 - Math.exp(-t * 7)) * Math.exp(-t * 0.85);

/**
 * How destinations show they've been found:
 *  • an aura over each landmark — barely there until discovered, a steady
 *    warm glow after, brighter while the ship is near;
 *  • the moment of discovery: the aura flares gold and a burst of sparks
 *    blooms out and slowly drifts up.
 */
export default function DiscoveryEffects() {
  const auras = useRef<(THREE.Mesh | null)[]>([]);
  const level = useRef(destinations.map(() => 0));
  const discoveredAt = useRef<Partial<Record<DestinationId, number>>>({});
  const seen = useRef(new Set(useWorld.getState().discovered));
  const sparks = useRef<ParticlesApi>(null);
  const clock = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    clock.current += dt;
    sparks.current?.setTime(clock.current);
    const s = useWorld.getState();
    const reduced = s.reducedMotion;

    destinations.forEach((d, i) => {
      const found = s.discovered.includes(d.id);
      if (found && !seen.current.has(d.id)) {
        seen.current.add(d.id);
        discoveredAt.current[d.id] = clock.current;
        if (!reduced) burst(d.position, d.focusOffset, d.frameRadius);
      }
      const target = (found ? 0.14 : 0.035) + (s.nearDestination === d.id ? 0.16 : 0);
      level.current[i] += (target - level.current[i]) * ease(3, dt);
      const at = discoveredAt.current[d.id];
      const flare = at === undefined ? 0 : flareCurve(clock.current - at) * (reduced ? 0.4 : 0.9);
      const mat = auras.current[i]?.material as THREE.ShaderMaterial | undefined;
      if (mat) mat.uniforms.uIntensity.value = level.current[i] + flare;
    });
  });

  function burst(position: readonly number[], offset: readonly number[], radius: number) {
    const api = sparks.current;
    if (!api) return;
    const cx = position[0] + offset[0];
    const cy = position[1] + offset[1];
    const cz = position[2] + offset[2];
    for (let i = 0; i < SPARKS_PER_DISCOVERY; i++) {
      // Random direction, flattened a little so the burst reads as a ring around the landmark.
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const speed = 3.5 + Math.random() * 7;
      const start = radius * 0.35;
      api.emit(
        cx + Math.cos(a) * r * start,
        cy + u * start * 0.6,
        cz + Math.sin(a) * r * start,
        Math.cos(a) * r * speed,
        u * speed * 0.55,
        Math.sin(a) * r * speed,
        1.8 + Math.random() * 1.6,
        0.35 + Math.random() * 0.45,
      );
    }
  }

  return (
    <>
      {destinations.map((d, i) => (
        <BillboardStar
          key={d.id}
          ref={(m) => {
            auras.current[i] = m;
          }}
          position={[d.position[0] + d.focusOffset[0], d.position[1] + d.focusOffset[1], d.position[2] + d.focusOffset[2]]}
          size={d.frameRadius * 2.2}
          color={d.accent}
          halo={0.55}
          falloff={4.5}
          intensity={0}
        />
      ))}
      <Particles ref={sparks} count={SPARKS_PER_DISCOVERY * 2} colors={SPARK_COLORS} drag={1.5} rise={0.35} />
    </>
  );
}

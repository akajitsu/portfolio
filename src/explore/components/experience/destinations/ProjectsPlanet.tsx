"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group, Mesh } from "three";
import ProjectPlanet from "@/explore/components/experience/destinations/ProjectPlanet";
import Atmosphere from "@/explore/components/experience/primitives/Atmosphere";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import Floating from "@/explore/components/experience/primitives/Floating";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import { realProjects } from "@/explore/data/projects";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { worldTime } from "@/explore/lib/time";
import { createCelestialGlobeTextures } from "@/explore/lib/textures";
import type { Destination } from "@/explore/types/world";

const AXIAL_TILT = (23.4 * Math.PI) / 180;

/**
 * The Planet of Projects: an antique celestial globe — navy, engraved with a
 * gold graticule and ecliptic — with every project orbiting it as its own
 * small world. Projects come from src/data/projects.ts.
 */
export default function ProjectsPlanet({ destination }: { destination: Destination }) {
  const anchor = useRef<Group>(null);
  useCollider(anchor, 4); // globe (3) plus its meridian ring (3.55)
  const globe = useRef<Mesh>(null);
  const textures = useDisposable(() => createCelestialGlobeTextures(77), []);

  useFrame(() => {
    if (globe.current) globe.current.rotation.y = worldTime.value * 0.05;
  });

  return (
    <group ref={anchor} position={destination.position}>
      <Floating amplitude={0.3} speed={0.35} phase={1}>
        <group rotation={[0, 0, AXIAL_TILT]}>
          <mesh ref={globe}>
            <sphereGeometry args={[3, 64, 48]} />
            <meshStandardMaterial
              map={textures.map}
              emissiveMap={textures.emissiveMap}
              emissive={PALETTE.gold}
              emissiveIntensity={1.3}
              roughness={0.5}
              metalness={0.2}
            />
          </mesh>
          {/* The globe's brass meridian ring. */}
          <mesh>
            <torusGeometry args={[3.55, 0.045, 10, 160]} />
            <meshStandardMaterial color={PALETTE.gold} metalness={1} roughness={0.28} emissive={PALETTE.antiqueGold} emissiveIntensity={0.5} />
          </mesh>
        </group>
        <Atmosphere radius={3} color={PALETTE.dustyBlue} intensity={0.6} power={3.2} />
        <BillboardStar size={16} color={PALETTE.gold} halo={0.24} falloff={6} intensity={0.45} />
        <HitTarget destination="projects" radius={3.4} />
      </Floating>

      {realProjects.map((project, i) => (
        <ProjectPlanet
          key={project.slug}
          project={project}
          orbitRadius={8.5 + i * 3.8}
          phase={i * 2.4 + 0.6}
          speed={0.07 - i * 0.015}
          tilt={0.08 + i * 0.07}
        />
      ))}
    </group>
  );
}

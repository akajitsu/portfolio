"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import Atmosphere from "@/explore/components/experience/primitives/Atmosphere";
import HitTarget from "@/explore/components/experience/primitives/HitTarget";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { useInteractable } from "@/explore/hooks/useInteractable";
import { worldTime } from "@/explore/lib/time";
import { createBandedPlanetTexture, createMarblePlanetTexture } from "@/explore/lib/textures";
import { ringFragment, ringVertex } from "@/explore/shaders/surfaces";
import { useWorld } from "@/explore/store/world";
import type { Project } from "@/explore/types/portfolio";

/** Stable numeric seed from a slug, so each project's planet always looks the same. */
const seedFrom = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** 0…1, eased: how "awake" this planet is (targeted by the ship, or its panel open). */
type Glow = { value: number };

type Props = {
  project: Project;
  orbitRadius: number;
  /** Starting angle on the orbit, radians. */
  phase: number;
  /** Orbit speed, radians per second. */
  speed: number;
  /** Tilt of the orbit plane, radians. */
  tilt: number;
};

/**
 * One project, as a small world on its own orbit around the Planet of
 * Projects. When the ship comes close (or its panel is open) it wakes up:
 * its atmosphere glows brighter and its ring or book orbit comes alive.
 */
export default function ProjectPlanet({ project, orbitRadius, phase, speed, tilt }: Props) {
  const orbit = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const carrier = useRef<THREE.Group>(null);
  const atmosphere = useRef<THREE.Mesh>(null);
  const glow = useRef<Glow>({ value: 0 }).current;
  const { planet } = project;

  // Solid planet plus the inner part of its ring or book orbit; follows the orbit.
  useCollider(carrier, planet.size * (planet.feature === "ring" ? 1.6 : 1.5));
  useInteractable(carrier, {
    destination: "projects",
    item: project.slug,
    label: project.name,
    radius: planet.size + 5,
    frameRadius: planet.size * 3.2,
  });

  const texture = useDisposable(() => {
    const seed = seedFrom(project.slug);
    return planet.surface === "bands"
      ? createBandedPlanetTexture(planet.palette, seed)
      : createMarblePlanetTexture(planet.palette, seed);
  }, [project.slug, planet.surface, planet.palette]);

  useFrame((_, delta) => {
    const t = worldTime.value;
    if (orbit.current) orbit.current.rotation.y = phase + t * speed;
    if (body.current) body.current.rotation.y = t * 0.18;

    const s = useWorld.getState();
    const active =
      (s.target?.destination === "projects" && s.target.item === project.slug) ||
      (s.panel?.destination === "projects" && s.panel.item === project.slug);
    glow.value += ((active ? 1 : 0) - glow.value) * ease(3.5, Math.min(delta, 0.1));
    const mat = atmosphere.current?.material as THREE.ShaderMaterial | undefined;
    if (mat) mat.uniforms.uIntensity.value = 1.25 + glow.value * 1.7;
  });

  return (
    <group rotation={[tilt, 0, 0]}>
      <group ref={orbit}>
        <group ref={carrier} position={[orbitRadius, 0, 0]}>
          <group rotation={[0, 0, 0.3]}>
            <mesh ref={body}>
              <sphereGeometry args={[planet.size, 48, 32]} />
              <meshStandardMaterial map={texture} roughness={0.78} metalness={0.04} />
            </mesh>
          </group>
          <Atmosphere ref={atmosphere} radius={planet.size} color={planet.atmosphere} intensity={1.25} power={2.8} />
          {planet.feature === "ring" && <PlanetRing size={planet.size} palette={planet.palette} glow={glow} />}
          {planet.feature === "books" && <BookOrbit size={planet.size} palette={planet.palette} glow={glow} />}
          <HitTarget destination="projects" item={project.slug} radius={planet.size * 1.4} />
        </group>
      </group>
    </group>
  );
}

/** Fine concentric ring bands, like the fore-edges of stacked pages. Brightens when the planet wakes. */
function PlanetRing({ size, palette, glow }: { size: number; palette: Project["planet"]["palette"]; glow: Glow }) {
  const inner = size * 1.35;
  const outer = size * 2.25;
  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        uniforms: {
          uInner: { value: inner },
          uOuter: { value: outer },
          uColorA: { value: new THREE.Color(palette[2]) },
          uColorB: { value: new THREE.Color(palette[3]) },
          uOpacity: { value: 0.75 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [inner, outer, palette],
  );
  useFrame(() => {
    material.uniforms.uOpacity.value = 0.75 + glow.value * 0.25 + glow.value * 0.12 * Math.sin(worldTime.value * 2.4);
  });
  return (
    <mesh rotation={[-Math.PI / 2 + 0.38, 0.15, 0]} material={material}>
      <ringGeometry args={[inner, outer, 128, 1]} />
    </mesh>
  );
}

const BOOK_COUNT = 9;

/** A slow orbit of small floating album-books. Speeds up when the planet wakes. */
function BookOrbit({ size, palette, glow }: { size: number; palette: Project["planet"]["palette"]; glow: Glow }) {
  const group = useRef<THREE.Group>(null);
  const books = useRef<THREE.InstancedMesh>(null);
  const radius = size * 1.95;
  const colors = useMemo(() => [palette[3], palette[1], "#c39a4e", palette[0], palette[2], "#9d93c4"], [palette]);
  const spin = useRef(0);

  useLayoutEffect(() => {
    const mesh = books.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    for (let i = 0; i < BOOK_COUNT; i++) {
      const a = (i / BOOK_COUNT) * Math.PI * 2 + Math.sin(i * 3.1) * 0.15;
      const pos = new THREE.Vector3(Math.cos(a) * radius, Math.sin(i * 2.3) * 0.35, Math.sin(a) * radius);
      e.set(Math.sin(i * 1.7) * 0.5, -a + Math.PI / 2, Math.cos(i * 2.2) * 0.35);
      q.setFromEuler(e);
      m.compose(pos, q, new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(colors[i % colors.length]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [radius, colors]);

  const lastT = useRef(worldTime.value);
  useFrame(() => {
    // Integrate so a change of speed never makes the orbit jump.
    const dt = worldTime.value - lastT.current;
    lastT.current = worldTime.value;
    spin.current += dt * (0.25 + glow.value * 0.9);
    if (group.current) group.current.rotation.y = spin.current;
  });

  return (
    <group rotation={[0.35, 0, 0.12]}>
      <group ref={group}>
        <instancedMesh ref={books} args={[undefined, undefined, BOOK_COUNT]}>
          <boxGeometry args={[0.34, 0.46, 0.09]} />
          <meshStandardMaterial roughness={0.55} metalness={0.15} emissive="#1c2240" emissiveIntensity={0.6} />
        </instancedMesh>
      </group>
    </group>
  );
}

"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, lazy, useEffect, useMemo, useRef, type ComponentType, type LazyExoticComponent } from "react";
import * as THREE from "three";
import type { PlanetSceneProps } from "@/explore/data/planets";
import { FloatingIsland, Motes, Terrain, Water, type Atmosphere, type Paving } from "@/explore/planets/core/PlanetStage";
import { Foliage } from "@/explore/planets/core/foliage";
import { bakeShade } from "@/explore/planets/core/ground";
import { CloudTowers, DistantPeaks, LightBirds, Meadow, Wildflowers } from "@/explore/planets/core/nature";
import Surface, { useColliders, useZone } from "@/explore/planets/core/Surface";
import { Arch, Lanterns, TextPlate, alongPath } from "@/explore/planets/core/props";
import { heightAt } from "@/explore/planets/core/runtime";
import { activities, isActivity } from "@/explore/planets/game/activities";
import { PATHS, PLAZA, SHIP, SITES, SPAWN, WATER_LEVEL, gameHeight, type SiteId } from "@/explore/planets/game/layout";
import { FIELD, LEAVES, PATH_SEGMENTS, placePlants, shadeCasters } from "@/explore/planets/game/scenery";
import { BadmintonCourt, BasketballCourt, BowlingLane, ChessPavilion, RacingTrack } from "@/explore/planets/game/sites";
import { useWorld } from "@/explore/store/world";

const SUN: [number, number, number] = [0.55, 0.16, -0.82];

/** Golden hour on the Game Planet: a low warm sun, peach haze, violet zenith. */
const ATMOSPHERE: Atmosphere = {
  skyTop: "#5b4a8a",
  skyHorizon: "#f4b27e",
  skyBottom: "#c98a7a",
  sunDir: SUN,
  sunColor: "#ffcf8a",
  fog: "#e8a98a",
  fogDensity: 0.0065,
  hemiSky: "#ffd7b0",
  hemiGround: "#5a4a6a",
  hemiIntensity: 1.15,
  key: "#ffc98a",
  keyIntensity: 2.2,
  fill: "#9fa8e0",
  fillIntensity: 0.45,
};

/** The paths in flagstones (this half-width), the plaza tiled in rings. */
const PAVING: Paving = { segments: PATH_SEGMENTS, half: 1.55, plaza: { x: PLAZA.x, z: PLAZA.z, r: PLAZA.r + 0.5 } };

const CLOUD_RADIUS: [number, number] = [230, 390];
// Keep the sun's own patch of sky clear of mountains.
const notTheSun = (angle: number) => Math.cos(angle - Math.atan2(SUN[2], SUN[0])) > 0.93;

const ISLANDS: { position: [number, number, number]; scale: number; phase: number }[] = [
  { position: [-90, 30, -70], scale: 1.4, phase: 0 },
  { position: [80, 38, -90], scale: 1.1, phase: 1.3 },
  { position: [110, 26, 20], scale: 0.9, phase: 2.1 },
  { position: [-120, 44, 30], scale: 1.6, phase: 3.2 },
  { position: [20, 56, -150], scale: 2.0, phase: 4.4 },
  { position: [-40, 34, 90], scale: 1.0, phase: 5.1 },
];

/**
 * The Game Planet: a sunset world of play. From the landing site a short
 * walk north reaches the plaza and its Star Fountain; lantern-lit paths lead
 * from there to five places to play: the Chess Pavilion, Bowling Island
 * (over its bridge), the Basketball Court, the Badminton Arena and the
 * Racing Circuit. Walk up to a place's arch (or into it) and press E to play.
 */
export default function GamePlanet({ onReady }: PlanetSceneProps) {
  const lanterns = useMemo(() => PATHS.flatMap((p) => p.slice(0, -1).flatMap((a, i) => alongPath(a, p[i + 1], 8, 2.4))), []);
  const plants = useMemo(placePlants, []);
  const shade = useMemo(() => bakeShade(shadeCasters(plants), FIELD.size, SUN), [plants]);
  useEffect(() => () => shade.dispose(), [shade]);
  return (
    <Surface height={gameHeight} atmosphere={ATMOSPHERE} ship={SHIP} spawn={SPAWN} radius={118} deep={WATER_LEVEL - 0.6} flight={{ ceiling: 28, cushion: WATER_LEVEL + 1.4 }} onReady={onReady}>
      <Terrain size={300} segments={150} waterLevel={WATER_LEVEL} field={FIELD} paving={PAVING} shade={shade} floor="#4e6a28" lawn="#7d9440" colors={{ shore: "#e8cf9f", low: "#7d9440", high: "#b9a868", rock: "#a98b76" }} />
      <Water level={WATER_LEVEL} atmosphere={ATMOSPHERE} deep="#1f4f6c" shallow="#4aa3a8" field={FIELD} />
      <Foliage plants={plants} palette={LEAVES} atmosphere={ATMOSPHERE} solid />
      <Plaza />
      <Lanterns points={lanterns} />
      {(Object.keys(SITES) as SiteId[]).map((id) => (
        <SiteEntrance key={id} id={id} />
      ))}
      <ChessPavilion />
      <BowlingLane />
      <BasketballCourt />
      <BadmintonCourt />
      <RacingTrack />
      {ISLANDS.map((it, i) => (
        <FloatingIsland key={i} position={it.position} scale={it.scale} phase={it.phase} top="#8fa85a" rock="#b6927c" atmosphere={ATMOSPHERE} palette={LEAVES} trees={2 + (i % 3)} />
      ))}
      <Meadow field={FIELD} shade={shade} sunDir={SUN} />
      <Wildflowers field={FIELD} />
      <DistantPeaks haze="#f3c1a0" sunDir={SUN} skip={notTheSun} />
      <CloudTowers sunDir={SUN} radius={CLOUD_RADIUS} towers={10} lit="#fff6ea" warm="#ffc489" shade="#c7b2d0" />
      <LightBirds />
      <Motes count={320} area={100} height={24} color="#ffd59a" />
      <ActiveGame />
    </Surface>
  );
}

/** The plaza: a stone circle, the Star Fountain at its heart, and a signpost to every place. */
function Plaza() {
  const star = useRef<THREE.Group>(null);
  const assets = useMemo(
    () => ({
      // The basin: a stepped stone base, its wall, a rounded rim (outline runs bottom → top, outward).
      base: new THREE.LatheGeometry(
        (
          [
            [2.95, 0.0],
            [2.95, 0.14],
            [2.7, 0.16],
            [2.62, 0.2],
            [2.6, 0.62],
            [2.66, 0.7],
            [2.62, 0.8],
            [2.42, 0.82],
            [2.36, 0.72],
            [2.3, 0.56],
          ] as [number, number][]
        ).map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      basin: new THREE.TorusGeometry(2.53, 0.05, 8, 64),
      water: new THREE.CircleGeometry(2.36, 48),
      // The column: a moulded foot, a slender shaft, a small upper bowl.
      column: new THREE.LatheGeometry(
        (
          [
            [0.001, 0.4],
            [0.78, 0.4],
            [0.8, 0.55],
            [0.6, 0.66],
            [0.5, 0.9],
            [0.36, 1.2],
            [0.3, 2.6],
            [0.28, 4.0],
            [0.36, 4.2],
            [0.95, 4.42],
            [1.0, 4.56],
            [0.9, 4.6],
            [0.001, 4.52],
          ] as [number, number][]
        ).map(([r, y]) => new THREE.Vector2(r, y)),
        40,
      ),
      ring: new THREE.TorusGeometry(0.33, 0.045, 8, 32),
      star: new THREE.OctahedronGeometry(0.75, 0),
      post: new THREE.CylinderGeometry(0.09, 0.11, 3.4, 8),
      stone: new THREE.MeshStandardMaterial({ color: "#e8d8b8", roughness: 0.75 }),
      gold: new THREE.MeshStandardMaterial({ color: "#e2b866", roughness: 0.3, metalness: 0.7, emissive: "#c39a4e", emissiveIntensity: 0.3 }),
      waterMat: new THREE.MeshStandardMaterial({ color: "#5f9fb8", roughness: 0.08, metalness: 0.35, emissive: "#2f6a8a", emissiveIntensity: 0.3 }),
      starMat: new THREE.MeshBasicMaterial({ color: "#ffe2a0", toneMapped: false }),
      wood: new THREE.MeshStandardMaterial({ color: "#7a5a40", roughness: 0.7 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(assets)) v.dispose();
    },
    [assets],
  );
  const reduce = useWorld((s) => s.reducedMotion);
  useFrame(({ clock }) => {
    if (!star.current || reduce) return;
    star.current.rotation.y = clock.elapsedTime * 0.5;
    star.current.position.y = 5.4 + Math.sin(clock.elapsedTime * 0.9) * 0.15;
  });
  // Signs: one board per place, pointing its way.
  const signs = (Object.keys(SITES) as SiteId[]).map((id, i) => {
    const s = SITES[id];
    const angle = Math.atan2(s.entry[0] - (PLAZA.x + 4.2), s.entry[1] - (PLAZA.z + 3.2));
    return { id, name: s.name, angle, y: 2.9 - i * 0.42 };
  });
  const post = { x: PLAZA.x + 4.2, z: PLAZA.z + 3.2 };
  const postY = heightAt(post.x, post.z);
  useColliders([
    // The basin, the column, its bowl and the star over it.
    { kind: "circle", x: PLAZA.x, z: PLAZA.z, r: 2.85, y1: PLAZA.y + 0.8 },
    { kind: "circle", x: PLAZA.x, z: PLAZA.z, r: 0.42, y1: PLAZA.y + 4.2 },
    { kind: "circle", x: PLAZA.x, z: PLAZA.z, r: 1.05, y0: PLAZA.y + 4.15, y1: PLAZA.y + 4.62 },
    { kind: "circle", x: PLAZA.x, z: PLAZA.z, r: 0.72, y0: PLAZA.y + 4.62, y1: PLAZA.y + 6.3 },
    // The signpost, and each board along its way (the low ones are walked round, not through).
    { kind: "circle", ...post, r: 0.15, y1: postY + 3.4 },
    ...signs.map((s) => {
      const turn = s.angle + Math.PI / 2;
      return { kind: "box" as const, x: post.x + 1.15 * Math.cos(turn), z: post.z - 1.15 * Math.sin(turn), w: 1.1, d: 0.06, rot: turn, y0: postY + s.y - 0.18, y1: postY + s.y + 0.18 };
    }),
  ]);
  return (
    <group>
      <group position={[PLAZA.x, PLAZA.y, PLAZA.z]}>
        <mesh geometry={assets.base} material={assets.stone} position={[0, -0.05, 0]} />
        <mesh geometry={assets.basin} material={assets.gold} position={[0, 0.77, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={assets.water} material={assets.waterMat} position={[0, 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        <mesh geometry={assets.column} material={assets.stone} />
        <mesh geometry={assets.ring} material={assets.gold} position={[0, 1.25, 0]} rotation={[Math.PI / 2, 0, 0]} scale={1.08} />
        <mesh geometry={assets.ring} material={assets.gold} position={[0, 4.02, 0]} rotation={[Math.PI / 2, 0, 0]} scale={0.88} />
        <group ref={star} position={[0, 5.4, 0]}>
          <mesh geometry={assets.star} material={assets.starMat} />
        </group>
      </group>
      <group position={[post.x, postY, post.z]}>
        <mesh geometry={assets.post} material={assets.wood} position={[0, 1.7, 0]} />
        {signs.map((s) => (
          <group key={s.id} rotation={[0, s.angle + Math.PI / 2, 0]} position={[0, s.y, 0]}>
            <TextPlate text={s.name} width={2.2} height={0.36} position={[1.15, 0, 0]} background="rgba(90, 60, 40, 0.92)" border="rgba(240, 210, 150, 0.8)" />
          </group>
        ))}
      </group>
    </group>
  );
}

/** A place's arch on the path in, and where to start playing (at the arch, and at the place itself). */
function SiteEntrance({ id }: { id: SiteId }) {
  const s = SITES[id];
  const setActivity = useWorld((st) => st.setActivity);
  const [ex, ez] = s.entry;
  const facing = Math.atan2(PLAZA.x - ex, PLAZA.z - ez);
  useZone({ id: `play-${id}`, x: ex, z: ez, radius: 3.2, verb: "Play", label: s.name, description: s.blurb, act: () => setActivity(id) });
  const centre = id === "bowling" ? { x: s.x + 6, z: s.z + 2.4 } : id === "racing" ? { x: 0, z: -66 } : { x: s.x, z: s.z + (id === "chess" ? 3.6 : 0) };
  useZone({ id: `play-${id}-site`, x: centre.x, z: centre.z, radius: id === "chess" ? 2.6 : 3.4, verb: "Play", label: s.name, description: s.blurb, act: () => setActivity(id) });
  return <Arch x={ex} z={ez} facing={facing} name={s.name} />;
}

const scenes = new Map<SiteId, LazyExoticComponent<ComponentType>>();

/** The game being played, if any: its own scene, loaded when it starts. */
function ActiveGame() {
  const activity = useWorld((s) => s.activity);
  if (!isActivity(activity)) return null;
  let Scene = scenes.get(activity);
  if (!Scene) {
    Scene = lazy(activities[activity].scene);
    scenes.set(activity, Scene);
  }
  return (
    <Suspense fallback={null}>
      <Scene />
    </Suspense>
  );
}

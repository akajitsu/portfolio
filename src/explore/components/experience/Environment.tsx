"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { rockGeometry } from "@/explore/components/experience/Asteroids";
import NebulaCloud, { makeCloudSprites } from "@/explore/components/experience/primitives/NebulaCloud";
import StarPoints, { type StarData } from "@/explore/components/experience/primitives/StarPoints";
import { WORLD_CENTER, WORLD_RADIUS } from "@/explore/data/destinations";
import { regionById } from "@/explore/data/regions";
import { worlds } from "@/explore/data/worlds";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { QUALITY_PRESETS } from "@/explore/lib/quality";
import { worldTime } from "@/explore/lib/time";
import { createCloudTexture } from "@/explore/lib/textures";
import { seededRandom } from "@/explore/lib/utils";
import { galaxyFragment, galaxyVertex } from "@/explore/shaders/galaxy";
import { useWorld } from "@/explore/store/world";
import type { RegionId } from "@/explore/types/world";

// ─── Environment: depth beyond the landmarks ─────────────────────────────────
//  background  galaxies on the sky; distant star systems beyond the chart's rim
//  midground   each system's own nebula and asteroid belt
//  foreground  endless dust around the camera (StarField)

const GALAXY_TINTS: [string, string][] = [
  ["#9d93c4", "#fff1d6"],
  ["#7d90bf", "#f6d48a"],
  ["#c49ad6", "#ffe3f6"],
  ["#8fb4e6", "#f3e3bd"],
];

/**
 * Spiral galaxies far across the sky (more on higher graphics settings). Part
 * of the sky: mount inside the group that follows the camera (Sky).
 */
export function Galaxies() {
  const quality = useWorld((s) => s.quality);
  const count = QUALITY_PRESETS[quality].galaxies;
  const geometry = useDisposable(() => {
    const rand = seededRandom(404);
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    const centers = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const rots = new Float32Array(count);
    const tilts = new Float32Array(count);
    const arms = new Float32Array(count);
    const colA = new Float32Array(count * 3);
    const colB = new Float32Array(count * 3);
    const c = new THREE.Color();
    // Hand-placed directions, spread around the horizon so one is usually in view.
    const dirs = [
      [0.55, 0.2, -0.8],
      [-0.85, 0.32, -0.42],
      [0.9, 0.42, 0.1],
      [-0.4, 0.5, 0.78],
    ];
    for (let i = 0; i < count; i++) {
      const d = new THREE.Vector3(...(dirs[i % dirs.length] as [number, number, number])).normalize().multiplyScalar(380);
      centers.set([d.x, d.y, d.z], i * 3);
      sizes[i] = 46 + rand() * 40;
      rots[i] = rand() * Math.PI;
      tilts[i] = 0.32 + rand() * 0.45;
      arms[i] = rand() < 0.5 ? 2 : 3;
      const [a, b] = GALAXY_TINTS[i % GALAXY_TINTS.length];
      c.set(a).multiplyScalar(0.55);
      colA.set([c.r, c.g, c.b], i * 3);
      c.set(b).multiplyScalar(0.8);
      colB.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("aCenter", new THREE.InstancedBufferAttribute(centers, 3));
    g.setAttribute("aSize", new THREE.InstancedBufferAttribute(sizes, 1));
    g.setAttribute("aRot", new THREE.InstancedBufferAttribute(rots, 1));
    g.setAttribute("aTilt", new THREE.InstancedBufferAttribute(tilts, 1));
    g.setAttribute("aArms", new THREE.InstancedBufferAttribute(arms, 1));
    g.setAttribute("aColorA", new THREE.InstancedBufferAttribute(colA, 3));
    g.setAttribute("aColorB", new THREE.InstancedBufferAttribute(colB, 3));
    g.instanceCount = count;
    return g;
  }, [count]);
  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: galaxyVertex,
        fragmentShader: galaxyFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    [],
  );
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-9} />;
}

/**
 * Star systems beyond the chart's rim — never reachable, always there: a
 * bright sun with a few small planets around it, scattered around the
 * universe so open space always has a horizon.
 */
export function DistantSystems() {
  const data = useMemo<StarData>(() => {
    const rand = seededRandom(818);
    const SYSTEMS = 8;
    const per = 4;
    const n = SYSTEMS * per;
    const d: StarData = {
      positions: new Float32Array(n * 3),
      colors: new Float32Array(n * 3),
      sizes: new Float32Array(n),
      rays: new Float32Array(n),
      phases: new Float32Array(n),
      rotations: new Float32Array(n),
    };
    const c = new THREE.Color();
    const suns = [PALETTE.warmYellow, "#ffd2a8", "#cfe0ff", PALETTE.champagne, "#ffc6e6"];
    let k = 0;
    for (let s = 0; s < SYSTEMS; s++) {
      const a = (s / SYSTEMS) * Math.PI * 2 + rand() * 0.5;
      const r = WORLD_RADIUS + 150 + rand() * 220;
      const cx = WORLD_CENTER[0] + Math.cos(a) * r;
      const cz = WORLD_CENTER[2] + Math.sin(a) * r;
      const cy = 18 + rand() * 60;
      for (let p = 0; p < per; p++) {
        const sun = p === 0;
        const pa = rand() * Math.PI * 2;
        const pr = sun ? 0 : 8 + rand() * 18;
        d.positions.set([cx + Math.cos(pa) * pr, cy + (rand() - 0.5) * 4, cz + Math.sin(pa) * pr], k * 3);
        c.set(sun ? suns[s % suns.length] : PALETTE.dustyBlue).multiplyScalar(sun ? 2.4 : 0.9);
        d.colors.set([c.r, c.g, c.b], k * 3);
        d.sizes[k] = sun ? 14 + rand() * 10 : 1.6 + rand() * 1.4;
        d.rays[k] = sun ? 8 : 0;
        d.phases[k] = rand() * Math.PI * 2;
        d.rotations[k] = rand() * Math.PI;
        k++;
      }
    }
    return d;
  }, []);
  return <StarPoints data={data} attenuate twinkle={0.5} />;
}

/** Each system's own nebula: colour and shape of the place. */
const NEBULAE: Partial<Record<RegionId, { colors: string[]; spread: [number, number, number]; offset: [number, number, number]; scale: [number, number]; alpha: [number, number] }>> = {
  origin: { colors: [PALETTE.dustyBlue, PALETTE.navyLift, PALETTE.antiqueGold], spread: [60, 14, 30], offset: [-10, 24, -70], scale: [40, 80], alpha: [0.06, 0.14] },
  nebula: { colors: ["#e0a860", "#c97a6b", "#8a5a7c", PALETTE.lavender, "#b5734f"], spread: [70, 18, 60], offset: [0, 10, -20], scale: [45, 95], alpha: [0.08, 0.18] },
  frontier: { colors: [PALETTE.navyLift, PALETTE.dustyBlue, "#3c4a8c"], spread: [70, 16, 50], offset: [10, 22, -60], scale: [45, 90], alpha: [0.07, 0.15] },
  knowledge: { colors: [PALETTE.lavender, "#5a4f8f", PALETTE.dustyBlue], spread: [60, 14, 60], offset: [0, 18, -40], scale: [40, 85], alpha: [0.06, 0.13] },
  outer: { colors: ["#8a4f9a", "#c06aa8", "#4b2f6a", "#d98ab5"], spread: [80, 20, 50], offset: [0, 26, -70], scale: [50, 110], alpha: [0.08, 0.17] },
};

/** A system's nebula: large, soft clouds behind and above it (mount inside its RegionGroup). */
export function RegionNebula({ region }: { region: RegionId }) {
  const quality = useWorld((s) => s.quality);
  const preset = QUALITY_PRESETS[quality];
  const texture = useDisposable(() => createCloudTexture(61 + region.length), [region]);
  const conf = NEBULAE[region];
  const r = regionById[region];
  const sprites = useMemo(
    () =>
      conf
        ? makeCloudSprites({
            count: preset.cloudLayers * 2 + 2,
            seed: 300 + r.number * 13,
            centre: [r.center[0] + conf.offset[0], conf.offset[1], r.center[1] + conf.offset[2]],
            spread: conf.spread,
            scale: conf.scale,
            alpha: conf.alpha,
            colors: conf.colors,
          })
        : [],
    [conf, r, preset.cloudLayers],
  );
  if (!conf) return null;
  return <NebulaCloud sprites={sprites} texture={texture} intensity={0.8} renderOrder={-2} />;
}

/** Which systems have a belt: inner and outer radius, density (share of the preset), tilt (keep 0: a tilted ring would cross the flight plane). */
const BELTS: Partial<Record<RegionId, { inner: number; outer: number; share: number; tilt: number }>> = {
  nebula: { inner: 52, outer: 66, share: 1, tilt: 0 },
  frontier: { inner: 54, outer: 60, share: 0.35, tilt: 0 },
  outer: { inner: 58, outer: 72, share: 0.5, tilt: 0 },
  origin: { inner: 60, outer: 66, share: 0.25, tilt: 0 },
};

/** Heights the ship flies through are kept clear, so rocks never need collisions. */
const CLEAR = 3.2;

/**
 * A system's asteroid belt: hundreds of rocks in one instanced draw call, in
 * two layers above and below the flight plane (the ship slips between them),
 * the whole ring turning slowly. Mount inside the system's RegionGroup.
 */
export function AsteroidBelt({ region }: { region: RegionId }) {
  const quality = useWorld((s) => s.quality);
  const conf = BELTS[region];
  const count = conf ? Math.round(QUALITY_PRESETS[quality].beltRocks * conf.share) : 0;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const ring = useRef<THREE.Group>(null);
  const geometry = useDisposable(rockGeometry, []);
  const r = regionById[region];

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m || !conf) return;
    const rand = seededRandom(70 + r.number);
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    // Keep the belt clear of this system's world.
    const clearOf = worlds.filter((w) => w.region === region).map((w) => ({ x: w.offset[0], z: w.offset[2], r: w.radius + 7 }));
    for (let i = 0; i < count; i++) {
      let a = rand() * Math.PI * 2;
      const rad = conf.inner + Math.pow(rand(), 0.8) * (conf.outer - conf.inner);
      for (let tries = 0; tries < 8 && clearOf.some((w) => Math.hypot(Math.cos(a) * rad - w.x, Math.sin(a) * rad - w.z) < w.r); tries++) a = rand() * Math.PI * 2;
      const side = rand() < 0.5 ? -1 : 1;
      const y = 1.5 + side * (CLEAR + Math.pow(rand(), 1.6) * 6);
      const size = 0.25 + Math.pow(rand(), 3) * 1.6;
      e.set(rand() * 6, rand() * 6, rand() * 6);
      mat.compose(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad), q.setFromEuler(e), new THREE.Vector3(size * (0.8 + rand() * 0.5), size * (0.7 + rand() * 0.4), size));
      m.setMatrixAt(i, mat);
      m.setColorAt(i, c.set(rand() < 0.12 ? "#8c7650" : rand() < 0.5 ? "#4b5068" : "#3c4057"));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [count, conf, r]);

  useFrame(() => {
    if (ring.current) ring.current.rotation.y = worldTime.value * 0.008 * (r.number % 2 ? 1 : -1);
  });

  if (!conf || count === 0) return null;
  return (
    <group position={[r.center[0], 0, r.center[1]]} rotation={[conf.tilt, 0, 0]}>
      <group ref={ring}>
        <instancedMesh name={`belt-${region}`} key={count} ref={mesh} args={[geometry, undefined, count]}>
          <meshStandardMaterial roughness={0.92} metalness={0.08} flatShading />
        </instancedMesh>
      </group>
    </group>
  );
}

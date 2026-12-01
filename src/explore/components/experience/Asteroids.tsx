"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { destinations, FLIGHT_ALTITUDE } from "@/explore/data/destinations";
import { regions } from "@/explore/data/regions";
import { worlds } from "@/explore/data/worlds";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { createNoise } from "@/explore/lib/noise";
import { worldTime } from "@/explore/lib/time";
import { seededRandom } from "@/explore/lib/utils";

type Rock = {
  /** The system it drifts around (centre x, z). */
  cx: number;
  cz: number;
  /** Orbit around that centre — angle, radius, angular speed. */
  angle: number;
  radius: number;
  orbit: number;
  y: number;
  bobPhase: number;
  scale: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  spinPhase: number;
};

/** Heights the ship flies through are kept clear, so rocks never need collisions. */
const CLEAR_BAND = 3;

/** A rough, faceted rock: an icosahedron with every vertex nudged by noise. */
export function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const noise = createNoise(73);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  // Shared vertices must move together, or the faces tear apart: key by position.
  const moved = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    let k = moved.get(key);
    if (k === undefined) {
      k = 0.72 + noise.fbm(v.x * 1.7 + 3, v.y * 1.7 + v.z * 1.3 + 7, 3) * 0.6;
      moved.set(key, k);
    }
    v.multiplyScalar(k);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Small asteroids drifting and tumbling around each star system, slowly
 * orbiting it — the close, moving debris (each system's main belt is
 * Environment's AsteroidBelt). One instanced mesh; a handful of matrix
 * updates per frame.
 */
export default function Asteroids({ count }: { count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useDisposable(rockGeometry, []);

  const rocks = useMemo<Rock[]>(() => {
    const rand = seededRandom(211);
    const out: Rock[] = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 50) {
      const region = regions[out.length % regions.length];
      const angle = rand() * Math.PI * 2;
      const radius = region.radius * (0.35 + rand() * 0.75);
      // Below the flight band or well above it — never in it.
      const y = rand() < 0.35 ? FLIGHT_ALTITUDE - CLEAR_BAND - 0.5 - rand() * 5 : FLIGHT_ALTITUDE + CLEAR_BAND + 1 + rand() * 13;
      const x = region.center[0] + Math.cos(angle) * radius;
      const z = region.center[1] + Math.sin(angle) * radius;
      const nearLandmark = destinations.some((d) => Math.hypot(d.position[0] - x, d.position[2] - z) < d.interactionRadius + 4);
      // Orbits never cross a world.
      const crossesWorld = worlds.some((w) => w.region === region.id && Math.abs(Math.hypot(w.offset[0], w.offset[2]) - radius) < w.radius + 6);
      if (nearLandmark || crossesWorld) continue;
      const size = 0.25 + Math.pow(rand(), 2.2) * 1.3;
      out.push({
        cx: region.center[0],
        cz: region.center[1],
        angle,
        radius,
        orbit: (0.004 + rand() * 0.006) * (rand() < 0.5 ? -1 : 1),
        y,
        bobPhase: rand() * Math.PI * 2,
        scale: new THREE.Vector3(size * (0.8 + rand() * 0.5), size * (0.7 + rand() * 0.4), size * (0.8 + rand() * 0.5)),
        axis: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
        spin: 0.08 + rand() * 0.35,
        spinPhase: rand() * Math.PI * 2,
      });
    }
    return out;
  }, [count]);

  // A few rocks carry a faint gold vein; the rest are dusty slate.
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const rand = seededRandom(5);
    const c = new THREE.Color();
    rocks.forEach((_, i) => m.setColorAt(i, c.set(rand() < 0.15 ? "#8c7650" : rand() < 0.5 ? "#4b5068" : "#3c4057")));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [rocks]);

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3() }), []);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const t = worldTime.value;
    rocks.forEach((r, i) => {
      const a = r.angle + t * r.orbit;
      tmp.p.set(r.cx + Math.cos(a) * r.radius, r.y + Math.sin(t * 0.3 + r.bobPhase) * 0.35, r.cz + Math.sin(a) * r.radius);
      tmp.q.setFromAxisAngle(r.axis, r.spinPhase + t * r.spin);
      tmp.m.compose(tmp.p, tmp.q, r.scale);
      m.setMatrixAt(i, tmp.m);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh name="asteroids" ref={mesh} args={[geometry, undefined, rocks.length]} frustumCulled={false}>
      <meshStandardMaterial roughness={0.92} metalness={0.08} flatShading />
    </instancedMesh>
  );
}

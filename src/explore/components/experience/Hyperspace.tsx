"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { director } from "@/explore/lib/director";
import { HYPERSPACE_SPEED } from "@/explore/lib/hyperspace";
import { ship, shipHeight } from "@/explore/lib/ship";
import { seededRandom } from "@/explore/lib/utils";
import { streakFragment, streakVertex, veilFragment, veilVertex } from "@/explore/shaders/hyperspace";
import { useWorld } from "@/explore/store/world";

/** Length of the tunnel of stars ahead of the camera. */
const DEPTH = 220;
/** The veil sits this far from the camera: nearer things (the ship) stay in front of it. */
const VEIL_RADIUS = 60;
/** Closed in around the ship (a jump leaving a system): this far beyond it. */
const NEAR_MARGIN = 3;
const shipAt = new THREE.Vector3();

const COLORS = ["#f6d48a", "#fff1d6", "#cfe4ff", "#a9c8ff", "#e2b866", "#ffffff"];

/**
 * The hyperspace arrival's visuals: stars that stretch into gold and
 * pale-blue streaks with speed, and the dark tunnel around them. Both are
 * drawn in camera space, around the real camera; ArrivalSequence and
 * HyperspaceJump set their levels (director.hyperspace). Always mounted (so
 * their shaders compile with everything else before the first frame), drawn
 * only while in use.
 *
 * The tunnel looks the same at any distance (its colour depends only on
 * direction), so a jump can close it in tight around the ship: then even a
 * planet the ship is parked beside disappears into it.
 */
export default function Hyperspace() {
  const quality = useWorld((s) => s.quality);
  const count = quality === "low" ? 700 : quality === "medium" ? 1100 : 1600;
  const travel = useRef(0);
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);

  const streakGeometry = useDisposable(() => {
    const g = new THREE.InstancedBufferGeometry();
    // A quad: x across (−1…1), y along (0 head … 1 tail).
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const rand = seededRandom(91);
    const stars = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const widths = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      // Most stars well off the axis (the middle stays clear, where the ship flies).
      const r = 4 + Math.pow(rand(), 0.7) * 46;
      stars.set([r, rand() * Math.PI * 2, rand() * DEPTH], i * 3);
      c.set(COLORS[Math.floor(rand() * COLORS.length)]).multiplyScalar(0.9 + rand() * 1.6);
      colors.set([c.r, c.g, c.b], i * 3);
      widths[i] = 0.035 + Math.pow(rand(), 3) * 0.09;
    }
    g.setAttribute("aStar", new THREE.InstancedBufferAttribute(stars, 3));
    g.setAttribute("aColor", new THREE.InstancedBufferAttribute(colors, 3));
    g.setAttribute("aWidth", new THREE.InstancedBufferAttribute(widths, 1));
    g.instanceCount = count;
    return g;
  }, [count]);

  const streakMaterial = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: streakVertex,
        fragmentShader: streakFragment,
        uniforms: { uTravel: { value: 0 }, uStretch: { value: 0.3 }, uDepth: { value: DEPTH }, uIntensity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    [],
  );

  const veilGeometry = useDisposable(() => new THREE.SphereGeometry(1, 48, 24), []);
  const veilMaterial = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: veilVertex,
        fragmentShader: veilFragment,
        uniforms: {
          uRadius: { value: VEIL_RADIUS },
          uOpacity: { value: 0 },
          uGlow: { value: 0 },
          uDeep: { value: new THREE.Color("#02040b") },
          uMid: { value: new THREE.Color("#0b1431") },
          uCore: { value: new THREE.Color("#d8e8ff") },
          uRim: { value: new THREE.Color("#e2b866") },
        },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [],
  );

  useFrame((_, delta) => {
    const h = director.hyperspace;
    const dt = Math.min(delta, 0.1);
    travel.current += h.speed * HYPERSPACE_SPEED * dt;
    streakMaterial.uniforms.uTravel.value = travel.current;
    // Points at rest; long streaks at speed.
    streakMaterial.uniforms.uStretch.value = 0.25 + h.speed * h.speed * 34;
    streakMaterial.uniforms.uIntensity.value = h.stars * (1 + h.speed * 0.6);
    veilMaterial.uniforms.uOpacity.value = h.veil;
    let radius = VEIL_RADIUS;
    if (h.near > 0) {
      const tight = Math.min(camera.position.distanceTo(shipAt.set(ship.x, shipHeight(), ship.z)) + NEAR_MARGIN, VEIL_RADIUS);
      radius += (tight - VEIL_RADIUS) * h.near;
    }
    veilMaterial.uniforms.uRadius.value = radius;
    veilMaterial.uniforms.uGlow.value = h.glow;
    if (group.current) group.current.visible = h.veil > 0.001 || h.stars > 0.001;
  });

  return (
    <group ref={group} visible={false}>
      {/* Drawn after everything else in the scene; the ship's own glows come later still. */}
      <mesh geometry={veilGeometry} material={veilMaterial} frustumCulled={false} renderOrder={998} />
      <mesh geometry={streakGeometry} material={streakMaterial} frustumCulled={false} renderOrder={999} />
    </group>
  );
}

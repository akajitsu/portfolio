"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { ship } from "@/explore/lib/ship";
import { SHIP } from "@/explore/lib/shipPhysics";
import { seededRandom } from "@/explore/lib/utils";
import { streakFragment, streakVertex } from "@/explore/shaders/hyperspace";
import { useWorld } from "@/explore/store/world";

/** The band of lines ahead of the camera: they fade in at its far end and out before reaching the ship. */
const DEPTH = 46;
const COLORS = ["#f6d48a", "#fff1d6", "#cfe4ff", "#e2b866"];

/**
 * While boosting, faint gold and pale-blue lines stream past toward the
 * edges of the view — the hyperspace arrival's streaks, sparse and quiet —
 * so a held boost feels as fast as it is. They move at the ship's real speed
 * and grow with it: none at normal speed, none with reduced motion. Drawn in
 * camera space (no per-line JavaScript; the same shader as the arrival's, so
 * nothing new to compile), and hidden outright when not boosting.
 */
export default function SpeedLines() {
  const quality = useWorld((s) => s.quality);
  const count = quality === "low" ? 50 : quality === "medium" ? 80 : 110;
  const level = useRef(0);
  const travel = useRef(0);
  const mesh = useRef<THREE.Mesh>(null);

  const geometry = useDisposable(() => {
    const g = new THREE.InstancedBufferGeometry();
    // A quad: x across (−1…1), y along (0 head … 1 tail).
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const rand = seededRandom(57);
    const lines = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const widths = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      // Well off the axis: the middle of the view (the ship, the way ahead) stays clear.
      lines.set([5 + Math.pow(rand(), 0.8) * 16, rand() * Math.PI * 2, rand() * DEPTH], i * 3);
      c.set(COLORS[Math.floor(rand() * COLORS.length)]).multiplyScalar(0.7 + rand() * 0.8);
      colors.set([c.r, c.g, c.b], i * 3);
      widths[i] = 0.018 + Math.pow(rand(), 3) * 0.035;
    }
    g.setAttribute("aStar", new THREE.InstancedBufferAttribute(lines, 3));
    g.setAttribute("aColor", new THREE.InstancedBufferAttribute(colors, 3));
    g.setAttribute("aWidth", new THREE.InstancedBufferAttribute(widths, 1));
    g.instanceCount = count;
    return g;
  }, [count]);

  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: streakVertex,
        fragmentShader: streakFragment,
        uniforms: { uTravel: { value: 0 }, uStretch: { value: 1 }, uDepth: { value: DEPTH }, uIntensity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    [],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = useWorld.getState();
    const speed = Math.abs(ship.speed);
    // How far past normal top speed the ship is: 0 at cruising pace, 1 at full boost.
    const fast = THREE.MathUtils.clamp((speed - SHIP.maxSpeed) / (SHIP.boostMaxSpeed - SHIP.maxSpeed), 0, 1);
    // (Not in a fast-travel jump: hyperspace has its own streaks, as in the arrival.)
    const target = ship.boosting && s.phase === "exploring" && !s.reducedMotion && !s.travel?.jump ? fast : 0;
    level.current += (target - level.current) * (1 - Math.exp(-(target > level.current ? 4 : 2.5) * dt));
    travel.current += speed * dt;
    material.uniforms.uTravel.value = travel.current;
    material.uniforms.uStretch.value = 1.2 + speed * 0.09;
    material.uniforms.uIntensity.value = level.current * 0.55;
    if (mesh.current) mesh.current.visible = level.current > 0.003;
  });

  // Drawn with the scene's other glows (after the opaque landmarks, which hide them).
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} visible={false} renderOrder={5} />;
}

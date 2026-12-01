"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { worldTime } from "@/explore/lib/time";
import { meteorsFragment, meteorsVertex } from "@/explore/shaders/meteors";
import { useWorld } from "@/explore/store/world";

const METEORS = 3;
const POINTS_PER_METEOR = 72;
const SKY_RADIUS = 360;

/** Anyone (e.g. a debug hook) can ask for a shooting star right now. */
export const meteorControls = { launch: () => {} };

/**
 * Golden shooting stars crossing the far sky every few seconds, starting in
 * the upper part of the current view (so they're actually seen). Lives in
 * the camera-following Sky group, so they're infinitely far away.
 * Off entirely with reduced motion.
 */
export default function ShootingStars({ every }: { every: [number, number] }) {
  const camera = useThree((s) => s.camera);
  const dpr = useThree((s) => s.viewport.dpr);
  const reducedMotion = useWorld((s) => s.reducedMotion);
  const next = useRef(worldTime.value + 3);
  const slot = useRef(0);

  const geometry = useDisposable(() => {
    const n = METEORS * POINTS_PER_METEOR;
    const meteor = new Float32Array(n);
    const t = new Float32Array(n);
    for (let m = 0; m < METEORS; m++) {
      for (let i = 0; i < POINTS_PER_METEOR; i++) {
        meteor[m * POINTS_PER_METEOR + i] = m;
        t[m * POINTS_PER_METEOR + i] = i / (POINTS_PER_METEOR - 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aMeteor", new THREE.BufferAttribute(meteor, 1));
    g.setAttribute("aT", new THREE.BufferAttribute(t, 1));
    return g;
  }, []);

  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: meteorsVertex,
        fragmentShader: meteorsFragment,
        defines: { METEORS },
        uniforms: {
          uTime: worldTime,
          uPixelRatio: { value: 1 },
          uStart: { value: Array.from({ length: METEORS }, () => new THREE.Vector3()) },
          uDir: { value: Array.from({ length: METEORS }, () => new THREE.Vector3(0, -1, 0)) },
          uParams: { value: Array.from({ length: METEORS }, () => new THREE.Vector4(-100, 1, 0, 0)) },
          uHead: { value: new THREE.Color("#fff4d6").multiplyScalar(2.6) },
          uTail: { value: new THREE.Color(PALETTE.gold).multiplyScalar(0.9) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useEffect(() => {
    material.uniforms.uPixelRatio.value = dpr;
  }, [material, dpr]);

  const tmp = useMemo(() => ({ fwd: new THREE.Vector3(), s: new THREE.Vector3(), east: new THREE.Vector3(), up: new THREE.Vector3() }), []);

  const launch = () => {
    const i = slot.current;
    slot.current = (slot.current + 1) % METEORS;
    // Start somewhere in the upper part of the current view, so it's always seen
    // (the follow camera looks slightly down, so "high in the sky" would be off-screen).
    const s = tmp.s
      .set((Math.random() - 0.5) * 1.5, 0.15 + Math.random() * 0.7, 0.5)
      .unproject(camera)
      .sub(camera.getWorldPosition(tmp.fwd))
      .normalize();
    // Travel across the sky and slightly downward.
    const east = tmp.east.crossVectors(new THREE.Vector3(0, 1, 0), s).normalize();
    const north = tmp.up.crossVectors(s, east).normalize();
    const side = Math.random() < 0.5 ? -1 : 1;
    const slope = 0.35 + Math.random() * 0.55;
    const dir = east.multiplyScalar(side).addScaledVector(north, -slope).normalize();
    (material.uniforms.uStart.value as THREE.Vector3[])[i].copy(s).multiplyScalar(SKY_RADIUS);
    (material.uniforms.uDir.value as THREE.Vector3[])[i].copy(dir);
    (material.uniforms.uParams.value as THREE.Vector4[])[i].set(worldTime.value, 0.9 + Math.random() * 0.7, 60 + Math.random() * 55, 22 + Math.random() * 20);
  };

  useEffect(() => {
    meteorControls.launch = launch;
    return () => {
      meteorControls.launch = () => {};
    };
  });

  useFrame(() => {
    if (reducedMotion) return;
    if (worldTime.value >= next.current) {
      launch();
      next.current = worldTime.value + every[0] + Math.random() * (every[1] - every[0]);
    }
  });

  if (reducedMotion) return null;
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-7} />;
}

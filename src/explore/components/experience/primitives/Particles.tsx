"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useImperativeHandle } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { particlesFragment, particlesVertex } from "@/explore/shaders/particles";

export type ParticlesApi = {
  /** Spawns one particle (world space). Overwrites the oldest when full. */
  emit: (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number) => void;
  /** Advances this system's clock (seconds). */
  setTime: (t: number) => void;
};

type Props = {
  count: number;
  /** Colour at birth, mid-life and fading out (values above 1 bloom). */
  colors: { hot: THREE.ColorRepresentation; warm: THREE.ColorRepresentation; cool: THREE.ColorRepresentation; hotBoost?: number };
  /** Deceleration; 0 = straight-line motion. */
  drag?: number;
  /** Gentle upward (or, if negative, downward) drift. */
  rise?: number;
  /** Draw order (e.g. to stay in front of the hyperspace tunnel). */
  renderOrder?: number;
  ref: React.Ref<ParticlesApi>;
};

/**
 * A ring buffer of glowing particles in world space — one draw call.
 * Callers emit through the `ref` API; motion and fading run in the shader.
 */
export default function Particles({ count, colors, drag = 0, rise = 0, renderOrder, ref }: Props) {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;

  const geometry = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("aVelocity", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("aBirth", new THREE.BufferAttribute(new Float32Array(count).fill(-1e4), 1));
    g.setAttribute("aLife", new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(count), 1));
    return g;
  }, [count]);

  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: particlesVertex,
        fragmentShader: particlesFragment,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uScale: { value: 1 },
          uDrag: { value: drag },
          uRise: { value: rise },
          uHot: { value: new THREE.Color(colors.hot).multiplyScalar(colors.hotBoost ?? 2.2) },
          uWarm: { value: new THREE.Color(colors.warm).multiplyScalar(1.1) },
          uCool: { value: new THREE.Color(colors.cool).multiplyScalar(0.35) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [drag, rise, colors.hot, colors.warm, colors.cool, colors.hotBoost],
  );

  useEffect(() => {
    material.uniforms.uPixelRatio.value = dpr;
    material.uniforms.uScale.value = size.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }, [material, dpr, size.height, camera.fov]);

  useImperativeHandle(
    ref,
    () => {
      const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
      const vel = geometry.getAttribute("aVelocity") as THREE.BufferAttribute;
      const birth = geometry.getAttribute("aBirth") as THREE.BufferAttribute;
      const life = geometry.getAttribute("aLife") as THREE.BufferAttribute;
      const sz = geometry.getAttribute("aSize") as THREE.BufferAttribute;
      let next = 0;
      return {
        emit(x, y, z, vx, vy, vz, l, s) {
          const i = next;
          next = (next + 1) % count;
          pos.setXYZ(i, x, y, z);
          vel.setXYZ(i, vx, vy, vz);
          birth.setX(i, material.uniforms.uTime.value);
          life.setX(i, l);
          sz.setX(i, s);
          // The buffers are tiny (a few KB), so re-uploading them whole is
          // simpler and no slower than tracking changed ranges.
          pos.needsUpdate = vel.needsUpdate = birth.needsUpdate = life.needsUpdate = sz.needsUpdate = true;
        },
        setTime(t) {
          material.uniforms.uTime.value = t;
        },
      };
    },
    [geometry, material, count],
  );

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={renderOrder} />;
}

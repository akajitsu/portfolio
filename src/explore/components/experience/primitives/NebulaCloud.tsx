"use client";

import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { worldTime } from "@/explore/lib/time";
import { seededRandom } from "@/explore/lib/utils";
import { nebulaFragment, nebulaVertex } from "@/explore/shaders/nebula";

export type CloudSprite = {
  offset: [number, number, number];
  /** Diameter in world units. */
  scale: number;
  rotation: number;
  /** Turning speed, radians per second. */
  spin: number;
  color: string;
  alpha: number;
};

type Props = {
  sprites: CloudSprite[];
  texture: THREE.Texture;
  intensity?: number;
  /** Fade the cloud out beyond this camera distance. */
  fadeFar?: number;
  renderOrder?: number;
};

/** A nebula made of instanced, slowly turning cloud sprites — one draw call. */
export default function NebulaCloud({ sprites, texture, intensity = 1, fadeFar, renderOrder }: Props) {
  const geometry = useDisposable(() => {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    g.setAttribute("uv", base.getAttribute("uv"));

    const n = sprites.length;
    const offsets = new Float32Array(n * 3);
    const scales = new Float32Array(n);
    const rots = new Float32Array(n);
    const spins = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const alphas = new Float32Array(n);
    const c = new THREE.Color();
    sprites.forEach((s, i) => {
      offsets.set(s.offset, i * 3);
      scales[i] = s.scale;
      rots[i] = s.rotation;
      spins[i] = s.spin;
      c.set(s.color);
      colors.set([c.r, c.g, c.b], i * 3);
      alphas[i] = s.alpha;
    });
    g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 3));
    g.setAttribute("aScale", new THREE.InstancedBufferAttribute(scales, 1));
    g.setAttribute("aRot", new THREE.InstancedBufferAttribute(rots, 1));
    g.setAttribute("aSpin", new THREE.InstancedBufferAttribute(spins, 1));
    g.setAttribute("aColor", new THREE.InstancedBufferAttribute(colors, 3));
    g.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(alphas, 1));
    g.instanceCount = n;
    return g;
  }, [sprites]);

  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: nebulaVertex,
        fragmentShader: nebulaFragment,
        defines: fadeFar ? { FADE: "" } : {},
        uniforms: {
          uTime: worldTime,
          uMap: { value: texture },
          uIntensity: { value: intensity },
          uFadeFar: { value: fadeFar ?? 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [texture, intensity, fadeFar],
  );

  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={renderOrder} />;
}

type SpriteOptions = {
  count: number;
  seed: number;
  /** Spread of sprite centres around the origin: [x, y, z] half-extents. */
  spread: [number, number, number];
  scale: [number, number];
  alpha: [number, number];
  colors: readonly string[];
  centre?: [number, number, number];
};

/** Scatters cloud sprites deterministically inside an ellipsoid. */
export function makeCloudSprites({ count, seed, spread, scale, alpha, colors, centre = [0, 0, 0] }: SpriteOptions): CloudSprite[] {
  const rand = seededRandom(seed);
  return Array.from({ length: count }, () => {
    // Bias toward the centre so the cloud has a dense heart and wispy edges.
    const r = Math.pow(rand(), 0.7);
    const a = rand() * Math.PI * 2;
    const b = Math.acos(rand() * 2 - 1);
    return {
      offset: [
        centre[0] + Math.sin(b) * Math.cos(a) * spread[0] * r,
        centre[1] + Math.cos(b) * spread[1] * r,
        centre[2] + Math.sin(b) * Math.sin(a) * spread[2] * r,
      ],
      scale: scale[0] + rand() * (scale[1] - scale[0]),
      rotation: rand() * Math.PI * 2,
      spin: (rand() - 0.5) * 0.04,
      color: colors[Math.floor(rand() * colors.length)],
      alpha: alpha[0] + rand() * (alpha[1] - alpha[0]),
    };
  });
}

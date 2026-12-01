"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { worldTime } from "@/explore/lib/time";
import { starPointsFragment, starPointsVertex } from "@/explore/shaders/starPoints";

/** Per-star data, packed into flat arrays (one entry per star). */
export type StarData = {
  positions: Float32Array; // xyz
  colors: Float32Array; // rgb, linear; values above 1 bloom
  sizes: Float32Array; // world units when attenuated, CSS px otherwise
  rays: Float32Array; // 0 = round, otherwise an even ray count
  phases: Float32Array; // twinkle phase
  rotations: Float32Array; // glyph rotation (radians)
};

type Props = {
  data: StarData;
  /** Sizes are world units and shrink with distance. */
  attenuate?: boolean;
  /** Fade out with distance: [near, far]. */
  fade?: [number, number];
  drift?: boolean;
  /** 0…1 amount of twinkle. */
  twinkle?: number;
  /** Repeat the layer in a box this size around the camera (endless dust). */
  wrap?: number;
  renderOrder?: number;
};

/**
 * A whole layer of stars in a single draw call. The star glyph, twinkle,
 * drift and fades all run in the shader (see shaders/starPoints.ts).
 */
export default function StarPoints({ data, attenuate = false, fade, drift = false, twinkle = 1, wrap, renderOrder }: Props) {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;

  const geometry = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(data.colors, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(data.sizes, 1));
    g.setAttribute("aRays", new THREE.BufferAttribute(data.rays, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(data.phases, 1));
    g.setAttribute("aRot", new THREE.BufferAttribute(data.rotations, 1));
    g.computeBoundingSphere();
    return g;
  }, [data]);

  const maxPointSize = useMemo(() => {
    const range = gl.getContext().getParameter(gl.getContext().ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
    return range ? Math.min(range[1], 256) : 64;
  }, [gl]);

  const material = useDisposable(() => {
    const defines: Record<string, string> = {};
    if (attenuate) defines.ATTENUATE = "";
    if (fade) defines.FADE = "";
    if (drift) defines.DRIFT = "";
    if (wrap) defines.WRAP = "";
    return new THREE.ShaderMaterial({
      vertexShader: starPointsVertex,
      fragmentShader: starPointsFragment,
      defines,
      uniforms: {
        uTime: worldTime,
        uPixelRatio: { value: 1 },
        uScale: { value: 1 },
        uMaxSize: { value: maxPointSize },
        uFadeNear: { value: fade?.[0] ?? 0 },
        uFadeFar: { value: fade?.[1] ?? 1 },
        uTwinkle: { value: twinkle },
        uWrapCenter: { value: new THREE.Vector3() },
        uWrapSize: { value: wrap ?? 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }, [attenuate, drift, fade?.[0], fade?.[1], twinkle, wrap, maxPointSize]);

  useFrame(({ camera }) => {
    if (wrap) material.uniforms.uWrapCenter.value.copy(camera.position);
  });

  // Pixel ratio and the projection scale change only on resize / DPR change.
  useEffect(() => {
    material.uniforms.uPixelRatio.value = dpr;
    material.uniforms.uScale.value = size.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }, [material, dpr, size.height, camera.fov]);

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={renderOrder} />;
}

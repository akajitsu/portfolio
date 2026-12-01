"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { buildShipGeometry } from "@/explore/lib/shipGeometry";
import { celFragment, celVertex, glassFragment, glassVertex, nozzleFragment, nozzleVertex, outlineFragment, outlineVertex } from "@/explore/shaders/toon";

/** Animated pieces the Spaceship drives every frame. */
export type ShipParts = {
  /** The hull's cel material: `uEngine` is the engine light on the hull. */
  body?: THREE.ShaderMaterial | null;
  /** The four nozzles: `uIntensity` follows the throttle. */
  nozzles?: THREE.ShaderMaterial | null;
  glowL?: THREE.Mesh | null;
  glowR?: THREE.Mesh | null;
  /** Where each pod's exhaust leaves (world position read per frame). */
  exhaustL?: THREE.Object3D | null;
  exhaustR?: THREE.Object3D | null;
  navs?: THREE.MeshBasicMaterial | null;
};

/** The engines' colours: magenta glow, white-hot centre, a red rim. */
export const ENGINE = {
  glow: new THREE.Color("#ff3fc4"),
  hot: new THREE.Color("#ffe3f6"),
  rim: new THREE.Color("#ff2e5c"),
  light: new THREE.Color("#ff4fd0"),
  nav: new THREE.Color("#bff6ff"),
};

/** The world's key and fill light directions (WorldEnvironment), for the cel bands. */
const KEY = new THREE.Vector3(40, 55, 80).normalize();
const FILL = new THREE.Vector3(-70, 20, -50).normalize();

/** Overall scale: about 2.6 units nose to tail, 2.6 across the wings. */
const SCALE = 0.92;

/**
 * ASTRA's exploration ship, after an illustrated design: a pale cyan wedge
 * hull with a raised spine, a deep-blue two-pane visor, twin engine pods on
 * V-angled wings, and four magenta nozzles. Drawn like an illustration —
 * cel-shaded colour bands, ink outlines and panel lines — and built entirely
 * in code (src/lib/shipGeometry.ts): one draw call for the body, a handful
 * for outline, lines, glass, nozzles and glows. Nose faces −z.
 */
export default function ShipModel({ parts }: { parts: ShipParts }) {
  const geo = useDisposable(buildShipGeometry, []);

  const mat = useDisposable(() => {
    const fog = THREE.UniformsLib.fog;
    return {
      body: new THREE.ShaderMaterial({
        vertexShader: celVertex,
        fragmentShader: celFragment,
        uniforms: THREE.UniformsUtils.merge([
          fog,
          {
            uLightDir: { value: new THREE.Vector3() },
            uFillDir: { value: new THREE.Vector3() },
            uRimColor: { value: new THREE.Color("#cfeeff") },
            uEngineColor: { value: ENGINE.light.clone() },
            uEngine: { value: 0.4 },
            uEngineZ: { value: geo.engineZ },
          },
        ]),
        vertexColors: true,
        fog: true,
        // Faces sit a hair behind the panel lines drawn on them.
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      outline: new THREE.ShaderMaterial({
        vertexShader: outlineVertex,
        fragmentShader: outlineFragment,
        uniforms: THREE.UniformsUtils.merge([fog, { uThickness: { value: 0.016 }, uColor: { value: new THREE.Color("#121925") } }]),
        side: THREE.BackSide,
        fog: true,
      }),
      lines: new THREE.LineBasicMaterial({ color: "#1b2532", fog: true }),
      glass: new THREE.ShaderMaterial({
        vertexShader: glassVertex,
        fragmentShader: glassFragment,
        uniforms: THREE.UniformsUtils.merge([fog, { uDeep: { value: new THREE.Color("#18246e") }, uLight: { value: new THREE.Color("#4f73e6") } }]),
        fog: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      nozzles: new THREE.ShaderMaterial({
        vertexShader: nozzleVertex,
        fragmentShader: nozzleFragment,
        uniforms: {
          uIntensity: { value: 1.4 },
          uHot: { value: ENGINE.hot },
          uGlow: { value: ENGINE.glow },
          uRim: { value: ENGINE.rim },
          uFrame: { value: new THREE.Color("#3c4652") },
          uAspect: { value: new THREE.Vector2(...geo.nozzleSize) },
        },
      }),
    };
  }, [geo]);

  const navColor = useMemo(() => ENGINE.nav.clone().multiplyScalar(2), []);

  // The cel bands follow the world's lights as the camera moves around the ship.
  useFrame(({ camera }) => {
    mat.body.uniforms.uLightDir.value.copy(KEY).transformDirection(camera.matrixWorldInverse);
    mat.body.uniforms.uFillDir.value.copy(FILL).transformDirection(camera.matrixWorldInverse);
  });

  parts.body = mat.body;
  parts.nozzles = mat.nozzles;

  return (
    <group scale={SCALE}>
      <mesh geometry={geo.outline} material={mat.outline} />
      <mesh geometry={geo.body} material={mat.body} />
      <lineSegments geometry={geo.lines} material={mat.lines} />
      <mesh geometry={geo.glass} material={mat.glass} />
      <mesh geometry={geo.nozzles} material={mat.nozzles} />
      <mesh geometry={geo.navs}>
        <meshBasicMaterial ref={(m) => void (parts.navs = m)} color={navColor} toneMapped={false} />
      </mesh>

      {/* Exhaust points and the engines' glow, one per pod */}
      <object3D ref={(o) => void (parts.exhaustL = o)} position={geo.exhaust[0]} />
      <object3D ref={(o) => void (parts.exhaustR = o)} position={geo.exhaust[1]} />
      <group position={geo.exhaust[0]}>
        <BillboardStar ref={(m) => void (parts.glowL = m)} size={1.5} color="#ff4fd0" halo={0.9} falloff={6} intensity={0.6} renderOrder={1000} />
      </group>
      <group position={geo.exhaust[1]}>
        <BillboardStar ref={(m) => void (parts.glowR = m)} size={1.5} color="#ff4fd0" halo={0.9} falloff={6} intensity={0.6} renderOrder={1000} />
      </group>
    </group>
  );
}

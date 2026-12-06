"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { FOG_COLOR, FOG_DENSITY } from "@/explore/lib/constants";

/**
 * Background, fog and light. Metals need something to reflect, so a tiny
 * environment map is rendered once from a few warm and cool light panels —
 * no HDR download, and it costs nothing after the first frame.
 */
export default function WorldEnvironment() {
  return (
    <>
      <color attach="background" args={[FOG_COLOR]} />
      <fogExp2 attach="fog" args={[FOG_COLOR, FOG_DENSITY]} />

      {/* Named: a planet's surface borrows and re-tints these (see PlanetStage) —
          the light count never changes, so nothing has to recompile. */}
      <hemisphereLight name="env-hemi" args={["#33427a", "#070b18", 0.85]} />
      {/* Warm "starlight" key from the south, cool fill from the north-west. */}
      <directionalLight name="env-key" position={[40, 55, 80]} intensity={1.7} color="#f6dcae" />
      <directionalLight name="env-fill" position={[-70, 20, -50]} intensity={0.45} color="#7d90bf" />

      <Environment resolution={64} frames={1}>
        <color attach="background" args={["#0a1129"]} />
        <Lightformer form="rect" intensity={2.4} color="#f3d9a4" position={[0, 6, 6]} scale={[12, 2.5, 1]} />
        <Lightformer form="ring" intensity={1.6} color="#e2b866" position={[-6, 2, -4]} scale={4} />
        <Lightformer form="rect" intensity={0.9} color="#7d90bf" position={[8, 0, -6]} rotation-y={-Math.PI / 2} scale={[10, 3, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#9d93c4" position={[0, -6, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} />
      </Environment>
    </>
  );
}

"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Galaxies } from "@/explore/components/experience/Environment";
import NebulaCloud, { makeCloudSprites } from "@/explore/components/experience/primitives/NebulaCloud";
import StarPoints from "@/explore/components/experience/primitives/StarPoints";
import ShootingStars from "@/explore/components/experience/ShootingStars";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { ambience } from "@/explore/lib/ambience";
import { PALETTE } from "@/explore/lib/constants";
import { QUALITY_PRESETS } from "@/explore/lib/quality";
import { ECLIPTIC_NORMAL, generateSkyGoldStars, generateSkyStars, generateZodiac } from "@/explore/lib/starfield";
import { createCloudTexture } from "@/explore/lib/textures";
import { skyFragment, skyVertex } from "@/explore/shaders/sky";
import { useWorld } from "@/explore/store/world";

const DOME = new THREE.SphereGeometry(450, 48, 24);

/**
 * Everything infinitely far away: the sky gradient, the ecliptic band, distant
 * nebulae and galaxies, the background stars and the zodiac. The whole group follows the
 * camera, so none of it ever gets closer — which is what makes the nearer
 * layers (field stars, dust) read as parallax when you move.
 */
export default function Sky() {
  const group = useRef<THREE.Group>(null);
  const quality = useWorld((s) => s.quality);
  const preset = QUALITY_PRESETS[quality];

  useFrame(({ camera }) => {
    group.current?.position.copy(camera.position);
  });

  const domeMaterial = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: {
          uZenith: { value: new THREE.Color("#02040b") },
          // The same object as the fog colour: system tints reach the horizon too.
          uHorizon: { value: ambience.color },
          uNadir: { value: new THREE.Color("#04070f") },
          uBand: { value: new THREE.Color("#1d2a5c").multiplyScalar(0.9) },
          uBandCore: { value: new THREE.Color("#6a5a3c").multiplyScalar(0.35) },
          uBandNormal: { value: ECLIPTIC_NORMAL.clone() },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );

  const skyStars = useMemo(() => generateSkyStars(preset.skyStars, 11), [preset.skyStars]);
  const goldStars = useMemo(() => generateSkyGoldStars(preset.skyGoldStars, 23), [preset.skyGoldStars]);
  const zodiac = useMemo(() => generateZodiac(41), []);

  const cloudTexture = useDisposable(() => createCloudTexture(5), []);
  const farNebulae = useMemo(() => {
    // Three soft clouds strung along the ecliptic band, far behind everything.
    const n = ECLIPTIC_NORMAL;
    const u = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    return [0.5, 1.45, 2.3].flatMap((phi, i) => {
      const dir = u.clone().multiplyScalar(Math.cos(phi)).addScaledVector(v, Math.sin(phi));
      if (dir.y < -0.05) dir.y = Math.abs(dir.y) * 0.5;
      dir.normalize().multiplyScalar(330);
      return makeCloudSprites({
        count: preset.cloudLayers + 2,
        seed: 100 + i,
        centre: [dir.x, dir.y, dir.z],
        spread: [55, 30, 55],
        scale: [70, 150],
        alpha: [0.1, 0.22],
        colors: [PALETTE.dustyBlue, PALETTE.lavender, PALETTE.navyLift, PALETTE.dustyBlue, PALETTE.antiqueGold],
      });
    });
  }, [preset.cloudLayers]);

  return (
    <group ref={group}>
      <mesh geometry={DOME} material={domeMaterial} renderOrder={-10} frustumCulled={false} />
      <NebulaCloud sprites={farNebulae} texture={cloudTexture} intensity={0.55} renderOrder={-9} />
      <Galaxies />
      <StarPoints data={skyStars} twinkle={0.8} renderOrder={-8} />
      <StarPoints data={zodiac.stars} twinkle={0.5} renderOrder={-7} />
      <StarPoints data={goldStars} twinkle={0.6} renderOrder={-7} />
      <ShootingStars every={preset.meteorEvery} />
    </group>
  );
}

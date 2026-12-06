"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SURFACE_ORIGIN } from "@/explore/planets/core/runtime";
import { NOISE_GLSL, useFieldTexture, type Field } from "@/explore/planets/core/ground";
import { useWorld } from "@/explore/store/world";

// ─── Living scenery for the planets ──────────────────────────────────────────
// Meadow grass that sways in the wind, wildflowers, towering sunlit clouds,
// hazy mountains on the horizon, and birds of light gliding overhead. Each is
// one draw call; the grass and flowers live in a patch that travels with the
// camera (so a few thousand blades make a whole meadow), reading the ground's
// height and where grass grows from a small baked map.

// Defaults kept as constants: a fresh array per render would rebuild the geometry each time.
const CLOUD_RADIUS: [number, number] = [240, 400];
const PEAK_RADIUS: [number, number] = [340, 480];
const PEAK_SUN: [number, number, number] = [0.5, 0.3, -0.8];
const BIRD_HEIGHT: [number, number] = [26, 60];
const BIRD_RADIUS: [number, number] = [50, 130];
const FLOWER_PALETTE = ["#fff6e6", "#ffe07a", "#f7a8c8", "#c9a8ff", "#ffffff"];

const COUNTS = {
  grass: { low: 26000, medium: 46000, high: 76000 },
  flowers: { low: 500, medium: 1100, high: 1800 },
};

/** Where the travelling patch is centred: a little ahead of the camera, in planet coordinates. */
const centre = new THREE.Vector3();
const fwd = new THREE.Vector3();
function patchCentre(camera: THREE.Camera, ahead: number) {
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() > 1e-6) fwd.normalize();
  return centre.copy(camera.position).sub(SURFACE_ORIGIN).addScaledVector(fwd, ahead);
}

// Shared GLSL: place an instance in the patch round the centre, on the ground.
const PLACE = /* glsl */ `
  uniform sampler2D uField;
  uniform float uSize;
  uniform float uTile;
  uniform vec2 uCentre;
  vec2 placeInPatch(vec2 base) {
    return base + uTile * floor((uCentre - base) / uTile + 0.5);
  }
  vec2 fieldAt(vec2 p) {
    return texture2D(uField, p / uSize + 0.5).rg;
  }
`;

/**
 * Meadow grass: thin curved blades in clumps, dark at the root, warm at the
 * tip; patchy across the land (golden where the soil is dry, deep green
 * elsewhere, matching the ground beneath), shaded under trees, the low sun
 * glowing through the blades when you look toward it, bending in slow gusts.
 */
export function Meadow({
  field,
  tile = 38,
  base = "#2f4a1c",
  tip = "#bccf62",
  dry = "#d9b25a",
  sun = "#ffcf8a",
  shade,
  sunDir = PEAK_SUN,
}: {
  field: Field;
  tile?: number;
  base?: string;
  tip?: string;
  dry?: string;
  sun?: string;
  shade?: THREE.Texture | null;
  sunDir?: [number, number, number];
}) {
  const quality = useWorld((s) => s.quality);
  const reduce = useWorld((s) => s.reducedMotion);
  const count = COUNTS.grass[quality];
  const fieldTex = useFieldTexture(field);
  const { geometry, material } = useMemo(() => {
    // One blade: three tapering segments and a point, 0…1 tall (x across, y up).
    const w = 0.03;
    const blade = new THREE.InstancedBufferGeometry();
    // prettier-ignore
    blade.setAttribute("position", new THREE.Float32BufferAttribute([
      -w, 0, 0,  w, 0, 0,
      -w * 0.86, 0.34, 0,  w * 0.86, 0.34, 0,
      -w * 0.58, 0.68, 0,  w * 0.58, 0.68, 0,
      0, 1, 0,
    ], 3));
    blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    const spot = new Float32Array(count * 3);
    const shape = new Float32Array(count * 3);
    let seed = 1234;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // In clumps, like real grass: a few blades round each root.
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < count; i++) {
      if (i % 7 === 0) {
        cx = (rand() - 0.5) * tile;
        cz = (rand() - 0.5) * tile;
      }
      spot[i * 3] = cx + (rand() - 0.5) * 0.4;
      spot[i * 3 + 1] = cz + (rand() - 0.5) * 0.4;
      spot[i * 3 + 2] = rand(); // its chance: grows where the field's density is above it
      shape[i * 3] = rand() * Math.PI * 2; // facing
      shape[i * 3 + 1] = 0.2 + rand() * rand() * 0.5; // height
      shape[i * 3 + 2] = 0.1 + rand() * 0.35; // how far it curves over
    }
    blade.setAttribute("aSpot", new THREE.InstancedBufferAttribute(spot, 3));
    blade.setAttribute("aShape", new THREE.InstancedBufferAttribute(shape, 3));
    blade.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uField: { value: null },
          uShade: { value: null },
          uShadeOn: { value: 0 },
          uSize: { value: field.size },
          uTile: { value: tile },
          uCentre: { value: new THREE.Vector2() },
          uTime: { value: 0 },
          uBase: { value: new THREE.Color(base) },
          uTip: { value: new THREE.Color(tip) },
          uDry: { value: new THREE.Color(dry) },
          uSun: { value: new THREE.Color(sun) },
          uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
          uCam: { value: new THREE.Vector3() },
        },
      ]),
      vertexShader: /* glsl */ `
        ${PLACE}
        ${NOISE_GLSL}
        uniform float uTime;
        uniform vec3 uCam;
        attribute vec3 aSpot;
        attribute vec3 aShape;
        varying float vH;
        varying float vShade;
        varying float vDry;
        varying float vTree;
        varying float vThrough;
        uniform sampler2D uShade;
        uniform float uShadeOn;
        uniform vec3 uSunDir;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vec2 p = placeInPatch(aSpot.xy);
          vec2 f = fieldAt(p);
          float fade = smoothstep(uTile * 0.5, uTile * 0.5 - 12.0, length(p - uCentre));
          float tall = aShape.y * step(aSpot.z, f.g) * fade * (0.75 + 0.5 * gNoise(p * 0.21));
          float h = position.y;
          float c = cos(aShape.x), s = sin(aShape.x);
          // Across the blade, then curving over (along its facing), then the wind.
          vec3 local = vec3(position.x * c, h * tall, position.x * s);
          local.xz += vec2(-s, c) * aShape.z * h * h * tall;
          float gust = sin(uTime * 1.1 + p.x * 0.19 + p.y * 0.13) * 0.5 + 0.5;
          float sway = sin(uTime * 2.3 + p.x * 0.8 + p.y * 0.6) * 0.3 + gust;
          local.xz += vec2(0.5, 0.32) * sway * h * h * tall * 0.5;
          vec3 world = vec3(p.x, f.r, p.y) + local;
          vec4 mvPosition = modelViewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vH = h;
          vShade = fract(aSpot.z * 13.7);
          vDry = smoothstep(0.52, 0.78, gFbm(p * 0.03)) * 0.8 + gNoise(p * 0.45) * 0.25;
          vTree = texture2D(uShade, p / uSize + 0.5).r * uShadeOn;
          vec3 view = normalize(world - uCam);
          vThrough = pow(max(dot(view, uSunDir), 0.0), 2.5);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uBase, uTip, uDry, uSun;
        varying float vH;
        varying float vShade;
        varying float vDry;
        varying float vTree;
        varying float vThrough;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec3 tip = mix(uTip, uDry, clamp(vDry, 0.0, 1.0));
          vec3 col = mix(uBase, tip, smoothstep(0.0, 1.0, vH));
          col *= 0.8 + 0.4 * vShade;
          // Deep at the root, among the other blades.
          col *= mix(0.6, 1.0, smoothstep(0.0, 0.55, vH));
          // The low sun on the tips, and through them when you face it.
          col += uSun * pow(vH, 3.0) * (0.22 + vThrough * 0.4);
          col *= mix(vec3(1.0), vec3(0.58, 0.56, 0.72), vTree);
          // Never brighter than white paper: bright blades would bloom into glowing blobs.
          col *= min(1.0, 0.9 / max(max(col.r, col.g), max(col.b, 1e-3)));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    return { geometry: blade, material: mat };
  }, [count, tile, base, tip, dry, sun, sunDir, field.size]);
  material.uniforms.uField.value = fieldTex;
  material.uniforms.uShade.value = shade ?? null;
  material.uniforms.uShadeOn.value = shade ? 1 : 0;
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ camera, clock }) => {
    const c = patchCentre(camera, tile * 0.28);
    material.uniforms.uCentre.value.set(c.x, c.z);
    material.uniforms.uCam.value.copy(camera.position).sub(SURFACE_ORIGIN);
    if (!reduce) material.uniforms.uTime.value = clock.elapsedTime;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}

/** Wildflowers through the grass: small five-petalled points, softly glowing in the low light. */
export function Wildflowers({ field, tile = 56, palette = FLOWER_PALETTE }: { field: Field; tile?: number; palette?: string[] }) {
  const quality = useWorld((s) => s.quality);
  const reduce = useWorld((s) => s.reducedMotion);
  const count = COUNTS.flowers[quality];
  const fieldTex = useFieldTexture(field);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const spot = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const size = new Float32Array(count);
    let seed = 99;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cols = palette.map((p) => new THREE.Color(p));
    for (let i = 0; i < count; i++) {
      spot[i * 3] = (rand() - 0.5) * tile;
      spot[i * 3 + 1] = (rand() - 0.5) * tile;
      spot[i * 3 + 2] = rand() * 0.85;
      const c = cols[Math.floor(rand() * cols.length)];
      color.set([c.r, c.g, c.b], i * 3);
      size[i] = 0.13 + rand() * 0.12;
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("aSpot", new THREE.BufferAttribute(spot, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { uField: { value: null }, uSize: { value: field.size }, uTile: { value: tile }, uCentre: { value: new THREE.Vector2() }, uTime: { value: 0 }, uScale: { value: 400 } },
      ]),
      vertexShader: /* glsl */ `
        ${PLACE}
        uniform float uTime;
        uniform float uScale;
        attribute vec3 aSpot;
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vec2 p = placeInPatch(aSpot.xy);
          vec2 f = fieldAt(p);
          float fade = smoothstep(uTile * 0.5, uTile * 0.5 - 8.0, length(p - uCentre));
          float on = step(aSpot.z, f.g * 0.6) * fade;
          vec3 world = vec3(p.x + sin(uTime * 1.7 + p.y) * 0.03, f.r + 0.26 + aSize * 0.5, p.y);
          vec4 mvPosition = modelViewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = on * aSize * uScale / max(0.5, -mvPosition.z);
          vColor = aColor;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r = length(q);
          float a = atan(q.y, q.x);
          float petal = 0.62 + 0.3 * cos(5.0 * a);
          if (r > petal) discard;
          vec3 col = mix(vColor * 1.25, vec3(1.0, 0.84, 0.35), smoothstep(0.3, 0.12, r));
          col *= min(1.0, 0.92 / max(max(col.r, col.g), max(col.b, 1e-3)));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    return { geometry: g, material: mat };
  }, [count, tile, palette, field.size]);
  material.uniforms.uField.value = fieldTex;
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ camera, clock, size, viewport }) => {
    const c = patchCentre(camera, tile * 0.28);
    material.uniforms.uCentre.value.set(c.x, c.z);
    material.uniforms.uScale.value = (size.height * viewport.dpr) / 2 / Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2));
    if (!reduce) material.uniforms.uTime.value = clock.elapsedTime;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/**
 * A cumulus puff: a cauliflower of rounded lobes on a flatter base. Alpha is
 * its coverage (soft but defined edges); the colour channel holds how much
 * light reaches each part — bright on the lobes' tops, dimmer in the folds
 * and underneath — so a puff is shaded inside rather than glowing at its rim.
 * Premultiplied, so its edges filter cleanly.
 */
function puffTexture() {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  let seed = 41;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lobes: [number, number, number][] = [];
  for (let i = 0; i < 30; i++) {
    const up = Math.pow(rand(), 0.8);
    const r = (20 + rand() * 20) * (1 - 0.45 * up);
    lobes.push([S / 2 + (rand() - 0.5) * 150 * (1 - 0.55 * up), 182 - up * 112, r]);
  }
  const density = (x: number, y: number) => {
    let d = 0;
    for (const [lx, ly, r] of lobes) {
      const q = ((x - lx) * (x - lx) + (y - ly) * (y - ly)) / (r * r);
      if (q < 4) d += Math.exp(-q * 1.6);
    }
    // A flatter base, and nothing reaching the texture's edges.
    return d * Math.min(1, Math.max(0, (214 - y) / 26)) * Math.min(1, Math.max(0, (Math.min(x, S - x) - 6) / 20));
  };
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = density(x, y);
      if (d < 0.05) continue;
      const a = Math.min(1, Math.max(0, (d - 0.3) / 0.45));
      const k = a * a * (3 - 2 * a);
      // Light from above: dimmer where more cloud lies overhead, and toward the base.
      const over = density(x, y - 16) * 0.55 + density(x, y - 34) * 0.3;
      const light = Math.min(1, Math.max(0, 1.05 - over * 0.5)) * (0.7 + 0.3 * Math.min(1, (214 - y) / 120));
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(light * 255);
      img.data[i + 3] = Math.round(k * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.premultiplyAlpha = true;
  return t;
}

/**
 * Towering clouds around the horizon: stacks of soft puffs, bright and warm
 * where the sun catches their tops and sides, cooler and darker underneath.
 * One draw call (camera-facing puffs, drawn far to near).
 */
export function CloudTowers({
  towers = 8,
  radius = CLOUD_RADIUS,
  base = 6,
  sunDir,
  lit = "#fffaf2",
  warm = "#ffc58a",
  shade = "#c4b4d6",
  opacity = 1,
  seed: seed0 = 5,
}: {
  towers?: number;
  radius?: [number, number];
  base?: number;
  sunDir: [number, number, number];
  lit?: string;
  warm?: string;
  shade?: string;
  opacity?: number;
  seed?: number;
}) {
  const quality = useWorld((s) => s.quality);
  const perTower = { low: 22, medium: 34, high: 46 }[quality];
  const { geometry, material, texture } = useMemo(() => {
    let seed = seed0;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const sun = new THREE.Vector3(...sunDir).setY(0).normalize();
    const puffs: { x: number; y: number; z: number; s: number; light: number }[] = [];
    for (let k = 0; k < towers; k++) {
      const ang = (k / towers) * Math.PI * 2 + rand() * 0.5;
      const dist = radius[0] + rand() * (radius[1] - radius[0]);
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const H = 90 + rand() * 170;
      const W = 70 + rand() * 80;
      // Across the line of sight (the tower's width), and along it (its depth).
      const ax = -Math.sin(ang);
      const az = Math.cos(ang);
      const toSun = Math.cos(ang) * sun.x + Math.sin(ang) * sun.z; // towers toward the sun glow
      for (let i = 0; i < perTower; i++) {
        const t = Math.pow(rand(), 0.85);
        const spread = W * (1 - 0.6 * t) * (0.4 + rand() * 0.6);
        const side = (rand() - 0.5) * 2 * spread;
        const depth = (rand() - 0.5) * spread * 0.5;
        const x = cx + ax * side + Math.cos(ang) * depth;
        const z = cz + az * side + Math.sin(ang) * depth;
        const sideLight = (ax * sun.x + az * sun.z) * (side / Math.max(1, spread)) * 0.35;
        puffs.push({ x, z, y: base + t * H + rand() * 8, s: (38 + rand() * 46) * (1 - 0.35 * t) * (W / 90), light: Math.min(1, Math.max(0, 0.25 + t * 0.6 + sideLight + toSun * 0.2)) });
      }
    }
    // Far to near (from the middle of the planet), so the blending stacks right.
    puffs.sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z));
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute("position", quad.attributes.position);
    g.setAttribute("uv", quad.attributes.uv);
    const centre = new Float32Array(puffs.length * 3);
    const size = new Float32Array(puffs.length);
    const light = new Float32Array(puffs.length);
    puffs.forEach((p, i) => {
      centre.set([p.x, p.y, p.z], i * 3);
      size[i] = p.s;
      light[i] = p.light;
    });
    g.setAttribute("aCentre", new THREE.InstancedBufferAttribute(centre, 3));
    g.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 1));
    g.setAttribute("aLight", new THREE.InstancedBufferAttribute(light, 1));
    g.instanceCount = puffs.length;
    const tex = puffTexture();
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: tex },
        uLit: { value: new THREE.Color(lit) },
        uWarm: { value: new THREE.Color(warm) },
        uShade: { value: new THREE.Color(shade) },
        uSun: { value: new THREE.Vector3(...sunDir).normalize() },
        uOpacity: { value: opacity },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aCentre;
        attribute float aSize;
        attribute float aLight;
        uniform vec3 uSun;
        varying vec2 vUv;
        varying float vLight;
        varying float vSunward;
        void main() {
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 p = aCentre + (right * position.x + up * position.y) * aSize;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          vUv = uv;
          vLight = aLight;
          vSunward = max(dot(normalize(aCentre), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uLit, uWarm, uShade;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vLight;
        varying float vSunward;
        void main() {
          vec4 t = texture2D(uMap, vUv);
          if (t.a < 0.004) discard;
          // The light inside the puff (stored premultiplied), with where the puff sits in its tower.
          float inside = clamp(t.r / t.a, 0.0, 1.0);
          float l = clamp(vLight * 0.6 + inside * 0.55 - 0.12, 0.0, 1.0);
          vec3 col = mix(uShade, uLit, l);
          // Toward the sun the whole tower warms, its lit lobes most (no glowing rims).
          col = mix(col, uWarm, vSunward * (0.18 + 0.32 * inside));
          gl_FragColor = vec4(col * 0.97, t.a * uOpacity);
          #include <colorspace_fragment>
        }`,
    });
    return { geometry: g, material: mat, texture: tex };
  }, [towers, radius, base, sunDir, lit, warm, shade, opacity, perTower, seed0]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
    [geometry, material, texture],
  );
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-5} />;
}

/**
 * Hazy mountains on the horizon: smooth massifs with a main summit and lower
 * shoulders, carved by ridges and gullies running down from the top, snow
 * with a ragged line, the foot fading into the haze. Light baked in from the
 * low sun (one draw call, no lighting cost).
 */
export function DistantPeaks({
  count = 14,
  radius = PEAK_RADIUS,
  haze = "#f4b27e",
  rock = "#8a8fb8",
  snow = "#fff6ec",
  hazeAmount = 0.55,
  sunDir = PEAK_SUN,
  seed: seed0 = 3,
  skip,
}: {
  count?: number;
  radius?: [number, number];
  haze?: string;
  rock?: string;
  snow?: string;
  hazeAmount?: number;
  sunDir?: [number, number, number];
  seed?: number;
  skip?: (angle: number) => boolean;
}) {
  const { geometry, material } = useMemo(() => {
    let seed = seed0;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const parts: THREE.BufferGeometry[] = [];
    const hazeC = new THREE.Color(haze);
    const rockC = new THREE.Color(rock).lerp(hazeC, hazeAmount);
    const snowC = new THREE.Color(snow).lerp(hazeC, hazeAmount * 0.5);
    const RINGS = 26;
    const SEGS = 72;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + rand() * 0.3;
      if (skip?.(ang)) continue;
      const dist = radius[0] + rand() * (radius[1] - radius[0]);
      const h = 55 + rand() * 120;
      const span = h * (1.5 + rand() * 0.7);
      // A main summit and two or three shoulders, each a rounded cone; the massif is the highest of them.
      const tops = [{ x: 0, z: 0, h, r: span * 0.75 }];
      const shoulders = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < shoulders; k++) {
        const a = rand() * Math.PI * 2;
        const d = span * (0.3 + rand() * 0.3);
        tops.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, h: h * (0.45 + rand() * 0.3), r: span * (0.4 + rand() * 0.2) });
      }
      const ridges = 5 + Math.floor(rand() * 4);
      const phase = rand() * 10;
      const heightAt = (x: number, z: number) => {
        let y = 0;
        for (const t of tops) {
          const d = Math.hypot(x - t.x, z - t.z) / t.r;
          if (d >= 1) continue;
          // Rounded at the top, steepening, then easing out at the foot.
          const prof = Math.pow(1 - d, 1.6) * (1 - 0.25 * Math.exp(-d * d * 30));
          y = Math.max(y, t.h * prof);
        }
        // Ridges and gullies running down from the summit, finer ones between.
        const a = Math.atan2(z, x);
        const d = Math.hypot(x, z) / span;
        const carve = Math.sin(a * ridges + phase + d * 3) * 0.12 + Math.sin(a * ridges * 2.3 + phase * 1.7) * 0.05;
        return y * (1 + carve * Math.min(1, d * 2.2));
      };
      const pos: number[] = [];
      const col: number[] = [];
      const index: number[] = [];
      const c = new THREE.Color();
      const R = span * 1.05;
      for (let r = 0; r <= RINGS; r++) {
        const rr = Math.pow(r / RINGS, 1.15) * R;
        for (let k = 0; k < SEGS; k++) {
          const a = (k / SEGS) * Math.PI * 2;
          const x = Math.cos(a) * rr;
          const z = Math.sin(a) * rr;
          const y = r === RINGS ? -14 : heightAt(x, z) - 12;
          pos.push(x, y, z);
          const t = Math.max(0, (y + 12) / h);
          const snowLine = 0.6 + Math.sin(a * 7 + phase) * 0.05 + Math.sin(a * 17 + phase * 2) * 0.03;
          c.copy(rockC).lerp(snowC, THREE.MathUtils.smoothstep(t, snowLine, snowLine + 0.08));
          c.lerp(hazeC, (1 - Math.min(1, t * 1.6)) * 0.42);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let r = 0; r < RINGS; r++) {
        for (let k = 0; k < SEGS; k++) {
          const a = r * SEGS + k;
          const b = r * SEGS + ((k + 1) % SEGS);
          const d = a + SEGS;
          const e = b + SEGS;
          index.push(a, b, d, b, e, d);
        }
      }
      // The summit: a fan closing the centre.
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(index);
      g.rotateY(rand() * Math.PI * 2);
      g.translate(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      parts.push(g);
    }
    const merged = mergeIndexed(parts);
    for (const p of parts) p.dispose();
    // Light baked in (soft, hazy): slopes toward the sun warm and bright, the rest a cool lavender shade.
    merged.computeVertexNormals();
    const n = merged.attributes.normal as THREE.BufferAttribute;
    const colA = merged.attributes.color as THREE.BufferAttribute;
    const sun = new THREE.Vector3(...sunDir).normalize();
    const shadeC = new THREE.Color("#9a8fc0").lerp(hazeC, 0.35);
    const lit = new THREE.Color();
    for (let i = 0; i < n.count; i++) {
      const dd = n.getX(i) * sun.x + n.getY(i) * sun.y + n.getZ(i) * sun.z;
      const d = Math.max(0, dd);
      lit.setRGB(colA.getX(i), colA.getY(i), colA.getZ(i));
      lit.lerp(shadeC, 0.5 * (1 - d)).multiplyScalar(0.8 + d * 0.38 + Math.max(0, n.getY(i)) * 0.06);
      colA.setXYZ(i, lit.r, lit.g, lit.b);
    }
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
    return { geometry: merged, material: mat };
  }, [count, radius, haze, rock, snow, hazeAmount, sunDir, seed0, skip]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} renderOrder={-6} />;
}

/** Joins indexed geometries with position and colour into one (normals computed after). */
function mergeIndexed(parts: THREE.BufferGeometry[]) {
  let verts = 0;
  let idx = 0;
  for (const p of parts) {
    verts += p.attributes.position.count;
    idx += p.index!.count;
  }
  const position = new Float32Array(verts * 3);
  const color = new Float32Array(verts * 3);
  const index = new Uint32Array(idx);
  let v = 0;
  let i = 0;
  for (const p of parts) {
    position.set(p.attributes.position.array as Float32Array, v * 3);
    color.set(p.attributes.color.array as Float32Array, v * 3);
    const src = p.index!.array;
    for (let k = 0; k < src.length; k++) index[i + k] = src[k] + v;
    v += p.attributes.position.count;
    i += src.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/**
 * Birds of light: small glowing flocks wheeling slowly overhead, wings
 * beating now and then. All on the GPU (one draw call).
 */
export function LightBirds({ flocks = 3, perFlock = 7, height = BIRD_HEIGHT, radius = BIRD_RADIUS, color = "#fff3dc", seed: seed0 = 11 }: { flocks?: number; perFlock?: number; height?: [number, number]; radius?: [number, number]; color?: string; seed?: number }) {
  const reduce = useWorld((s) => s.reducedMotion);
  const { geometry, material } = useMemo(() => {
    let seed = seed0;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const g = new THREE.InstancedBufferGeometry();
    // Two swept wings meeting at the body; tips marked to flap.
    // prettier-ignore
    const pos = [
      0, 0, -0.25,  0, 0, 0.2,  -0.9, 0.05, 0.45,
      0, 0, -0.25,  0.9, 0.05, 0.45,  0, 0, 0.2,
    ];
    const wing = [0, 0, 1, 0, 1, 0];
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aWing", new THREE.Float32BufferAttribute(wing, 1));
    const n = flocks * perFlock;
    const orbit = new Float32Array(n * 4); // radius, height, speed, phase
    const offset = new Float32Array(n * 3);
    for (let f = 0; f < flocks; f++) {
      const r = radius[0] + rand() * (radius[1] - radius[0]);
      const h = height[0] + rand() * (height[1] - height[0]);
      const speed = (0.035 + rand() * 0.03) * (rand() > 0.5 ? 1 : -1);
      const phase = rand() * Math.PI * 2;
      for (let b = 0; b < perFlock; b++) {
        const i = f * perFlock + b;
        orbit.set([r, h, speed, phase + rand() * 0.06], i * 4);
        // A loose V behind the leader.
        const row = Math.ceil(b / 2);
        const sideSign = b % 2 ? 1 : -1;
        offset.set([sideSign * row * 2.2 + (rand() - 0.5), (rand() - 0.5) * 1.5, row * 1.8 + (rand() - 0.5)], i * 3);
      }
    }
    g.setAttribute("aOrbit", new THREE.InstancedBufferAttribute(orbit, 4));
    g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offset, 3));
    g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } },
      vertexShader: /* glsl */ `
        attribute float aWing;
        attribute vec4 aOrbit;
        attribute vec3 aOffset;
        uniform float uTime;
        varying float vTip;
        void main() {
          float ang = aOrbit.w + uTime * aOrbit.z;
          vec3 c = vec3(cos(ang) * aOrbit.x, aOrbit.y + sin(uTime * 0.3 + aOrbit.w) * 4.0, sin(ang) * aOrbit.x);
          vec3 fwd = normalize(vec3(-sin(ang), 0.0, cos(ang)) * sign(aOrbit.z));
          vec3 side = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
          float beat = sin(uTime * 5.0 + aOrbit.w * 23.0 + aOffset.x);
          float glide = smoothstep(-0.2, 0.6, sin(uTime * 0.7 + aOrbit.w * 5.0 + aOffset.z));
          vec3 p = position * 1.6;
          p.y += aWing * beat * 0.7 * glide;
          vec3 world = c + side * aOffset.x + vec3(0.0, aOffset.y, 0.0) - fwd * aOffset.z + side * p.x + vec3(0.0, p.y, 0.0) - fwd * p.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
          vTip = aWing;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vTip;
        void main() {
          gl_FragColor = vec4(uColor * (1.0 - vTip * 0.45), 0.9);
          #include <colorspace_fragment>
        }`,
    });
    return { geometry: g, material: mat };
  }, [flocks, perFlock, height, radius, color, seed0]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ clock }) => {
    if (!reduce) material.uniforms.uTime.value = clock.elapsedTime;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}

/**
 * A sea of cloud far below: a wide layer of soft, slowly drifting cloud
 * (layered noise), bright where it billows up toward the light and violet in
 * its hollows, fading into the haze at the horizon. One draw call.
 */
export function CloudSea({ level = -8, size = 1400, lit = "#f4f8ff", shade = "#8d92c8", glow = "#ffd9b0", sunDir = PEAK_SUN }: { level?: number; size?: number; lit?: string; shade?: string; glow?: string; sunDir?: [number, number, number] }) {
  const reduce = useWorld((s) => s.reducedMotion);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { uTime: { value: 0 }, uLit: { value: new THREE.Color(lit) }, uShade: { value: new THREE.Color(shade) }, uGlow: { value: new THREE.Color(glow) }, uSun: { value: new THREE.Vector3(...sunDir).normalize() } },
      ]),
      vertexShader: /* glsl */ `
        varying vec2 vXZ;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vXZ = position.xz;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uLit, uShade, uGlow, uSun;
        varying vec2 vXZ;
        #include <common>
        #include <fog_pars_fragment>
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.55;
          for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
          return v;
        }
        void main() {
          vec2 p = vXZ * 0.018 + vec2(uTime * 0.006, uTime * 0.004);
          float d = fbm(p);
          // Billows: the height of the cloud here, and a little toward the sun (for light and shade).
          float toward = fbm(p + uSun.xz * 0.06);
          float light = clamp(0.5 + (d - toward) * 4.0 + d * 0.6, 0.0, 1.0);
          vec3 col = mix(uShade, uLit, smoothstep(0.2, 0.85, light));
          col += uGlow * pow(light, 3.0) * 0.18;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    return { geometry: g, material: m };
  }, [size, lit, shade, glow, sunDir]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ clock }) => {
    if (!reduce) material.uniforms.uTime.value = clock.elapsedTime;
  });
  return <mesh geometry={geometry} material={material} position={[0, level, 0]} />;
}

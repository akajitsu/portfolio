"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useWorld } from "@/explore/store/world";
import { SURFACE_ORIGIN, addCollider, heightAt, type Collider } from "@/explore/planets/core/runtime";
import { NOISE_GLSL, useFieldTexture, type Field } from "@/explore/planets/core/ground";
import { Foliage, plantSolids, type Plant } from "@/explore/planets/core/foliage";

// ─── A planet's sky, light and air ───────────────────────────────────────────
// Golden-hour worlds after the reference's mood (warm low sun, soft haze,
// glowing motes, wide horizons), in the universe's own palette. The planet
// borrows the universe's three lights and its fog and re-tints them (the
// number of lights never changes, so no shader has to recompile), and puts
// them back exactly as they were when you leave.

export type Atmosphere = {
  /** Sky gradient: zenith, horizon and below the horizon. */
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  /** Direction toward the sun (it's low: golden hour). */
  sunDir: [number, number, number];
  sunColor: string;
  fog: string;
  fogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  key: string;
  keyIntensity: number;
  fill: string;
  fillIntensity: number;
};

export function PlanetStage({ atmosphere: a }: { atmosphere: Atmosphere }) {
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const hemi = scene.getObjectByName("env-hemi") as THREE.HemisphereLight | undefined;
    const key = scene.getObjectByName("env-key") as THREE.DirectionalLight | undefined;
    const fill = scene.getObjectByName("env-fill") as THREE.DirectionalLight | undefined;
    const fog = scene.fog as THREE.FogExp2 | null;
    const bg = scene.background instanceof THREE.Color ? scene.background : null;
    const saved = {
      hemi: hemi && { color: hemi.color.clone(), ground: hemi.groundColor.clone(), intensity: hemi.intensity },
      key: key && { color: key.color.clone(), intensity: key.intensity, position: key.position.clone() },
      fill: fill && { color: fill.color.clone(), intensity: fill.intensity, position: fill.position.clone() },
      fog: fog && { color: fog.color.clone(), density: fog.density },
      bg: bg?.clone(),
    };
    if (hemi) {
      hemi.color.set(a.hemiSky);
      hemi.groundColor.set(a.hemiGround);
      hemi.intensity = a.hemiIntensity;
    }
    if (key) {
      key.color.set(a.key);
      key.intensity = a.keyIntensity;
      key.position.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).multiplyScalar(100);
    }
    if (fill) {
      fill.color.set(a.fill);
      fill.intensity = a.fillIntensity;
      fill.position.set(-a.sunDir[0], 0.6, -a.sunDir[2]).multiplyScalar(100);
    }
    if (fog) {
      fog.color.set(a.fog);
      fog.density = a.fogDensity;
    }
    bg?.set(a.fog);
    return () => {
      if (hemi && saved.hemi) {
        hemi.color.copy(saved.hemi.color);
        hemi.groundColor.copy(saved.hemi.ground);
        hemi.intensity = saved.hemi.intensity;
      }
      if (key && saved.key) {
        key.color.copy(saved.key.color);
        key.intensity = saved.key.intensity;
        key.position.copy(saved.key.position);
      }
      if (fill && saved.fill) {
        fill.color.copy(saved.fill.color);
        fill.intensity = saved.fill.intensity;
        fill.position.copy(saved.fill.position);
      }
      if (fog && saved.fog) {
        fog.color.copy(saved.fog.color);
        fog.density = saved.fog.density;
      }
      if (bg && saved.bg) bg.copy(saved.bg);
    };
  }, [scene, a]);

  return <SkyDome atmosphere={a} />;
}

/** A gradient sky with a low, glowing sun. Drawn behind everything, untouched by fog. */
function SkyDome({ atmosphere: a }: { atmosphere: Atmosphere }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new THREE.Color(a.skyTop) },
          uHorizon: { value: new THREE.Color(a.skyHorizon) },
          uBottom: { value: new THREE.Color(a.skyBottom) },
          uSun: { value: new THREE.Color(a.sunColor) },
          uSunDir: { value: new THREE.Vector3(...a.sunDir).normalize() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop, uHorizon, uBottom, uSun, uSunDir;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = d.y;
            vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, h));
            col = mix(col, uBottom, smoothstep(0.0, -0.25, h));
            // A warm band of haze along the horizon.
            col += uSun * 0.18 * exp(-abs(h) * 9.0);
            float s = max(dot(d, uSunDir), 0.0);
            col += uSun * (pow(s, 6.0) * 0.35 + pow(s, 64.0) * 0.6);
            col = mix(col, vec3(1.0, 0.97, 0.88), smoothstep(0.9985, 0.9993, s));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [a],
  );
  const geometry = useMemo(() => new THREE.SphereGeometry(900, 32, 16), []);
  useEffect(
    () => () => {
      material.dispose();
      geometry.dispose();
    },
    [material, geometry],
  );
  // Centred on the camera, so the horizon is always the horizon.
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => mesh.current?.position.copy(camera.position).sub(mesh.current.parent!.getWorldPosition(v)));
  return <mesh ref={mesh} geometry={geometry} material={material} renderOrder={-10} frustumCulled={false} />;
}
const v = new THREE.Vector3();

/**
 * Pollen and dust drifting in the warm air, catching the light: tiny specks
 * around wherever you are (they travel with the camera), rising slowly and
 * swaying, twinkling now and then. Sized in the world (a few millimetres),
 * never more than a few pixels, kept out of the camera's face, and blended
 * softly — never brighter than the light they're in, so they can't bloom
 * into glare when you look toward the sun. One draw call.
 */
export function Motes({ count = 260, area = 90, height = 22, color = "#ffd9a0", size = 7 }: { count?: number; area?: number; height?: number; color?: string; size?: number }) {
  const reduce = useWorld((s) => s.reducedMotion);
  const R = Math.min(area, 32);
  const top = Math.min(height, 16);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let s = 3;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 2 * R;
      pos[i * 3 + 1] = rand() * top;
      pos[i * 3 + 2] = (rand() - 0.5) * 2 * R;
      seed[i] = rand();
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(color) },
        uHeight: { value: top },
        uRange: { value: R },
        uWorldSize: { value: 0.0042 * size },
        uScale: { value: 800 },
        uMaxPx: { value: 7 },
        uCam: { value: new THREE.Vector3() },
      },
      vertexShader: /* glsl */ `
        uniform float uTime, uHeight, uRange, uWorldSize, uScale, uMaxPx;
        uniform vec3 uCam;
        attribute float aSeed;
        varying float vAlpha;
        varying float vCore;
        void main() {
          vec3 p = position;
          // Round the camera: each mote wraps within a box that travels with it.
          p.xz = uCam.xz + mod(p.xz - uCam.xz + uRange, 2.0 * uRange) - uRange;
          p.y = mod(p.y + uTime * (0.12 + aSeed * 0.22), uHeight) + 0.3;
          p.x += sin(uTime * 0.4 + aSeed * 30.0) * 0.5;
          p.z += cos(uTime * 0.33 + aSeed * 21.0) * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          float px = uWorldSize * (0.6 + aSeed * 0.8) * uScale / max(dist, 0.1);
          gl_PointSize = clamp(px, 1.5, uMaxPx);
          float twinkle = 0.55 + 0.45 * sin(uTime * (1.1 + aSeed) + aSeed * 40.0);
          // Fainter when smaller than a pixel or two, gone right at the lens and far off.
          vAlpha = twinkle * smoothstep(1.8, 4.5, dist) * smoothstep(uRange, uRange * 0.6, length(p.xz - uCam.xz))
            * smoothstep(0.0, 1.5, p.y) * smoothstep(uHeight + 0.3, uHeight - 2.0, p.y) * clamp(px / 1.5, 0.35, 1.0);
          vCore = clamp(px / uMaxPx, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        varying float vCore;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.12, d) * vAlpha * 0.8;
          if (a < 0.01) discard;
          vec3 col = mix(uColor, vec3(1.0, 0.97, 0.9), smoothstep(0.22, 0.0, d) * 0.6) * 0.96;
          gl_FragColor = vec4(col, a);
        }`,
    });
    return { geometry: g, material: m };
  }, [count, R, top, color, size]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ camera, size: view, viewport }, delta) => {
    const u = material.uniforms;
    u.uScale.value = (view.height * viewport.dpr) / 2 / Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2));
    u.uMaxPx.value = 6 * viewport.dpr;
    u.uCam.value.copy(camera.position).sub(SURFACE_ORIGIN);
    if (!reduce) u.uTime.value += Math.min(delta, 0.1);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/**
 * Still water that mirrors the sky: deep colour looking down, the sky's
 * colour toward the horizon (a Fresnel blend), and a glint toward the sun,
 * rippling gently. With the ground's field it knows its depth: clear,
 * turquoise shallows over the sand, and white foam washing at the shore.
 * One flat plane: cheap on every device.
 */
export function Water({
  level = 0,
  size = 600,
  deep = "#16324a",
  shallow = "#3d6f86",
  foam = "#fffaf0",
  atmosphere: a,
  field,
}: {
  level?: number;
  size?: number;
  deep?: string;
  shallow?: string;
  foam?: string;
  atmosphere: Atmosphere;
  field?: Field;
}) {
  const fieldTex = useFieldTexture(field ?? NO_FIELD, field ? 384 : 2);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        fog: true,
        uniforms: {
          ...THREE.UniformsLib.fog,
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color(deep) },
          uShallow: { value: new THREE.Color(shallow) },
          uFoam: { value: new THREE.Color(foam) },
          uSky: { value: new THREE.Color(a.skyHorizon) },
          uSun: { value: new THREE.Color(a.sunColor) },
          uSunDir: { value: new THREE.Vector3(...a.sunDir).normalize() },
          uField: { value: null as THREE.Texture | null },
          uFieldOn: { value: field ? 1 : 0 },
          uSize: { value: field?.size ?? 1 },
          uLevel: { value: level },
        },
        vertexShader: /* glsl */ `
          #include <fog_pars_vertex>
          varying vec3 vWorld;
          varying vec2 vPlanet;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            vPlanet = position.xz;
            vec4 mvPosition = viewMatrix * w;
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <fog_pars_fragment>
          ${NOISE_GLSL}
          uniform float uTime, uFieldOn, uSize, uLevel;
          uniform vec3 uDeep, uShallow, uFoam, uSky, uSun, uSunDir;
          uniform sampler2D uField;
          varying vec3 vWorld;
          varying vec2 vPlanet;
          void main() {
            vec3 toCam = cameraPosition - vWorld;
            vec3 view = normalize(toCam);
            // Ripples, calming with distance and at a glancing view (where the
            // smallest tilt would flip the reflection between deep water and sky,
            // smearing the far sea into dark streaks).
            float calm = (1.0 - smoothstep(12.0, 70.0, length(toCam))) * smoothstep(0.03, 0.3, view.y);
            vec2 p = vWorld.xz * 0.35;
            vec2 q = vWorld.xz * 1.3;
            vec3 n = normalize(vec3(
              (sin(p.x * 1.7 + uTime * 0.9) * 0.05 + sin(p.y * 2.3 - uTime * 0.7) * 0.04 + (gNoise(q + uTime * 0.4) - 0.5) * 0.08) * calm,
              1.0,
              (cos(p.y * 1.9 + uTime * 0.8) * 0.05 + cos(p.x * 2.1 + uTime * 0.6) * 0.04 + (gNoise(q.yx - uTime * 0.35) - 0.5) * 0.08) * calm));
            float depth = mix(12.0, uLevel - texture2D(uField, vPlanet / uSize + 0.5).r, uFieldOn);
            float fres = pow(1.0 - max(dot(view, n), 0.0), 4.0);
            // Turquoise over the shallows, deepening offshore; the sky only at a glance.
            vec3 col = mix(uShallow * 1.1, uDeep, smoothstep(0.1, 3.0, depth));
            col = mix(col, uSky, clamp(fres * 0.7, 0.0, 0.7) * smoothstep(0.0, 1.2, depth));
            // Soft lighter streaks where the wind ruffles the surface.
            col *= 0.94 + 0.12 * gNoise(vWorld.xz * vec2(0.08, 0.3) + uTime * 0.05) * calm;
            vec3 r = reflect(-view, n);
            float glint = pow(max(dot(r, uSunDir), 0.0), 180.0);
            col += uSun * (glint * 1.6 + pow(max(dot(r, uSunDir), 0.0), 12.0) * 0.18);
            // Foam: a ragged white edge at the shore, and bands washing in and out.
            float wob = gNoise(vPlanet * 0.8 + vec2(uTime * 0.12, -uTime * 0.09)) * 0.7 + gNoise(vPlanet * 3.1 - uTime * 0.2) * 0.3;
            float edge = smoothstep(0.16 + wob * 0.16, 0.02, depth);
            float wash = sin(depth * 11.0 - uTime * 1.4 + wob * 5.0) * 0.5 + 0.5;
            float bands = smoothstep(0.62, 0.9, wash) * smoothstep(0.85, 0.18, depth) * step(0.45, wob);
            float froth = clamp(max(edge, bands * 0.8), 0.0, 1.0) * uFieldOn;
            col = mix(col, uFoam * 0.93, froth);
            float alpha = mix(mix(0.5, 0.92, smoothstep(0.0, 1.4, depth)), 0.97, froth);
            gl_FragColor = vec4(col, alpha);
            #include <fog_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [deep, shallow, foam, a, field, level],
  );
  material.uniforms.uField.value = fieldTex;
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, 1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [size]);
  useEffect(
    () => () => {
      material.dispose();
      geometry.dispose();
    },
    [material, geometry],
  );
  const reduce = useWorld((s) => s.reducedMotion);
  useFrame((_, delta) => {
    if (!reduce) material.uniforms.uTime.value += Math.min(delta, 0.1);
  });
  return <mesh geometry={geometry} material={material} position={[0, level, 0]} renderOrder={1} />;
}

/** Paved ground: paths (straight segments, this half-width) laid in flagstones, and a round plaza tiled in rings. */
export type Paving = { segments: [number, number, number, number][]; half: number; plaza?: { x: number; z: number; r: number } };

const PAVING_GLSL = (segments: Paving["segments"]) => /* glsl */ `
  #define PAVING
  const int SEGN = ${segments.length};
  const vec4 SEGS[${segments.length}] = vec4[${segments.length}](${segments.map((s) => `vec4(${s.map((v) => v.toFixed(3)).join(", ")})`).join(", ")});
  uniform float uPathHalf;
  uniform vec3 uPlaza;
  uniform vec3 uStoneA, uStoneB, uStoneAccent, uMortar, uDirt, uKerb;
  float pathDist(vec2 p) {
    float d = 1e5;
    for (int i = 0; i < SEGN; i++) {
      vec2 a = SEGS[i].xy;
      vec2 ab = SEGS[i].zw - a;
      float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
      d = min(d, length(p - a - ab * t));
    }
    return d;
  }
  // Irregular stones (Voronoi cells): distance to the cell's edge, the cell's centre and a random value.
  vec3 stones(vec2 x, out vec2 centre) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    vec2 mg = vec2(0.0);
    vec2 mr = vec2(0.0);
    float md = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 r = g + 0.15 + 0.7 * gHash2(n + g) - f;
        float d = dot(r, r);
        if (d < md) { md = d; mr = r; mg = g; }
      }
    }
    float ed = 8.0;
    for (int j = -2; j <= 2; j++) {
      for (int i = -2; i <= 2; i++) {
        vec2 g = mg + vec2(float(i), float(j));
        vec2 r = g + 0.15 + 0.7 * gHash2(n + g) - f;
        if (dot(mr - r, mr - r) > 0.00001) ed = min(ed, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
    centre = n + mg + 0.15 + 0.7 * gHash2(n + mg);
    return vec3(ed, sqrt(md), gHash(n + mg + 0.37));
  }
  // A stone's face: its own shade, a fine grain, darker toward its worn edges.
  vec3 stoneFace(float h, vec2 p, float edge) {
    vec3 c = mix(uStoneA, uStoneB, h);
    c *= 0.86 + 0.2 * gNoise(p * 7.0) + 0.06 * gNoise(p * 23.0);
    return c * mix(0.7, 1.0, smoothstep(0.015, 0.12, edge));
  }
  vec3 plazaTiles(vec3 col, vec2 p) {
    vec2 q = p - uPlaza.xy;
    float rr = length(q);
    float R = uPlaza.z;
    float ringW = 0.9;
    float ring = floor(rr / ringW);
    float fr = fract(rr / ringW);
    float circ = 6.2831853 * (ring + 0.5) * ringW;
    float n = max(6.0, floor(circ / 1.1));
    float a = (atan(q.y, q.x) / 6.2831853 + 0.5) * n + ring * 0.37;
    float fa = fract(a);
    float g = min(min(fr, 1.0 - fr) * ringW, min(fa, 1.0 - fa) * circ / n);
    float h = gHash(vec2(ring * 1.7, mod(floor(a), n)));
    vec3 stone = stoneFace(h, q, g);
    // Every fourth ring in warmer stone.
    stone = mix(stone, stone * uStoneAccent, step(2.5, mod(ring, 4.0)) * step(mod(ring, 4.0), 3.5));
    vec3 t = mix(uMortar, stone, smoothstep(0.025, 0.045, g));
    // The kerb round the edge, then the ground.
    float kerb = smoothstep(R - 0.62, R - 0.56, rr);
    t = mix(t, uKerb * (0.88 + 0.16 * gNoise(q * 6.0)) * mix(0.75, 1.0, smoothstep(R - 0.05, R - 0.25, rr)), kerb);
    return mix(t, col, smoothstep(R - 0.03, R + 0.05, rr));
  }
  vec3 pave(vec3 col, vec2 p) {
    if (length(p - uPlaza.xy) < uPlaza.z + 0.1) return plazaTiles(col, p);
    float d = pathDist(p);
    if (d > uPathHalf + 1.3) return col;
    // Worn soil either side, ragged where the grass meets it.
    float ragged = gNoise(p * 1.4) * 0.7 + gNoise(p * 5.0) * 0.25;
    vec3 soil = uDirt * (0.85 + 0.25 * gNoise(p * 3.0) + 0.1 * gNoise(p * 17.0));
    col = mix(col, soil, smoothstep(uPathHalf + 0.9 + ragged * 0.5, uPathHalf + 0.15, d));
    // Flagstones, some missing near the edges.
    vec2 c = vec2(0.0);
    vec3 v = stones(p / 0.72, c);
    float cd = pathDist(c * 0.72);
    float present = step(cd, uPathHalf - 0.1 + (v.z - 0.5) * 0.7) * step(0.06, fract(v.z * 7.13));
    vec3 stone = stoneFace(v.z, p, v.x * 0.72);
    vec3 paved = mix(uMortar, stone, smoothstep(0.03, 0.055, v.x));
    return mix(col, paved, present);
  }
`;

/**
 * The ground, shaped by the planet's height field and coloured by height and
 * slope (shore, grass, rock). With its field, the soil under the grass takes
 * the grass's own deep colour, patchy across the land; with paving, paths are
 * laid in irregular flagstones and the plaza tiled in rings; with a shade
 * map, trees cast soft shadows.
 */
export function Terrain({
  size = 320,
  segments = 160,
  colors = { shore: "#d8b98a", low: "#8fae6a", high: "#c7a77a", rock: "#8a7a6a" },
  waterLevel = 0,
  tint,
  field,
  floor = "#4f6a2c",
  lawn = "#7d9440",
  patch = 38,
  paving,
  stone = { a: "#d9c6a2", b: "#bfa98a", accent: "#f2c58a", mortar: "#6e5a48", dirt: "#b08a5e", kerb: "#a8927a" },
  shade,
}: {
  size?: number;
  segments?: number;
  colors?: { shore: string; low: string; high: string; rock: string };
  waterLevel?: number;
  /** Extra colour at a point, blended over the ground: [colour, amount] or null. */
  tint?: (x: number, z: number) => [THREE.Color, number] | null;
  /** Where grass grows (the soil under it is darker). */
  field?: Field;
  /** The soil's colour under the grass (up close, among the blades). */
  floor?: string;
  /** The meadow's colour seen from afar (where the blades aren't drawn), and short lawn. */
  lawn?: string;
  /** How far round the camera grass blades are drawn (the meadow's patch). */
  patch?: number;
  paving?: Paving;
  stone?: { a: string; b: string; accent: string; mortar: string; dirt: string; kerb: string };
  /** Soft shadows on the ground (see bakeShade). */
  shade?: THREE.Texture | null;
}) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, segments, segments);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const c = { shore: new THREE.Color(colors.shore), low: new THREE.Color(colors.low), high: new THREE.Color(colors.high), rock: new THREE.Color(colors.rock) };
    const out = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = heightAt(x, z);
      pos.setY(i, y);
      const slope = Math.min(1, Math.hypot(heightAt(x + 0.8, z) - y, heightAt(x, z + 0.8) - y) * 1.6);
      out.copy(c.low).lerp(c.high, THREE.MathUtils.smoothstep(y, 2, 9));
      out.lerp(c.shore, 1 - THREE.MathUtils.smoothstep(y, waterLevel + 0.1, waterLevel + 0.9));
      out.lerp(c.rock, THREE.MathUtils.smoothstep(slope, 0.45, 0.85));
      const t = tint?.(x, z);
      if (t) out.lerp(t[0], t[1]);
      col[i * 3] = out.r;
      col[i * 3 + 1] = out.g;
      col[i * 3 + 2] = out.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [size, segments, colors, waterLevel, tint]);
  const fieldTex = useFieldTexture(field ?? NO_FIELD, field ? 384 : 2);
  const { material, uniforms } = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const lin = (hex: string) => new THREE.Color(hex);
    const u = {
      uField: { value: null as THREE.Texture | null },
      uShade: { value: null as THREE.Texture | null },
      uShadeOn: { value: 0 },
      uFieldOn: { value: field ? 1 : 0 },
      uSize: { value: field?.size ?? size },
      uLevel: { value: waterLevel },
      uFloor: { value: lin(floor) },
      uLawn: { value: lin(lawn) },
      uPatch: { value: patch },
      uCamP: { value: new THREE.Vector3() },
      uPathHalf: { value: paving?.half ?? 1 },
      uPlaza: { value: new THREE.Vector3(paving?.plaza?.x ?? 1e5, paving?.plaza?.z ?? 1e5, paving?.plaza?.r ?? 0) },
      uStoneA: { value: lin(stone.a) },
      uStoneB: { value: lin(stone.b) },
      // The accent rings: the accent colour relative to the main stone (a tint).
      uStoneAccent: { value: new THREE.Vector3(lin(stone.accent).r / Math.max(0.01, lin(stone.a).r), lin(stone.accent).g / Math.max(0.01, lin(stone.a).g), lin(stone.accent).b / Math.max(0.01, lin(stone.a).b)) },
      uMortar: { value: lin(stone.mortar) },
      uDirt: { value: lin(stone.dirt) },
      uKerb: { value: lin(stone.kerb) },
    };
    const paved = paving && paving.segments.length > 0 ? PAVING_GLSL(paving.segments) : "";
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPlanet;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlanet = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `#include <common>
          varying vec3 vPlanet;
          uniform sampler2D uField, uShade;
          uniform float uShadeOn, uFieldOn, uSize, uLevel;
          uniform vec3 uFloor, uLawn, uCamP;
          uniform float uPatch;
          ${NOISE_GLSL}
          ${paved}
          vec3 groundColour(vec3 base, vec3 P) {
            vec2 p = P.xz;
            vec2 uv = p / uSize + 0.5;
            float big = gFbm(p * 0.03);
            float mid = gNoise(p * 0.45);
            float fine = gNoise(p * 4.0) * 0.6 + gNoise(p * 13.0) * 0.4;
            vec3 col = base;
            // Under the grass, its own deep colour (the gaps between blades read as depth, not bare ground);
            // further off, where blades aren't drawn, the meadow's colour as a whole, with a fine grassy grain.
            float dens = texture2D(uField, uv).g * uFieldOn;
            float far = smoothstep(uPatch * 0.3, uPatch * 0.48, length(p - uCamP.xz));
            float grain = gNoise(p * vec2(19.0, 23.0)) * 0.6 + gNoise(p * 7.0 + 3.1) * 0.4;
            vec3 meadow = mix(uFloor * (0.8 + 0.35 * big), uLawn * (0.82 + 0.3 * big) * (0.84 + 0.3 * grain), far);
            col = mix(col * (0.86 + 0.26 * grain), meadow, smoothstep(0.05, 0.55, dens));
            // Patches across the land: drier and golden here, deeper there.
            col *= 0.88 + 0.22 * mid;
            col = mix(col, col * vec3(1.2, 1.04, 0.66), smoothstep(0.52, 0.78, big) * 0.7);
            col *= 0.93 + 0.12 * fine;
            // Wet sand at the waterline.
            col *= mix(0.72, 1.0, smoothstep(uLevel + 0.02, uLevel + 0.45, P.y));
            #ifdef PAVING
            col = pave(col, p);
            #endif
            float sh = texture2D(uShade, uv).r * uShadeOn;
            return col * mix(vec3(1.0), vec3(0.56, 0.54, 0.7), sh);
          }`,
        )
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = groundColour(diffuseColor.rgb, vPlanet);");
    };
    m.customProgramCacheKey = () => `terrain:${paving?.segments.length ?? 0}:${paving?.segments.flat().join(",") ?? ""}`;
    return { material: m, uniforms: u };
  }, [field, floor, lawn, patch, paving, stone, size, waterLevel]);
  uniforms.uField.value = fieldTex;
  uniforms.uShade.value = shade ?? null;
  uniforms.uShadeOn.value = shade ? 1 : 0;
  useFrame(({ camera }) => uniforms.uCamP.value.copy(camera.position).sub(SURFACE_ORIGIN));
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} />;
}
/** A stand-in when there's no field: flat, no grass. */
const NO_FIELD: Field = { height: () => 0, density: () => 0, size: 1 };

/**
 * A floating island far off: a grassy dome over a rounded, craggy rock in
 * layered strata, drifting slowly; with the atmosphere given, a few small
 * trees grow on top.
 */
export function FloatingIsland({
  position,
  scale = 1,
  top = "#9cbf72",
  rock = "#a08470",
  speed = 0.2,
  phase = 0,
  atmosphere,
  palette,
  trees = 3,
}: {
  position: [number, number, number];
  scale?: number;
  top?: string;
  rock?: string;
  speed?: number;
  phase?: number;
  atmosphere?: Atmosphere;
  palette?: string[];
  trees?: number;
}) {
  const group = useRef<THREE.Group>(null);
  const assets = useMemo(() => {
    const wobble = (x: number, z: number) => 1 + Math.sin(x * 0.9 + z * 0.4 + phase) * 0.06 + Math.cos(z * 1.1 - x * 0.5) * 0.05;
    // The grassy top: a low dome with a soft lip.
    const cap = new THREE.SphereGeometry(6, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    {
      const p = cap.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const n = wobble(x, z);
        p.setXYZ(i, x * n, p.getY(i) * 0.16 - 0.05, z * n);
      }
      cap.computeVertexNormals();
    }
    // A rounded, craggy rock hanging under the grass, in strata.
    const base = new THREE.IcosahedronGeometry(5.7, 5);
    const p = base.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const rockC = new THREE.Color(rock);
    const dark = rockC.clone().multiplyScalar(0.72);
    const light = rockC.clone().lerp(new THREE.Color("#f0d2b0"), 0.25);
    const soil = new THREE.Color("#6b4a32");
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      let y = p.getY(i);
      const z = p.getZ(i);
      const n = wobble(x, z) + Math.sin(y * 1.7 + x * 0.6) * 0.04;
      y = y > 0 ? y * 0.12 : y * (1.3 + Math.sin(x * 0.7 + phase) * 0.18 + Math.cos(z * 0.6) * 0.12);
      // Taper toward a craggy point below.
      const taper = y < 0 ? 1 - Math.min(0.55, (-y / 9) * 0.6) : 1;
      p.setXYZ(i, x * n * taper, y, z * n * taper);
      const band = Math.sin(y * 2.2 + Math.sin(x * 0.5) * 0.8) * 0.5 + 0.5;
      c.copy(dark).lerp(light, band * 0.7 + (Math.sin(x * 3.1 + z * 2.3) * 0.5 + 0.5) * 0.15);
      c.lerp(soil, THREE.MathUtils.smoothstep(y, -1.2, 0.2) * 0.85);
      col.set([c.r, c.g, c.b], i * 3);
    }
    base.setAttribute("color", new THREE.BufferAttribute(col, 3));
    base.computeVertexNormals();
    base.translate(0, -0.6, 0);
    return {
      cap,
      base,
      topMat: new THREE.MeshStandardMaterial({ color: top, roughness: 0.95 }),
      rockMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    };
  }, [top, rock, phase]);
  useEffect(
    () => () => {
      for (const v of Object.values(assets)) v.dispose();
    },
    [assets],
  );
  // A few trees on top (in the island's own coordinates).
  const plants = useMemo<Plant[]>(() => {
    let s = Math.round(phase * 1000) + 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: trees }, (_, i) => {
      const a = rand() * Math.PI * 2;
      const r = 1 + rand() * 3;
      const crown = 0.9 + rand() * 0.8;
      return { kind: i === 0 || rand() < 0.6 ? ("tree" as const) : ("bush" as const), x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.85 - (r / 6) ** 2 * 0.9, height: crown * 2.4, crown, color: Math.floor(rand() * 6), seed: i + 1 + Math.round(phase * 10) };
    });
  }, [phase, trees]);
  const leafy = !!(atmosphere && palette && trees > 0);
  // Solid, for the explorer on the wing: the rock in layers (as wide as it is at
  // each layer's top), the grassy dome stepping up to its crown, and the trees.
  // Each keeps its height on the island (yy0, yy1), moving with it as it drifts.
  const solids = useMemo(() => {
    const [px, py, pz] = position;
    const s = scale;
    const rock: Collider[] = (
      [
        [6.5, -1.5, 0.3],
        [4.6, -1.5, 0.62],
        [2.6, -1.5, 0.88],
        [6.3, -4, -1.5],
        [5.75, -6.5, -4],
        [4.5, -8, -6.5],
        [3.05, -9.2, -8],
      ] as const
    ).map(([r, y0, y1]) => ({ kind: "circle", x: 0, z: 0, r, y0, y1 }));
    return [...rock, ...(leafy ? plants.flatMap(plantSolids) : [])].map((c) => {
      const yy0 = (c.y0 ?? -1.5) * s;
      const yy1 = (c.y1 ?? 0) * s;
      const at = { x: px + c.x * s, z: pz + c.z * s, y0: py + yy0, y1: py + yy1 };
      const solid: Collider = c.kind === "box" ? { ...c, ...at, w: c.w * s, d: c.d * s } : c.kind === "ring" ? { ...c, ...at, r: c.r * s, w: c.w * s } : { ...c, ...at, r: c.r * s };
      return { solid, yy0, yy1 };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position[0], position[1], position[2], scale, plants, leafy]);
  useEffect(() => {
    const off = solids.map((it) => addCollider(it.solid));
    return () => off.forEach((f) => f());
  }, [solids]);
  const reduce = useWorld((s) => s.reducedMotion);
  useFrame(({ clock }) => {
    if (!group.current) return;
    if (!reduce) group.current.position.y = position[1] + Math.sin(clock.elapsedTime * speed + phase) * 0.8;
    const y = group.current.position.y;
    for (const it of solids) {
      it.solid.y0 = y + it.yy0;
      it.solid.y1 = y + it.yy1;
    }
  });
  return (
    <group ref={group} position={position} scale={scale}>
      <mesh geometry={assets.cap} material={assets.topMat} />
      <mesh geometry={assets.base} material={assets.rockMat} />
      {leafy && atmosphere && palette && <Foliage plants={plants} palette={palette} atmosphere={atmosphere} wind={0.6} />}
    </group>
  );
}

/** Soft clouds low on the horizon (camera-facing, never touching anything). */
export function CloudBank({ count = 14, radius = 380, height = 40, color = "#ffd8bd" }: { count?: number; radius?: number; height?: number; color?: string }) {
  const { texture, items } = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    for (let i = 0; i < 7; i++) {
      const x = 30 + i * 11 + Math.sin(i * 2.1) * 8;
      const y = 64 + Math.cos(i * 1.7) * 10;
      const r = 22 + (i % 3) * 8;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const items = Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + Math.sin(i * 3.3) * 0.2;
      return { x: Math.cos(a) * radius, z: Math.sin(a) * radius, y: height + Math.sin(i * 1.9) * 12, s: 90 + (i % 4) * 30 };
    });
    return { texture: t, items };
  }, [count, radius, height]);
  const material = useMemo(() => new THREE.SpriteMaterial({ map: texture, color, transparent: true, depthWrite: false, fog: false, opacity: 0.85 }), [texture, color]);
  useEffect(
    () => () => {
      texture.dispose();
      material.dispose();
    },
    [texture, material],
  );
  return (
    <>
      {items.map((it, i) => (
        <sprite key={i} material={material} position={[it.x, it.y, it.z]} scale={[it.s, it.s * 0.45, 1]} />
      ))}
    </>
  );
}

"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Atmosphere } from "@/explore/planets/core/PlanetStage";
import { SURFACE_ORIGIN, addCollider, explorer, type Collider } from "@/explore/planets/core/runtime";
import { useWorld } from "@/explore/store/world";

// ─── Trees and bushes ────────────────────────────────────────────────────────
// Soft, round, stylised foliage: each crown is a few clusters of leaf cards
// (small sprays of leaves, always turned to the camera), lit as if the crown
// were one soft ball (the sun wrapping round it, sky above, a warm bounce
// below, darker deep inside), with the low sun glowing through the edges when
// you look toward it. Every leaf card of every plant is one draw call; every
// trunk another. Leaves thin out near the camera, and between the camera and
// the explorer, so a tree never hides you.

export type Plant = {
  kind: "tree" | "bush";
  x: number;
  z: number;
  /** Ground height where it stands. */
  y: number;
  /** Tree: overall height. Bush: unused (its crown sets its size). */
  height: number;
  /** The crown's radius. */
  crown: number;
  /** Which colour of the palette. */
  color: number;
  seed: number;
};

const QUALITY = { low: 0.5, medium: 0.75, high: 1 } as const;

/** Leaves on a card: a loose spray in a soft round, shaded leaf by leaf (r: shade, a: shape). */
function leafTexture() {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  let s = 17;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const leaf = (px: number, py: number, len: number, ang: number, shade: number) => {
    x.save();
    x.translate(px, py);
    x.rotate(ang);
    const g = Math.round(150 + shade * 105);
    x.fillStyle = `rgb(${g}, ${g}, ${g})`;
    x.beginPath();
    x.moveTo(0, -len / 2);
    x.quadraticCurveTo(len * 0.36, -len * 0.1, 0, len / 2);
    x.quadraticCurveTo(-len * 0.36, -len * 0.1, 0, -len / 2);
    x.fill();
    // The midrib, a touch darker.
    x.strokeStyle = `rgba(0, 0, 0, 0.16)`;
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(0, -len / 2 + 2);
    x.lineTo(0, len / 2 - 2);
    x.stroke();
    x.restore();
  };
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * S * 0.34;
    const px = S / 2 + Math.cos(a) * r;
    const py = S / 2 + Math.sin(a) * r;
    // Leaves point outward from the spray's middle, the outer ones lighter.
    leaf(px, py, 20 + rand() * 12, a + Math.PI / 2 + (rand() - 0.5) * 0.9, 0.35 + (r / (S * 0.34)) * 0.45 + rand() * 0.2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

type Built = {
  trunks: THREE.BufferGeometry;
  leaves: THREE.InstancedBufferGeometry;
  colliders: Collider[];
};

/** Joins indexed geometries that have position, normal and colour. */
function mergeIndexed(parts: THREE.BufferGeometry[]) {
  let verts = 0;
  let idx = 0;
  for (const p of parts) {
    verts += p.attributes.position.count;
    idx += p.index!.count;
  }
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const color = new Float32Array(verts * 3);
  const index = new Uint32Array(idx);
  let v = 0;
  let i = 0;
  for (const p of parts) {
    position.set(p.attributes.position.array as Float32Array, v * 3);
    normal.set(p.attributes.normal.array as Float32Array, v * 3);
    color.set(p.attributes.color.array as Float32Array, v * 3);
    const src = p.index!.array;
    for (let k = 0; k < src.length; k++) index[i + k] = src[k] + v;
    v += p.attributes.position.count;
    i += src.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

const BARK_DARK = new THREE.Color("#4a3123");
const BARK_LIGHT = new THREE.Color("#8a5f40");

/** A limb: a tapered, slightly bending cylinder from `from` toward `dir`, bark-coloured, darker at the foot. */
/**
 * What makes a plant solid: a tree's trunk and the heart of its crown (not to
 * be flown through, but high enough to walk under: low leaves just brush
 * past), or a bush. Leaves are soft: the camera may pass through them.
 */
export function plantSolids(p: Plant): Collider[] {
  if (p.kind !== "tree") return [{ kind: "circle", x: p.x, z: p.z, r: p.crown * 0.62, y1: p.y + p.crown * 0.9, soft: true }];
  const trunkH = p.height * 0.62;
  const crownY = p.y + p.height - p.crown * 0.95;
  return [
    { kind: "circle", x: p.x, z: p.z, r: 0.16 + p.crown * 0.05 + 0.25, y1: p.y + trunkH },
    { kind: "circle", x: p.x, z: p.z, r: p.crown * 0.78, y0: Math.max(crownY - p.crown * 0.55, p.y + 1.75), y1: crownY + p.crown * 0.66, soft: true },
  ];
}

function limb(from: THREE.Vector3, dir: THREE.Vector3, length: number, r0: number, r1: number, rand: () => number) {
  const g = new THREE.CylinderGeometry(r1, r0, length, 7, 5, false);
  g.translate(0, length / 2, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const bend = (rand() - 0.5) * 0.25;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / length;
    // A gentle bend, and a flared foot.
    pos.setX(i, pos.getX(i) * (1 + (1 - t) * (1 - t) * 0.35) + Math.sin(t * Math.PI) * bend);
    pos.setZ(i, pos.getZ(i) * (1 + (1 - t) * (1 - t) * 0.35));
    c.copy(BARK_DARK).lerp(BARK_LIGHT, 0.35 + t * 0.4 + Math.sin(i * 1.7) * 0.08);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.applyQuaternion(q);
  g.translate(from.x, from.y, from.z);
  g.computeVertexNormals();
  return g;
}

function build(plants: Plant[], palette: string[], quality: number): Built {
  const parts: THREE.BufferGeometry[] = [];
  const colliders: Collider[] = [];
  const cards: { c: THREE.Vector3; n: THREE.Vector3; size: number; rot: number; depth: number; phase: number; color: THREE.Color }[] = [];
  const cols = palette.map((p) => new THREE.Color(p));
  const crownC = new THREE.Vector3();
  const sub = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (const p of plants) {
    let s = p.seed * 9301 + 49297;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const base = cols[p.color % cols.length];
    const isTree = p.kind === "tree";
    if (isTree) {
      const trunkH = p.height * 0.62;
      const r0 = 0.16 + p.crown * 0.05;
      const lean = new THREE.Vector3((rand() - 0.5) * 0.12, 1, (rand() - 0.5) * 0.12).normalize();
      parts.push(limb(new THREE.Vector3(p.x, p.y - 0.2, p.z), lean, trunkH + 0.2, r0, r0 * 0.55, rand));
      // Two or three boughs reaching up into the crown.
      const boughs = 2 + Math.floor(rand() * 2);
      for (let b = 0; b < boughs; b++) {
        const a = rand() * Math.PI * 2;
        const at = new THREE.Vector3(p.x, p.y + trunkH * (0.55 + rand() * 0.3), p.z).addScaledVector(lean, 0.1);
        const d = new THREE.Vector3(Math.cos(a) * 0.8, 1, Math.sin(a) * 0.8);
        parts.push(limb(at, d, p.crown * (0.7 + rand() * 0.3), r0 * 0.45, r0 * 0.18, rand));
      }
      crownC.set(p.x, p.y + p.height - p.crown * 0.95, p.z).addScaledVector(lean, trunkH * 0.15);
    } else {
      crownC.set(p.x, p.y + p.crown * 0.5, p.z);
    }
    colliders.push(...plantSolids(p));
    // The crown: a main cluster and a few around it, flattened a little.
    const clusters: [THREE.Vector3, number][] = [[crownC.clone(), p.crown * (isTree ? 0.72 : 0.78)]];
    const extra = isTree ? 3 + Math.floor(rand() * 3) : 1 + Math.floor(rand() * 2);
    for (let k = 0; k < extra; k++) {
      dir.set(rand() - 0.5, (rand() - 0.3) * (isTree ? 0.9 : 0.35), rand() - 0.5).normalize();
      clusters.push([crownC.clone().addScaledVector(dir, p.crown * (isTree ? 0.52 : 0.55)), p.crown * (0.46 + rand() * 0.18)]);
    }
    const flat = isTree ? 0.86 : 0.62;
    for (const [cc, R] of clusters) {
      const n = Math.max(6, Math.round((isTree ? 34 : 20) * quality * (R / (p.crown * 0.7))));
      for (let k = 0; k < n; k++) {
        dir.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
        if (dir.lengthSq() > 1 || dir.lengthSq() < 1e-4) {
          k--;
          continue;
        }
        dir.normalize();
        const rr = R * (0.35 + 0.65 * Math.sqrt(rand()));
        sub.copy(cc).addScaledVector(dir, rr);
        sub.y = cc.y + (sub.y - cc.y) * flat;
        // Lit as one soft ball: the normal leans from the whole crown's middle.
        tmp.copy(sub).sub(crownC).normalize().multiplyScalar(0.65).addScaledVector(dir, 0.35);
        tmp.y += 0.12;
        tmp.normalize();
        const depth = Math.min(1, sub.distanceTo(crownC) / (p.crown * 1.1));
        const c = base.clone();
        const hsl = { h: 0, s: 0, l: 0 };
        c.getHSL(hsl);
        c.setHSL(hsl.h + (rand() - 0.5) * 0.035, Math.min(1, hsl.s * (0.9 + rand() * 0.2)), hsl.l * (0.88 + rand() * 0.24));
        cards.push({ c: sub.clone(), n: tmp.clone(), size: R * (0.72 + rand() * 0.38), rot: rand() * Math.PI * 2, depth, phase: p.seed * 1.7 + rand() * 0.6, color: c });
      }
    }
  }
  const trunks = parts.length ? mergeIndexed(parts) : new THREE.BufferGeometry();
  for (const g of parts) g.dispose();

  const leaves = new THREE.InstancedBufferGeometry();
  leaves.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  leaves.setIndex([0, 1, 2, 0, 2, 3]);
  const centre = new Float32Array(cards.length * 3);
  const normal = new Float32Array(cards.length * 3);
  const params = new Float32Array(cards.length * 4);
  const color = new Float32Array(cards.length * 3);
  cards.forEach((k, i) => {
    centre.set([k.c.x, k.c.y, k.c.z], i * 3);
    normal.set([k.n.x, k.n.y, k.n.z], i * 3);
    params.set([k.size, k.rot, k.depth, k.phase], i * 4);
    color.set([k.color.r, k.color.g, k.color.b], i * 3);
  });
  leaves.setAttribute("aCentre", new THREE.InstancedBufferAttribute(centre, 3));
  leaves.setAttribute("aNormal", new THREE.InstancedBufferAttribute(normal, 3));
  leaves.setAttribute("aParams", new THREE.InstancedBufferAttribute(params, 4));
  leaves.setAttribute("aColor", new THREE.InstancedBufferAttribute(color, 3));
  leaves.instanceCount = cards.length;
  return { trunks, leaves, colliders };
}

/**
 * Trees and bushes. `plants` are in the parent's coordinates (the planet's,
 * or an island's); `solid` makes trees (trunk and crown) and bushes block the explorer.
 */
export function Foliage({ plants, palette, atmosphere: a, solid = false, wind = 1 }: { plants: Plant[]; palette: string[]; atmosphere: Atmosphere; solid?: boolean; wind?: number }) {
  const quality = useWorld((s) => s.quality);
  const reduce = useWorld((s) => s.reducedMotion);
  const built = useMemo(() => build(plants, palette, QUALITY[quality]), [plants, palette, quality]);
  const mats = useMemo(() => {
    const sun = new THREE.Vector3(...a.sunDir).normalize();
    const fill = new THREE.Vector3(-a.sunDir[0], 0.6, -a.sunDir[2]).normalize();
    const leaf = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uLeaf: { value: null },
          uTime: { value: 0 },
          uWind: { value: wind },
          uSunDir: { value: sun },
          uFillDir: { value: fill },
          uSun: { value: new THREE.Color(a.key).multiplyScalar(a.keyIntensity) },
          uFill: { value: new THREE.Color(a.fill).multiplyScalar(a.fillIntensity) },
          uSky: { value: new THREE.Color(a.hemiSky).multiplyScalar(a.hemiIntensity) },
          uGround: { value: new THREE.Color(a.hemiGround).multiplyScalar(a.hemiIntensity) },
          uGlow: { value: new THREE.Color(a.sunColor) },
          uCam: { value: new THREE.Vector3(0, 1e5, 0) },
          uPlayer: { value: new THREE.Vector3(0, 1e5, 0) },
        },
      ]),
      vertexShader: /* glsl */ `
        uniform float uTime, uWind;
        uniform vec3 uSunDir, uFillDir, uSun, uFill, uSky, uGround, uGlow, uCam, uPlayer;
        attribute vec3 aCentre;
        attribute vec3 aNormal;
        attribute vec4 aParams;
        attribute vec3 aColor;
        varying vec2 vUv;
        varying vec3 vColor;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vec3 c = aCentre;
          float outer = aParams.z;
          float ph = aParams.w;
          // Wind: slow gusts through the whole crown, a quicker flutter at its edge.
          float gust = sin(uTime * 0.7 + c.x * 0.04 + c.z * 0.05) * 0.5 + 0.5;
          vec2 sway = vec2(sin(uTime * 1.5 + ph), cos(uTime * 1.2 + ph * 1.3)) * (0.03 + 0.07 * gust) * uWind * (0.35 + outer);
          c.xz += sway;
          c.y += sin(uTime * 2.3 + ph * 2.1) * 0.02 * uWind * outer;
          // Out of the camera's way: near the lens, or between the camera and the
          // explorer, leaves shrink away one by one (each at its own point), so
          // the crown thins cleanly instead of breaking into speckle.
          float near = smoothstep(1.4, 3.4, length(uCam - c));
          vec3 ab = uCam - uPlayer;
          float t = clamp(dot(c - uPlayer, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
          float between = length(c - (uPlayer + ab * t));
          float fade = near * mix(1.0, smoothstep(0.9, 2.4, between), step(0.12, t));
          float pick = fract(sin(dot(aCentre, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float keep = smoothstep(pick * 0.8, pick * 0.8 + 0.2, fade);
          vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
          float r = aParams.y + sway.x * 2.0;
          vec2 q = position.xy * aParams.x * keep;
          mvPosition.xy += vec2(cos(r) * q.x - sin(r) * q.y, sin(r) * q.x + cos(r) * q.y);
          gl_Position = projectionMatrix * mvPosition;
          vUv = position.xy + 0.5;
          vec3 n = normalize(aNormal);
          float wrap = clamp((dot(n, uSunDir) + 0.45) / 1.45, 0.0, 1.0);
          vec3 hemi = mix(uGround, uSky, n.y * 0.5 + 0.5);
          vec3 light = (hemi + uSun * wrap * wrap + uFill * max(dot(n, uFillDir), 0.0)) * RECIPROCAL_PI;
          vColor = aColor * light * mix(0.5, 1.0, outer);
          // Looking toward the sun: it glows through the crown's edge.
          vec3 view = normalize(c - uCam);
          float through = pow(max(dot(view, uSunDir), 0.0), 3.0);
          float rim = 1.0 - abs(dot(n, view));
          vColor += aColor * uGlow * through * (0.25 + rim * 0.6) * outer * 0.55;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uLeaf;
        varying vec2 vUv;
        varying vec3 vColor;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec4 t = texture2D(uLeaf, vUv);
          if (t.a < 0.5) discard;
          vec3 col = vColor * (0.62 + 0.55 * t.r);
          col *= min(1.0, 0.92 / max(max(col.r, col.g), max(col.b, 1e-3)));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const tex = leafTexture();
    leaf.uniforms.uLeaf.value = tex;
    const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    return { leaf, bark, tex };
  }, [a, wind]);
  useEffect(
    () => () => {
      built.trunks.dispose();
      built.leaves.dispose();
    },
    [built],
  );
  useEffect(
    () => () => {
      mats.leaf.dispose();
      mats.bark.dispose();
      mats.tex.dispose();
    },
    [mats],
  );
  // Trees and bushes are solid (when asked): registered for as long as the plants stand.
  useEffect(() => {
    if (!solid) return;
    const off = built.colliders.map(addCollider);
    return () => off.forEach((f) => f());
  }, [solid, built]);
  const leavesMesh = useRef<THREE.Mesh>(null);
  const w = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, clock }) => {
    const m = leavesMesh.current;
    if (!m) return;
    const u = mats.leaf.uniforms;
    if (!reduce) u.uTime.value = clock.elapsedTime;
    // The camera and the explorer, in the plants' own coordinates.
    u.uCam.value.copy(m.worldToLocal(w.copy(camera.position)));
    w.set(explorer.x, explorer.y + 0.9, explorer.z).add(SURFACE_ORIGIN);
    u.uPlayer.value.copy(m.worldToLocal(w));
  });
  return (
    <>
      {built.trunks.attributes.position && <mesh geometry={built.trunks} material={mats.bark} />}
      <mesh ref={leavesMesh} geometry={built.leaves} material={mats.leaf} frustumCulled={false} />
    </>
  );
}

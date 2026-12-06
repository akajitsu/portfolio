"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";

// ─── The ground, shared ──────────────────────────────────────────────────────
// What the ground's shaders all read: the field (height and where grass
// grows, baked once into a small texture however many things use it), a
// shade map (soft shadows of trees and the like, splatted once), and a shared
// library of noise, so the grass, the soil, the paths and the water all vary
// together across the land.

/** A planet's ground: its height, where grass grows (0…1), and the square it covers (centred on 0). */
export type Field = { height: (x: number, z: number) => number; density: (x: number, z: number) => number; size: number };

function bakeField({ height, density, size }: Field, res: number) {
  const data = new Uint16Array(res * res * 2);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const x = ((i + 0.5) / res - 0.5) * size;
      const z = ((j + 0.5) / res - 0.5) * size;
      const k = (j * res + i) * 2;
      data[k] = THREE.DataUtils.toHalfFloat(height(x, z));
      data[k + 1] = THREE.DataUtils.toHalfFloat(Math.max(0, Math.min(1, density(x, z))));
    }
  }
  const t = new THREE.DataTexture(data, res, res, THREE.RGFormat, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

const baked = new Map<Field, { texture: THREE.DataTexture; users: number }>();

/** The field as a texture (r: height, g: grass), baked once per field and shared. */
export function useFieldTexture(field: Field, res = 384) {
  const texture = useMemo(() => {
    let entry = baked.get(field);
    if (!entry) {
      entry = { texture: bakeField(field, res), users: 0 };
      baked.set(field, entry);
    }
    return entry.texture;
  }, [field, res]);
  useEffect(() => {
    let entry = baked.get(field);
    if (!entry || entry.texture !== texture) {
      entry = { texture, users: 0 };
      baked.set(field, entry);
    }
    const e = entry;
    e.users += 1;
    return () => {
      e.users -= 1;
      if (e.users === 0) {
        e.texture.dispose();
        if (baked.get(field) === e) baked.delete(field);
      }
    };
  }, [field, texture]);
  return texture;
}

/** Something that throws a soft shadow on the ground: where it stands, how wide and how tall. */
export type Caster = { x: number; z: number; r: number; h: number };

/**
 * Soft shadows on the ground (0 = lit … 1 = in shade), splatted once from
 * the casters: an oval for each, stretched away from the low sun.
 */
export function bakeShade(casters: Caster[], size: number, sunDir: [number, number, number], res = 512) {
  const shade = new Float32Array(res * res);
  const sun = new THREE.Vector2(sunDir[0], sunDir[2]);
  if (sun.lengthSq() < 1e-6) sun.set(0, -1);
  sun.normalize();
  const cell = size / res;
  for (const c of casters) {
    // The shadow falls away from the sun, its length growing with the caster's height.
    const reach = c.h * 0.42;
    const cx = c.x - sun.x * reach * 0.5;
    const cz = c.z - sun.y * reach * 0.5;
    const along = c.r * 1.05 + reach * 0.5;
    const across = c.r * 0.95;
    const R = Math.max(along, across) * 1.15;
    const i0 = Math.max(0, Math.floor((cx - R) / cell + res / 2));
    const i1 = Math.min(res - 1, Math.ceil((cx + R) / cell + res / 2));
    const j0 = Math.max(0, Math.floor((cz - R) / cell + res / 2));
    const j1 = Math.min(res - 1, Math.ceil((cz + R) / cell + res / 2));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5 - res / 2) * cell - cx;
        const z = (j + 0.5 - res / 2) * cell - cz;
        // In the shadow's own frame: along the sun's direction, and across it.
        const a = (x * -sun.x + z * -sun.y) / along;
        const b = (x * -sun.y + z * sun.x) / across;
        const d = Math.sqrt(a * a + b * b);
        if (d >= 1) continue;
        const v = 1 - THREE.MathUtils.smoothstep(d, 0.35, 1);
        const k = j * res + i;
        shade[k] = Math.max(shade[k], v);
      }
    }
  }
  const data = new Uint8Array(res * res);
  for (let k = 0; k < data.length; k++) data[k] = Math.round(Math.min(1, shade[k]) * 255);
  const t = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/** Noise for the ground's shaders: hashes, smooth value noise and a few octaves of it (fbm). */
export const NOISE_GLSL = /* glsl */ `
  float gHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec2 gHash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  float gNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float gFbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * gNoise(p);
      p = p * 2.03 + 11.7;
      a *= 0.5;
    }
    return s;
  }
`;
